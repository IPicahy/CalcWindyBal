import json
import math
import os
import platform
import re
import socket
import threading
import tkinter as tk
from datetime import datetime

import dearpygui.dearpygui as dpg

from app.ballistics import (compute_rifle_ballistics, safe_float)
from app.constants import (COLOR_ACCENT, COLOR_BG, COLOR_BORDER, COLOR_CARD,
                           COLOR_TEXT, COLOR_TEXT_MUTED, CREATE_NEW_STR,
                           COLOR_BG_HEX, COLOR_SUCCESS, COLOR_ERROR,
                           COLOR_DELETE_CONFIRM)
from app.i18n import tr, set_lang, register_translatable, translate_all
from app.network import NetworkMixin
from app.storage import load_logs, load_profiles, load_wind_state, save_logs
from app.storage import save_profiles as _save_profiles
from app.storage import save_wind_state_data
from app.tabs.calc_tab import CalcTabMixin
from app.tabs.calib_tab import CalibTabMixin
from app.tabs.editor_tab import EditorTabMixin
from app.widgets import add_tooltip


def _setup_theme():
    """Настройка глобальной темы Dear PyGui."""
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
            dpg.add_theme_color(dpg.mvThemeCol_Tab, COLOR_CARD)
            dpg.add_theme_color(dpg.mvThemeCol_TabHovered, COLOR_BORDER)
            dpg.add_theme_color(dpg.mvThemeCol_TabActive, COLOR_BORDER)
            dpg.add_theme_color(dpg.mvThemeCol_TabSelected, COLOR_BORDER)
            dpg.add_theme_color(dpg.mvThemeCol_Button, COLOR_CARD)
            dpg.add_theme_color(dpg.mvThemeCol_ButtonHovered, COLOR_BORDER)
            dpg.add_theme_color(dpg.mvThemeCol_ButtonActive, COLOR_ACCENT)
            dpg.add_theme_color(dpg.mvThemeCol_Header, COLOR_CARD)
            dpg.add_theme_color(dpg.mvThemeCol_HeaderHovered, COLOR_BORDER)
            dpg.add_theme_color(dpg.mvThemeCol_HeaderActive, COLOR_ACCENT)
            dpg.add_theme_color(dpg.mvThemeCol_Text, COLOR_TEXT)
            dpg.add_theme_color(dpg.mvThemeCol_CheckMark, COLOR_TEXT)
            dpg.add_theme_color(dpg.mvThemeCol_SliderGrab, COLOR_ACCENT)
            dpg.add_theme_color(dpg.mvThemeCol_ScrollbarBg, COLOR_BG)
            dpg.add_theme_color(dpg.mvThemeCol_ScrollbarGrab, COLOR_BORDER)
            dpg.add_theme_color(dpg.mvThemeCol_ScrollbarGrabHovered, COLOR_ACCENT)
            dpg.add_theme_color(dpg.mvThemeCol_ScrollbarGrabActive, COLOR_TEXT_MUTED)
            dpg.add_theme_style(dpg.mvStyleVar_FrameBorderSize, 1)
            dpg.add_theme_style(dpg.mvStyleVar_FrameRounding, 6)
            dpg.add_theme_style(dpg.mvStyleVar_WindowRounding, 8)
            dpg.add_theme_style(dpg.mvStyleVar_TabRounding, 6)
            dpg.add_theme_style(dpg.mvStyleVar_FramePadding, 8, 5)
            dpg.add_theme_style(dpg.mvStyleVar_ItemSpacing, 8, 6)
    dpg.bind_theme(global_theme)


def _setup_fonts():
    """Загрузка шрифтов из системы."""
    font_dir = "C:/Windows/Fonts"
    segoe_path = os.path.join(font_dir, "segoeui.ttf")
    segoe_bold_path = os.path.join(font_dir, "segoeuib.ttf")
    consolas_path = os.path.join(font_dir, "consola.ttf")

    fonts = {}
    with dpg.font_registry():
        # Основной шрифт 15px
        with dpg.font(segoe_path, 15) as f_default:
            pass
        fonts["default"] = f_default

        # Крупный заголовок 20px bold
        with dpg.font(segoe_bold_path, 20) as f_title:
            pass
        fonts["title"] = f_title

        # Мелкий 12px
        with dpg.font(segoe_path, 12) as f_small:
            pass
        fonts["small"] = f_small

        # Метки 13px
        with dpg.font(segoe_path, 13) as f_label:
            pass
        fonts["label"] = f_label

        # Bold 13px
        with dpg.font(segoe_bold_path, 13) as f_label_bold:
            pass
        fonts["label_bold"] = f_label_bold

        # Bold 14px
        with dpg.font(segoe_bold_path, 14) as f_btn:
            pass
        fonts["btn"] = f_btn

        # Consolas 15px (для результатов)
        with dpg.font(consolas_path, 15) as f_result:
            pass
        fonts["result"] = f_result

        # Bold 18px (для заголовков таблиц)
        with dpg.font(segoe_bold_path, 18) as f_h2:
            pass
        fonts["h2"] = f_h2

    dpg.bind_font(fonts["default"])
    return fonts


class UniversalBallisticStation(
    CalcTabMixin, CalibTabMixin, EditorTabMixin, NetworkMixin
):
    def __init__(self):
        self.reference_1km_pixels = None
        self.fonts = _setup_fonts()
        _setup_theme()

        # Загрузка данных
        self.profiles = load_profiles()
        self.logs = load_logs()
        wind_state = load_wind_state()
        self.initial_wind_tab = wind_state.get("tab", "Метеостанция")

        # Загрузка профилей
        saved_weapon = wind_state.get("last_weapon", "")
        if saved_weapon in self.profiles:
            initial_weapon = saved_weapon
        else:
            initial_weapon = list(self.profiles.keys())[0] if self.profiles else ""

        initial_azimuth = str(self.logs[0].get("azimuth", "0")) if self.logs else "0"

        # Значения (вместо StringVar)
        self.val_weapon = initial_weapon
        self.val_dist = "1000"
        self.val_shoot_dir = initial_azimuth
        self.val_delta_h = "0"
        self.val_shooter_h = "0"
        self.val_target_h = "0"
        self.val_cant = "0"
        self.val_target_desc = ""
        self.val_azimuth_offset = "8"

        # Ветер
        self.val_wind_speed = wind_state.get("wind_speed", "0")
        self.val_wind_dir = wind_state.get("wind_dir", "105")
        self.val_crosswind = wind_state.get("crosswind", "0")
        self.val_cross_dir = wind_state.get("cross_dir", "СЛЕВА →")
        self.val_kac_total = "0"
        self.val_kac_cross = wind_state.get("kac_cross", "0")
        self.val_kac_cross_dir = wind_state.get("kac_cross_dir", "<< Сносит ВЛЕВО")
        self.val_kac_head = wind_state.get("kac_head", "0")
        self.val_kac_head_dir = wind_state.get("kac_head_dir", "↑ Встречный (В лицо)")

        self.scope_vars = {}

        # Сеть
        self.val_net_role = "Одиночка (Сеть выкл)"
        self.val_net_ip = "26."
        self.is_listening = False
        self.sock = None

        self.val_selected_target = "Нет целей"
        self.current_lang = wind_state.get("lang", "ru")
        self.val_always_on_top = False
        self.val_unit_type = wind_state.get("unit_type", "MRAD")

        # DPG-теги для ключевых элементов
        self.tag_result_text = None
        self.tag_target_dropdown = None
        self.tag_calib_target_dropdown = None
        self.tag_btn_export = None
        self.tag_btn_import = None
        self.tag_wind_tab_bar = None
        self.tag_topo_tab_bar = None
        self.tag_main_tab_bar = None

        # Калибровка азимута
        self.val_az_calib_real = ""
        self.val_az_calib_measured = ""

        # Построение UI
        self._build_ui()

        # Начальный язык
        if self.current_lang == "en":
            set_lang("en")
            translate_all("en")

        # Начальное отображение логов
        self.render_existing_logs()

    def _build_ui(self):
        """Построить весь UI."""
        with dpg.window(tag="primary_window"):
            # Верхняя панель (Заголовок и настройки)
            with dpg.group(horizontal=True):
                # Заголовок приложения
                t = dpg.add_text("Баллистическая станция", color=COLOR_TEXT)
                dpg.bind_item_font(t, self.fonts["title"])
                register_translatable(t, "Баллистическая станция")
                
                # Добавим пустое место
                dpg.add_text(" " * 40)
                
                # Чекбоксы (справа)
                self.tag_lang_checkbox = dpg.add_checkbox(
                    label="RU / EN",
                    default_value=(self.current_lang == "en"),
                    callback=self._toggle_language
                )
                self.tag_pin_checkbox = dpg.add_checkbox(
                    label="Поверх окон",
                    default_value=self.val_always_on_top,
                    callback=self._toggle_pin
                )

            dpg.add_spacer(height=5)

            # Основная область: левая (табы) + правая (логи)
            with dpg.group(horizontal=True):
                # Левая часть — вкладки и контент
                with dpg.child_window(width=-320, border=False):
                    with dpg.tab_bar(tag="main_tab_bar") as self.tag_main_tab_bar:
                        # Вкладки
                        with dpg.tab(label="Снайпер", tag="tab_sniper"):
                            register_translatable("tab_sniper", "Снайпер")
                            self.build_calc_tab()
                        with dpg.tab(label="Авто-Калибровка", tag="tab_calib"):
                            register_translatable("tab_calib", "Авто-Калибровка")
                            self.build_calib_tab()
                        with dpg.tab(label="Редактор оружия", tag="tab_editor"):
                            register_translatable("tab_editor", "Редактор оружия")
                            self.build_editor_tab()

                # Правая часть — Логи
                with dpg.child_window(width=300, border=True):
                    # Заголовок логов
                    lbl = dpg.add_text("Список целей (Логи):")
                    dpg.bind_item_font(lbl, self.fonts["title"])
                    register_translatable(lbl, "Список целей (Логи):")

                    # Кнопки действий
                    with dpg.group(horizontal=True):
                        self.tag_btn_export = dpg.add_button(
                            label="Копировать", width=90,
                            callback=self.export_logs_to_clipboard
                        )
                        register_translatable(self.tag_btn_export, "Копировать")
                        add_tooltip(self.tag_btn_export, tr("Скопировать все цели в буфер обмена\nдля передачи напарнику."))

                        self.tag_btn_import = dpg.add_button(
                            label="Вставить", width=90,
                            callback=self.import_logs_from_clipboard
                        )
                        register_translatable(self.tag_btn_import, "Вставить")
                        add_tooltip(self.tag_btn_import, tr("Добавить цели из текста в буфере обмена,\nкоторый прислал напарник."))

                        btn_clear = dpg.add_button(
                            label="Стереть", width=80,
                            callback=self.clear_logs
                        )
                        register_translatable(btn_clear, "Стереть")
                        add_tooltip(btn_clear, tr("Полностью очистить список ваших целей."))

                    dpg.add_separator()

                    # Текстовое поле результатов
                    self.tag_result_text = dpg.add_input_text(
                        multiline=True, readonly=True,
                        default_value="Ожидание данных...\n\nВведи параметры и нажми 'Рассчитать вынос'.",
                        height=-1, width=-1, tab_input=False
                    )
                    dpg.bind_item_font(self.tag_result_text, self.fonts["result"])

        dpg.set_primary_window("primary_window", True)

    def _toggle_pin(self, sender, app_data):
        self.val_always_on_top = app_data
        try:
            dpg.configure_viewport(0, always_on_top=app_data)
        except Exception:
            pass

    def _toggle_language(self, sender, app_data):
        self.current_lang = "en" if self.current_lang == "ru" else "ru"
        set_lang(self.current_lang)
        self.save_wind_state()
        translate_all(self.current_lang)

        # Обновить метку переключателя
        if self.current_lang == "en":
            dpg.configure_item(self.tag_lang_checkbox, label="EN / RU")
        else:
            dpg.configure_item(self.tag_lang_checkbox, label="RU / EN")

        # Пересчитать результаты
        if hasattr(self, "update_results_rifle"):
            self.update_results_rifle()        
            
        # Обновить отображение логов
        self.render_existing_logs()

    # --- Вспомогательные ---

    def _get_input_val(self, tag):
        """Получить значение из input поля DPG."""
        try:
            return dpg.get_value(tag)
        except Exception:
            return ""

    def _set_input_val(self, tag, value):
        """Установить значение в input поле DPG."""
        try:
            dpg.set_value(tag, str(value))
        except Exception:
            pass

    # --- Бизнес-логика (общая) ---

    def save_profiles(self):
        _save_profiles(self.profiles)

    def save_wind_state(self):
        """Сохранение глобальных параметров ветра и настроек сессии в файл"""
        try:
            tab = self._get_active_wind_tab()
            weapon = self.val_weapon
            state = {
                "lang": self.current_lang,
                "last_weapon": weapon,                "tab": tab,
                "unit_type": self.val_unit_type,
                "wind_speed": self.val_wind_speed,
                "wind_dir": self.val_wind_dir,
                "crosswind": self.val_crosswind,
                "cross_dir": self.val_cross_dir,
                "kac_cross": self.val_kac_cross,
                "kac_cross_dir": self.val_kac_cross_dir,
                "kac_head": self.val_kac_head,
                "kac_head_dir": self.val_kac_head_dir,
            }
            save_wind_state_data(state)
        except Exception:
            pass

    def _get_active_wind_tab(self):
        """Определить активную вкладку ветра."""
        if hasattr(self, 'tag_wind_tab_bar') and self.tag_wind_tab_bar:
            try:
                active = dpg.get_value(self.tag_wind_tab_bar)
                if active:
                    alias = dpg.get_item_alias(active)
                    if alias:
                        for name in ["Метеостанция", "Вектор ветра", "Боковой"]:
                            if name.lower().replace(" ", "_") in alias:
                                return name
                    label = dpg.get_item_label(active)
                    if label:
                        return label
            except Exception:
                pass
        return "Метеостанция"

    def _get_active_topo_tab(self):
        """Определить активную вкладку топографии."""
        if hasattr(self, 'tag_topo_tab_bar') and self.tag_topo_tab_bar:
            try:
                active = dpg.get_value(self.tag_topo_tab_bar)
                if active:
                    label = dpg.get_item_label(active)
                    if label:
                        return label
            except Exception:
                pass
        return "Дальномер"

    def refresh_dropdowns(self):
        profile_list = list(self.profiles.keys())
        if hasattr(self, 'tag_weapon_dropdown') and self.tag_weapon_dropdown:
            dpg.configure_item(self.tag_weapon_dropdown, items=profile_list)
        if hasattr(self, 'tag_calib_weapon_dropdown') and self.tag_calib_weapon_dropdown:
            dpg.configure_item(self.tag_calib_weapon_dropdown, items=profile_list)
        editor_list = profile_list + [CREATE_NEW_STR]
        if hasattr(self, 'tag_edit_weapon_dropdown') and self.tag_edit_weapon_dropdown:
            dpg.configure_item(self.tag_edit_weapon_dropdown, items=editor_list)
        if self.val_weapon not in profile_list and profile_list:
            self.val_weapon = profile_list[0]
            if hasattr(self, 'tag_weapon_dropdown') and self.tag_weapon_dropdown:
                dpg.set_value(self.tag_weapon_dropdown, self.val_weapon)
        if hasattr(self, 'val_edit_weapon'):
            current_edit = self.val_edit_weapon
            if current_edit not in editor_list:
                if profile_list:
                    self.val_edit_weapon = profile_list[0]
                    if hasattr(self, 'tag_edit_weapon_dropdown') and self.tag_edit_weapon_dropdown:
                        dpg.set_value(self.tag_edit_weapon_dropdown, self.val_edit_weapon)
                    self.load_profile_into_editor(self.val_edit_weapon)

    def on_rifle_weapon_change(self, sender, app_data):
        self.val_weapon = app_data
        self.save_wind_state()
        logs = load_logs()
        updated = False
        if logs:
            for tgt in logs:
                if (
tgt.get("weapon") != app_data
                ):
                    tgt["weapon"] = app_data
                    updated = True
        if updated:
            save_logs(logs)
            current_time = datetime.now().strftime("%H:%M:%S")
            self.update_display(logs, self.get_wind_params(), current_time)

    def _on_unit_type_change(self, sender, app_data):
        """Переключение между MRAD и MOA."""
        self.val_unit_type = app_data
        self.save_wind_state()
        logs = load_logs()
        if logs:
            current_time = datetime.now().strftime("%H:%M:%S")
            self.update_display(logs, self.get_wind_params(), current_time)

    def on_wind_change(self, sender=None, app_data=None):
        self._sync_wind_values()
        self.save_wind_state()
        logs = load_logs()
        if not logs:
            return
        current_time = datetime.now().strftime("%H:%M:%S")
        wind_params = self.get_wind_params()
        self.update_display(logs, wind_params, current_time)

    def on_cant_change(self, sender=None, app_data=None):
        self._sync_cant_value()
        try:
            cant_val = safe_float(self.val_cant)
        except Exception:
            return
        logs = load_logs()
        if not logs:
            return
        updated = False
        for tgt in logs:
            if tgt.get("cant") != cant_val:
                tgt["cant"] = cant_val
                updated = True
        if updated:
            save_logs(logs)
            current_time = datetime.now().strftime("%H:%M:%S")
            self.update_display(logs, self.get_wind_params(), current_time)

    def on_visual_range_change(self, sender=None, app_data=None):
        try:
            h_str = dpg.get_value(self.tag_visual_h_entry).replace(",", ".")
            mrad_str = dpg.get_value(self.tag_visual_mrad_entry).replace(",", ".")
            h = float(h_str) if h_str else 0.0
            mrad = float(mrad_str) if mrad_str else 0.0
            if mrad > 0:
                dist = h * 1000.0 / mrad
                self.val_dist = str(round(dist))
                dpg.set_value(self.tag_dist_entry, self.val_dist)
        except Exception:
            pass

    def _sync_wind_values(self):
        """Синхронизировать значения ветра из DPG-полей."""
        for attr, tag_attr in [
            ("val_wind_speed", "tag_wind_speed"),
            ("val_wind_dir", "tag_wind_dir"),
            ("val_crosswind", "tag_crosswind"),
            ("val_kac_cross", "tag_kac_cross"),
            ("val_kac_head", "tag_kac_head"),
            ("val_kac_total", "tag_kac_total"),
        ]:
            tag = getattr(self, tag_attr, None)
            if tag and dpg.does_item_exist(tag):
                setattr(self, attr, dpg.get_value(tag))

        for attr, tag_attr in [
            ("val_kac_cross_dir", "tag_kac_cross_dir"),
            ("val_kac_head_dir", "tag_kac_head_dir"),
        ]:
            tag = getattr(self, tag_attr, None)
            if tag and dpg.does_item_exist(tag):
                setattr(self, attr, dpg.get_value(tag))

        # Cross dir from radio button
        if hasattr(self, 'tag_cross_dir_radio') and self.tag_cross_dir_radio:
            if dpg.does_item_exist(self.tag_cross_dir_radio):
                self.val_cross_dir = dpg.get_value(self.tag_cross_dir_radio)

    def _sync_cant_value(self):
        """Синхронизировать значение завала."""
        for tag_attr in ["tag_cant_entry"]:
            tag = getattr(self, tag_attr, None)
            if tag and dpg.does_item_exist(tag):
                self.val_cant = dpg.get_value(tag)
                break

    def _sync_all_inputs(self):
        """Синхронизировать все input-значения из DPG."""
        for attr, tag_attr in [
            ("val_dist", "tag_dist_entry"),
            ("val_shoot_dir", "tag_azimuth_entry"),
            ("val_delta_h", "tag_delta_h_entry"),
            ("val_shooter_h", "tag_shooter_h_entry"),
            ("val_target_h", "tag_target_h_entry"),
            ("val_azimuth_offset", "tag_offset_entry"),
            ("val_target_desc", "tag_desc_entry"),
        ]:
            tag = getattr(self, tag_attr, None)
            if tag and dpg.does_item_exist(tag):
                setattr(self, attr, dpg.get_value(tag))
        self._sync_wind_values()
        self._sync_cant_value()

    def get_wind_params(self):
        self._sync_wind_values()
        return {
            "tab": self._get_active_wind_tab(),
            "wind_speed": safe_float(self.val_wind_speed),
            "wind_dir": safe_float(self.val_wind_dir),
            "cw_speed": safe_float(self.val_crosswind),
            "cw_dir": self.val_cross_dir,
            "kac_cross": abs(safe_float(self.val_kac_cross)),
            "kac_cross_dir": self.val_kac_cross_dir,
            "kac_head": abs(safe_float(self.val_kac_head)),
            "kac_head_dir": self.val_kac_head_dir,
        }

    def update_display(self, logs, wind_params, current_time):
        final_output = ""
        hud_blocks = []
        target_keys = []

        for i, tgt in enumerate(logs):
            target_num = i + 1
            res_str, compact_payload = compute_rifle_ballistics(
                tgt, wind_params, current_time, target_num, self.profiles,
                unit_type=self.val_unit_type
            )

            desc = tgt.get("description", "").strip()
            t_name = f"{target_num}. {desc if desc else 'Без пометки'} ({tgt['distance']:.0f}м)"

            target_keys.append(t_name)
            hud_blocks.append(compact_payload)
            final_output = res_str + "\n\n\n" + final_output

        # Обновление выпадающих списков во всех вкладках
        for dd_tag in [self.tag_target_dropdown, self.tag_calib_target_dropdown]:
            if dd_tag and dpg.does_item_exist(dd_tag):
                if target_keys:
                    dpg.configure_item(dd_tag, items=target_keys, enabled=True)
                    if self.val_selected_target not in target_keys:
                        self.val_selected_target = target_keys[-1]
                        dpg.set_value(dd_tag, self.val_selected_target)
                else:
                    dpg.configure_item(dd_tag, items=["Нет целей"], enabled=False)
                    self.val_selected_target = "Нет целей"
                    dpg.set_value(dd_tag, "Нет целей")

        final_output = f"{tr('Успешно загружено целей:')} {len(logs)}\n\n" + final_output
        self.set_result_text(final_output.strip())

        if self.val_net_role == "Споттер (Отправка)":
            display_text = "\n────────────────────────\n".join(hud_blocks)
            self.send_all_targets_via_net(display_text)

    def load_specific_target(self, sender=None, app_data=None):
        if app_data:
            self.val_selected_target = app_data
        sel = self.val_selected_target
        if not sel or sel == "Нет целей":
            return
        try:
            idx = int(sel.split(".")[0]) - 1
            logs = load_logs()
            if 0 <= idx < len(logs):
                tgt = logs[idx]
                weapon = tgt.get("weapon")

                dist_str = str(tgt.get("distance", "1000"))
                self.val_dist = dist_str
                delta_h = float(tgt.get("delta_h", "0"))
                self.val_delta_h = str(delta_h)
                self.val_cant = str(tgt.get("cant", "0"))
                self.val_target_desc = tgt.get("description", "")
                self.val_shoot_dir = str(tgt.get("azimuth", "0"))

                # Обновить все input-поля
                self._push_values_to_ui()

                self.val_weapon = weapon
                if hasattr(self, 'tag_weapon_dropdown') and self.tag_weapon_dropdown:
                    dpg.set_value(self.tag_weapon_dropdown, weapon)
        except Exception:
            pass

    def _push_values_to_ui(self):
        """Обновить все UI-поля из внутренних значений."""
        mappings = [
            ("val_dist", "tag_dist_entry"),
            ("val_shoot_dir", "tag_azimuth_entry"),
            ("val_delta_h", "tag_delta_h_entry"),
            ("val_shooter_h", "tag_shooter_h_entry"),
            ("val_target_h", "tag_target_h_entry"),
            ("val_cant", "tag_cant_entry"),
            ("val_target_desc", "tag_desc_entry"),
            ("val_azimuth_offset", "tag_offset_entry"),
        ]
        for val_attr, tag_attr in mappings:
            tag = getattr(self, tag_attr, None)
            if tag and dpg.does_item_exist(tag):
                dpg.set_value(tag, str(getattr(self, val_attr, "")))
    def update_specific_target(self, sender=None, app_data=None):
        sel = self.val_selected_target
        if not sel or sel == "Нет целей":
            return
        try:
            self._sync_all_inputs()
            idx = int(sel.split(".")[0]) - 1
            logs = load_logs()
            if 0 <= idx < len(logs):
                current_time = datetime.now().strftime("%H:%M:%S")
                d_str = self.val_dist.replace(",", ".")
                distance = float(d_str) if d_str else 0.0

                selected_weapon = self.val_weapon
                if selected_weapon not in self.profiles:
                    return
                active_topo_tab = self._get_active_topo_tab()

                if active_topo_tab == "Дальномер" or active_topo_tab == "Rangefinder":
                    dh_str = self.val_delta_h.replace(",", ".")
                    delta_h = float(dh_str) if dh_str else 0.0
                elif active_topo_tab == "По карте" or active_topo_tab == "By Map":
                    sh_str = self.val_shooter_h.replace(",", ".")
                    th_str = self.val_target_h.replace(",", ".")
                    shooter_h = float(sh_str) if sh_str else 0.0
                    target_h = float(th_str) if th_str else 0.0
                    delta_h = target_h - shooter_h
                else:
                    delta_h = 0.0

                if distance <= 0:
                    self.set_result_text("Ошибка:\nДистанция должна быть больше нуля.")
                    return

                current_azimuth = safe_float(self.val_shoot_dir)
                current_cant = safe_float(self.val_cant)
                target_desc = self.val_target_desc.strip()
                wind_params = self.get_wind_params()

                logs[idx]["distance"] = distance
                logs[idx]["zero_dist"] = 100.0
                logs[idx]["delta_h"] = delta_h
                logs[idx]["cant"] = current_cant
                logs[idx]["weapon"] = selected_weapon
                logs[idx]["description"] = target_desc
                logs[idx]["azimuth"] = current_azimuth
                save_logs(logs)
                self.update_display(logs, wind_params, current_time)
        except ValueError:
            self.set_result_text("Ошибка ввода!\nПроверьте, что в полях только цифры.")
        except Exception:
            pass

    def delete_specific_target(self, sender=None, app_data=None):
        sel = self.val_selected_target
        if not sel or sel == "Нет целей":
            return
        try:
            idx = int(sel.split(".")[0]) - 1
            logs = load_logs()
            if 0 <= idx < len(logs):
                logs.pop(idx)
                save_logs(logs)
                current_time = datetime.now().strftime("%H:%M:%S")
                self.update_display(logs, self.get_wind_params(), current_time)
        except Exception:
            pass

    def set_result_text(self, text):
        if self.tag_result_text and dpg.does_item_exist(self.tag_result_text):
            dpg.set_value(self.tag_result_text, text)

    def export_logs_to_clipboard(self, sender=None, app_data=None):
        logs = load_logs()
        if not logs:
            dpg.configure_item(self.tag_btn_export, label=tr("Нет целей"))
            threading.Timer(2.0, lambda: dpg.configure_item(
                self.tag_btn_export, label=tr("Копировать")
            )).start()
            return
        export_str = json.dumps(logs, ensure_ascii=False)
        dpg.set_clipboard_text(export_str)
        dpg.configure_item(self.tag_btn_export, label=tr("Скопировано!"))
        threading.Timer(2.0, lambda: dpg.configure_item(
            self.tag_btn_export, label=tr("Копировать")
        )).start()

    def import_logs_from_clipboard(self, sender=None, app_data=None):
        try:
            clipboard_data = dpg.get_clipboard_text()
            new_logs = json.loads(clipboard_data)
            if not isinstance(new_logs, list):
                raise ValueError("Данные не являются списком")
            current_logs = load_logs()
            added = False
            for new_tgt in new_logs:
                if isinstance(new_tgt, dict) and "distance" in new_tgt and "weapon" in new_tgt:
                    if new_tgt not in current_logs:
                        current_logs.append(new_tgt)
                        added = True
            if added:
                save_logs(current_logs)
                current_time = datetime.now().strftime("%H:%M:%S")
                wind_params = self.get_wind_params()
                self.update_display(current_logs, wind_params, current_time)
                dpg.configure_item(self.tag_btn_import, label=tr("Добавлено!"))
            else:
                dpg.configure_item(self.tag_btn_import, label=tr("Уже в списке"))
            threading.Timer(2.0, lambda: dpg.configure_item(
                self.tag_btn_import, label=tr("Вставить")
            )).start()
        except Exception:
            dpg.configure_item(self.tag_btn_import, label=tr("Ошибка данных"))
            threading.Timer(2.0, lambda: dpg.configure_item(
                self.tag_btn_import, label=tr("Вставить")
            )).start()

    def clear_logs(self, sender=None, app_data=None):
        save_logs([])
        current_time = datetime.now().strftime("%H:%M:%S")
        try:
            wind_params = self.get_wind_params()
        except:
            wind_params = {}
        self.update_display([], wind_params, current_time)
        self.set_result_text(
            "Логи очищены.\n\nНачни новый замер для формирования нового списка целей."
        )
        if self.val_net_role == "Споттер (Отправка)":
            ip = self.val_net_ip.strip()
            if ip and ip != "26." and len(ip) >= 7:
                try:
                    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                    sock.sendto(
                        json.dumps({"action": "clear"}).encode("utf-8"), (ip, 45000)
                    )
                    sock.close()
                except:
                    pass

    def render_existing_logs(self):
        logs = load_logs()
        if not logs:
            self.set_result_text(
                "Ожидание данных...\n\nВведи параметры и нажми 'Рассчитать вынос'."
            )
            return
        current_time = datetime.now().strftime("%H:%M:%S")
        wind_params = self.get_wind_params()
        self.update_display(logs, wind_params, current_time)

    def calculate_rifle(self, sender=None, app_data=None):
        self._sync_all_inputs()
        self._calculate_common(
            weapon=self.val_weapon, topo_tab=self._get_active_topo_tab()
        )



    def _calculate_common(self, weapon, topo_tab):
        try:
            current_time = datetime.now().strftime("%H:%M:%S")
            d_str = self.val_dist.replace(",", ".")
            distance = float(d_str) if d_str else 0.0

            if topo_tab == "Дальномер" or topo_tab == "Rangefinder":
                dh_str = self.val_delta_h.replace(",", ".")
                delta_h = float(dh_str) if dh_str else 0.0
            elif topo_tab == "По карте" or topo_tab == "By Map":
                sh_str = self.val_shooter_h.replace(",", ".")
                th_str = self.val_target_h.replace(",", ".")
                shooter_h = float(sh_str) if sh_str else 0.0
                target_h = float(th_str) if th_str else 0.0
                delta_h = target_h - shooter_h
            else:
                delta_h = 0.0

            if distance <= 0:
                self.set_result_text("Ошибка:\nДистанция должна быть больше нуля.")
                return

            current_azimuth = safe_float(self.val_shoot_dir)
            current_cant = safe_float(self.val_cant)
            target_desc = self.val_target_desc.strip()

            current_target = {
                "distance": distance,
                "zero_dist": 100.0,
                "delta_h": delta_h,
                "cant": current_cant,
                "weapon": weapon,
                "description": target_desc,
                "azimuth": current_azimuth,
            }
            wind_params = self.get_wind_params()
            logs = load_logs()

            found = False
            for tgt in logs:
                if target_desc and tgt.get("description") == target_desc:
                    tgt.update(current_target)
                    found = True
                    break
                elif (
                    not target_desc
                    and not tgt.get("description")
                    and tgt["distance"] == distance
                    and tgt["delta_h"] == delta_h
                    and tgt["weapon"] == weapon
                    and tgt.get("azimuth") == current_azimuth
                ):
                    found = True
                    break

            if not found:
                logs.append(current_target)

            save_logs(logs)
            self.update_display(logs, wind_params, current_time)

        except ValueError:
            self.set_result_text("Ошибка ввода!\nПроверьте, что в полях только цифры.")

    def validate_float_input(self, P):
        if P == "" or P == "-":
            return True
        P_check = P.replace(",", ".")
        if re.match(r'^-?\d*\.?\d*$', P_check):
            return True
        return False

    # ============================================================
    #  ОВЕРЛЕИ (tkinter — гибридный подход)
    # ============================================================

    def _create_tk_root(self):
        """Создать скрытое tk-окно для оверлеев."""
        if not hasattr(self, '_tk_root') or self._tk_root is None:
            self._tk_root = tk.Tk()
            self._tk_root.withdraw()
        return self._tk_root

    def measure_azimuth(self, sender=None, app_data=None):
        self._sync_all_inputs()
        root = self._create_tk_root()
        overlay = tk.Toplevel(root)
        overlay.attributes("-fullscreen", True)
        overlay.attributes("-alpha", 0.3)
        overlay.attributes("-topmost", True)
        overlay.config(cursor="crosshair")
        overlay.bind("<Escape>", lambda e: (overlay.quit(), overlay.destroy()))

        lbl_info = tk.Label(
            overlay,
            text="Измерение азимута:\nНажмите кнопку и проведите линию\nна карте в направлении выстрела.",
            fg="#E74C3C", bg="black",
            font=("Segoe UI", 24, "bold"), justify="left"
        )
        lbl_info.place(x=20, y=20)

        canvas = tk.Canvas(overlay, bg="black", highlightthickness=0)
        canvas.pack(fill="both", expand=True)
        click_count = 0
        points = []
        line_id = None

        def on_click(event):
            nonlocal click_count, points, line_id
            if click_count == 0:
                points.extend([event.x, event.y])
                click_count += 1
                line_id = canvas.create_line(event.x, event.y, event.x, event.y, fill="#E74C3C", width=2, dash=(4, 2))
            elif click_count == 1:
                points.extend([event.x, event.y])
                dx = points[2] - points[0]
                dy = points[1] - points[3]
                angle = (math.degrees(math.atan2(dx, dy)) + 360) % 360
                try:
                    offset = float(self.val_azimuth_offset) if self.val_azimuth_offset else 0.0
                except ValueError:
                    offset = 0.0
                angle = (angle + offset) % 360
                self.val_shoot_dir = str(round(angle, 1))
                self._push_values_to_ui()
                overlay.quit()
                overlay.destroy()

        def on_drag(event):
            if click_count == 1 and line_id is not None:
                canvas.coords(line_id, points[0], points[1], event.x, event.y)

        def on_release(event):
            if click_count == 1:
                dx = event.x - points[0]
                dy = event.y - points[1]
                if (dx**2 + dy**2) > 25:
                    on_click(event)

        canvas.bind("<Button-1>", on_click)
        canvas.bind("<Motion>", on_drag)
        canvas.bind("<ButtonRelease-1>", on_release)
        overlay.mainloop()

    def measure_azimuth_for_calib(self, sender=None, app_data=None):
        """Измерение азимута для калибровки — записывает результат в val_az_calib_measured."""
        self._sync_all_inputs()
        root = self._create_tk_root()
        overlay = tk.Toplevel(root)
        overlay.attributes("-fullscreen", True)
        overlay.attributes("-alpha", 0.3)
        overlay.attributes("-topmost", True)
        overlay.config(cursor="crosshair")
        overlay.bind("<Escape>", lambda e: (overlay.quit(), overlay.destroy()))

        lbl_info = tk.Label(
            overlay,
            text="Калибровка азимута:\nПроведите линию по карте в направлении\nизвестного азимута.",
            fg="#F39C12", bg="black",
            font=("Segoe UI", 24, "bold"), justify="left"
        )
        lbl_info.place(x=20, y=20)

        canvas = tk.Canvas(overlay, bg="black", highlightthickness=0)
        canvas.pack(fill="both", expand=True)
        click_count = 0
        points = []
        line_id = None

        def on_click(event):
            nonlocal click_count, points, line_id
            if click_count == 0:
                points.extend([event.x, event.y])
                click_count += 1
                line_id = canvas.create_line(event.x, event.y, event.x, event.y, fill="#F39C12", width=2, dash=(4, 2))
            elif click_count == 1:
                points.extend([event.x, event.y])
                dx = points[2] - points[0]
                dy = points[1] - points[3]
                raw_angle = (math.degrees(math.atan2(dx, dy)) + 360) % 360
                self.val_az_calib_measured = str(round(raw_angle, 1))
                if hasattr(self, 'tag_az_calib_measured') and self.tag_az_calib_measured:
                    dpg.set_value(self.tag_az_calib_measured, self.val_az_calib_measured)
                overlay.quit()
                overlay.destroy()

        def on_drag(event):
            if click_count == 1 and line_id is not None:
                canvas.coords(line_id, points[0], points[1], event.x, event.y)

        def on_release(event):
            if click_count == 1:
                dx = event.x - points[0]
                dy = event.y - points[1]
                if (dx**2 + dy**2) > 25:
                    on_click(event)

        canvas.bind("<Button-1>", on_click)
        canvas.bind("<Motion>", on_drag)
        canvas.bind("<ButtonRelease-1>", on_release)
        overlay.mainloop()

    def _update_az_calib_status(self, text, text_color):
        """Обновить статус калибровки азимута."""
        for attr in ("tag_calc_az_calib_status",):
            tag = getattr(self, attr, None)
            if tag and dpg.does_item_exist(tag):
                dpg.set_value(tag, text)
                dpg.configure_item(tag, color=text_color)

    def run_azimuth_calibration(self, sender=None, app_data=None):
        """Вычислить и применить погрешность азимута."""
        try:
            # Синхронизировать значения из полей
            if hasattr(self, 'tag_az_calib_real') and self.tag_az_calib_real:
                self.val_az_calib_real = dpg.get_value(self.tag_az_calib_real)
            if hasattr(self, 'tag_az_calib_measured') and self.tag_az_calib_measured:
                self.val_az_calib_measured = dpg.get_value(self.tag_az_calib_measured)

            real_str = self.val_az_calib_real.replace(",", ".").strip()
            meas_str = self.val_az_calib_measured.replace(",", ".").strip()

            if not real_str or not meas_str:
                self._update_az_calib_status(
                    "Заполните оба поля (реальный и замеренный азимут).",
                    COLOR_ERROR
                )
                return

            real_az = float(real_str)
            measured_az = float(meas_str)
            diff = (real_az - measured_az + 540) % 360 - 180
            offset = round(diff, 1)

            self.val_azimuth_offset = str(offset)
            self._push_values_to_ui()

            self._update_az_calib_status(
                f"[OK] Погрешность: {offset:+.1f}°  (Реальный: {real_az:.1f}° | Замер: {measured_az:.1f}°)",
                COLOR_SUCCESS
            )
        except ValueError:
            self._update_az_calib_status(
                "Ошибка: введите числовые значения!",
                COLOR_ERROR
            )

    def measure_cant(self, sender=None, app_data=None):
        self._sync_all_inputs()
        root = self._create_tk_root()
        overlay = tk.Toplevel(root)
        overlay.attributes("-fullscreen", True)
        overlay.attributes("-alpha", 0.3)
        overlay.attributes("-topmost", True)
        overlay.config(cursor="crosshair")
        overlay.bind("<Escape>", lambda e: (overlay.quit(), overlay.destroy()))

        lbl_info = tk.Label(
            overlay,
            text="Измерение завала:\nНажмите кнопку и проведите линию\nвдоль горизонта прицела слева направо.",
            fg="#F1C40F", bg="black",
            font=("Segoe UI", 24, "bold"), justify="left"
        )
        lbl_info.place(x=20, y=20)

        canvas = tk.Canvas(overlay, bg="black", highlightthickness=0)
        canvas.pack(fill="both", expand=True)
        click_count = 0
        points = []
        line_id = None

        def on_click(event):
            nonlocal click_count, points, line_id
            if click_count == 0:
                points.extend([event.x, event.y])
                click_count += 1
                line_id = canvas.create_line(event.x, event.y, event.x, event.y, fill="#F1C40F", width=2, dash=(4, 2))
            elif click_count == 1:
                points.extend([event.x, event.y])
                dx = points[2] - points[0]
                dy = points[3] - points[1]
                
                # Принудительно задаем направление слева направо (горизонталь)
                if dx < 0:
                    dx = -dx
                    dy = -dy
                    
                cant_angle = math.degrees(math.atan2(dy, dx))
                cant_angle = max(-90, min(90, cant_angle))
                self.val_cant = str(round(cant_angle, 1))
                self._push_values_to_ui()
                overlay.quit()
                overlay.destroy()

        def on_drag(event):
            if click_count == 1 and line_id is not None:
                canvas.coords(line_id, points[0], points[1], event.x, event.y)

        def on_release(event):
            if click_count == 1:
                dx = event.x - points[0]
                dy = event.y - points[1]
                if (dx**2 + dy**2) > 25:
                    on_click(event)

        canvas.bind("<Button-1>", on_click)
        canvas.bind("<Motion>", on_drag)
        canvas.bind("<ButtonRelease-1>", on_release)
        overlay.mainloop()

    def measure_ref_distance(self, sender=None, app_data=None):
        root = self._create_tk_root()
        overlay = tk.Toplevel(root)
        overlay.attributes("-fullscreen", True)
        overlay.attributes("-alpha", 0.3)
        overlay.attributes("-topmost", True)
        overlay.config(cursor="crosshair")
        overlay.bind("<Escape>", lambda e: (overlay.quit(), overlay.destroy()))

        lbl_info = tk.Label(
            overlay,
            text="Эталон 1км:\nПроведите линию длиной 1км на карте",
            fg="#2ECC71", bg="black",
            font=("Segoe UI", 24, "bold"), justify="left"
        )
        lbl_info.place(x=20, y=20)

        canvas = tk.Canvas(overlay, bg="black", highlightthickness=0)
        canvas.pack(fill="both", expand=True)
        click_count = 0
        points = []
        line_id = None

        def on_click(event):
            nonlocal click_count, points, line_id
            if click_count == 0:
                points.extend([event.x, event.y])
                click_count += 1
                line_id = canvas.create_line(event.x, event.y, event.x, event.y, fill="#2ECC71", width=2, dash=(4, 2))
            elif click_count == 1:
                points.extend([event.x, event.y])
                dx = points[2] - points[0]
                dy = points[3] - points[1]
                pixel_length = math.sqrt(dx**2 + dy**2)
                if pixel_length > 0:
                    self.reference_1km_pixels = pixel_length
                    overlay.quit()
                    overlay.destroy()

        def on_drag(event):
            if click_count == 1 and line_id is not None:
                canvas.coords(line_id, points[0], points[1], event.x, event.y)

        def on_release(event):
            if click_count == 1:
                dx = event.x - points[0]
                dy = event.y - points[1]
                if (dx**2 + dy**2) > 25:
                    on_click(event)

        canvas.bind("<Button-1>", on_click)
        canvas.bind("<Motion>", on_drag)
        canvas.bind("<ButtonRelease-1>", on_release)
        overlay.mainloop()

    def measure_target_distance(self, sender=None, app_data=None):
        if not hasattr(self, "reference_1km_pixels") or not self.reference_1km_pixels or self.reference_1km_pixels <= 0:
            return

        root = self._create_tk_root()
        overlay = tk.Toplevel(root)
        overlay.attributes("-fullscreen", True)
        overlay.attributes("-alpha", 0.3)
        overlay.attributes("-topmost", True)
        overlay.config(cursor="crosshair")
        overlay.bind("<Escape>", lambda e: (overlay.quit(), overlay.destroy()))

        lbl_info = tk.Label(
            overlay,
            text="Измерение дистанции:\nПроведите линию до цели",
            fg="#3498DB", bg="black",
            font=("Segoe UI", 24, "bold"), justify="left"
        )
        lbl_info.place(x=20, y=20)

        canvas = tk.Canvas(overlay, bg="black", highlightthickness=0)
        canvas.pack(fill="both", expand=True)
        click_count = 0
        points = []
        line_id = None

        def on_click(event):
            nonlocal click_count, points, line_id
            if click_count == 0:
                points.extend([event.x, event.y])
                click_count += 1
                line_id = canvas.create_line(event.x, event.y, event.x, event.y, fill="#3498DB", width=2, dash=(4, 2))
            elif click_count == 1:
                points.extend([event.x, event.y])
                dx = points[2] - points[0]
                dy = points[3] - points[1]
                pixel_length = math.sqrt(dx**2 + dy**2)
                real_dist_km = pixel_length / self.reference_1km_pixels
                real_dist_m = real_dist_km * 1000.0
                self.val_dist = str(int(round(real_dist_m)))
                self._push_values_to_ui()
                overlay.quit()
                overlay.destroy()

        def on_drag(event):
            if click_count == 1 and line_id is not None:
                canvas.coords(line_id, points[0], points[1], event.x, event.y)

        def on_release(event):
            if click_count == 1:
                dx = event.x - points[0]
                dy = event.y - points[1]
                if (dx**2 + dy**2) > 25:
                    on_click(event)

        canvas.bind("<Button-1>", on_click)
        canvas.bind("<Motion>", on_drag)
        canvas.bind("<ButtonRelease-1>", on_release)
        overlay.mainloop()
