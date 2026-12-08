export type UnitType = 'MRAD' | 'MOA';
export type WindMode = 'meteo' | 'vector' | 'cross';
export type Language = 'ru' | 'en';
export type GameId = 'arma_reforger' | 'squad' | 'arma3' | 'dayz';

export type TacticalGroupId =
  | 'command'
  | 'mortar-1'
  | 'mortar-2'
  | 'mortar-3'
  | 'mortar-4'
  | 'sniper-1'
  | 'sniper-2'
  | 'sniper-3'
  | 'sniper-4';

export interface ScopeTable {
  [distance: string]: number;
}

export interface WeaponProfile {
  id: string;
  name: string;
  v0: number; // m/s
  k_drag: number; // ballistic drag coefficient
  wind_factor: number; // wind sensitivity factor
  gravity_factor?: number;
  gameTags?: GameId[];
  scope_table: ScopeTable;
}

export type MortarTableRow = [
  number, // rangeM
  number, // elevMil
  number, // tofSec
  number, // dElevPer100mMil
  number, // dTofPer100mSec
  number, // wCrossMilPer10ms
  number  // wLongMPer10ms
];

export interface MortarCharge {
  charge: number;
  v0: number; // m/s
  minDist: number; // m
  maxDist: number; // m
  dispersion: number; // m
  table?: MortarTableRow[];
}

export interface MortarProfile {
  id: string;
  name: string;
  caliber: string;
  minElevationMil: number; // e.g. 800 mil (approx 45 deg)
  maxElevationMil: number; // e.g. 1511 mil (approx 85 deg)
  milType: 'NATO' | 'WARSAW' | 'MRAD'; // NATO: 6400 mils/circle, WARSAW: 6000 mils/circle, MRAD: 6283.18
  gameId?: GameId;
  physicsModel?: 'standard' | 'squad_mortar' | 'squad_rocket';
  charges: Record<number, MortarCharge>;
}

export interface TargetLog {
  id: string;
  num: number;
  name: string;
  distance: number;
  azimuth: number;
  delta_h: number;
  cant: number;
  description: string;
  weapon: string;
  time_of_flight: number;
  hud_y: string;
  hud_x: string;
  target_pos_y: string;
  target_pos_x: string;
  start_pos_x?: string;
  start_pos_y?: string;
  summary_text: string;
  compact_payload: string;
  timestamp: string;
  targetGroupId?: TacticalGroupId;
  totDelaySec?: number;
}

export interface GroupMissionOrder {
  groupId: TacticalGroupId;
  groupLabel: string;
  groupKind: 'mortar' | 'sniper';
  gameId: GameId;
  targetName: string;
  distance: number;
  azimuth: number;
  finalBearingDeg?: number;
  finalBearingMil?: number;
  deltaH: number;
  weaponName: string;
  timeOfFlight: number;
  totDelaySec: number;
  maxTofSec: number;
  // Mortar specifics
  charge?: number;
  elevationMil?: number;
  elevationDeg?: number;
  milType?: string;
  windDriftMil?: number;
  dispersionRadius?: number;
  // Sniper specifics
  hudY?: string;
  hudX?: string;
  targetPosY?: string;
  targetPosX?: string;
  unitLabel?: UnitType;
  summaryText: string;
  issuedBy: string;
  updatedAt: string;
}

export interface TotSyncState {
  id: string;
  active: boolean;
  issuedAtServerMs: number;
  maxTofSec: number;
  weaponKind: 'mortar' | 'sniper';
  groups: string[];
  commanderName: string;
}

export interface WindParams {
  tab: WindMode;
  wind_speed: number;
  wind_dir: number; // Where it blows FROM (0-360)
  cw_speed: number; // Pure crosswind speed
  cw_dir: 'LEFT' | 'RIGHT'; // '← СПРАВА' or 'СЛЕВА →'
  kac_cross: number;
  kac_cross_dir: 'LEFT' | 'RIGHT';
  kac_head: number;
  kac_head_dir: 'HEAD' | 'TAIL';
}

export interface RifleCalculationResult {
  distance: number;
  drop_effective_mrad: number;
  total_hold_x: number;
  display_drop: number;
  display_hold_x: number;
  unit_label: UnitType;
  time_of_flight: number;
  crosswind: number;
  headwind: number;
  angle_deg: number;
  target_pos_y: string;
  target_pos_x: string;
  start_pos_x?: string;
  start_pos_y?: string;
  hud_y: string;
  hud_x: string;
  wind_info: string;
  hw_info: string;
  angle_info: string;
  cant_info: string;
  summary_text: string;
  compact_payload: string;
}

export interface MortarCalculationResult {
  charge: number;
  autoCharge: boolean;
  distance: number;
  elevation_deg: number;
  elevation_mil: number;
  base_elevation_mil?: number;
  height_correction_mil?: number;
  mil_type: string;
  time_of_flight: number;
  dispersion_radius: number;
  bearing_deg: number;
  bearing_mil?: number;
  cant_correction_mil: number;
  wind_drift_mil: number;
  wind_long_m?: number;
  final_bearing_deg: number;
  final_bearing_mil?: number;
  isInRange: boolean;
  physicsModel?: 'standard' | 'squad_mortar' | 'squad_rocket';
  message?: string;
  summary_text: string;
}
