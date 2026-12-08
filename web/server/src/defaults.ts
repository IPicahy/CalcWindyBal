export interface WeaponProfile {
  id: string;
  name: string;
  v0: number;
  k_drag: number;
  wind_factor: number;
  gravity_factor?: number;
  twist_step?: number;
  bullet_weight?: number;
  caliber?: string;
  scope_table: Record<string, number>;
  is_default?: boolean;
}

export interface MortarCharge {
  v0: number;
  minDist: number;
  maxDist: number;
}

export interface MortarProfile {
  id: string;
  name: string;
  caliber: number;
  minRange: number;
  maxRange: number;
  milType: 'USSR_6000' | 'NATO_6400';
  charges: Record<number, MortarCharge>;
  elevationTable?: Record<number, Record<number, number>>;
  is_default?: boolean;
}

export const DEFAULT_RIFLE_PROFILES: Record<string, WeaponProfile> = {
  'M40A5 (.308 Win / M61)': {
    id: 'm40a5',
    name: 'M40A5 (.308 Win / M61)',
    v0: 845.0,
    k_drag: 0.22,
    wind_factor: 4.8,
    bullet_weight: 11.3,
    caliber: '7.62x51mm',
    scope_table: {
      '100': 0.0, '200': 0.4, '300': 1.0, '400': 1.6, '500': 2.5,
      '600': 3.8, '700': 4.5, '800': 5.7, '900': 7.0, '1000': 8.2,
      '1100': 10.1, '1200': 12.7, '1300': 16.0, '1400': 20.0, '1500': 24.7,
      '1600': 30.1, '1700': 36.2, '1800': 43.0, '1900': 50.5, '2000': 58.7,
    },
    is_default: true,
  },
  'M200_Intervention (.408 CheyTac)': {
    id: 'm200',
    name: 'M200_Intervention (.408 CheyTac)',
    v0: 915.0,
    k_drag: 0.12,
    wind_factor: 3.296,
    bullet_weight: 27.1,
    caliber: '.408 CheyTac',
    scope_table: {
      '100': 0.0, '200': 0.0, '300': 0.0, '400': 0.1, '500': 0.6,
      '600': 1.0, '700': 1.4, '800': 2.1, '900': 2.5, '1000': 3.2,
      '1100': 3.8, '1200': 4.2, '1300': 4.8, '1400': 5.5, '1500': 6.4,
      '1600': 7.2, '1700': 8.0, '1800': 9.1, '1900': 10.4, '2000': 12.0,
    },
    is_default: true,
  },
  'DVL-10 (.308 Win / M61)': {
    id: 'dvl10',
    name: 'DVL-10 (.308 Win / M61)',
    v0: 845.0,
    k_drag: 0.22,
    wind_factor: 3.662,
    bullet_weight: 11.3,
    caliber: '7.62x51mm',
    scope_table: {
      '100': 0.0, '200': 0.3, '300': 0.8, '400': 1.5, '500': 2.0,
      '600': 3.2, '700': 4.2, '800': 5.5, '900': 6.7, '1000': 8.3,
      '1100': 10.2, '1200': 12.4, '1300': 15.0, '1400': 18.2, '1500': 21.9,
      '1600': 26.2, '1700': 31.0, '1800': 36.5, '1900': 42.6, '2000': 49.3,
    },
    is_default: true,
  },
  'Орсис_Т-5000 (СЦ-152 8.6х70 мм)': {
    id: 'orsis_t5000',
    name: 'Орсис_Т-5000 (СЦ-152 8.6х70 мм)',
    v0: 900.0,
    k_drag: 0.2,
    wind_factor: 3.652,
    bullet_weight: 16.2,
    caliber: '.338 Lapua Mag',
    scope_table: {
      '100': 0.0, '200': 0.2, '300': 0.7, '400': 1.2, '500': 1.9,
      '600': 2.7, '700': 3.6, '800': 4.6, '900': 5.7, '1000': 6.9,
      '1100': 8.2, '1200': 9.7, '1300': 11.4, '1400': 13.3, '1500': 15.4,
      '1600': 17.8, '1700': 20.4, '1800': 23.3, '1900': 26.5, '2000': 30.1,
    },
    is_default: true,
  },
  'СВ-98 (7Н14 7.62х54 мм)': {
    id: 'sv98',
    name: 'СВ-98 (7Н14 7.62х54 мм)',
    v0: 825.0,
    k_drag: 0.24,
    wind_factor: 4.12,
    bullet_weight: 9.9,
    caliber: '7.62x54R',
    scope_table: {
      '100': 0.0, '200': 0.4, '300': 1.0, '400': 1.8, '500': 2.8,
      '600': 4.0, '700': 5.4, '800': 7.1, '900': 9.1, '1000': 11.4,
      '1100': 14.1, '1200': 17.2, '1300': 20.8, '1400': 24.9, '1500': 29.6,
      '1600': 35.0, '1700': 41.2, '1800': 48.2, '1900': 56.1, '2000': 65.0,
    },
    is_default: true,
  },
};

export const DEFAULT_MORTAR_PROFILES: Record<string, MortarProfile> = {
  '2Б14 «Поднос» (82-мм)': {
    id: '2b14',
    name: '2Б14 «Поднос» (82-мм)',
    caliber: 82,
    minRange: 85,
    maxRange: 3900,
    milType: 'USSR_6000',
    charges: {
      0: { v0: 70, minDist: 85, maxDist: 475 },
      1: { v0: 110, minDist: 250, maxDist: 1100 },
      2: { v0: 155, minDist: 500, maxDist: 2200 },
      3: { v0: 195, minDist: 800, maxDist: 3100 },
      4: { v0: 228, minDist: 1100, maxDist: 3900 },
    },
    is_default: true,
  },
  '2С12 «Сани» (120-мм)': {
    id: '2s12',
    name: '2С12 «Сани» (120-мм)',
    caliber: 120,
    minRange: 480,
    maxRange: 7100,
    milType: 'USSR_6000',
    charges: {
      0: { v0: 119, minDist: 480, maxDist: 1400 },
      1: { v0: 172, minDist: 900, maxDist: 2800 },
      2: { v0: 221, minDist: 1500, maxDist: 4300 },
      3: { v0: 263, minDist: 2000, maxDist: 5700 },
      4: { v0: 302, minDist: 2500, maxDist: 7100 },
    },
    is_default: true,
  },
  'M224 Mortar (60-mm NATO)': {
    id: 'm224',
    name: 'M224 Mortar (60-mm NATO)',
    caliber: 60,
    minRange: 70,
    maxRange: 3500,
    milType: 'NATO_6400',
    charges: {
      0: { v0: 68, minDist: 70, maxDist: 450 },
      1: { v0: 128, minDist: 250, maxDist: 1400 },
      2: { v0: 174, minDist: 550, maxDist: 2400 },
      3: { v0: 215, minDist: 900, maxDist: 3500 },
    },
    is_default: true,
  },
  'M252 Mortar (81-mm NATO)': {
    id: 'm252',
    name: 'M252 Mortar (81-mm NATO)',
    caliber: 81,
    minRange: 100,
    maxRange: 5650,
    milType: 'NATO_6400',
    charges: {
      0: { v0: 73, minDist: 100, maxDist: 500 },
      1: { v0: 135, minDist: 300, maxDist: 1600 },
      2: { v0: 185, minDist: 650, maxDist: 3000 },
      3: { v0: 236, minDist: 1000, maxDist: 4500 },
      4: { v0: 274, minDist: 1300, maxDist: 5650 },
    },
    is_default: true,
  },
};

export interface SeededMissionPreset {
  legacyTitleKeyword: string;
  title: string;
  gameTag: 'DayZ' | 'Squad' | 'Arma Reforger' | 'Arma 3';
  mapName: string;
  mapPresetId: string;
  desc: string;
  targets: Array<Record<string, any>>;
}

function buildSeededTarget(params: {
  id: string;
  num: number;
  name: string;
  sx: number;
  sy: number;
  tx: number;
  ty: number;
  scalePxPerKm: number;
  weapon: string;
  tofPerKm?: number;
  milAt1Km?: number;
  windMil?: string;
}): Record<string, any> {
  const dx = params.tx - params.sx;
  const dy = params.ty - params.sy;
  const distPx = Math.hypot(dx, dy);
  const distance = Math.round((distPx / params.scalePxPerKm) * 1000);
  const rawAz = ((Math.atan2(dx, -dy) * 180) / Math.PI + 360) % 360;
  const azimuth = Number(rawAz.toFixed(1));
  const isSniper = Boolean(params.tofPerKm && params.milAt1Km);
  const tof = isSniper
    ? Number((((distance / 1000) ** 1.18) * (params.tofPerKm || 1.15)).toFixed(2))
    : 0;
  const dropMil = isSniper
    ? Number((((distance / 1000) ** 1.45) * (params.milAt1Km || 5.5)).toFixed(1))
    : 0;

  return {
    id: params.id,
    num: params.num,
    name: params.name,
    distance,
    azimuth,
    delta_h: 0,
    cant: 0,
    start_pos_x: String(params.sx),
    start_pos_y: String(params.sy),
    target_pos_x: String(params.tx),
    target_pos_y: String(params.ty),
    weapon: params.weapon,
    time_of_flight: tof,
    hud_y: isSniper ? `${dropMil} MIL` : `${distance} м`,
    hud_x: isSniper ? params.windMil || '0.3 MIL' : '—',
    description: isSniper
      ? `${params.name}: ${distance} м, азимут ${azimuth}°`
      : `${params.name}: ${distance} м`,
    summary_text: isSniper ? `${distance}м • ${azimuth}° • ${dropMil} MIL` : `${distance} м`,
    compact_payload: `${distance}m_${azimuth}d`,
  };
}

export const SEEDED_MISSION_PRESETS: SeededMissionPreset[] = [
  {
    legacyTitleKeyword: 'Зеленогорск',
    title: 'DayZ: Сектор Зеленогорск — Военная база & Green Mountain',
    gameTag: 'DayZ',
    mapName: 'Chernarus+ (15.4 km)',
    mapPresetId: 'chernarus',
    desc: 'Реальные замеры с высоты 296 восточнее Зеленогорска: казармы западной военной базы, северная АЗС и радиовышка Green Mountain.',
    targets: [
      buildSeededTarget({
        id: 'seed_dayz_1',
        num: 1,
        name: 'Казармы военной базы',
        sx: 835,
        sy: 2525,
        tx: 575,
        ty: 2568,
        scalePxPerKm: 252,
        weapon: 'Дальномер',
      }),
      buildSeededTarget({
        id: 'seed_dayz_2',
        num: 2,
        name: 'АЗС северный въезд',
        sx: 835,
        sy: 2525,
        tx: 672,
        ty: 2456,
        scalePxPerKm: 252,
        weapon: 'Дальномер',
      }),
      buildSeededTarget({
        id: 'seed_dayz_3',
        num: 3,
        name: 'Вышка Green Mountain',
        sx: 835,
        sy: 2525,
        tx: 928,
        ty: 2368,
        scalePxPerKm: 252,
        weapon: 'Дальномер',
      }),
    ],
  },
  {
    legacyTitleKeyword: 'Городок',
    title: 'Squad: Замеры в долине "Городок" — Речная переправа',
    gameTag: 'Squad',
    mapName: 'Gorodok (4.1 km)',
    mapPresetId: 'gorodok',
    desc: 'Реальные ориентиры в излучине реки с западного гребня: резервуары нефтебазы, восточный мост и южный перекрёсток.',
    targets: [
      buildSeededTarget({
        id: 'seed_squad_1',
        num: 1,
        name: 'Резервуары нефтебазы',
        sx: 1070,
        sy: 575,
        tx: 860,
        ty: 265,
        scalePxPerKm: 500,
        weapon: 'Дальномер',
      }),
      buildSeededTarget({
        id: 'seed_squad_2',
        num: 2,
        name: 'Восточный мост реки',
        sx: 1070,
        sy: 575,
        tx: 1485,
        ty: 512,
        scalePxPerKm: 500,
        weapon: 'Дальномер',
      }),
      buildSeededTarget({
        id: 'seed_squad_3',
        num: 3,
        name: 'Южный перекрёсток',
        sx: 1070,
        sy: 575,
        tx: 1318,
        ty: 815,
        scalePxPerKm: 500,
        weapon: 'Дальномер',
      }),
    ],
  },
  {
    legacyTitleKeyword: 'Сен-Филипп',
    title: 'Arma Reforger: Сектор Сен-Филипп — Трасса & ВПП',
    gameTag: 'Arma Reforger',
    mapName: 'Everon (12.8 km)',
    mapPresetId: 'everon',
    desc: 'Снайперская позиция на гребне восточнее Сен-Филиппа: контроль южной развязки шоссе, КПП аэродрома и северных ангаров ВПП.',
    targets: [
      buildSeededTarget({
        id: 'seed_ref_1',
        num: 1,
        name: 'Южная развязка шоссе',
        sx: 1735,
        sy: 620,
        tx: 1568,
        ty: 668,
        scalePxPerKm: 320,
        weapon: 'M24 Sniper (.308 Win)',
        tofPerKm: 1.48,
        milAt1Km: 8.8,
        windMil: '0.4 MIL',
      }),
      buildSeededTarget({
        id: 'seed_ref_2',
        num: 2,
        name: 'Южный торец ВПП / КПП',
        sx: 1735,
        sy: 620,
        tx: 1518,
        ty: 505,
        scalePxPerKm: 320,
        weapon: 'M24 Sniper (.308 Win)',
        tofPerKm: 1.48,
        milAt1Km: 8.8,
        windMil: '0.7 MIL',
      }),
      buildSeededTarget({
        id: 'seed_ref_3',
        num: 3,
        name: 'Северные ангары ВПП',
        sx: 1735,
        sy: 620,
        tx: 1582,
        ty: 328,
        scalePxPerKm: 320,
        weapon: 'M24 Sniper (.308 Win)',
        tofPerKm: 1.48,
        milAt1Km: 8.8,
        windMil: '-0.3 MIL',
      }),
    ],
  },
  {
    legacyTitleKeyword: 'Аэродром Стратис',
    title: 'Arma 3: Контрснайперский сектор Аэродром Стратис',
    gameTag: 'Arma 3',
    mapName: 'Stratis (8.2 km)',
    mapPresetId: 'stratis',
    desc: 'Пристрелка перрона, диспетчерской вышки и РЛС взлётно-посадочной полосы аэродрома Стратис с высоты 110.',
    targets: [
      buildSeededTarget({
        id: 'seed_a3_1',
        num: 1,
        name: 'Перрон и ангары ВПП',
        sx: 1255,
        sy: 1275,
        tx: 892,
        ty: 1198,
        scalePxPerKm: 440,
        weapon: 'M320 LRR (.408 CheyTac)',
        tofPerKm: 1.18,
        milAt1Km: 5.5,
        windMil: '0.2 MIL',
      }),
      buildSeededTarget({
        id: 'seed_a3_2',
        num: 2,
        name: 'Диспетчерская вышка ВПП',
        sx: 1255,
        sy: 1275,
        tx: 877,
        ty: 1098,
        scalePxPerKm: 440,
        weapon: 'M320 LRR (.408 CheyTac)',
        tofPerKm: 1.18,
        milAt1Km: 5.5,
        windMil: '0.4 MIL',
      }),
      buildSeededTarget({
        id: 'seed_a3_3',
        num: 3,
        name: 'РЛС южного торца ВПП',
        sx: 1255,
        sy: 1275,
        tx: 736,
        ty: 1418,
        scalePxPerKm: 440,
        weapon: 'M320 LRR (.408 CheyTac)',
        tofPerKm: 1.18,
        milAt1Km: 5.5,
        windMil: '0.6 MIL',
      }),
    ],
  },
];
