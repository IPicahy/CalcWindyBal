import json
import threading

import dearpygui.dearpygui as dpg

from app.ballistics import extrapolate_smooth
from app.constants import (COLOR_ACCENT, COLOR_BG, COLOR_BORDER, COLOR_CARD,
                           COLOR_TEXT, COLOR_TEXT_MUTED, CREATE_NEW_STR,
                           COLOR_SUCCESS, COLOR_DELETE_CONFIRM)
from app.i18n import tr, register_translatable
from app.widgets import add_tooltip


class EditorTabMixin:
    """Mixin-класс для вкладки 'Редактор оружия'."""

    def build_editor_tab(self):
        with dpg.child_window(border=True, no_scrollbar=True):
            # Выбор профиля
            with dpg.group(horizontal=True):
                lbl = dpg.add_text("Выберите профиль:", color=COLOR_TEXT_MUTED)
                dpg.bind_item_font(lbl, self.fonts["label_bold"])
                register_translatable(lbl, "Выберите профиль:")

                initial_weapon = list(self.profiles.keys())[0] if self.profiles else ""
                self.val_edit_weapon = initial_weapon
                editor_list = list(self.profiles.keys()) + [CREATE_NEW_STR]
                self.tag_edit_weapon_dropdown = dpg.add_combo(
                    items=editor_list,
                    default_value=initial_weapon,
                    width=-1,
                    callback=self._on_editor_weapon_change
                )

            dpg.add_separator()

            # Основные параметры + таблица (прокручиваемая область)
            with dpg.child_window(border=False, height=-100):
                with dpg.group(horizontal=True):
                    # Левая часть — основные параметры
                    with dpg.child_window(width=420, border=False):
                        with dpg.table(header_row=False, borders_innerH=False, borders_outerH=False, borders_innerV=False, borders_outerV=False, policy=dpg.mvTable_SizingFixedFit):
                            dpg.add_table_column()
                            dpg.add_table_column()
                            # Название
                            self._add_editor_row(
                                "Название оружия:", "tag_ed_name",
                                "Название профиля, которое будет отображаться\nв выпадающем списке калькулятора.",
                                width=250
                            )
                            # v0
                            self._add_editor_row(
                                "v0 (Скорость, м/с):", "tag_ed_v0",
                                "Скорость пули. Влияет на время полета и\nавтоматический расчет падения."
                            )
                            # k_drag
                            self._add_editor_row(
                                "k_drag (Сопротивление):", "tag_ed_drag",
                                "Сопротивление воздуха. Чем меньше число, тем прямее пуля."
                            )
                            # wind_factor
                            self._add_editor_row(
                                "wind_factor (Ветер):", "tag_ed_wind",
                                "Множитель восприимчивости пули к боковому ветру."
                            )

                    # Правая часть — таблица поправок
                    with dpg.child_window(border=False):
                        with dpg.group(horizontal=True):
                            lbl = dpg.add_text("Таблица поправок прицела (MRAD)", color=COLOR_TEXT_MUTED)
                            dpg.bind_item_font(lbl, self.fonts["label_bold"])
                            register_translatable(lbl, "Таблица поправок прицела (MRAD)")

                            btn_help = dpg.add_button(label="?", width=26)
                            add_tooltip(btn_help, tr(
                                "Физическое падение пули (Drop) в MRAD.\n"
                                "Калькулятору нужны эти данные, чтобы точно знать,\n"
                                "насколько проседает пуля, и рассчитать идеальную\n"
                                "вертикальную поправку прицела для вашей цели."
                            ))

                        self.scope_vars = {}

                        with dpg.table(header_row=False, borders_innerH=False, borders_outerH=False, borders_innerV=False, borders_outerV=False, policy=dpg.mvTable_SizingFixedFit):
                            dpg.add_table_column()
                            dpg.add_table_column()
                            dpg.add_table_column(width_fixed=True, init_width_or_weight=20)
                            dpg.add_table_column()
                            dpg.add_table_column()

                            for d_left, d_right in zip(range(100, 1100, 100), range(1100, 2100, 100)):
                                with dpg.table_row():
                                    dpg.add_text(f"{d_left}м:", color=COLOR_TEXT)
                                    tag_l = dpg.add_input_text(
                                        width=60, decimal=True,
                                        callback=self._on_scope_change
                                    )
                                    self.scope_vars[str(d_left)] = tag_l

                                    dpg.add_spacer(width=15)

                                    dpg.add_text(f"{d_right}м:", color=COLOR_TEXT)
                                    tag_r = dpg.add_input_text(
                                        width=60, decimal=True,
                                        callback=self._on_scope_change
                                    )
                                    self.scope_vars[str(d_right)] = tag_r

            dpg.add_separator()

            # Кнопки — прикреплены к нижней части окна
            with dpg.group(horizontal=True):
                btn_save = dpg.add_button(
                    label="Сохранить профиль", height=40,
                    callback=self.save_current_profile
                )
                dpg.bind_item_font(btn_save, self.fonts["btn"])
                register_translatable(btn_save, "Сохранить профиль")

                self.tag_btn_copy_profile = dpg.add_button(
                    label="Копировать", height=40,
                    callback=self.copy_current_profile
                )
                dpg.bind_item_font(self.tag_btn_copy_profile, self.fonts["btn"])
                register_translatable(self.tag_btn_copy_profile, "Копировать")

                self.tag_btn_paste_profile = dpg.add_button(
                    label="Вставить профиль", height=40,
                    callback=self.paste_profile_from_clipboard
                )
                dpg.bind_item_font(self.tag_btn_paste_profile, self.fonts["btn"])
                register_translatable(self.tag_btn_paste_profile, "Вставить профиль")

                self.tag_btn_delete = dpg.add_button(
                    label="Удалить профиль", height=40,
                    callback=self.confirm_delete_profile
                )
                dpg.bind_item_font(self.tag_btn_delete, self.fonts["btn"])
                register_translatable(self.tag_btn_delete, "Удалить профиль")

            self.delete_confirm_state = False

            # Статус
            self.tag_edit_status = dpg.add_text(
                "Оставьте поля дистанции пустыми для авто-расчета падения пули.",
                color=COLOR_TEXT_MUTED
            )
            register_translatable(self.tag_edit_status, "Оставьте поля дистанции пустыми для авто-расчета падения пули.")

        # Загрузить начальный профиль
        if initial_weapon:
            self.load_profile_into_editor(initial_weapon)

    def _add_editor_row(self, label_text, attr_name, tooltip_text, width=110):
        """Добавить строку редактора: метка + поле ввода + подсказка."""
        with dpg.table_row():
            lbl = dpg.add_text(label_text, color=COLOR_TEXT)
            dpg.bind_item_font(lbl, self.fonts["label"])
            register_translatable(lbl, label_text)

            with dpg.group(horizontal=True):
                tag = dpg.add_input_text(width=width, callback=self._on_param_change)
                setattr(self, attr_name, tag)

                btn = dpg.add_button(label="?", width=26)
                add_tooltip(btn, tr(tooltip_text))

    def _on_editor_weapon_change(self, sender, app_data):
        self.val_edit_weapon = app_data
        self.load_profile_into_editor(app_data)

    def _on_param_change(self, sender=None, app_data=None):
        """Автосохранение с debounce при изменении параметров."""
        if getattr(self, "_is_loading_profile", False):
            return
        self._schedule_auto_apply()

    def _on_scope_change(self, sender=None, app_data=None):
        """Автосохранение с debounce при изменении таблицы поправок."""
        if getattr(self, "_is_loading_profile", False):
            return
        self._schedule_auto_apply()

    def _schedule_auto_apply(self):
        timer = getattr(self, "_auto_apply_timer", None)
        if timer is not None:
            try:
                timer.cancel()
            except Exception:
                pass
        new_timer = threading.Timer(0.25, self.auto_apply_profile_changes)
        new_timer.daemon = True
        self._auto_apply_timer = new_timer
        new_timer.start()

    def load_profile_into_editor(self, profile_name):
        self._is_loading_profile = True
        try:
            if profile_name == CREATE_NEW_STR:
                dpg.set_value(self.tag_ed_name, "Новая Винтовка")
                dpg.set_value(self.tag_ed_v0, "850.0")
                dpg.set_value(self.tag_ed_drag, "0.20")
                dpg.set_value(self.tag_ed_wind, "1.0")
                for tag in self.scope_vars.values():
                    dpg.set_value(tag, "")
                dpg.set_value(self.tag_edit_status, tr("Настройте параметры и сохраните профиль."))
                dpg.configure_item(self.tag_edit_status, color=COLOR_TEXT_MUTED)
                self.reset_delete_button()
                return

            if profile_name not in self.profiles:
                return
            data = self.profiles[profile_name]
            dpg.set_value(self.tag_ed_name, profile_name)

            v0 = float(data.get("v0", 850.0))
            k_drag = float(data.get("k_drag", 0.20))
            dpg.set_value(self.tag_ed_v0, str(v0))
            dpg.set_value(self.tag_ed_drag, str(k_drag))
            dpg.set_value(self.tag_ed_wind, str(data.get("wind_factor", 1.0)))

            st = data.get("scope_table", {})
            st_int = {}
            for k, v in st.items():
                if str(k).isdigit():
                    st_int[int(k)] = float(v)

            full_st = extrapolate_smooth(st_int, v0, k_drag)

            for d in range(100, 2100, 100):
                tag = self.scope_vars.get(str(d))
                if tag:
                    dpg.set_value(tag, str(full_st.get(d, "")))

            msg = f"{tr('Профиль')} '{profile_name}' {tr('загружен. Пустые поля просчитаны.')}"
            dpg.set_value(self.tag_edit_status, msg)
            dpg.configure_item(self.tag_edit_status, color=COLOR_SUCCESS)
            self.reset_delete_button()
        finally:
            self._is_loading_profile = False

    def confirm_delete_profile(self, sender=None, app_data=None):
        if self.delete_confirm_state:
            self.delete_profile()
            self.reset_delete_button()
        else:
            self.delete_confirm_state = True
            dpg.configure_item(self.tag_btn_delete, label=tr("Точно удалить? (Нажми еще раз)"))
            # Красная тема
            if not hasattr(self, '_delete_confirm_theme'):
                with dpg.theme() as self._delete_confirm_theme:
                    with dpg.theme_component(dpg.mvButton):
                        dpg.add_theme_color(dpg.mvThemeCol_Button, COLOR_DELETE_CONFIRM)
                        dpg.add_theme_color(dpg.mvThemeCol_ButtonHovered, COLOR_DELETE_CONFIRM)
            dpg.bind_item_theme(self.tag_btn_delete, self._delete_confirm_theme)

            import threading
            self._delete_timer = threading.Timer(3.0, self.reset_delete_button)
            self._delete_timer.start()

    def reset_delete_button(self):
        self.delete_confirm_state = False
        dpg.configure_item(self.tag_btn_delete, label=tr("Удалить профиль"))
        dpg.bind_item_theme(self.tag_btn_delete, 0)  # Remove custom theme

    def auto_apply_profile_changes(self):
        if getattr(self, "_is_loading_profile", False):
            return

        name = self.val_edit_weapon
        if not name or name == CREATE_NEW_STR:
            return

        try:
            v0_val = float(dpg.get_value(self.tag_ed_v0).replace(",", "."))
            drag_val = float(dpg.get_value(self.tag_ed_drag).replace(",", "."))
            wind_val = float(dpg.get_value(self.tag_ed_wind).replace(",", "."))

            entered_st = {}
            for d in range(100, 2100, 100):
                tag = self.scope_vars.get(str(d))
                if tag:
                    val_str = dpg.get_value(tag).strip()
                    if val_str:
                        try:
                            entered_st[d] = float(val_str.replace(",", "."))
                        except ValueError:
                            pass

            full_table = extrapolate_smooth(entered_st, v0_val, drag_val)
            new_scope_table = {str(k): v for k, v in full_table.items()}

            profile_data = {
                "v0": v0_val,
                "k_drag": drag_val,
                "wind_factor": wind_val,
                "scope_table": new_scope_table,
            }

            if name in self.profiles:
                self.profiles[name] = profile_data
                self.save_profiles()
                self.render_existing_logs()

        except Exception:
            pass

    def save_current_profile(self, sender=None, app_data=None):
        old_name = self.val_edit_weapon
        new_name = dpg.get_value(self.tag_ed_name).strip()

        if not new_name or new_name == CREATE_NEW_STR:
            dpg.set_value(self.tag_edit_status, tr("Введите корректное имя профиля!"))
            dpg.configure_item(self.tag_edit_status, color=COLOR_TEXT)
            return

        try:
            v0_val = float(dpg.get_value(self.tag_ed_v0).replace(",", "."))
            drag_val = float(dpg.get_value(self.tag_ed_drag).replace(",", "."))
            wind_val = float(dpg.get_value(self.tag_ed_wind).replace(",", "."))

            entered_st = {}
            for d in range(100, 2100, 100):
                tag = self.scope_vars.get(str(d))
                if tag:
                    val_str = dpg.get_value(tag).strip()
                    if val_str:
                        entered_st[d] = float(val_str.replace(",", "."))

            full_table = extrapolate_smooth(entered_st, v0_val, drag_val)
            new_scope_table = {str(k): v for k, v in full_table.items()}

            for d in range(100, 2100, 100):
                tag = self.scope_vars.get(str(d))
                if tag:
                    dpg.set_value(tag, str(new_scope_table[str(d)]))

            profile_data = {
                "v0": v0_val,
                "k_drag": drag_val,
                "wind_factor": wind_val,
                "scope_table": new_scope_table,
            }

        except ValueError:
            dpg.set_value(self.tag_edit_status, tr("Ошибка: В полях должны быть только цифры!"))
            dpg.configure_item(self.tag_edit_status, color=COLOR_TEXT)
            return

        if old_name != new_name and old_name in self.profiles and old_name != CREATE_NEW_STR:
            del self.profiles[old_name]

        self.profiles[new_name] = profile_data
        self.save_profiles()
        self.refresh_dropdowns()
        self.render_existing_logs()
        self.val_edit_weapon = new_name
        dpg.set_value(self.tag_edit_weapon_dropdown, new_name)
        dpg.set_value(self.tag_edit_status, tr("Профиль сохранен! (Пустые поля просчитаны)"))
        dpg.configure_item(self.tag_edit_status, color=COLOR_TEXT)

    def delete_profile(self):
        name = self.val_edit_weapon
        if name == CREATE_NEW_STR:
            return
        if name in self.profiles:
            if len(self.profiles) <= 1:
                dpg.set_value(self.tag_edit_status, tr("Нельзя удалить последний профиль!"))
                dpg.configure_item(self.tag_edit_status, color=COLOR_TEXT)
                return
            del self.profiles[name]
            self.save_profiles()
            self.refresh_dropdowns()
            self.render_existing_logs()
            dpg.set_value(self.tag_edit_status, f"{tr('Профиль')} '{name}' удалён.")
            dpg.configure_item(self.tag_edit_status, color=COLOR_TEXT)

    def copy_current_profile(self, sender=None, app_data=None):
        name = self.val_edit_weapon
        if not name or name == CREATE_NEW_STR:
            dpg.set_value(self.tag_edit_status, tr("Сначала выберите профиль для копирования!"))
            dpg.configure_item(self.tag_edit_status, color=COLOR_TEXT)
            return

        if name in self.profiles:
            # Копируем профиль в буфер обмена как JSON
            export_data = {"name": name, "profile": self.profiles[name]}
            dpg.set_clipboard_text(json.dumps(export_data, ensure_ascii=False))

            dpg.configure_item(self.tag_btn_copy_profile, label=tr("Скопировано!"))
            dpg.set_value(self.tag_edit_status, f"{tr('Профиль')} '{name}' {tr('скопирован в буфер обмена.')}")
            dpg.configure_item(self.tag_edit_status, color=COLOR_SUCCESS)
            threading.Timer(2.0, lambda: dpg.configure_item(
                self.tag_btn_copy_profile, label=tr("Копировать")
            )).start()

    def paste_profile_from_clipboard(self, sender=None, app_data=None):
        """Вставить профиль из буфера обмена (JSON) с проверкой размеров и границ."""
        try:
            clipboard_data = dpg.get_clipboard_text()
            if not isinstance(clipboard_data, str) or len(clipboard_data) > 131072:
                raise ValueError("Размер данных в буфере обмена превышает 128 КБ")
            data = json.loads(clipboard_data)

            if not isinstance(data, dict) or "profile" not in data:
                raise ValueError("Неверный формат данных профиля")

            raw_name = str(data.get("name", "Импортированный профиль")).strip()[:100]
            name = raw_name if raw_name and raw_name != CREATE_NEW_STR else "Импортированный профиль"
            raw_profile = data["profile"]

            if not isinstance(raw_profile, dict) or "v0" not in raw_profile:
                raise ValueError("Профиль не содержит обязательных полей")

            v0_val = float(raw_profile.get("v0", 850.0))
            k_drag_val = float(raw_profile.get("k_drag", 0.2))
            wind_val = float(raw_profile.get("wind_factor", 1.0))
            if not (100.0 <= v0_val <= 3000.0):
                raise ValueError("Некорректное значение v0")
            if not (0.00001 <= k_drag_val <= 5.0):
                raise ValueError("Некорректное значение k_drag")
            if not (0.0 <= wind_val <= 20.0):
                raise ValueError("Некорректное значение wind_factor")

            clean_scope = {}
            raw_scope = raw_profile.get("scope_table", {})
            if isinstance(raw_scope, dict):
                for dk, mv in raw_scope.items():
                    if len(clean_scope) >= 100:
                        break
                    try:
                        d_int = int(float(dk))
                        m_float = float(mv)
                        if 50 <= d_int <= 5000 and -50.0 <= m_float <= 500.0:
                            clean_scope[str(d_int)] = round(m_float, 2)
                    except (TypeError, ValueError):
                        continue

            profile = {
                "v0": v0_val,
                "k_drag": k_drag_val,
                "wind_factor": wind_val,
                "scope_table": clean_scope,
            }

            # Уникальное имя
            new_name = name
            counter = 1
            while new_name in self.profiles:
                new_name = f"{name} ({counter})"
                counter += 1

            self.profiles[new_name] = profile
            self.save_profiles()
            self.refresh_dropdowns()
            self.render_existing_logs()

            self.val_edit_weapon = new_name
            if hasattr(self, 'tag_edit_weapon_dropdown') and self.tag_edit_weapon_dropdown:
                dpg.set_value(self.tag_edit_weapon_dropdown, new_name)
            self.load_profile_into_editor(new_name)

            dpg.configure_item(self.tag_btn_paste_profile, label=tr("Вставлено!"))
            dpg.set_value(self.tag_edit_status, f"{tr('Профиль')} '{new_name}' {tr('вставлен из буфера обмена.')}")
            dpg.configure_item(self.tag_edit_status, color=COLOR_SUCCESS)
            threading.Timer(2.0, lambda: dpg.configure_item(
                self.tag_btn_paste_profile, label=tr("Вставить профиль")
            )).start()

        except (json.JSONDecodeError, ValueError):
            dpg.configure_item(self.tag_btn_paste_profile, label=tr("Ошибка данных"))
            dpg.set_value(self.tag_edit_status, tr("Ошибка: В буфере обмена нет данных профиля."))
            dpg.configure_item(self.tag_edit_status, color=COLOR_TEXT)
            threading.Timer(2.0, lambda: dpg.configure_item(
                self.tag_btn_paste_profile, label=tr("Вставить профиль")
            )).start()
        except Exception:
            dpg.configure_item(self.tag_btn_paste_profile, label=tr("Ошибка"))
            threading.Timer(2.0, lambda: dpg.configure_item(
                self.tag_btn_paste_profile, label=tr("Вставить профиль")
            )).start()
