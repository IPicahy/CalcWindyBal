import json
import math
import sys
import os

# Добавляем корневую папку в sys.path, чтобы работал импорт app.
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), '..')))

import dearpygui.dearpygui as dpg
from app.ballistics import safe_float, get_mrad_from_table, MRAD_TO_MOA
from app.constants import (COLOR_BG, COLOR_TEXT_MUTED, COLOR_SUCCESS, COLOR_BORDER,
                           COLOR_CARD, COLOR_ACCENT, COLOR_TEXT)
from app.i18n import tr, set_lang


# ──────────────────────────────────────────────────────────────────
#  Константы для отрисовки прицельной сетки
# ──────────────────────────────────────────────────────────────────
RETICLE_SIZE = 400
RETICLE_CENTER = RETICLE_SIZE / 2
RETICLE_RADIUS = RETICLE_SIZE / 2 - 10

COL_RETICLE    = (0, 0, 0, 255)
COL_RETICLE_BG = (255, 255, 255, 255)
COL_TICK       = (0, 0, 0, 200)
COL_TREE_DOT   = (0, 0, 0, 160)
COL_LABEL      = (60, 60, 60, 255)

# Глобальный масштаб зума (1.0 → ~17.5x кратность)
# Типичный прицел при 1x имеет half-FOV ≈ 175 MRAD.
# MRAD-сетка показывает ±10 MRAD при zoom_scale=1.0,
# значит реальная кратность = 175 / (10 / zoom_scale) = 17.5 * zoom_scale.
SCOPE_FOV_1X_MRAD = 175.0  # half-FOV при 1x увеличении
zoom_scale = 0.57  # начальная кратность ~10x (0.57 * 17.5 ≈ 10)


def lerp_color(t, c1=(46, 204, 113), c2=(255, 76, 76)):
    """Интерполяция цвета от зелёного к красному, t in [0,1]."""
    r = int(c1[0] + (c2[0] - c1[0]) * t)
    g = int(c1[1] + (c2[1] - c1[1]) * t)
    b = int(c1[2] + (c2[2] - c1[2]) * t)
    return (r, g, b, 255)


# ──────────────────────────────────────────────────────────────────
#  Рисование MRAD-сетки
# ──────────────────────────────────────────────────────────────────
def draw_mrad_reticle(drawlist, scale=1.0):
    cx, cy = RETICLE_CENTER, RETICLE_CENTER
    r = RETICLE_RADIUS
    mrad_range = 10.0
    px_per_mrad = (r / mrad_range) * scale

    dpg.draw_circle(center=(cx, cy), radius=r, color=(80, 80, 80, 255),
                    fill=COL_RETICLE_BG, thickness=3, parent=drawlist)

    top_y = cy - r
    bottom_y = cy + r
    dpg.draw_line((cx, top_y), (cx, cy - 0.2 * px_per_mrad),
                  color=COL_RETICLE, thickness=1.5, parent=drawlist)
    dpg.draw_line((cx, cy + 0.2 * px_per_mrad), (cx, bottom_y - 15),
                  color=COL_RETICLE, thickness=1.5, parent=drawlist)

    left_x = cx - r
    right_x = cx + r
    dpg.draw_line((left_x + 5, cy), (cx - 0.2 * px_per_mrad, cy),
                  color=COL_RETICLE, thickness=1.5, parent=drawlist)
    dpg.draw_line((cx + 0.2 * px_per_mrad, cy), (right_x - 5, cy),
                  color=COL_RETICLE, thickness=1.5, parent=drawlist)

    for i in range(1, 21):
        x_r = cx + i * px_per_mrad
        x_l = cx - i * px_per_mrad
        tick_h = 10  # 1.0 MRAD - длинная риска
        dpg.draw_line((x_r, cy - tick_h), (x_r, cy + tick_h),
                      color=COL_TICK, thickness=1.5, parent=drawlist)
        dpg.draw_line((x_l, cy - tick_h), (x_l, cy + tick_h),
                      color=COL_TICK, thickness=1.5, parent=drawlist)
        dpg.draw_text((x_r - 4, cy - tick_h - 12), str(i),
                      color=COL_LABEL, size=9, parent=drawlist)
        dpg.draw_text((x_l - 4, cy - tick_h - 12), str(i),
                      color=COL_LABEL, size=9, parent=drawlist)

    # Мелкие риски 0.1 MRAD по горизонтали
    for i_tenth in range(1, 200):
        val = i_tenth * 0.1
        if abs(val - round(val)) < 0.01:  # пропускаем целые (уже нарисованы)
            continue
        x_r = cx + val * px_per_mrad
        x_l = cx - val * px_per_mrad
        is_half = abs(val - round(val * 2) / 2) < 0.01  # 0.5 шаг
        th = 4 if is_half else 2
        dpg.draw_line((x_r, cy - th), (x_r, cy + th),
                      color=(0, 0, 0, 200), thickness=1, parent=drawlist)
        dpg.draw_line((x_l, cy - th), (x_l, cy + th),
                      color=(0, 0, 0, 200), thickness=1, parent=drawlist)

    for i in range(1, 21):
        y = cy - i * px_per_mrad
        tick_w = 10  # 1.0 MRAD - длинная риска
        dpg.draw_line((cx - tick_w, y), (cx + tick_w, y),
                      color=COL_TICK, thickness=1.5, parent=drawlist)
        dpg.draw_text((cx + tick_w + 3, y - 5), str(i),
                      color=COL_LABEL, size=9, parent=drawlist)

    # Мелкие риски 0.1 MRAD по вертикали (вверх и вниз)
    for i_tenth in range(1, 200):
        val = i_tenth * 0.1
        if abs(val - round(val)) < 0.01:
            continue
        is_half = abs(val - round(val * 2) / 2) < 0.01
        tw = 4 if is_half else 2
        # Вверх
        y_up = cy - val * px_per_mrad
        dpg.draw_line((cx - tw, y_up), (cx + tw, y_up),
                      color=(0, 0, 0, 200), thickness=1, parent=drawlist)
        # Вниз (между линиями ёлочки)
        y_down = cy + val * px_per_mrad
        dpg.draw_line((cx - tw, y_down), (cx + tw, y_down),
                      color=(0, 0, 0, 200), thickness=1, parent=drawlist)

    # Центральная точка
    dpg.draw_circle(center=(cx, cy), radius=2,
                    color=COL_RETICLE, fill=COL_RETICLE, parent=drawlist)

    for i in range(1, 21):
        y = cy + i * px_per_mrad
        # Ширина ёлочки растёт с дистанцией (в MRAD)
        half_width_mrad = 1.0 + i * 0.35
        half_width_px = half_width_mrad * px_per_mrad

        # Основная горизонтальная линия
        dpg.draw_line((cx - half_width_px, y), (cx + half_width_px, y),
                      color=COL_TREE_DOT, thickness=1.5, parent=drawlist)

        # Тиковые метки через 0.2 MRAD
        tick_step = 0.2
        n_ticks = int(half_width_mrad / tick_step)
        for t_idx in range(-n_ticks, n_ticks + 1):
            tx = cx + t_idx * tick_step * px_per_mrad
            is_whole = (t_idx % 5 == 0)  # каждые 1.0 MRAD
            th = 6 if is_whole else 3
            dpg.draw_line((tx, y - th), (tx, y + th),
                          color=COL_TREE_DOT, thickness=1.5, parent=drawlist)

        # Подпись номера MRAD (справа)
        dpg.draw_text((cx + half_width_px + 3, y - 6), str(i),
                      color=COL_LABEL, size=10, parent=drawlist)
        # Подпись номера MRAD (слева)
        dpg.draw_text((cx - half_width_px - 12, y - 6), str(i),
                      color=COL_LABEL, size=10, parent=drawlist)

    bar_w, bar_h = 8, 22
    dpg.draw_rectangle(
        pmin=(cx - bar_w / 2, bottom_y - bar_h - 5),
        pmax=(cx + bar_w / 2, bottom_y - 5),
        color=COL_RETICLE, fill=COL_RETICLE, parent=drawlist
    )
    for sign in [-1, 1]:
        bx = cx + sign * (r - 18)
        dpg.draw_rectangle(
            pmin=(bx - 12, cy - 4), pmax=(bx + 12, cy + 4),
            color=COL_RETICLE, fill=COL_RETICLE, parent=drawlist
        )

    return px_per_mrad


# ──────────────────────────────────────────────────────────────────
#  Рисование MOA-сетки
# ──────────────────────────────────────────────────────────────────
def draw_moa_reticle(drawlist, scale=1.0):
    cx, cy = RETICLE_CENTER, RETICLE_CENTER
    r = RETICLE_RADIUS
    moa_range = 34.0
    px_per_moa = (r / moa_range) * scale

    dpg.draw_circle(center=(cx, cy), radius=r, color=(80, 80, 80, 255),
                    fill=COL_RETICLE_BG, thickness=3, parent=drawlist)

    top_y = cy - r
    bottom_y = cy + r
    dpg.draw_line((cx, top_y), (cx, cy - 1 * px_per_moa),
                  color=COL_RETICLE, thickness=1.5, parent=drawlist)
    dpg.draw_line((cx, cy + 1 * px_per_moa), (cx, bottom_y - 20),
                  color=COL_RETICLE, thickness=1.5, parent=drawlist)

    left_x = cx - r
    right_x = cx + r
    dpg.draw_line((left_x + 5, cy), (cx - 1 * px_per_moa, cy),
                  color=COL_RETICLE, thickness=1.5, parent=drawlist)
    dpg.draw_line((cx + 1 * px_per_moa, cy), (right_x - 5, cy),
                  color=COL_RETICLE, thickness=1.5, parent=drawlist)

    col_red = (220, 50, 50, 255)
    red_range = 8
    dpg.draw_line((cx, cy - red_range * px_per_moa), (cx, cy - 1 * px_per_moa),
                  color=col_red, thickness=1.5, parent=drawlist)
    dpg.draw_line((cx, cy + 1 * px_per_moa), (cx, cy + 2 * px_per_moa),
                  color=col_red, thickness=1.5, parent=drawlist)
    dpg.draw_line((cx - red_range * px_per_moa, cy), (cx - 1 * px_per_moa, cy),
                  color=col_red, thickness=1.5, parent=drawlist)
    dpg.draw_line((cx + 1 * px_per_moa, cy), (cx + red_range * px_per_moa, cy),
                  color=col_red, thickness=1.5, parent=drawlist)

    for i in range(4, 72, 4):
        for sign in [-1, 1]:
            x = cx + sign * i * px_per_moa
            is_major = (i % 8 == 0)
            tick_h = 10 if is_major else 5
            col = col_red if i <= red_range else COL_TICK
            dpg.draw_line((x, cy - tick_h), (x, cy + tick_h),
                          color=col, thickness=1.5, parent=drawlist)
            if is_major:
                dpg.draw_text((x - 6, cy - tick_h - 12), str(i),
                              color=COL_LABEL, size=9, parent=drawlist)

    # Мелкие риски 0.5 MOA по горизонтали
    for i_half in range(1, 140):
        val = i_half * 0.5
        if abs(val - round(val)) < 0.01 and val == int(val) and int(val) % 4 == 0:
            continue
        for sign in [-1, 1]:
            x = cx + sign * val * px_per_moa
            is_whole = abs(val - round(val)) < 0.01
            th = 4 if is_whole else 2
            dpg.draw_line((x, cy - th), (x, cy + th),
                          color=(0, 0, 0, 200), thickness=1, parent=drawlist)

    for i in range(4, 72, 4):
        y = cy - i * px_per_moa
        is_major = (i % 8 == 0)
        tick_w = 10 if is_major else 5
        col = col_red if i <= red_range else COL_TICK
        dpg.draw_line((cx - tick_w, y), (cx + tick_w, y),
                      color=col, thickness=1.5, parent=drawlist)
        if is_major:
            dpg.draw_text((cx + tick_w + 3, y - 5), str(i),
                          color=COL_LABEL, size=9, parent=drawlist)

    # Мелкие риски 0.5 MOA по вертикали (вверх)
    for i_half in range(1, 140):
        val = i_half * 0.5
        if abs(val - round(val)) < 0.01 and val == int(val) and int(val) % 4 == 0:
            continue
        y = cy - val * px_per_moa
        is_whole = abs(val - round(val)) < 0.01
        tw = 4 if is_whole else 2
        dpg.draw_line((cx - tw, y), (cx + tw, y),
                      color=(0, 0, 0, 200), thickness=1, parent=drawlist)

    # Центральная точка
    dpg.draw_circle(center=(cx, cy), radius=2,
                    color=COL_RETICLE, fill=COL_RETICLE, parent=drawlist)

    for step_idx, i in enumerate(range(4, 72, 4)):
        y = cy + i * px_per_moa
        half_width_moa = 3.0 + step_idx * 1.2
        half_width_px = half_width_moa * px_per_moa

        # Основная горизонтальная линия
        dpg.draw_line((cx - half_width_px, y), (cx + half_width_px, y),
                      color=COL_TREE_DOT, thickness=1.5, parent=drawlist)

        # Тиковые метки через 1 MOA
        tick_step = 1.0
        n_ticks = int(half_width_moa / tick_step)
        for t_idx in range(-n_ticks, n_ticks + 1):
            tx = cx + t_idx * tick_step * px_per_moa
            is_major = (t_idx % 4 == 0)  # каждые 4 MOA
            th = 6 if is_major else 3
            dpg.draw_line((tx, y - th), (tx, y + th),
                          color=COL_TREE_DOT, thickness=1.5, parent=drawlist)

        # Подпись номера MOA (справа и слева)
        dpg.draw_text((cx + half_width_px + 3, y - 6), str(i),
                      color=COL_LABEL, size=10, parent=drawlist)
        dpg.draw_text((cx - half_width_px - 14, y - 6), str(i),
                      color=COL_LABEL, size=10, parent=drawlist)

    bar_w, bar_h = 10, 28
    dpg.draw_rectangle(
        pmin=(cx - bar_w / 2, bottom_y - bar_h - 5),
        pmax=(cx + bar_w / 2, bottom_y - 5),
        color=COL_RETICLE, fill=COL_RETICLE, parent=drawlist
    )
    for sign in [-1, 1]:
        bx = cx + sign * (r - 18)
        dpg.draw_rectangle(
            pmin=(bx - 14, cy - 4), pmax=(bx + 14, cy + 4),
            color=COL_RETICLE, fill=COL_RETICLE, parent=drawlist
        )

    return px_per_moa


# ──────────────────────────────────────────────────────────────────
#  Рисование точек попадания
# ──────────────────────────────────────────────────────────────────
def draw_impact_points(drawlist, scope_table, v0, k_aero, wind_factor,
                       crosswind, clicks_val, is_moa, px_per_unit):
    cx, cy = RETICLE_CENTER, RETICLE_CENTER
    unit_mult = MRAD_TO_MOA if is_moa else 1.0

    zero_dist = 100.0
    base_zero_mrad = get_mrad_from_table(zero_dist, scope_table)

    # Сначала рассчитаем все точки (шаг 50 м)
    points = []  # (px_x, px_y, dist, color, is_major)
    all_dists = list(range(100, 1501, 50))
    for idx, dist in enumerate(all_dists):
        base_target_mrad = get_mrad_from_table(dist, scope_table)
        drop_mrad = base_target_mrad - base_zero_mrad

        try:
            time_of_flight = (math.exp(k_aero * dist) - 1) / (k_aero * v0)
        except Exception:
            time_of_flight = 0.0

        if dist > 0 and abs(crosswind) > 0.01:
            drift_meters = crosswind * (time_of_flight - (dist / v0)) * wind_factor
            drift_mrad = (drift_meters * 1000) / dist
        else:
            drift_mrad = 0.0

        drop_display = drop_mrad * unit_mult
        drift_display = drift_mrad * unit_mult
        adjusted_drop = drop_display - clicks_val

        px_x = cx + drift_display * px_per_unit
        px_y = cy + adjusted_drop * px_per_unit

        t = idx / (len(all_dists) - 1)
        col = lerp_color(t)
        is_major = (dist % 100 == 0)  # основные дистанции
        points.append((px_x, px_y, dist, col, is_major))

    # Рисуем соединительную линию (траектория)
    if len(points) >= 2:
        line_points = [(p[0], p[1]) for p in points]
        dpg.draw_polyline(line_points, color=(255, 140, 0, 180),
                          thickness=1.5, parent=drawlist)

    # Рисуем точки и подписи
    for px_x, px_y, dist, col, is_major in points:
        dx = px_x - cx
        dy = px_y - cy
        if math.sqrt(dx * dx + dy * dy) > RETICLE_RADIUS - 5:
            continue

        pt_radius = 3 if is_major else 2
        dpg.draw_circle(center=(px_x, px_y), radius=pt_radius,
                        color=col, fill=col, parent=drawlist)
        
        # Подписываем все точки
        text_size = 12 if is_major else 10
        dpg.draw_text((px_x + 5, px_y - 6), str(dist),
                      color=(0, 0, 0, 255), size=text_size, parent=drawlist)


# ──────────────────────────────────────────────────────────────────
#  Настройки
# ──────────────────────────────────────────────────────────────────
def setup_theme():
    with dpg.theme() as global_theme:
        with dpg.theme_component(dpg.mvAll):
            dpg.add_theme_color(dpg.mvThemeCol_WindowBg, COLOR_BG)
            dpg.add_theme_color(dpg.mvThemeCol_ChildBg, COLOR_BG)
            dpg.add_theme_color(dpg.mvThemeCol_PopupBg, COLOR_CARD)
            dpg.add_theme_color(dpg.mvThemeCol_Border, COLOR_BORDER)
            dpg.add_theme_color(dpg.mvThemeCol_FrameBg, COLOR_CARD)
            dpg.add_theme_color(dpg.mvThemeCol_FrameBgHovered, COLOR_BORDER)
            dpg.add_theme_color(dpg.mvThemeCol_FrameBgActive, COLOR_ACCENT)
            dpg.add_theme_color(dpg.mvThemeCol_TitleBg, COLOR_CARD)
            dpg.add_theme_color(dpg.mvThemeCol_TitleBgActive, COLOR_BORDER)
            dpg.add_theme_color(dpg.mvThemeCol_Header, COLOR_CARD)
            dpg.add_theme_color(dpg.mvThemeCol_HeaderHovered, COLOR_BORDER)
            dpg.add_theme_color(dpg.mvThemeCol_HeaderActive, COLOR_ACCENT)
            dpg.add_theme_color(dpg.mvThemeCol_Text, COLOR_TEXT)
            dpg.add_theme_color(dpg.mvThemeCol_CheckMark, COLOR_TEXT)
            dpg.add_theme_style(dpg.mvStyleVar_FrameBorderSize, 1)
            dpg.add_theme_style(dpg.mvStyleVar_FrameRounding, 6)
            dpg.add_theme_style(dpg.mvStyleVar_WindowRounding, 8)
            dpg.add_theme_style(dpg.mvStyleVar_FramePadding, 8, 5)
            dpg.add_theme_style(dpg.mvStyleVar_ItemSpacing, 8, 6)
    dpg.bind_theme(global_theme)

def setup_fonts():
    font_dir = "C:/Windows/Fonts"
    segoe_path = os.path.join(font_dir, "segoeui.ttf")
    with dpg.font_registry():
        with dpg.font(segoe_path, 15) as f_default:
            pass
    dpg.bind_font(f_default)


# ──────────────────────────────────────────────────────────────────
#  Main
# ──────────────────────────────────────────────────────────────────
def main():
    if len(sys.argv) < 2:
        print("Usage: table_viewer.py <data.json>")
        return

    data_file = sys.argv[1]
    with open(data_file, "r", encoding="utf-8") as f:
        data = json.load(f)

    profile_name = data.get("profile_name", "")
    v0 = data.get("v0", 850.0)
    k_drag = data.get("k_drag", 0.2)
    wind_factor = data.get("wind_factor", 1.0)
    scope_table = data.get("scope_table", {})
    lang = data.get("language", "ru")
    unit_type = data.get("unit_type", "MRAD")

    set_lang(lang)

    k_aero = k_drag / 1000.0
    if k_aero < 0.000001:
        k_aero = 0.000001

    dpg.create_context()
    setup_fonts()
    dpg.create_viewport(title="Windy Calc Table", width=1400, height=700)
    dpg.setup_dearpygui()
    setup_theme()

    with dpg.window(tag="main_win"):
        # ── Верхняя панель ──
        with dpg.child_window(height=50, border=True):
            with dpg.group(horizontal=True):
                dpg.add_text(tr("Азимут:"), color=COLOR_TEXT_MUTED)
                tbl_az = dpg.add_input_text(default_value=data.get("azimuth", ""), width=60, decimal=True)
                dpg.add_text(tr("Ветер (м/с):"), color=COLOR_TEXT_MUTED)
                tbl_ws = dpg.add_input_text(default_value=data.get("wind_speed", ""), width=50, decimal=True)
                dpg.add_text(tr("Откуда (°):"), color=COLOR_TEXT_MUTED)
                tbl_wd = dpg.add_input_text(default_value=data.get("wind_dir", ""), width=50, decimal=True)

                dpg.add_spacer(width=15)
                dpg.add_text(tr("Клики:"), color=COLOR_TEXT_MUTED)
                tbl_clicks = dpg.add_input_text(default_value="0", width=50, decimal=True)

                dpg.add_spacer(width=15)
                dpg.add_text(tr("Единицы:"), color=COLOR_TEXT_MUTED)
                tbl_unit_radio = dpg.add_radio_button(
                    items=["MRAD", "MOA"],
                    default_value=unit_type,
                    horizontal=True
                )

                dpg.add_spacer(width=15)
                tbl_cw_label = dpg.add_text("", color=COLOR_SUCCESS)

        # ── Основная область ──
        def rebuild_all(s=None, a=None):
            if dpg.does_item_exist("content_group"):
                dpg.delete_item("content_group")

            current_unit = dpg.get_value(tbl_unit_radio)
            is_moa = (current_unit == "MOA")
            unit_label = "MOA" if is_moa else "MRAD"
            unit_mult = MRAD_TO_MOA if is_moa else 1.0

            az_str = dpg.get_value(tbl_az).strip()
            w_spd_str = dpg.get_value(tbl_ws).strip()
            w_dir_str = dpg.get_value(tbl_wd).strip()
            clicks_str = dpg.get_value(tbl_clicks).strip()
            is_complete = bool(az_str and w_spd_str and w_dir_str)

            clicks_val = safe_float(clicks_str)

            crosswind = 0.0
            if is_complete:
                try:
                    azimuth = safe_float(az_str)
                    w_spd = safe_float(w_spd_str)
                    w_dir = safe_float(w_dir_str)
                    rel_angle = (w_dir - azimuth) % 360
                    crosswind = w_spd * math.sin(math.radians(rel_angle))
                except Exception:
                    pass

            abs_cw = abs(crosswind)
            if is_complete:
                if abs_cw < 0.01:
                    dpg.set_value(tbl_cw_label, tr("Нет бокового ветра"))
                else:
                    direction = tr("ВЛЕВО") if crosswind > 0 else tr("ВПРАВО")
                    dpg.set_value(tbl_cw_label,
                                  f"{tr('Боковой:')} {abs_cw:.1f} {tr('м/с')} {direction}")
            else:
                dpg.set_value(tbl_cw_label, "")

            with dpg.group(horizontal=True, tag="content_group", parent="main_win"):

                # ── Левая часть: Прицельная сетка ──
                with dpg.child_window(width=RETICLE_SIZE + 20, border=True):
                    dl = dpg.add_drawlist(width=RETICLE_SIZE, height=RETICLE_SIZE)

                    if is_moa:
                        px_per_unit = draw_moa_reticle(dl, zoom_scale)
                    else:
                        px_per_unit = draw_mrad_reticle(dl, zoom_scale)

                    draw_impact_points(dl, scope_table, v0, k_aero, wind_factor,
                                       crosswind, clicks_val, is_moa, px_per_unit)

                    dpg.add_spacer(height=5)
                    dpg.add_text(f"{tr('Клики:')} {clicks_val:.1f} {unit_label}",
                                 color=COLOR_TEXT_MUTED)
                    if is_complete:
                        cw_dir = tr("ВЛЕВО") if crosswind > 0 else tr("ВПРАВО")
                        dpg.add_text(
                            f"{tr('Боковой:')} {abs_cw:.1f} {tr('м/с')} {cw_dir}",
                            color=COLOR_TEXT_MUTED)
                    # Реальная кратность на основе видимого FOV
                    if is_moa:
                        visible_range = 34.0 / zoom_scale  # видимые MOA от центра
                        real_mag = (SCOPE_FOV_1X_MRAD * MRAD_TO_MOA) / visible_range
                    else:
                        visible_range = 10.0 / zoom_scale  # видимые MRAD от центра
                        real_mag = SCOPE_FOV_1X_MRAD / visible_range
                    dpg.add_text(f"{tr('Кратность:')} x{real_mag:.1f}", color=COLOR_TEXT)

                # ── Правая часть: Таблица ──
                with dpg.child_window(height=-1):
                    zero_dist = 100.0
                    base_zero_mrad = get_mrad_from_table(zero_dist, scope_table)

                    if is_complete:
                        headers = [tr("Дистанция"), tr("Падение"), tr("Снос (ветер)")]
                    else:
                        headers = ([tr("Дистанция"), tr("Падение")]
                                   + [f"{i} {tr('м/с')}" for i in range(1, 11)])

                    with dpg.table(header_row=True, borders_innerH=True,
                                   borders_outerH=True, borders_innerV=True,
                                   borders_outerV=True, resizable=True, scrollY=True):
                        for h in headers:
                            dpg.add_table_column(label=h)

                        for dist in range(100, 1501, 100):
                            base_target_mrad = get_mrad_from_table(dist, scope_table)
                            drop_mrad = base_target_mrad - base_zero_mrad
                            drop_display = drop_mrad * unit_mult
                            try:
                                tof = (math.exp(k_aero * dist) - 1) / (k_aero * v0)
                            except Exception:
                                tof = 0.0

                            with dpg.table_row():
                                dpg.add_text(f"{dist} {tr('м')}")
                                dpg.add_text(f"{drop_display:.1f} {unit_label}")

                                if is_complete:
                                    if dist > 0:
                                        dm = abs_cw * (tof - dist / v0) * wind_factor
                                        dr = (dm * 1000) / dist
                                        dd = dr * unit_mult
                                    else:
                                        dd = 0.0
                                    dpg.add_text(f"{dd:.1f} {unit_label}")
                                else:
                                    for ws in range(1, 11):
                                        if dist > 0:
                                            dm = ws * (tof - dist / v0) * wind_factor
                                            dr = (dm * 1000) / dist
                                            dd = dr * unit_mult
                                        else:
                                            dd = 0.0
                                        dpg.add_text(f"{dd:.1f} {unit_label}")

        dpg.set_item_callback(tbl_az, rebuild_all)
        dpg.set_item_callback(tbl_ws, rebuild_all)
        dpg.set_item_callback(tbl_wd, rebuild_all)
        dpg.set_item_callback(tbl_clicks, rebuild_all)
        dpg.set_item_callback(tbl_unit_radio, rebuild_all)

        # Обработчик колёсика мыши для зума
        def on_mouse_wheel(sender, app_data):
            global zoom_scale
            delta = app_data  # +1 вверх, -1 вниз
            zoom_scale *= 1.15 if delta > 0 else (1.0 / 1.15)
            # Ограничение: ~3x ... ~40x реальной кратности
            zoom_scale = max(0.17, min(zoom_scale, 2.3))
            rebuild_all()

        with dpg.handler_registry():
            dpg.add_mouse_wheel_handler(callback=on_mouse_wheel)

        rebuild_all()

    dpg.set_primary_window("main_win", True)

    dpg.show_viewport()
    dpg.start_dearpygui()
    dpg.destroy_context()

    try:
        os.remove(data_file)
    except Exception:
        pass

if __name__ == "__main__":
    main()
