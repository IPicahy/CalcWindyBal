import bisect
import math
from datetime import datetime, timedelta

from app.i18n import tr
from app.profiles_data import DEFAULT_PROFILES

# Коэффициент перевода MRAD → MOA (1 MRAD = 3.4377 MOA)
MRAD_TO_MOA = 3.4377


def safe_float(val):
    try:
        if not val:
            return 0.0
        s = str(val).strip().replace(",", ".")
        if s in ["-", ".", "-."]:
            return 0.0
        return float(s)
    except ValueError:
        return 0.0


def angle_diff(a, b):
    diff = abs(a - b) % 360
    return 360 - diff if diff > 180 else diff


def get_mrad_from_table(dist, table):
    dists = sorted([float(k) for k in table.keys()])
    if not dists:
        return 0.0
    if dist <= dists[0]:
        return float(table[str(int(dists[0]))])
    elif dist >= dists[-1]:
        if len(dists) >= 2:
            d1, d2 = dists[-2], dists[-1]
            m1, m2 = float(table[str(int(d1))]), float(table[str(int(d2))])
            return m1 + (m2 - m1) * (dist - d1) / (d2 - d1)
        return float(table[str(int(dists[-1]))])
    else:
        idx = bisect.bisect_right(dists, dist) - 1
        idx = max(0, min(len(dists) - 2, idx))
        d1, d2 = dists[idx], dists[idx + 1]
        m1, m2 = float(table[str(int(d1))]), float(table[str(int(d2))])
        return m1 + (m2 - m1) * (dist - d1) / (d2 - d1)


def calc_theoretical_mrad(dist, v0, k_drag):
    """Базовый физический расчет падения пули (в MRAD) при недостатке данных."""
    if dist <= 100:
        return 0.0
    safe_v0 = max(50.0, float(v0) if v0 else 850.0)
    k_aero = float(k_drag) / 1000.0
    if k_aero < 0.000001:
        k_aero = 0.000001

    def get_drop(d):
        try:
            exp_arg = min(50.0, max(0.0, k_aero * d))
            t = (math.exp(exp_arg) - 1) / (k_aero * safe_v0)
            # Базовое падение под силой тяжести (9.81)
            return 0.5 * 9.81 * (t**2)
        except Exception:
            return 0.0

    drop_target = get_drop(dist)
    drop_100 = get_drop(100)  # Пристрелка по умолчанию

    # Угол ствола, чтобы попасть в 0 на 100м
    zero_angle = drop_100 / 100.0
    net_drop = drop_target - (zero_angle * dist)

    mrad = (net_drop * 1000.0) / dist
    return round(max(0.0, mrad), 2)


def extrapolate_smooth(existing_table, v0, k_drag):
    """Продвинутая экстраполяция: вычисляет ускорение падения пули по реальным точкам"""
    full = {int(k): float(v) for k, v in existing_table.items()}

    for d in range(100, 2100, 100):
        if d in full:
            continue

        known = sorted(full.keys())
        smaller = [k for k in known if k < d]
        larger = [k for k in known if k > d]

        if smaller and larger:
            # Если это пропуск внутри таблицы - делаем линейную интерполяцию
            d1, d2 = smaller[-1], larger[0]
            y1, y2 = full[d1], full[d2]
            full[d] = round(y1 + (y2 - y1) * (d - d1) / (d2 - d1), 2)
        elif len(smaller) >= 2:
            # Экстраполяция дальних дистанций на основе последних 2-3 точек
            d2, d1 = smaller[-1], smaller[-2]
            y2, y1 = full[d2], full[d1]

            # Скорость изменения на 100м
            dy = (y2 - y1) / ((d2 - d1) / 100.0)

            # Вычисление ускорения падения
            ddy = 0.0
            if len(smaller) >= 3:
                d0 = smaller[-3]
                y0 = full[d0]
                dy_prev = (y1 - y0) / ((d1 - d0) / 100.0)
                ddy = dy - dy_prev
            else:
                ddy = 0.1  # Небольшое базовое ускорение

            cur_dy = dy + max(0, ddy)  # Гарантируем, что падение всегда ускоряется
            steps = (d - d2) / 100.0
            val = y2 + cur_dy * steps
            full[d] = round(val, 2)
            known.append(d)
            known.sort()
        else:
            # Если точек < 2, используем базовую физику
            full[d] = calc_theoretical_mrad(d, v0, k_drag)
            if full[d] > 0 or d == 100:
                known.append(d)
                known.sort()

    return full


def compute_rifle_ballistics(target, wind_params, current_time, target_num, profiles, unit_type="MRAD", lang=None):
    distance = target["distance"]
    zero_dist = 100.0
    delta_h = target["delta_h"]
    selected_weapon = target["weapon"]
    target_azimuth = target.get("azimuth", 0.0)
    cant_deg = safe_float(target.get("cant", 0.0))

    profile = profiles.get(selected_weapon, DEFAULT_PROFILES["M40A5 (.308 Win / M61)"])

    v0 = max(50.0, float(profile.get("v0", 850.0) or 850.0))
    k_drag = float(profile.get("k_drag", 0.2) or 0.2)
    wind_factor = float(profile.get("wind_factor", 1.0) or 1.0)

    scope_table = profile.get(
        "scope_table", DEFAULT_PROFILES["M40A5 (.308 Win / M61)"]["scope_table"]
    )
    base_target_mrad = get_mrad_from_table(distance, scope_table)
    base_zero_mrad = get_mrad_from_table(zero_dist, scope_table)

    horiz_distance = math.sqrt(max(0, distance**2 - delta_h**2))
    cos_angle = horiz_distance / distance if distance > 0 else 1.0
    angle_deg = math.degrees(math.acos(cos_angle))
    if delta_h < 0:
        angle_deg = -angle_deg

    headwind = 0.0
    crosswind = 0.0

    if wind_params["tab"] == tr("Метеостанция") or wind_params["tab"] == "Метеостанция":
        rel_angle = (wind_params["wind_dir"] - target_azimuth) % 360
        crosswind = wind_params["wind_speed"] * math.sin(math.radians(rel_angle))
        headwind = wind_params["wind_speed"] * math.cos(math.radians(rel_angle))
    elif wind_params["tab"] == tr("Боковой") or wind_params["tab"] == "Боковой":
        crosswind = (
            wind_params["cw_speed"]
            if wind_params["cw_dir"] == tr("← СПРАВА") or wind_params["cw_dir"] == "← СПРАВА"
            else -wind_params["cw_speed"]
        )
    else:
        crosswind = (
            wind_params["kac_cross"]
            if "<< Сносит ВЛЕВО" in wind_params["kac_cross_dir"]
            else -wind_params["kac_cross"]
        )
        headwind = (
            wind_params["kac_head"]
            if "Встречный" in wind_params["kac_head_dir"]
            else -wind_params["kac_head"]
        )

    v0_eff = v0 - headwind
    if v0_eff < 100:
        v0_eff = 100
    headwind_drop_modifier = (v0 / v0_eff) ** 2

    # Падение
    drop_mrad = (base_target_mrad - base_zero_mrad) * cos_angle * headwind_drop_modifier

    # Влияние завала на падение
    drop_effective_mrad = drop_mrad * math.cos(math.radians(cant_deg))
    cant_drift_mrad = drop_mrad * math.sin(math.radians(cant_deg))

    # Снос ветром
    k_aero = k_drag / 1000.0
    if k_aero < 0.000001:
        k_aero = 0.000001
    exp_arg = min(50.0, max(0.0, k_aero * distance))
    time_of_flight = (math.exp(exp_arg) - 1) / (k_aero * v0_eff)

    drift_meters = crosswind * (time_of_flight - (distance / v0)) * wind_factor
    drift_mrad = (drift_meters * 1000) / distance if distance > 0 else 0.0

    # Итоговая горизонтальная поправка (положительная = держим правее)
    total_hold_x = drift_mrad - cant_drift_mrad

    # Конвертация MRAD → MOA если нужно
    unit_label = "MRAD"
    display_drop = drop_effective_mrad
    display_hold_x = total_hold_x
    if unit_type == "MOA":
        unit_label = "MOA"
        display_drop = drop_effective_mrad * MRAD_TO_MOA
        display_hold_x = total_hold_x * MRAD_TO_MOA

    if display_drop > 0.05:
        target_pos_y = f"↓ {tr('Цель ВНИЗ на', lang)} {display_drop:.1f} {unit_label}"
        hud_y = f"↓ {display_drop:.1f} {unit_label}"
    elif display_drop < -0.05:
        target_pos_y = f"↑ {tr('Цель ВВЕРХ на', lang)} {abs(display_drop):.1f} {unit_label}"
        hud_y = f"↑ {abs(display_drop):.1f} {unit_label}"
    else:
        target_pos_y = tr("БЕЗ ПАДЕНИЯ (Ноль)", lang)
        hud_y = f"↕  0.0 {unit_label}"

    if display_hold_x > 0.05:
        wind_info = f"{tr('Справа налево ←', lang)} {abs(crosswind):.1f} {tr('м/с', lang)}" if drift_mrad > 0 else f"{tr('Слева направо →', lang)} {abs(crosswind):.1f} {tr('м/с', lang)}"
        target_pos_x = f"← {tr('Цель ВЛЕВО на', lang)} {abs(display_hold_x):.1f} {unit_label}"
        hud_x = f"← {abs(display_hold_x):.1f} {unit_label}"
    elif display_hold_x < -0.05:
        wind_info = f"{tr('Слева направо →', lang)} {abs(crosswind):.1f} {tr('м/с', lang)}" if drift_mrad < 0 else f"{tr('Справа налево ←', lang)} {abs(crosswind):.1f} {tr('м/с', lang)}"
        target_pos_x = f"→ {tr('Цель ВПРАВО на', lang)} {abs(display_hold_x):.1f} {unit_label}"
        hud_x = f"→ {abs(display_hold_x):.1f} {unit_label}"
    else:
        wind_info = f"{tr('По ветру / Против / Штиль', lang)} {abs(crosswind):.1f} {tr('м/с', lang)}"
        target_pos_x = tr("БЕЗ БОКОВОГО СМЕЩЕНИЯ", lang)
        hud_x = f"↔  0.0 {unit_label}"

    if headwind > 0.5:
        hw_info = f"{tr('Встречный', lang)} {abs(headwind):.1f} {tr('м/с', lang)}"
    elif headwind < -0.5:
        hw_info = f"{tr('Попутный', lang)} {abs(headwind):.1f} {tr('м/с', lang)}"
    else:
        hw_info = tr("Прямого ветра нет", lang)

    if angle_deg > 0.5:
        angle_info = f"{tr('Уклон вверх', lang)} {angle_deg:.1f}°"
    elif angle_deg < -0.5:
        angle_info = f"{tr('Уклон вниз', lang)} {abs(angle_deg):.1f}°"
    else:
        angle_info = tr("Равнина", lang)
    cant_info = (
        f"{tr('Завал', lang)}: {abs(cant_deg):.1f}° {'вправо →' if cant_deg > 0 else 'влево ←'}"
        if cant_deg != 0
        else f"{tr('Завал', lang)}: 0°"
    )

    target_name = f"{tr('ЦЕЛЬ', lang)} {target_num}"
    pad = (28 - len(target_name) - 4) // 2
    block_str = "█" * pad
    target_header = f"{block_str} [ {target_name} ] {block_str}"

    desc_text = (
        f"{tr('Пометка', lang)}: {target.get('description', '')}\n"
        if target.get("description", "")
        else ""
    )

    res = (
        f"{target_header}\n"
        f"{desc_text}"
        f"[{current_time}] {tr('Азимут', lang)}: {target_azimuth:.0f}° | {distance:.0f}{tr('м', lang)}\n"
        f"───────────────────────\n"
        f"{selected_weapon.split(' ')[0]}\n"
        f"{angle_info}\n"
        f"{tr('Время полета', lang)}: {time_of_flight:.2f} {tr('сек', lang)}\n"
        f"{tr('Ветер', lang)}:\n  {wind_info}\n  {hw_info}\n"
        f"{cant_info}\n"
        f"───────────────────────\n"
        f"{tr('ПОЛОЖЕНИЕ ЦЕЛИ НА СЕТКЕ', lang)}:\n"
        f"   {target_pos_y}\n"
    )
    if target_pos_x != tr("БЕЗ БОКОВОГО СМЕЩЕНИЯ", lang):
        res += f"   {target_pos_x}\n"

    desc_str = (
        f" | {target.get('description', '')}"
        if target.get("description", "")
        else f" | {distance:.0f}{tr('м', lang)}"
    )
    compact_payload = (
        f"[{target_name}{desc_str}] t={time_of_flight:.2f}{tr('с', lang)}\n    {hud_y}   |   {hud_x}"
    )

    return res, compact_payload
