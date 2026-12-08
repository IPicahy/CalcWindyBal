import math

import dearpygui.dearpygui as dpg

from app.ballistics import safe_float, get_mrad_from_table
from app.constants import (COLOR_ACCENT, COLOR_BG, COLOR_BORDER, COLOR_CARD,
                           COLOR_TEXT, COLOR_TEXT_MUTED, COLOR_ROW_ALT, COLOR_SUCCESS)
from app.i18n import tr, register_translatable
from app.widgets import add_tooltip


class CalcTabMixin:
    def build_calc_tab(self):
        """Построить вкладку 'Снайпер'."""
        # Профиль оружия + Единицы
        with dpg.group(horizontal=True):
            lbl = dpg.add_text("Профиль оружия:", color=COLOR_TEXT_MUTED)
            dpg.bind_item_font(lbl, self.fonts["label_bold"])
            register_translatable(lbl, "Профиль оружия:")
            self.tag_weapon_dropdown = dpg.add_combo(
                items=list(self.profiles.keys()),
                default_value=self.val_weapon,
                width=250,
                callback=self.on_rifle_weapon_change
            )
            dpg.add_spacer(width=20)
            lbl_unit = dpg.add_text("Единицы:", color=COLOR_TEXT_MUTED)
            dpg.bind_item_font(lbl_unit, self.fonts["label_bold"])
            register_translatable(lbl_unit, "Единицы:")
            self.tag_unit_type_radio = dpg.add_radio_button(
                items=["MRAD", "MOA"],
                default_value=self.val_unit_type,
                horizontal=True,
                callback=self._on_unit_type_change
            )

        dpg.add_spacer(height=5)

        # Дистанция + Азимут + Погрешность + Завал
        with dpg.child_window(auto_resize_y=True, border=True, no_scrollbar=True):
            with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                dpg.add_table_column(width_fixed=True, init_width_or_weight=170)
                dpg.add_table_column()

                # Дистанция
                with dpg.table_row():
                    with dpg.group():
                        dpg.add_spacer(height=2)
                        lbl = dpg.add_text("Дистанция (м):", color=COLOR_TEXT_MUTED)
                        dpg.bind_item_font(lbl, self.fonts["label_bold"])
                        register_translatable(lbl, "Дистанция (м):")
                    
                    with dpg.group(horizontal=True):
                        self.tag_dist_entry = dpg.add_input_text(
                            default_value=self.val_dist, width=250,
                            decimal=True
                        )
                        btn_ref = dpg.add_button(label="1км", width=40, callback=self.measure_ref_distance)
                        register_translatable(btn_ref, "1км")
                        add_tooltip(btn_ref, tr("Измерить эталон (1 км)\nНарисуйте линию на карте длиной 1 км"))
                        btn_dist = dpg.add_button(label="Д", width=40, callback=self.measure_target_distance)
                        add_tooltip(btn_dist, tr("Измерить дистанцию на карте"))

                # Азимут
                with dpg.table_row():
                    with dpg.group():
                        dpg.add_spacer(height=2)
                        lbl = dpg.add_text("Азимут на цель (°):", color=COLOR_TEXT_MUTED)
                        dpg.bind_item_font(lbl, self.fonts["label_bold"])
                        register_translatable(lbl, "Азимут на цель (°):")
                    
                    with dpg.group(horizontal=True):
                        self.tag_azimuth_entry = dpg.add_input_text(
                            default_value=self.val_shoot_dir, width=250,
                            decimal=True
                        )
                        btn_az = dpg.add_button(label="Измерить", width=80, callback=self.measure_azimuth)
                        register_translatable(btn_az, "Измерить")
                        add_tooltip(btn_az, tr("Измерение азимута"))

                # Визуальный дальномер
                with dpg.table_row():
                    with dpg.group():
                        dpg.add_spacer(height=2)
                        lbl_vis = dpg.add_text("Визуальный дальномер:", color=COLOR_TEXT_MUTED)
                        dpg.bind_item_font(lbl_vis, self.fonts["label_bold"])
                        register_translatable(lbl_vis, "Визуальный дальномер:")
                    
                    with dpg.group(horizontal=True):
                        lbl_h = dpg.add_text("Высота(м):", color=COLOR_TEXT_MUTED)
                        register_translatable(lbl_h, "Высота(м):")
                        self.tag_visual_h_entry = dpg.add_input_text(
                            default_value="1.7", width=60,
                            decimal=True, callback=self.on_visual_range_change
                        )
                        dpg.add_spacer(width=5)
                        lbl_mrad = dpg.add_text("MRAD:", color=COLOR_TEXT_MUTED)
                        register_translatable(lbl_mrad, "MRAD:")
                        self.tag_visual_mrad_entry = dpg.add_input_text(
                            default_value="", width=60,
                            decimal=True, callback=self.on_visual_range_change
                        )

                # Погрешность
                with dpg.table_row():
                    with dpg.group():
                        dpg.add_spacer(height=2)
                        lbl_off = dpg.add_text("Погрешность (°):", color=COLOR_TEXT_MUTED)
                        dpg.bind_item_font(lbl_off, self.fonts["label_bold"])
                        register_translatable(lbl_off, "Погрешность (°):")
                        add_tooltip(lbl_off, tr("Учитывается только при замере\nазимута по карте (линейкой)."))
                    
                    with dpg.group(horizontal=True):
                        self.tag_offset_entry = dpg.add_input_text(
                            default_value=self.val_azimuth_offset, width=250,
                            decimal=True
                        )

                # Завал
                with dpg.table_row():
                    with dpg.group():
                        dpg.add_spacer(height=2)
                        lbl = dpg.add_text("Завал (°):", color=COLOR_TEXT_MUTED)
                        dpg.bind_item_font(lbl, self.fonts["label_bold"])
                        register_translatable(lbl, "Завал (°):")
                    
                    with dpg.group(horizontal=True):
                        self.tag_cant_entry = dpg.add_input_text(
                            default_value=self.val_cant, width=250,
                            decimal=True, callback=self.on_cant_change
                        )
                        btn_cant = dpg.add_button(label="Измерить", width=80, callback=self.measure_cant)
                        register_translatable(btn_cant, "Измерить")
                        add_tooltip(btn_cant, tr("Измерение завала:\nПроведите линию вдоль горизонта\nприцела слева направо."))

        dpg.add_spacer(height=3)

        # Калибровка азимута
        with dpg.child_window(auto_resize_y=True, border=True, no_scrollbar=True):
            with dpg.group(horizontal=True):
                lbl = dpg.add_text("Калибровка азимута", color=COLOR_TEXT)
                dpg.bind_item_font(lbl, self.fonts["label_bold"])
                register_translatable(lbl, "Калибровка азимута")

                lbl_r = dpg.add_text("Реальный°:", color=COLOR_TEXT_MUTED)
                dpg.bind_item_font(lbl_r, self.fonts["small"])
                register_translatable(lbl_r, "Реальный°:")
                self.tag_az_calib_real = dpg.add_input_text(
                    default_value=self.val_az_calib_real, width=65,
                    decimal=True, hint="270"
                )

                lbl_m = dpg.add_text("Замер°:", color=COLOR_TEXT_MUTED)
                dpg.bind_item_font(lbl_m, self.fonts["small"])
                register_translatable(lbl_m, "Замер°:")
                self.tag_az_calib_measured = dpg.add_input_text(
                    default_value=self.val_az_calib_measured, width=65,
                    decimal=True, hint="Замер"
                )

                btn_meas = dpg.add_button(label="Измерить", width=70, callback=self.measure_azimuth_for_calib)
                register_translatable(btn_meas, "Измерить")
                add_tooltip(btn_meas, tr("Замерить азимут по карте для калибровки"))

                btn_apply = dpg.add_button(label="Применить", width=80, callback=self.run_azimuth_calibration)
                register_translatable(btn_apply, "Применить")

            self.tag_calc_az_calib_status = dpg.add_text(
                "Введите известный азимут и замерьте по карте — система вычислит погрешность.",
                color=COLOR_TEXT_MUTED
            )
            dpg.bind_item_font(self.tag_calc_az_calib_status, self.fonts["small"])

        dpg.add_spacer(height=3)

        # Топография (вкладки)
        with dpg.child_window(auto_resize_y=True, border=True, no_scrollbar=True):
            with dpg.tab_bar(tag="calc_topo_tab_bar") as self.tag_topo_tab_bar:
                with dpg.tab(label="Дальномер"):
                    with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                        dpg.add_table_column(width_fixed=True, init_width_or_weight=260)
                        dpg.add_table_column()
                        with dpg.table_row():
                            with dpg.group():
                                dpg.add_spacer(height=2)
                                lbl = dpg.add_text("Перепад высоты (м, - ниже / + выше):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Перепад высоты (м, - ниже / + выше):")
                            self.tag_delta_h_entry = dpg.add_input_text(
                                default_value=self.val_delta_h, width=200,
                                decimal=True
                            )

                with dpg.tab(label="По карте"):
                    with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                        dpg.add_table_column(width_fixed=True, init_width_or_weight=170)
                        dpg.add_table_column()
                        
                        with dpg.table_row():
                            with dpg.group():
                                dpg.add_spacer(height=2)
                                lbl = dpg.add_text("Стрелок (м):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Стрелок (м):")
                            self.tag_shooter_h_entry = dpg.add_input_text(
                                default_value=self.val_shooter_h, width=250,
                                decimal=True
                            )
                            
                        with dpg.table_row():
                            with dpg.group():
                                dpg.add_spacer(height=2)
                                lbl = dpg.add_text("Цель (м):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Цель (м):")
                            self.tag_target_h_entry = dpg.add_input_text(
                                default_value=self.val_target_h, width=250,
                                decimal=True
                            )

        dpg.add_spacer(height=3)

        # Ветер (вкладки)
        with dpg.child_window(auto_resize_y=True, border=True, no_scrollbar=True):
            with dpg.tab_bar(tag="calc_wind_tab_bar") as self.tag_wind_tab_bar:
                with dpg.tab(label="Метеостанция", tag="calc_wind_meteo"):
                    with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                        dpg.add_table_column(width_fixed=True, init_width_or_weight=230)
                        dpg.add_table_column()
                        
                        with dpg.table_row():
                            with dpg.group():
                                dpg.add_spacer(height=2)
                                lbl = dpg.add_text("Скорость ветра (м/с):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Скорость ветра (м/с):")
                            self.tag_wind_speed = dpg.add_input_text(
                                default_value=self.val_wind_speed, width=250,
                                decimal=True, callback=self.on_wind_change
                            )
                            
                        with dpg.table_row():
                            with dpg.group():
                                dpg.add_spacer(height=2)
                                lbl = dpg.add_text("Направление ветра (ОТКУДА, °):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Направление ветра (ОТКУДА, °):")
                            self.tag_wind_dir = dpg.add_input_text(
                                default_value=self.val_wind_dir, width=250,
                                decimal=True, callback=self.on_wind_change
                            )

                with dpg.tab(label="Вектор ветра", tag="calc_wind_vector"):
                    with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                        dpg.add_table_column(width_fixed=True, init_width_or_weight=170)
                        dpg.add_table_column()
                        
                        with dpg.table_row():
                            with dpg.group():
                                dpg.add_spacer(height=2)
                                lbl = dpg.add_text("Боковой (Cross):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Боковой (Cross):")
                            with dpg.group(horizontal=True):
                                self.tag_kac_cross = dpg.add_input_text(
                                    default_value=self.val_kac_cross, width=120,
                                    decimal=True, callback=self.on_wind_change
                                )
                                self.tag_kac_cross_dir = dpg.add_combo(
                                    items=["<< Сносит ВЛЕВО", "Сносит ВПРАВО >>"],
                                    default_value=self.val_kac_cross_dir, width=200,
                                    callback=self.on_wind_change
                                )
                                
                        with dpg.table_row():
                            with dpg.group():
                                dpg.add_spacer(height=2)
                                lbl = dpg.add_text("Прямой (Head):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Прямой (Head):")
                            with dpg.group(horizontal=True):
                                self.tag_kac_head = dpg.add_input_text(
                                    default_value=self.val_kac_head, width=120,
                                    decimal=True, callback=self.on_wind_change
                                )
                                self.tag_kac_head_dir = dpg.add_combo(
                                    items=["↑ Встречный (В лицо)", "↓ Попутный (В спину)"],
                                    default_value=self.val_kac_head_dir, width=200,
                                    callback=self.on_wind_change
                                )

                with dpg.tab(label="Боковой", tag="calc_wind_cross"):
                    with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                        dpg.add_table_column(width_fixed=True, init_width_or_weight=170)
                        dpg.add_table_column()
                        
                        with dpg.table_row():
                            with dpg.group():
                                dpg.add_spacer(height=2)
                                lbl = dpg.add_text("Скорость сноса (м/с):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Скорость сноса (м/с):")
                            self.tag_crosswind = dpg.add_input_text(
                                default_value=self.val_crosswind, width=250,
                                decimal=True, callback=self.on_wind_change
                            )
                            
                        with dpg.table_row():
                            with dpg.group():
                                dpg.add_spacer(height=2)
                                lbl = dpg.add_text("Откуда дует ветер:", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Откуда дует ветер:")
                            self.tag_cross_dir_radio = dpg.add_radio_button(
                                items=["СЛЕВА →", "← СПРАВА"],
                                default_value=self.val_cross_dir,
                                horizontal=True,
                                callback=self.on_wind_change
                            )

        dpg.add_spacer(height=3)

        with dpg.group(horizontal=True):
            with dpg.child_window(width=-250, border=False, auto_resize_y=True, no_scrollbar=True):
                # Пометка
                with dpg.group(horizontal=True):
                    lbl = dpg.add_text("Пометка:", color=COLOR_TEXT_MUTED)
                    register_translatable(lbl, "Пометка:")
                    self.tag_desc_entry = dpg.add_input_text(
                        default_value=self.val_target_desc, width=-1,
                        hint="Например: 'Вражеский лагерь'"
                    )

                dpg.add_spacer(height=3)

                # Выбор цели
                with dpg.group(horizontal=True):
                    lbl = dpg.add_text("Выбор цели:", color=COLOR_TEXT_MUTED)
                    register_translatable(lbl, "Выбор цели:")
                    self.tag_target_dropdown = dpg.add_combo(
                        items=["Нет целей"],
                        default_value=self.val_selected_target,
                        width=250,
                        callback=self.load_specific_target
                    )
                    btn_load = dpg.add_button(label="Ввести", width=80, callback=self.load_specific_target)
                    register_translatable(btn_load, "Ввести")
                    btn_overwrite = dpg.add_button(label="Перезаписать", width=110, callback=self.update_specific_target)
                    register_translatable(btn_overwrite, "Перезаписать")
                    btn_del = dpg.add_button(label="Удалить", width=80, callback=self.delete_specific_target)
                    register_translatable(btn_del, "Удалить")

                dpg.add_spacer(height=5)

            with dpg.child_window(width=240, border=False, auto_resize_y=True, no_scrollbar=True):
                with dpg.child_window(auto_resize_y=True, border=True, no_scrollbar=True):
                    lbl = dpg.add_text("РЕЗУЛЬТАТЫ", color=(200, 200, 200))
                    dpg.bind_item_font(lbl, self.fonts["label_bold"])
                    register_translatable(lbl, "РЕЗУЛЬТАТЫ")
                    dpg.add_separator()
                    dpg.add_spacer(height=10)
                    btn_calc = dpg.add_button(label="Рассчитать вынос", width=-1, height=60, callback=self.calculate_rifle)
                    dpg.bind_item_font(btn_calc, self.fonts["btn"])
                    register_translatable(btn_calc, "Рассчитать вынос")
                    dpg.add_spacer(height=10)
                    btn_table = dpg.add_button(label="Таблица", width=-1, height=40, callback=self.show_ballistic_table)
                    dpg.bind_item_font(btn_table, self.fonts["btn"])
                    register_translatable(btn_table, "Таблица")

    def show_ballistic_table(self, sender=None, app_data=None):
        """Показать таблицу поправок в отдельном окне."""
        self._sync_all_inputs()
        profile_name = self.val_weapon
        if profile_name not in self.profiles:
            return
        p = self.profiles[profile_name]
        
        # Подготавливаем данные для отдельного процесса
        import json
        import subprocess
        import sys
        import os
        import tempfile
        from app.i18n import CURRENT_LANG
        
        data = {
            "profile_name": profile_name,
            "v0": p.get("v0", 850.0),
            "k_drag": p.get("k_drag", 0.2),
            "wind_factor": p.get("wind_factor", 1.0),
            "scope_table": p.get("scope_table", {}),
            "azimuth": self.val_shoot_dir,
            "wind_speed": self.val_wind_speed,
            "wind_dir": self.val_wind_dir,
            "language": CURRENT_LANG,
            "unit_type": self.val_unit_type
        }
        
        fd, temp_path = tempfile.mkstemp(suffix=".json")
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False)

        if getattr(sys, 'frozen', False):
            # Упакованный exe — table_viewer лежит рядом как отдельный exe
            viewer_exe = os.path.join(os.path.dirname(sys.executable), "TableViewer.exe")
            subprocess.Popen([viewer_exe, temp_path])
        else:
            # Запуск из исходников
            script_path = os.path.join(os.path.dirname(__file__), "..", "table_viewer.py")
            subprocess.Popen([sys.executable, script_path, temp_path])

