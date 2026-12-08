import {
  GameId,
  GroupMissionOrder,
  MortarProfile,
  TacticalGroupId,
  TargetLog,
  TotSyncState,
  WeaponProfile,
} from '../types/ballistics';
import {
  User,
  CommunityMap,
  CommunityMission,
  DeletedArchiveItem,
  ModerationQueueResponse,
  UserRole,
} from '../types/community';
import {
  mergeAndNormalizeRifles,
  mergeAndNormalizeMortars,
  loadSavedProfiles as loadLocalRifles,
  saveProfiles as saveLocalRifles,
  loadSavedMortarProfiles as loadLocalMortars,
  saveMortarProfiles as saveLocalMortars,
} from '../engine/profiles';

// Database API Client

const OFFLINE_API_MSG =
  'Сервер API временно недоступен. Попробуйте повторить запрос позже.';

function isJsonResponse(res: Response): boolean {
  const contentType = res.headers.get('content-type') || '';
  return contentType.includes('application/json');
}

async function parseApiJson<T = any>(res: Response, fallbackError: string): Promise<T> {
  const isJson = isJsonResponse(res);
  let data: any = null;
  if (isJson) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  }
  if (!res.ok) {
    if (data && typeof data.error === 'string' && data.error.trim()) {
      throw new Error(data.error);
    }
    if (!isJson && (res.status === 404 || res.status === 405 || res.status === 502 || res.status === 503)) {
      throw new Error(OFFLINE_API_MSG);
    }
    throw new Error(fallbackError);
  }
  if (!isJson || data === null) {
    throw new Error(OFFLINE_API_MSG);
  }
  return data as T;
}

export async function fetchRifleProfiles(): Promise<Record<string, WeaponProfile>> {
  try {
    const res = await fetch('/api/profiles/rifles');
    if (!res.ok || !isJsonResponse(res)) throw new Error('Server returned ' + res.status);
    const list: WeaponProfile[] = await res.json();
    if (Array.isArray(list) && list.length > 0) {
      const serverMap: Record<string, WeaponProfile> = {};
      for (const p of list) {
        serverMap[p.name] = p;
      }
      const merged = mergeAndNormalizeRifles(serverMap);
      saveLocalRifles(merged);
      return merged;
    }
  } catch (e) {
    console.warn('[API] Could not fetch rifles from backend, using local storage:', e);
  }
  return loadLocalRifles();
}

export async function saveRifleProfile(profile: WeaponProfile, allProfiles: Record<string, WeaponProfile>): Promise<void> {
  // Always update local storage first
  const updated = { ...allProfiles, [profile.name]: profile };
  saveLocalRifles(updated);

  const token = getAuthToken();
  if (!token) return;
  try {
    await fetch('/api/profiles/rifles', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(profile),
    });
  } catch (e) {
    console.warn('[API] Failed to sync rifle to SQLite server:', e);
  }
}

export async function deleteRifleProfile(id: string, profileName: string, allProfiles: Record<string, WeaponProfile>): Promise<Record<string, WeaponProfile>> {
  const updated = { ...allProfiles };
  delete updated[profileName];
  saveLocalRifles(updated);

  try {
    const token = getAuthToken();
    await fetch(`/api/profiles/rifles/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
  } catch (e) {
    console.warn('[API] Failed to delete rifle on SQLite server:', e);
  }

  return updated;
}

export async function fetchMortarProfiles(): Promise<Record<string, MortarProfile>> {
  try {
    const res = await fetch('/api/profiles/mortars');
    if (!res.ok || !isJsonResponse(res)) throw new Error('Server returned ' + res.status);
    const list: MortarProfile[] = await res.json();
    if (Array.isArray(list) && list.length > 0) {
      const serverMap: Record<string, MortarProfile> = {};
      for (const m of list) {
        serverMap[m.name] = m;
      }
      const merged = mergeAndNormalizeMortars(serverMap);
      saveLocalMortars(merged);
      return merged;
    }
  } catch (e) {
    console.warn('[API] Could not fetch mortars from backend, using local storage:', e);
  }
  return loadLocalMortars();
}

export async function saveMortarProfile(profile: MortarProfile, allMortars: Record<string, MortarProfile>): Promise<void> {
  const updated = { ...allMortars, [profile.name]: profile };
  saveLocalMortars(updated);

  const token = getAuthToken();
  if (!token) return;
  try {
    await fetch('/api/profiles/mortars', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(profile),
    });
  } catch (e) {
    console.warn('[API] Failed to sync mortar to SQLite server:', e);
  }
}

export async function deleteMortarProfile(id: string, mortarName: string, allMortars: Record<string, MortarProfile>): Promise<Record<string, MortarProfile>> {
  const updated = { ...allMortars };
  delete updated[mortarName];
  saveLocalMortars(updated);

  try {
    const token = getAuthToken();
    await fetch(`/api/profiles/mortars/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
  } catch (e) {
    console.warn('[API] Failed to delete mortar on SQLite server:', e);
  }

  return updated;
}

// Targets API
export async function fetchTargets(sessionId?: string): Promise<TargetLog[]> {
  try {
    const url = sessionId ? `/api/targets?sessionId=${encodeURIComponent(sessionId)}` : '/api/targets';
    const res = await fetch(url);
    if (!res.ok || !isJsonResponse(res)) throw new Error('Server returned ' + res.status);
    const list: TargetLog[] = await res.json();
    if (Array.isArray(list)) {
      return list;
    }
  } catch (e) {
    console.warn('[API] Could not fetch targets from server:', e);
  }
  return [];
}

export async function syncTargetToDb(target: TargetLog, sessionId?: string): Promise<void> {
  try {
    await fetch('/api/targets', {
      method: 'POST',
      headers: getOptionalAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ ...target, session_id: sessionId }),
    });
  } catch (e) {
    console.warn('[API] Failed to save target to SQLite database:', e);
  }
}

export async function deleteTargetFromDb(id: string): Promise<void> {
  try {
    const token = getAuthToken();
    await fetch(`/api/targets/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: token ? { Authorization: `Bearer ${token}` } : undefined,
    });
  } catch (e) {
    console.warn('[API] Failed to delete target on SQLite database:', e);
  }
}

// ==========================================
// Real-time Tactical Comms Room Engine (WebSocket + HTTP Sync + BroadcastChannel)
// ==========================================

export type TacticalRoomRole = 'spotter' | 'shooter' | 'mortar' | 'commander';

export interface RoomMemberInfo {
  clientId: string;
  callsign: string;
  clanTag?: string;
  role: TacticalRoomRole;
  groupId?: TacticalGroupId;
  activeGame?: GameId;
  lastSeen: number;
}

export interface RoomChatMessage {
  id: string;
  sender: string;
  clanTag?: string;
  role: string;
  groupId?: string;
  text: string;
  timestamp: string;
  isQuickCommand?: boolean;
}

export interface RoomSharedEnvState {
  windSpeed?: number;
  windDir?: number;
  mapPresetId?: string;
  shooterPos?: { x: number; y: number } | null;
  updatedBy?: string;
  updatedAt?: string;
}

export interface TacticalRoomState {
  code: string;
  serverNow?: number;
  members: RoomMemberInfo[];
  targets: TargetLog[];
  messages: RoomChatMessage[];
  sharedEnv: RoomSharedEnvState;
  groupMissions?: Record<string, GroupMissionOrder>;
  totSync?: TotSyncState | null;
}

export function generateTacticalRoomCode(): string {
  // Generates a cryptographically random 6-char room code (~1 billion combinations)
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const array = new Uint32Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(array);
    let code = '';
    for (let i = 0; i < array.length; i++) {
      code += alphabet[array[i] % alphabet.length];
    }
    return code;
  }
  let fallback = '';
  for (let i = 0; i < 6; i++) {
    fallback += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return fallback;
}

export class TacticalRoomSocket {
  private ws: WebSocket | null = null;
  private channel: BroadcastChannel | null = null;
  private clientId: string;
  private roomCode: string;
  private callsign: string;
  private clanTag: string;
  private role: TacticalRoomRole;
  private groupId: TacticalGroupId;
  private activeGame?: GameId;
  private onTargetReceived?: (target: TargetLog) => void;
  private onMessageReceived?: (msg: RoomChatMessage) => void;
  private onEnvReceived?: (env: RoomSharedEnvState) => void;
  private onGroupDispatchReceived?: (orders: GroupMissionOrder[], totSync: TotSyncState | null) => void;
  private onTotSyncReceived?: (totSync: TotSyncState | null) => void;
  private onStateChange?: (state: TacticalRoomState) => void;
  private onConnectionChange?: (connected: boolean) => void;
  private pingInterval: any = null;
  private pollInterval: any = null;
  private isDestroyed = false;
  private hasEverConnectedWs = false;
  private wsConnectFailures = 0;
  private hasInitialHttpSync = false;
  private seenTargetIds = new Set<string>();
  private seenMessageIds = new Set<string>();
  private lastEnvKey = '';
  private lastGroupMissionsKey = '';
  private lastTotKey = '';
  private httpFailures = 0;
  private pollTick = 0;
  private onVisibilityBound: (() => void) | null = null;

  constructor(
    roomCode: string,
    role: TacticalRoomRole,
    identity: {
      clientId?: string;
      callsign?: string;
      clanTag?: string;
      groupId?: TacticalGroupId;
      activeGame?: GameId;
    },
    callbacks: {
      onTarget?: (target: TargetLog) => void;
      onMessage?: (msg: RoomChatMessage) => void;
      onEnv?: (env: RoomSharedEnvState) => void;
      onGroupDispatch?: (orders: GroupMissionOrder[], totSync: TotSyncState | null) => void;
      onTotSync?: (totSync: TotSyncState | null) => void;
      onStateChange?: (state: TacticalRoomState) => void;
      onConnectionChange?: (connected: boolean) => void;
    }
  ) {
    this.roomCode = roomCode.trim().toUpperCase();
    this.role = role;
    this.clientId = identity.clientId || `client_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    this.callsign = identity.callsign || 'Боец';
    this.clanTag = identity.clanTag || '';
    this.groupId = identity.groupId || 'command';
    this.activeGame = identity.activeGame;
    this.onTargetReceived = callbacks.onTarget;
    this.onMessageReceived = callbacks.onMessage;
    this.onEnvReceived = callbacks.onEnv;
    this.onGroupDispatchReceived = callbacks.onGroupDispatch;
    this.onTotSyncReceived = callbacks.onTotSync;
    this.onStateChange = callbacks.onStateChange;
    this.onConnectionChange = callbacks.onConnectionChange;
    this.setupBroadcastChannel();
    this.connect();
    this.startHttpSync();
  }

  private setupBroadcastChannel() {
    try {
      this.channel = new BroadcastChannel(`windy_calc_room_${this.roomCode}`);
      this.channel.onmessage = (event) => {
        const data = event.data;
        if (!data) return;
        if (data.type === 'target' && data.target) {
          this.onTargetReceived?.(data.target);
        } else if (data.type === 'chat' && data.message) {
          this.onMessageReceived?.(data.message);
        } else if (data.type === 'env_sync' && data.env) {
          this.onEnvReceived?.(data.env);
        } else if (data.type === 'group_dispatch' && Array.isArray(data.orders)) {
          this.onGroupDispatchReceived?.(data.orders, data.totSync || null);
        } else if (data.type === 'tot_sync') {
          this.onTotSyncReceived?.(data.totSync || null);
        }
      };
    } catch {
      // BroadcastChannel not supported in some older webviews
    }
  }

  private computeEnvKey(env?: RoomSharedEnvState): string {
    if (!env || Object.keys(env).length === 0) return '';
    return JSON.stringify({
      windSpeed: env.windSpeed,
      windDir: env.windDir,
      mapPresetId: env.mapPresetId,
      shooterPos: env.shooterPos,
      updatedAt: env.updatedAt,
    });
  }

  private addSeenId(set: Set<string>, id: string) {
    if (set.has(id)) return;
    set.add(id);
    if (set.size > 200) {
      const oldest = set.values().next().value;
      if (oldest !== undefined) set.delete(oldest);
    }
  }

  private recordStateBaseline(state: TacticalRoomState) {
    for (const t of state.targets || []) {
      if (t?.id) this.addSeenId(this.seenTargetIds, String(t.id));
    }
    for (const m of state.messages || []) {
      if (m?.id) this.addSeenId(this.seenMessageIds, String(m.id));
    }
    this.lastEnvKey = this.computeEnvKey(state.sharedEnv);
    this.lastGroupMissionsKey = JSON.stringify(state.groupMissions || {});
    this.lastTotKey = JSON.stringify(state.totSync || null);
    this.hasInitialHttpSync = true;
  }

  private applySyncedState(state: TacticalRoomState, isLocalMutation = false) {
    this.onStateChange?.(state);

    if (isLocalMutation) {
      this.recordStateBaseline(state);
      return;
    }

    const targetsList = Array.isArray(state.targets) ? state.targets : [];
    const messagesList = Array.isArray(state.messages) ? state.messages : [];
    const envKey = this.computeEnvKey(state.sharedEnv);
    const gmKey = JSON.stringify(state.groupMissions || {});
    const totKey = JSON.stringify(state.totSync || null);

    if (!this.hasInitialHttpSync) {
      this.recordStateBaseline(state);
      if (state.totSync?.active) {
        this.onTotSyncReceived?.(state.totSync);
      }
      const gmOrders = state.groupMissions ? Object.values(state.groupMissions) : [];
      if (gmOrders.length > 0) {
        this.onGroupDispatchReceived?.(gmOrders, state.totSync || null);
      }
      if ((this.role === 'shooter' || this.role === 'mortar') && targetsList.length > 0) {
        this.onTargetReceived?.(targetsList[0]);
      }
      if (envKey && state.sharedEnv) {
        this.onEnvReceived?.(state.sharedEnv);
      }
      return;
    }

    for (let i = targetsList.length - 1; i >= 0; i -= 1) {
      const t = targetsList[i];
      if (t?.id && !this.seenTargetIds.has(String(t.id))) {
        this.addSeenId(this.seenTargetIds, String(t.id));
        this.onTargetReceived?.(t);
      }
    }

    for (const m of messagesList) {
      if (m?.id && !this.seenMessageIds.has(String(m.id))) {
        this.addSeenId(this.seenMessageIds, String(m.id));
        this.onMessageReceived?.(m);
      }
    }

    if (envKey && envKey !== this.lastEnvKey && state.sharedEnv) {
      this.lastEnvKey = envKey;
      this.onEnvReceived?.(state.sharedEnv);
    }

    if (gmKey !== this.lastGroupMissionsKey) {
      this.lastGroupMissionsKey = gmKey;
      this.onGroupDispatchReceived?.(Object.values(state.groupMissions || {}), state.totSync || null);
    }

    if (totKey !== this.lastTotKey) {
      this.lastTotKey = totKey;
      this.onTotSyncReceived?.(state.totSync || null);
    }
  }

  private async syncViaHttp() {
    if (this.isDestroyed) return;
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(this.roomCode)}/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clientId: this.clientId,
          callsign: this.callsign,
          clanTag: this.clanTag,
          role: this.role,
          groupId: this.groupId,
          activeGame: this.activeGame,
        }),
      });
      if (res.status === 404 && !isJsonResponse(res)) {
        if (this.pollInterval) {
          clearInterval(this.pollInterval);
          this.pollInterval = null;
        }
        return;
      }
      if (res.ok && isJsonResponse(res)) {
        const state: TacticalRoomState = await res.json();
        this.httpFailures = 0;
        this.onConnectionChange?.(true);
        this.applySyncedState(state, false);
        return;
      }
      throw new Error('HTTP sync failed: ' + res.status);
    } catch {
      this.httpFailures += 1;
      if (this.httpFailures >= 3 && this.ws?.readyState !== WebSocket.OPEN) {
        this.onConnectionChange?.(false);
      }
    }
  }

  private startHttpSync() {
    this.syncViaHttp();
    if (typeof document !== 'undefined') {
      this.onVisibilityBound = () => {
        if (document.visibilityState === 'visible' && this.ws?.readyState !== WebSocket.OPEN) {
          this.syncViaHttp();
        }
      };
      document.addEventListener('visibilitychange', this.onVisibilityBound);
    }
    this.pollInterval = setInterval(() => {
      this.pollTick += 1;
      // Skip HTTP polling completely while WebSocket channel is live
      if (this.ws?.readyState === WebSocket.OPEN) {
        return;
      }
      // Exponential backoff on HTTP failures
      if (this.httpFailures >= 3) {
        const skipEvery = Math.min(8, Math.pow(2, Math.min(3, this.httpFailures - 2)));
        if (this.pollTick % skipEvery !== 0) return;
      }
      // Throttle background tab polling to ~14s (every 7th tick)
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && this.pollTick % 7 !== 0) {
        return;
      }
      this.syncViaHttp();
    }, 2000);
  }

  private connect() {
    if (this.isDestroyed) return;

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        this.hasEverConnectedWs = true;
        this.wsConnectFailures = 0;
        this.onConnectionChange?.(true);
        this.ws?.send(
          JSON.stringify({
            type: 'join',
            room: this.roomCode,
            clientId: this.clientId,
            callsign: this.callsign,
            clanTag: this.clanTag,
            role: this.role,
            groupId: this.groupId,
            activeGame: this.activeGame,
          })
        );

        this.pingInterval = setInterval(() => {
          if (this.ws?.readyState === WebSocket.OPEN) {
            this.ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 12000);
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.state) {
            this.recordStateBaseline(data.state);
            this.onStateChange?.(data.state);
          }
          if (data.type === 'target' && data.target) {
            this.onTargetReceived?.(data.target);
          }
          if (
            (data.type === 'chat' || data.type === 'target' || data.type === 'env_sync' || data.type === 'group_dispatch' || data.type === 'tot_sync') &&
            data.message
          ) {
            this.onMessageReceived?.(data.message);
          }
          if (data.type === 'env_sync' && data.env) {
            this.onEnvReceived?.(data.env);
          }
          if (data.type === 'group_dispatch' && Array.isArray(data.orders)) {
            this.onGroupDispatchReceived?.(data.orders, data.totSync || null);
          }
          if (data.type === 'tot_sync') {
            this.onTotSyncReceived?.(data.totSync || null);
          }
        } catch (e) {
          console.error('[TacticalRoomSocket] Message parse error:', e);
        }
      };

      this.ws.onclose = () => {
        clearInterval(this.pingInterval);
        if (!this.hasEverConnectedWs) {
          this.wsConnectFailures += 1;
        }
        if (!this.isDestroyed && (this.hasEverConnectedWs || this.wsConnectFailures < 2)) {
          setTimeout(() => this.connect(), 3000);
        }
      };

      this.ws.onerror = () => {};
    } catch {
      if (!this.hasEverConnectedWs) {
        this.wsConnectFailures += 1;
      }
      if (!this.isDestroyed && (this.hasEverConnectedWs || this.wsConnectFailures < 2)) {
        setTimeout(() => this.connect(), 3000);
      }
    }
  }

  public async sendTarget(target: TargetLog) {
    this.channel?.postMessage({ type: 'target', target });
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(this.roomCode)}/target`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          target,
          sender: this.callsign,
          clanTag: this.clanTag,
          role: this.role,
        }),
      });
      if (res.ok && isJsonResponse(res)) {
        const data = await res.json();
        if (data.state) this.applySyncedState(data.state, true);
      }
    } catch {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'target',
            room: this.roomCode,
            target,
            sender: this.callsign,
          })
        );
      }
    }
  }

  public async sendMessage(message: string, isQuickCommand = false) {
    const msgPreview: RoomChatMessage = {
      id: `local_${Date.now()}`,
      sender: this.callsign,
      clanTag: this.clanTag,
      role: this.role,
      text: message,
      timestamp: new Date().toLocaleTimeString(),
      isQuickCommand,
    };
    this.channel?.postMessage({ type: 'chat', message: msgPreview });

    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(this.roomCode)}/message`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message,
          sender: this.callsign,
          clanTag: this.clanTag,
          role: this.role,
          isQuickCommand,
        }),
      });
      if (res.ok && isJsonResponse(res)) {
        const data = await res.json();
        if (data.state) this.applySyncedState(data.state, true);
      }
    } catch {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'chat',
            room: this.roomCode,
            text: message,
            sender: this.callsign,
            isQuickCommand,
          })
        );
      }
    }
  }

  public async sendEnvSync(env: RoomSharedEnvState) {
    this.channel?.postMessage({ type: 'env_sync', env });
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(this.roomCode)}/env`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...env,
          sender: this.callsign,
          clanTag: this.clanTag,
          role: this.role,
        }),
      });
      if (res.ok && isJsonResponse(res)) {
        const data = await res.json();
        if (data.state) this.applySyncedState(data.state, true);
      }
    } catch {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: 'env_sync', room: this.roomCode, env }));
      }
    }
  }

  public async dispatchGroupMissions(
    orders: GroupMissionOrder[],
    startTot?: { maxTofSec: number; weaponKind: 'mortar' | 'sniper'; groups: string[] },
    summaryMessage?: string
  ) {
    const totPreview: TotSyncState | null = startTot
      ? {
          id: `local_tot_${Date.now()}`,
          active: true,
          issuedAtServerMs: Date.now(),
          maxTofSec: startTot.maxTofSec,
          weaponKind: startTot.weaponKind,
          groups: startTot.groups,
          commanderName: this.callsign,
        }
      : null;

    this.channel?.postMessage({ type: 'group_dispatch', orders, totSync: totPreview });
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(this.roomCode)}/dispatch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orders,
          startTot,
          summaryMessage,
          sender: this.callsign,
          clanTag: this.clanTag,
          role: this.role,
          groupId: this.groupId,
        }),
      });
      if (res.ok && isJsonResponse(res)) {
        const data = await res.json();
        if (data.state) this.applySyncedState(data.state, true);
      }
    } catch {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'group_dispatch',
            room: this.roomCode,
            orders,
            startTot,
            summaryMessage,
          })
        );
      }
    }
  }

  public async sendTotSync(params: {
    active: boolean;
    maxTofSec: number;
    weaponKind: 'mortar' | 'sniper';
    groups: string[];
  }) {
    const totPreview: TotSyncState | null = params.active
      ? {
          id: `local_tot_${Date.now()}`,
          active: true,
          issuedAtServerMs: Date.now(),
          maxTofSec: params.maxTofSec,
          weaponKind: params.weaponKind,
          groups: params.groups,
          commanderName: this.callsign,
        }
      : null;
    this.channel?.postMessage({ type: 'tot_sync', totSync: totPreview });
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(this.roomCode)}/tot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...params,
          sender: this.callsign,
          clanTag: this.clanTag,
          role: this.role,
        }),
      });
      if (res.ok && isJsonResponse(res)) {
        const data = await res.json();
        if (data.state) this.applySyncedState(data.state, true);
      }
    } catch {
      if (this.ws?.readyState === WebSocket.OPEN) {
        this.ws.send(
          JSON.stringify({
            type: 'tot_sync',
            room: this.roomCode,
            ...params,
          })
        );
      }
    }
  }

  public destroy() {
    this.isDestroyed = true;
    clearInterval(this.pingInterval);
    clearInterval(this.pollInterval);
    if (typeof document !== 'undefined' && this.onVisibilityBound) {
      document.removeEventListener('visibilitychange', this.onVisibilityBound);
      this.onVisibilityBound = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
  }
}

// ==========================================
// Accounts & Authentication Client State
// ==========================================

const STORAGE_KEY_AUTH_TOKEN = 'windy_calc_auth_token';
const STORAGE_KEY_AUTH_USER = 'windy_calc_auth_user';

export function getAuthToken(): string | null {
  return localStorage.getItem(STORAGE_KEY_AUTH_TOKEN);
}

export function getCurrentUser(): User | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AUTH_USER);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveAuthSession(token: string, user: User): void {
  localStorage.setItem(STORAGE_KEY_AUTH_TOKEN, token);
  localStorage.setItem(STORAGE_KEY_AUTH_USER, JSON.stringify(user));
}

export function clearAuthSession(): void {
  localStorage.removeItem(STORAGE_KEY_AUTH_TOKEN);
  localStorage.removeItem(STORAGE_KEY_AUTH_USER);
}

export async function registerUser(
  username: string,
  password: string,
  role: UserRole = 'player',
  extra?: { clanTag?: string; bio?: string; preferredGame?: string; region?: string }
): Promise<{ user: User; token: string }> {
  const res = await fetch('/api/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password, role, ...extra }),
  });
  const data = await parseApiJson<{ user: User; token: string }>(res, 'Ошибка регистрации');
  saveAuthSession(data.token, data.user);
  return data;
}

export async function loginUser(username: string, password: string): Promise<{ user: User; token: string }> {
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await parseApiJson<{ user: User; token: string }>(res, 'Ошибка входа');
  saveAuthSession(data.token, data.user);
  return data;
}

export async function fetchCurrentUser(): Promise<User | null> {
  const token = getAuthToken();
  if (!token) return null;
  try {
    const res = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (res.status === 401 || res.status === 403) {
      clearAuthSession();
      return null;
    }
    if (!res.ok || !isJsonResponse(res)) {
      return getCurrentUser();
    }
    const data = await res.json();
    if (data.user) {
      localStorage.setItem(STORAGE_KEY_AUTH_USER, JSON.stringify(data.user));
      return data.user;
    }
  } catch {
    // Offline, return cached
  }
  return getCurrentUser();
}

export async function updateUserProfile(profileData: {
  username?: string;
  bio?: string;
  clanTag?: string;
  preferredGame?: string;
  role?: string;
  avatarColor?: string;
  region?: string;
}): Promise<User> {
  const token = getAuthToken();
  if (!token) throw new Error('Необходимо войти в аккаунт');
  const res = await fetch('/api/auth/profile', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(profileData),
  });
  const data = await parseApiJson<{ user: User }>(res, 'Ошибка обновления профиля');
  localStorage.setItem(STORAGE_KEY_AUTH_USER, JSON.stringify(data.user));
  return data.user;
}

export async function changeUserPassword(oldPassword: string, newPassword: string): Promise<void> {
  const token = getAuthToken();
  if (!token) throw new Error('Необходимо войти в аккаунт');
  const res = await fetch('/api/auth/password', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ oldPassword, newPassword }),
  });
  const data = await parseApiJson<{ success?: boolean; token?: string }>(res, 'Ошибка смены пароля');
  if (data && typeof data.token === 'string' && data.token) {
    localStorage.setItem(STORAGE_KEY_AUTH_TOKEN, data.token);
  }
}

// ==========================================
// Community Hub (Maps, Weapons, Missions & Workshop Edit API)
// ==========================================

function getOptionalAuthHeaders(extra?: Record<string, string>): Record<string, string> {
  const token = getAuthToken();
  return {
    ...(extra || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export async function fetchCommunityMaps(search?: string, tag?: string, mine: boolean = false): Promise<CommunityMap[]> {
  try {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (tag) params.set('tag', tag);
    if (mine) params.set('mine', '1');
    const res = await fetch(`/api/community/maps?${params.toString()}`, {
      headers: getOptionalAuthHeaders(),
    });
    if (!res.ok || !isJsonResponse(res)) throw new Error('Failed to fetch maps');
    return await res.json();
  } catch (e) {
    console.warn('[API] Failed to fetch community maps:', e);
    return [];
  }
}

export async function publishCommunityMap(mapData: {
  title: string;
  description?: string;
  imageUrl: string;
  scalePxPerKm: number;
  gridSizeM?: number;
  gameTag?: string;
}): Promise<CommunityMap> {
  const token = getAuthToken();
  if (!token) throw new Error('Необходимо войти в аккаунт');

  const res = await fetch('/api/community/maps', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(mapData),
  });

  const data = await parseApiJson<{ map: CommunityMap }>(res, 'Ошибка публикации карты');
  return data.map;
}

export async function updateCommunityMap(
  id: string,
  mapData: {
    title?: string;
    description?: string;
    imageUrl?: string;
    scalePxPerKm?: number;
    gridSizeM?: number;
    gameTag?: string;
  }
): Promise<CommunityMap> {
  const token = getAuthToken();
  if (!token) throw new Error('Необходимо войти в аккаунт');
  const res = await fetch(`/api/community/maps/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(mapData),
  });
  const data = await parseApiJson<{ map: CommunityMap }>(res, 'Ошибка сохранения изменений карты');
  return data.map;
}

export async function deleteCommunityMap(id: string): Promise<void> {
  const token = getAuthToken();
  if (!token) throw new Error('Не авторизован');
  const res = await fetch(`/api/community/maps/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(res.status === 404 ? OFFLINE_API_MSG : 'Ошибка удаления');
}

export async function likeCommunityMap(id: string): Promise<{ liked: boolean; totalLikes: number }> {
  const token = getAuthToken();
  if (!token) throw new Error('Войдите в аккаунт, чтобы поставить лайк');
  const res = await fetch(`/api/community/maps/${encodeURIComponent(id)}/like`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return await parseApiJson<{ liked: boolean; totalLikes: number }>(res, 'Ошибка');
}

export async function fetchCommunityMissions(search?: string, mine: boolean = false): Promise<CommunityMission[]> {
  try {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (mine) params.set('mine', '1');
    const res = await fetch(`/api/community/missions?${params.toString()}`, {
      headers: getOptionalAuthHeaders(),
    });
    if (!res.ok || !isJsonResponse(res)) throw new Error('Failed to fetch missions');
    return await res.json();
  } catch (e) {
    console.warn('[API] Failed to fetch community missions:', e);
    return [];
  }
}

export async function publishCommunityMission(missionData: {
  title: string;
  description?: string;
  mapName: string;
  mapPresetId: string;
  targets: TargetLog[];
}): Promise<CommunityMission> {
  const token = getAuthToken();
  if (!token) throw new Error('Необходимо войти в аккаунт');

  const res = await fetch('/api/community/missions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(missionData),
  });

  const data = await parseApiJson<{ mission: CommunityMission }>(res, 'Ошибка публикации замеров');
  return data.mission;
}

export async function updateCommunityMission(
  id: string,
  missionData: {
    title?: string;
    description?: string;
    mapName?: string;
    mapPresetId?: string;
    targets?: TargetLog[];
  }
): Promise<CommunityMission> {
  const token = getAuthToken();
  if (!token) throw new Error('Необходимо войти в аккаунт');
  const res = await fetch(`/api/community/missions/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(missionData),
  });
  const data = await parseApiJson<{ mission: CommunityMission }>(res, 'Ошибка сохранения изменений миссии');
  return data.mission;
}

export async function deleteCommunityMission(id: string): Promise<void> {
  const token = getAuthToken();
  if (!token) throw new Error('Не авторизован');
  const res = await fetch(`/api/community/missions/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(res.status === 404 ? OFFLINE_API_MSG : 'Ошибка удаления');
}

export async function likeCommunityMission(id: string): Promise<{ liked: boolean; totalLikes: number }> {
  const token = getAuthToken();
  if (!token) throw new Error('Войдите в аккаунт, чтобы поставить лайк');
  const res = await fetch(`/api/community/missions/${encodeURIComponent(id)}/like`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return await parseApiJson<{ liked: boolean; totalLikes: number }>(res, 'Ошибка');
}

// ----------------- Community Weapons -----------------
export async function fetchCommunityWeapons(
  search?: string,
  tag?: string,
  type?: string,
  mine: boolean = false
): Promise<any[]> {
  try {
    const params = new URLSearchParams();
    if (search) params.set('search', search);
    if (tag && tag !== 'ALL') params.set('tag', tag);
    if (type && type !== 'ALL') params.set('type', type);
    if (mine) params.set('mine', '1');
    const res = await fetch(`/api/community/weapons?${params.toString()}`, {
      headers: getOptionalAuthHeaders(),
    });
    if (!res.ok || !isJsonResponse(res)) throw new Error('Failed to fetch weapons');
    return await res.json();
  } catch (e) {
    console.warn('[API] Failed to fetch community weapons:', e);
    return [];
  }
}

export async function publishCommunityWeapon(weaponData: any): Promise<any> {
  const token = getAuthToken();
  if (!token) throw new Error('Необходимо войти в аккаунт');

  const res = await fetch('/api/community/weapons', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(weaponData),
  });

  const data = await parseApiJson<{ weapon: any }>(res, 'Ошибка публикации профиля оружия');
  return data.weapon;
}

export async function updateCommunityWeapon(id: string, weaponData: any): Promise<any> {
  const token = getAuthToken();
  if (!token) throw new Error('Необходимо войти в аккаунт');
  const res = await fetch(`/api/community/weapons/${encodeURIComponent(id)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(weaponData),
  });
  const data = await parseApiJson<{ weapon: any }>(res, 'Ошибка сохранения профиля оружия');
  return data.weapon;
}

export async function deleteCommunityWeapon(id: string): Promise<void> {
  const token = getAuthToken();
  if (!token) throw new Error('Не авторизован');
  const res = await fetch(`/api/community/weapons/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(res.status === 404 ? OFFLINE_API_MSG : 'Ошибка удаления оружия');
}

export async function likeCommunityWeapon(id: string): Promise<{ liked: boolean; totalLikes: number }> {
  const token = getAuthToken();
  if (!token) throw new Error('Войдите в аккаунт, чтобы поставить лайк');
  const res = await fetch(`/api/community/weapons/${encodeURIComponent(id)}/like`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return await parseApiJson<{ liked: boolean; totalLikes: number }>(res, 'Ошибка');
}

export async function incrementItemDownload(type: 'map' | 'mission' | 'weapon', id: string): Promise<number> {
  try {
    const res = await fetch(`/api/community/${type}/${encodeURIComponent(id)}/download`, {
      method: 'POST',
    });
    if (!res.ok || !isJsonResponse(res)) return 0;
    const data = await res.json();
    return data.downloadsCount || 0;
  } catch {
    return 0;
  }
}

// ----------------- Workshop Comments -----------------
export async function fetchItemComments(itemId: string): Promise<any[]> {
  try {
    const res = await fetch(`/api/community/comments/${encodeURIComponent(itemId)}`);
    if (!res.ok || !isJsonResponse(res)) return [];
    return await res.json();
  } catch {
    return [];
  }
}

export async function postItemComment(itemId: string, itemType: string, content: string): Promise<any> {
  const token = getAuthToken();
  if (!token) throw new Error('Войдите в аккаунт, чтобы оставить комментарий');
  const res = await fetch('/api/community/comments', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ itemId, itemType, content }),
  });
  const data = await parseApiJson<{ comment: any }>(res, 'Ошибка отправки комментария');
  return data.comment;
}

export async function deleteItemComment(commentId: string): Promise<void> {
  const token = getAuthToken();
  if (!token) throw new Error('Не авторизован');
  const res = await fetch(`/api/community/comments/${encodeURIComponent(commentId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error(res.status === 404 ? OFFLINE_API_MSG : 'Ошибка удаления комментария');
}

// ----------------- Admin & 3-Server Cluster API -----------------
export async function fetchAdminUsers(): Promise<User[]> {
  const token = getAuthToken();
  if (!token) throw new Error('Не авторизован');
  const res = await fetch('/api/admin/users', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return await parseApiJson<User[]>(res, 'Доступ запрещён');
}

export async function updateAdminUserRole(
  userId: string,
  role: UserRole,
  isAdmin: boolean = role === 'admin'
): Promise<User> {
  const token = getAuthToken();
  if (!token) throw new Error('Не авторизован');
  const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}/role`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ role, isAdmin }),
  });
  const data = await parseApiJson<{ user: User }>(res, 'Ошибка изменения прав');
  return data.user;
}

export async function deleteAdminUser(userId: string): Promise<void> {
  const token = getAuthToken();
  if (!token) throw new Error('Не авторизован');
  const res = await fetch(`/api/admin/users/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  await parseApiJson(res, 'Ошибка удаления пользователя');
}

export async function fetchClusterStatus(): Promise<any> {
  const token = getAuthToken();
  if (!token) throw new Error('Необходимы права администратора');
  const res = await fetch('/api/cluster/status', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return await parseApiJson(res, 'Ошибка получения статуса кластера БД');
}

export async function saveClusterConfiguration(config: any): Promise<any> {
  const token = getAuthToken();
  if (!token) throw new Error('Необходимы права администратора');
  const res = await fetch('/api/cluster/config', {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(config),
  });
  const data = await parseApiJson<{ config: any }>(res, 'Ошибка сохранения конфигурации кластера');
  return data.config;
}

export async function triggerClusterSync(centralDbUrl?: string): Promise<any> {
  const token = getAuthToken();
  if (!token) throw new Error('Необходимы права администратора');
  const res = await fetch('/api/cluster/sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ centralDbUrl }),
  });
  return await parseApiJson(res, 'Ошибка синхронизации кластера');
}

export async function downloadDatabaseSnapshot(): Promise<any> {
  const token = getAuthToken();
  const res = await fetch('/api/cluster/snapshot', {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  return await parseApiJson(res, 'Доступ разрешён только администраторам');
}

export async function uploadDatabaseSnapshot(snapshot: any): Promise<any> {
  const token = getAuthToken();
  const res = await fetch('/api/cluster/snapshot', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(snapshot),
  });
  return await parseApiJson(res, 'Ошибка импорта снапшота БД');
}

// ----------------- Pre-Moderation & 30-Day Trash Archive API -----------------
export async function fetchModerationQueue(): Promise<ModerationQueueResponse> {
  const token = getAuthToken();
  if (!token) throw new Error('Требуется авторизация модератора');
  const res = await fetch('/api/moderation/queue', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return await parseApiJson<ModerationQueueResponse>(res, 'Ошибка загрузки очереди модерации');
}

export async function moderateCommunityItem(
  itemType: 'map' | 'mission' | 'weapon',
  id: string,
  decision: 'approved' | 'rejected',
  note: string = ''
): Promise<any> {
  const token = getAuthToken();
  if (!token) throw new Error('Требуется авторизация модератора');
  const res = await fetch(`/api/moderation/${encodeURIComponent(itemType)}/${encodeURIComponent(id)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ decision, note }),
  });
  const data = await parseApiJson<{ item: any }>(res, 'Ошибка модерации публикации');
  return data.item;
}

export async function fetchDeletedArchive(): Promise<DeletedArchiveItem[]> {
  const token = getAuthToken();
  if (!token) throw new Error('Требуется авторизация модератора');
  const res = await fetch('/api/moderation/trash', {
    headers: { Authorization: `Bearer ${token}` },
  });
  return await parseApiJson<DeletedArchiveItem[]>(res, 'Ошибка загрузки корзины');
}

export async function restoreDeletedArchive(
  archiveId: string
): Promise<{ restoredTable: string; originalId: string; title: string }> {
  const token = getAuthToken();
  if (!token) throw new Error('Требуется авторизация модератора');
  const res = await fetch(`/api/moderation/trash/${encodeURIComponent(archiveId)}/restore`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  return await parseApiJson<{ restoredTable: string; originalId: string; title: string }>(
    res,
    'Ошибка восстановления записи'
  );
}

export async function purgeExpiredDeletedArchive(): Promise<number> {
  const token = getAuthToken();
  if (!token) throw new Error('Требуется авторизация модератора');
  const res = await fetch('/api/moderation/trash/expired', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  const data = await parseApiJson<{ purged?: number }>(res, 'Ошибка очистки корзины');
  return data.purged || 0;
}
