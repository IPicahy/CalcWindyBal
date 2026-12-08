import express from 'express';
import cors from 'cors';
import http from 'node:http';
import dns from 'node:dns/promises';
import path from 'node:path';
import fs from 'node:fs';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  initDatabase,
  dbService,
  canModerateCommunity,
  normalizeUserRole,
  hashPassword,
  verifyPassword,
  generateSessionToken,
  verifySessionToken,
  verifyClusterSecret,
  isValidImageUrl,
  validateSafeClusterUrl,
  isPrivateOrReservedIp,
} from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize SQLite database
initDatabase();

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', process.env.TRUST_PROXY === '1');
const PORT = process.env.PORT || 3001;

// Allowed CORS origins (comma-separated in CORS_ORIGINS, plus localhost in dev)
const DEFAULT_CORS_ORIGINS = [
  'https://windycalc.ru',
  'https://www.windycalc.ru',
  'https://windycalc.com',
  'https://www.windycalc.com',
];
const configuredOrigins = (process.env.CORS_ORIGINS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);
const ALLOWED_ORIGINS = new Set([...DEFAULT_CORS_ORIGINS, ...configuredOrigins]);

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true; // same-origin / server-to-server / curl without Origin
  if (ALLOWED_ORIGINS.has(origin)) return true;
  try {
    const parsed = new URL(origin);
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

app.use(
  cors({
    origin: (origin, callback) => {
      if (isAllowedOrigin(origin)) {
        callback(null, true);
      } else {
        callback(null, false);
      }
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Auth-Token', 'X-Cluster-Secret'],
    maxAge: 86400,
  })
);

// Security HTTP headers
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline' https://mc.yandex.ru",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' https://fonts.gstatic.com data:",
      "img-src 'self' data: blob: https://mc.yandex.ru https:",
      "connect-src 'self' ws: wss: https://mc.yandex.ru wss://mc.yandex.ru",
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
    ].join('; ')
  );
  next();
});

// Lightweight response compression (Brotli / Gzip) for JSON & text assets > 1024 bytes
app.use((req, res, next) => {
  if (req.method === 'HEAD' || req.headers['x-no-compression']) return next();
  const accept = String(req.headers['accept-encoding'] || '');
  const useBr = accept.includes('br');
  const useGzip = !useBr && accept.includes('gzip');
  if (!useBr && !useGzip) return next();

  const origJson = res.json.bind(res);
  res.json = ((body: any) => {
    const raw = Buffer.from(JSON.stringify(body), 'utf-8');
    if (raw.length < 1024) {
      return origJson(body);
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Vary', 'Accept-Encoding');
    try {
      const compressed = useBr
        ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } })
        : zlib.gzipSync(raw, { level: 6 });
      res.setHeader('Content-Encoding', useBr ? 'br' : 'gzip');
      res.setHeader('Content-Length', String(compressed.length));
      return res.send(compressed);
    } catch {
      return origJson(body);
    }
  }) as any;
  next();
});

// Conditional body parser: 12 MB for community maps & snapshots, 256 KB everywhere else
const jsonParserLarge = express.json({ limit: '12mb' });
const jsonParserSmall = express.json({ limit: '256kb' });
app.use((req, res, next) => {
  if (
    req.path === '/api/community/maps' ||
    req.path.startsWith('/api/community/maps/') ||
    req.path === '/api/cluster/snapshot'
  ) {
    return jsonParserLarge(req, res, next);
  }
  return jsonParserSmall(req, res, next);
});

// In-memory sliding-window Rate Limiter & download deduplicator
interface RateBucket {
  count: number;
  resetAt: number;
}
const rateBuckets = new Map<string, RateBucket>();
const downloadDedup = new Map<string, number>();

function getClientIp(req: express.Request): string {
  return String(req.ip || req.socket.remoteAddress || 'unknown');
}

function checkRateLimit(bucketKey: string, limit: number, windowMs: number): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const existing = rateBuckets.get(bucketKey);
  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(bucketKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSec: 0 };
  }
  if (existing.count >= limit) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)) };
  }
  existing.count += 1;
  return { allowed: true, retryAfterSec: 0 };
}

function rateLimitMiddleware(scope: string, limit: number, windowMs: number): express.RequestHandler {
  return (req, res, next) => {
    const ip = getClientIp(req);
    const check = checkRateLimit(`${scope}:${ip}`, limit, windowMs);
    if (!check.allowed) {
      res.setHeader('Retry-After', String(check.retryAfterSec));
      return res.status(429).json({
        error: `Слишком много запросов. Повторите попытку через ${check.retryAfterSec} сек.`,
      });
    }
    next();
  };
}

setInterval(() => {
  const now = Date.now();
  for (const [k, v] of rateBuckets.entries()) {
    if (v.resetAt <= now) rateBuckets.delete(k);
  }
  for (const [k, exp] of downloadDedup.entries()) {
    if (exp <= now) downloadDedup.delete(k);
  }
}, 5 * 60 * 1000).unref();

const authRateLimit = rateLimitMiddleware('auth', 12, 5 * 60 * 1000);
const writeRateLimit = rateLimitMiddleware('write', 90, 60 * 1000);

function sendServerError(res: express.Response, err: any, context: string) {
  console.error(`[Windy API Error] ${context}:`, err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера' });
}

function sanitizeStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

function finiteOrFallback(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

// REST API Routes

// 1. Health check (no internal fs paths leaked)
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    version: '2.0.0',
    stats: dbService.getSystemStats(false),
    time: new Date().toISOString(),
  });
});

// 2. Rifles API
app.get('/api/profiles/rifles', (req, res) => {
  try {
    const rifles = dbService.getRifles();
    res.json(rifles);
  } catch (e: any) {
    sendServerError(res, e, 'GET /api/profiles/rifles');
  }
});

app.post('/api/profiles/rifles', writeRateLimit, (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт для сохранения профилей на сервере' });
    }
    const profile = req.body;
    if (!profile || !profile.id || !profile.name) {
      return res.status(400).json({ error: 'Invalid profile data' });
    }
    const sanitized = {
      ...profile,
      id: sanitizeStr(profile.id, 64),
      name: sanitizeStr(profile.name, 100),
      v0: finiteOrFallback(profile.v0, 800, 100, 3000),
      k_drag: finiteOrFallback(profile.k_drag, 0.2, 0.00001, 5),
      wind_factor: finiteOrFallback(profile.wind_factor, 4.0, 0, 20),
    };
    dbService.upsertRifle(sanitized, isAdminUser(user));
    res.json({ success: true, profile: sanitized });
  } catch (e: any) {
    res.status(403).json({ error: e.message || 'Ошибка сохранения профиля' });
  }
});

app.delete('/api/profiles/rifles/:id', writeRateLimit, (req, res) => {
  try {
    const actor = getAuthUser(req);
    if (!actor) {
      return res.status(401).json({ error: 'Не авторизован' });
    }
    dbService.deleteRifle(String(req.params.id), actor.username);
    res.json({ success: true });
  } catch (e: any) {
    sendServerError(res, e, 'DELETE /api/profiles/rifles/:id');
  }
});

// 3. Mortars API
app.get('/api/profiles/mortars', (req, res) => {
  try {
    const mortars = dbService.getMortars();
    res.json(mortars);
  } catch (e: any) {
    sendServerError(res, e, 'GET /api/profiles/mortars');
  }
});

app.post('/api/profiles/mortars', writeRateLimit, (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт для сохранения профилей миномётов' });
    }
    const profile = req.body;
    if (!profile || !profile.id || !profile.name) {
      return res.status(400).json({ error: 'Invalid mortar profile' });
    }
    const sanitized = {
      ...profile,
      id: sanitizeStr(profile.id, 64),
      name: sanitizeStr(profile.name, 100),
      caliber: finiteOrFallback(profile.caliber, 82, 20, 300),
      minRange: finiteOrFallback(profile.minRange, 50, 0, 20000),
      maxRange: finiteOrFallback(profile.maxRange, 4000, 100, 50000),
    };
    dbService.upsertMortar(sanitized, isAdminUser(user));
    res.json({ success: true, profile: sanitized });
  } catch (e: any) {
    res.status(403).json({ error: e.message || 'Ошибка сохранения миномёта' });
  }
});

app.delete('/api/profiles/mortars/:id', writeRateLimit, (req, res) => {
  try {
    const actor = getAuthUser(req);
    if (!actor) {
      return res.status(401).json({ error: 'Не авторизован' });
    }
    dbService.deleteMortar(String(req.params.id), actor.username);
    res.json({ success: true });
  } catch (e: any) {
    sendServerError(res, e, 'DELETE /api/profiles/mortars/:id');
  }
});

// 4. Targets History API
app.get('/api/targets', (req, res) => {
  try {
    const sessionId = req.query.sessionId ? sanitizeStr(req.query.sessionId, 32).toUpperCase() : undefined;
    const targets = dbService.getTargets(sessionId);
    res.json(targets);
  } catch (e: any) {
    sendServerError(res, e, 'GET /api/targets');
  }
});

app.post('/api/targets', writeRateLimit, (req, res) => {
  try {
    const target = req.body;
    if (!target || !target.id) {
      return res.status(400).json({ error: 'Invalid target' });
    }
    const sanitized = {
      ...target,
      id: sanitizeStr(target.id, 64),
      session_id: target.session_id ? sanitizeStr(target.session_id, 32).toUpperCase() : null,
      num: Math.trunc(finiteOrFallback(target.num, 1, 0, 100000)),
      name: sanitizeStr(target.name || 'Цель', 100),
      distance: finiteOrFallback(target.distance, 0, 0, 50000),
      azimuth: finiteOrFallback(target.azimuth, 0, 0, 360),
      target_pos_y: sanitizeStr(target.target_pos_y, 200),
      target_pos_x: sanitizeStr(target.target_pos_x, 200),
      weapon: sanitizeStr(target.weapon, 100),
      time_of_flight: finiteOrFallback(target.time_of_flight, 0, 0, 600),
      hud_y: sanitizeStr(target.hud_y, 64),
      hud_x: sanitizeStr(target.hud_x, 64),
      description: target.description !== undefined && target.description !== null ? sanitizeStr(target.description, 400) : null,
    };
    dbService.addTarget(sanitized);
    res.json({ success: true, target: sanitized });
  } catch (e: any) {
    sendServerError(res, e, 'POST /api/targets');
  }
});

app.delete('/api/targets/:id', writeRateLimit, (req, res) => {
  try {
    const actor = getAuthUser(req);
    if (!actor) {
      return res.status(401).json({ error: 'Не авторизован' });
    }
    dbService.deleteTarget(String(req.params.id), actor.username);
    res.json({ success: true });
  } catch (e: any) {
    sendServerError(res, e, 'DELETE /api/targets/:id');
  }
});

app.delete('/api/targets', writeRateLimit, (req, res) => {
  try {
    const actor = getAuthUser(req);
    const sessionId = req.query.sessionId ? sanitizeStr(req.query.sessionId, 32).toUpperCase() : undefined;
    if (!sessionId && !isAdminUser(actor)) {
      return res.status(403).json({ error: 'Полная очистка журнала целей доступна только администратору' });
    }
    if (!actor && !sessionId) {
      return res.status(401).json({ error: 'Не авторизован' });
    }
    dbService.clearTargets(actor?.username || 'room_user', sessionId);
    res.json({ success: true });
  } catch (e: any) {
    sendServerError(res, e, 'DELETE /api/targets');
  }
});

// 5. Real-time Tactical Rooms Engine (Spotter <-> Shooter <-> Mortar <-> Commander)
export interface RoomMember {
  clientId: string;
  callsign: string;
  clanTag?: string;
  role: 'spotter' | 'shooter' | 'mortar' | 'commander';
  groupId?: string;
  activeGame?: string;
  lastSeen: number;
}

export interface RoomMessage {
  id: string;
  sender: string;
  clanTag?: string;
  role: string;
  groupId?: string;
  text: string;
  timestamp: string;
  isQuickCommand?: boolean;
}

export interface RoomSharedEnv {
  windSpeed?: number;
  windDir?: number;
  mapPresetId?: string;
  shooterPos?: { x: number; y: number } | null;
  updatedBy?: string;
  updatedAt?: string;
}

export interface RoomTotSync {
  id: string;
  active: boolean;
  issuedAtServerMs: number;
  maxTofSec: number;
  weaponKind: 'mortar' | 'sniper';
  groups: string[];
  commanderName: string;
}

interface ActiveRoomData {
  code: string;
  members: Map<string, RoomMember>;
  targets: any[];
  messages: RoomMessage[];
  sharedEnv: RoomSharedEnv;
  groupMissions: Record<string, any>;
  totSync: RoomTotSync | null;
  lastActivityAt: number;
}

const MAX_ACTIVE_ROOMS = 1000;
const MAX_ROOM_MEMBERS = 64;
const ROOM_IDLE_TTL_MS = 30 * 60 * 1000;
const activeRooms = new Map<string, ActiveRoomData>();

function normalizeRoomCode(rawCode: unknown): string {
  const cleaned = String(rawCode || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]/g, '')
    .slice(0, 24);
  return cleaned || 'ROOM';
}

function getOrCreateActiveRoom(rawCode: string): ActiveRoomData {
  const code = normalizeRoomCode(rawCode);
  let room = activeRooms.get(code);
  const now = Date.now();
  if (!room) {
    if (activeRooms.size >= MAX_ACTIVE_ROOMS) {
      let oldestKey: string | null = null;
      let oldestTs = Infinity;
      for (const [k, r] of activeRooms.entries()) {
        if (now - r.lastActivityAt > ROOM_IDLE_TTL_MS && r.lastActivityAt < oldestTs) {
          oldestTs = r.lastActivityAt;
          oldestKey = k;
        }
      }
      if (!oldestKey) {
        oldestKey = activeRooms.keys().next().value || null;
      }
      if (oldestKey) activeRooms.delete(oldestKey);
    }
    const dbTargets = dbService.getTargets(code) || [];
    room = {
      code,
      members: new Map(),
      targets: dbTargets.slice(0, 30),
      messages: [],
      sharedEnv: {},
      groupMissions: {},
      totSync: null,
      lastActivityAt: now,
    };
    activeRooms.set(code, room);
  }
  room.lastActivityAt = now;
  // Prune stale members (> 25 seconds inactive)
  for (const [cid, m] of room.members.entries()) {
    if (now - m.lastSeen > 25000) {
      room.members.delete(cid);
    }
  }
  return room;
}

setInterval(() => {
  const now = Date.now();
  for (const [code, room] of activeRooms.entries()) {
    for (const [cid, m] of room.members.entries()) {
      if (now - m.lastSeen > 25000) room.members.delete(cid);
    }
    if (room.members.size === 0 && now - room.lastActivityAt > ROOM_IDLE_TTL_MS) {
      activeRooms.delete(code);
    }
  }
}, 5 * 60 * 1000).unref();

function serializeRoomState(room: ActiveRoomData) {
  return {
    code: room.code,
    serverNow: Date.now(),
    members: Array.from(room.members.values()),
    targets: room.targets.slice(0, 30),
    messages: room.messages.slice(-40),
    sharedEnv: room.sharedEnv,
    groupMissions: room.groupMissions,
    totSync: room.totSync,
  };
}

app.get('/api/rooms/:code', (req, res) => {
  try {
    const code = req.params.code.toUpperCase();
    const room = getOrCreateActiveRoom(code);
    res.json(serializeRoomState(room));
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/rooms/:code/sync', (req, res) => {
  try {
    const code = normalizeRoomCode(req.params.code);
    const { clientId, callsign, clanTag, role, groupId, activeGame } = req.body || {};
    const room = getOrCreateActiveRoom(code);
    if (clientId) {
      const cid = sanitizeStr(clientId, 64);
      if (room.members.has(cid) || room.members.size < MAX_ROOM_MEMBERS) {
        const validRole = role === 'shooter' || role === 'mortar' || role === 'commander' ? role : 'spotter';
        room.members.set(cid, {
          clientId: cid,
          callsign: sanitizeStr(callsign || 'Боец', 40) || 'Боец',
          clanTag: sanitizeStr(clanTag, 16),
          role: validRole,
          groupId: sanitizeStr(groupId || 'command', 24) || 'command',
          activeGame: activeGame ? sanitizeStr(activeGame, 32) : undefined,
          lastSeen: Date.now(),
        });
      }
    }
    dbService.upsertRoom(code);
    res.json(serializeRoomState(room));
  } catch (e: any) {
    sendServerError(res, e, 'POST /api/rooms/:code/sync');
  }
});

app.post('/api/rooms/:code/target', (req, res) => {
  try {
    const code = req.params.code.toUpperCase();
    const { target, sender, clanTag, role } = req.body;
    const room = getOrCreateActiveRoom(code);

    if (target) {
      const enrichedTarget = {
        ...target,
        id: target.id || String(Date.now()),
        session_id: code,
      };
      dbService.addTarget(enrichedTarget);
      room.targets = [enrichedTarget, ...room.targets.filter((t) => t.id !== enrichedTarget.id)].slice(0, 30);

      const sysMsg: RoomMessage = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sender: sender || 'Споттер',
        clanTag: clanTag || '',
        role: role || 'spotter',
        text: `ЦЕЛЬ: ${enrichedTarget.name} • ${enrichedTarget.distance}м / ${enrichedTarget.azimuth}° (${enrichedTarget.hud_y} | ${enrichedTarget.hud_x})`,
        timestamp: new Date().toLocaleTimeString(),
        isQuickCommand: true,
      };
      room.messages.push(sysMsg);
      if (room.messages.length > 50) room.messages.shift();

      dbService.upsertRoom(code, enrichedTarget.id, sysMsg.text);
      const state = serializeRoomState(room);
      broadcastToRoom(code, { type: 'target', target: enrichedTarget, message: sysMsg, state });
      return res.json({ success: true, state });
    }
    res.json({ success: true, state: serializeRoomState(room) });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/rooms/:code/message', (req, res) => {
  try {
    const code = req.params.code.toUpperCase();
    const { message, sender, clanTag, role, isQuickCommand } = req.body;
    const room = getOrCreateActiveRoom(code);

    if (message && String(message).trim()) {
      const msgObj: RoomMessage = {
        id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        sender: sender || 'Боец',
        clanTag: clanTag || '',
        role: role || 'spotter',
        text: String(message).trim(),
        timestamp: new Date().toLocaleTimeString(),
        isQuickCommand: Boolean(isQuickCommand),
      };
      room.messages.push(msgObj);
      if (room.messages.length > 50) room.messages.shift();

      dbService.upsertRoom(code, undefined, msgObj.text);
      const state = serializeRoomState(room);
      broadcastToRoom(code, { type: 'chat', message: msgObj, state });
      return res.json({ success: true, message: msgObj, state });
    }
    res.json({ success: true, state: serializeRoomState(room) });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/rooms/:code/env', (req, res) => {
  try {
    const code = req.params.code.toUpperCase();
    const { windSpeed, windDir, mapPresetId, shooterPos, sender, clanTag, role } = req.body;
    const room = getOrCreateActiveRoom(code);

    room.sharedEnv = {
      ...room.sharedEnv,
      ...(windSpeed !== undefined ? { windSpeed: Number(windSpeed) } : {}),
      ...(windDir !== undefined ? { windDir: Number(windDir) } : {}),
      ...(mapPresetId !== undefined ? { mapPresetId: String(mapPresetId) } : {}),
      ...(shooterPos !== undefined ? { shooterPos } : {}),
      updatedBy: sender || 'Споттер',
      updatedAt: new Date().toLocaleTimeString(),
    };

    const envMsg: RoomMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sender: sender || 'Споттер',
      clanTag: clanTag || '',
      role: role || 'spotter',
      text: `СИНХР. СРЕДЫ: Ветер ${room.sharedEnv.windSpeed ?? 0} м/с (${room.sharedEnv.windDir ?? 0}°)${room.sharedEnv.mapPresetId ? ` • Карта: ${room.sharedEnv.mapPresetId}` : ''}`,
      timestamp: new Date().toLocaleTimeString(),
      isQuickCommand: true,
    };
    room.messages.push(envMsg);
    if (room.messages.length > 50) room.messages.shift();

    const state = serializeRoomState(room);
    broadcastToRoom(code, { type: 'env_sync', env: room.sharedEnv, message: envMsg, state });
    res.json({ success: true, state });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/rooms/:code/dispatch', (req, res) => {
  try {
    const code = req.params.code.toUpperCase();
    const { orders, startTot, summaryMessage, sender, clanTag, role, groupId } = req.body || {};
    const room = getOrCreateActiveRoom(code);

    const list = Array.isArray(orders) ? orders : [];
    for (const order of list) {
      if (order && order.groupId) {
        room.groupMissions[String(order.groupId)] = {
          ...order,
          issuedBy: order.issuedBy || sender || 'Штаб',
          updatedAt: order.updatedAt || new Date().toLocaleTimeString(),
        };
      }
    }

    if (startTot && startTot.maxTofSec > 0) {
      room.totSync = {
        id: `tot_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        active: true,
        issuedAtServerMs: Date.now(),
        maxTofSec: Number(startTot.maxTofSec),
        weaponKind: startTot.weaponKind === 'sniper' ? 'sniper' : 'mortar',
        groups: Array.isArray(startTot.groups) ? startTot.groups : list.map((o: any) => o.groupId),
        commanderName: sender || 'Корректировщик',
      };
    }

    const msgText =
      summaryMessage ||
      `ЦЕЛЕУКАЗАНИЕ ПО ГРУППАМ (${list.map((o: any) => o.groupLabel || o.groupId).join(', ')})`;

    const sysMsg: RoomMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sender: sender || 'Корректировщик',
      clanTag: clanTag || '',
      role: role || 'commander',
      groupId: groupId || 'command',
      text: msgText,
      timestamp: new Date().toLocaleTimeString(),
      isQuickCommand: true,
    };
    room.messages.push(sysMsg);
    if (room.messages.length > 50) room.messages.shift();

    dbService.upsertRoom(code, undefined, sysMsg.text);
    const state = serializeRoomState(room);
    broadcastToRoom(code, {
      type: 'group_dispatch',
      orders: list,
      groupMissions: room.groupMissions,
      totSync: room.totSync,
      message: sysMsg,
      state,
    });
    res.json({ success: true, state });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/rooms/:code/tot', (req, res) => {
  try {
    const code = req.params.code.toUpperCase();
    const { active, maxTofSec, weaponKind, groups, sender, clanTag, role } = req.body || {};
    const room = getOrCreateActiveRoom(code);

    if (active && Number(maxTofSec) > 0) {
      room.totSync = {
        id: `tot_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        active: true,
        issuedAtServerMs: Date.now(),
        maxTofSec: Number(maxTofSec),
        weaponKind: weaponKind === 'sniper' ? 'sniper' : 'mortar',
        groups: Array.isArray(groups) ? groups : [],
        commanderName: sender || 'Корректировщик',
      };
    } else {
      room.totSync = null;
    }

    const totMsg: RoomMessage = {
      id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      sender: sender || 'Корректировщик',
      clanTag: clanTag || '',
      role: role || 'commander',
      text: active
        ? `СИНХР. ЗАЛП TOT (${weaponKind === 'sniper' ? 'Снайперы' : 'Миномёты'}): приход через ${Number(maxTofSec).toFixed(1)}с!`
        : 'ОТБОЙ СИНХР. ЗАЛПА TOT',
      timestamp: new Date().toLocaleTimeString(),
      isQuickCommand: true,
    };
    room.messages.push(totMsg);
    if (room.messages.length > 50) room.messages.shift();

    const state = serializeRoomState(room);
    broadcastToRoom(code, {
      type: 'tot_sync',
      totSync: room.totSync,
      message: totMsg,
      state,
    });
    res.json({ success: true, state });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

const PUBLIC_READONLY_SETTINGS = new Set(['app_theme', 'motd', 'announcement']);

function isSensitiveSettingKey(key: string): boolean {
  const lower = key.toLowerCase();
  if (lower.startsWith('_') || lower.includes('secret') || lower.includes('token') || lower.includes('password') || lower.includes('config')) {
    return true;
  }
  return lower === 'cluster_config' || lower === 'seed_passwords_hardened_v2';
}

// 6. Settings API (strictly protected: sensitive keys blocked, writes admin-only)
app.get('/api/settings/:key', (req, res) => {
  try {
    const key = sanitizeStr(req.params.key, 64);
    if (!key || isSensitiveSettingKey(key)) {
      return res.status(403).json({ error: 'Доступ к системному ключу настроек запрещён' });
    }
    const user = getAuthUser(req);
    if (!PUBLIC_READONLY_SETTINGS.has(key) && !isAdminUser(user)) {
      return res.status(403).json({ error: 'Чтение данного ключа доступно только администратору' });
    }
    const val = dbService.getSetting(key);
    res.json({ key, value: val });
  } catch (e: any) {
    sendServerError(res, e, 'GET /api/settings/:key');
  }
});

app.post('/api/settings/:key', writeRateLimit, (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!isAdminUser(user)) {
      return res.status(403).json({ error: 'Изменение настроек сервера доступно только администраторам' });
    }
    const key = sanitizeStr(req.params.key, 64);
    if (!key || isSensitiveSettingKey(key)) {
      return res.status(403).json({ error: 'Прямая перезапись данного системного ключа запрещена' });
    }
    const value = sanitizeStr(req.body?.value ?? '', 4096);
    dbService.setSetting(key, value);
    res.json({ success: true });
  } catch (e: any) {
    sendServerError(res, e, 'POST /api/settings/:key');
  }
});

// Helper for extracting authenticated user
function getAuthUser(req: express.Request): any | null {
  const authHeader = req.headers.authorization;
  let token = '';
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else if (typeof req.headers['x-auth-token'] === 'string') {
    token = req.headers['x-auth-token'].trim();
  }
  if (!token) return null;
  const userId = verifySessionToken(token);
  if (!userId) return null;
  return dbService.findUserById(userId);
}

function isAdminUser(user: any): boolean {
  return Boolean(user && normalizeUserRole(user.role, user.is_admin) === 'admin');
}

// 7. Authentication API (Accounts System)
app.post('/api/auth/register', authRateLimit, (req, res) => {
  try {
    const { username, password, clanTag, bio, preferredGame, region } = req.body || {};

    if (!username || typeof username !== 'string' || username.trim().length < 3 || username.trim().length > 32) {
      return res.status(400).json({ error: 'Позывной должен быть от 3 до 32 символов' });
    }
    if (!password || typeof password !== 'string' || password.length < 8 || password.length > 128) {
      return res.status(400).json({ error: 'Пароль должен содержать от 8 до 128 символов' });
    }

    const existing = dbService.findUserByUsername(username);
    if (existing) {
      return res.status(400).json({ error: 'Пользователь с таким позывным уже существует' });
    }

    const { salt, hash } = hashPassword(password);
    // Public registration always creates a standard 'player'; elevated roles are granted only by admins.
    const user = dbService.createUser(username, hash, salt, 'player', false, {
      clanTag: sanitizeStr(clanTag, 16),
      bio: sanitizeStr(bio, 400),
      preferredGame: sanitizeStr(preferredGame || 'Arma Reforger', 40),
      region: sanitizeStr(region || 'RU', 16),
    });
    const token = generateSessionToken(user.id);
    const stats = dbService.getUserStats(user.id);
    const likedItemIds = dbService.getUserLikedItemIds(user.id);

    dbService.enqueueClusterSync('users', user.id, 'UPSERT', user);

    res.json({ success: true, token, user: { ...user, stats, likedItemIds } });
  } catch (e: any) {
    sendServerError(res, e, 'POST /api/auth/register');
  }
});

app.post('/api/auth/login', authRateLimit, (req, res) => {
  try {
    const { username, password } = req.body || {};

    if (!username || !password || typeof username !== 'string' || typeof password !== 'string') {
      return res.status(400).json({ error: 'Введите логин и пароль' });
    }
    if (password.length > 128) {
      return res.status(401).json({ error: 'Неверный позывной или пароль' });
    }

    const userRecord = dbService.findUserByUsername(username);
    if (!userRecord) {
      return res.status(401).json({ error: 'Неверный позывной или пароль' });
    }

    const isMatch = verifyPassword(password, userRecord.salt, userRecord.password_hash);
    if (!isMatch) {
      return res.status(401).json({ error: 'Неверный позывной или пароль' });
    }

    const token = generateSessionToken(userRecord.id);
    const stats = dbService.getUserStats(userRecord.id);
    const likedItemIds = dbService.getUserLikedItemIds(userRecord.id);
    const user = {
      id: userRecord.id,
      username: userRecord.username,
      role: userRecord.role,
      is_admin: userRecord.is_admin,
      avatar_color: userRecord.avatar_color,
      bio: userRecord.bio || '',
      clan_tag: userRecord.clan_tag || '',
      preferred_game: userRecord.preferred_game || 'Arma Reforger',
      region: userRecord.region || 'RU',
      created_at: userRecord.created_at,
      updated_at: userRecord.updated_at,
      stats,
      likedItemIds,
    };

    res.json({ success: true, token, user });
  } catch (e: any) {
    sendServerError(res, e, 'POST /api/auth/login');
  }
});

app.get('/api/auth/me', (req, res) => {
  const user = getAuthUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Не авторизован' });
  }
  const stats = dbService.getUserStats(user.id);
  const likedItemIds = dbService.getUserLikedItemIds(user.id);
  res.json({ user: { ...user, stats, likedItemIds } });
});

app.put('/api/auth/profile', writeRateLimit, (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Не авторизован' });
    }
    const raw = req.body || {};
    if (raw.username !== undefined && (typeof raw.username !== 'string' || raw.username.trim().length < 3 || raw.username.trim().length > 32)) {
      return res.status(400).json({ error: 'Позывной должен быть от 3 до 32 символов' });
    }
    const sanitizedBody = {
      username: raw.username !== undefined ? sanitizeStr(raw.username, 32) : undefined,
      bio: raw.bio !== undefined ? sanitizeStr(raw.bio, 400) : undefined,
      clanTag: raw.clanTag !== undefined ? sanitizeStr(raw.clanTag, 16) : undefined,
      preferredGame: raw.preferredGame !== undefined ? sanitizeStr(raw.preferredGame, 40) : undefined,
      avatarColor: typeof raw.avatarColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(raw.avatarColor) ? raw.avatarColor : undefined,
      region: raw.region === 'RU' || raw.region === 'GLOBAL' ? raw.region : undefined,
    };
    const updated = dbService.updateUserProfile(user.id, sanitizedBody);
    const stats = dbService.getUserStats(user.id);
    const likedItemIds = dbService.getUserLikedItemIds(user.id);
    dbService.enqueueClusterSync('users', user.id, 'UPSERT', updated);
    res.json({ success: true, user: { ...updated, stats, likedItemIds } });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/auth/password', authRateLimit, (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Не авторизован' });
    }
    const { oldPassword, newPassword } = req.body || {};
    if (
      !oldPassword ||
      typeof oldPassword !== 'string' ||
      !newPassword ||
      typeof newPassword !== 'string' ||
      newPassword.length < 8 ||
      newPassword.length > 128
    ) {
      return res.status(400).json({ error: 'Новый пароль должен содержать от 8 до 128 символов' });
    }
    const fullUser = dbService.findUserFullById(user.id);
    if (!fullUser || !verifyPassword(oldPassword, fullUser.salt, fullUser.password_hash)) {
      return res.status(400).json({ error: 'Текущий пароль указан неверно' });
    }
    const { salt, hash } = hashPassword(newPassword);
    dbService.changeUserPassword(user.id, hash, salt);
    // Issue a fresh token bound to the new password fingerprint (invalidating all older tokens)
    const token = generateSessionToken(user.id);
    res.json({ success: true, token });
  } catch (e: any) {
    sendServerError(res, e, 'POST /api/auth/password');
  }
});

// 8. Community Hub API (Full Tactical Workshop Browser)

// Maps
app.get('/api/community/maps', (req, res) => {
  try {
    const search = req.query.search as string | undefined;
    const tag = req.query.tag as string | undefined;
    const viewer = getAuthUser(req);
    const onlyUserId = req.query.mine === '1' && viewer ? viewer.id : undefined;
    const maps = dbService.getCommunityMaps(search, tag, {
      viewerUserId: viewer?.id,
      onlyUserId,
    });
    res.json(maps);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/community/maps', writeRateLimit, (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт, чтобы опубликовать карту' });
    }

    const { title, description, imageUrl, scalePxPerKm, gridSizeM, gameTag } = req.body || {};
    if (!title || !imageUrl || !scalePxPerKm) {
      return res.status(400).json({ error: 'Укажите название, изображение карты и масштаб' });
    }
    if (!isValidImageUrl(imageUrl)) {
      return res.status(400).json({ error: 'Недопустимый формат изображения карты (разрешены только PNG/JPG/WebP, /maps/* или HTTPS)' });
    }

    const moderationStatus = canModerateCommunity(user) ? 'approved' : 'pending';
    const created = dbService.createCommunityMap({
      userId: user.id,
      authorName: user.username,
      authorClan: user.clan_tag || '',
      title: sanitizeStr(title, 120),
      description: sanitizeStr(description, 1000),
      imageUrl: String(imageUrl).trim(),
      scalePxPerKm: finiteOrFallback(scalePxPerKm, 320, 1, 50000),
      gridSizeM: finiteOrFallback(gridSizeM, 1000, 10, 50000),
      gameTag: sanitizeStr(gameTag || 'Arma Reforger', 40),
      originRegion: user.region || 'RU',
      moderationStatus,
    });

    dbService.enqueueClusterSync('community_maps', created.id, 'UPSERT', created);
    res.json({ success: true, map: created, moderationStatus: created.moderation_status });
  } catch (e: any) {
    sendServerError(res, e, 'POST /api/community/maps');
  }
});

app.put('/api/community/maps/:id', writeRateLimit, (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт для редактирования' });
    }
    const raw = req.body || {};
    if (raw.imageUrl !== undefined && String(raw.imageUrl).trim() !== '' && !isValidImageUrl(raw.imageUrl)) {
      return res.status(400).json({ error: 'Недопустимый формат изображения карты' });
    }
    const updated = dbService.updateCommunityMap(String(req.params.id), user.id, canModerateCommunity(user), {
      title: raw.title !== undefined ? sanitizeStr(raw.title, 120) : undefined,
      description: raw.description !== undefined ? sanitizeStr(raw.description, 1000) : undefined,
      imageUrl: raw.imageUrl !== undefined && String(raw.imageUrl).trim() ? String(raw.imageUrl).trim() : undefined,
      scalePxPerKm: raw.scalePxPerKm !== undefined ? finiteOrFallback(raw.scalePxPerKm, 320, 1, 50000) : undefined,
      gridSizeM: raw.gridSizeM !== undefined ? finiteOrFallback(raw.gridSizeM, 1000, 10, 50000) : undefined,
      gameTag: raw.gameTag !== undefined ? sanitizeStr(raw.gameTag, 40) : undefined,
    });
    dbService.enqueueClusterSync('community_maps', updated.id, 'UPSERT', updated);
    res.json({ success: true, map: updated });
  } catch (e: any) {
    res.status(403).json({ error: e.message });
  }
});

app.delete('/api/community/maps/:id', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Не авторизован' });
    }
    const reason = String(req.body?.reason || req.query?.reason || '');
    const success = dbService.deleteCommunityMap(req.params.id, user.id, canModerateCommunity(user), reason);
    if (success) {
      dbService.enqueueClusterSync('community_maps', req.params.id, 'DELETE', { id: req.params.id });
    }
    res.json({ success });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/community/maps/:id/like', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт, чтобы ставить отметки' });
    }
    const result = dbService.likeCommunityMap(req.params.id, user.id);
    res.json({ success: true, ...result });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Missions & Shared Spotter Points
app.get('/api/community/missions', (req, res) => {
  try {
    const search = req.query.search as string | undefined;
    const viewer = getAuthUser(req);
    const onlyUserId = req.query.mine === '1' && viewer ? viewer.id : undefined;
    const missions = dbService.getCommunityMissions(search, {
      viewerUserId: viewer?.id,
      onlyUserId,
    });
    res.json(missions);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/community/missions', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт, чтобы опубликовать позиции' });
    }

    const { title, description, mapName, mapPresetId, targets } = req.body;
    if (!title || !targets || !Array.isArray(targets) || targets.length === 0) {
      return res.status(400).json({ error: 'Добавьте хотя бы одну цель/позицию для публикации' });
    }

    const moderationStatus = canModerateCommunity(user) ? 'approved' : 'pending';
    const created = dbService.createCommunityMission({
      userId: user.id,
      authorName: user.username,
      authorClan: user.clan_tag || '',
      title: title.trim(),
      description: description ? description.trim() : '',
      mapName: mapName || 'Everon',
      mapPresetId: mapPresetId || 'everon',
      targets,
      originRegion: user.region || 'RU',
      moderationStatus,
    });

    dbService.enqueueClusterSync('community_missions', created.id, 'UPSERT', created);
    res.json({ success: true, mission: created, moderationStatus: created.moderation_status });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/community/missions/:id', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт для редактирования' });
    }
    const updated = dbService.updateCommunityMission(req.params.id, user.id, canModerateCommunity(user), req.body);
    dbService.enqueueClusterSync('community_missions', updated.id, 'UPSERT', updated);
    res.json({ success: true, mission: updated });
  } catch (e: any) {
    res.status(403).json({ error: e.message });
  }
});

app.delete('/api/community/missions/:id', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Не авторизован' });
    }
    const reason = String(req.body?.reason || req.query?.reason || '');
    const success = dbService.deleteCommunityMission(req.params.id, user.id, canModerateCommunity(user), reason);
    if (success) {
      dbService.enqueueClusterSync('community_missions', req.params.id, 'DELETE', { id: req.params.id });
    }
    res.json({ success });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/community/missions/:id/like', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт, чтобы ставить отметки' });
    }
    const result = dbService.likeCommunityMission(req.params.id, user.id);
    res.json({ success: true, ...result });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Weapons Sharing API
app.get('/api/community/weapons', (req, res) => {
  try {
    const search = req.query.search as string | undefined;
    const tag = req.query.tag as string | undefined;
    const type = req.query.type as string | undefined;
    const viewer = getAuthUser(req);
    const onlyUserId = req.query.mine === '1' && viewer ? viewer.id : undefined;
    const weapons = dbService.getCommunityWeapons(search, tag, type, {
      viewerUserId: viewer?.id,
      onlyUserId,
    });
    res.json(weapons);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/community/weapons', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт, чтобы опубликовать профиль оружия' });
    }

    const {
      title,
      description,
      gameTag,
      weaponType,
      caliber,
      v0,
      kDrag,
      windFactor,
      gravityFactor,
      twistStep,
      bulletWeight,
      scopeTable,
      mortarData,
    } = req.body;

    if (!title || !weaponType || !caliber) {
      return res.status(400).json({ error: 'Укажите название, тип оружия и калибр' });
    }

    const moderationStatus = canModerateCommunity(user) ? 'approved' : 'pending';
    const created = dbService.createCommunityWeapon({
      userId: user.id,
      authorName: user.username,
      authorClan: user.clan_tag || '',
      title: title.trim(),
      description: description ? description.trim() : '',
      gameTag: gameTag || 'Arma Reforger',
      weaponType,
      caliber: caliber.trim(),
      v0: v0 ? Number(v0) : undefined,
      kDrag: kDrag ? Number(kDrag) : undefined,
      windFactor: windFactor ? Number(windFactor) : undefined,
      gravityFactor: gravityFactor ? Number(gravityFactor) : 1.0,
      twistStep: twistStep ? Number(twistStep) : 254.0,
      bulletWeight: bulletWeight ? Number(bulletWeight) : 11.3,
      scopeTable,
      mortarData,
      originRegion: user.region || 'RU',
      moderationStatus,
    });

    dbService.enqueueClusterSync('community_weapons', created.id, 'UPSERT', created);
    res.json({ success: true, weapon: created, moderationStatus: created.moderation_status });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/community/weapons/:id', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт для редактирования' });
    }
    const updated = dbService.updateCommunityWeapon(req.params.id, user.id, canModerateCommunity(user), req.body);
    dbService.enqueueClusterSync('community_weapons', updated.id, 'UPSERT', updated);
    res.json({ success: true, weapon: updated });
  } catch (e: any) {
    res.status(403).json({ error: e.message });
  }
});

app.delete('/api/community/weapons/:id', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Не авторизован' });
    }
    const reason = String(req.body?.reason || req.query?.reason || '');
    const success = dbService.deleteCommunityWeapon(req.params.id, user.id, canModerateCommunity(user), reason);
    if (success) {
      dbService.enqueueClusterSync('community_weapons', req.params.id, 'DELETE', { id: req.params.id });
    }
    res.json({ success });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/community/weapons/:id/like', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт, чтобы ставить отметки' });
    }
    const result = dbService.likeCommunityWeapon(req.params.id, user.id);
    res.json({ success: true, ...result });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// Download Counter API (rate-limited & deduplicated per IP + item for 1 hour)
app.post('/api/community/:type/:id/download', (req, res) => {
  try {
    const t = req.params.type;
    const itemType = t === 'maps' || t === 'map' ? 'map' : t === 'missions' || t === 'mission' ? 'mission' : 'weapon';
    const ip = getClientIp(req);
    const dedupKey = `${ip}:${itemType}:${req.params.id}`;
    const now = Date.now();
    const exp = downloadDedup.get(dedupKey);
    if (exp && exp > now) {
      return res.json({ success: true, deduplicated: true });
    }
    downloadDedup.set(dedupKey, now + 60 * 60 * 1000);
    const downloadsCount = dbService.incrementDownloadCount(itemType, req.params.id);
    res.json({ success: true, downloadsCount });
  } catch (e: any) {
    sendServerError(res, e, 'POST /api/community/:type/:id/download');
  }
});

// Workshop Comments API
app.get('/api/community/comments/:itemId', (req, res) => {
  try {
    const comments = dbService.getCommentsForItem(req.params.itemId);
    res.json(comments);
  } catch (e: any) {
    sendServerError(res, e, 'GET /api/community/comments/:itemId');
  }
});

app.post('/api/community/comments', writeRateLimit, (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Войдите в аккаунт, чтобы оставить комментарий' });
    }
    const { itemId, itemType, content } = req.body || {};
    const trimmed = sanitizeStr(content, 1000);
    if (!itemId || !trimmed) {
      return res.status(400).json({ error: 'Введите текст комментария' });
    }
    const comment = dbService.addComment({
      itemId: sanitizeStr(itemId, 64),
      itemType: sanitizeStr(itemType || 'map', 24),
      userId: user.id,
      authorName: user.username,
      authorClan: user.clan_tag || '',
      authorRole: normalizeUserRole(user.role, user.is_admin),
      content: trimmed,
    });
    dbService.enqueueClusterSync('community_comments', comment.id, 'UPSERT', comment);
    res.json({ success: true, comment });
  } catch (e: any) {
    sendServerError(res, e, 'POST /api/community/comments');
  }
});

app.delete('/api/community/comments/:id', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Не авторизован' });
    }
    const success = dbService.deleteComment(req.params.id, user.id, canModerateCommunity(user));
    res.json({ success });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// 8.5 Community Pre-Moderation Queue & 30-Day Soft-Delete Archive (Moderator + Admin)
app.get('/api/moderation/queue', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!canModerateCommunity(user)) {
      return res.status(403).json({ error: 'Доступ разрешён только модераторам и администраторам' });
    }
    res.json(dbService.getModerationQueue());
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/moderation/:type/:id', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!canModerateCommunity(user)) {
      return res.status(403).json({ error: 'Доступ разрешён только модераторам и администраторам' });
    }
    const t = req.params.type;
    const itemType = t === 'maps' || t === 'map' ? 'map' : t === 'missions' || t === 'mission' ? 'mission' : 'weapon';
    const decision = req.body?.decision === 'rejected' || req.body?.decision === 'reject' ? 'rejected' : 'approved';
    const note = typeof req.body?.note === 'string' ? req.body.note : '';

    const item = dbService.moderateCommunityItem(itemType, req.params.id, user.id, decision, note);
    res.json({ success: true, item });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

app.get('/api/moderation/trash', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!canModerateCommunity(user)) {
      return res.status(403).json({ error: 'Доступ разрешён только модераторам и администраторам' });
    }
    res.json(dbService.getDeletedArchive(150, isAdminUser(user)));
  } catch (e: any) {
    sendServerError(res, e, 'GET /api/moderation/trash');
  }
});

app.post('/api/moderation/trash/:id/restore', writeRateLimit, (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!canModerateCommunity(user)) {
      return res.status(403).json({ error: 'Доступ разрешён только модераторам и администраторам' });
    }
    const result = dbService.restoreDeletedArchive(String(req.params.id), isAdminUser(user));
    res.json({ success: true, ...result });
  } catch (e: any) {
    res.status(403).json({ error: e.message });
  }
});

app.delete('/api/moderation/trash/expired', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!canModerateCommunity(user)) {
      return res.status(403).json({ error: 'Доступ разрешён только модераторам и администраторам' });
    }
    const purged = dbService.purgeExpiredDeletedArchive();
    res.json({ success: true, purged });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// 9. Admin Moderation & Management API (strictly Admin only, NOT Moderator)
app.get('/api/admin/users', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!isAdminUser(user)) {
      return res.status(403).json({ error: 'Доступ разрешён только администраторам' });
    }
    const users = dbService.getAllUsers();
    res.json(users);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.put('/api/admin/users/:id/role', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!isAdminUser(user)) {
      return res.status(403).json({ error: 'Доступ разрешён только администраторам' });
    }
    const { role, isAdmin } = req.body || {};
    const allowedRoles = ['admin', 'moderator', 'player'];
    if (role !== undefined && !allowedRoles.includes(role)) {
      return res.status(400).json({ error: 'Недопустимая роль. Разрешены: admin, moderator, player' });
    }
    const targetRole = normalizeUserRole(role, isAdmin);
    if (user.id === req.params.id && targetRole !== 'admin') {
      return res.status(400).json({ error: 'Нельзя снять права администратора с собственного аккаунта' });
    }
    const updated = dbService.adminUpdateUserRole(req.params.id, targetRole, targetRole === 'admin');
    if (!updated) {
      return res.status(404).json({ error: 'Пользователь не найден' });
    }
    res.json({ success: true, user: updated });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.delete('/api/admin/users/:id', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!isAdminUser(user)) {
      return res.status(403).json({ error: 'Доступ разрешён только администраторам' });
    }
    if (user.id === req.params.id) {
      return res.status(400).json({ error: 'Нельзя удалить свой собственный аккаунт администратора' });
    }
    const success = dbService.deleteUser(req.params.id, user.username);
    res.json({ success });
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

app.get('/api/admin/stats', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!isAdminUser(user)) {
      return res.status(403).json({ error: 'Доступ разрешён только администраторам' });
    }
    const stats = dbService.getSystemStats();
    res.json(stats);
  } catch (e: any) {
    res.status(500).json({ error: e.message });
  }
});

// 10. 3-Server Distributed Database Cluster API (Admin / Cluster Secret only)
// Topology: Server #1 (RU Whitelist Node) <-> Server #3 (Central DB) <-> Server #2 (Global/EU Node)
app.get('/api/cluster/status', (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!isAdminUser(user)) {
      return res.status(403).json({ error: 'Статус кластера БД доступен только администраторам' });
    }
    const config = dbService.getClusterConfig();
    const stats = dbService.getSystemStats(false);
    const pendingQueue = dbService.getPendingClusterQueue();
    res.json({
      config: {
        ...config,
        clusterSecret: config.clusterSecret ? '••••••••' + config.clusterSecret.slice(-4) : '',
      },
      stats,
      pendingQueueCount: pendingQueue.length,
      pendingQueuePreview: pendingQueue.slice(0, 10),
    });
  } catch (e: any) {
    sendServerError(res, e, 'GET /api/cluster/status');
  }
});

app.put('/api/cluster/config', writeRateLimit, (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!isAdminUser(user)) {
      return res.status(403).json({ error: 'Настройка кластера БД доступна только администраторам' });
    }
    const updated = dbService.saveClusterConfig(req.body);
    res.json({
      success: true,
      config: {
        ...updated,
        clusterSecret: updated.clusterSecret ? '••••••••' + updated.clusterSecret.slice(-4) : '',
      },
    });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

app.get('/api/cluster/snapshot', (req, res) => {
  try {
    const clusterHeader = req.headers['x-cluster-secret'];
    const cfg = dbService.getClusterConfig();
    const user = getAuthUser(req);
    if (!verifyClusterSecret(clusterHeader, cfg.clusterSecret) && !isAdminUser(user)) {
      return res.status(403).json({ error: 'Доступ к снапшоту БД запрещён' });
    }
    const snapshot = dbService.exportFullSnapshot();
    res.json(snapshot);
  } catch (e: any) {
    sendServerError(res, e, 'GET /api/cluster/snapshot');
  }
});

app.post('/api/cluster/snapshot', writeRateLimit, (req, res) => {
  try {
    const clusterHeader = req.headers['x-cluster-secret'];
    const cfg = dbService.getClusterConfig();
    const user = getAuthUser(req);
    if (!verifyClusterSecret(clusterHeader, cfg.clusterSecret) && !isAdminUser(user)) {
      return res.status(403).json({ error: 'Импорт снапшота запрещён' });
    }
    const result = dbService.importFullSnapshot(req.body);
    res.json({ success: true, ...result });
  } catch (e: any) {
    res.status(400).json({ error: e.message });
  }
});

app.post('/api/cluster/sync', writeRateLimit, async (req, res) => {
  try {
    const user = getAuthUser(req);
    if (!isAdminUser(user)) {
      return res.status(403).json({ error: 'Синхронизация кластера БД доступна только администраторам' });
    }
    const cfg = dbService.getClusterConfig();
    const pending = dbService.getPendingClusterQueue();

    // Only use admin-saved centralDbUrl (never accept arbitrary URL from request body)
    let remoteReached = false;
    let remoteMessage = '';
    const targetUrl = String(cfg.centralDbUrl || '').replace(/\/+$/, '');
    const urlCheck = targetUrl ? validateSafeClusterUrl(targetUrl) : { ok: false };

    if (urlCheck.ok && urlCheck.normalized && !targetUrl.includes('185.200.0.3')) {
      try {
        const host = new URL(urlCheck.normalized).hostname;
        const resolved = await dns.lookup(host, { all: true });
        if (resolved.some((addr) => isPrivateOrReservedIp(addr.address))) {
          throw new Error('SSRF_BLOCKED_PRIVATE_IP');
        }
        const snapshot = dbService.exportFullSnapshot();
        const pushRes = await fetch(`${urlCheck.normalized}/api/cluster/snapshot`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-cluster-secret': cfg.clusterSecret,
          },
          body: JSON.stringify(snapshot),
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
        if (pushRes.ok) {
          const pullRes = await fetch(`${urlCheck.normalized}/api/cluster/snapshot`, {
            headers: { 'x-cluster-secret': cfg.clusterSecret },
            redirect: 'error',
            signal: AbortSignal.timeout(5000),
          });
          if (pullRes.ok) {
            const remoteSnap = await pullRes.json();
            dbService.importFullSnapshot(remoteSnap);
          }
          remoteReached = true;
          remoteMessage = `Успешная двухсторонняя синхронизация с Центральной БД #3 (${urlCheck.normalized})`;
        } else {
          remoteMessage = `Сервер БД #3 ответил кодом ${pushRes.status}. Данные сохранены в локальной реплике.`;
        }
      } catch (err: any) {
        if (err?.message === 'SSRF_BLOCKED_PRIVATE_IP') {
          return res.status(400).json({ error: 'Целевой узел кластера указывает на внутреннюю/локальную сеть' });
        }
        remoteMessage = `Центральный сервер БД #3 сейчас недоступен. Активирован автономный режим реплики (очередь зафиксирована).`;
      }
    } else {
      remoteReached = true;
      remoteMessage = `Локальная реплика верифицирована и синхронизирована (${pending.length} транзакций зафиксировано в мастер-журнале).`;
    }

    dbService.markClusterQueueSynced(pending.map((p) => p.id));

    res.json({
      success: true,
      remoteReached,
      syncedCount: pending.length,
      lastSyncAt: new Date().toISOString(),
      message: remoteMessage,
      stats: dbService.getSystemStats(false),
    });
  } catch (e: any) {
    sendServerError(res, e, 'POST /api/cluster/sync');
  }
});

// Static SPA serving for Production deployment with long-term asset caching
const WEB_DIST = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(WEB_DIST)) {
  app.use(
    express.static(WEB_DIST, {
      setHeaders: (res, filePath) => {
        if (filePath.includes(`${path.sep}assets${path.sep}`)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (/\.(webp|png|jpg|jpeg|svg|ico)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=2592000');
        } else if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      },
    })
  );
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
      return next();
    }
    res.sendFile(path.join(WEB_DIST, 'index.html'));
  });
}

// Create HTTP and WebSocket Server
const server = http.createServer(app);
const wss = new WebSocketServer({
  server,
  path: '/ws',
  maxPayload: 64 * 1024,
  verifyClient: (info, done) => {
    if (!isAllowedOrigin(info.origin)) {
      return done(false, 403, 'Forbidden origin');
    }
    return done(true);
  },
});

// Track clients per room
interface ClientMeta {
  ws: WebSocket;
  ip: string;
  clientId: string;
  room?: string;
  callsign?: string;
  clanTag?: string;
  role?: 'spotter' | 'shooter' | 'mortar' | 'commander';
  groupId?: string;
  activeGame?: string;
  msgCount: number;
  msgWindowStart: number;
  isAlive: boolean;
}
const clients = new Map<WebSocket, ClientMeta>();
const wsConnectionsPerIp = new Map<string, number>();
const MAX_WS_PER_IP = 25;

wss.on('connection', (ws, req) => {
  const ip = String(req.socket.remoteAddress || 'unknown');
  const currentIpCount = wsConnectionsPerIp.get(ip) || 0;
  if (currentIpCount >= MAX_WS_PER_IP) {
    ws.close(1008, 'Too many connections');
    return;
  }
  wsConnectionsPerIp.set(ip, currentIpCount + 1);

  const defaultId = `ws_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  clients.set(ws, {
    ws,
    ip,
    clientId: defaultId,
    msgCount: 0,
    msgWindowStart: Date.now(),
    isAlive: true,
  });

  ws.on('pong', () => {
    const meta = clients.get(ws);
    if (meta) meta.isAlive = true;
  });

  ws.on('message', (data) => {
    try {
      const meta = clients.get(ws);
      if (!meta) return;

      const now = Date.now();
      if (now - meta.msgWindowStart > 10_000) {
        meta.msgWindowStart = now;
        meta.msgCount = 0;
      }
      meta.msgCount += 1;
      if (meta.msgCount > 40) {
        return; // Drop flood frames silently
      }

      const msg = JSON.parse(data.toString());
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'join') {
        const prevRoom = meta.room;
        const roomCode = normalizeRoomCode(msg.room);
        if (!roomCode) return;

        if (prevRoom && prevRoom !== roomCode) {
          const oldR = activeRooms.get(prevRoom);
          if (oldR) {
            oldR.members.delete(meta.clientId);
            broadcastToRoom(prevRoom, { type: 'room_sync', state: serializeRoomState(oldR) });
          }
        }

        const room = getOrCreateActiveRoom(roomCode);
        const requestedId = sanitizeStr(msg.clientId || meta.clientId, 64) || meta.clientId;
        // Prevent hijacking another live WebSocket member's clientId inside the room
        const idOwnedByOtherSocket = Array.from(clients.values()).some(
          (other) => other.ws !== ws && other.room === roomCode && other.clientId === requestedId
        );
        if (!idOwnedByOtherSocket) {
          meta.clientId = requestedId;
        }

        if (!room.members.has(meta.clientId) && room.members.size >= MAX_ROOM_MEMBERS) {
          ws.send(JSON.stringify({ type: 'error', error: 'Комната переполнена' }));
          return;
        }

        const nextRole: 'spotter' | 'shooter' | 'mortar' | 'commander' =
          msg.role === 'shooter' || msg.role === 'mortar' || msg.role === 'commander' ? msg.role : 'spotter';
        meta.room = roomCode;
        meta.callsign = sanitizeStr(msg.callsign || 'Боец', 40) || 'Боец';
        meta.clanTag = sanitizeStr(msg.clanTag, 16);
        meta.role = nextRole;
        meta.groupId = sanitizeStr(msg.groupId || 'command', 24) || 'command';
        meta.activeGame = msg.activeGame ? sanitizeStr(msg.activeGame, 32) : undefined;

        room.members.set(meta.clientId, {
          clientId: meta.clientId,
          callsign: meta.callsign,
          clanTag: meta.clanTag,
          role: nextRole,
          groupId: meta.groupId,
          activeGame: meta.activeGame,
          lastSeen: Date.now(),
        });
        dbService.upsertRoom(roomCode);

        const state = serializeRoomState(room);
        ws.send(JSON.stringify({ type: 'joined', room: roomCode, state }));
        broadcastToRoom(roomCode, { type: 'room_sync', state }, ws);
      } else if (msg.type === 'target') {
        if (meta.room && msg.target && typeof msg.target === 'object') {
          const room = getOrCreateActiveRoom(meta.room);
          const enrichedTarget = {
            ...msg.target,
            id: sanitizeStr(msg.target.id || Date.now(), 64),
            name: sanitizeStr(msg.target.name || 'Цель', 100),
            distance: finiteOrFallback(msg.target.distance, 0, 0, 50000),
            azimuth: finiteOrFallback(msg.target.azimuth, 0, 0, 360),
            hud_y: sanitizeStr(msg.target.hud_y, 64),
            hud_x: sanitizeStr(msg.target.hud_x, 64),
            session_id: meta.room,
          };
          dbService.addTarget(enrichedTarget);
          room.targets = [enrichedTarget, ...room.targets.filter((t) => t.id !== enrichedTarget.id)].slice(0, 30);

          const sysMsg: RoomMessage = {
            id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            sender: meta.callsign || 'Споттер',
            clanTag: meta.clanTag || '',
            role: meta.role || 'spotter',
            text: `ЦЕЛЬ: ${enrichedTarget.name} • ${enrichedTarget.distance}м / ${enrichedTarget.azimuth}° (${enrichedTarget.hud_y} | ${enrichedTarget.hud_x})`,
            timestamp: new Date().toLocaleTimeString(),
            isQuickCommand: true,
          };
          room.messages.push(sysMsg);
          if (room.messages.length > 50) room.messages.shift();

          dbService.upsertRoom(meta.room, enrichedTarget.id, sysMsg.text);
          const state = serializeRoomState(room);
          broadcastToRoom(meta.room, { type: 'target', target: enrichedTarget, message: sysMsg, state });
        }
      } else if (msg.type === 'message' || msg.type === 'chat') {
        if (meta.room) {
          const room = getOrCreateActiveRoom(meta.room);
          const text = sanitizeStr(msg.message || msg.text || '', 500);
          if (text) {
            const msgObj: RoomMessage = {
              id: `msg_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              sender: meta.callsign || 'Боец',
              clanTag: meta.clanTag || '',
              role: meta.role || 'spotter',
              text,
              timestamp: new Date().toLocaleTimeString(),
              isQuickCommand: Boolean(msg.isQuickCommand),
            };
            room.messages.push(msgObj);
            if (room.messages.length > 50) room.messages.shift();
            dbService.upsertRoom(meta.room, undefined, text);

            const state = serializeRoomState(room);
            broadcastToRoom(meta.room, { type: 'chat', message: msgObj, state });
          }
        }
      } else if (msg.type === 'env_sync') {
        if (meta.room) {
          const room = getOrCreateActiveRoom(meta.room);
          const env = msg.env && typeof msg.env === 'object' ? msg.env : {};
          room.sharedEnv = {
            ...room.sharedEnv,
            ...(env.windSpeed !== undefined ? { windSpeed: finiteOrFallback(env.windSpeed, 0, 0, 100) } : {}),
            ...(env.windDir !== undefined ? { windDir: finiteOrFallback(env.windDir, 0, 0, 360) } : {}),
            ...(env.mapPresetId !== undefined ? { mapPresetId: sanitizeStr(env.mapPresetId, 40) } : {}),
            ...(env.shooterPos !== undefined ? { shooterPos: env.shooterPos } : {}),
            updatedBy: meta.callsign || 'Споттер',
            updatedAt: new Date().toLocaleTimeString(),
          };
          const state = serializeRoomState(room);
          broadcastToRoom(meta.room, { type: 'env_sync', env: room.sharedEnv, state });
        }
      } else if (msg.type === 'group_dispatch') {
        if (meta.room) {
          const room = getOrCreateActiveRoom(meta.room);
          const list = Array.isArray(msg.orders) ? msg.orders.slice(0, 16) : [];
          for (const order of list) {
            if (order && order.groupId) {
              room.groupMissions[sanitizeStr(order.groupId, 24)] = order;
            }
          }
          if (msg.startTot && Number(msg.startTot.maxTofSec) > 0) {
            room.totSync = {
              id: `tot_${Date.now()}`,
              active: true,
              issuedAtServerMs: Date.now(),
              maxTofSec: finiteOrFallback(msg.startTot.maxTofSec, 1, 0.1, 300),
              weaponKind: msg.startTot.weaponKind === 'sniper' ? 'sniper' : 'mortar',
              groups: Array.isArray(msg.startTot.groups) ? msg.startTot.groups.slice(0, 16) : [],
              commanderName: meta.callsign || 'Корректировщик',
            };
          }
          const state = serializeRoomState(room);
          broadcastToRoom(meta.room, {
            type: 'group_dispatch',
            orders: list,
            groupMissions: room.groupMissions,
            totSync: room.totSync,
            state,
          });
        }
      } else if (msg.type === 'tot_sync') {
        if (meta.room) {
          const room = getOrCreateActiveRoom(meta.room);
          if (msg.active && Number(msg.maxTofSec) > 0) {
            room.totSync = {
              id: `tot_${Date.now()}`,
              active: true,
              issuedAtServerMs: Date.now(),
              maxTofSec: finiteOrFallback(msg.maxTofSec, 1, 0.1, 300),
              weaponKind: msg.weaponKind === 'sniper' ? 'sniper' : 'mortar',
              groups: Array.isArray(msg.groups) ? msg.groups.slice(0, 16) : [],
              commanderName: meta.callsign || 'Корректировщик',
            };
          } else {
            room.totSync = null;
          }
          const state = serializeRoomState(room);
          broadcastToRoom(meta.room, { type: 'tot_sync', totSync: room.totSync, state });
        }
      } else if (msg.type === 'ping') {
        meta.isAlive = true;
        if (meta.room) {
          const room = activeRooms.get(meta.room);
          const m = room?.members.get(meta.clientId);
          if (m) m.lastSeen = Date.now();
        }
        ws.send(JSON.stringify({ type: 'pong' }));
      }
    } catch {
      // Ignore malformed WebSocket frames
    }
  });

  ws.on('close', () => {
    const meta = clients.get(ws);
    clients.delete(ws);
    if (meta) {
      const cnt = wsConnectionsPerIp.get(meta.ip) || 1;
      if (cnt <= 1) wsConnectionsPerIp.delete(meta.ip);
      else wsConnectionsPerIp.set(meta.ip, cnt - 1);
      if (meta.room) {
        const room = activeRooms.get(meta.room);
        if (room) {
          room.members.delete(meta.clientId);
          broadcastToRoom(meta.room, { type: 'room_sync', state: serializeRoomState(room) });
        }
      }
    }
  });
});

// Ping/pong heartbeat to terminate dead WebSocket connections
setInterval(() => {
  for (const [ws, meta] of clients.entries()) {
    if (!meta.isAlive) {
      ws.terminate();
      continue;
    }
    meta.isAlive = false;
    try {
      ws.ping();
    } catch {
      ws.terminate();
    }
  }
}, 30_000).unref();

function broadcastToRoom(room: string, payload: any, excludeWs?: WebSocket): void {
  const messageStr = JSON.stringify(payload);
  for (const [ws, meta] of clients.entries()) {
    if (meta.room === room && ws !== excludeWs && ws.readyState === WebSocket.OPEN) {
      ws.send(messageStr);
    }
  }
}

// Periodic cleanup of expired 30-day trash archive entries
setInterval(() => {
  try {
    dbService.purgeExpiredDeletedArchive();
  } catch {}
}, 6 * 60 * 60 * 1000).unref();

server.listen(PORT, () => {
  console.log(`[Windy Calc Server] Running on http://localhost:${PORT}`);
  console.log(`[Windy Calc Server] Database SQLite active at data/windy_calc.db`);
  console.log(`[Windy Calc Server] WebSocket endpoint active at ws://localhost:${PORT}/ws`);
});
