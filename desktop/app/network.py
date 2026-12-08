import hashlib
import hmac
import ipaddress
import json
import os
import queue
import socket
import threading

import dearpygui.dearpygui as dpg

from app.constants import COLOR_HUD, COLOR_BG, COLOR_TEXT

MAX_HUD_TEXT_LEN = 4096
MAX_UDP_PAYLOAD_BYTES = 8192


def _get_udp_secret() -> bytes | None:
    secret = os.environ.get("WINDY_UDP_SECRET", "").strip()
    return secret.encode("utf-8") if secret else None


def _is_valid_target_ipv4(ip_str: str) -> bool:
    try:
        addr = ipaddress.ip_address(ip_str)
    except ValueError:
        return False
    if addr.version != 4:
        return False
    if addr.is_multicast or addr.is_unspecified:
        return False
    # Block broadcast address 255.255.255.255
    if str(addr) == "255.255.255.255":
        return False
    return True


class NetworkMixin:
    """Mixin-класс для сетевых функций (HUD, UDP прием/отправка)."""

    def toggle_network(self, sender=None, app_data=None):
        choice = app_data if app_data else self.val_net_role
        self.val_net_role = choice

        if choice == "Стрелок (Прием)":
            # Показать shooter, скрыть spotter
            if hasattr(self, 'tag_net_shooter_group') and self.tag_net_shooter_group:
                dpg.configure_item(self.tag_net_shooter_group, show=True)
            if hasattr(self, 'tag_net_spotter_group') and self.tag_net_spotter_group:
                dpg.configure_item(self.tag_net_spotter_group, show=False)

            if not self.is_listening:
                self.start_listening()
                net_msg = (
                    "[СЕТЬ] РЕЖИМ 'СТРЕЛОК' АКТИВИРОВАН.\n"
                    "Окно HUD появится автоматически при получении данных.\n"
                    "─────────────────────────────\n"
                )
                current = dpg.get_value(self.tag_result_text) if self.tag_result_text else ""
                self.set_result_text(net_msg + current)

        elif choice == "Споттер (Отправка)":
            if hasattr(self, 'tag_net_shooter_group') and self.tag_net_shooter_group:
                dpg.configure_item(self.tag_net_shooter_group, show=False)
            if hasattr(self, 'tag_net_spotter_group') and self.tag_net_spotter_group:
                dpg.configure_item(self.tag_net_spotter_group, show=True)
            self.stop_listening()
        else:
            # Одиночка
            if hasattr(self, 'tag_net_shooter_group') and self.tag_net_shooter_group:
                dpg.configure_item(self.tag_net_shooter_group, show=False)
            if hasattr(self, 'tag_net_spotter_group') and self.tag_net_spotter_group:
                dpg.configure_item(self.tag_net_spotter_group, show=False)
            self.stop_listening()

    def start_listening(self):
        self.is_listening = True
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            self.sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        except OSError:
            pass
        self.sock.settimeout(1.0)
        self.sock.bind(("0.0.0.0", 45000))
        self._net_queue = queue.Queue(maxsize=64)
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
        """Создать HUD окно внутри DPG."""
        if dpg.does_item_exist("hud_window"):
            dpg.delete_item("hud_window")

        with dpg.window(
            tag="hud_window",
            label="HUD",
            no_title_bar=True,
            no_resize=True,
            no_move=False,
            no_collapse=True,
            no_close=True,
            no_background=False,
            pos=[20, 20],
            width=400,
            height=200,
            show=False
        ):
            with dpg.theme() as hud_theme:
                with dpg.theme_component(dpg.mvAll):
                    dpg.add_theme_color(dpg.mvThemeCol_WindowBg, (0, 0, 0, 200))
                    dpg.add_theme_color(dpg.mvThemeCol_Border, COLOR_HUD)
                    dpg.add_theme_color(dpg.mvThemeCol_Text, COLOR_HUD)
                    dpg.add_theme_style(dpg.mvStyleVar_WindowBorderSize, 2)
            dpg.bind_item_theme("hud_window", hud_theme)

            self.tag_hud_label = dpg.add_text("", wrap=380)

    def clear_shooter_hud(self):
        if dpg.does_item_exist("hud_window"):
            dpg.configure_item("hud_window", show=False)

    def listen_loop(self):
        while self.is_listening:
            try:
                data, addr = self.sock.recvfrom(MAX_UDP_PAYLOAD_BYTES)
            except socket.timeout:
                continue
            except OSError:
                break
            if not data:
                continue
            try:
                text = data.decode("utf-8", errors="replace")
                if self._net_queue.full():
                    try:
                        self._net_queue.get_nowait()
                    except queue.Empty:
                        pass
                self._net_queue.put_nowait(text)
            except Exception:
                continue

    def process_network_queue(self):
        """Вызывается из render loop для обработки сетевых данных."""
        if not hasattr(self, '_net_queue'):
            return
        while not self._net_queue.empty():
            try:
                text = self._net_queue.get_nowait()
                self.update_hud(text)
            except Exception:
                break

    def update_hud(self, text):
        try:
            data = json.loads(text)
        except Exception:
            return
        if not isinstance(data, dict):
            return

        secret = _get_udp_secret()
        if secret is not None:
            sig = data.get("hmac")
            if not isinstance(sig, str):
                return
            canonical = json.dumps(
                {"action": data.get("action"), "content": data.get("content", "")},
                ensure_ascii=False,
                sort_keys=True,
            ).encode("utf-8")
            expected = hmac.new(secret, canonical, hashlib.sha256).hexdigest()
            if not hmac.compare_digest(sig, expected):
                return

        if data.get("action") == "clear" or not data.get("content"):
            self.clear_shooter_hud()
        elif data.get("action") == "update_all":
            content = data.get("content", "")
            if not isinstance(content, str) or not content:
                self.clear_shooter_hud()
                return
            content = content[:MAX_HUD_TEXT_LEN]

            if not dpg.does_item_exist("hud_window"):
                self.create_hud_window()

            if hasattr(self, 'tag_hud_label') and dpg.does_item_exist(self.tag_hud_label):
                dpg.set_value(self.tag_hud_label, content)

            dpg.configure_item("hud_window", show=True)

    def send_all_targets_via_net(self, display_text):
        ip = self.val_net_ip.strip()
        if not _is_valid_target_ipv4(ip):
            return

        content = str(display_text)[:MAX_HUD_TEXT_LEN] if display_text else ""
        payload = (
            {"action": "update_all", "content": content}
            if content
            else {"action": "clear"}
        )
        secret = _get_udp_secret()
        if secret is not None:
            canonical = json.dumps(
                {"action": payload["action"], "content": payload.get("content", "")},
                ensure_ascii=False,
                sort_keys=True,
            ).encode("utf-8")
            payload["hmac"] = hmac.new(secret, canonical, hashlib.sha256).hexdigest()

        try:
            send_sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
            send_sock.settimeout(2.0)
            json_data = json.dumps(payload, ensure_ascii=False)
            send_sock.sendto(json_data.encode("utf-8"), (ip, 45000))
            send_sock.close()
        except Exception:
            pass
