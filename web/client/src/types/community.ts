import { TargetLog } from './ballistics';

export type UserRole = 'admin' | 'moderator' | 'player';
export type ModerationStatus = 'pending' | 'approved' | 'rejected';

export interface DeletedArchiveItem {
  id: string;
  original_table: string;
  original_id: string;
  item_type: string;
  title: string;
  author_id?: string;
  deleted_by?: string;
  reason?: string;
  deleted_at: string;
  purge_after: string;
  daysRemaining: number;
  payload?: any;
}

export interface ModerationQueueResponse {
  maps: CommunityMap[];
  missions: CommunityMission[];
  weapons: CommunityWeapon[];
  pendingCount: number;
}

/** Normalizes any user role fields to admin, moderator, or player. */
export function getUserRole(user?: Pick<User, 'role' | 'is_admin'> | null): UserRole {
  if (!user) return 'player';
  if (user.is_admin || user.role === 'admin') return 'admin';
  if (user.role === 'moderator') return 'moderator';
  return 'player';
}

/** True only for full administrators (excludes moderators and players). */
export function isAdminUser(user?: Pick<User, 'role' | 'is_admin'> | null): boolean {
  return getUserRole(user) === 'admin';
}

/** True for users permitted to moderate community workshop items and comments. */
export function canModerateCommunity(user?: Pick<User, 'role' | 'is_admin'> | null): boolean {
  const role = getUserRole(user);
  return role === 'admin' || role === 'moderator';
}

export interface UserStats {
  mapsCount: number;
  missionsCount: number;
  weaponsCount: number;
  commentsCount: number;
  totalItems: number;
  totalLikesReceived: number;
  totalDownloadsReceived: number;
}

export interface User {
  id: string;
  username: string;
  role: UserRole;
  is_admin?: boolean;
  avatar_color: string;
  bio?: string;
  clan_tag?: string;
  preferred_game?: string;
  region?: 'RU' | 'GLOBAL';
  created_at: string;
  updated_at?: string;
  stats?: UserStats;
  likedItemIds?: string[];
}

export interface CommunityMap {
  id: string;
  user_id: string;
  author_name: string;
  author_clan?: string;
  title: string;
  description?: string;
  image_url: string;
  scale_px_per_km: number;
  grid_size_m: number;
  game_tag: string;
  likes_count: number;
  downloads_count: number;
  created_at: string;
  updated_at?: string;
  origin_region?: string;
  moderation_status?: ModerationStatus;
  moderation_note?: string;
  moderated_by?: string;
  moderated_at?: string;
}

export const SUPPORTED_GAMES = [
  'ALL',
  'Arma Reforger',
  'Arma 3',
  'DayZ',
  'Squad',
  'Custom',
] as const;

export type SupportedGame = typeof SUPPORTED_GAMES[number];

export interface CommunityMission {
  id: string;
  user_id: string;
  author_name: string;
  author_clan?: string;
  title: string;
  description?: string;
  map_name: string;
  map_preset_id: string;
  targets: TargetLog[];
  likes_count: number;
  downloads_count: number;
  created_at: string;
  updated_at?: string;
  origin_region?: string;
  moderation_status?: ModerationStatus;
  moderation_note?: string;
  moderated_by?: string;
  moderated_at?: string;
}

export interface CommunityWeapon {
  id: string;
  user_id: string;
  author_name: string;
  author_clan?: string;
  title: string;
  description?: string;
  game_tag: string;
  weapon_type: 'rifle' | 'mortar';
  caliber: string;
  v0?: number;
  k_drag?: number;
  wind_factor?: number;
  gravity_factor?: number;
  twist_step?: number;
  bullet_weight?: number;
  scope_table?: any;
  mortar_data?: any;
  likes_count: number;
  downloads_count: number;
  created_at: string;
  updated_at?: string;
  origin_region?: string;
  moderation_status?: ModerationStatus;
  moderation_note?: string;
  moderated_by?: string;
  moderated_at?: string;
}

export interface CommunityComment {
  id: string;
  item_id: string;
  item_type: 'map' | 'mission' | 'weapon';
  user_id: string;
  author_name: string;
  author_clan?: string;
  author_role?: string;
  content: string;
  created_at: string;
}

export interface ClusterConfig {
  nodeId: string;
  nodeRegion: 'RU' | 'GLOBAL' | 'CENTRAL_DB';
  dbMode: 'standalone' | 'regional_node' | 'central_master' | 'postgres_direct';
  centralDbUrl: string;
  clusterSecret: string;
  postgresUrl: string;
  ruNodeUrl: string;
  globalNodeUrl: string;
  lastSyncAt: string | null;
}
