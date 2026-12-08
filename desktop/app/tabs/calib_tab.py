import math

import dearpygui.dearpygui as dpg

from app.ballistics import safe_float, get_mrad_from_table
from app.constants import (COLOR_ACCENT, COLOR_BG, COLOR_BORDER, COLOR_CARD,
                           COLOR_TEXT, COLOR_TEXT_MUTED, COLOR_SUCCESS, COLOR_ERROR)
from app.i18n import tr, register_translatable
from app.widgets import add_tooltip


class CalibTabMixin:
    """Mixin-класс для вкладки 'Авто-Калибровка'."""

    def build_calib_tab(self):
        with dpg.child_window(border=True, no_scrollbar=True):
            # Загрузка цели и профиля
            with dpg.table(header_row=False, borders_innerH=False, borders_outerH=False, borders_innerV=False, borders_outerV=False):
                dpg.add_table_column(width_fixed=True, init_width_or_weight=240)
                dpg.add_table_column()
                
                with dpg.table_row():
                    with dpg.group():
                        dpg.add_spacer(height=2)
                        lbl = dpg.add_text("Загрузить цель для калибровки:", color=COLOR_TEXT_MUTED)
                    register_translatable(lbl, "Загрузить цель для калибровки:")
                    with dpg.group(horizontal=True):
                        self.tag_calib_target_dropdown = dpg.add_combo(
                            items=["Нет целей"],
                            default_value=self.val_selected_target,
                            width=250,
                            callback=self.load_specific_target
                        )
                        btn_load = dpg.add_button(label="Ввести", width=80, callback=self.load_specific_target)
                        register_translatable(btn_load, "Ввести")

            dpg.add_spacer(height=3)

            # Прокручиваемая область с основным контентом
            with dpg.child_window(border=False, auto_resize_y=True, no_scrollbar=True):
                # Профиль оружия
                with dpg.table(header_row=False, borders_innerH=False, borders_outerH=False, borders_innerV=False, borders_outerV=False):
                    dpg.add_table_column(width_fixed=True, init_width_or_weight=240)
                    dpg.add_table_column()
                    
                    with dpg.table_row():
                        with dpg.group():
                            dpg.add_spacer(height=2)
                            lbl = dpg.add_text("Калибруемый профиль:", color=COLOR_TEXT_MUTED)
                        register_translatable(lbl, "Калибруемый профиль:")
                        self.tag_calib_weapon_dropdown = dpg.add_combo(
                            items=list(self.profiles.keys()),
                            default_value=self.val_weapon,
                            width=250,
                            callback=self.on_rifle_weapon_change
                        )

                dpg.add_spacer(height=3)

                # Дистанция + Азимут
                with dpg.child_window(auto_resize_y=True, border=True, no_scrollbar=True):
                    with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                        dpg.add_table_column(width_fixed=True, init_width_or_weight=240)
                        dpg.add_table_column()

                        with dpg.table_row():
                            with dpg.group():
                                dpg.add_spacer(height=2)
                                lbl = dpg.add_text("Дистанция (м):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Дистанция (м):")
                            with dpg.group(horizontal=True):
                                self.tag_calib_dist = dpg.add_input_text(
                                    default_value=self.val_dist, width=250,
                                    decimal=True
                                )
                                btn_ref = dpg.add_button(label="1км", width=40, callback=self.measure_ref_distance)
                                add_tooltip(btn_ref, tr("Задать эталон 1 км на карте"))
                                btn_dist = dpg.add_button(label="Д", width=40, callback=self.measure_target_distance)
                                add_tooltip(btn_dist, tr("Измерить дистанцию"))

                        with dpg.table_row():
                            with dpg.group():
                                dpg.add_spacer(height=2)
                                lbl = dpg.add_text("Азимут (°):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Азимут (°):")
                            with dpg.group(horizontal=True):
                                self.tag_calib_azimuth = dpg.add_input_text(
                                    default_value=self.val_shoot_dir, width=250,
                                    decimal=True
                                )
                                btn_az = dpg.add_button(label="Измерить", width=80, callback=self.measure_azimuth)
                                register_translatable(btn_az, "Измерить")
                                add_tooltip(btn_az, tr("Измерение азимута"))

                dpg.add_spacer(height=3)

                # Топография (вкладки)
                with dpg.child_window(auto_resize_y=True, border=True, no_scrollbar=True):
                    with dpg.tab_bar(tag="calib_topo_tab_bar") as self.tag_calib_topo_tab_bar:
                        with dpg.tab(label="Дальномер"):
                            with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                                dpg.add_table_column(width_fixed=True, init_width_or_weight=240)
                                dpg.add_table_column()
                                
                                with dpg.table_row():
                                    with dpg.group():
                                        dpg.add_spacer(height=2)
                                        lbl = dpg.add_text("Перепад высоты (м):", color=COLOR_TEXT_MUTED)
                                        register_translatable(lbl, "Перепад высоты (м):")
                                    self.tag_calib_delta_h = dpg.add_input_text(
                                        default_value=self.val_delta_h, width=200,
                                        decimal=True
                                    )
                        with dpg.tab(label="По карте"):
                            with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                                dpg.add_table_column(width_fixed=True, init_width_or_weight=240)
                                dpg.add_table_column()
                                
                                with dpg.table_row():
                                    with dpg.group():
                                        dpg.add_spacer(height=2)
                                        lbl = dpg.add_text("Стрелок (м):", color=COLOR_TEXT_MUTED)
                                        register_translatable(lbl, "Стрелок (м):")
                                    self.tag_calib_shooter_h = dpg.add_input_text(
                                        default_value=self.val_shooter_h, width=250,
                                        decimal=True
                                    )
                                with dpg.table_row():
                                    with dpg.group():
                                        dpg.add_spacer(height=2)
                                        lbl = dpg.add_text("Цель (м):", color=COLOR_TEXT_MUTED)
                                        register_translatable(lbl, "Цель (м):")
                                    self.tag_calib_target_h = dpg.add_input_text(
                                        default_value=self.val_target_h, width=250,
                                        decimal=True
                                    )

                dpg.add_spacer(height=3)

                # Ветер (вкладки)
                with dpg.child_window(auto_resize_y=True, border=True, no_scrollbar=True):
                    with dpg.tab_bar(tag="calib_wind_tab_bar") as self.tag_calib_wind_tab_bar:
                        with dpg.tab(label="Метеостанция"):
                            with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                                dpg.add_table_column(width_fixed=True, init_width_or_weight=240)
                                dpg.add_table_column()
                                
                                with dpg.table_row():
                                    with dpg.group():
                                        dpg.add_spacer(height=2)
                                        lbl = dpg.add_text("Боковой (Cross):", color=COLOR_TEXT_MUTED)
                                        register_translatable(lbl, "Боковой (Cross):")
                                    with dpg.group(horizontal=True):
                                        self.tag_calib_kac_cross = dpg.add_input_text(
                                            default_value=self.val_kac_cross, width=120,
                                            decimal=True
                                        )
                                        dpg.add_combo(
                                            items=["<< Сносит ВЛЕВО", "Сносит ВПРАВО >>"],
                                            default_value=self.val_kac_cross_dir, width=200
                                        )
                                        
                                with dpg.table_row():
                                    with dpg.group():
                                        dpg.add_spacer(height=2)
                                        lbl = dpg.add_text("Прямой (Head):", color=COLOR_TEXT_MUTED)
                                        register_translatable(lbl, "Прямой (Head):")
                                    with dpg.group(horizontal=True):
                                        self.tag_calib_kac_head = dpg.add_input_text(
                                            default_value=self.val_kac_head, width=120,
                                            decimal=True
                                        )
                                        dpg.add_combo(
                                            items=["↑ Встречный (В лицо)", "↓ Попутный (В спину)"],
                                            default_value=self.val_kac_head_dir, width=200
                                        )

                        with dpg.tab(label="Вектор ветра"):
                            with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                                dpg.add_table_column(width_fixed=True, init_width_or_weight=240)
                                dpg.add_table_column()
                                
                                with dpg.table_row():
                                    with dpg.group():
                                        dpg.add_spacer(height=2)
                                        dpg.add_text("Скор. (м/с):", color=COLOR_TEXT_MUTED)
                                    self.tag_calib_wind_speed = dpg.add_input_text(
                                        default_value=self.val_wind_speed, width=250,
                                        decimal=True
                                    )
                                    
                                with dpg.table_row():
                                    with dpg.group():
                                        dpg.add_spacer(height=2)
                                        dpg.add_text("Откуда (°):", color=COLOR_TEXT_MUTED)
                                    self.tag_calib_wind_dir = dpg.add_input_text(
                                        default_value=self.val_wind_dir, width=250,
                                        decimal=True
                                    )

                        with dpg.tab(label="Боковой"):
                            with dpg.table(header_row=False, borders_innerH=False, borders_innerV=False, borders_outerH=False, borders_outerV=False):
                                dpg.add_table_column(width_fixed=True, init_width_or_weight=240)
                                dpg.add_table_column()
                                
                                with dpg.table_row():
                                    with dpg.group():
                                        dpg.add_spacer(height=2)
                                        dpg.add_text("Скорость сноса (м/с):", color=COLOR_TEXT_MUTED)
                                    self.tag_calib_crosswind = dpg.add_input_text(
                                        default_value=self.val_crosswind, width=250,
                                        decimal=True
                                    )
                                    
                                with dpg.table_row():
                                    with dpg.group():
                                        dpg.add_spacer(height=2)
                                        dpg.add_text("Откуда дует ветер:", color=COLOR_TEXT_MUTED)
                                    dpg.add_radio_button(
                                        items=["СЛЕВА →", "← СПРАВА"],
                                        default_value=self.val_cross_dir,
                                        horizontal=True
                                    )

                dpg.add_separator()

                # Замер отклонения пули
                with dpg.group(horizontal=True):
                    # Левая часть (Замеры)
                    with dpg.child_window(width=-280, border=False, auto_resize_y=True, no_scrollbar=True):
                        # Горизонталь
                        with dpg.child_window(border=True, auto_resize_y=True, no_scrollbar=True):
                            lbl = dpg.add_text("ПУЛЮ СДУЛО (Горизонталь)", color=COLOR_TEXT)
                            dpg.bind_item_font(lbl, self.fonts["label_bold"])
                            register_translatable(lbl, "ПУЛЮ СДУЛО (Горизонталь)")
                            with dpg.group(horizontal=True):
                                self.tag_cal_drift_dir = dpg.add_radio_button(
                                    items=["← ВЛЕВО", "ВПРАВО →"],
                                    default_value="ВПРАВО →",
                                    horizontal=True
                                )
                                dpg.add_spacer(width=10)
                                lbl = dpg.add_text("Значение (MRAD):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Значение (MRAD):")
                                self.tag_cal_actual_drift = dpg.add_input_text(
                                    default_value="2.4", width=60, decimal=True
                                )
                                
                        dpg.add_spacer(height=3)

                        # Вертикаль
                        with dpg.child_window(border=True, auto_resize_y=True, no_scrollbar=True):
                            lbl = dpg.add_text("ОТКЛОНЕНИЕ ПО ВЕРТИКАЛИ", color=COLOR_TEXT)
                            dpg.bind_item_font(lbl, self.fonts["label_bold"])
                            register_translatable(lbl, "ОТКЛОНЕНИЕ ПО ВЕРТИКАЛИ")
                            with dpg.group(horizontal=True):
                                self.tag_cal_vert_dir = dpg.add_radio_button(
                                    items=["↑ ВЫШЕ", "↓ НИЖЕ", "Не замерял"],
                                    default_value="Не замерял",
                                    horizontal=True
                                )
                                dpg.add_spacer(width=10)
                                lbl = dpg.add_text("Значение (MRAD):", color=COLOR_TEXT_MUTED)
                                register_translatable(lbl, "Значение (MRAD):")
                                self.tag_cal_actual_vert = dpg.add_input_text(
                                    default_value="0", width=60, decimal=True
                                )

                    # Правая часть (РЕЗУЛЬТАТЫ)
                    with dpg.child_window(width=280, border=False, auto_resize_y=True, no_scrollbar=True):
                        with dpg.child_window(border=True, auto_resize_y=True, no_scrollbar=True):
                            lbl = dpg.add_text("РЕЗУЛЬТАТЫ", color=(200, 200, 200))
                            dpg.bind_item_font(lbl, self.fonts["label_bold"])
                            register_translatable(lbl, "РЕЗУЛЬТАТЫ")
                            dpg.add_separator()
                            dpg.add_spacer(height=5)
                            
                            btn_save = dpg.add_button(
                                label="Сохранить",
                                width=-1, height=40,
                                callback=lambda: self.run_auto_calibration(save=True)
                            )
                            dpg.bind_item_font(btn_save, self.fonts["btn"])
                            register_translatable(btn_save, "Сохранить")

                            btn_check = dpg.add_button(
                                label="Только проверить",
                                width=-1, height=40,
                                callback=lambda: self.run_auto_calibration(save=False)
                            )
                            dpg.bind_item_font(btn_check, self.fonts["btn"])
                            register_translatable(btn_check, "Только проверить")
                            
                            dpg.add_spacer(height=5)
                            dpg.add_separator()
                            
                            self.tag_calib_status = dpg.add_text(
                                "Введите данные выстрела и нажмите одну из кнопок выше.",
                                color=COLOR_TEXT_MUTED, wrap=250
                            )
                            register_translatable(self.tag_calib_status, "Введите данные выстрела и нажмите одну из кнопок выше.")


    # ==================================================================
    #  ЛОГИКА КАЛИБРОВКИ
    # ==================================================================
    def _compute_calibration_data(self):
        """Вычисляет все данные для калибровки."""
        self._sync_all_inputs()
        profile_name = self.val_weapon
        if profile_name not in self.profiles:
            return None, "Профиль не найден!"
        p = self.profiles[profile_name]

        dist = float(self.val_dist.replace(",", "."))
        zero = 100.0
        if dist <= 0:
            return None, "Ошибка: Неверная дистанция!"

        # Перепад высоты
        active_topo = "Дальномер"
        if hasattr(self, 'tag_calib_topo_tab_bar') and self.tag_calib_topo_tab_bar:
            try:
                active = dpg.get_value(self.tag_calib_topo_tab_bar)
                if active:
                    active_topo = dpg.get_item_label(active) or "Дальномер"
            except Exception:
                pass

        if active_topo == "Дальномер" or active_topo == "Rangefinder":
            dh_str = self.val_delta_h.replace(",", ".")
            delta_h = float(dh_str) if dh_str else 0.0
        elif active_topo == "По карте" or active_topo == "By Map":
            sh = float(self.val_shooter_h.replace(",", ".") or "0")
            th = float(self.val_target_h.replace(",", ".") or "0")
            delta_h = th - sh
        else:
            delta_h = 0.0

        # Ветер
        active_wind = "Метеостанция"
        if hasattr(self, 'tag_calib_wind_tab_bar') and self.tag_calib_wind_tab_bar:
            try:
                active = dpg.get_value(self.tag_calib_wind_tab_bar)
                if active:
                    active_wind = dpg.get_item_label(active) or "Метеостанция"
            except Exception:
                pass

        headwind = 0.0
        crosswind = 0.0
        wind_speed_total = 0.0
        wind_angle_to_shot = 0.0

        if active_wind == "Вектор ветра" or active_wind == "Wind Vector":
            s_dir = safe_float(self.val_shoot_dir)
            w_spd = safe_float(self.val_wind_speed)
            w_dir = safe_float(self.val_wind_dir)
            rel_angle = (w_dir - s_dir) % 360
            crosswind = w_spd * math.sin(math.radians(rel_angle))
            headwind = w_spd * math.cos(math.radians(rel_angle))
            wind_speed_total = w_spd
            wind_angle_to_shot = rel_angle if rel_angle <= 180 else 360 - rel_angle
        elif active_wind == "Боковой" or active_wind == "Crosswind":
            cw_spd = safe_float(self.val_crosswind)
            crosswind = cw_spd if self.val_cross_dir == "← СПРАВА" else -cw_spd
            wind_speed_total = abs(cw_spd)
            wind_angle_to_shot = 90.0
        else:
            cw_str = self.val_kac_cross.replace(",", ".")
            hw_str = self.val_kac_head.replace(",", ".")
            cw_speed = abs(float(cw_str)) if cw_str else 0.0
            hw_speed = abs(float(hw_str)) if hw_str else 0.0
            crosswind = cw_speed if "<< Сносит ВЛЕВО" in self.val_kac_cross_dir else -cw_speed
            headwind = hw_speed if "Встречный" in self.val_kac_head_dir else -hw_speed
            wind_speed_total = math.sqrt(cw_speed ** 2 + hw_speed ** 2)
            if wind_speed_total > 0.01:
                wind_angle_to_shot = math.degrees(math.atan2(abs(crosswind), abs(headwind)))

        abs_crosswind = abs(crosswind)

        # Фактическое горизонтальное отклонение
        drift_val_str = dpg.get_value(self.tag_cal_actual_drift) if hasattr(self, 'tag_cal_actual_drift') else "0"
        abs_actual_drift = abs(float(drift_val_str.replace(",", ".")))

        # Баллистические параметры
        v0 = p.get("v0", 850.0)
        k_drag = p.get("k_drag", 0.2)
        k_aero = k_drag / 1000.0
        if k_aero < 0.000001:
            k_aero = 0.000001
        v0_eff = max(100, v0 - headwind)
        old_wind_factor = p.get("wind_factor", 1.0)

        time_of_flight = (math.exp(k_aero * dist) - 1) / (k_aero * v0_eff)

        # Расчёт нового wind_factor
        new_wind_factor = old_wind_factor
        base_drift_mrad = 0.0

        if abs_actual_drift > 0 and abs_crosswind > 0.01:
            base_drift_meters = crosswind * (time_of_flight - (dist / v0))
            base_drift_mrad = (base_drift_meters * 1000) / dist if dist > 0 else 0.0
            if abs(base_drift_mrad) > 0.001:
                new_wind_factor = abs_actual_drift / abs(base_drift_mrad)

        # Расчёт сноса
        if abs_crosswind > 0.01 and dist > 0:
            raw_drift_meters = crosswind * (time_of_flight - (dist / v0))
            old_drift_mrad = abs((raw_drift_meters * 1000) / dist * old_wind_factor)
            new_drift_mrad = abs((raw_drift_meters * 1000) / dist * new_wind_factor)
        else:
            old_drift_mrad = 0.0
            new_drift_mrad = 0.0

        # Диапазон погрешности
        reticle_precision = 0.1
        wf_low = new_wind_factor
        wf_high = new_wind_factor
        error_margin_meters = 0.0

        if abs_actual_drift > 0.01 and abs(base_drift_mrad) > 0.001:
            drift_low = max(0.01, abs_actual_drift - reticle_precision)
            drift_high = abs_actual_drift + reticle_precision
            wf_low = round(drift_low / abs(base_drift_mrad), 3)
            wf_high = round(drift_high / abs(base_drift_mrad), 3)
            error_margin_meters = reticle_precision * dist / 1000.0

        # Вертикальная диагностика
        vert_dir = dpg.get_value(self.tag_cal_vert_dir) if hasattr(self, 'tag_cal_vert_dir') else "Не замерял"
        vert_val_str = dpg.get_value(self.tag_cal_actual_vert) if hasattr(self, 'tag_cal_actual_vert') else "0"
        vert_val = abs(safe_float(vert_val_str))
        vert_diag_msg = ""

        if vert_dir != "Не замерял" and vert_val > 0:
            scope_table = p.get("scope_table", {})
            if scope_table:
                horiz_distance = math.sqrt(max(0, dist ** 2 - delta_h ** 2))
                cos_angle = horiz_distance / dist if dist > 0 else 1.0
                headwind_drop_modifier = (v0 / v0_eff) ** 2

                base_target_mrad = get_mrad_from_table(dist, scope_table)
                base_zero_mrad = get_mrad_from_table(zero, scope_table)
                expected_drop_mrad = (base_target_mrad - base_zero_mrad) * cos_angle * headwind_drop_modifier

                diff = abs(vert_val)
                if diff > 1.0:
                    vert_diag_msg = (
                        f"[!] Вертикальное отклонение {vert_val:.1f} MRAD — значительное!\n"
                        f"   Проверьте: правильна ли дистанция ({dist:.0f}м) и перепад ({delta_h:+.0f}м)?\n"
                        f"   Убедитесь, что прицел был пристрелян на эту дистанцию."
                    )
                elif diff > 0.3:
                    vert_diag_msg = (
                        f"[i] Небольшое вертикальное отклонение ({vert_val:.1f} MRAD).\n"
                        f"   Возможно: небольшая ошибка дистанции или перепада высот."
                    )
                else:
                    vert_diag_msg = f"[OK] Вертикальное отклонение минимальное ({vert_val:.1f} MRAD) — данные корректны."

        return {
            "profile_name": profile_name,
            "dist": dist,
            "delta_h": delta_h,
            "crosswind": crosswind,
            "abs_crosswind": abs_crosswind,
            "headwind": headwind,
            "wind_speed_total": wind_speed_total,
            "wind_angle_to_shot": wind_angle_to_shot,
            "time_of_flight": time_of_flight,
            "old_wind_factor": old_wind_factor,
            "new_wind_factor": round(new_wind_factor, 3),
            "old_drift_mrad": old_drift_mrad,
            "new_drift_mrad": new_drift_mrad,
            "abs_actual_drift": abs_actual_drift,
            "wf_low": wf_low,
            "wf_high": wf_high,
            "error_margin_meters": error_margin_meters,
            "vert_diag_msg": vert_diag_msg,
        }, None

    def run_auto_calibration(self, save=True):
        try:
            data, error = self._compute_calibration_data()
            if error:
                dpg.set_value(self.tag_calib_status, error)
                dpg.configure_item(self.tag_calib_status, color=COLOR_BORDER)
                return
            if data is None:
                return

            if data["abs_crosswind"] < 0.01:
                dpg.set_value(self.tag_calib_status,
                    "[X] Калибровка невозможна: боковой ветер = 0.\n"
                    "Нужен хоть какой-то боковой компонент ветра,\n"
                    "иначе пулю не сносит и считать нечего."
                )
                dpg.configure_item(self.tag_calib_status, color=COLOR_ERROR)
                return

            if data["abs_actual_drift"] < 0.01:
                dpg.set_value(self.tag_calib_status,
                    "[X] Введите замеренное отклонение пули (> 0 MRAD).\n"
                    "Если пуля попала точно в центр — ветровой множитель\n"
                    "должен быть очень малым, введите хотя бы 0.1."
                )
                dpg.configure_item(self.tag_calib_status, color=COLOR_ERROR)
                return

            lines = []
            lines.append("── АНАЛИЗ УСЛОВИЙ ──")
            lines.append(f"Дистанция: {data['dist']:.0f}м  |  Перепад: {data['delta_h']:+.0f}м")
            lines.append(
                f"Боковой ветер: {data['abs_crosswind']:.1f} м/с  |  "
                f"Встр./Поп.: {data['headwind']:+.1f} м/с"
            )
            if data["wind_speed_total"] > 0.01:
                lines.append(
                    f"Угол ветра к стрельбе: ~{data['wind_angle_to_shot']:.0f}°  |  "
                    f"Общая скорость: {data['wind_speed_total']:.1f} м/с"
                )
            lines.append(f"Время полёта: {data['time_of_flight']:.2f} сек")
            lines.append("")
            lines.append("── РЕЗУЛЬТАТ ──")
            lines.append(
                f"Текущий wind_factor: {data['old_wind_factor']:.3f}"
                f"  →  расчёт: {data['old_drift_mrad']:.2f} MRAD сноса"
            )
            lines.append(
                f"Новый wind_factor:   {data['new_wind_factor']:.3f}"
                f"  →  расчёт: {data['new_drift_mrad']:.2f} MRAD сноса"
            )
            lines.append(f"Вы замерили: {data['abs_actual_drift']:.2f} MRAD сноса")

            change_pct = 0
            if data["old_wind_factor"] > 0.001:
                change_pct = ((data["new_wind_factor"] - data["old_wind_factor"]) / data["old_wind_factor"]) * 100
            lines.append(f"Изменение: {change_pct:+.1f}%")
            lines.append("")
            lines.append("── ПОГРЕШНОСТЬ (±0.1 MRAD сетки) ──")
            lines.append(f"Диапазон wind_factor: {data['wf_low']:.3f} – {data['wf_high']:.3f}")
            lines.append(f"Ожидаемый промах: ±{data['error_margin_meters']:.2f} м на {data['dist']:.0f}м")

            if data['dist'] >= 400 and data['abs_crosswind'] >= 1.5:
                lines.append("[OK] Текущих данных достаточно для качественной настройки винтовки.")
            else:
                lines.append("[!] Текущих данных недостаточно для качественной настройки винтовки.")
                lines.append("   (рекомендуется боковой ветер ≥ 1.5 м/с и дистанция ≥ 400м)")

            if data["vert_diag_msg"]:
                lines.append("")
                lines.append("── ДИАГНОСТИКА ВЕРТИКАЛИ ──")
                lines.append(data["vert_diag_msg"])

            if save:
                profile_name = data["profile_name"]
                self.profiles[profile_name]["wind_factor"] = data["new_wind_factor"]
                self.save_profiles()
                if hasattr(self, 'val_edit_weapon') and self.val_edit_weapon == profile_name:
                    self.load_profile_into_editor(profile_name)
                self.render_existing_logs()
                lines.append("")
                lines.append(
                    f"[OK] Сохранено для '{profile_name}': "
                    f"wind_factor = {data['new_wind_factor']:.3f}"
                )
                result_color = COLOR_SUCCESS
            else:
                lines.append("")
                lines.append(
                    "[i] Режим проверки — множитель НЕ сохранён.\n"
                    "   Нажмите 'Вычислить и Сохранить' для применения."
                )
                result_color = COLOR_TEXT

            dpg.set_value(self.tag_calib_status, "\n".join(lines))
            dpg.configure_item(self.tag_calib_status, color=result_color)

        except ValueError:
            dpg.set_value(self.tag_calib_status, "Ошибка: В полях должны быть только цифры!")
            dpg.configure_item(self.tag_calib_status, color=COLOR_BORDER)
