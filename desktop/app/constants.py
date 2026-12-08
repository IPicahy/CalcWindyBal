import os
import sys


def get_base_path():
    """Возвращает базовый путь к ресурсам приложения.

    При запуске из PyInstaller exe — путь к папке, где лежит exe.
    При запуске из исходников — корень проекта.
    """
    if getattr(sys, 'frozen', False):
        # Упакованный exe — используем папку рядом с exe для записываемых данных
        return os.path.dirname(sys.executable)
    else:
        # Запуск из исходников — корень проекта (на уровень выше app/)
        return os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))


def get_data_path(relative_path):
    """Возвращает абсолютный путь к файлу данных."""
    return os.path.join(get_base_path(), relative_path)


# Цветовая палитра (RGBA 0-255 для Dear PyGui)
def hex_to_rgba(hex_color, alpha=255):
    """Конвертирует HEX-цвет (#RRGGBB) в RGBA-кортеж для Dear PyGui."""
    hex_color = hex_color.lstrip("#")
    r = int(hex_color[0:2], 16)
    g = int(hex_color[2:4], 16)
    b = int(hex_color[4:6], 16)
    return (r, g, b, alpha)


# HEX-значения (для tkinter overlays и совместимости)
COLOR_BG_HEX = "#181614"
COLOR_CARD_HEX = "#2b292b"
COLOR_BORDER_HEX = "#92817b"
COLOR_ACCENT_HEX = "#aca6a6"
COLOR_TEXT_MUTED_HEX = "#aca6a6"
COLOR_TEXT_HEX = "#e5ecf3"
COLOR_HUD_HEX = "#e5ecf3"

# RGBA для Dear PyGui
COLOR_BG = hex_to_rgba(COLOR_BG_HEX)
COLOR_CARD = hex_to_rgba(COLOR_CARD_HEX)
COLOR_BORDER = hex_to_rgba(COLOR_BORDER_HEX)
COLOR_ACCENT = hex_to_rgba(COLOR_ACCENT_HEX)
COLOR_TEXT_MUTED = hex_to_rgba(COLOR_TEXT_MUTED_HEX)
COLOR_TEXT = hex_to_rgba(COLOR_TEXT_HEX)
COLOR_HUD = hex_to_rgba(COLOR_HUD_HEX)
COLOR_ROW_ALT = hex_to_rgba(COLOR_CARD_HEX)
COLOR_ERROR = hex_to_rgba("#FF4C4C")
COLOR_SUCCESS = hex_to_rgba("#2ECC71")
COLOR_DELETE_CONFIRM = hex_to_rgba("#7A1C1C")

CREATE_NEW_STR = "[Создать новый профиль]"

PROFILES_FILE = get_data_path("app/data/profiles.json")
SESSION_LOGS_FILE = get_data_path("app/data/session_logs.json")
SESSION_WIND_FILE = get_data_path("app/data/session_wind.json")
