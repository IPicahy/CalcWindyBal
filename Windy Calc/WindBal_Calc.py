import customtkinter as ctk
import tkinter as tk
import math
import json
import os
import platform
import socket
import threading
from datetime import datetime

# Цветовая палитра
COLOR_BG = "#000000"
COLOR_CARD = "#0D0D0D"
COLOR_BORDER = "#4F4F4F"
COLOR_ACCENT = "#838383"
COLOR_TEXT_MUTED = "#9B9B9B"
COLOR_TEXT = "#EAECEE"
COLOR_HUD = "#2ECC71"  # Зеленый цвет для HUD стрелка

CREATE_NEW_STR = "[Создать новый профиль]"


# Класс всплывающих подсказок с таймером
class ToolTip:
    def __init__(self, widget, text, delay=500):
        self.widget = widget
        self.text = text
        self.delay = delay
        self.tw = None
        self.timer = None
        self.widget.bind("<Enter>", self.enter)
        self.widget.bind("<Leave>", self.leave)

    def enter(self, event=None):
        if self.timer:
            self.widget.after_cancel(self.timer)
            self.timer = None

        if not self.tw:
            # Спавним подсказку строго под виджетом, опираясь на его высоту,
            # чтобы она не перекрывала курсор мыши и саму кнопку (устраняет мерцание).
            x = self.widget.winfo_rootx() + 20
            y = self.widget.winfo_rooty() + self.widget.winfo_height() + 5

            self.tw = tk.Toplevel(self.widget)
            self.tw.wm_overrideredirect(True)
            self.tw.attributes("-topmost", True)
            self.tw.wm_geometry(f"+{x}+{y}")

            frame = ctk.CTkFrame(self.tw, corner_radius=0, border_width=2, border_color=COLOR_BORDER,
                                 fg_color=COLOR_CARD)
            frame.pack(fill="both", expand=True)

            label = ctk.CTkLabel(frame, text=self.text, justify='left', text_color=COLOR_TEXT, padx=15, pady=10,
                                 font=ctk.CTkFont(family="Segoe UI", size=13))
            label.pack()

    def leave(self, event=None):
        if self.delay > 0:
            self.timer = self.widget.after(self.delay, self.close)
        else:
            self.close()

    def close(self):
        if self.tw:
            self.tw.destroy()
            self.tw = None


# База профилей по умолчанию
DEFAULT_PROFILES = {
    "M40A5 (.308 Win / M61)": {
        "v0": 845.0,
        "k_drag": 0.22,
        "wind_factor": 1.752,
        "gravity_factor": 1.0,
        "scope_table": {
            "100": 0.0, "200": 0.2, "300": 0.6, "400": 1.1, "500": 2.0,
            "600": 3.0, "700": 4.0, "800": 5.3, "900": 6.6, "1000": 8.0, "1100": 9.9
        }
    },
    "M200 Intervention (.408 CheyTac)": {
        "v0": 915.0,
        "k_drag": 0.12,
        "wind_factor": 3.296,
        "gravity_factor": 1.0,
        "scope_table": {
            "100": 0.0, "200": 0.0, "300": 0.0, "400": 0.1, "500": 0.6,
            "600": 1.0, "700": 1.4, "800": 2.1, "900": 2.5, "1000": 3.2,
            "1100": 3.8, "1200": 4.2, "1300": 4.8, "1400": 5.5, "1500": 6.4,
            "1600": 7.2, "1700": 8.0
        }
    },
    "DVL-10 (.308 Win / M61)": {
        "v0": 845.0,
        "k_drag": 0.22,
        "wind_factor": 3.662,
        "gravity_factor": 1.0,
        "scope_table": {
            "100": 0.0, "200": 0.3, "300": 0.8, "400": 1.5, "500": 2.0,
            "600": 3.2, "700": 4.2, "800": 5.5, "900": 6.7, "1000": 8.3, "1100": 10.2
        }
    }
}

PROFILES_FILE = "profiles.json"
SESSION_LOGS_FILE = "session_logs.json"
SESSION_WIND_FILE = "session_wind.json"


class UniversalBallisticStation:
    def __init__(self, root):
        self.root = root
        self.root.title("Баллистическая Станция")
        self.root.geometry("1400x900")
        self.root.minsize(1200, 800)
        self.root.configure(fg_color=COLOR_BG)
        self.root.after(10, self.set_title_bar_color)

        # Привязка системного Ctrl+V (безопасный метод)
        self.root.bind('<Control-v>', self.paste_clipboard)
        self.root.bind('<Control-V>', self.paste_clipboard)

        # Перехват русской "М" через общее нажатие клавиш
        def catch_russian_paste(event):
            if (event.state & 0x0004) and event.keysym.lower() in ('м', 'v'):
                self.paste_clipboard()

        self.root.bind('<Key>', catch_russian_paste, add="+")

        self.font_title = ctk.CTkFont(family="Segoe UI", size=20, weight="bold")
        self.font_label = ctk.CTkFont(family="Segoe UI", size=13)
        self.font_result = ctk.CTkFont(family="Consolas", size=15)

        self.profiles = self.load_profiles()
        self.logs = self.load_logs()
        wind_state = self.load_wind_state()
        self.initial_wind_tab = wind_state.get("tab", "Метеостанция")

        # Загрузка последнего использованного профиля
        saved_weapon = wind_state.get("last_weapon", "")
        if saved_weapon in self.profiles:
            initial_weapon = saved_weapon
        else:
            initial_weapon = list(self.profiles.keys())[0] if self.profiles else ""

        initial_azimuth = str(self.logs[0].get("azimuth", "0")) if self.logs else "0"

        self.var_weapon = ctk.StringVar(value=initial_weapon)
        self.var_zero = ctk.StringVar(value="100")
        self.var_dist = ctk.StringVar(value="1000")
        self.var_shoot_dir = ctk.StringVar(value=initial_azimuth)  # Азимут на цель

        self.var_delta_h = ctk.StringVar(value="0")
        self.var_shooter_h = ctk.StringVar(value="0")
        self.var_target_h = ctk.StringVar(value="0")
        self.var_target_desc = ctk.StringVar(value="")

        # Восстанавливаем данные о ветре
        self.var_wind_speed = ctk.StringVar(value=wind_state.get("wind_speed", "0"))
        self.var_wind_dir = ctk.StringVar(value=wind_state.get("wind_dir", "105"))

        self.var_crosswind = ctk.StringVar(value=wind_state.get("crosswind", "0"))
        self.var_cross_dir = ctk.StringVar(value=wind_state.get("cross_dir", "СЛЕВА →"))

        self.var_kac_total = ctk.StringVar(value="0")
        self.var_kac_cross = ctk.StringVar(value=wind_state.get("kac_cross", "0"))
        self.var_kac_cross_dir = ctk.StringVar(value=wind_state.get("kac_cross_dir", "<< Сносит ВЛЕВО"))
        self.var_kac_head = ctk.StringVar(value=wind_state.get("kac_head", "0"))
        self.var_kac_head_dir = ctk.StringVar(value=wind_state.get("kac_head_dir", "↑ Встречный (В лицо)"))

        # Ссылки на поля таблицы прицела
        self.scope_vars = {}

        # === ОТСЛЕЖИВАНИЕ ИЗМЕНЕНИЙ ВЕТРА ===
        self.var_wind_speed.trace_add("write", self.on_wind_change)
        self.var_wind_dir.trace_add("write", self.on_wind_change)
        self.var_crosswind.trace_add("write", self.on_wind_change)
        self.var_cross_dir.trace_add("write", self.on_wind_change)
        self.var_kac_cross.trace_add("write", self.on_wind_change)
        self.var_kac_cross_dir.trace_add("write", self.on_wind_change)
        self.var_kac_head.trace_add("write", self.on_wind_change)
        self.var_kac_head_dir.trace_add("write", self.on_wind_change)

        # Сетевые переменные
        self.net_role = ctk.StringVar(value="Одиночка (Сеть выкл)")
        self.net_ip = ctk.StringVar(value="26.")
        self.is_listening = False
        self.sock = None

        self.hud_toplevel = None
        self.hud_label = None

        self.var_selected_target = ctk.StringVar(value="Нет целей")

        # --- ГЛОБАЛЬНАЯ РАЗМЕТКА ОКНА ---
        ctk.CTkLabel(self.root, text="Тактический Калькулятор", font=self.font_title, text_color=COLOR_TEXT).grid(row=0,
                                                                                                                  column=0,
                                                                                                                  columnspan=2,
                                                                                                                  pady=(
                                                                                                                  15,
                                                                                                                  10))

        self.root.grid_columnconfigure(0, weight=6)  # Левая панель с вкладками
        self.root.grid_columnconfigure(1, weight=4)  # Правая панель с логами
        self.root.grid_rowconfigure(1, weight=1)

        # Левая часть - Вкладки
        self.main_tabs = ctk.CTkTabview(
            self.root, fg_color=COLOR_BG, segmented_button_fg_color=COLOR_CARD,
            segmented_button_selected_color=COLOR_BORDER, segmented_button_selected_hover_color=COLOR_BORDER,
            segmented_button_unselected_color=COLOR_CARD, segmented_button_unselected_hover_color=COLOR_BG,
            text_color=COLOR_TEXT
        )
        self.main_tabs.grid(row=1, column=0, sticky="nsew", padx=(20, 10), pady=(0, 20))

        self.tab_calc = self.main_tabs.add("Калькулятор")
        self.tab_calib = self.main_tabs.add("Авто-Калибровка")
        self.tab_edit = self.main_tabs.add("Редактор оружия")

        # Правая часть - Логи
        self.log_container = ctk.CTkFrame(self.root, fg_color=COLOR_BG)
        self.log_container.grid(row=1, column=1, sticky="nsew", padx=(10, 20), pady=(0, 20))
        self.log_container.grid_rowconfigure(1, weight=1)
        self.log_container.grid_columnconfigure(0, weight=1)

        log_top_bar = ctk.CTkFrame(self.log_container, fg_color="transparent")
        log_top_bar.grid(row=0, column=0, sticky="ew", pady=(0, 10))

        ctk.CTkLabel(log_top_bar, text="Список целей (Логи):", font=self.font_title, text_color=COLOR_TEXT).pack(
            side="left")

        btn_action_frame = ctk.CTkFrame(log_top_bar, fg_color="transparent")
        btn_action_frame.pack(side="right")

        self.btn_export = ctk.CTkButton(btn_action_frame, text="Копировать", height=30, width=100, fg_color=COLOR_BG,
                                        hover_color=COLOR_BORDER, border_width=2, border_color=COLOR_BORDER,
                                        text_color=COLOR_TEXT,
                                        font=ctk.CTkFont(family="Segoe UI", size=12, weight="bold"),
                                        command=self.export_logs_to_clipboard)
        self.btn_export.pack(side="left", padx=2)
        ToolTip(self.btn_export, "Скопировать все цели в буфер обмена\nдля передачи напарнику.", delay=0)

        self.btn_import = ctk.CTkButton(btn_action_frame, text="Вставить", height=30, width=100, fg_color=COLOR_BG,
                                        hover_color=COLOR_BORDER, border_width=2, border_color=COLOR_BORDER,
                                        text_color=COLOR_TEXT,
                                        font=ctk.CTkFont(family="Segoe UI", size=12, weight="bold"),
                                        command=self.import_logs_from_clipboard)
        self.btn_import.pack(side="left", padx=2)
        ToolTip(self.btn_import, "Добавить цели из текста в буфере обмена,\nкоторый прислал напарник.", delay=0)

        self.btn_clear = ctk.CTkButton(btn_action_frame, text="Стереть", height=30, width=90, fg_color=COLOR_CARD,
                                       hover_color=COLOR_BORDER, border_width=2, border_color=COLOR_BORDER,
                                       text_color=COLOR_TEXT,
                                       font=ctk.CTkFont(family="Segoe UI", size=12, weight="bold"),
                                       command=self.clear_logs)
        self.btn_clear.pack(side="left", padx=2)
        ToolTip(self.btn_clear, "Полностью очистить список ваших целей.", delay=0)

        self.result_frame = ctk.CTkFrame(self.log_container, corner_radius=10, border_width=2,
                                         border_color=COLOR_BORDER, fg_color=COLOR_BG)
        self.result_frame.grid(row=1, column=0, sticky="nsew")

        self.result_textbox = ctk.CTkTextbox(self.result_frame, font=self.font_result, text_color=COLOR_TEXT,
                                             fg_color=COLOR_BG, wrap="word")
        self.result_textbox.pack(fill="both", expand=True, padx=15, pady=15)

        # Сборка вкладок
        self.build_calc_tab()
        self.build_calib_tab()
        self.build_editor_tab()

        self.render_existing_logs()
        self.root.bind('<Return>', lambda event: self.calculate())

    def paste_clipboard(self, event=None):
        try:
            widget = self.root.focus_get()
            if isinstance(widget, tk.Entry) or isinstance(widget, ctk.CTkEntry):
                widget.event_generate('<<Paste>>')
        except Exception:
            pass

    def set_title_bar_color(self):
        if platform.system() == "Windows":
            try:
                import ctypes
                hwnd = ctypes.windll.user32.GetParent(self.root.winfo_id())
                ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd, 35, ctypes.byref(ctypes.c_int(0x00000000)), 4)
                ctypes.windll.dwmapi.DwmSetWindowAttribute(hwnd, 20, ctypes.byref(ctypes.c_int(1)), 4)
            except Exception:
                pass

    def load_profiles(self):
        if os.path.exists(PROFILES_FILE):
            try:
                with open(PROFILES_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                return DEFAULT_PROFILES.copy()
        return DEFAULT_PROFILES.copy()

    def save_profiles(self):
        with open(PROFILES_FILE, "w", encoding="utf-8") as f:
            json.dump(self.profiles, f, ensure_ascii=False, indent=4)

    def load_logs(self):
        if os.path.exists(SESSION_LOGS_FILE):
            try:
                with open(SESSION_LOGS_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                return []
        return []

    def save_logs(self, logs):
        with open(SESSION_LOGS_FILE, "w", encoding="utf-8") as f:
            json.dump(logs, f, ensure_ascii=False, indent=4)

    def load_wind_state(self):
        """Загрузка глобальных параметров ветра из файла"""
        if os.path.exists(SESSION_WIND_FILE):
            try:
                with open(SESSION_WIND_FILE, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                return {}
        return {}

    def save_wind_state(self):
        """Сохранение глобальных параметров ветра и настроек сессии в файл"""
        try:
            tab = self.wind_tabs.get() if hasattr(self, 'wind_tabs') else "Метеостанция"
            weapon = self.var_weapon.get() if hasattr(self, 'var_weapon') else ""
            state = {
                "last_weapon": weapon,
                "tab": tab,
                "wind_speed": self.var_wind_speed.get(),
                "wind_dir": self.var_wind_dir.get(),
                "crosswind": self.var_crosswind.get(),
                "cross_dir": self.var_cross_dir.get(),
                "kac_cross": self.var_kac_cross.get(),
                "kac_cross_dir": self.var_kac_cross_dir.get(),
                "kac_head": self.var_kac_head.get(),
                "kac_head_dir": self.var_kac_head_dir.get()
            }
            with open(SESSION_WIND_FILE, "w", encoding="utf-8") as f:
                json.dump(state, f, ensure_ascii=False, indent=4)
        except Exception:
            pass

    def angle_diff(self, a, b):
        diff = abs(a - b) % 360
        return 360 - diff if diff > 180 else diff

    def refresh_dropdowns(self):
        profile_list = list(self.profiles.keys())
        self.dropdown_weapon.configure(values=profile_list)
        self.calib_dropdown_weapon.configure(values=profile_list)
        editor_list = profile_list + [CREATE_NEW_STR]
        self.edit_dropdown_weapon.configure(values=editor_list)
        if self.var_weapon.get() not in profile_list and profile_list:
            self.var_weapon.set(profile_list[0])
        current_edit = self.edit_weapon_var.get()
        if current_edit not in editor_list:
            if profile_list:
                self.edit_weapon_var.set(profile_list[0])
                self.load_profile_into_editor(profile_list[0])

    def on_weapon_change(self, choice):
        """Метод вызывается при переключении профиля оружия в выпадающем списке"""
        self.save_wind_state()  # Сохраняем последний выбранный профиль

        logs = self.load_logs()
        updated = False

        # Обновляем профиль оружия во всех уже сохраненных целях
        if logs:
            for tgt in logs:
                if tgt.get("weapon") != choice:
                    tgt["weapon"] = choice
                    updated = True

        if updated:
            self.save_logs(logs)

        # Пытаемся запустить полный пересчет, чтобы обновить вывод и HUD
        try:
            dist_str = self.var_dist.get().replace(',', '.')
            if dist_str and float(dist_str) > 0:
                self.calculate()
                return
        except ValueError:
            pass

        # Если пересчет не сработал (например, пустая дистанция), но логи обновились - перерисовываем
        if updated:
            current_time = datetime.now().strftime("%H:%M:%S")
            try:
                wind_params = self.get_wind_params()
                self.update_display(logs, wind_params, current_time)
            except ValueError:
                pass

    def safe_float(self, val):
        """Безопасная конвертация строки в число для риал-тайм ввода (игнорирует неполный ввод)"""
        try:
            if not val: return 0.0
            s = str(val).strip().replace(',', '.')
            if s in ['-', '.', '-.']: return 0.0
            return float(s)
        except ValueError:
            return 0.0

    def on_wind_change(self, *args):
        """Автоматический пересчет при любом изменении параметров ветра"""
        self.save_wind_state()  # Сохраняем состояние при любом изменении ветра
        logs = self.load_logs()
        if not logs:
            return

        current_time = datetime.now().strftime("%H:%M:%S")
        wind_params = self.get_wind_params()
        self.update_display(logs, wind_params, current_time)

    def sync_topo_tabs(self):
        self.cal_topo_tabs.set(self.topo_tabs.get())

    def sync_topo_tabs_reverse(self):
        self.topo_tabs.set(self.cal_topo_tabs.get())

    def sync_wind_tabs(self):
        self.cal_wind_tabs.set(self.wind_tabs.get())
        self.on_wind_change()

    def sync_wind_tabs_reverse(self):
        self.wind_tabs.set(self.cal_wind_tabs.get())
        self.on_wind_change()

    def get_mil_from_table(self, dist, table):
        dists = sorted([float(k) for k in table.keys()])
        if not dists:
            return 0.0
        if dist <= dists[0]:
            return float(table[str(int(dists[0]))])
        elif dist >= dists[-1]:
            # Линейная экстраполяция за пределы таблицы
            if len(dists) >= 2:
                d1, d2 = dists[-2], dists[-1]
                m1, m2 = float(table[str(int(d1))]), float(table[str(int(d2))])
                return m1 + (m2 - m1) * (dist - d1) / (d2 - d1)
            return float(table[str(int(dists[-1]))])
        else:
            # Линейная интерполяция между точками
            for i in range(len(dists) - 1):
                if dists[i] <= dist <= dists[i + 1]:
                    d1, d2 = dists[i], dists[i + 1]
                    m1, m2 = float(table[str(int(d1))]), float(table[str(int(d2))])
                    return m1 + (m2 - m1) * (dist - d1) / (d2 - d1)
        return 0.0

    # ==========================================
    # СЕТЕВЫЕ МЕТОДЫ И ИНТЕРФЕЙС HUD
    # ==========================================
    def toggle_network(self, choice):
        if choice == "Стрелок (Прием)":
            self.net_spotter_frame.pack_forget()
            self.net_shooter_frame.pack(side="left", fill="x", expand=True)

            if not self.is_listening:
                self.start_listening()
                self.set_result_text(
                    "[СЕТЬ] РЕЖИМ 'СТРЕЛОК' АКТИВИРОВАН.\nОкно HUD появится на экране автоматически, как только Споттер пришлет данные.\n─────────────────────────────\n" + self.result_textbox.get(
                        "0.0", tk.END))

        elif choice == "Споттер (Отправка)":
            self.net_shooter_frame.pack_forget()
            self.net_spotter_frame.pack(side="left", fill="x", expand=True)
            self.stop_listening()

        else:
            self.net_spotter_frame.pack_forget()
            self.net_shooter_frame.pack_forget()
            self.stop_listening()

    def start_listening(self):
        self.is_listening = True
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.sock.bind(("0.0.0.0", 45000))
        threading.Thread(target=self.listen_loop, daemon=True).start()

    def stop_listening(self):
        self.is_listening = False
        if self.sock:
            try:
                self.sock.close()
            except:
                pass

        self.clear_shooter_hud()

    def create_hud_window(self):
        self.hud_toplevel = tk.Toplevel(self.root)
        self.hud_toplevel.overrideredirect(True)
        self.hud_toplevel.attributes("-topmost", True)
        self.hud_toplevel.geometry("+20+20")
        # Скрываем курсор для окна
        self.hud_toplevel.configure(cursor="none")

        # Скрываем курсор для фрейма
        frame = ctk.CTkFrame(self.hud_toplevel, corner_radius=5, border_width=2, border_color=COLOR_HUD,
                             fg_color=COLOR_BG, cursor="none")
        frame.pack(fill="both", expand=True)

        # Скрываем курсор для текста
        self.hud_label = ctk.CTkLabel(frame, text="", font=ctk.CTkFont(family="Consolas", size=16, weight="bold"),
                                      text_color=COLOR_HUD, justify="left", cursor="none")
        self.hud_label.pack(padx=15, pady=15)
        self.hud_toplevel.withdraw()

    def clear_shooter_hud(self):
        if self.hud_toplevel and self.hud_toplevel.winfo_exists():
            self.hud_toplevel.withdraw()

    def listen_loop(self):
        while self.is_listening:
            try:
                data, addr = self.sock.recvfrom(8192)
                if data:
                    text = data.decode('utf-8')
                    self.root.after(0, self.update_hud, text)
            except:
                break

    def update_hud(self, text):
        try:
            data = json.loads(text)
        except:
            return

        if data.get("action") == "clear" or not data.get("content"):
            self.clear_shooter_hud()
        elif data.get("action") == "update_all":
            content = data.get("content", "")
            if not content:
                self.clear_shooter_hud()
                return

            if self.hud_toplevel is None or not self.hud_toplevel.winfo_exists():
                self.create_hud_window()

            self.hud_label.configure(text=content)
            self.hud_toplevel.deiconify()
            self.hud_toplevel.attributes("-topmost", True)

    def send_all_targets_via_net(self, display_text):
        ip = self.net_ip.get().strip()
        if not ip or ip == "26." or len(ip) < 7:
            return  # Если IP не вписан, тихо не отправляем

        payload = {"action": "update_all", "content": display_text}
        if not display_text:
            payload = {"action": "clear"}

        try:
            send_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            send_sock.settimeout(2.0)
            json_data = json.dumps(payload, ensure_ascii=False)
            send_sock.sendto(json_data.encode('utf-8'), (ip, 45000))
            send_sock.close()
        except:
            pass

    # ==========================================
    # РЕНДЕР И ОБНОВЛЕНИЕ ДАННЫХ
    # ==========================================
    def get_wind_params(self):
        return {
            "tab": self.wind_tabs.get(),
            "wind_speed": self.safe_float(self.var_wind_speed.get()),
            "wind_dir": self.safe_float(self.var_wind_dir.get()),
            "cw_speed": self.safe_float(self.var_crosswind.get()),
            "cw_dir": self.var_cross_dir.get(),
            "kac_cross": abs(self.safe_float(self.var_kac_cross.get())),
            "kac_cross_dir": self.var_kac_cross_dir.get(),
            "kac_head": abs(self.safe_float(self.var_kac_head.get())),
            "kac_head_dir": self.var_kac_head_dir.get()
        }

    def update_display(self, logs, wind_params, current_time):
        final_output = ""
        hud_blocks = []
        target_keys = []

        # Рендерим в порядке добавления (от старых к новым). Новые снизу.
        for i, tgt in enumerate(logs):
            target_num = i + 1
            res_str, compact_payload = self.compute_ballistics(tgt, wind_params, current_time, target_num)

            desc = tgt.get("description", "").strip()
            t_name = f"{target_num}. {desc if desc else 'Без пометки'} ({tgt['distance']:.0f}м)"

            target_keys.append(t_name)
            hud_blocks.append(compact_payload)
            # В UI станции выводим новые расчеты сверху
            final_output = res_str + "\n\n\n" + final_output

        if target_keys:
            self.target_dropdown.configure(values=target_keys, state="normal")
            if hasattr(self, 'calib_target_dropdown'):
                self.calib_target_dropdown.configure(values=target_keys, state="normal")
            if self.var_selected_target.get() not in target_keys:
                self.var_selected_target.set(target_keys[-1])  # Выбираем последнюю добавленную
        else:
            self.target_dropdown.configure(values=["Нет целей"], state="disabled")
            if hasattr(self, 'calib_target_dropdown'):
                self.calib_target_dropdown.configure(values=["Нет целей"], state="disabled")
            self.var_selected_target.set("Нет целей")

        final_output = f"Успешно загружено целей: {len(logs)}\n\n" + final_output
        self.set_result_text(final_output.strip())

        # АВТОМАТИЧЕСКАЯ ОТПРАВКА СТРЕЛКУ (если выбран режим)
        if self.net_role.get() == "Споттер (Отправка)":
            display_text = "\n────────────────────────\n".join(hud_blocks)
            self.send_all_targets_via_net(display_text)

    def load_specific_target(self):
        sel = self.var_selected_target.get()
        if not sel or sel == "Нет целей": return
        try:
            idx = int(sel.split('.')[0]) - 1
            logs = self.load_logs()
            if 0 <= idx < len(logs):
                tgt = logs[idx]
                self.var_dist.set(str(tgt.get("distance", "1000")))
                self.var_zero.set(str(tgt.get("zero_dist", "100")))
                self.var_delta_h.set(str(tgt.get("delta_h", "0")))
                self.var_weapon.set(tgt.get("weapon", list(self.profiles.keys())[0]))
                self.var_target_desc.set(tgt.get("description", ""))
                self.var_shoot_dir.set(str(tgt.get("azimuth", "0")))

                # Переключаемся на вкладку "Дальномер", так как мы загружаем напрямую delta_h
                self.topo_tabs.set("Дальномер")
                self.sync_topo_tabs()
        except Exception:
            pass

    def update_specific_target(self):
        sel = self.var_selected_target.get()
        if not sel or sel == "Нет целей": return
        try:
            idx = int(sel.split('.')[0]) - 1
            logs = self.load_logs()
            if 0 <= idx < len(logs):
                current_time = datetime.now().strftime("%H:%M:%S")

                z_str = self.var_zero.get()
                d_str = self.var_dist.get().replace(',', '.')
                zero_dist = float(z_str)
                distance = float(d_str) if d_str else 0.0

                active_topo_tab = self.topo_tabs.get()
                if active_topo_tab == "Дальномер":
                    dh_str = self.var_delta_h.get().replace(',', '.')
                    delta_h = float(dh_str) if dh_str else 0.0
                else:
                    sh_str = self.var_shooter_h.get().replace(',', '.')
                    th_str = self.var_target_h.get().replace(',', '.')
                    shooter_h = float(sh_str) if sh_str else 0.0
                    target_h = float(th_str) if th_str else 0.0
                    delta_h = target_h - shooter_h

                if distance <= 0 or zero_dist <= 0:
                    self.set_result_text("Ошибка:\nДистанции должны быть больше нуля.")
                    return

                selected_weapon = self.var_weapon.get()
                if selected_weapon not in self.profiles:
                    return

                current_azimuth = self.safe_float(self.var_shoot_dir.get())
                target_desc = self.var_target_desc.get().strip()

                wind_params = self.get_wind_params()

                # Обновляем данные конкретной цели
                logs[idx]["distance"] = distance
                logs[idx]["zero_dist"] = zero_dist
                logs[idx]["delta_h"] = delta_h
                logs[idx]["weapon"] = selected_weapon
                logs[idx]["description"] = target_desc
                logs[idx]["azimuth"] = current_azimuth

                self.save_logs(logs)

                # Обновляем UI
                self.update_display(logs, wind_params, current_time)

                # Восстанавливаем выбранную строку в dropdown после перерисовки
                new_sel_prefix = f"{idx + 1}. "
                new_values = self.target_dropdown.cget("values")
                for v in new_values:
                    if v.startswith(new_sel_prefix):
                        self.var_selected_target.set(v)
                        break

        except ValueError:
            self.set_result_text("Ошибка ввода!\nПроверьте, что в полях только цифры.")
        except Exception:
            pass

    def delete_specific_target(self):
        sel = self.var_selected_target.get()
        if not sel or sel == "Нет целей": return

        try:
            # Извлекаем порядковый индекс (например "1. Пометка" -> индекс 0)
            idx = int(sel.split('.')[0]) - 1
            logs = self.load_logs()
            if 0 <= idx < len(logs):
                logs.pop(idx)
                self.save_logs(logs)

                # Перерисовываем UI и автоматом отправляем новую картину
                current_time = datetime.now().strftime("%H:%M:%S")
                wind_params = self.get_wind_params()
                self.update_display(logs, wind_params, current_time)
        except Exception:
            pass

    # ВКЛАДКА 1: КАЛЬКУЛЯТОР
    def build_calc_tab(self):
        top_frame = ctk.CTkFrame(self.tab_calc, corner_radius=10, border_width=2, border_color=COLOR_BORDER,
                                 fg_color=COLOR_CARD)
        top_frame.pack(fill="x", padx=10, pady=(5, 10))

        top_frame.grid_columnconfigure(0, weight=4)  # Профиль
        top_frame.grid_columnconfigure(1, weight=2)  # Пристрелка
        top_frame.grid_columnconfigure(2, weight=2)  # Дистанция
        top_frame.grid_columnconfigure(3, weight=2)  # Азимут

        ctk.CTkLabel(top_frame, text="Профиль оружия:", text_color=COLOR_TEXT_MUTED,
                     font=ctk.CTkFont(family="Segoe UI", size=12, weight="bold")).grid(row=0, column=0, sticky="w",
                                                                                       padx=15, pady=(10, 0))
        ctk.CTkLabel(top_frame, text="Пристрелка (м):", text_color=COLOR_TEXT_MUTED,
                     font=ctk.CTkFont(family="Segoe UI", size=12, weight="bold")).grid(row=0, column=1, sticky="w",
                                                                                       padx=10, pady=(10, 0))
        ctk.CTkLabel(top_frame, text="Дистанция (м):", text_color=COLOR_TEXT_MUTED,
                     font=ctk.CTkFont(family="Segoe UI", size=12, weight="bold")).grid(row=0, column=2, sticky="w",
                                                                                       padx=15, pady=(10, 0))
        # Добавляем Азимут на цель в верхнюю панель
        ctk.CTkLabel(top_frame, text="Азимут на цель (°):", text_color=COLOR_TEXT_MUTED,
                     font=ctk.CTkFont(family="Segoe UI", size=12, weight="bold")).grid(row=0, column=3, sticky="w",
                                                                                       padx=15, pady=(10, 0))

        self.dropdown_weapon = ctk.CTkOptionMenu(top_frame, values=list(self.profiles.keys()), variable=self.var_weapon,
                                                 height=35, fg_color=COLOR_BORDER, button_color=COLOR_CARD,
                                                 button_hover_color=COLOR_BG, text_color=COLOR_TEXT,
                                                 dropdown_fg_color=COLOR_CARD, dropdown_text_color=COLOR_TEXT,
                                                 font=ctk.CTkFont(family="Segoe UI", size=13, weight="bold"),
                                                 command=self.on_weapon_change)
        self.dropdown_weapon.grid(row=1, column=0, sticky="ew", padx=15, pady=(5, 15))

        self.dropdown_zero = ctk.CTkOptionMenu(top_frame,
                                               values=["100", "200", "300", "400", "500", "600", "700", "800", "900",
                                                       "1000", "1100", "1200", "1300", "1400", "1500", "1600", "1700",
                                                       "1800", "1900", "2000"], variable=self.var_zero, height=35,
                                               fg_color=COLOR_BORDER, button_color=COLOR_CARD,
                                               button_hover_color=COLOR_BG, text_color=COLOR_TEXT,
                                               dropdown_fg_color=COLOR_CARD, dropdown_text_color=COLOR_TEXT,
                                               font=ctk.CTkFont(family="Segoe UI", size=14, weight="bold"))
        self.dropdown_zero.grid(row=1, column=1, sticky="ew", padx=10, pady=(5, 15))

        self.entry_dist = ctk.CTkEntry(top_frame, textvariable=self.var_dist, height=35, corner_radius=8,
                                       fg_color=COLOR_BG, border_color=COLOR_BORDER, text_color=COLOR_TEXT)
        self.entry_dist.grid(row=1, column=2, sticky="ew", padx=15, pady=(5, 15))

        self.entry_azimuth = ctk.CTkEntry(top_frame, textvariable=self.var_shoot_dir, height=35, corner_radius=8,
                                          fg_color=COLOR_BG, border_color=COLOR_BORDER, text_color=COLOR_TEXT)
        self.entry_azimuth.grid(row=1, column=3, sticky="ew", padx=15, pady=(5, 15))

        mid_frame = ctk.CTkFrame(self.tab_calc, fg_color="transparent")
        mid_frame.pack(fill="x", padx=10, pady=5)
        mid_frame.grid_columnconfigure(0, weight=1)
        mid_frame.grid_columnconfigure(1, weight=1)

        topo_container = ctk.CTkFrame(mid_frame, corner_radius=10, border_width=2, border_color=COLOR_BORDER,
                                      fg_color=COLOR_CARD)
        topo_container.grid(row=0, column=0, sticky="nsew", padx=(0, 5))

        self.topo_tabs = ctk.CTkTabview(topo_container, height=235, fg_color=COLOR_BG, command=self.sync_topo_tabs,
                                        segmented_button_fg_color=COLOR_CARD,
                                        segmented_button_selected_color=COLOR_BORDER,
                                        segmented_button_selected_hover_color=COLOR_BORDER,
                                        segmented_button_unselected_color=COLOR_CARD,
                                        segmented_button_unselected_hover_color=COLOR_BG, text_color=COLOR_TEXT)
        self.topo_tabs.pack(fill="both", expand=True, padx=10, pady=10)
        self.topo_tabs.add("Дальномер")
        self.topo_tabs.add("По карте")

        d_frame = self.topo_tabs.tab("Дальномер")
        d_frame.grid_columnconfigure(0, weight=1)
        ctk.CTkLabel(d_frame, text="Перепад высоты (м, - ниже / + выше):", text_color=COLOR_TEXT_MUTED,
                     font=self.font_label).grid(row=0, column=0, sticky="w", padx=10, pady=(10, 0))
        self.entry_delta_h = ctk.CTkEntry(d_frame, textvariable=self.var_delta_h, height=35, fg_color=COLOR_BG,
                                          border_color=COLOR_BORDER, text_color=COLOR_TEXT)
        self.entry_delta_h.grid(row=1, column=0, sticky="ew", padx=10, pady=(5, 5))

        map_frame = self.topo_tabs.tab("По карте")
        map_frame.columnconfigure(0, weight=1)
        map_frame.columnconfigure(1, weight=1)
        ctk.CTkLabel(map_frame, text="Стрелок (м):", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(row=0,
                                                                                                             column=0,
                                                                                                             sticky="w",
                                                                                                             padx=10,
                                                                                                             pady=(
                                                                                                                 10, 0))
        self.entry_shooter_h = ctk.CTkEntry(map_frame, textvariable=self.var_shooter_h, height=35, fg_color=COLOR_BG,
                                            border_color=COLOR_BORDER, text_color=COLOR_TEXT)
        self.entry_shooter_h.grid(row=1, column=0, sticky="ew", padx=10, pady=(5, 5))
        ctk.CTkLabel(map_frame, text="Цель (м):", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(row=0,
                                                                                                          column=1,
                                                                                                          sticky="w",
                                                                                                          padx=10,
                                                                                                          pady=(10, 0))
        self.entry_target_h = ctk.CTkEntry(map_frame, textvariable=self.var_target_h, height=35, fg_color=COLOR_BG,
                                           border_color=COLOR_BORDER, text_color=COLOR_TEXT)
        self.entry_target_h.grid(row=1, column=1, sticky="ew", padx=10, pady=(5, 5))

        wind_container = ctk.CTkFrame(mid_frame, corner_radius=10, border_width=2, border_color=COLOR_BORDER,
                                      fg_color=COLOR_CARD)
        wind_container.grid(row=0, column=1, sticky="nsew", padx=(5, 0))

        self.wind_tabs = ctk.CTkTabview(wind_container, height=235, fg_color=COLOR_BG, command=self.sync_wind_tabs,
                                        segmented_button_fg_color=COLOR_CARD,
                                        segmented_button_selected_color=COLOR_BORDER,
                                        segmented_button_selected_hover_color=COLOR_BORDER,
                                        segmented_button_unselected_color=COLOR_CARD,
                                        segmented_button_unselected_hover_color=COLOR_BG, text_color=COLOR_TEXT)
        self.wind_tabs.pack(fill="both", expand=True, padx=10, pady=10)
        self.wind_tabs.add("Метеостанция")
        self.wind_tabs.add("Вектор ветра")
        self.wind_tabs.add("Боковой")

        try:
            self.wind_tabs.set(self.initial_wind_tab)
        except Exception:
            pass

        kac_frame = self.wind_tabs.tab("Метеостанция")
        kac_frame.grid_columnconfigure((1, 2), weight=1)
        self.show_tot_calc = tk.BooleanVar(value=False)

        def toggle_tot_calc():
            if self.show_tot_calc.get():
                self.lbl_tot_calc.grid(row=1, column=0, sticky="w", padx=5, pady=(2, 2))
                self.ent_tot_calc.grid(row=1, column=1, columnspan=2, sticky="ew", padx=5)
                self.btn_q_tot_calc.grid(row=1, column=3, padx=(0, 5))
            else:
                self.lbl_tot_calc.grid_remove()
                self.ent_tot_calc.grid_remove()
                self.btn_q_tot_calc.grid_remove()
                self.var_kac_total.set("0")

        cb_tot_calc = ctk.CTkCheckBox(kac_frame, text="Включить поле 'Общая скорость'", variable=self.show_tot_calc,
                                      command=toggle_tot_calc, text_color=COLOR_TEXT_MUTED)
        cb_tot_calc.grid(row=0, column=0, columnspan=4, sticky="w", padx=5, pady=2)
        self.lbl_tot_calc = ctk.CTkLabel(kac_frame, text="Общая (м/с):", text_color=COLOR_TEXT_MUTED,
                                         font=self.font_label)
        self.ent_tot_calc = ctk.CTkEntry(kac_frame, textvariable=self.var_kac_total, height=26, fg_color=COLOR_BG,
                                         border_color=COLOR_BORDER, text_color=COLOR_TEXT)
        self.btn_q_tot_calc = ctk.CTkButton(kac_frame, text="?", width=24, height=24, corner_radius=12,
                                            fg_color="transparent", border_width=2, border_color=COLOR_BORDER,
                                            text_color=COLOR_BORDER, hover_color=COLOR_CARD,
                                            font=ctk.CTkFont(weight="bold"))
        ToolTip(self.btn_q_tot_calc, "ДЛЯ КОРРЕКТИРОВЩИКА: Общая скорость\nОна НЕ НУЖНА для расчета выстрела.")

        ctk.CTkLabel(kac_frame, text="Боковой (Cross):", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(row=2,
                                                                                                                 column=0,
                                                                                                                 sticky="w",
                                                                                                                 padx=5,
                                                                                                                 pady=(
                                                                                                                     2,
                                                                                                                     2))
        ctk.CTkEntry(kac_frame, textvariable=self.var_kac_cross, width=60, height=26, fg_color=COLOR_BG,
                     border_color=COLOR_BORDER, text_color=COLOR_TEXT).grid(row=2, column=1, sticky="w", padx=5)
        ctk.CTkOptionMenu(kac_frame, variable=self.var_kac_cross_dir, values=["<< Сносит ВЛЕВО", "Сносит ВПРАВО >>"],
                          height=26, fg_color=COLOR_BORDER, button_color=COLOR_CARD, text_color=COLOR_TEXT).grid(row=2,
                                                                                                                 column=2,
                                                                                                                 sticky="ew",
                                                                                                                 padx=5)

        ctk.CTkLabel(kac_frame, text="Прямой (Head):", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(row=3,
                                                                                                               column=0,
                                                                                                               sticky="w",
                                                                                                               padx=5,
                                                                                                               pady=(
                                                                                                                   2,
                                                                                                                   2))
        ctk.CTkEntry(kac_frame, textvariable=self.var_kac_head, width=60, height=26, fg_color=COLOR_BG,
                     border_color=COLOR_BORDER, text_color=COLOR_TEXT).grid(row=3, column=1, sticky="w", padx=5)
        ctk.CTkOptionMenu(kac_frame, variable=self.var_kac_head_dir,
                          values=["↑ Встречный (В лицо)", "↓ Попутный (В спину)"], height=26, fg_color=COLOR_BORDER,
                          button_color=COLOR_CARD, text_color=COLOR_TEXT).grid(row=3, column=2, sticky="ew", padx=5)

        wv_frame = self.wind_tabs.tab("Вектор ветра")
        wv_frame.grid_columnconfigure(0, weight=1)
        ctk.CTkLabel(wv_frame, text="Скорость ветра (м/с):", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(
            row=0, column=0, sticky="w", padx=10)
        self.entry_wind_speed = ctk.CTkEntry(wv_frame, textvariable=self.var_wind_speed, height=26, fg_color=COLOR_BG,
                                             border_color=COLOR_BORDER, text_color=COLOR_TEXT).grid(row=1, column=0,
                                                                                                    sticky="ew",
                                                                                                    padx=10,
                                                                                                    pady=(0, 5))
        ctk.CTkLabel(wv_frame, text="Направление ветра (ОТКУДА, °):", text_color=COLOR_TEXT_MUTED,
                     font=self.font_label).grid(
            row=2, column=0, sticky="w", padx=10)
        self.entry_wind_dir = ctk.CTkEntry(wv_frame, textvariable=self.var_wind_dir, height=26, fg_color=COLOR_BG,
                                           border_color=COLOR_BORDER, text_color=COLOR_TEXT).grid(row=3, column=0,
                                                                                                  sticky="ew", padx=10,
                                                                                                  pady=(0, 5))

        bw_frame = self.wind_tabs.tab("Боковой")
        bw_frame.grid_columnconfigure(0, weight=1)
        ctk.CTkLabel(bw_frame, text="Скорость сноса (м/с):", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(
            row=0, column=0, sticky="w", padx=10)
        self.entry_crosswind = ctk.CTkEntry(bw_frame, textvariable=self.var_crosswind, height=26, fg_color=COLOR_BG,
                                            border_color=COLOR_BORDER, text_color=COLOR_TEXT).grid(row=1, column=0,
                                                                                                   sticky="ew", padx=10,
                                                                                                   pady=(0, 10))
        ctk.CTkLabel(bw_frame, text="Откуда дует ветер:", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(row=2,
                                                                                                                  column=0,
                                                                                                                  sticky="w",
                                                                                                                  padx=10)
        rb_frame_calc = ctk.CTkFrame(bw_frame, fg_color="transparent")
        rb_frame_calc.grid(row=3, column=0, sticky="ew", padx=10, pady=(0, 5))
        ctk.CTkRadioButton(rb_frame_calc, text="СЛЕВА →", variable=self.var_cross_dir, value="СЛЕВА →",
                           fg_color=COLOR_ACCENT, hover_color=COLOR_BORDER, text_color=COLOR_TEXT).pack(side="left",
                                                                                                        expand=True)
        ctk.CTkRadioButton(rb_frame_calc, text="← СПРАВА", variable=self.var_cross_dir, value="← СПРАВА",
                           fg_color=COLOR_ACCENT, hover_color=COLOR_BORDER, text_color=COLOR_TEXT).pack(side="left",
                                                                                                        expand=True)

        ctk.CTkFrame(self.tab_calc, height=2, fg_color=COLOR_BORDER).pack(fill="x", padx=15, pady=5)

        desc_frame = ctk.CTkFrame(self.tab_calc, fg_color="transparent")
        desc_frame.pack(fill="x", padx=10, pady=(0, 5))
        ctk.CTkLabel(desc_frame, text="Описание цели (пометка для логов):", text_color=COLOR_TEXT_MUTED,
                     font=self.font_label).pack(anchor="w", padx=5, pady=(0, 2))
        self.entry_desc = ctk.CTkEntry(desc_frame, textvariable=self.var_target_desc, height=35, fg_color=COLOR_BG,
                                       border_color=COLOR_BORDER, text_color=COLOR_TEXT,
                                       placeholder_text="Например: 'Снайпер на камнях'")
        self.entry_desc.pack(fill="x", expand=True, padx=5)

        # -------------------------------------------------------------
        # БЛОК ИНТЕРФЕЙСА ДЛЯ СЕТИ
        # -------------------------------------------------------------
        self.net_frame = ctk.CTkFrame(self.tab_calc, fg_color="transparent")
        self.net_frame.pack(fill="x", padx=10, pady=(5, 5))

        # Первый ряд: Выбор режима и IP
        net_row_1 = ctk.CTkFrame(self.net_frame, fg_color="transparent")
        net_row_1.pack(fill="x", pady=(0, 5))
        ctk.CTkLabel(net_row_1, text="Режим локальной сети:", text_color=COLOR_TEXT_MUTED, font=self.font_label).pack(
            side="left", padx=5)
        ctk.CTkOptionMenu(net_row_1, variable=self.net_role,
                          values=["Одиночка (Сеть выкл)", "Стрелок (Прием)", "Споттер (Отправка)"],
                          command=self.toggle_network, width=160, height=28, fg_color=COLOR_BORDER,
                          button_color=COLOR_CARD, text_color=COLOR_TEXT).pack(side="left", padx=5)

        self.net_spotter_frame = ctk.CTkFrame(net_row_1, fg_color="transparent")
        ctk.CTkLabel(self.net_spotter_frame, text="IP Стрелка:", text_color=COLOR_TEXT_MUTED,
                     font=self.font_label).pack(side="left", padx=(10, 5))
        self.ent_ip = ctk.CTkEntry(self.net_spotter_frame, textvariable=self.net_ip, width=110, height=28,
                                   fg_color=COLOR_BG, border_color=COLOR_BORDER, text_color=COLOR_TEXT)
        self.ent_ip.pack(side="left", padx=5)
        ctk.CTkLabel(self.net_spotter_frame, text="[ВКЛ] Авто-отправка активна", text_color="#2ECC71",
                     font=ctk.CTkFont(weight="bold")).pack(side="left", padx=15)

        # Кнопка очистки для Стрелка
        self.net_shooter_frame = ctk.CTkFrame(net_row_1, fg_color="transparent")
        self.btn_clear_hud = ctk.CTkButton(self.net_shooter_frame, text="Очистить HUD", height=28, width=130,
                                           command=self.clear_shooter_hud, fg_color=COLOR_BG, border_width=2,
                                           border_color=COLOR_BORDER, text_color=COLOR_TEXT,
                                           font=ctk.CTkFont(weight="bold"))
        self.btn_clear_hud.pack(side="left", padx=15)

        # Второй ряд: Управление конкретной целью
        self.net_action_row = ctk.CTkFrame(self.net_frame, fg_color="transparent")
        self.net_action_row.pack(fill="x")
        ctk.CTkLabel(self.net_action_row, text="Выбор цели:", text_color=COLOR_TEXT_MUTED,
                     font=self.font_label).pack(side="left", padx=5)
        self.target_dropdown = ctk.CTkOptionMenu(self.net_action_row, variable=self.var_selected_target,
                                                 values=["Нет целей"], height=28, width=180, fg_color=COLOR_BORDER,
                                                 button_color=COLOR_CARD, text_color=COLOR_TEXT, state="disabled")
        self.target_dropdown.pack(side="left", padx=5)

        self.btn_load_spec = ctk.CTkButton(self.net_action_row, text="Ввести", height=28, width=80,
                                           command=self.load_specific_target, fg_color=COLOR_BG, border_width=2,
                                           border_color=COLOR_BORDER, hover_color=COLOR_BORDER, text_color=COLOR_TEXT,
                                           font=ctk.CTkFont(weight="bold"))
        self.btn_load_spec.pack(side="left", padx=2)
        ToolTip(self.btn_load_spec, "Подгрузить параметры выбранной цели\nобратно в поля калькулятора.", delay=0)

        self.btn_update_spec = ctk.CTkButton(self.net_action_row, text="Перезаписать", height=28, width=110,
                                             command=self.update_specific_target, fg_color=COLOR_BG, border_width=2,
                                             border_color=COLOR_BORDER, hover_color=COLOR_BORDER, text_color=COLOR_TEXT,
                                             font=ctk.CTkFont(weight="bold"))
        self.btn_update_spec.pack(side="left", padx=2)
        ToolTip(self.btn_update_spec, "Сохранить введенные изменения\nповерх выбранной цели.", delay=0)

        self.btn_delete_spec = ctk.CTkButton(self.net_action_row, text="Удалить", height=28, width=80,
                                             command=self.delete_specific_target, fg_color=COLOR_BG, border_width=2,
                                             border_color=COLOR_BORDER, hover_color=COLOR_BORDER, text_color=COLOR_TEXT,
                                             font=ctk.CTkFont(weight="bold"))
        self.btn_delete_spec.pack(side="left", padx=2)
        ToolTip(self.btn_delete_spec, "Удалить выбранную цель из списка.", delay=0)

        self.toggle_network(self.net_role.get())

        btn_frame_main = ctk.CTkFrame(self.tab_calc, fg_color="transparent")
        btn_frame_main.pack(fill="x", padx=10, pady=(5, 10))

        self.btn_calc = ctk.CTkButton(btn_frame_main, text="Сохранить цель и рассчитать", height=45,
                                      fg_color=COLOR_ACCENT,
                                      hover_color=COLOR_BORDER, text_color=COLOR_BG,
                                      font=ctk.CTkFont(family="Segoe UI", size=18, weight="bold"), corner_radius=10,
                                      command=self.calculate)
        self.btn_calc.pack(fill="x", expand=True, padx=0)
        ToolTip(self.btn_calc, "Добавить новые данные как новую цель\nи пересчитать всю баллистику.", delay=0)

    def set_result_text(self, text):
        self.result_textbox.configure(state="normal")
        self.result_textbox.delete("0.0", tk.END)
        self.result_textbox.insert("0.0", text)
        self.result_textbox.configure(state="disabled")

    def export_logs_to_clipboard(self):
        logs = self.load_logs()
        if not logs:
            self.btn_export.configure(text="Нет целей")
            self.root.after(2000, lambda: self.btn_export.configure(text="Копировать"))
            return

        export_str = json.dumps(logs, ensure_ascii=False)
        self.root.clipboard_clear()
        self.root.clipboard_append(export_str)

        self.btn_export.configure(text="Скопировано!")
        self.root.after(2000, lambda: self.btn_export.configure(text="Копировать"))

    def import_logs_from_clipboard(self):
        try:
            clipboard_data = self.root.clipboard_get()
            new_logs = json.loads(clipboard_data)

            if not isinstance(new_logs, list):
                raise ValueError("Данные не являются списком")

            current_logs = self.load_logs()
            added = False
            for new_tgt in new_logs:
                # Базовая проверка структуры цели
                if isinstance(new_tgt, dict) and "distance" in new_tgt and "weapon" in new_tgt:
                    # Добавляем только если такой цели еще нет в логах
                    if new_tgt not in current_logs:
                        current_logs.append(new_tgt)
                        added = True

            if added:
                self.save_logs(current_logs)
                current_time = datetime.now().strftime("%H:%M:%S")
                wind_params = self.get_wind_params()
                self.update_display(current_logs, wind_params, current_time)

                self.btn_import.configure(text="Добавлено!", text_color="#2ECC71")
            else:
                self.btn_import.configure(text="Уже в списке")

            self.root.after(2000, lambda: self.btn_import.configure(text="Вставить", text_color=COLOR_TEXT))

        except Exception:
            self.btn_import.configure(text="Ошибка данных", text_color="#FF4C4C")
            self.root.after(2000, lambda: self.btn_import.configure(text="Вставить", text_color=COLOR_TEXT))

    def clear_logs(self):
        self.save_logs([])

        # Обновляем интерфейс пустой базой
        current_time = datetime.now().strftime("%H:%M:%S")
        try:
            wind_params = self.get_wind_params()
        except:
            wind_params = {}

        self.update_display([], wind_params, current_time)
        self.set_result_text("Логи очищены.\n\nНачни новый замер для формирования нового списка целей.")

        # Уведомляем стрелка об очистке
        if self.net_role.get() == "Споттер (Отправка)":
            ip = self.net_ip.get().strip()
            if ip and ip != "26." and len(ip) >= 7:
                try:
                    sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
                    sock.sendto(json.dumps({"action": "clear"}).encode('utf-8'), (ip, 45000))
                    sock.close()
                except:
                    pass

    def render_existing_logs(self):
        logs = self.load_logs()
        if not logs:
            self.set_result_text("Ожидание данных...\n\nВведи параметры и нажми 'Рассчитать вынос'.")
            return

        current_time = datetime.now().strftime("%H:%M:%S")
        wind_params = self.get_wind_params()
        self.update_display(logs, wind_params, current_time)

    # ВКЛАДКА 2: АВТО-КАЛИБРОВКА
    def build_calib_tab(self):
        center_frame = ctk.CTkFrame(self.tab_calib, fg_color="transparent")
        center_frame.pack(expand=True, fill="both", pady=5, padx=10)

        box = ctk.CTkFrame(center_frame, corner_radius=10, border_width=2, border_color=COLOR_BORDER,
                           fg_color=COLOR_CARD)
        box.pack(fill="both", expand=True)

        # --- ДОБАВЛЕНО: ВЫБОР ЦЕЛИ В КАЛИБРОВКЕ ---
        calib_action_row = ctk.CTkFrame(box, fg_color="transparent")
        calib_action_row.pack(fill="x", padx=10, pady=(10, 0))
        ctk.CTkLabel(calib_action_row, text="Загрузить цель для калибровки:", text_color=COLOR_TEXT_MUTED,
                     font=self.font_label).pack(side="left", padx=5)

        self.calib_target_dropdown = ctk.CTkOptionMenu(calib_action_row, variable=self.var_selected_target,
                                                       values=["Нет целей"], height=28, width=180,
                                                       fg_color=COLOR_BORDER,
                                                       button_color=COLOR_CARD, text_color=COLOR_TEXT, state="disabled")
        self.calib_target_dropdown.pack(side="left", padx=5)

        self.btn_load_calib_spec = ctk.CTkButton(calib_action_row, text="Ввести", height=28, width=80,
                                                 command=self.load_specific_target, fg_color=COLOR_BG, border_width=2,
                                                 border_color=COLOR_BORDER, hover_color=COLOR_BORDER,
                                                 text_color=COLOR_TEXT,
                                                 font=ctk.CTkFont(weight="bold"))
        self.btn_load_calib_spec.pack(side="left", padx=2)
        ToolTip(self.btn_load_calib_spec, "Подгрузить параметры выбранной цели\nдля калибровки ветра.", delay=0)

        top_bar = ctk.CTkFrame(box, fg_color="transparent")
        top_bar.pack(fill="x", padx=10, pady=10)
        top_bar.grid_columnconfigure(0, weight=3)
        top_bar.grid_columnconfigure(1, weight=1)
        top_bar.grid_columnconfigure(2, weight=1)
        top_bar.grid_columnconfigure(3, weight=1)

        ctk.CTkLabel(top_bar, text="Калибруемый профиль:", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(
            row=0, column=0, sticky="w", padx=10)
        ctk.CTkLabel(top_bar, text="Пристрелка (м):", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(row=0,
                                                                                                              column=1,
                                                                                                              sticky="w",
                                                                                                              padx=10)
        ctk.CTkLabel(top_bar, text="Дистанция (м):", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(row=0,
                                                                                                             column=2,
                                                                                                             sticky="w",
                                                                                                             padx=10)
        ctk.CTkLabel(top_bar, text="Азимут (°):", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(row=0,
                                                                                                          column=3,
                                                                                                          sticky="w",
                                                                                                          padx=10)

        self.calib_dropdown_weapon = ctk.CTkOptionMenu(top_bar, values=list(self.profiles.keys()),
                                                       variable=self.var_weapon, height=35, fg_color=COLOR_BORDER,
                                                       button_color=COLOR_BG, button_hover_color=COLOR_CARD,
                                                       text_color=COLOR_TEXT,
                                                       command=self.on_weapon_change)
        self.calib_dropdown_weapon.grid(row=1, column=0, sticky="ew", padx=10, pady=(5, 5))

        self.calib_dropdown_zero = ctk.CTkOptionMenu(top_bar,
                                                     values=["100", "200", "300", "400", "500", "600", "700", "800",
                                                             "900", "1000", "1100", "1200", "1300", "1400", "1500",
                                                             "1600", "1700", "1800", "1900", "2000"],
                                                     variable=self.var_zero, height=35, fg_color=COLOR_BORDER,
                                                     button_color=COLOR_CARD, button_hover_color=COLOR_BG,
                                                     text_color=COLOR_TEXT, dropdown_fg_color=COLOR_CARD,
                                                     dropdown_text_color=COLOR_TEXT,
                                                     font=ctk.CTkFont(family="Segoe UI", size=14, weight="bold"))
        self.calib_dropdown_zero.grid(row=1, column=1, sticky="ew", padx=10, pady=(5, 5))

        ctk.CTkEntry(top_bar, textvariable=self.var_dist, height=35, fg_color=COLOR_BG, border_color=COLOR_BORDER,
                     text_color=COLOR_TEXT).grid(row=1, column=2, sticky="ew", padx=10, pady=(5, 5))

        ctk.CTkEntry(top_bar, textvariable=self.var_shoot_dir, height=35, fg_color=COLOR_BG, border_color=COLOR_BORDER,
                     text_color=COLOR_TEXT).grid(row=1, column=3, sticky="ew", padx=10, pady=(5, 5))

        mid_frame = ctk.CTkFrame(box, fg_color="transparent")
        mid_frame.pack(fill="x", padx=10, pady=0)
        mid_frame.grid_columnconfigure(0, weight=1)
        mid_frame.grid_columnconfigure(1, weight=1)

        topo_container = ctk.CTkFrame(mid_frame, corner_radius=10, border_width=1, border_color=COLOR_BORDER,
                                      fg_color=COLOR_BG)
        topo_container.grid(row=0, column=0, sticky="nsew", padx=(0, 5))
        self.cal_topo_tabs = ctk.CTkTabview(topo_container, height=210, fg_color=COLOR_BG,
                                            command=self.sync_topo_tabs_reverse, segmented_button_fg_color=COLOR_CARD,
                                            segmented_button_selected_color=COLOR_BORDER)
        self.cal_topo_tabs.pack(fill="both", expand=True, padx=10, pady=10)
        self.cal_topo_tabs.add("Дальномер")
        self.cal_topo_tabs.add("По карте")

        d_frame_c = self.cal_topo_tabs.tab("Дальномер")
        d_frame_c.grid_columnconfigure(0, weight=1)
        ctk.CTkLabel(d_frame_c, text="Перепад высоты (м):", text_color=COLOR_TEXT_MUTED, font=self.font_label).grid(
            row=0, column=0, sticky="w", padx=10)
        ctk.CTkEntry(d_frame_c, textvariable=self.var_delta_h, height=35, fg_color=COLOR_CARD,
                     border_color=COLOR_BORDER).grid(row=1, column=0, sticky="ew", padx=10, pady=5)

        map_frame_c = self.cal_topo_tabs.tab("По карте")
        map_frame_c.grid_columnconfigure(0, weight=1)
        map_frame_c.grid_columnconfigure(1, weight=1)
        ctk.CTkLabel(map_frame_c, text="Стрелок (м):", text_color=COLOR_TEXT_MUTED).grid(row=0, column=0, sticky="w",
                                                                                         padx=10)
        ctk.CTkEntry(map_frame_c, textvariable=self.var_shooter_h, height=35, fg_color=COLOR_CARD,
                     border_color=COLOR_BORDER).grid(row=1, column=0, sticky="ew", padx=10, pady=5)
        ctk.CTkLabel(map_frame_c, text="Цель (м):", text_color=COLOR_TEXT_MUTED).grid(row=0, column=1, sticky="w",
                                                                                      padx=10)
        ctk.CTkEntry(map_frame_c, textvariable=self.var_target_h, height=35, fg_color=COLOR_CARD,
                     border_color=COLOR_BORDER).grid(row=1, column=1, sticky="ew", padx=10, pady=5)

        wind_container = ctk.CTkFrame(mid_frame, corner_radius=10, border_width=1, border_color=COLOR_BORDER,
                                      fg_color=COLOR_BG)
        wind_container.grid(row=0, column=1, sticky="nsew", padx=(5, 0))
        self.cal_wind_tabs = ctk.CTkTabview(wind_container, height=210, fg_color=COLOR_BG,
                                            command=self.sync_wind_tabs_reverse, segmented_button_fg_color=COLOR_CARD,
                                            segmented_button_selected_color=COLOR_BORDER)
        self.cal_wind_tabs.pack(fill="both", expand=True, padx=10, pady=10)
        self.cal_wind_tabs.add("Метеостанция")
        self.cal_wind_tabs.add("Вектор ветра")
        self.cal_wind_tabs.add("Боковой")

        try:
            self.cal_wind_tabs.set(self.initial_wind_tab)
        except Exception:
            pass

        kac_frame_c = self.cal_wind_tabs.tab("Метеостанция")
        kac_frame_c.grid_columnconfigure((1, 2), weight=1)

        self.show_tot_calib = tk.BooleanVar(value=False)

        def toggle_tot_calib():
            if self.show_tot_calib.get():
                self.lbl_tot_calib.grid(row=1, column=0, sticky="w", padx=5, pady=(2, 2))
                self.ent_tot_calib.grid(row=1, column=1, columnspan=2, sticky="ew", padx=5)
                self.btn_q_tot_calib.grid(row=1, column=3, padx=(0, 5))
            else:
                self.lbl_tot_calib.grid_remove()
                self.ent_tot_calib.grid_remove()
                self.btn_q_tot_calib.grid_remove()
                self.var_kac_total.set("0")

        cb_tot_calib = ctk.CTkCheckBox(kac_frame_c, text="Включить поле 'Общая скорость'", variable=self.show_tot_calib,
                                       command=toggle_tot_calib, text_color=COLOR_TEXT_MUTED)
        cb_tot_calib.grid(row=0, column=0, columnspan=4, sticky="w", padx=5, pady=2)

        self.lbl_tot_calib = ctk.CTkLabel(kac_frame_c, text="Общая (м/с):", text_color=COLOR_TEXT_MUTED)
        self.ent_tot_calib = ctk.CTkEntry(kac_frame_c, textvariable=self.var_kac_total, height=26, fg_color=COLOR_CARD)
        self.btn_q_tot_calib = ctk.CTkButton(kac_frame_c, text="?", width=24, height=24, corner_radius=12,
                                             fg_color="transparent", border_width=2, border_color=COLOR_BORDER,
                                             text_color=COLOR_BORDER, hover_color=COLOR_CARD,
                                             font=ctk.CTkFont(weight="bold"))

        ctk.CTkLabel(kac_frame_c, text="Crosswind:", text_color=COLOR_TEXT_MUTED).grid(row=2, column=0, sticky="w",
                                                                                       padx=5, pady=(2, 2))
        ctk.CTkEntry(kac_frame_c, textvariable=self.var_kac_cross, width=40, height=26, fg_color=COLOR_CARD).grid(row=2,
                                                                                                                  column=1,
                                                                                                                  sticky="w",
                                                                                                                  padx=5)
        ctk.CTkOptionMenu(kac_frame_c, variable=self.var_kac_cross_dir, values=["<< Сносит ВЛЕВО", "Сносит ВПРАВО >>"],
                          height=26, fg_color=COLOR_BORDER, button_color=COLOR_CARD, text_color=COLOR_TEXT).grid(row=2,
                                                                                                                 column=2,
                                                                                                                 sticky="ew",
                                                                                                                 padx=5)
        ctk.CTkLabel(kac_frame_c, text="Headwind:", text_color=COLOR_TEXT_MUTED).grid(row=3, column=0, sticky="w",
                                                                                      padx=5, pady=(2, 2))
        ctk.CTkEntry(kac_frame_c, textvariable=self.var_kac_head, width=40, height=26, fg_color=COLOR_CARD).grid(row=3,
                                                                                                                 column=1,
                                                                                                                 sticky="w",
                                                                                                                 padx=5)
        ctk.CTkOptionMenu(kac_frame_c, variable=self.var_kac_head_dir,
                          values=["↑ Встречный (В лицо)", "↓ Попутный (В спину)"], height=26, fg_color=COLOR_BORDER,
                          button_color=COLOR_CARD, text_color=COLOR_TEXT).grid(row=3, column=2, sticky="ew", padx=5)

        wv_frame_c = self.cal_wind_tabs.tab("Вектор ветра")
        wv_frame_c.grid_columnconfigure(0, weight=1);
        wv_frame_c.grid_columnconfigure(1, weight=1)

        ctk.CTkLabel(wv_frame_c, text="Скор. (м/с):", text_color=COLOR_TEXT_MUTED).grid(row=0, column=0, sticky="w",
                                                                                        padx=5)
        ctk.CTkEntry(wv_frame_c, textvariable=self.var_wind_speed, height=26, fg_color=COLOR_CARD).grid(row=1, column=0,
                                                                                                        sticky="ew",
                                                                                                        padx=5)
        ctk.CTkLabel(wv_frame_c, text="Откуда (°):", text_color=COLOR_TEXT_MUTED).grid(row=0, column=1, sticky="w",
                                                                                       padx=5)
        ctk.CTkEntry(wv_frame_c, textvariable=self.var_wind_dir, height=26, fg_color=COLOR_CARD).grid(row=1, column=1,
                                                                                                      sticky="ew",
                                                                                                      padx=5)

        bw_frame_c = self.cal_wind_tabs.tab("Боковой")
        bw_frame_c.grid_columnconfigure(0, weight=1)
        ctk.CTkLabel(bw_frame_c, text="Снос (м/с):", text_color=COLOR_TEXT_MUTED).grid(row=0, column=0, sticky="w",
                                                                                       padx=10)
        ctk.CTkEntry(bw_frame_c, textvariable=self.var_crosswind, height=26, fg_color=COLOR_CARD).grid(row=1, column=0,
                                                                                                       sticky="ew",
                                                                                                       padx=10,
                                                                                                       pady=(0, 5))
        rb_frame_c = ctk.CTkFrame(bw_frame_c, fg_color="transparent")
        rb_frame_c.grid(row=2, column=0, sticky="ew", padx=10, pady=5)
        ctk.CTkRadioButton(rb_frame_c, text="СЛЕВА →", variable=self.var_cross_dir, value="СЛЕВА →",
                           fg_color=COLOR_ACCENT, hover_color=COLOR_BORDER, text_color=COLOR_TEXT).pack(side="left",
                                                                                                        expand=True)
        ctk.CTkRadioButton(rb_frame_c, text="← СПРАВА", variable=self.var_cross_dir, value="← СПРАВА",
                           fg_color=COLOR_ACCENT, hover_color=COLOR_BORDER, text_color=COLOR_TEXT).pack(side="left",
                                                                                                        expand=True)

        ctk.CTkFrame(box, height=2, fg_color=COLOR_BORDER).pack(fill="x", padx=15, pady=5)

        hit_frame = ctk.CTkFrame(box, fg_color="transparent")
        hit_frame.pack(fill="x", padx=10, pady=5)
        hit_frame.grid_columnconfigure(0, weight=1)
        ctk.CTkLabel(hit_frame, text="ПУЛЮ СДУЛО (Горизонталь)", font=ctk.CTkFont(weight="bold"),
                     text_color=COLOR_TEXT).grid(row=0, column=0, pady=5)

        h_frame = ctk.CTkFrame(hit_frame, fg_color=COLOR_BG, border_width=1, border_color=COLOR_BORDER, corner_radius=8)
        h_frame.grid(row=1, column=0, sticky="nsew", padx=10)
        h_frame.grid_columnconfigure(1, weight=1)
        self.cal_drift_dir_var = ctk.StringVar(value="ВПРАВО →")
        rb_h_frame = ctk.CTkFrame(h_frame, fg_color="transparent")
        rb_h_frame.grid(row=0, column=0, columnspan=2, sticky="ew", padx=10, pady=15)
        ctk.CTkRadioButton(rb_h_frame, text="← ВЛЕВО", variable=self.cal_drift_dir_var, value="← ВЛЕВО",
                           fg_color=COLOR_ACCENT, hover_color=COLOR_BORDER, text_color=COLOR_TEXT).pack(side="left",
                                                                                                        expand=True)
        ctk.CTkRadioButton(rb_h_frame, text="ВПРАВО →", variable=self.cal_drift_dir_var, value="ВПРАВО →",
                           fg_color=COLOR_ACCENT, hover_color=COLOR_BORDER, text_color=COLOR_TEXT).pack(side="left",
                                                                                                        expand=True)

        ctk.CTkLabel(h_frame, text="Значение (MIL):", text_color=COLOR_TEXT_MUTED).grid(row=1, column=0, sticky="w",
                                                                                        padx=10, pady=(0, 10))
        self.cal_actual_drift = ctk.StringVar(value="2.4")
        ctk.CTkEntry(h_frame, textvariable=self.cal_actual_drift, width=80).grid(row=1, column=1, sticky="e", padx=10,
                                                                                 pady=(0, 10))

        btn_frame = ctk.CTkFrame(box, fg_color="transparent")
        btn_frame.pack(fill="x", padx=10, pady=10)
        ctk.CTkButton(btn_frame, text="Вычислить и Сохранить множитель ветра", height=45, fg_color=COLOR_ACCENT,
                      hover_color=COLOR_BORDER, text_color=COLOR_BG, font=ctk.CTkFont(weight="bold"),
                      command=self.run_auto_calibration).pack(fill="x")
        self.calib_status_label = ctk.CTkLabel(box, text="", text_color=COLOR_TEXT_MUTED, font=self.font_label)
        self.calib_status_label.pack(pady=(0, 10))

    def run_auto_calibration(self):
        try:
            profile_name = self.var_weapon.get()
            if profile_name not in self.profiles: return
            p = self.profiles[profile_name]

            dist = float(self.var_dist.get().replace(',', '.'))
            zero = float(self.var_zero.get().replace(',', '.'))

            if dist <= 0 or zero <= 0:
                self.calib_status_label.configure(text="Ошибка: Неверная дистанция!", text_color=COLOR_BORDER)
                return

            active_wind = self.cal_wind_tabs.get()
            headwind = 0.0

            if active_wind == "Вектор ветра":
                s_dir = self.safe_float(self.var_shoot_dir.get())
                w_spd = self.safe_float(self.var_wind_speed.get())
                w_dir = self.safe_float(self.var_wind_dir.get())
                rel_angle = (w_dir - s_dir) % 360
                crosswind = w_spd * math.sin(math.radians(rel_angle))
                headwind = w_spd * math.cos(math.radians(rel_angle))
            elif active_wind == "Боковой":
                cw_spd = self.safe_float(self.var_crosswind.get())
                crosswind = cw_spd if self.var_cross_dir.get() == "← СПРАВА" else -cw_spd
            else:
                cw_str = self.var_kac_cross.get().replace(',', '.')
                hw_str = self.var_kac_head.get().replace(',', '.')
                cw_speed = abs(float(cw_str)) if cw_str else 0.0
                hw_speed = abs(float(hw_str)) if hw_str else 0.0
                crosswind = cw_speed if "<< Сносит ВЛЕВО" in self.var_kac_cross_dir.get() else -cw_speed
                headwind = hw_speed if "Встречный" in self.var_kac_head_dir.get() else -hw_speed

            abs_actual_drift = abs(float(self.cal_actual_drift.get().replace(',', '.')))

            v0 = p.get("v0", 850.0)
            k_drag = p.get("k_drag", 0.2)

            k_aero = k_drag / 1000.0
            if k_aero < 0.000001: k_aero = 0.000001

            v0_eff = v0 - headwind
            if v0_eff < 100: v0_eff = 100

            time_of_flight = (math.exp(k_aero * dist) - 1) / (k_aero * v0_eff)

            new_wind_factor = p.get("wind_factor", 1.0)
            if abs_actual_drift > 0:
                base_drift_meters = crosswind * (time_of_flight - (dist / v0))
                base_drift_mil = (base_drift_meters * 1000) / dist
                if abs(base_drift_mil) > 0.001:
                    new_wind_factor = abs_actual_drift / abs(base_drift_mil)

            p["wind_factor"] = round(new_wind_factor, 3)
            self.save_profiles()

            if self.edit_weapon_var.get() == profile_name:
                self.load_profile_into_editor(profile_name)

            success_msg = f"Сохранено для '{profile_name}': Новый Ветер = {p['wind_factor']}"
            self.calib_status_label.configure(text=success_msg, text_color="#2ECC71")

        except ValueError:
            self.calib_status_label.configure(text="Ошибка: В полях должны быть только цифры!",
                                              text_color=COLOR_BORDER)

    def calc_theoretical_mil(self, dist, v0, k_drag):
        """Базовый физический расчет падения пули (в MIL) при недостатке данных."""
        if dist <= 100: return 0.0
        k_aero = k_drag / 1000.0
        if k_aero < 0.000001: k_aero = 0.000001

        def get_drop(d):
            try:
                t = (math.exp(k_aero * d) - 1) / (k_aero * v0)
                # Базовое падение под силой тяжести (9.81)
                return 0.5 * 9.81 * (t ** 2)
            except Exception:
                return 0.0

        drop_target = get_drop(dist)
        drop_100 = get_drop(100)  # Пристрелка по умолчанию

        # Угол ствола, чтобы попасть в 0 на 100м
        zero_angle = drop_100 / 100.0
        net_drop = drop_target - (zero_angle * dist)

        mil = (net_drop * 1000.0) / dist
        return round(max(0.0, mil), 2)

    def extrapolate_smooth(self, existing_table, v0, k_drag):
        """Продвинутая экстраполяция: вычисляет ускорение падения пули по реальным точкам"""
        full = {int(k): float(v) for k, v in existing_table.items()}

        for d in range(100, 2100, 100):
            if d in full: continue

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
                # Добавляем точку, чтобы следующая строилась на её основе
                full[d] = round(val, 2)
                known.append(d)
                known.sort()
            else:
                # Если точек < 2, используем базовую физику
                full[d] = self.calc_theoretical_mil(d, v0, k_drag)
                if full[d] > 0 or d == 100:
                    known.append(d)
                    known.sort()

        return full

    # ВКЛАДКА 3: РЕДАКТОР ПРОФИЛЕЙ
    def build_editor_tab(self):
        center_frame = ctk.CTkFrame(self.tab_edit, fg_color="transparent")
        center_frame.pack(expand=True, fill="both", pady=10)

        ed_box = ctk.CTkFrame(center_frame, corner_radius=15, border_width=2, border_color=COLOR_BORDER,
                              fg_color=COLOR_CARD)
        ed_box.pack(pady=10, padx=20, fill="both", expand=True)

        top_bar = ctk.CTkFrame(ed_box, fg_color="transparent")
        top_bar.pack(fill="x", padx=30, pady=(20, 5))

        ctk.CTkLabel(top_bar, text="Выберите профиль:", text_color=COLOR_TEXT_MUTED, font=self.font_label).pack(
            side="left", padx=(0, 10))

        initial_weapon = list(self.profiles.keys())[0] if self.profiles else ""
        self.edit_weapon_var = ctk.StringVar(value=initial_weapon)
        editor_list = list(self.profiles.keys()) + [CREATE_NEW_STR]

        self.edit_dropdown_weapon = ctk.CTkOptionMenu(top_bar, values=editor_list, variable=self.edit_weapon_var,
                                                      height=35, command=self.load_profile_into_editor,
                                                      fg_color=COLOR_BORDER, button_color=COLOR_BG,
                                                      button_hover_color=COLOR_CARD, text_color=COLOR_TEXT,
                                                      dropdown_fg_color=COLOR_CARD, dropdown_text_color=COLOR_TEXT)
        self.edit_dropdown_weapon.pack(side="left", fill="x", expand=True)

        ctk.CTkFrame(ed_box, height=2, fg_color=COLOR_BORDER).pack(fill="x", padx=20, pady=5)

        # РАЗДЕЛЕНИЕ НА 2 ГЛАВНЫХ БЛОКА
        grid_frame = ctk.CTkFrame(ed_box, fg_color="transparent")
        grid_frame.pack(fill="both", expand=True, padx=20, pady=5)

        grid_frame.grid_columnconfigure(0, weight=1)  # Основные параметры
        grid_frame.grid_columnconfigure(1, weight=2)  # Блок с таблицами

        # КОЛОНКА 1: Базовые характеристики
        basic_frame = ctk.CTkFrame(grid_frame, fg_color="transparent")
        basic_frame.grid(row=0, column=0, sticky="n", padx=(0, 10))

        self.var_name = ctk.StringVar()
        self.var_v0 = ctk.StringVar()
        self.var_drag = ctk.StringVar()
        self.var_wind = ctk.StringVar()

        tt_name = "Название профиля, которое будет отображаться\nв выпадающем списке калькулятора."
        tt_v0 = "Скорость пули. Влияет на время полета и\nавтоматический расчет падения."
        tt_drag = "Сопротивление воздуха. Чем меньше число, тем прямее пуля."
        tt_wind = "Множитель восприимчивости пули к боковому ветру."

        self.add_edit_row(basic_frame, 0, "Название оружия:", self.var_name, tt_name)
        self.add_edit_row(basic_frame, 1, "v0 (Скорость, м/с):", self.var_v0, tt_v0)
        self.add_edit_row(basic_frame, 2, "k_drag (Сопротивление):", self.var_drag, tt_drag)
        self.add_edit_row(basic_frame, 3, "wind_factor (Ветер):", self.var_wind, tt_wind)

        # КОЛОНКА 2: Объединенный блок таблиц (Scope)
        table_container = ctk.CTkFrame(grid_frame, fg_color="transparent")
        table_container.grid(row=0, column=1, sticky="n", padx=(10, 0))

        # Общий заголовок и одна кнопка-подсказка
        table_hdr = ctk.CTkFrame(table_container, fg_color="transparent")
        table_hdr.pack(fill="x", pady=(0, 10))

        ctk.CTkLabel(table_hdr, text="Таблица поправок прицела (MIL)", text_color=COLOR_TEXT_MUTED,
                     font=self.font_label).pack(side="left", padx=(0, 5))
        btn_help_table = ctk.CTkButton(table_hdr, text="?", width=26, height=26, corner_radius=13,
                                       fg_color="transparent", border_width=2, border_color=COLOR_BORDER,
                                       text_color=COLOR_BORDER, hover_color=COLOR_BG, font=ctk.CTkFont(weight="bold"))
        btn_help_table.pack(side="left")
        ToolTip(btn_help_table,
                "Физическое падение пули (Drop) в MIL.\nКалькулятору нужны эти данные, чтобы точно знать,\nнасколько проседает пуля, и рассчитать идеальную\nвертикальную поправку прицела для вашей цели.")

        # Сетка для колонок 100-1000м и 1100-2000м
        table_columns_frame = ctk.CTkFrame(table_container, fg_color="transparent")
        table_columns_frame.pack(fill="both", expand=True)
        table_columns_frame.grid_columnconfigure(0, weight=1)
        table_columns_frame.grid_columnconfigure(1, weight=1)

        # Левая часть таблицы: 100-1000м
        scope1_frame = ctk.CTkFrame(table_columns_frame, fg_color="transparent")
        scope1_frame.grid(row=0, column=0, sticky="n", padx=(0, 10))

        self.scope_vars = {}
        for d in range(100, 1100, 100):
            row_frame = ctk.CTkFrame(scope1_frame, fg_color="transparent")
            row_frame.pack(fill="x", pady=2)
            ctk.CTkLabel(row_frame, text=f"{d}м:", width=50, anchor="e", text_color=COLOR_TEXT,
                         font=self.font_label).pack(side="left", padx=5)
            sv = ctk.StringVar()
            self.scope_vars[str(d)] = sv
            ent = ctk.CTkEntry(row_frame, textvariable=sv, width=60, height=24, fg_color=COLOR_BG,
                               border_color=COLOR_BORDER, text_color=COLOR_TEXT)
            ent.pack(side="left", padx=5)

        # Правая часть таблицы: 1100-2000м
        scope2_frame = ctk.CTkFrame(table_columns_frame, fg_color="transparent")
        scope2_frame.grid(row=0, column=1, sticky="n", padx=(10, 0))

        for d in range(1100, 2100, 100):
            row_frame = ctk.CTkFrame(scope2_frame, fg_color="transparent")
            row_frame.pack(fill="x", pady=2)
            ctk.CTkLabel(row_frame, text=f"{d}м:", width=50, anchor="e", text_color=COLOR_TEXT,
                         font=self.font_label).pack(side="left", padx=5)
            sv = ctk.StringVar()
            self.scope_vars[str(d)] = sv
            ent = ctk.CTkEntry(row_frame, textvariable=sv, width=60, height=24, fg_color=COLOR_BG,
                               border_color=COLOR_BORDER, text_color=COLOR_TEXT)
            ent.pack(side="left", padx=5)

        ctk.CTkFrame(ed_box, height=2, fg_color=COLOR_BORDER).pack(fill="x", padx=20, pady=5)

        btn_frame = ctk.CTkFrame(ed_box, fg_color="transparent")
        btn_frame.pack(fill="x", padx=30, pady=(5, 10))

        self.btn_save_profile = ctk.CTkButton(btn_frame, text="Сохранить профиль", fg_color=COLOR_ACCENT,
                                              hover_color=COLOR_BORDER, text_color=COLOR_BG,
                                              height=40, font=ctk.CTkFont(weight="bold"),
                                              command=self.save_current_profile)
        self.btn_save_profile.pack(side="left", expand=True, padx=5, fill="x")

        self.delete_confirm_state = False
        self.btn_delete_profile = ctk.CTkButton(btn_frame, text="Удалить профиль", fg_color=COLOR_BG,
                                                hover_color=COLOR_BORDER, border_width=2, border_color=COLOR_BORDER,
                                                text_color=COLOR_TEXT,
                                                height=40, font=ctk.CTkFont(weight="bold"),
                                                command=self.confirm_delete_profile)
        self.btn_delete_profile.pack(side="left", expand=True, padx=5, fill="x")

        self.edit_status_label = ctk.CTkLabel(ed_box,
                                              text="Оставьте поля дистанции пустыми для авто-расчета падения пули.",
                                              text_color=COLOR_TEXT_MUTED, font=self.font_label)
        self.edit_status_label.pack(pady=(0, 10))

        if initial_weapon:
            self.load_profile_into_editor(initial_weapon)

    def add_edit_row(self, parent, row, label_text, string_var, tooltip_text):
        ctk.CTkLabel(parent, text=label_text, text_color=COLOR_TEXT, font=self.font_label).grid(row=row, column=0,
                                                                                                sticky="w", pady=10,
                                                                                                padx=(0, 5))
        ctk.CTkEntry(parent, textvariable=string_var, width=110, height=30, fg_color=COLOR_BG,
                     border_color=COLOR_BORDER, text_color=COLOR_TEXT).grid(row=row, column=1, sticky="e", pady=10,
                                                                            padx=(5, 5))
        help_btn = ctk.CTkButton(parent, text="?", width=26, height=26, corner_radius=13, fg_color="transparent",
                                 border_width=2, border_color=COLOR_BORDER, text_color=COLOR_BORDER,
                                 hover_color=COLOR_BG, font=ctk.CTkFont(weight="bold"))
        help_btn.grid(row=row, column=2, sticky="e", padx=(0, 0))
        ToolTip(help_btn, tooltip_text)

    def load_profile_into_editor(self, profile_name):
        if profile_name == CREATE_NEW_STR:
            self.var_name.set("Новая Винтовка")
            self.var_v0.set("850.0")
            self.var_drag.set("0.20")
            self.var_wind.set("1.0")

            for d_str, sv in self.scope_vars.items():
                sv.set("")  # Очищаем таблицу для нового оружия

            self.edit_status_label.configure(text="Настройте параметры и сохраните профиль.",
                                             text_color=COLOR_TEXT_MUTED)
            self.reset_delete_button()
            return

        if profile_name not in self.profiles: return
        data = self.profiles[profile_name]
        self.var_name.set(profile_name)

        v0 = float(data.get("v0", 850.0))
        k_drag = float(data.get("k_drag", 0.20))

        self.var_v0.set(str(v0))
        self.var_drag.set(str(k_drag))
        self.var_wind.set(str(data.get("wind_factor", 1.0)))

        st = data.get("scope_table", {})
        st_int = {}
        for k, v in st.items():
            if str(k).isdigit():
                st_int[int(k)] = float(v)

        # Динамически вычисляем все поля (до 2000м), даже если профиль их не содержит
        full_st = self.extrapolate_smooth(st_int, v0, k_drag)

        for d in range(100, 2100, 100):
            self.scope_vars[str(d)].set(str(full_st.get(d, "")))

        self.edit_status_label.configure(text=f"Профиль '{profile_name}' загружен. Пустые поля просчитаны.",
                                         text_color=COLOR_TEXT)
        self.reset_delete_button()

    def confirm_delete_profile(self):
        if self.delete_confirm_state:
            self.delete_profile()
            self.reset_delete_button()
        else:
            self.delete_confirm_state = True
            self.btn_delete_profile.configure(text="Точно удалить? (Нажми еще раз)", fg_color="#7A1C1C",
                                              border_color="#7A1C1C", text_color="#FFFFFF")
            self.delete_timer = self.root.after(3000, self.reset_delete_button)

    def reset_delete_button(self):
        self.delete_confirm_state = False
        self.btn_delete_profile.configure(text="Удалить профиль", fg_color=COLOR_BG, border_color=COLOR_BORDER,
                                          text_color=COLOR_TEXT)
        if hasattr(self, 'delete_timer') and self.delete_timer:
            self.root.after_cancel(self.delete_timer)
            self.delete_timer = None

    def save_current_profile(self):
        old_name = self.edit_weapon_var.get()
        new_name = self.var_name.get().strip()

        if not new_name or new_name == CREATE_NEW_STR:
            self.edit_status_label.configure(text="Введите корректное имя профиля!", text_color=COLOR_TEXT)
            return

        try:
            v0_val = float(self.var_v0.get().replace(',', '.'))
            drag_val = float(self.var_drag.get().replace(',', '.'))
            wind_val = float(self.var_wind.get().replace(',', '.'))

            entered_st = {}
            for d in range(100, 2100, 100):
                val_str = self.scope_vars[str(d)].get().strip()
                if val_str:
                    entered_st[d] = float(val_str.replace(',', '.'))

            # Автоматически достраиваем недостающие поля при сохранении
            full_table = self.extrapolate_smooth(entered_st, v0_val, drag_val)

            new_scope_table = {str(k): v for k, v in full_table.items()}

            # Обновляем UI, чтобы пользователь увидел финальный просчет
            for d in range(100, 2100, 100):
                self.scope_vars[str(d)].set(str(new_scope_table[str(d)]))

            profile_data = {
                "v0": v0_val,
                "k_drag": drag_val,
                "wind_factor": wind_val,
                "scope_table": new_scope_table
            }

        except ValueError:
            self.edit_status_label.configure(text="Ошибка: В полях должны быть только цифры!", text_color=COLOR_TEXT)
            return

        if old_name != new_name and old_name in self.profiles and old_name != CREATE_NEW_STR:
            del self.profiles[old_name]

        self.profiles[new_name] = profile_data
        self.save_profiles()
        self.refresh_dropdowns()
        self.edit_weapon_var.set(new_name)
        self.edit_status_label.configure(text="Профиль сохранен! (Пустые поля просчитаны)", text_color=COLOR_TEXT)

    def delete_profile(self):
        name = self.edit_weapon_var.get()
        if name == CREATE_NEW_STR: return
        if name in self.profiles:
            if len(self.profiles) <= 1:
                self.edit_status_label.configure(text="Нельзя удалить последний профиль!", text_color=COLOR_TEXT)
                return
            del self.profiles[name]
            self.save_profiles()
            self.refresh_dropdowns()
            self.edit_status_label.configure(text=f"Профиль '{name}' удален.", text_color=COLOR_TEXT)

    # Логика расчета
    def compute_ballistics(self, target, wind_params, current_time, target_num):
        distance = target["distance"]
        zero_dist = target["zero_dist"]
        delta_h = target["delta_h"]
        selected_weapon = target["weapon"]
        target_azimuth = target.get("azimuth", 0.0)
        profile = self.profiles.get(selected_weapon, DEFAULT_PROFILES["M40A5 (.308 Win / M61)"])

        v0 = profile.get("v0", 850.0)
        k_drag = profile.get("k_drag", 0.2)
        wind_factor = profile.get("wind_factor", 1.0)

        scope_table = profile.get("scope_table", DEFAULT_PROFILES["M40A5 (.308 Win / M61)"]["scope_table"])
        base_target_mil = self.get_mil_from_table(distance, scope_table)
        base_zero_mil = self.get_mil_from_table(zero_dist, scope_table)

        horiz_distance = math.sqrt(max(0, distance ** 2 - delta_h ** 2))
        cos_angle = horiz_distance / distance if distance > 0 else 1.0
        angle_deg = math.degrees(math.acos(cos_angle))

        headwind = 0.0
        crosswind = 0.0

        # Азимут на цель теперь берется из словаря самой цели (target_azimuth)
        if wind_params["tab"] == "Вектор ветра":
            rel_angle = (wind_params["wind_dir"] - target_azimuth) % 360
            crosswind = wind_params["wind_speed"] * math.sin(math.radians(rel_angle))
            headwind = wind_params["wind_speed"] * math.cos(math.radians(rel_angle))
        elif wind_params["tab"] == "Боковой":
            crosswind = wind_params["cw_speed"] if wind_params["cw_dir"] == "← СПРАВА" else -wind_params["cw_speed"]
        else:
            crosswind = wind_params["kac_cross"] if "<< Сносит ВЛЕВО" in wind_params["kac_cross_dir"] else -wind_params[
                "kac_cross"]
            headwind = wind_params["kac_head"] if "Встречный" in wind_params["kac_head_dir"] else -wind_params[
                "kac_head"]

        v0_eff = v0 - headwind
        if v0_eff < 100: v0_eff = 100
        headwind_drop_modifier = (v0 / v0_eff) ** 2

        drop_mil = (base_target_mil - base_zero_mil) * cos_angle * headwind_drop_modifier

        k_aero = k_drag / 1000.0
        if k_aero < 0.000001: k_aero = 0.000001
        time_of_flight = (math.exp(k_aero * distance) - 1) / (k_aero * v0_eff)

        drift_meters = crosswind * (time_of_flight - (distance / v0)) * wind_factor
        drift_mil = (drift_meters * 1000) / distance if distance > 0 else 0.0

        # Формирование данных для интерфейса станции (подробно) и HUD (компактно)
        if drop_mil > 0.05:
            target_pos_y = f"↓ Цель ВНИЗ на {drop_mil:.1f} MIL"
            y_aim = f"спустись по сетке на {drop_mil:.1f} MIL вниз"
            hud_y = f"↓ {drop_mil:.1f} MIL"
        elif drop_mil < -0.05:
            target_pos_y = f"↑ Цель ВВЕРХ на {abs(drop_mil):.1f} MIL"
            y_aim = f"поднимись по сетке на {abs(drop_mil):.1f} MIL вверх"
            hud_y = f"↑ {abs(drop_mil):.1f} MIL"
        else:
            target_pos_y = "БЕЗ ПАДЕНИЯ (Ноль)"
            y_aim = "оставайся на горизонтальной оси"
            hud_y = "↕  0.0 MIL"

        if crosswind > 0.05:
            wind_info = "Справа налево ←"
            target_pos_x = f"← Цель ВЛЕВО на {abs(drift_mil):.1f} MIL"
            aim_text = f"отведи мишень на {abs(drift_mil):.1f} MIL влево"
            hud_x = f"← {abs(drift_mil):.1f} MIL"
        elif crosswind < -0.05:
            wind_info = "Слева направо →"
            target_pos_x = f"→ Цель ВПРАВО на {abs(drift_mil):.1f} MIL"
            aim_text = f"отведи мишень на {abs(drift_mil):.1f} MIL вправо"
            hud_x = f"→ {abs(drift_mil):.1f} MIL"
        else:
            wind_info = "По ветру / Против / Штиль"
            target_pos_x = "БЕЗ БОКОВОГО СМЕЩЕНИЯ"
            aim_text = "строго по вертикальной линии"
            hud_x = "↔  0.0 MIL"

        if headwind > 0.5:
            hw_info = f"Встречный {abs(headwind):.1f} м/с"
        elif headwind < -0.5:
            hw_info = f"Попутный {abs(headwind):.1f} м/с"
        else:
            hw_info = "Прямого ветра нет"

        angle_info = f"Уклон {angle_deg:.1f}°" if angle_deg > 0.5 else "Равнина"

        target_name = f"ЦЕЛЬ {target_num}"
        pad = (40 - len(target_name) - 4) // 2
        block_str = "█" * pad
        target_header = f"{block_str} [ {target_name} ] {block_str}"

        instruction_text = (f"Где должна быть мишень на стекле:\nОт центрального креста {y_aim},\nзатем {aim_text}.\n")

        desc_text = ""
        desc = target.get("description", "")
        if desc: desc_text = f"Пометка: {desc}\n"

        res = (
            f"{target_header}\n"
            f"{desc_text}"
            f"Пересчет: {current_time} (Азимут: {target_azimuth:.0f}° | {distance:.0f}м)\n"
            f"─────────────────────────────\n"
            f"{selected_weapon.split(' ')[0]}\n"
            f"Пристрелка: {zero_dist:.0f}м | {angle_info}\n"
            f"Время полета: {time_of_flight:.2f} сек\n"
            f"Ветер: {wind_info} | {hw_info}\n"
            f"─────────────────────────────\n"
            f"ПОЛОЖЕНИЕ ЦЕЛИ НА СЕТКЕ:\n"
            f"   {target_pos_y}\n"
        )
        if target_pos_x != "БЕЗ БОКОВОГО СМЕЩЕНИЯ": res += f"   {target_pos_x}\n"
        res += f"─────────────────────────────\n{instruction_text}"

        # Формирование супер-компактного пакета для пересылки
        desc_str = f" | {desc}" if desc else f" | {distance:.0f}м"
        compact_payload = f"[{target_name}{desc_str}] t={time_of_flight:.2f}с\n    {hud_y}   |   {hud_x}"

        return res, compact_payload

    def calculate(self):
        try:
            current_time = datetime.now().strftime("%H:%M:%S")

            z_str = self.var_zero.get()
            d_str = self.var_dist.get().replace(',', '.')
            zero_dist = float(z_str)
            distance = float(d_str) if d_str else 0.0

            active_topo_tab = self.topo_tabs.get()
            if active_topo_tab == "Дальномер":
                dh_str = self.var_delta_h.get().replace(',', '.')
                delta_h = float(dh_str) if dh_str else 0.0
            else:
                sh_str = self.var_shooter_h.get().replace(',', '.')
                th_str = self.var_target_h.get().replace(',', '.')
                shooter_h = float(sh_str) if sh_str else 0.0
                target_h = float(th_str) if th_str else 0.0
                delta_h = target_h - shooter_h

            if distance <= 0 or zero_dist <= 0:
                self.set_result_text("Ошибка:\nДистанции должны быть больше нуля.")
                return

            if abs(delta_h) >= distance:
                self.set_result_text("Ошибка геометрии:\nПерепад высот не может быть\nбольше самой дистанции.")
                return

            selected_weapon = self.var_weapon.get()
            if selected_weapon not in self.profiles:
                return

            current_azimuth = self.safe_float(self.var_shoot_dir.get())
            target_desc = self.var_target_desc.get().strip()

            current_target = {
                "distance": distance,
                "zero_dist": zero_dist,
                "delta_h": delta_h,
                "weapon": selected_weapon,
                "description": target_desc,
                "azimuth": current_azimuth
            }

            wind_params = self.get_wind_params()
            logs = self.load_logs()

            # ЛОГИКА УНИКАЛЬНОСТИ ЦЕЛИ
            found = False
            for tgt in logs:
                # Если введена пометка и она совпадает -> обновляем эту цель полностью
                if target_desc and tgt.get("description") == target_desc:
                    tgt["distance"] = distance
                    tgt["zero_dist"] = zero_dist
                    tgt["delta_h"] = delta_h
                    tgt["weapon"] = selected_weapon
                    tgt["azimuth"] = current_azimuth
                    found = True
                    break
                # Если пометка пустая, ищем совпадение по всем параметрам
                elif not target_desc and not tgt.get("description") and tgt["distance"] == distance and tgt[
                    "delta_h"] == delta_h and tgt["weapon"] == selected_weapon and tgt.get(
                    "azimuth") == current_azimuth:
                    found = True
                    break

            if not found:
                logs.append(current_target)

            self.save_logs(logs)
            self.update_display(logs, wind_params, current_time)

        except ValueError:
            self.set_result_text("Ошибка ввода!\nПроверьте, что в полях только цифры.")


if __name__ == "__main__":
    root = ctk.CTk()
    app = UniversalBallisticStation(root)
    root.mainloop()
