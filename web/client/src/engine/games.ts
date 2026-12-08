import { GameId, Language, MortarProfile, TacticalGroupId, WeaponProfile } from '../types/ballistics';

export interface GameConfig {
  id: GameId;
  name: string;
  shortName: string;
  mapGameTag: 'Arma Reforger' | 'Squad' | 'Arma 3' | 'DayZ';
  supportsSniper: boolean;
  supportsMortar: boolean;
  supportsWindOnMortar: boolean;
  supportsWindOnRifle: boolean;
  defaultMapId: string;
  badgeCls: string;
  activeBtnCls: string;
  descRu: string;
  descEn: string;
}

export const GAME_CONFIGS: Record<GameId, GameConfig> = {
  arma_reforger: {
    id: 'arma_reforger',
    name: 'Arma Reforger',
    shortName: 'Reforger',
    mapGameTag: 'Arma Reforger',
    supportsSniper: true,
    supportsMortar: true,
    supportsWindOnMortar: true,
    supportsWindOnRifle: true,
    defaultMapId: 'everon',
    badgeCls: 'text-blue-300 border-blue-500/50 bg-blue-950/50',
    activeBtnCls: 'bg-blue-600 text-white border-blue-400',
    descRu: 'Снайперская баллистика, многозарядные миномёты (2Б14 / M252) с учётом ветра, карты Эверон и Арланд.',
    descEn: 'Sniper ballistics, multi-charge mortars (2B14 / M252) with wind drift, Everon & Arland maps.',
  },
  squad: {
    id: 'squad',
    name: 'Squad',
    shortName: 'Squad',
    mapGameTag: 'Squad',
    supportsSniper: false,
    supportsMortar: true,
    supportsWindOnMortar: false,
    supportsWindOnRifle: false,
    defaultMapId: 'gorodok',
    badgeCls: 'text-amber-300 border-amber-500/50 bg-amber-950/50',
    activeBtnCls: 'bg-amber-600 text-black border-amber-400',
    descRu: 'Замер дистанции по карте (зероинг 100/200/300м — без MRAD/MOA) и миномёты Squad UE4 (6400 mil, без ветра, парабола Δh).',
    descEn: 'Map distance & azimuth measurement (100/200/300m zeroing — no MRAD/MOA) + Squad UE4 mortars (6400 mil, zero wind, parabolic Δh).',
  },
  arma3: {
    id: 'arma3',
    name: 'Arma 3',
    shortName: 'Arma 3',
    mapGameTag: 'Arma 3',
    supportsSniper: true,
    supportsMortar: false,
    supportsWindOnMortar: false,
    supportsWindOnRifle: true,
    defaultMapId: 'altis',
    badgeCls: 'text-emerald-300 border-emerald-500/50 bg-emerald-950/50',
    activeBtnCls: 'bg-emerald-600 text-white border-emerald-400',
    descRu: 'Дальний снайпинг и ветровые поправки (MRAD/MOA), карты Алтис, Стратис, Мальден (миномёты скрыты).',
    descEn: 'Long-range sniping with wind solver (MRAD/MOA), Altis, Stratis, Malden maps (mortars hidden).',
  },
  dayz: {
    id: 'dayz',
    name: 'DayZ',
    shortName: 'DayZ',
    mapGameTag: 'DayZ',
    supportsSniper: false,
    supportsMortar: false,
    supportsWindOnMortar: false,
    supportsWindOnRifle: false,
    defaultMapId: 'chernarus',
    badgeCls: 'text-teal-300 border-teal-500/50 bg-teal-950/50',
    activeBtnCls: 'bg-teal-600 text-white border-teal-400',
    descRu: 'Замер дистанции по карте и азимута (зероинг 100/200/300м, без MRAD/MOA и миномётов). Карты Чернорусь+ / Ливония.',
    descEn: 'Map distance & azimuth measurement (100/200/300m zeroing, no MRAD/MOA or mortars). Chernarus+ & Livonia maps.',
  },
};

export const GAME_ORDER: GameId[] = ['arma_reforger', 'squad', 'arma3', 'dayz'];

export function getGameConfig(gameId: GameId): GameConfig {
  return GAME_CONFIGS[gameId] || GAME_CONFIGS.arma_reforger;
}

export function isGameId(value: string | null | undefined): value is GameId {
  return value === 'arma_reforger' || value === 'squad' || value === 'arma3' || value === 'dayz';
}

export function inferMortarGameId(mortar: MortarProfile): GameId {
  if (mortar.gameId && isGameId(mortar.gameId)) return mortar.gameId;
  const idLower = mortar.id.toLowerCase();
  const nameLower = mortar.name.toLowerCase();
  if (idLower.startsWith('squad_') || nameLower.includes('squad') || nameLower.includes('hell cannon') || nameLower.includes('ub-32')) {
    return 'squad';
  }
  return 'arma_reforger';
}

export function doesMortarMatchGame(mortar: MortarProfile, gameId: GameId): boolean {
  if (!getGameConfig(gameId).supportsMortar) return false;
  return inferMortarGameId(mortar) === gameId;
}

export function doesWeaponMatchGame(weapon: WeaponProfile, gameId: GameId): boolean {
  if (!getGameConfig(gameId).supportsSniper) return false;
  if (Array.isArray(weapon.gameTags) && weapon.gameTags.length > 0) {
    return weapon.gameTags.includes(gameId);
  }
  const id = weapon.id.toLowerCase();
  const isSquadNamed = id.startsWith('squad_') || weapon.name.toLowerCase().includes('squad');
  if (isSquadNamed) return false;
  return true;
}

export function getGroupShortLabel(groupId: TacticalGroupId, lang: Language = 'ru'): string {
  switch (groupId) {
    case 'command':
      return lang === 'ru' ? 'КОРР. / ВСЕ' : 'SPOTTER / ALL';
    case 'mortar-1':
      return 'М-1';
    case 'mortar-2':
      return 'М-2';
    case 'mortar-3':
      return 'М-3';
    case 'mortar-4':
      return 'М-4';
    case 'sniper-1':
      return 'С-1';
    case 'sniper-2':
      return 'С-2';
    case 'sniper-3':
      return 'С-3';
    case 'sniper-4':
      return 'С-4';
  }
}

export function getGroupFullLabel(groupId: TacticalGroupId, lang: Language = 'ru'): string {
  if (groupId === 'command') {
    return lang === 'ru' ? 'Корректировщик (Все группы)' : 'Spotter (All Groups)';
  }
  if (groupId.startsWith('mortar-')) {
    const num = groupId.split('-')[1];
    return lang === 'ru' ? `Миномёт — Расчёт М-${num}` : `Mortar Crew M-${num}`;
  }
  const num = groupId.split('-')[1];
  return lang === 'ru' ? `Снайпер — Расчёт С-${num}` : `Sniper Team S-${num}`;
}

export function isTacticalGroupId(value: string | null | undefined): value is TacticalGroupId {
  return (
    value === 'command' ||
    value === 'mortar-1' ||
    value === 'mortar-2' ||
    value === 'mortar-3' ||
    value === 'mortar-4' ||
    value === 'sniper-1' ||
    value === 'sniper-2' ||
    value === 'sniper-3' ||
    value === 'sniper-4'
  );
}

export const TACTICAL_GROUPS: TacticalGroupId[] = [
  'command',
  'mortar-1',
  'mortar-2',
  'mortar-3',
  'mortar-4',
  'sniper-1',
  'sniper-2',
  'sniper-3',
  'sniper-4',
];

export const MORTAR_GROUPS: TacticalGroupId[] = ['mortar-1', 'mortar-2', 'mortar-3', 'mortar-4'];
export const SNIPER_GROUPS: TacticalGroupId[] = ['sniper-1', 'sniper-2', 'sniper-3', 'sniper-4'];

export const GROUP_COLORS: Record<string, string> = {
  command: '#818cf8', // indigo
  'mortar-1': '#38bdf8', // sky
  'mortar-2': '#f59e0b', // amber
  'mortar-3': '#10b981', // emerald
  'mortar-4': '#a855f7', // purple
  'sniper-1': '#34d399', // emerald
  'sniper-2': '#60a5fa', // blue
  'sniper-3': '#f472b6', // pink
  'sniper-4': '#fbbf24', // yellow
};

export const GROUP_BADGE_CLASSES: Record<
  TacticalGroupId,
  { bgCls: string; textCls: string; borderCls: string }
> = {
  command: { bgCls: 'bg-indigo-950/60', textCls: 'text-indigo-300', borderCls: 'border-indigo-500/60' },
  'mortar-1': { bgCls: 'bg-sky-950/60', textCls: 'text-sky-300', borderCls: 'border-sky-500/60' },
  'mortar-2': { bgCls: 'bg-amber-950/60', textCls: 'text-amber-300', borderCls: 'border-amber-500/60' },
  'mortar-3': { bgCls: 'bg-emerald-950/60', textCls: 'text-emerald-300', borderCls: 'border-emerald-500/60' },
  'mortar-4': { bgCls: 'bg-purple-950/60', textCls: 'text-purple-300', borderCls: 'border-purple-500/60' },
  'sniper-1': { bgCls: 'bg-emerald-950/60', textCls: 'text-emerald-300', borderCls: 'border-emerald-500/60' },
  'sniper-2': { bgCls: 'bg-blue-950/60', textCls: 'text-blue-300', borderCls: 'border-blue-500/60' },
  'sniper-3': { bgCls: 'bg-pink-950/60', textCls: 'text-pink-300', borderCls: 'border-pink-500/60' },
  'sniper-4': { bgCls: 'bg-yellow-950/60', textCls: 'text-yellow-300', borderCls: 'border-yellow-500/60' },
};

export function getGroupBadgeStyle(groupId: TacticalGroupId) {
  return GROUP_BADGE_CLASSES[groupId] || GROUP_BADGE_CLASSES.command;
}

export function formatMortarMilUnit(milType?: string, lang: Language = 'ru'): string {
  return milType === 'WARSAW' ? (lang === 'ru' ? 'тыс.' : 'mil') : 'mil';
}

export function formatMortarAzimuth(
  params: {
    gameId?: GameId;
    azimuth: number;
    finalBearingDeg?: number;
    finalBearingMil?: number;
    milType?: string;
  },
  lang: Language = 'ru'
): { primary: string; secondary?: string; combined: string } {
  const deg = params.finalBearingDeg ?? params.azimuth;
  if (params.gameId === 'squad') {
    return { primary: `${deg}°`, combined: `${deg}°` };
  }
  const fullCircle = params.milType === 'WARSAW' ? 6000 : 6400;
  const normalizedDeg = ((deg % 360) + 360) % 360;
  const milVal =
    params.finalBearingMil !== undefined
      ? params.finalBearingMil
      : Math.round((normalizedDeg / 360) * fullCircle);
  const unit = formatMortarMilUnit(params.milType, lang);
  return {
    primary: `${milVal} ${unit}`,
    secondary: `${deg}°`,
    combined: `${milVal} ${unit} (${deg}°)`,
  };
}
