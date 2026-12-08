import { Language, RifleCalculationResult, ScopeTable, UnitType, WeaponProfile, WindParams } from '../types/ballistics';

export const MRAD_TO_MOA = 3.4377;

export function safeFloat(val: unknown): number {
  if (val === undefined || val === null || val === '') return 0.0;
  const s = String(val).trim().replace(',', '.');
  if (s === '-' || s === '.' || s === '-.') return 0.0;
  const parsed = parseFloat(s);
  return isNaN(parsed) ? 0.0 : parsed;
}

export function angleDiff(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function computeWindComponents(
  windParams: WindParams,
  targetAzimuth: number
): { headwind: number; crosswind: number } {
  let headwind = 0.0;
  let crosswind = 0.0;

  if (windParams.tab === 'meteo') {
    const relAngle = (windParams.wind_dir - targetAzimuth + 360) % 360;
    const relRad = relAngle * (Math.PI / 180);
    crosswind = windParams.wind_speed * Math.sin(relRad);
    headwind = windParams.wind_speed * Math.cos(relRad);
  } else if (windParams.tab === 'cross') {
    crosswind = windParams.cw_dir === 'RIGHT' ? windParams.cw_speed : -windParams.cw_speed;
  } else {
    crosswind = windParams.kac_cross_dir === 'LEFT' ? windParams.kac_cross : -windParams.kac_cross;
    headwind = windParams.kac_head_dir === 'HEAD' ? windParams.kac_head : -windParams.kac_head;
  }

  return { headwind, crosswind };
}

const sortedKeysCache = new WeakMap<ScopeTable, number[]>();

function getSortedScopeKeys(table: ScopeTable): number[] {
  let cached = sortedKeysCache.get(table);
  if (cached) return cached;
  cached = Object.keys(table)
    .map(Number)
    .filter((k) => Number.isFinite(k))
    .sort((a, b) => a - b);
  sortedKeysCache.set(table, cached);
  return cached;
}

export function getMradFromTable(dist: number, table: ScopeTable): number {
  const keys = getSortedScopeKeys(table);

  if (keys.length === 0) return 0.0;
  if (dist <= keys[0]) return Number(table[String(keys[0])] || 0);
  if (dist >= keys[keys.length - 1]) {
    if (keys.length >= 2) {
      const d1 = keys[keys.length - 2];
      const d2 = keys[keys.length - 1];
      const m1 = Number(table[String(d1)] || 0);
      const m2 = Number(table[String(d2)] || 0);
      return m1 + ((m2 - m1) * (dist - d1)) / (d2 - d1);
    }
    return Number(table[String(keys[keys.length - 1])] || 0);
  }

  let lo = 0;
  let hi = keys.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid] <= dist) lo = mid;
    else hi = mid;
  }
  const d1 = keys[lo];
  const d2 = keys[hi];
  const m1 = Number(table[String(d1)] || 0);
  const m2 = Number(table[String(d2)] || 0);
  return m1 + ((m2 - m1) * (dist - d1)) / (d2 - d1);
}

export function calcTheoreticalMrad(dist: number, v0: number, k_drag: number): number {
  if (dist <= 100) return 0.0;
  const safeV0 = Math.max(50, Number.isFinite(v0) ? v0 : 850);
  let k_aero = (Number.isFinite(k_drag) ? k_drag : 0.2) / 1000.0;
  if (k_aero < 0.000001) k_aero = 0.000001;

  function getDrop(d: number): number {
    try {
      const expArg = Math.min(50, Math.max(0, k_aero * d));
      const t = (Math.exp(expArg) - 1) / (k_aero * safeV0);
      return 0.5 * 9.81 * (t * t);
    } catch {
      return 0.0;
    }
  }

  const dropTarget = getDrop(dist);
  const drop100 = getDrop(100);
  const zeroAngle = drop100 / 100.0;
  const netDrop = dropTarget - zeroAngle * dist;
  const mrad = (netDrop * 1000.0) / dist;
  return Math.round(Math.max(0.0, mrad) * 100) / 100;
}

export function extrapolateSmooth(
  existingTable: ScopeTable,
  v0: number,
  k_drag: number
): ScopeTable {
  const full: Record<number, number> = {};
  for (const [k, v] of Object.entries(existingTable)) {
    full[Number(k)] = safeFloat(v);
  }

  const known = Object.keys(full)
    .map(Number)
    .sort((a, b) => a - b);

  for (let d = 100; d <= 2000; d += 100) {
    if (full[d] !== undefined) continue;

    const smaller = known.filter((k) => k < d);
    const larger = known.filter((k) => k > d);

    if (smaller.length > 0 && larger.length > 0) {
      const d1 = smaller[smaller.length - 1];
      const d2 = larger[0];
      const y1 = full[d1];
      const y2 = full[d2];
      full[d] = Math.round((y1 + ((y2 - y1) * (d - d1)) / (d2 - d1)) * 100) / 100;
      known.push(d);
      known.sort((a, b) => a - b);
    } else if (smaller.length >= 2) {
      const d2 = smaller[smaller.length - 1];
      const d1 = smaller[smaller.length - 2];
      const y2 = full[d2];
      const y1 = full[d1];

      const dy = (y2 - y1) / ((d2 - d1) / 100.0);
      let ddy = 0.0;
      if (smaller.length >= 3) {
        const d0 = smaller[smaller.length - 3];
        const y0 = full[d0];
        const dy_prev = (y1 - y0) / ((d1 - d0) / 100.0);
        ddy = dy - dy_prev;
      } else {
        ddy = 0.1;
      }

      const cur_dy = dy + Math.max(0, ddy);
      const steps = (d - d2) / 100.0;
      const val = y2 + cur_dy * steps;
      full[d] = Math.round(val * 100) / 100;
      known.push(d);
      known.sort((a, b) => a - b);
    } else {
      full[d] = calcTheoreticalMrad(d, v0, k_drag);
      if (full[d] > 0 || d === 100) {
        known.push(d);
        known.sort((a, b) => a - b);
      }
    }
  }

  const result: ScopeTable = {};
  for (const [k, v] of Object.entries(full)) {
    result[k] = v;
  }
  return result;
}

export function computeRifleBallistics(
  target: {
    distance: number;
    delta_h: number;
    azimuth: number;
    cant: number;
    description?: string;
  },
  profile: WeaponProfile,
  windParams: WindParams,
  unitType: UnitType = 'MRAD',
  lang: Language = 'ru',
  targetNum: number = 1
): RifleCalculationResult {
  const distance = Math.max(1, target.distance);
  const zero_dist = 100.0;
  const delta_h = target.delta_h;
  const target_azimuth = target.azimuth;
  const cant_deg = safeFloat(target.cant);

  const v0 = Math.max(50, Number.isFinite(profile.v0) && profile.v0 > 0 ? profile.v0 : 850.0);
  const k_drag = Number.isFinite(profile.k_drag) && profile.k_drag > 0 ? profile.k_drag : 0.2;
  const wind_factor = Number.isFinite(profile.wind_factor) ? profile.wind_factor : 1.0;
  const scope_table = profile.scope_table || {};

  const base_target_mrad = getMradFromTable(distance, scope_table);
  const base_zero_mrad = getMradFromTable(zero_dist, scope_table);

  const horiz_distance = Math.sqrt(Math.max(0, distance * distance - delta_h * delta_h));
  const cos_angle = distance > 0 ? horiz_distance / distance : 1.0;
  let angle_deg = Math.acos(Math.min(1.0, Math.max(0.0, cos_angle))) * (180.0 / Math.PI);
  if (delta_h < 0) {
    angle_deg = -angle_deg;
  }

  const { headwind, crosswind } = computeWindComponents(windParams, target_azimuth);

  let v0_eff = v0 - headwind;
  if (v0_eff < 100) v0_eff = 100;
  const headwind_drop_modifier = Math.pow(v0 / v0_eff, 2);

  // Drop
  const drop_mrad = (base_target_mrad - base_zero_mrad) * cos_angle * headwind_drop_modifier;

  // Cant influence
  const cant_rad = cant_deg * (Math.PI / 180);
  const drop_effective_mrad = drop_mrad * Math.cos(cant_rad);
  const cant_drift_mrad = drop_mrad * Math.sin(cant_rad);

  // Wind drift
  let k_aero = k_drag / 1000.0;
  if (k_aero < 0.000001) k_aero = 0.000001;
  const expArg = Math.min(50, Math.max(0, k_aero * distance));
  const time_of_flight = (Math.exp(expArg) - 1) / (k_aero * v0_eff);

  const drift_meters = crosswind * (time_of_flight - distance / v0) * wind_factor;
  const drift_mrad = distance > 0 ? (drift_meters * 1000) / distance : 0.0;

  // Total horizontal hold (positive = hold right / target moved right)
  const total_hold_x = drift_mrad - cant_drift_mrad;

  // Conversion
  const unit_label = unitType;
  let display_drop = drop_effective_mrad;
  let display_hold_x = total_hold_x;

  if (unitType === 'MOA') {
    display_drop = drop_effective_mrad * MRAD_TO_MOA;
    display_hold_x = total_hold_x * MRAD_TO_MOA;
  }

  let target_pos_y = '';
  let hud_y = '';
  if (display_drop > 0.05) {
    target_pos_y = lang === 'ru' 
      ? `↓ Цель ВНИЗ на ${display_drop.toFixed(1)} ${unit_label}`
      : `↓ Target DOWN by ${display_drop.toFixed(1)} ${unit_label}`;
    hud_y = `↓ ${display_drop.toFixed(1)} ${unit_label}`;
  } else if (display_drop < -0.05) {
    target_pos_y = lang === 'ru'
      ? `↑ Цель ВВЕРХ на ${Math.abs(display_drop).toFixed(1)} ${unit_label}`
      : `↑ Target UP by ${Math.abs(display_drop).toFixed(1)} ${unit_label}`;
    hud_y = `↑ ${Math.abs(display_drop).toFixed(1)} ${unit_label}`;
  } else {
    target_pos_y = lang === 'ru' ? 'БЕЗ ПАДЕНИЯ (Ноль)' : 'NO DROP (Zero)';
    hud_y = `↕ 0.0 ${unit_label}`;
  }

  let target_pos_x = '';
  let hud_x = '';
  let wind_info = '';

  if (display_hold_x > 0.05) {
    wind_info = lang === 'ru'
      ? `${drift_mrad > 0 ? 'Справа налево ←' : 'Слева направо →'} ${Math.abs(crosswind).toFixed(1)} м/с`
      : `${drift_mrad > 0 ? 'Right to Left ←' : 'Left to Right →'} ${Math.abs(crosswind).toFixed(1)} m/s`;
    target_pos_x = lang === 'ru'
      ? `← Цель ВЛЕВО на ${Math.abs(display_hold_x).toFixed(1)} ${unit_label}`
      : `← Target LEFT by ${Math.abs(display_hold_x).toFixed(1)} ${unit_label}`;
    hud_x = `← ${Math.abs(display_hold_x).toFixed(1)} ${unit_label}`;
  } else if (display_hold_x < -0.05) {
    wind_info = lang === 'ru'
      ? `${drift_mrad < 0 ? 'Слева направо →' : 'Справа налево ←'} ${Math.abs(crosswind).toFixed(1)} м/с`
      : `${drift_mrad < 0 ? 'Left to Right →' : 'Right to Left ←'} ${Math.abs(crosswind).toFixed(1)} m/s`;
    target_pos_x = lang === 'ru'
      ? `→ Цель ВПРАВО на ${Math.abs(display_hold_x).toFixed(1)} ${unit_label}`
      : `→ Target RIGHT by ${Math.abs(display_hold_x).toFixed(1)} ${unit_label}`;
    hud_x = `→ ${Math.abs(display_hold_x).toFixed(1)} ${unit_label}`;
  } else {
    wind_info = lang === 'ru'
      ? `По ветру / Против / Штиль ${Math.abs(crosswind).toFixed(1)} м/с`
      : `Direct / Calm ${Math.abs(crosswind).toFixed(1)} m/s`;
    target_pos_x = lang === 'ru' ? 'БЕЗ БОКОВОГО СМЕЩЕНИЯ' : 'NO LATERAL DRIFT';
    hud_x = `↔ 0.0 ${unit_label}`;
  }

  let hw_info = '';
  if (headwind > 0.5) {
    hw_info = lang === 'ru'
      ? `Встречный ${Math.abs(headwind).toFixed(1)} м/с`
      : `Headwind ${Math.abs(headwind).toFixed(1)} m/s`;
  } else if (headwind < -0.5) {
    hw_info = lang === 'ru'
      ? `Попутный ${Math.abs(headwind).toFixed(1)} м/с`
      : `Tailwind ${Math.abs(headwind).toFixed(1)} m/s`;
  } else {
    hw_info = lang === 'ru' ? 'Прямого ветра нет' : 'No direct wind';
  }

  let angle_info = '';
  if (angle_deg > 0.5) {
    angle_info = lang === 'ru' ? `Уклон вверх ${angle_deg.toFixed(1)}°` : `Slope UP ${angle_deg.toFixed(1)}°`;
  } else if (angle_deg < -0.5) {
    angle_info = lang === 'ru' ? `Уклон вниз ${Math.abs(angle_deg).toFixed(1)}°` : `Slope DOWN ${Math.abs(angle_deg).toFixed(1)}°`;
  } else {
    angle_info = lang === 'ru' ? 'Равнина' : 'Flat terrain';
  }

  const cant_info = cant_deg !== 0
    ? (lang === 'ru' 
        ? `Завал: ${Math.abs(cant_deg).toFixed(1)}° ${cant_deg > 0 ? 'вправо →' : 'влево ←'}`
        : `Cant: ${Math.abs(cant_deg).toFixed(1)}° ${cant_deg > 0 ? 'right →' : 'left ←'}`)
    : (lang === 'ru' ? 'Завал: 0°' : 'Cant: 0°');

  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const target_name = lang === 'ru' ? `ЦЕЛЬ ${targetNum}` : `TARGET ${targetNum}`;
  const pad = Math.max(2, Math.floor((28 - target_name.length - 4) / 2));
  const block_str = '█'.repeat(pad);
  const target_header = `${block_str} [ ${target_name} ] ${block_str}`;
  const desc_text = target.description
    ? (lang === 'ru' ? `Пометка: ${target.description}\n` : `Note: ${target.description}\n`)
    : '';

  const summary_text = 
`${target_header}
${desc_text}[${now}] ${lang === 'ru' ? 'Азимут' : 'Azimuth'}: ${target_azimuth.toFixed(0)}° | ${distance.toFixed(0)}${lang === 'ru' ? 'м' : 'm'}
───────────────────────
${profile.name.split(' ')[0]}
${angle_info}
${lang === 'ru' ? 'Время полета' : 'Flight time'}: ${time_of_flight.toFixed(2)} ${lang === 'ru' ? 'сек' : 'sec'}
${lang === 'ru' ? 'Ветер' : 'Wind'}:
  ${wind_info}
  ${hw_info}
${cant_info}
───────────────────────
${lang === 'ru' ? 'ПОЛОЖЕНИЕ ЦЕЛИ НА СЕТКЕ' : 'CROSSHAIR HOLDOVER'}:
   ${target_pos_y}
${target_pos_x !== (lang === 'ru' ? 'БЕЗ БОКОВОГО СМЕЩЕНИЯ' : 'NO LATERAL DRIFT') ? `   ${target_pos_x}\n` : ''}`;

  const desc_str = target.description
    ? ` | ${target.description}`
    : ` | ${distance.toFixed(0)}${lang === 'ru' ? 'м' : 'm'}`;

  const compact_payload = `[${target_name}${desc_str}] t=${time_of_flight.toFixed(2)}${lang === 'ru' ? 'с' : 's'}\n    ${hud_y}   |   ${hud_x}`;

  return {
    distance,
    drop_effective_mrad,
    total_hold_x,
    display_drop,
    display_hold_x,
    unit_label,
    time_of_flight,
    crosswind,
    headwind,
    angle_deg,
    target_pos_y,
    target_pos_x,
    hud_y,
    hud_x,
    wind_info,
    hw_info,
    angle_info,
    cant_info,
    summary_text,
    compact_payload,
  };
}

export function calculateVisualDistance(heightM: number, mrad: number): number {
  if (mrad <= 0) return 0;
  return Math.round((heightM * 1000.0) / mrad);
}

export function calculateAzimuthCalibration(realAzimuth: number, measuredAzimuth: number): number {
  let offset = (measuredAzimuth - realAzimuth) % 360;
  if (offset < 0) offset += 360;
  return Math.round(offset * 10) / 10;
}
