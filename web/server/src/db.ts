import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_RIFLE_PROFILES,
  DEFAULT_MORTAR_PROFILES,
  SEEDED_MISSION_PRESETS,
  WeaponProfile,
  MortarProfile,
} from './defaults.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Ensure storage directory exists (server/data/)
const DATA_DIR = path.resolve(__dirname, '../data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = process.env.WINDY_DB_PATH
  ? path.resolve(process.env.WINDY_DB_PATH)
  : path.join(DATA_DIR, 'windy_calc.db');
const dbDir = path.dirname(DB_PATH);
if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}
export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA synchronous = NORMAL;');
db.exec('PRAGMA temp_store = MEMORY;');
db.exec('PRAGMA cache_size = -16000;');
try {
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA mmap_size = 67108864;');
} catch {}

// Load or auto-generate persistent 256-bit runtime secrets when env vars are unset
const SECRETS_FILE = path.join(dbDir, '.secrets.json');
function loadOrCreateRuntimeSecrets(): { sessionSecret: string; clusterSecret: string } {
  const envSession = process.env.SESSION_SECRET?.trim();
  const envCluster = process.env.CLUSTER_SECRET?.trim();
  let fileData: Record<string, string> = {};
  if (fs.existsSync(SECRETS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(SECRETS_FILE, 'utf-8'));
      if (parsed && typeof parsed === 'object') fileData = parsed;
    } catch {}
  }

  let dirty = false;
  let sessionSecret = envSession || (typeof fileData.sessionSecret === 'string' && fileData.sessionSecret.length >= 32 ? fileData.sessionSecret : '');
  let clusterSecret = envCluster || (typeof fileData.clusterSecret === 'string' && fileData.clusterSecret.length >= 32 ? fileData.clusterSecret : '');

  if (!sessionSecret) {
    sessionSecret = crypto.randomBytes(32).toString('hex');
    fileData.sessionSecret = sessionSecret;
    dirty = true;
  }
  if (!clusterSecret) {
    clusterSecret = crypto.randomBytes(32).toString('hex');
    fileData.clusterSecret = clusterSecret;
    dirty = true;
  }

  if (dirty && (!envSession || !envCluster)) {
    try {
      fs.writeFileSync(SECRETS_FILE, JSON.stringify(fileData, null, 2), { encoding: 'utf-8', mode: 0o600 });
    } catch {}
  }
  return { sessionSecret, clusterSecret };
}

const RUNTIME_SECRETS = loadOrCreateRuntimeSecrets();
export const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_PASSWORD_LENGTH = 128;

export function escapeSqlLike(input: string): string {
  return String(input).replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export function maskPostgresUrl(urlStr: string): string {
  try {
    const parsed = new URL(urlStr);
    if (parsed.password) {
      parsed.password = '****';
    }
    return parsed.toString();
  } catch {
    return urlStr.replace(/:([^:@/]+)@/, ':****@');
  }
}

export function isValidImageUrl(rawUrl: unknown): boolean {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 10 * 1024 * 1024) return false;
  if (/^\/maps\/[a-zA-Z0-9._-]+$/.test(trimmed)) return true;
  if (/^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function isPrivateOrReservedIp(ipRaw: string): boolean {
  const ip = ipRaw.toLowerCase().split('%')[0];
  if (!ip) return true;
  if (ip === '::1' || ip === '::' || ip.startsWith('fe80:') || ip.startsWith('fc') || ip.startsWith('fd')) {
    return true;
  }
  const v4Mapped = ip.startsWith('::ffff:') ? ip.slice(7) : ip;
  const parts = v4Mapped.split('.');
  if (parts.length !== 4) return ip.includes(':');
  const nums = parts.map((p) => Number(p));
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

export function validateSafeClusterUrl(rawUrl: unknown): { ok: boolean; normalized?: string; error?: string } {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    return { ok: false, error: 'URL кластера не задан' };
  }
  const trimmed = rawUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Некорректный формат URL кластера' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, error: 'Разрешены только протоколы HTTP и HTTPS' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Учётные данные в URL запрещены' };
  }
  const host = parsed.hostname.toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, error: 'Внутренние и локальные адреса запрещены' };
  }
  if (/^[\d.]+$/.test(host) || host.includes(':')) {
    if (isPrivateOrReservedIp(host)) {
      return { ok: false, error: 'Приватные или зарезервированные IP-адреса запрещены' };
    }
  }
  return { ok: true, normalized: parsed.origin };
}

export type UserRole = 'admin' | 'moderator' | 'player';
export type ModerationStatus = 'pending' | 'approved' | 'rejected';

const SOFT_DELETE_RETENTION_DAYS = 30;
const SOFT_DELETE_RETENTION_MS = SOFT_DELETE_RETENTION_DAYS * 24 * 60 * 60 * 1000;

const RESTORABLE_TABLES = new Set([
  'community_maps',
  'community_missions',
  'community_weapons',
  'community_comments',
  'targets',
  'rifle_profiles',
  'mortar_profiles',
  'users',
]);

function getTableColumnSet(tableName: string): Set<string> {
  if (!RESTORABLE_TABLES.has(tableName) && tableName !== 'likes') {
    throw new Error(`Unsupported archive table: ${tableName}`);
  }
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  return new Set(cols.map((c) => c.name));
}

function insertRowFromSnapshot(tableName: string, row: Record<string, any>): void {
  const allowedCols = getTableColumnSet(tableName);
  const keys = Object.keys(row).filter((k) => allowedCols.has(k));
  if (keys.length === 0) return;
  const placeholders = keys.map(() => '?').join(', ');
  const values = keys.map((k) => (row[k] === undefined ? null : row[k]));
  db.prepare(`INSERT OR REPLACE INTO ${tableName} (${keys.join(', ')}) VALUES (${placeholders})`).run(...values);
}

function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    try { db.exec('ROLLBACK'); } catch {}
    throw err;
  }
}

function archiveRecord(params: {
  originalTable: string;
  originalId: string;
  itemType: string;
  title: string;
  authorId?: string;
  deletedBy?: string;
  reason?: string;
  payload: any;
  related?: any;
}): string {
  const archiveId = crypto.randomUUID();
  const nowMs = Date.now();
  const deletedAt = new Date(nowMs).toISOString();
  const purgeAfter = new Date(nowMs + SOFT_DELETE_RETENTION_MS).toISOString();
  db.prepare(`
    INSERT INTO deleted_content_archive (
      id, original_table, original_id, item_type, title,
      author_id, deleted_by, reason, payload_json, related_json,
      deleted_at, purge_after
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    archiveId,
    params.originalTable,
    params.originalId,
    params.itemType,
    params.title,
    params.authorId || '',
    params.deletedBy || '',
    params.reason || '',
    JSON.stringify(params.payload || {}),
    JSON.stringify(params.related || {}),
    deletedAt,
    purgeAfter
  );
  return archiveId;
}

function formatMissionRow(row: any): any {
  return {
    ...row,
    targets: JSON.parse(row.targets_json || '[]'),
  };
}

function formatWeaponRow(row: any): any {
  return {
    ...row,
    scope_table: row.scope_table_json ? JSON.parse(row.scope_table_json) : null,
    mortar_data: row.mortar_data_json ? JSON.parse(row.mortar_data_json) : null,
  };
}

/** Normalizes persisted or incoming user roles strictly to admin, moderator, or player. */
export function normalizeUserRole(role?: string | null, isAdmin?: boolean | number | null): UserRole {
  if (Boolean(isAdmin) || role === 'admin') return 'admin';
  if (role === 'moderator') return 'moderator';
  return 'player';
}

/** Checks whether a user has community moderation rights (moderator or admin). */
export function canModerateCommunity(
  user?: { role?: string | null; is_admin?: boolean | number | null } | null
): boolean {
  if (!user) return false;
  const role = normalizeUserRole(user.role, user.is_admin);
  return role === 'admin' || role === 'moderator';
}

function formatUserRecord<T extends { role?: string | null; is_admin?: boolean | number | null }>(
  row: T
): T & { role: UserRole; is_admin: boolean } {
  const role = normalizeUserRole(row.role, row.is_admin);
  return {
    ...row,
    role,
    is_admin: role === 'admin',
  };
}

// Initialize schema
export function initDatabase(): void {
  // 1. Rifle profiles
  db.exec(`
    CREATE TABLE IF NOT EXISTS rifle_profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      v0 REAL NOT NULL,
      k_drag REAL NOT NULL,
      wind_factor REAL NOT NULL,
      gravity_factor REAL DEFAULT 1.0,
      twist_step REAL DEFAULT 254.0,
      bullet_weight REAL DEFAULT 11.3,
      caliber TEXT DEFAULT '.308 Win',
      scope_table TEXT NOT NULL,
      is_default INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // 2. Mortar profiles
  db.exec(`
    CREATE TABLE IF NOT EXISTS mortar_profiles (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      caliber REAL NOT NULL,
      min_range REAL NOT NULL,
      max_range REAL NOT NULL,
      mil_type TEXT NOT NULL,
      charges TEXT NOT NULL,
      elevation_table TEXT,
      is_default INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // 3. Targets (Firing solutions log)
  db.exec(`
    CREATE TABLE IF NOT EXISTS targets (
      id TEXT PRIMARY KEY,
      session_id TEXT,
      num INTEGER NOT NULL,
      name TEXT NOT NULL,
      distance REAL NOT NULL,
      azimuth REAL NOT NULL,
      target_pos_y TEXT NOT NULL,
      target_pos_x TEXT NOT NULL,
      weapon TEXT NOT NULL,
      time_of_flight REAL NOT NULL,
      hud_y TEXT NOT NULL,
      hud_x TEXT NOT NULL,
      description TEXT,
      created_at TEXT NOT NULL
    );
  `);

  // 4. Collaborative Rooms (Spotter <-> Shooter HUD)
  db.exec(`
    CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY,
      last_target_id TEXT,
      last_message TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);

  // 5. General App Settings & Metadata
  db.exec(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );
  `);

  // 6. Users & Accounts
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      salt TEXT NOT NULL,
      role TEXT DEFAULT 'player',
      is_admin INTEGER DEFAULT 0,
      avatar_color TEXT DEFAULT '#3b82f6',
      created_at TEXT NOT NULL
    );
  `);

  // Migration: ensure extended user columns exist
  const userMigrations = [
    `ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0;`,
    `ALTER TABLE users ADD COLUMN bio TEXT DEFAULT '';`,
    `ALTER TABLE users ADD COLUMN clan_tag TEXT DEFAULT '';`,
    `ALTER TABLE users ADD COLUMN preferred_game TEXT DEFAULT 'Arma Reforger';`,
    `ALTER TABLE users ADD COLUMN region TEXT DEFAULT 'RU';`,
    `ALTER TABLE users ADD COLUMN updated_at TEXT DEFAULT '';`,
  ];
  for (const sql of userMigrations) {
    try { db.exec(sql); } catch {}
  }

  // Migration: strictly enforce roles 'admin', 'moderator', or 'player' only
  try {
    db.exec(`
      UPDATE users SET role = 'admin', is_admin = 1 WHERE is_admin = 1 OR role = 'admin';
      UPDATE users SET is_admin = 0 WHERE role = 'moderator';
      UPDATE users SET role = 'player', is_admin = 0 WHERE (is_admin = 0 OR is_admin IS NULL) AND role NOT IN ('admin', 'moderator');
    `);
  } catch {}

  // 7. Community Shared Maps (Custom locations, games, workshop)
  // 7. Community Shared Maps
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_maps (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      image_url TEXT NOT NULL,
      scale_px_per_km REAL NOT NULL,
      grid_size_m REAL DEFAULT 1000,
      game_tag TEXT DEFAULT 'Arma Reforger',
      likes_count INTEGER DEFAULT 0,
      downloads_count INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT,
      origin_region TEXT DEFAULT 'RU',
      author_clan TEXT DEFAULT '',
      moderation_status TEXT DEFAULT 'pending',
      moderation_note TEXT DEFAULT '',
      moderated_by TEXT DEFAULT '',
      moderated_at TEXT DEFAULT ''
    );
  `);

  // 8. Community Shared Firing Missions & Spotter Coordinates
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_missions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      map_name TEXT NOT NULL,
      map_preset_id TEXT NOT NULL,
      targets_json TEXT NOT NULL,
      likes_count INTEGER DEFAULT 0,
      downloads_count INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT,
      origin_region TEXT DEFAULT 'RU',
      author_clan TEXT DEFAULT '',
      moderation_status TEXT DEFAULT 'pending',
      moderation_note TEXT DEFAULT '',
      moderated_by TEXT DEFAULT '',
      moderated_at TEXT DEFAULT ''
    );
  `);

  // 9. Likes Tracking
  db.exec(`
    CREATE TABLE IF NOT EXISTS likes (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      item_id TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE(user_id, item_id)
    );
  `);

  // 10. Community Shared Weapon Profiles (Rifles & Mortars)
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_weapons (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      title TEXT NOT NULL,
      description TEXT,
      game_tag TEXT DEFAULT 'Arma Reforger',
      weapon_type TEXT NOT NULL,
      caliber TEXT NOT NULL,
      v0 REAL,
      k_drag REAL,
      wind_factor REAL,
      gravity_factor REAL DEFAULT 1.0,
      twist_step REAL DEFAULT 254.0,
      bullet_weight REAL DEFAULT 11.3,
      scope_table_json TEXT,
      mortar_data_json TEXT,
      likes_count INTEGER DEFAULT 0,
      downloads_count INTEGER DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT,
      origin_region TEXT DEFAULT 'RU',
      author_clan TEXT DEFAULT '',
      moderation_status TEXT DEFAULT 'pending',
      moderation_note TEXT DEFAULT '',
      moderated_by TEXT DEFAULT '',
      moderated_at TEXT DEFAULT ''
    );
  `);

  // Safe migrations for existing workshop tables
  const workshopMigrations = [
    `ALTER TABLE community_maps ADD COLUMN updated_at TEXT;`,
    `ALTER TABLE community_maps ADD COLUMN origin_region TEXT DEFAULT 'RU';`,
    `ALTER TABLE community_maps ADD COLUMN author_clan TEXT DEFAULT '';`,
    `ALTER TABLE community_maps ADD COLUMN moderation_status TEXT DEFAULT 'approved';`,
    `ALTER TABLE community_maps ADD COLUMN moderation_note TEXT DEFAULT '';`,
    `ALTER TABLE community_maps ADD COLUMN moderated_by TEXT DEFAULT '';`,
    `ALTER TABLE community_maps ADD COLUMN moderated_at TEXT DEFAULT '';`,
    `ALTER TABLE community_missions ADD COLUMN updated_at TEXT;`,
    `ALTER TABLE community_missions ADD COLUMN origin_region TEXT DEFAULT 'RU';`,
    `ALTER TABLE community_missions ADD COLUMN author_clan TEXT DEFAULT '';`,
    `ALTER TABLE community_missions ADD COLUMN moderation_status TEXT DEFAULT 'approved';`,
    `ALTER TABLE community_missions ADD COLUMN moderation_note TEXT DEFAULT '';`,
    `ALTER TABLE community_missions ADD COLUMN moderated_by TEXT DEFAULT '';`,
    `ALTER TABLE community_missions ADD COLUMN moderated_at TEXT DEFAULT '';`,
    `ALTER TABLE community_weapons ADD COLUMN updated_at TEXT;`,
    `ALTER TABLE community_weapons ADD COLUMN origin_region TEXT DEFAULT 'RU';`,
    `ALTER TABLE community_weapons ADD COLUMN author_clan TEXT DEFAULT '';`,
    `ALTER TABLE community_weapons ADD COLUMN moderation_status TEXT DEFAULT 'approved';`,
    `ALTER TABLE community_weapons ADD COLUMN moderation_note TEXT DEFAULT '';`,
    `ALTER TABLE community_weapons ADD COLUMN moderated_by TEXT DEFAULT '';`,
    `ALTER TABLE community_weapons ADD COLUMN moderated_at TEXT DEFAULT '';`,
  ];
  for (const sql of workshopMigrations) {
    try { db.exec(sql); } catch {}
  }

  // Normalize scales for re-stitched official Plan-Ops maps if old broken default scale was stored
  const mapScaleFixes = [
    ['/maps/altis.webp', 133, 109],
    ['/maps/stratis.webp', 500, 440],
    ['/maps/malden.webp', 320, 232],
    ['/maps/chernarus.webp', 266, 252],
    ['/maps/livonia.webp', 320, 445],
  ] as const;
  const fixScaleStmt = db.prepare('UPDATE community_maps SET scale_px_per_km = ? WHERE image_url = ? AND scale_px_per_km = ?');
  for (const [imgUrl, oldScale, newScale] of mapScaleFixes) {
    try { fixScaleStmt.run(newScale, imgUrl, oldScale); } catch {}
  }

  // Upgrade legacy seeded test missions that lacked real map anchor pixel coordinates
  try {
    const isNumField = (v: unknown) =>
      v !== undefined && v !== null && String(v).trim() !== '' && Number.isFinite(Number(v));
    const existingMissions = db
      .prepare('SELECT id, title, map_preset_id, targets_json FROM community_missions')
      .all() as Array<{ id: string; title: string; map_preset_id: string; targets_json: string }>;
    const updateMissionStmt = db.prepare(
      'UPDATE community_missions SET title = ?, description = ?, map_name = ?, targets_json = ? WHERE id = ?'
    );
    for (const row of existingMissions) {
      const preset = SEEDED_MISSION_PRESETS.find(
        (p) => p.mapPresetId === row.map_preset_id && row.title.includes(p.legacyTitleKeyword)
      );
      if (!preset) continue;
      let parsed: any[] = [];
      try {
        parsed = JSON.parse(row.targets_json || '[]');
      } catch {}
      const hasPixelCoords =
        Array.isArray(parsed) &&
        parsed.length > 0 &&
        isNumField(parsed[0]?.start_pos_x) &&
        isNumField(parsed[0]?.start_pos_y) &&
        isNumField(parsed[0]?.target_pos_x) &&
        isNumField(parsed[0]?.target_pos_y);
      if (!hasPixelCoords) {
        updateMissionStmt.run(
          preset.title,
          preset.desc,
          preset.mapName,
          JSON.stringify(preset.targets),
          row.id
        );
      }
    }
  } catch {}

  // 11. Workshop Comments & Reviews
  db.exec(`
    CREATE TABLE IF NOT EXISTS community_comments (
      id TEXT PRIMARY KEY,
      item_id TEXT NOT NULL,
      item_type TEXT NOT NULL,
      user_id TEXT NOT NULL,
      author_name TEXT NOT NULL,
      author_clan TEXT DEFAULT '',
      author_role TEXT DEFAULT 'sniper',
      content TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  // 12. Multi-Server Cluster Sync Queue (Server #1 RU <-> Server #3 Central DB <-> Server #2 Global)
  db.exec(`
    CREATE TABLE IF NOT EXISTS cluster_sync_queue (
      id TEXT PRIMARY KEY,
      table_name TEXT NOT NULL,
      record_id TEXT NOT NULL,
      action TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      origin_node TEXT NOT NULL,
      created_at TEXT NOT NULL,
      synced INTEGER DEFAULT 0
    );
  `);

  // 13. 30-Day Soft-Delete Trash Archive
  db.exec(`
    CREATE TABLE IF NOT EXISTS deleted_content_archive (
      id TEXT PRIMARY KEY,
      original_table TEXT NOT NULL,
      original_id TEXT NOT NULL,
      item_type TEXT NOT NULL,
      title TEXT NOT NULL,
      author_id TEXT DEFAULT '',
      deleted_by TEXT DEFAULT '',
      reason TEXT DEFAULT '',
      payload_json TEXT NOT NULL,
      related_json TEXT DEFAULT '{}',
      deleted_at TEXT NOT NULL,
      purge_after TEXT NOT NULL
    );
  `);

  try {
    db.prepare('DELETE FROM deleted_content_archive WHERE purge_after <= ?').run(new Date().toISOString());
  } catch {}

  // Performance indexes for frequent queries, filters, and joins
  const indexes = [
    `CREATE INDEX IF NOT EXISTS idx_targets_session_num ON targets(session_id, num DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_targets_created ON targets(created_at DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_maps_mod_created ON community_maps(moderation_status, created_at DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_maps_user_created ON community_maps(user_id, created_at DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_missions_mod_created ON community_missions(moderation_status, created_at DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_missions_user_created ON community_missions(user_id, created_at DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_weapons_mod_created ON community_weapons(moderation_status, created_at DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_weapons_user_created ON community_weapons(user_id, created_at DESC);`,
    `CREATE INDEX IF NOT EXISTS idx_comments_item_created ON community_comments(item_id, created_at ASC);`,
    `CREATE INDEX IF NOT EXISTS idx_comments_user ON community_comments(user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_likes_user ON likes(user_id);`,
    `CREATE INDEX IF NOT EXISTS idx_likes_item ON likes(item_id);`,
    `CREATE INDEX IF NOT EXISTS idx_cluster_sync_pending ON cluster_sync_queue(synced, created_at ASC);`,
    `CREATE INDEX IF NOT EXISTS idx_archive_purge_deleted ON deleted_content_archive(purge_after, deleted_at DESC);`,
  ];
  for (const idxSql of indexes) {
    try { db.exec(idxSql); } catch {}
  }

  seedDefaultsIfEmpty();
}

function seedDefaultsIfEmpty(): void {
  // Seed rifles if empty
  const rifleCountStmt = db.prepare('SELECT count(*) as cnt FROM rifle_profiles');
  const rifleCount = (rifleCountStmt.get() as { cnt: number }).cnt;

  if (rifleCount === 0) {
    const insertRifle = db.prepare(`
      INSERT INTO rifle_profiles (
        id, name, v0, k_drag, wind_factor, gravity_factor, twist_step,
        bullet_weight, caliber, scope_table, is_default, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = new Date().toISOString();
    for (const p of Object.values(DEFAULT_RIFLE_PROFILES)) {
      insertRifle.run(
        p.id,
        p.name,
        p.v0,
        p.k_drag,
        p.wind_factor,
        p.gravity_factor ?? 1.0,
        p.twist_step ?? 254.0,
        p.bullet_weight ?? 11.3,
        p.caliber ?? '.308 Win',
        JSON.stringify(p.scope_table),
        1,
        now,
        now
      );
    }
  }

  // Seed mortars if empty
  const mortarCountStmt = db.prepare('SELECT count(*) as cnt FROM mortar_profiles');
  const mortarCount = (mortarCountStmt.get() as { cnt: number }).cnt;

  if (mortarCount === 0) {
    const insertMortar = db.prepare(`
      INSERT INTO mortar_profiles (
        id, name, caliber, min_range, max_range, mil_type,
        charges, elevation_table, is_default, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const now = new Date().toISOString();
    for (const m of Object.values(DEFAULT_MORTAR_PROFILES)) {
      insertMortar.run(
        m.id,
        m.name,
        m.caliber,
        m.minRange,
        m.maxRange,
        m.milType,
        JSON.stringify(m.charges),
        m.elevationTable ? JSON.stringify(m.elevationTable) : null,
        1,
        now,
        now
      );
    }
  }
}

// Database Operations Helper
export const dbService = {
  // Rifles
  getRifles(): WeaponProfile[] {
    const rows = db.prepare('SELECT * FROM rifle_profiles ORDER BY is_default DESC, name ASC').all() as any[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      v0: r.v0,
      k_drag: r.k_drag,
      wind_factor: r.wind_factor,
      gravity_factor: r.gravity_factor,
      twist_step: r.twist_step,
      bullet_weight: r.bullet_weight,
      caliber: r.caliber,
      scope_table: JSON.parse(r.scope_table),
      is_default: Boolean(r.is_default),
    }));
  },

  upsertRifle(p: WeaponProfile, allowDefaultOverride: boolean = false): void {
    const now = new Date().toISOString();
    const existing = db.prepare('SELECT id, is_default FROM rifle_profiles WHERE id = ?').get(p.id) as any;
    if (existing) {
      if (existing.is_default && !allowDefaultOverride) {
        throw new Error('Изменение встроенного профиля винтовки разрешено только администратору');
      }
      db.prepare(`
        UPDATE rifle_profiles SET
          name = ?, v0 = ?, k_drag = ?, wind_factor = ?, gravity_factor = ?,
          twist_step = ?, bullet_weight = ?, caliber = ?, scope_table = ?, updated_at = ?
        WHERE id = ?
      `).run(
        p.name,
        p.v0,
        p.k_drag,
        p.wind_factor,
        p.gravity_factor ?? 1.0,
        p.twist_step ?? 254.0,
        p.bullet_weight ?? 11.3,
        p.caliber ?? '.308 Win',
        JSON.stringify(p.scope_table),
        now,
        p.id
      );
    } else {
      db.prepare(`
        INSERT INTO rifle_profiles (
          id, name, v0, k_drag, wind_factor, gravity_factor, twist_step,
          bullet_weight, caliber, scope_table, is_default, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        p.id,
        p.name,
        p.v0,
        p.k_drag,
        p.wind_factor,
        p.gravity_factor ?? 1.0,
        p.twist_step ?? 254.0,
        p.bullet_weight ?? 11.3,
        p.caliber ?? '.308 Win',
        JSON.stringify(p.scope_table),
        allowDefaultOverride && p.is_default ? 1 : 0,
        now,
        now
      );
    }
  },

  deleteRifle(id: string, deletedBy: string = 'system'): void {
    const row = db.prepare('SELECT * FROM rifle_profiles WHERE id = ? AND is_default = 0').get(id) as any;
    if (!row) return;
    withTransaction(() => {
      archiveRecord({
        originalTable: 'rifle_profiles',
        originalId: id,
        itemType: 'rifle_profile',
        title: row.name,
        deletedBy,
        payload: row,
      });
      db.prepare('DELETE FROM rifle_profiles WHERE id = ? AND is_default = 0').run(id);
    });
  },

  // Mortars
  getMortars(): MortarProfile[] {
    const rows = db.prepare('SELECT * FROM mortar_profiles ORDER BY is_default DESC, name ASC').all() as any[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      caliber: r.caliber,
      minRange: r.min_range,
      maxRange: r.max_range,
      milType: r.mil_type,
      charges: JSON.parse(r.charges),
      elevationTable: r.elevation_table ? JSON.parse(r.elevation_table) : undefined,
      is_default: Boolean(r.is_default),
    }));
  },

  upsertMortar(m: MortarProfile, allowDefaultOverride: boolean = false): void {
    const now = new Date().toISOString();
    const existing = db.prepare('SELECT id, is_default FROM mortar_profiles WHERE id = ?').get(m.id) as any;
    if (existing) {
      if (existing.is_default && !allowDefaultOverride) {
        throw new Error('Изменение встроенного профиля миномёта разрешено только администратору');
      }
      db.prepare(`
        UPDATE mortar_profiles SET
          name = ?, caliber = ?, min_range = ?, max_range = ?,
          mil_type = ?, charges = ?, elevation_table = ?, updated_at = ?
        WHERE id = ?
      `).run(
        m.name,
        m.caliber,
        m.minRange,
        m.maxRange,
        m.milType,
        JSON.stringify(m.charges),
        m.elevationTable ? JSON.stringify(m.elevationTable) : null,
        now,
        m.id
      );
    } else {
      db.prepare(`
        INSERT INTO mortar_profiles (
          id, name, caliber, min_range, max_range, mil_type,
          charges, elevation_table, is_default, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        m.id,
        m.name,
        m.caliber,
        m.minRange,
        m.maxRange,
        m.milType,
        JSON.stringify(m.charges),
        m.elevationTable ? JSON.stringify(m.elevationTable) : null,
        allowDefaultOverride && m.is_default ? 1 : 0,
        now,
        now
      );
    }
  },

  deleteMortar(id: string, deletedBy: string = 'system'): void {
    const row = db.prepare('SELECT * FROM mortar_profiles WHERE id = ? AND is_default = 0').get(id) as any;
    if (!row) return;
    withTransaction(() => {
      archiveRecord({
        originalTable: 'mortar_profiles',
        originalId: id,
        itemType: 'mortar_profile',
        title: row.name,
        deletedBy,
        payload: row,
      });
      db.prepare('DELETE FROM mortar_profiles WHERE id = ? AND is_default = 0').run(id);
    });
  },

  // Targets
  getTargets(sessionId?: string): any[] {
    if (sessionId) {
      return db.prepare('SELECT * FROM targets WHERE session_id = ? ORDER BY num DESC').all(sessionId);
    }
    return db.prepare('SELECT * FROM targets WHERE session_id IS NULL ORDER BY num DESC LIMIT 100').all();
  },

  addTarget(tgt: any): void {
    db.prepare(`
      INSERT OR REPLACE INTO targets (
        id, session_id, num, name, distance, azimuth, target_pos_y,
        target_pos_x, weapon, time_of_flight, hud_y, hud_x, description, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      tgt.id,
      tgt.session_id ?? null,
      tgt.num,
      tgt.name,
      tgt.distance,
      tgt.azimuth,
      tgt.target_pos_y,
      tgt.target_pos_x,
      tgt.weapon,
      tgt.time_of_flight,
      tgt.hud_y,
      tgt.hud_x,
      tgt.description ?? null,
      tgt.created_at ?? new Date().toISOString()
    );
  },

  deleteTarget(id: string, deletedBy: string = 'system'): void {
    const row = db.prepare('SELECT * FROM targets WHERE id = ?').get(id) as any;
    if (!row) return;
    withTransaction(() => {
      archiveRecord({
        originalTable: 'targets',
        originalId: id,
        itemType: 'target',
        title: row.name || `Цель #${row.num}`,
        deletedBy,
        payload: row,
      });
      db.prepare('DELETE FROM targets WHERE id = ?').run(id);
    });
  },

  clearTargets(deletedBy: string = 'system', sessionId?: string): void {
    const rows = (
      sessionId
        ? db.prepare('SELECT * FROM targets WHERE session_id = ?').all(sessionId)
        : db.prepare('SELECT * FROM targets').all()
    ) as any[];
    if (rows.length === 0) return;
    withTransaction(() => {
      for (const row of rows) {
        archiveRecord({
          originalTable: 'targets',
          originalId: row.id,
          itemType: 'target',
          title: row.name || `Цель #${row.num}`,
          deletedBy,
          reason: sessionId ? `Очистка целей комнаты ${sessionId}` : 'Очистка журнала целей',
          payload: row,
        });
      }
      if (sessionId) {
        db.prepare('DELETE FROM targets WHERE session_id = ?').run(sessionId);
      } else {
        db.prepare('DELETE FROM targets').run();
      }
    });
  },

  // Rooms
  upsertRoom(code: string, lastTargetId?: string, lastMessage?: string): any {
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO rooms (code, last_target_id, last_message, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(code) DO UPDATE SET
        last_target_id = coalesce(excluded.last_target_id, rooms.last_target_id),
        last_message = coalesce(excluded.last_message, rooms.last_message),
        updated_at = excluded.updated_at
    `).run(code, lastTargetId ?? null, lastMessage ?? null, now, now);

    return db.prepare('SELECT * FROM rooms WHERE code = ?').get(code);
  },

  getRoom(code: string): any {
    return db.prepare('SELECT * FROM rooms WHERE code = ?').get(code);
  },

  // Settings
  getSetting(key: string): string | null {
    const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row ? row.value : null;
  },

  setSetting(key: string, value: string): void {
    db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)').run(key, value);
  },

  // Users & Authentication
  createUser(
    username: string,
    passwordHash: string,
    salt: string,
    role: string = 'player',
    isAdmin: boolean = false,
    extra?: { clanTag?: string; bio?: string; preferredGame?: string; region?: string }
  ): any {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const finalRole = normalizeUserRole(role, isAdmin);
    const is_admin_val = finalRole === 'admin' ? 1 : 0;

    const colors = ['#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4'];
    const avatarColor =
      finalRole === 'admin'
        ? '#ef4444'
        : finalRole === 'moderator'
        ? '#10b981'
        : colors[Math.floor(Math.random() * colors.length)];
    const clanTag = (extra?.clanTag || '').trim().toUpperCase();
    const bio = (extra?.bio || '').trim();
    const preferredGame = extra?.preferredGame || 'Arma Reforger';
    const region = extra?.region || process.env.NODE_REGION || 'RU';

    db.prepare(`
      INSERT INTO users (
        id, username, password_hash, salt, role, is_admin, avatar_color,
        bio, clan_tag, preferred_game, region, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      username.trim(),
      passwordHash,
      salt,
      finalRole,
      is_admin_val,
      avatarColor,
      bio,
      clanTag,
      preferredGame,
      region,
      now,
      now
    );

    return {
      id,
      username: username.trim(),
      role: finalRole,
      is_admin: Boolean(is_admin_val),
      avatar_color: avatarColor,
      bio,
      clan_tag: clanTag,
      preferred_game: preferredGame,
      region,
      created_at: now,
      updated_at: now,
    };
  },

  findUserByUsername(username: string): any {
    const row = db.prepare('SELECT * FROM users WHERE LOWER(username) = LOWER(?)').get(username.trim()) as any;
    if (!row) return null;
    return formatUserRecord(row);
  },

  findUserById(id: string): any {
    const row = db.prepare(`
      SELECT id, username, role, is_admin, avatar_color, bio, clan_tag, preferred_game, region, created_at, updated_at
      FROM users WHERE id = ?
    `).get(id) as any;
    if (!row) return null;
    return formatUserRecord(row);
  },

  findUserFullById(id: string): any {
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
    if (!row) return null;
    return formatUserRecord(row);
  },

  updateUserProfile(
    userId: string,
    data: {
      username?: string;
      bio?: string;
      clanTag?: string;
      preferredGame?: string;
      role?: string;
      avatarColor?: string;
      region?: string;
    }
  ): any {
    const existing = this.findUserById(userId);
    if (!existing) throw new Error('Пользователь не найден');

    const newUsername = data.username ? data.username.trim() : existing.username;
    if (newUsername.toLowerCase() !== existing.username.toLowerCase()) {
      const taken = this.findUserByUsername(newUsername);
      if (taken && taken.id !== userId) {
        throw new Error('Этот позывной уже занят другим бойцом');
      }
    }

    const now = new Date().toISOString();
    const newBio = data.bio !== undefined ? data.bio.trim() : (existing.bio || '');
    const newClan = data.clanTag !== undefined ? data.clanTag.trim().toUpperCase() : (existing.clan_tag || '');
    const newGame = data.preferredGame || existing.preferred_game || 'Arma Reforger';
    const newRole = normalizeUserRole(existing.role, existing.is_admin);
    const newColor = data.avatarColor || existing.avatar_color || '#3b82f6';
    const newRegion = data.region || existing.region || 'RU';

    db.prepare(`
      UPDATE users SET
        username = ?, bio = ?, clan_tag = ?, preferred_game = ?,
        role = ?, avatar_color = ?, region = ?, updated_at = ?
      WHERE id = ?
    `).run(newUsername, newBio, newClan, newGame, newRole, newColor, newRegion, now, userId);

    // Cascade updated author_name & author_clan to workshop items
    db.prepare('UPDATE community_maps SET author_name = ?, author_clan = ? WHERE user_id = ?').run(newUsername, newClan, userId);
    db.prepare('UPDATE community_missions SET author_name = ?, author_clan = ? WHERE user_id = ?').run(newUsername, newClan, userId);
    db.prepare('UPDATE community_weapons SET author_name = ?, author_clan = ? WHERE user_id = ?').run(newUsername, newClan, userId);
    db.prepare('UPDATE community_comments SET author_name = ?, author_clan = ?, author_role = ? WHERE user_id = ?').run(newUsername, newClan, newRole, userId);

    return this.findUserById(userId);
  },

  changeUserPassword(userId: string, passwordHash: string, salt: string): void {
    const now = new Date().toISOString();
    db.prepare('UPDATE users SET password_hash = ?, salt = ?, updated_at = ? WHERE id = ?').run(passwordHash, salt, now, userId);
  },

  adminUpdateUserRole(targetUserId: string, role: string, isAdmin: boolean = false): any {
    const now = new Date().toISOString();
    const finalRole = normalizeUserRole(role, isAdmin);
    const is_admin_val = finalRole === 'admin' ? 1 : 0;
    db.prepare('UPDATE users SET role = ?, is_admin = ?, updated_at = ? WHERE id = ?').run(finalRole, is_admin_val, now, targetUserId);
    db.prepare('UPDATE community_comments SET author_role = ? WHERE user_id = ?').run(finalRole, targetUserId);
    return this.findUserById(targetUserId);
  },

  getUserStats(userId: string): any {
    const mapsRow = db.prepare('SELECT count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_maps WHERE user_id = ?').get(userId) as any;
    const missionsRow = db.prepare('SELECT count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_missions WHERE user_id = ?').get(userId) as any;
    const weaponsRow = db.prepare('SELECT count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_weapons WHERE user_id = ?').get(userId) as any;
    const commentsCount = (db.prepare('SELECT count(*) as cnt FROM community_comments WHERE user_id = ?').get(userId) as any)?.cnt || 0;

    return {
      mapsCount: mapsRow?.cnt || 0,
      missionsCount: missionsRow?.cnt || 0,
      weaponsCount: weaponsRow?.cnt || 0,
      commentsCount,
      totalItems: (mapsRow?.cnt || 0) + (missionsRow?.cnt || 0) + (weaponsRow?.cnt || 0),
      totalLikesReceived: (mapsRow?.likes || 0) + (missionsRow?.likes || 0) + (weaponsRow?.likes || 0),
      totalDownloadsReceived: (mapsRow?.dl || 0) + (missionsRow?.dl || 0) + (weaponsRow?.dl || 0),
    };
  },

  getUserLikedItemIds(userId: string): string[] {
    const rows = db.prepare('SELECT item_id FROM likes WHERE user_id = ?').all(userId) as any[];
    return rows.map((r) => r.item_id);
  },

  getAllUsers(): any[] {
    const rows = db.prepare(`
      SELECT id, username, role, is_admin, avatar_color, bio, clan_tag, preferred_game, region, created_at, updated_at
      FROM users ORDER BY created_at DESC
    `).all() as any[];

    const mapsAgg = new Map<string, { cnt: number; likes: number; dl: number }>();
    for (const r of db.prepare('SELECT user_id, count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_maps GROUP BY user_id').all() as any[]) {
      mapsAgg.set(r.user_id, r);
    }
    const missionsAgg = new Map<string, { cnt: number; likes: number; dl: number }>();
    for (const r of db.prepare('SELECT user_id, count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_missions GROUP BY user_id').all() as any[]) {
      missionsAgg.set(r.user_id, r);
    }
    const weaponsAgg = new Map<string, { cnt: number; likes: number; dl: number }>();
    for (const r of db.prepare('SELECT user_id, count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_weapons GROUP BY user_id').all() as any[]) {
      weaponsAgg.set(r.user_id, r);
    }
    const commentsAgg = new Map<string, number>();
    for (const r of db.prepare('SELECT user_id, count(*) as cnt FROM community_comments GROUP BY user_id').all() as any[]) {
      commentsAgg.set(r.user_id, r.cnt || 0);
    }

    return rows.map((r) => {
      const m = mapsAgg.get(r.id);
      const ms = missionsAgg.get(r.id);
      const w = weaponsAgg.get(r.id);
      return {
        ...formatUserRecord(r),
        stats: {
          mapsCount: m?.cnt || 0,
          missionsCount: ms?.cnt || 0,
          weaponsCount: w?.cnt || 0,
          commentsCount: commentsAgg.get(r.id) || 0,
          totalItems: (m?.cnt || 0) + (ms?.cnt || 0) + (w?.cnt || 0),
          totalLikesReceived: (m?.likes || 0) + (ms?.likes || 0) + (w?.likes || 0),
          totalDownloadsReceived: (m?.dl || 0) + (ms?.dl || 0) + (w?.dl || 0),
        },
      };
    });
  },

  deleteUser(id: string, deletedBy: string = 'admin'): boolean {
    const row = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as any;
    if (!row) return false;
    return withTransaction(() => {
      archiveRecord({
        originalTable: 'users',
        originalId: id,
        itemType: 'user',
        title: row.username,
        authorId: id,
        deletedBy,
        payload: row,
      });
      const res = db.prepare('DELETE FROM users WHERE id = ?').run(id);
      return res.changes > 0;
    });
  },

  getSystemStats(includeDbPath: boolean = true): any {
    const row = db.prepare(`
      SELECT
        (SELECT count(*) FROM users) AS usersCount,
        (SELECT count(*) FROM community_maps) AS mapsCount,
        (SELECT count(*) FROM community_missions) AS missionsCount,
        (SELECT count(*) FROM community_weapons) AS weaponsCount,
        (SELECT count(*) FROM community_comments) AS commentsCount,
        (SELECT count(*) FROM targets) AS targetsCount,
        (SELECT count(*) FROM likes) AS likesCount,
        (SELECT count(*) FROM cluster_sync_queue WHERE synced = 0) AS pendingSyncCount,
        (
          (SELECT count(*) FROM community_maps WHERE moderation_status = 'pending') +
          (SELECT count(*) FROM community_missions WHERE moderation_status = 'pending') +
          (SELECT count(*) FROM community_weapons WHERE moderation_status = 'pending')
        ) AS pendingModerationCount,
        (SELECT count(*) FROM deleted_content_archive) AS archivedTrashCount
    `).get() as any;

    let dbSizeBytes = 0;
    try {
      dbSizeBytes = fs.statSync(DB_PATH).size;
    } catch {}

    return {
      engine: 'SQLite + Multi-Region Cluster Replication',
      usersCount: row?.usersCount || 0,
      mapsCount: row?.mapsCount || 0,
      missionsCount: row?.missionsCount || 0,
      weaponsCount: row?.weaponsCount || 0,
      commentsCount: row?.commentsCount || 0,
      targetsCount: row?.targetsCount || 0,
      likesCount: row?.likesCount || 0,
      pendingSyncCount: row?.pendingSyncCount || 0,
      pendingModerationCount: row?.pendingModerationCount || 0,
      archivedTrashCount: row?.archivedTrashCount || 0,
      dbSizeBytes,
      ...(includeDbPath ? { dbPath: DB_PATH } : {}),
    };
  },

  // Community Hub: Maps
  getCommunityMaps(
    search?: string,
    tag?: string,
    opts?: { viewerUserId?: string; includeAll?: boolean; status?: ModerationStatus; onlyUserId?: string }
  ): any[] {
    let sql = 'SELECT * FROM community_maps WHERE 1=1';
    const params: any[] = [];

    if (opts?.status) {
      sql += ' AND moderation_status = ?';
      params.push(opts.status);
    } else if (opts?.onlyUserId) {
      sql += ' AND user_id = ?';
      params.push(opts.onlyUserId);
    } else if (!opts?.includeAll) {
      if (opts?.viewerUserId) {
        sql += " AND (moderation_status = 'approved' OR user_id = ?)";
        params.push(opts.viewerUserId);
      } else {
        sql += " AND moderation_status = 'approved'";
      }
    }

    if (search && search.trim()) {
      sql += " AND (LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(description) LIKE ? ESCAPE '\\' OR LOWER(author_name) LIKE ? ESCAPE '\\')";
      const query = `%${escapeSqlLike(search.trim().toLowerCase())}%`;
      params.push(query, query, query);
    }

    if (tag && tag !== 'ALL') {
      sql += ' AND game_tag = ?';
      params.push(tag);
    }

    sql += ' ORDER BY created_at DESC LIMIT 100';
    return db.prepare(sql).all(...params);
  },

  createCommunityMap(data: {
    id?: string;
    userId: string;
    authorName: string;
    authorClan?: string;
    title: string;
    description?: string;
    imageUrl: string;
    scalePxPerKm: number;
    gridSizeM?: number;
    gameTag?: string;
    originRegion?: string;
    moderationStatus?: ModerationStatus;
  }): any {
    const id = data.id || crypto.randomUUID();
    const now = new Date().toISOString();
    const user = this.findUserById(data.userId);
    const authorClan = data.authorClan ?? (user?.clan_tag || '');
    const originRegion = data.originRegion || user?.region || process.env.NODE_REGION || 'RU';
    const moderationStatus: ModerationStatus = data.moderationStatus || 'pending';
    const moderatedAt = moderationStatus === 'approved' ? now : '';

    db.prepare(`
      INSERT OR REPLACE INTO community_maps (
        id, user_id, author_name, author_clan, title, description, image_url,
        scale_px_per_km, grid_size_m, game_tag, likes_count, downloads_count,
        created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, '', ?, ?)
    `).run(
      id,
      data.userId,
      data.authorName,
      authorClan,
      data.title,
      data.description || '',
      data.imageUrl,
      data.scalePxPerKm,
      data.gridSizeM || 1000,
      data.gameTag || 'Arma Reforger',
      now,
      now,
      originRegion,
      moderationStatus,
      moderationStatus === 'approved' ? data.userId : '',
      moderatedAt
    );

    return db.prepare('SELECT * FROM community_maps WHERE id = ?').get(id);
  },

  updateCommunityMap(
    id: string,
    userId: string,
    canModerate: boolean,
    data: {
      title?: string;
      description?: string;
      imageUrl?: string;
      scalePxPerKm?: number;
      gridSizeM?: number;
      gameTag?: string;
    }
  ): any {
    const existing = db.prepare('SELECT * FROM community_maps WHERE id = ?').get(id) as any;
    if (!existing) throw new Error('Карта не найдена');
    if (!canModerate && existing.user_id !== userId) {
      throw new Error('Редактировать публикацию может только её создатель, модератор или администратор');
    }

    const now = new Date().toISOString();
    const title = data.title !== undefined ? data.title.trim() : existing.title;
    const description = data.description !== undefined ? data.description.trim() : existing.description;
    const imageUrl = data.imageUrl !== undefined && data.imageUrl.trim() ? data.imageUrl : existing.image_url;
    const scalePxPerKm = data.scalePxPerKm !== undefined ? Number(data.scalePxPerKm) : existing.scale_px_per_km;
    const gridSizeM = data.gridSizeM !== undefined ? Number(data.gridSizeM) : existing.grid_size_m;
    const gameTag = data.gameTag || existing.game_tag;
    const nextStatus = canModerate ? existing.moderation_status || 'approved' : 'pending';
    const nextNote = canModerate ? existing.moderation_note || '' : '';

    db.prepare(`
      UPDATE community_maps SET
        title = ?, description = ?, image_url = ?, scale_px_per_km = ?,
        grid_size_m = ?, game_tag = ?, updated_at = ?,
        moderation_status = ?, moderation_note = ?
      WHERE id = ?
    `).run(title, description, imageUrl, scalePxPerKm, gridSizeM, gameTag, now, nextStatus, nextNote, id);

    return db.prepare('SELECT * FROM community_maps WHERE id = ?').get(id);
  },

  deleteCommunityMap(id: string, userId: string, canModerate: boolean = false, reason: string = ''): boolean {
    const existing = db.prepare('SELECT * FROM community_maps WHERE id = ?').get(id) as any;
    if (!existing) return false;
    if (!canModerate && existing.user_id !== userId) return false;

    return withTransaction(() => {
      const comments = db.prepare('SELECT * FROM community_comments WHERE item_id = ?').all(id);
      const likes = db.prepare('SELECT * FROM likes WHERE item_id = ?').all(id);
      archiveRecord({
        originalTable: 'community_maps',
        originalId: id,
        itemType: 'map',
        title: existing.title,
        authorId: existing.user_id,
        deletedBy: userId,
        reason,
        payload: existing,
        related: { comments, likes },
      });
      const res = db.prepare('DELETE FROM community_maps WHERE id = ?').run(id);
      db.prepare('DELETE FROM community_comments WHERE item_id = ?').run(id);
      db.prepare('DELETE FROM likes WHERE item_id = ?').run(id);
      return res.changes > 0;
    });
  },

  likeCommunityMap(mapId: string, userId: string): { liked: boolean; totalLikes: number } {
    const existing = db.prepare('SELECT id FROM likes WHERE user_id = ? AND item_id = ?').get(userId, mapId);
    if (existing) {
      db.prepare('DELETE FROM likes WHERE user_id = ? AND item_id = ?').run(userId, mapId);
      db.prepare('UPDATE community_maps SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(mapId);
      const row = db.prepare('SELECT likes_count FROM community_maps WHERE id = ?').get(mapId) as any;
      return { liked: false, totalLikes: row?.likes_count || 0 };
    } else {
      const now = new Date().toISOString();
      const likeId = crypto.randomUUID();
      db.prepare('INSERT INTO likes (id, user_id, item_id, created_at) VALUES (?, ?, ?, ?)').run(likeId, userId, mapId, now);
      db.prepare('UPDATE community_maps SET likes_count = likes_count + 1 WHERE id = ?').run(mapId);
      const row = db.prepare('SELECT likes_count FROM community_maps WHERE id = ?').get(mapId) as any;
      return { liked: true, totalLikes: row?.likes_count || 0 };
    }
  },

  // Community Hub: Missions & Shared Spots
  getCommunityMissions(
    search?: string,
    opts?: { viewerUserId?: string; includeAll?: boolean; status?: ModerationStatus; onlyUserId?: string }
  ): any[] {
    let sql = 'SELECT * FROM community_missions WHERE 1=1';
    const params: any[] = [];

    if (opts?.status) {
      sql += ' AND moderation_status = ?';
      params.push(opts.status);
    } else if (opts?.onlyUserId) {
      sql += ' AND user_id = ?';
      params.push(opts.onlyUserId);
    } else if (!opts?.includeAll) {
      if (opts?.viewerUserId) {
        sql += " AND (moderation_status = 'approved' OR user_id = ?)";
        params.push(opts.viewerUserId);
      } else {
        sql += " AND moderation_status = 'approved'";
      }
    }

    if (search && search.trim()) {
      sql += " AND (LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(description) LIKE ? ESCAPE '\\' OR LOWER(author_name) LIKE ? ESCAPE '\\' OR LOWER(map_name) LIKE ? ESCAPE '\\')";
      const query = `%${escapeSqlLike(search.trim().toLowerCase())}%`;
      params.push(query, query, query, query);
    }

    sql += ' ORDER BY created_at DESC LIMIT 100';
    const rows = db.prepare(sql).all(...params) as any[];
    return rows.map(formatMissionRow);
  },

  createCommunityMission(data: {
    id?: string;
    userId: string;
    authorName: string;
    authorClan?: string;
    title: string;
    description?: string;
    mapName: string;
    mapPresetId: string;
    targets: any[];
    originRegion?: string;
    moderationStatus?: ModerationStatus;
  }): any {
    const id = data.id || crypto.randomUUID();
    const now = new Date().toISOString();
    const user = this.findUserById(data.userId);
    const authorClan = data.authorClan ?? (user?.clan_tag || '');
    const originRegion = data.originRegion || user?.region || process.env.NODE_REGION || 'RU';
    const moderationStatus: ModerationStatus = data.moderationStatus || 'pending';
    const moderatedAt = moderationStatus === 'approved' ? now : '';

    db.prepare(`
      INSERT OR REPLACE INTO community_missions (
        id, user_id, author_name, author_clan, title, description, map_name, map_preset_id,
        targets_json, likes_count, downloads_count, created_at, updated_at, origin_region,
        moderation_status, moderation_note, moderated_by, moderated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, '', ?, ?)
    `).run(
      id,
      data.userId,
      data.authorName,
      authorClan,
      data.title,
      data.description || '',
      data.mapName,
      data.mapPresetId,
      JSON.stringify(data.targets || []),
      now,
      now,
      originRegion,
      moderationStatus,
      moderationStatus === 'approved' ? data.userId : '',
      moderatedAt
    );

    const created = db.prepare('SELECT * FROM community_missions WHERE id = ?').get(id) as any;
    return formatMissionRow(created);
  },

  updateCommunityMission(
    id: string,
    userId: string,
    canModerate: boolean,
    data: {
      title?: string;
      description?: string;
      mapName?: string;
      mapPresetId?: string;
      targets?: any[];
    }
  ): any {
    const existing = db.prepare('SELECT * FROM community_missions WHERE id = ?').get(id) as any;
    if (!existing) throw new Error('Публикация замеров не найдена');
    if (!canModerate && existing.user_id !== userId) {
      throw new Error('Редактировать замеры может только создатель, модератор или администратор');
    }

    const now = new Date().toISOString();
    const title = data.title !== undefined ? data.title.trim() : existing.title;
    const description = data.description !== undefined ? data.description.trim() : existing.description;
    const mapName = data.mapName || existing.map_name;
    const mapPresetId = data.mapPresetId || existing.map_preset_id;
    const targetsJson = data.targets ? JSON.stringify(data.targets) : existing.targets_json;
    const nextStatus = canModerate ? existing.moderation_status || 'approved' : 'pending';
    const nextNote = canModerate ? existing.moderation_note || '' : '';

    db.prepare(`
      UPDATE community_missions SET
        title = ?, description = ?, map_name = ?, map_preset_id = ?,
        targets_json = ?, updated_at = ?, moderation_status = ?, moderation_note = ?
      WHERE id = ?
    `).run(title, description, mapName, mapPresetId, targetsJson, now, nextStatus, nextNote, id);

    const updated = db.prepare('SELECT * FROM community_missions WHERE id = ?').get(id) as any;
    return formatMissionRow(updated);
  },

  deleteCommunityMission(id: string, userId: string, canModerate: boolean = false, reason: string = ''): boolean {
    const existing = db.prepare('SELECT * FROM community_missions WHERE id = ?').get(id) as any;
    if (!existing) return false;
    if (!canModerate && existing.user_id !== userId) return false;

    return withTransaction(() => {
      const comments = db.prepare('SELECT * FROM community_comments WHERE item_id = ?').all(id);
      const likes = db.prepare('SELECT * FROM likes WHERE item_id = ?').all(id);
      archiveRecord({
        originalTable: 'community_missions',
        originalId: id,
        itemType: 'mission',
        title: existing.title,
        authorId: existing.user_id,
        deletedBy: userId,
        reason,
        payload: existing,
        related: { comments, likes },
      });
      const res = db.prepare('DELETE FROM community_missions WHERE id = ?').run(id);
      db.prepare('DELETE FROM community_comments WHERE item_id = ?').run(id);
      db.prepare('DELETE FROM likes WHERE item_id = ?').run(id);
      return res.changes > 0;
    });
  },

  likeCommunityMission(missionId: string, userId: string): { liked: boolean; totalLikes: number } {
    const existing = db.prepare('SELECT id FROM likes WHERE user_id = ? AND item_id = ?').get(userId, missionId);
    if (existing) {
      db.prepare('DELETE FROM likes WHERE user_id = ? AND item_id = ?').run(userId, missionId);
      db.prepare('UPDATE community_missions SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(missionId);
      const row = db.prepare('SELECT likes_count FROM community_missions WHERE id = ?').get(missionId) as any;
      return { liked: false, totalLikes: row?.likes_count || 0 };
    } else {
      const now = new Date().toISOString();
      const likeId = crypto.randomUUID();
      db.prepare('INSERT INTO likes (id, user_id, item_id, created_at) VALUES (?, ?, ?, ?)').run(likeId, userId, missionId, now);
      db.prepare('UPDATE community_missions SET likes_count = likes_count + 1 WHERE id = ?').run(missionId);
      const row = db.prepare('SELECT likes_count FROM community_missions WHERE id = ?').get(missionId) as any;
      return { liked: true, totalLikes: row?.likes_count || 0 };
    }
  },

  // Community Hub: Weapons (Rifles & Mortars)
  getCommunityWeapons(
    search?: string,
    tag?: string,
    weaponType?: string,
    opts?: { viewerUserId?: string; includeAll?: boolean; status?: ModerationStatus; onlyUserId?: string }
  ): any[] {
    let sql = 'SELECT * FROM community_weapons WHERE 1=1';
    const params: any[] = [];

    if (opts?.status) {
      sql += ' AND moderation_status = ?';
      params.push(opts.status);
    } else if (opts?.onlyUserId) {
      sql += ' AND user_id = ?';
      params.push(opts.onlyUserId);
    } else if (!opts?.includeAll) {
      if (opts?.viewerUserId) {
        sql += " AND (moderation_status = 'approved' OR user_id = ?)";
        params.push(opts.viewerUserId);
      } else {
        sql += " AND moderation_status = 'approved'";
      }
    }

    if (search && search.trim()) {
      sql += " AND (LOWER(title) LIKE ? ESCAPE '\\' OR LOWER(description) LIKE ? ESCAPE '\\' OR LOWER(caliber) LIKE ? ESCAPE '\\' OR LOWER(author_name) LIKE ? ESCAPE '\\')";
      const query = `%${escapeSqlLike(search.trim().toLowerCase())}%`;
      params.push(query, query, query, query);
    }

    if (tag && tag !== 'ALL') {
      sql += ' AND game_tag = ?';
      params.push(tag);
    }

    if (weaponType && weaponType !== 'ALL') {
      sql += ' AND weapon_type = ?';
      params.push(weaponType);
    }

    sql += ' ORDER BY created_at DESC LIMIT 100';
    const rows = db.prepare(sql).all(...params) as any[];
    return rows.map(formatWeaponRow);
  },

  createCommunityWeapon(data: {
    id?: string;
    userId: string;
    authorName: string;
    authorClan?: string;
    title: string;
    description?: string;
    gameTag?: string;
    weaponType: 'rifle' | 'mortar';
    caliber: string;
    v0?: number;
    kDrag?: number;
    windFactor?: number;
    gravityFactor?: number;
    twistStep?: number;
    bulletWeight?: number;
    scopeTable?: any;
    mortarData?: any;
    originRegion?: string;
    moderationStatus?: ModerationStatus;
  }): any {
    const id = data.id || crypto.randomUUID();
    const now = new Date().toISOString();
    const user = this.findUserById(data.userId);
    const authorClan = data.authorClan ?? (user?.clan_tag || '');
    const originRegion = data.originRegion || user?.region || process.env.NODE_REGION || 'RU';
    const moderationStatus: ModerationStatus = data.moderationStatus || 'pending';
    const moderatedAt = moderationStatus === 'approved' ? now : '';

    db.prepare(`
      INSERT OR REPLACE INTO community_weapons (
        id, user_id, author_name, author_clan, title, description, game_tag, weapon_type,
        caliber, v0, k_drag, wind_factor, gravity_factor, twist_step,
        bullet_weight, scope_table_json, mortar_data_json, likes_count, downloads_count,
        created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, '', ?, ?)
    `).run(
      id,
      data.userId,
      data.authorName,
      authorClan,
      data.title,
      data.description || '',
      data.gameTag || 'Arma Reforger',
      data.weaponType,
      data.caliber,
      data.v0 ?? null,
      data.kDrag ?? null,
      data.windFactor ?? null,
      data.gravityFactor ?? 1.0,
      data.twistStep ?? 254.0,
      data.bulletWeight ?? 11.3,
      data.scopeTable ? JSON.stringify(data.scopeTable) : null,
      data.mortarData ? JSON.stringify(data.mortarData) : null,
      now,
      now,
      originRegion,
      moderationStatus,
      moderationStatus === 'approved' ? data.userId : '',
      moderatedAt
    );

    const row = db.prepare('SELECT * FROM community_weapons WHERE id = ?').get(id) as any;
    return row ? formatWeaponRow(row) : undefined;
  },

  updateCommunityWeapon(
    id: string,
    userId: string,
    canModerate: boolean,
    data: {
      title?: string;
      description?: string;
      gameTag?: string;
      weaponType?: 'rifle' | 'mortar';
      caliber?: string;
      v0?: number;
      kDrag?: number;
      windFactor?: number;
      gravityFactor?: number;
      twistStep?: number;
      bulletWeight?: number;
      scopeTable?: any;
      mortarData?: any;
    }
  ): any {
    const existing = db.prepare('SELECT * FROM community_weapons WHERE id = ?').get(id) as any;
    if (!existing) throw new Error('Профиль оружия не найден');
    if (!canModerate && existing.user_id !== userId) {
      throw new Error('Редактировать профиль оружия может только создатель, модератор или администратор');
    }

    const now = new Date().toISOString();
    const title = data.title !== undefined ? data.title.trim() : existing.title;
    const description = data.description !== undefined ? data.description.trim() : existing.description;
    const gameTag = data.gameTag || existing.game_tag;
    const weaponType = data.weaponType || existing.weapon_type;
    const caliber = data.caliber !== undefined ? data.caliber.trim() : existing.caliber;
    const v0 = data.v0 !== undefined ? Number(data.v0) : existing.v0;
    const kDrag = data.kDrag !== undefined ? Number(data.kDrag) : existing.k_drag;
    const windFactor = data.windFactor !== undefined ? Number(data.windFactor) : existing.wind_factor;
    const gravityFactor = data.gravityFactor !== undefined ? Number(data.gravityFactor) : existing.gravity_factor;
    const twistStep = data.twistStep !== undefined ? Number(data.twistStep) : existing.twist_step;
    const bulletWeight = data.bulletWeight !== undefined ? Number(data.bulletWeight) : existing.bullet_weight;
    const scopeTableJson = data.scopeTable !== undefined ? JSON.stringify(data.scopeTable) : existing.scope_table_json;
    const mortarDataJson = data.mortarData !== undefined ? JSON.stringify(data.mortarData) : existing.mortar_data_json;
    const nextStatus = canModerate ? existing.moderation_status || 'approved' : 'pending';
    const nextNote = canModerate ? existing.moderation_note || '' : '';

    db.prepare(`
      UPDATE community_weapons SET
        title = ?, description = ?, game_tag = ?, weapon_type = ?, caliber = ?,
        v0 = ?, k_drag = ?, wind_factor = ?, gravity_factor = ?, twist_step = ?,
        bullet_weight = ?, scope_table_json = ?, mortar_data_json = ?, updated_at = ?,
        moderation_status = ?, moderation_note = ?
      WHERE id = ?
    `).run(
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
      scopeTableJson,
      mortarDataJson,
      now,
      nextStatus,
      nextNote,
      id
    );

    const row = db.prepare('SELECT * FROM community_weapons WHERE id = ?').get(id) as any;
    return row ? formatWeaponRow(row) : undefined;
  },

  deleteCommunityWeapon(id: string, userId: string, canModerate: boolean = false, reason: string = ''): boolean {
    const existing = db.prepare('SELECT * FROM community_weapons WHERE id = ?').get(id) as any;
    if (!existing) return false;
    if (!canModerate && existing.user_id !== userId) return false;

    return withTransaction(() => {
      const comments = db.prepare('SELECT * FROM community_comments WHERE item_id = ?').all(id);
      const likes = db.prepare('SELECT * FROM likes WHERE item_id = ?').all(id);
      archiveRecord({
        originalTable: 'community_weapons',
        originalId: id,
        itemType: 'weapon',
        title: existing.title,
        authorId: existing.user_id,
        deletedBy: userId,
        reason,
        payload: existing,
        related: { comments, likes },
      });
      const res = db.prepare('DELETE FROM community_weapons WHERE id = ?').run(id);
      db.prepare('DELETE FROM community_comments WHERE item_id = ?').run(id);
      db.prepare('DELETE FROM likes WHERE item_id = ?').run(id);
      return res.changes > 0;
    });
  },

  likeCommunityWeapon(weaponId: string, userId: string): { liked: boolean; totalLikes: number } {
    const existing = db.prepare('SELECT id FROM likes WHERE user_id = ? AND item_id = ?').get(userId, weaponId);
    if (existing) {
      db.prepare('DELETE FROM likes WHERE user_id = ? AND item_id = ?').run(userId, weaponId);
      db.prepare('UPDATE community_weapons SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(weaponId);
      const row = db.prepare('SELECT likes_count FROM community_weapons WHERE id = ?').get(weaponId) as any;
      return { liked: false, totalLikes: row?.likes_count || 0 };
    } else {
      const now = new Date().toISOString();
      const likeId = crypto.randomUUID();
      db.prepare('INSERT INTO likes (id, user_id, item_id, created_at) VALUES (?, ?, ?, ?)').run(likeId, userId, weaponId, now);
      db.prepare('UPDATE community_weapons SET likes_count = likes_count + 1 WHERE id = ?').run(weaponId);
      const row = db.prepare('SELECT likes_count FROM community_weapons WHERE id = ?').get(weaponId) as any;
      return { liked: true, totalLikes: row?.likes_count || 0 };
    }
  },

  incrementDownloadCount(type: 'map' | 'mission' | 'weapon', id: string): number {
    const table =
      type === 'map'
        ? 'community_maps'
        : type === 'mission'
        ? 'community_missions'
        : 'community_weapons';
    db.prepare(`UPDATE ${table} SET downloads_count = downloads_count + 1 WHERE id = ?`).run(id);
    const row = db.prepare(`SELECT downloads_count FROM ${table} WHERE id = ?`).get(id) as any;
    return row?.downloads_count || 0;
  },

  // Workshop Comments
  getCommentsForItem(itemId: string): any[] {
    return db
      .prepare('SELECT * FROM community_comments WHERE item_id = ? ORDER BY created_at ASC')
      .all(itemId) as any[];
  },

  addComment(data: {
    itemId: string;
    itemType: string;
    userId: string;
    authorName: string;
    authorClan?: string;
    authorRole?: string;
    content: string;
  }): any {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    db.prepare(`
      INSERT INTO community_comments (
        id, item_id, item_type, user_id, author_name, author_clan, author_role, content, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      data.itemId,
      data.itemType,
      data.userId,
      data.authorName,
      data.authorClan || '',
      data.authorRole || 'sniper',
      data.content.trim(),
      now
    );
    return db.prepare('SELECT * FROM community_comments WHERE id = ?').get(id);
  },

  deleteComment(commentId: string, userId: string, canModerate: boolean = false, reason: string = ''): boolean {
    const existing = db.prepare('SELECT * FROM community_comments WHERE id = ?').get(commentId) as any;
    if (!existing) return false;
    if (!canModerate && existing.user_id !== userId) return false;

    return withTransaction(() => {
      archiveRecord({
        originalTable: 'community_comments',
        originalId: commentId,
        itemType: 'comment',
        title: String(existing.content || '').slice(0, 60) || 'Комментарий',
        authorId: existing.user_id,
        deletedBy: userId,
        reason,
        payload: existing,
      });
      const res = db.prepare('DELETE FROM community_comments WHERE id = ?').run(commentId);
      return res.changes > 0;
    });
  },

  // ============================================================================
  // PRE-MODERATION QUEUE & 30-DAY SOFT-DELETE TRASH ARCHIVE
  // ============================================================================

  getModerationQueue(): { maps: any[]; missions: any[]; weapons: any[]; pendingCount: number } {
    const orderClause =
      "WHERE moderation_status IN ('pending', 'rejected') ORDER BY CASE moderation_status WHEN 'pending' THEN 0 ELSE 1 END, created_at ASC";
    const maps = db.prepare(`SELECT * FROM community_maps ${orderClause}`).all() as any[];
    const missions = (db.prepare(`SELECT * FROM community_missions ${orderClause}`).all() as any[]).map(formatMissionRow);
    const weapons = (db.prepare(`SELECT * FROM community_weapons ${orderClause}`).all() as any[]).map(formatWeaponRow);

    const pendingCount =
      maps.filter((m) => m.moderation_status === 'pending').length +
      missions.filter((m) => m.moderation_status === 'pending').length +
      weapons.filter((w) => w.moderation_status === 'pending').length;

    return { maps, missions, weapons, pendingCount };
  },

  moderateCommunityItem(
    itemType: 'map' | 'mission' | 'weapon',
    id: string,
    moderatorId: string,
    decision: 'approved' | 'rejected',
    note: string = ''
  ): any {
    const tableMap: Record<'map' | 'mission' | 'weapon', string> = {
      map: 'community_maps',
      mission: 'community_missions',
      weapon: 'community_weapons',
    };
    const table = tableMap[itemType];
    if (!table) throw new Error('Некорректный тип контента');

    const now = new Date().toISOString();
    const res = db
      .prepare(
        `UPDATE ${table} SET moderation_status = ?, moderation_note = ?, moderated_by = ?, moderated_at = ? WHERE id = ?`
      )
      .run(decision, note.trim(), moderatorId, now, id);

    if (res.changes === 0) throw new Error('Публикация не найдена');
    const updated = db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as any;
    if (itemType === 'mission') return formatMissionRow(updated);
    if (itemType === 'weapon') return formatWeaponRow(updated);
    return updated;
  },

  getDeletedArchive(limit: number = 150, includeUsers: boolean = false): any[] {
    this.purgeExpiredDeletedArchive();
    const sql = includeUsers
      ? 'SELECT * FROM deleted_content_archive ORDER BY deleted_at DESC LIMIT ?'
      : "SELECT * FROM deleted_content_archive WHERE original_table != 'users' ORDER BY deleted_at DESC LIMIT ?";
    const rows = db.prepare(sql).all(limit) as any[];
    const nowMs = Date.now();
    return rows.map((r) => {
      const purgeMs = Date.parse(r.purge_after) || nowMs;
      const daysRemaining = Math.max(0, Math.ceil((purgeMs - nowMs) / (24 * 60 * 60 * 1000)));
      let payload: any = {};
      let related: any = {};
      try {
        payload = JSON.parse(r.payload_json || '{}');
      } catch {}
      try {
        related = JSON.parse(r.related_json || '{}');
      } catch {}
      if (payload && typeof payload === 'object') {
        delete payload.password_hash;
        delete payload.salt;
      }
      return {
        ...r,
        payload,
        related,
        daysRemaining,
      };
    });
  },

  restoreDeletedArchive(
    archiveId: string,
    allowUserRestore: boolean = false
  ): { restoredTable: string; originalId: string; title: string } {
    const row = db.prepare('SELECT * FROM deleted_content_archive WHERE id = ?').get(archiveId) as any;
    if (!row) throw new Error('Запись в корзине не найдена или истёк срок хранения (30 дней)');
    if (!RESTORABLE_TABLES.has(row.original_table)) {
      throw new Error(`Таблица ${row.original_table} не поддерживает восстановление`);
    }
    if (row.original_table === 'users' && !allowUserRestore) {
      throw new Error('Восстановление учётных записей пользователей разрешено только администратору');
    }

    const payload = JSON.parse(row.payload_json || '{}');
    const related = JSON.parse(row.related_json || '{}');

    return withTransaction(() => {
      insertRowFromSnapshot(row.original_table, payload);
      if (Array.isArray(related.comments)) {
        for (const c of related.comments) {
          insertRowFromSnapshot('community_comments', c);
        }
      }
      if (Array.isArray(related.likes)) {
        for (const l of related.likes) {
          insertRowFromSnapshot('likes', l);
        }
      }
      db.prepare('DELETE FROM deleted_content_archive WHERE id = ?').run(archiveId);
      return {
        restoredTable: row.original_table,
        originalId: row.original_id,
        title: row.title,
      };
    });
  },

  purgeExpiredDeletedArchive(): number {
    const now = new Date().toISOString();
    const res = db.prepare('DELETE FROM deleted_content_archive WHERE purge_after <= ?').run(now);
    return Number(res.changes || 0);
  },

  // ============================================================================
  // 3-SERVER DISTRIBUTED CLUSTER ENGINE
  // Server #1 (RU Whitelist Node) <-> Server #3 (Central DB) <-> Server #2 (Global/EU Node)
  // ============================================================================

  getClusterConfig(): {
    nodeId: string;
    nodeRegion: 'RU' | 'GLOBAL' | 'CENTRAL_DB';
    dbMode: 'standalone' | 'regional_node' | 'central_master' | 'postgres_direct';
    centralDbUrl: string;
    clusterSecret: string;
    postgresUrl: string;
    ruNodeUrl: string;
    globalNodeUrl: string;
    lastSyncAt: string | null;
  } {
    const savedRaw = this.getSetting('cluster_config');
    let saved: any = {};
    if (savedRaw) {
      try { saved = JSON.parse(savedRaw); } catch {}
    }
    return {
      nodeId: saved.nodeId || process.env.NODE_ID || 'RU-NODE-01',
      nodeRegion: saved.nodeRegion || (process.env.NODE_REGION as any) || 'RU',
      dbMode: saved.dbMode || (process.env.DB_MODE as any) || 'regional_node',
      centralDbUrl: saved.centralDbUrl || process.env.CENTRAL_DB_URL || 'http://185.200.0.3:3001',
      clusterSecret: saved.clusterSecret || RUNTIME_SECRETS.clusterSecret,
      postgresUrl: saved.postgresUrl || process.env.DATABASE_URL || 'postgresql://windy_admin:****@185.200.0.3:5432/windycalc_central',
      ruNodeUrl: saved.ruNodeUrl || process.env.RU_NODE_URL || 'https://windycalc.ru',
      globalNodeUrl: saved.globalNodeUrl || process.env.GLOBAL_NODE_URL || 'https://windycalc.com',
      lastSyncAt: saved.lastSyncAt || null,
    };
  },

  saveClusterConfig(cfg: any): any {
    const current = this.getClusterConfig();
    const next: any = { ...current };
    if (cfg && typeof cfg === 'object') {
      if (typeof cfg.nodeId === 'string' && cfg.nodeId.trim()) next.nodeId = cfg.nodeId.trim().slice(0, 64);
      if (cfg.nodeRegion === 'RU' || cfg.nodeRegion === 'GLOBAL' || cfg.nodeRegion === 'CENTRAL_DB') {
        next.nodeRegion = cfg.nodeRegion;
      }
      if (
        cfg.dbMode === 'standalone' ||
        cfg.dbMode === 'regional_node' ||
        cfg.dbMode === 'central_master' ||
        cfg.dbMode === 'postgres_direct'
      ) {
        next.dbMode = cfg.dbMode;
      }
      if (typeof cfg.centralDbUrl === 'string' && cfg.centralDbUrl.trim()) {
        const check = validateSafeClusterUrl(cfg.centralDbUrl);
        if (!check.ok) throw new Error(check.error || 'Некорректный centralDbUrl');
        next.centralDbUrl = check.normalized;
      }
      if (typeof cfg.ruNodeUrl === 'string' && cfg.ruNodeUrl.trim()) {
        const check = validateSafeClusterUrl(cfg.ruNodeUrl);
        if (!check.ok) throw new Error(check.error || 'Некорректный ruNodeUrl');
        next.ruNodeUrl = check.normalized;
      }
      if (typeof cfg.globalNodeUrl === 'string' && cfg.globalNodeUrl.trim()) {
        const check = validateSafeClusterUrl(cfg.globalNodeUrl);
        if (!check.ok) throw new Error(check.error || 'Некорректный globalNodeUrl');
        next.globalNodeUrl = check.normalized;
      }
      // Preserve existing secret when masked placeholder '••••...' is sent from UI
      if (typeof cfg.clusterSecret === 'string' && cfg.clusterSecret.trim() && !cfg.clusterSecret.includes('••••')) {
        if (cfg.clusterSecret.trim().length < 16) {
          throw new Error('Секрет кластера должен быть не менее 16 символов');
        }
        next.clusterSecret = cfg.clusterSecret.trim();
      }
      if (typeof cfg.lastSyncAt === 'string' || cfg.lastSyncAt === null) {
        next.lastSyncAt = cfg.lastSyncAt;
      }
    }
    this.setSetting('cluster_config', JSON.stringify(next));
    return next;
  },

  enqueueClusterSync(tableName: string, recordId: string, action: 'UPSERT' | 'DELETE', payload: any): void {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const cfg = this.getClusterConfig();
    db.prepare(`
      INSERT INTO cluster_sync_queue (id, table_name, record_id, action, payload_json, origin_node, created_at, synced)
      VALUES (?, ?, ?, ?, ?, ?, ?, 0)
    `).run(id, tableName, recordId, action, JSON.stringify(payload || {}), cfg.nodeId, now);
  },

  getPendingClusterQueue(): any[] {
    const rows = db.prepare('SELECT * FROM cluster_sync_queue WHERE synced = 0 ORDER BY created_at ASC LIMIT 200').all() as any[];
    return rows.map((r) => ({
      ...r,
      payload: JSON.parse(r.payload_json || '{}'),
    }));
  },

  markClusterQueueSynced(ids: string[]): void {
    if (!ids.length) return;
    withTransaction(() => {
      const stmt = db.prepare('UPDATE cluster_sync_queue SET synced = 1 WHERE id = ?');
      for (const id of ids) {
        stmt.run(id);
      }
      const cfg = this.getClusterConfig();
      this.saveClusterConfig({ ...cfg, lastSyncAt: new Date().toISOString() });
    });
  },

  exportFullSnapshot(): any {
    const cfg = this.getClusterConfig();
    return {
      exportedAt: new Date().toISOString(),
      nodeConfig: {
        ...cfg,
        clusterSecret: cfg.clusterSecret ? '••••••••' + cfg.clusterSecret.slice(-4) : '',
        postgresUrl: maskPostgresUrl(cfg.postgresUrl),
      },
      tables: {
        users: db.prepare('SELECT * FROM users').all(),
        community_maps: db.prepare('SELECT * FROM community_maps').all(),
        community_missions: db.prepare('SELECT * FROM community_missions').all(),
        community_weapons: db.prepare('SELECT * FROM community_weapons').all(),
        community_comments: db.prepare('SELECT * FROM community_comments').all(),
        likes: db.prepare('SELECT * FROM likes').all(),
        rifle_profiles: db.prepare('SELECT * FROM rifle_profiles').all(),
        mortar_profiles: db.prepare('SELECT * FROM mortar_profiles').all(),
        deleted_content_archive: db.prepare('SELECT * FROM deleted_content_archive').all(),
      },
    };
  },

  importFullSnapshot(snapshot: any): { importedRecords: number } {
    if (!snapshot || !snapshot.tables || typeof snapshot.tables !== 'object') {
      throw new Error('Некорректный формат снапшота БД');
    }
    const t = snapshot.tables;

    const count = withTransaction(() => {
      let imported = 0;
      if (Array.isArray(t.users)) {
        const stmt = db.prepare(`
          INSERT OR REPLACE INTO users (
            id, username, password_hash, salt, role, is_admin, avatar_color,
            bio, clan_tag, preferred_game, region, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const u of t.users) {
          const normalizedRole = normalizeUserRole(u.role, u.is_admin);
          const isAdminVal = normalizedRole === 'admin' ? 1 : 0;
          stmt.run(
            u.id, u.username, u.password_hash, u.salt, normalizedRole,
            isAdminVal, u.avatar_color || '#3b82f6', u.bio || '',
            u.clan_tag || '', u.preferred_game || 'Arma Reforger',
            u.region || 'RU', u.created_at || new Date().toISOString(),
            u.updated_at || new Date().toISOString()
          );
          imported++;
        }
      }

      if (Array.isArray(t.community_maps)) {
        const stmt = db.prepare(`
          INSERT OR REPLACE INTO community_maps (
            id, user_id, author_name, author_clan, title, description, image_url,
            scale_px_per_km, grid_size_m, game_tag, likes_count, downloads_count,
            created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const m of t.community_maps) {
          stmt.run(
            m.id, m.user_id, m.author_name, m.author_clan || '', m.title,
            m.description || '', m.image_url, m.scale_px_per_km,
            m.grid_size_m || 1000, m.game_tag || 'Arma Reforger',
            m.likes_count || 0, m.downloads_count || 0, m.created_at,
            m.updated_at || m.created_at, m.origin_region || 'RU',
            m.moderation_status || 'approved', m.moderation_note || '',
            m.moderated_by || '', m.moderated_at || ''
          );
          imported++;
        }
      }

      if (Array.isArray(t.community_missions)) {
        const stmt = db.prepare(`
          INSERT OR REPLACE INTO community_missions (
            id, user_id, author_name, author_clan, title, description, map_name,
            map_preset_id, targets_json, likes_count, downloads_count,
            created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const m of t.community_missions) {
          stmt.run(
            m.id, m.user_id, m.author_name, m.author_clan || '', m.title,
            m.description || '', m.map_name, m.map_preset_id,
            m.targets_json || JSON.stringify(m.targets || []),
            m.likes_count || 0, m.downloads_count || 0, m.created_at,
            m.updated_at || m.created_at, m.origin_region || 'RU',
            m.moderation_status || 'approved', m.moderation_note || '',
            m.moderated_by || '', m.moderated_at || ''
          );
          imported++;
        }
      }

      if (Array.isArray(t.community_weapons)) {
        const stmt = db.prepare(`
          INSERT OR REPLACE INTO community_weapons (
            id, user_id, author_name, author_clan, title, description, game_tag,
            weapon_type, caliber, v0, k_drag, wind_factor, gravity_factor,
            twist_step, bullet_weight, scope_table_json, mortar_data_json,
            likes_count, downloads_count, created_at, updated_at, origin_region,
            moderation_status, moderation_note, moderated_by, moderated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const w of t.community_weapons) {
          stmt.run(
            w.id, w.user_id, w.author_name, w.author_clan || '', w.title,
            w.description || '', w.game_tag || 'Arma Reforger', w.weapon_type,
            w.caliber, w.v0 ?? null, w.k_drag ?? null, w.wind_factor ?? null,
            w.gravity_factor ?? 1.0, w.twist_step ?? 254.0, w.bullet_weight ?? 11.3,
            w.scope_table_json || null, w.mortar_data_json || null,
            w.likes_count || 0, w.downloads_count || 0, w.created_at,
            w.updated_at || w.created_at, w.origin_region || 'RU',
            w.moderation_status || 'approved', w.moderation_note || '',
            w.moderated_by || '', w.moderated_at || ''
          );
          imported++;
        }
      }

      if (Array.isArray(t.community_comments)) {
        const stmt = db.prepare(`
          INSERT OR REPLACE INTO community_comments (
            id, item_id, item_type, user_id, author_name, author_clan, author_role, content, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);
        for (const c of t.community_comments) {
          stmt.run(c.id, c.item_id, c.item_type, c.user_id, c.author_name, c.author_clan || '', c.author_role || 'sniper', c.content, c.created_at);
          imported++;
        }
      }

      const cfg = this.getClusterConfig();
      this.saveClusterConfig({ ...cfg, lastSyncAt: new Date().toISOString() });
      return imported;
    });

    return { importedRecords: count };
  },
};

// Authentication Cryptography Helpers
export function hashPassword(password: string): { salt: string; hash: string } {
  if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
    throw new Error(`Пароль должен содержать от 1 до ${MAX_PASSWORD_LENGTH} символов`);
  }
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash };
}

export function verifyPassword(password: string, salt: string, hash: string): boolean {
  try {
    if (typeof password !== 'string' || password.length === 0 || password.length > MAX_PASSWORD_LENGTH) {
      return false;
    }
    if (typeof salt !== 'string' || typeof hash !== 'string' || !salt || !hash) {
      return false;
    }
    const hashedBuffer = crypto.scryptSync(password, salt, 64);
    const keyBuffer = Buffer.from(hash, 'hex');
    if (hashedBuffer.length !== keyBuffer.length) {
      return false;
    }
    return crypto.timingSafeEqual(hashedBuffer, keyBuffer);
  } catch {
    return false;
  }
}

const SESSION_SECRET = RUNTIME_SECRETS.sessionSecret;

function computeUserFingerprint(userId: string): string {
  try {
    const row = db.prepare('SELECT password_hash, role FROM users WHERE id = ?').get(userId) as
      | { password_hash?: string; role?: string }
      | undefined;
    if (!row || !row.password_hash) return '';
    return crypto
      .createHmac('sha256', SESSION_SECRET)
      .update(`${row.password_hash}:${row.role || 'player'}`)
      .digest('hex')
      .slice(0, 16);
  } catch {
    return '';
  }
}

export function generateSessionToken(userId: string): string {
  const timestamp = Date.now();
  const fp = computeUserFingerprint(userId);
  const payload = fp ? `${userId}:${timestamp}:${fp}` : `${userId}:${timestamp}`;
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return fp ? `${userId}.${timestamp}.${fp}.${signature}` : `${userId}.${timestamp}.${signature}`;
}

export function verifySessionToken(token: string): string | null {
  try {
    if (typeof token !== 'string' || token.length > 512) return null;
    const parts = token.split('.');
    let userId = '';
    let timestampStr = '';
    let tokenFp = '';
    let signature = '';

    if (parts.length === 4) {
      [userId, timestampStr, tokenFp, signature] = parts;
    } else if (parts.length === 3) {
      [userId, timestampStr, signature] = parts;
    } else {
      return null;
    }

    if (!userId || !timestampStr || !signature) return null;
    const issuedAt = Number(timestampStr);
    if (!Number.isFinite(issuedAt) || issuedAt <= 0) return null;
    const now = Date.now();
    if (issuedAt > now + 60_000 || now - issuedAt > SESSION_TTL_MS) {
      return null;
    }

    const payload = parts.length === 4 ? `${userId}:${timestampStr}:${tokenFp}` : `${userId}:${timestampStr}`;
    const expected = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
    const sigBuf = Buffer.from(signature, 'utf-8');
    const expBuf = Buffer.from(expected, 'utf-8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const currentFp = computeUserFingerprint(userId);
    if (currentFp) {
      if (!tokenFp || tokenFp.length !== currentFp.length) return null;
      if (!crypto.timingSafeEqual(Buffer.from(tokenFp, 'utf-8'), Buffer.from(currentFp, 'utf-8'))) {
        return null;
      }
    }

    return userId;
  } catch {
    return null;
  }
}

export function verifyClusterSecret(candidate: unknown, expected: string): boolean {
  if (typeof candidate !== 'string' || typeof expected !== 'string' || !candidate || !expected) {
    return false;
  }
  const a = Buffer.from(candidate, 'utf-8');
  const b = Buffer.from(expected, 'utf-8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
