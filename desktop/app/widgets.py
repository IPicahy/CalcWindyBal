import dearpygui.dearpygui as dpg

from app.constants import COLOR_TEXT_MUTED


def add_tooltip(parent, text):
    """Добавить всплывающую подсказку к элементу Dear PyGui."""
    with dpg.tooltip(parent):
        dpg.add_text(text, color=COLOR_TEXT_MUTED, wrap=300)
