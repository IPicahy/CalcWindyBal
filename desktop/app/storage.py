import json
import os
import tempfile

from app.constants import PROFILES_FILE, SESSION_LOGS_FILE, SESSION_WIND_FILE
from app.profiles_data import DEFAULT_PROFILES


def load_profiles():
    if os.path.exists(PROFILES_FILE):
        try:
            with open(PROFILES_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return DEFAULT_PROFILES.copy()
    return DEFAULT_PROFILES.copy()


def _ensure_dir(filepath):
    dir_name = os.path.dirname(filepath)
    if dir_name and not os.path.exists(dir_name):
        os.makedirs(dir_name, exist_ok=True)


def _atomic_write_json(filepath, data):
    _ensure_dir(filepath)
    dir_name = os.path.dirname(os.path.abspath(filepath))
    fd, tmp_path = tempfile.mkstemp(prefix=".tmp_", suffix=".json", dir=dir_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(data, f, ensure_ascii=False, indent=4)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp_path, filepath)
    except Exception:
        try:
            if os.path.exists(tmp_path):
                os.remove(tmp_path)
        except Exception:
            pass
        raise


def save_profiles(profiles):
    _atomic_write_json(PROFILES_FILE, profiles)


def load_logs():
    if os.path.exists(SESSION_LOGS_FILE):
        try:
            with open(SESSION_LOGS_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return []
    return []


def save_logs(logs):
    _atomic_write_json(SESSION_LOGS_FILE, logs)


def load_wind_state():
    """Загрузка глобальных параметров ветра из файла"""
    if os.path.exists(SESSION_WIND_FILE):
        try:
            with open(SESSION_WIND_FILE, "r", encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            return {}
    return {}


def save_wind_state_data(state):
    """Сохранение глобальных параметров ветра и настроек сессии в файл"""
    try:
        _atomic_write_json(SESSION_WIND_FILE, state)
    except Exception:
        pass
