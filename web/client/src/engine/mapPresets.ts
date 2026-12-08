import { GameId, TacticalGroupId } from '../types/ballistics';
import { GAME_CONFIGS } from './games';

export interface SniperPresetSnapshot {
  groupId: TacticalGroupId;
  distance: number;
  azimuth: number;
}

export type MeasureMode = 'scale' | 'distance' | 'azimuth' | 'none';
export type TouchToolMode = 'tap_target' | 'draw_line' | 'pan' | 'set_shooter';

export interface MapSessionState {
  presetId: string;
  customSrc?: string;
  customName?: string;
  scalePxPerKm: number | null;
  calibrationDistM: number;
  mode: MeasureMode;
  touchTool: TouchToolMode;
  activeSniperGroup: TacticalGroupId;
  sniperPositions: Partial<Record<TacticalGroupId, { x: number; y: number }>>;
  shooterPos: { x: number; y: number } | null;
  pointA: { x: number; y: number } | null;
  pointB: { x: number; y: number } | null;
  zoom: number;
  pan: { x: number; y: number };
  hasFittedZoom?: boolean;
}

export interface MapPreset {
  id: string;
  nameRu: string;
  nameEn: string;
  gameTag: 'Arma Reforger' | 'DayZ' | 'Squad' | 'Arma 3' | 'Custom';
  src: string;
  scalePxPerKm: number; // Pixels per 1000m
  gridSizeM: number;
  widthPx?: number;
  heightPx?: number;
}

export const ARMA_MAP_PRESETS: MapPreset[] = [
  // Arma Reforger
  {
    id: 'everon',
    nameRu: 'Эверон (12.8 км • Reforger)',
    nameEn: 'Everon (12.8 km • Reforger)',
    gameTag: 'Arma Reforger',
    src: '/maps/everon_hd.webp',
    scalePxPerKm: 320,
    gridSizeM: 1000,
    widthPx: 4096,
    heightPx: 4096,
  },
  {
    id: 'arland',
    nameRu: 'Арланд (4.1 км • Reforger)',
    nameEn: 'Arland (4.1 km • Reforger)',
    gameTag: 'Arma Reforger',
    src: '/maps/arland_hd.webp',
    scalePxPerKm: 1000,
    gridSizeM: 1000,
    widthPx: 4096,
    heightPx: 4096,
  },

  // DayZ
  {
    id: 'chernarus',
    nameRu: 'Чернорусь+ (15.4 км • DayZ)',
    nameEn: 'Chernarus+ (15.4 km • DayZ)',
    gameTag: 'DayZ',
    src: '/maps/chernarus.webp',
    scalePxPerKm: 252,
    gridSizeM: 1000,
    widthPx: 3872,
    heightPx: 3872,
  },
  {
    id: 'livonia',
    nameRu: 'Ливония (12.8 км • DayZ)',
    nameEn: 'Livonia (12.8 km • DayZ)',
    gameTag: 'DayZ',
    src: '/maps/livonia.webp',
    scalePxPerKm: 445,
    gridSizeM: 1000,
    widthPx: 5696,
    heightPx: 5696,
  },

  // Squad
  {
    id: 'gorodok',
    nameRu: 'Городок (4.1 км • Squad)',
    nameEn: 'Gorodok (4.1 km • Squad)',
    gameTag: 'Squad',
    src: '/maps/gorodok.webp',
    scalePxPerKm: 500,
    gridSizeM: 500,
    widthPx: 2048,
    heightPx: 2048,
  },
  {
    id: 'fallujah',
    nameRu: 'Фаллуджа (3.0 км • Squad)',
    nameEn: 'Fallujah (3.0 km • Squad)',
    gameTag: 'Squad',
    src: '/maps/fallujah.webp',
    scalePxPerKm: 680,
    gridSizeM: 300,
    widthPx: 2048,
    heightPx: 2048,
  },
  {
    id: 'yehorivka',
    nameRu: 'Егоровка (4.1 км • Squad)',
    nameEn: 'Yehorivka (4.1 km • Squad)',
    gameTag: 'Squad',
    src: '/maps/yehorivka.webp',
    scalePxPerKm: 500,
    gridSizeM: 500,
    widthPx: 2048,
    heightPx: 2048,
  },

  // Arma 3
  {
    id: 'altis',
    nameRu: 'Алтис (30.7 км • Arma 3)',
    nameEn: 'Altis (30.7 km • Arma 3)',
    gameTag: 'Arma 3',
    src: '/maps/altis.webp',
    scalePxPerKm: 109,
    gridSizeM: 1000,
    widthPx: 3392,
    heightPx: 3392,
  },
  {
    id: 'stratis',
    nameRu: 'Стратис (8.2 км • Arma 3)',
    nameEn: 'Stratis (8.2 km • Arma 3)',
    gameTag: 'Arma 3',
    src: '/maps/stratis.webp',
    scalePxPerKm: 440,
    gridSizeM: 1000,
    widthPx: 3616,
    heightPx: 3616,
  },
  {
    id: 'malden',
    nameRu: 'Мальден (12.8 км • Arma 3)',
    nameEn: 'Malden (12.8 km • Arma 3)',
    gameTag: 'Arma 3',
    src: '/maps/malden.webp',
    scalePxPerKm: 232,
    gridSizeM: 1000,
    widthPx: 2976,
    heightPx: 2976,
  },

  // Custom Screenshot
  {
    id: 'custom',
    nameRu: 'Свой скриншот (Ctrl+V)',
    nameEn: 'Custom Screenshot (Ctrl+V)',
    gameTag: 'Custom',
    src: '',
    scalePxPerKm: 0,
    gridSizeM: 1000,
  },
];

export function createInitialMapSession(gameId: GameId): MapSessionState {
  const cfg = GAME_CONFIGS[gameId];
  const preset = ARMA_MAP_PRESETS.find((p) => p.id === cfg.defaultMapId);
  return {
    presetId: cfg.defaultMapId,
    scalePxPerKm: preset?.scalePxPerKm || 500,
    calibrationDistM: preset?.gridSizeM || (gameId === 'squad' ? 300 : 1000),
    mode: 'distance',
    touchTool: 'draw_line',
    activeSniperGroup: 'sniper-1',
    sniperPositions: {},
    shooterPos: null,
    pointA: null,
    pointB: null,
    zoom: 0.35,
    pan: { x: 50, y: 50 },
    hasFittedZoom: false,
  };
}
