import { MortarProfile, WeaponProfile } from '../types/ballistics';
import { ARMA_REFORGER_MORTAR_TABLES, normalizeMortarProfile } from './mortar';

export const DEFAULT_RIFLE_PROFILES: Record<string, WeaponProfile> = {
  'M40A5 (.308 Win / M61)': {
    id: 'm40a5',
    name: 'M40A5 (.308 Win / M61)',
    v0: 845.0,
    k_drag: 0.22,
    wind_factor: 4.8,
    gameTags: ['arma_reforger', 'arma3'],
    scope_table: {
      '100': 0.0,
      '200': 0.4,
      '300': 1.0,
      '400': 1.6,
      '500': 2.5,
      '600': 3.8,
      '700': 4.5,
      '800': 5.7,
      '900': 7.0,
      '1000': 8.2,
      '1100': 10.1,
      '1200': 12.7,
      '1300': 16.0,
      '1400': 20.0,
      '1500': 24.7,
      '1600': 30.1,
      '1700': 36.2,
      '1800': 43.0,
      '1900': 50.5,
      '2000': 58.7,
    },
  },
  'M200_Intervention (.408 CheyTac)': {
    id: 'm200',
    name: 'M200_Intervention (.408 CheyTac)',
    v0: 915.0,
    k_drag: 0.12,
    wind_factor: 3.296,
    gravity_factor: 1.0,
    gameTags: ['arma_reforger', 'arma3'],
    scope_table: {
      '100': 0.0,
      '200': 0.0,
      '300': 0.0,
      '400': 0.1,
      '500': 0.6,
      '600': 1.0,
      '700': 1.4,
      '800': 2.1,
      '900': 2.5,
      '1000': 3.2,
      '1100': 3.8,
      '1200': 4.2,
      '1300': 4.8,
      '1400': 5.5,
      '1500': 6.4,
      '1600': 7.2,
      '1700': 8.0,
      '1800': 9.1,
      '1900': 10.4,
      '2000': 12.0,
    },
  },
  'DVL-10 (.308 Win / M61)': {
    id: 'dvl10',
    name: 'DVL-10 (.308 Win / M61)',
    v0: 845.0,
    k_drag: 0.22,
    wind_factor: 3.662,
    gravity_factor: 1.0,
    gameTags: ['arma_reforger'],
    scope_table: {
      '100': 0.0,
      '200': 0.3,
      '300': 0.8,
      '400': 1.5,
      '500': 2.0,
      '600': 3.2,
      '700': 4.2,
      '800': 5.5,
      '900': 6.7,
      '1000': 8.3,
      '1100': 10.2,
      '1200': 12.4,
      '1300': 15.0,
      '1400': 18.2,
      '1500': 21.9,
      '1600': 26.2,
      '1700': 31.0,
      '1800': 36.5,
      '1900': 42.6,
      '2000': 49.3,
    },
  },
  'Орсис_Т-5000 (СЦ-152 8.6х70 мм)': {
    id: 'orsis_t5000',
    name: 'Орсис_Т-5000 (СЦ-152 8.6х70 мм)',
    v0: 900.0,
    k_drag: 0.2,
    wind_factor: 3.652,
    gameTags: ['arma_reforger', 'arma3'],
    scope_table: {
      '100': 0.0,
      '200': 0.8,
      '300': 1.5,
      '400': 2.5,
      '500': 3.5,
      '600': 5.0,
      '700': 5.9,
      '800': 7.4,
      '900': 9.1,
      '1000': 10.4,
      '1100': 12.0,
      '1200': 13.9,
      '1300': 16.1,
      '1400': 18.6,
      '1500': 21.4,
      '1600': 24.5,
      '1700': 27.9,
      '1800': 31.6,
      '1900': 35.6,
      '2000': 39.9,
    },
  },
  'M82A1 Barrett (.50 BMG)': {
    id: 'm82a1',
    name: 'M82A1 Barrett (.50 BMG)',
    v0: 880.0,
    k_drag: 0.2,
    wind_factor: 4.52,
    gameTags: ['arma_reforger', 'arma3'],
    scope_table: {
      '100': 0.0,
      '200': 0.4,
      '300': 1.6,
      '400': 2.1,
      '500': 3.8,
      '600': 5.0,
      '700': 6.0,
      '800': 8.2,
      '900': 9.3,
      '1000': 11.2,
      '1100': 13.2,
      '1200': 15.3,
      '1300': 17.5,
      '1400': 19.8,
      '1500': 22.2,
      '1600': 24.7,
      '1700': 27.3,
      '1800': 30.0,
      '1900': 32.8,
      '2000': 35.7,
    },
  },
  'M700 338 AP MRAD': {
    id: 'm700_338',
    name: 'M700 338 AP MRAD',
    v0: 900.0,
    k_drag: 0.2,
    wind_factor: 3.765,
    gameTags: ['arma_reforger', 'arma3'],
    scope_table: {
      '100': 0.0,
      '200': 0.5,
      '300': 1.3,
      '400': 2.2,
      '500': 2.8,
      '600': 3.9,
      '700': 5.1,
      '800': 6.0,
      '900': 7.1,
      '1000': 8.4,
      '1100': 10.0,
      '1200': 11.9,
      '1300': 14.1,
      '1400': 16.6,
      '1500': 19.4,
      '1600': 22.5,
      '1700': 25.9,
      '1800': 29.6,
      '1900': 33.6,
      '2000': 37.9,
    },
  },
  'M4A1 Block II (5.56x45 NATO)': {
    id: 'm4a1_block2',
    name: 'M4A1 Block II (5.56x45 NATO)',
    v0: 1030.0,
    k_drag: 0.2,
    wind_factor: 6.47,
    gameTags: ['arma_reforger', 'arma3'],
    scope_table: {
      '100': 0.0,
      '200': 0.7,
      '300': 1.2,
      '400': 2.1,
      '500': 3.7,
      '600': 4.5,
      '700': 5.4,
      '800': 6.6,
      '900': 8.9,
      '1000': 11.3,
      '1100': 13.8,
      '1200': 16.4,
      '1300': 19.1,
      '1400': 21.9,
      '1500': 24.8,
      '1600': 27.8,
      '1700': 30.9,
      '1800': 34.1,
      '1900': 37.4,
      '2000': 40.8,
    },
  },
};

export const DEFAULT_MORTAR_PROFILES: Record<string, MortarProfile> = {
  '82-мм 2Б14 «Поднос» • О-832ДУ (ОФ)': {
    id: 'reforger_2b14',
    name: '82-мм 2Б14 «Поднос» • О-832ДУ (ОФ)',
    caliber: '82 mm HE',
    minElevationMil: 750,
    maxElevationMil: 1500,
    milType: 'WARSAW', // 6000 mil circle
    gameId: 'arma_reforger',
    physicsModel: 'standard',
    charges: ARMA_REFORGER_MORTAR_TABLES.reforger_2b14,
  },
  '82-мм 2Б14 «Поднос» • Д-832ДУ (Дым)': {
    id: 'reforger_2b14_smoke',
    name: '82-мм 2Б14 «Поднос» • Д-832ДУ (Дым)',
    caliber: '82 mm Smoke',
    minElevationMil: 750,
    maxElevationMil: 1500,
    milType: 'WARSAW',
    gameId: 'arma_reforger',
    physicsModel: 'standard',
    charges: ARMA_REFORGER_MORTAR_TABLES.reforger_2b14_smoke,
  },
  '82-мм 2Б14 «Поднос» • С-832С (Освет)': {
    id: 'reforger_2b14_illum',
    name: '82-мм 2Б14 «Поднос» • С-832С (Освет)',
    caliber: '82 mm Illum',
    minElevationMil: 750,
    maxElevationMil: 1500,
    milType: 'WARSAW',
    gameId: 'arma_reforger',
    physicsModel: 'standard',
    charges: ARMA_REFORGER_MORTAR_TABLES.reforger_2b14_illum,
  },
  '81-мм M252 • M821 (ОФ / HE)': {
    id: 'reforger_m252',
    name: '81-мм M252 • M821 (ОФ / HE)',
    caliber: '81 mm HE',
    minElevationMil: 800,
    maxElevationMil: 1550,
    milType: 'NATO', // 6400 mil circle
    gameId: 'arma_reforger',
    physicsModel: 'standard',
    charges: ARMA_REFORGER_MORTAR_TABLES.reforger_m252,
  },
  '81-мм M252 • M819 (Дым / Smoke)': {
    id: 'reforger_m252_smoke',
    name: '81-мм M252 • M819 (Дым / Smoke)',
    caliber: '81 mm Smoke',
    minElevationMil: 800,
    maxElevationMil: 1550,
    milType: 'NATO',
    gameId: 'arma_reforger',
    physicsModel: 'standard',
    charges: ARMA_REFORGER_MORTAR_TABLES.reforger_m252_smoke,
  },
  '81-мм M252 • M853A1 (Освет / Illum)': {
    id: 'reforger_m252_illum',
    name: '81-мм M252 • M853A1 (Освет / Illum)',
    caliber: '81 mm Illum',
    minElevationMil: 800,
    maxElevationMil: 1550,
    milType: 'NATO',
    gameId: 'arma_reforger',
    physicsModel: 'standard',
    charges: ARMA_REFORGER_MORTAR_TABLES.reforger_m252_illum,
  },
  '81-мм M252 Mortar (Squad)': {
    id: 'squad_m252',
    name: '81-мм M252 Mortar (Squad)',
    caliber: '81 mm',
    minElevationMil: 800,
    maxElevationMil: 1580,
    milType: 'NATO', // Squad 6400 mil scale (800-1579 mil)
    gameId: 'squad',
    physicsModel: 'squad_mortar',
    charges: {
      0: { charge: 0, v0: 110.0, minDist: 50, maxDist: 1235, dispersion: 15 },
    },
  },
  '82-мм 2Б14 «Поднос» (Squad)': {
    id: 'squad_2b14',
    name: '82-мм 2Б14 «Поднос» (Squad)',
    caliber: '82 mm',
    minElevationMil: 800,
    maxElevationMil: 1580,
    milType: 'NATO', // Squad uses 6400 mil scale across all 81/82mm mortar optics
    gameId: 'squad',
    physicsModel: 'squad_mortar',
    charges: {
      0: { charge: 0, v0: 110.0, minDist: 50, maxDist: 1235, dispersion: 15 },
    },
  },
  'Hell Cannon (Squad • Повстанцы)': {
    id: 'squad_hellcannon',
    name: 'Hell Cannon (Squad • Повстанцы)',
    caliber: 'Improvised 150 mm',
    minElevationMil: 800,
    maxElevationMil: 1511,
    milType: 'NATO',
    gameId: 'squad',
    physicsModel: 'squad_mortar',
    charges: {
      0: { charge: 0, v0: 95.3, minDist: 100, maxDist: 925, dispersion: 28 },
    },
  },
  'UB-32 С-5М (Squad • Техничка)': {
    id: 'squad_ub32',
    name: 'UB-32 С-5М (Squad • Техничка)',
    caliber: '57 mm Rockets',
    minElevationMil: 50,
    maxElevationMil: 850,
    milType: 'NATO',
    gameId: 'squad',
    physicsModel: 'squad_rocket',
    charges: {
      0: { charge: 0, v0: 140.0, minDist: 250, maxDist: 2000, dispersion: 45 },
    },
  },
  'БМ-21 «Град» (Squad • Ополчение)': {
    id: 'squad_bm21',
    name: 'БМ-21 «Град» (Squad • Ополчение)',
    caliber: '122 mm Rockets',
    minElevationMil: 80,
    maxElevationMil: 900,
    milType: 'NATO',
    gameId: 'squad',
    physicsModel: 'squad_rocket',
    charges: {
      0: { charge: 0, v0: 210.0, minDist: 900, maxDist: 4500, dispersion: 55 },
    },
  },
  '120-мм 2Б11 «Сани» (Arma Reforger Mod)': {
    id: 'mortar_120mm',
    name: '120-мм 2Б11 «Сани» (Arma Reforger Mod)',
    caliber: '120 mm',
    minElevationMil: 750,
    maxElevationMil: 1420,
    milType: 'WARSAW',
    gameId: 'arma_reforger',
    physicsModel: 'standard',
    charges: {
      0: { charge: 0, v0: 119.0, minDist: 460, maxDist: 1400, dispersion: 12 },
      1: { charge: 1, v0: 172.0, minDist: 800, maxDist: 2800, dispersion: 20 },
      2: { charge: 2, v0: 221.0, minDist: 1200, maxDist: 4600, dispersion: 28 },
      3: { charge: 3, v0: 272.0, minDist: 1500, maxDist: 6000, dispersion: 36 },
      4: { charge: 4, v0: 310.0, minDist: 1800, maxDist: 7100, dispersion: 45 },
    },
  },
  '60-мм M224 (Arma Reforger Mod)': {
    id: 'mortar_60mm',
    name: '60-мм M224 (Arma Reforger Mod)',
    caliber: '60 mm',
    minElevationMil: 800,
    maxElevationMil: 1511,
    milType: 'NATO',
    gameId: 'arma_reforger',
    physicsModel: 'standard',
    charges: {
      0: { charge: 0, v0: 65.0, minDist: 70, maxDist: 400, dispersion: 6 },
      1: { charge: 1, v0: 115.0, minDist: 200, maxDist: 1300, dispersion: 12 },
      2: { charge: 2, v0: 158.0, minDist: 380, maxDist: 2400, dispersion: 19 },
      3: { charge: 3, v0: 198.0, minDist: 550, maxDist: 3500, dispersion: 26 },
    },
  },
};

const STORAGE_KEY_PROFILES = 'windy_calc_profiles';
const STORAGE_KEY_MORTARS = 'windy_calc_mortar_profiles';

const DEFAULT_RIFLE_BY_ID: Record<string, WeaponProfile> = Object.fromEntries(
  Object.values(DEFAULT_RIFLE_PROFILES).map((p) => [p.id, p])
);

const DEFAULT_MORTAR_BY_ID: Record<string, MortarProfile> = Object.fromEntries(
  Object.values(DEFAULT_MORTAR_PROFILES).map((m) => [m.id, m])
);

export function mergeAndNormalizeRifles(extra: Record<string, WeaponProfile>): Record<string, WeaponProfile> {
  const merged = { ...DEFAULT_RIFLE_PROFILES };
  for (const [k, item] of Object.entries(extra || {})) {
    const def = DEFAULT_RIFLE_BY_ID[item.id];
    merged[k] = def ? { ...item, gameTags: item.gameTags || def.gameTags } : item;
  }
  return merged;
}

const LEGACY_MORTAR_ID_ALIAS: Record<string, string> = {
  '2b14': 'reforger_2b14',
  m252: 'reforger_m252',
};

export function mergeAndNormalizeMortars(extra: Record<string, MortarProfile>): Record<string, MortarProfile> {
  const merged: Record<string, MortarProfile> = { ...DEFAULT_MORTAR_PROFILES };
  for (const [k, rawItem] of Object.entries(extra || {})) {
    const rawId = (rawItem.id || '').toLowerCase();
    const canonicalId = LEGACY_MORTAR_ID_ALIAS[rawId] || rawItem.id;
    const def = DEFAULT_MORTAR_BY_ID[canonicalId];
    const normalized = normalizeMortarProfile({ ...rawItem, id: canonicalId });
    if (def) {
      merged[def.name] = normalizeMortarProfile({
        ...normalized,
        name: def.name,
        caliber: def.caliber,
        gameId: def.gameId,
        milType: def.milType,
        physicsModel: def.physicsModel,
      });
    } else {
      merged[k] = normalized;
    }
  }
  return merged;
}

export function loadSavedProfiles(): Record<string, WeaponProfile> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_PROFILES);
    if (!raw) return DEFAULT_RIFLE_PROFILES;
    const parsed = JSON.parse(raw);
    return mergeAndNormalizeRifles(parsed);
  } catch {
    return DEFAULT_RIFLE_PROFILES;
  }
}

export function saveProfiles(profiles: Record<string, WeaponProfile>): void {
  try {
    localStorage.setItem(STORAGE_KEY_PROFILES, JSON.stringify(profiles));
  } catch (e) {
    console.error('Failed to save profiles to localStorage', e);
  }
}

export function loadSavedMortarProfiles(): Record<string, MortarProfile> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_MORTARS);
    if (!raw) return DEFAULT_MORTAR_PROFILES;
    const parsed = JSON.parse(raw);
    return mergeAndNormalizeMortars(parsed);
  } catch {
    return DEFAULT_MORTAR_PROFILES;
  }
}

export function saveMortarProfiles(mortars: Record<string, MortarProfile>): void {
  try {
    localStorage.setItem(STORAGE_KEY_MORTARS, JSON.stringify(mortars));
  } catch (e) {
    console.error('Failed to save mortar profiles to localStorage', e);
  }
}
