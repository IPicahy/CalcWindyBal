import os
import sys
from ftplib import FTP, FTP_TLS

if sys.platform == 'win32':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DIST_DIR = os.path.join(BASE_DIR, 'client', 'dist')
PHP_API_DIR = os.path.join(BASE_DIR, 'hosting_php', 'api')
ENV_DEPLOY_PATH = os.path.join(BASE_DIR, '.env.deploy')

EXCLUDED_FILES = {
    '.secrets.php',
    '.secrets.json',
    '.schema_v3.ready',
    '.env',
    '.env.deploy',
}
EXCLUDED_SUFFIXES = (
    '.db',
    '.db-wal',
    '.db-shm',
    '.db-journal',
    '.log',
    '.bak',
)


def load_deploy_env(path):
    """Загружает переменные из локального файла .env.deploy (без перезаписи env)."""
    if not os.path.isfile(path):
        return
    try:
        with open(path, 'r', encoding='utf-8') as f:
            for raw_line in f:
                line = raw_line.strip()
                if not line or line.startswith('#') or '=' not in line:
                    continue
                key, val = line.split('=', 1)
                key = key.strip()
                val = val.strip().strip('"').strip("'")
                if key and key not in os.environ:
                    os.environ[key] = val
    except Exception as e:
        print(f"[ПРЕДУПРЕЖДЕНИЕ] Не удалось прочитать {path}: {e}")


load_deploy_env(ENV_DEPLOY_PATH)


def _split_candidates(env_key, defaults):
    raw = os.environ.get(env_key, '').strip()
    if raw:
        return [item.strip() for item in raw.split(',') if item.strip()]
    return defaults


HOST_CANDIDATES = _split_candidates('FTP_HOST', [])
USER_CANDIDATES = _split_candidates('FTP_USER', [])
FTP_PASS = os.environ.get('FTP_PASS', '').strip()
FTP_REMOTE_DIR = os.environ.get('FTP_REMOTE_DIR', '').strip()
SITE_URL = os.environ.get('SITE_URL', '').strip()


def try_login(ftp, user, password):
    try:
        ftp.login(user, password)
        return True
    except Exception as e:
        print(f"   [!] Ошибка логина под пользователем '{user}': {e}")
        return False


def connect_ftp():
    if not HOST_CANDIDATES or not USER_CANDIDATES or not FTP_PASS:
        print("\n" + "=" * 64)
        print("[ОШИБКА БЕЗОПАСНОСТИ] Не заданы FTP_HOST, FTP_USER или FTP_PASS.")
        print("Хранение учётных данных и хоста в deploy.py отключено.")
        print("Скопируйте web\\.env.deploy.example в web\\.env.deploy (исключён из Git)")
        print("и заполните:")
        print("    FTP_HOST=ftp.example.com")
        print("    FTP_USER=your_ftp_user")
        print("    FTP_PASS=your_ftp_password")
        print("    FTP_REMOTE_DIR=/domains/example.com/public_html")
        print("    SITE_URL=https://example.com")
        print("=" * 64 + "\n")
        sys.exit(1)

    print("[1/4] Подключение к FTP SprintHost...")
    allow_plaintext = os.environ.get('ALLOW_PLAINTEXT_FTP', '0') == '1'
    schemes = (True, False) if allow_plaintext else (True,)

    for host in HOST_CANDIDATES:
        print(f"\n--- Пробуем адрес: {host} ---")
        for tls in schemes:
            label = "FTPS (TLS)" if tls else "Стандартный FTP (ALLOW_PLAINTEXT_FTP=1)"
            for user in USER_CANDIDATES:
                ftp = None
                try:
                    print(f" -> {label} к {host} для '{user}'...")
                    ftp = FTP_TLS() if tls else FTP()
                    ftp.connect(host, 21, timeout=15)
                    ftp.set_pasv(True)
                    if try_login(ftp, user, FTP_PASS):
                        if tls:
                            ftp.prot_p()
                        print(f" -> Успешное подключение ({label})!")
                        return ftp
                    ftp.close()
                except Exception as e:
                    if ftp is not None:
                        try:
                            ftp.close()
                        except Exception:
                            pass
                    print(f"   [!] {label}: {type(e).__name__}: {e}")
                    if isinstance(e, TimeoutError) or 'timed out' in str(e).lower():
                        break

    print("\n" + "=" * 60)
    print("[ОШИБКА] Не удалось подключиться по FTPS (или сервер не поддерживает TLS).")
    print("Если хостинг требует открытый FTP, запустите с ALLOW_PLAINTEXT_FTP=1,")
    print("либо загрузите архив через защищённый файловый менеджер панели хостинга.")
    print("=" * 60 + "\n")
    sys.exit(1)

def ensure_remote_dir(ftp, dir_name):
    try:
        ftp.mkd(dir_name)
    except Exception:
        pass

def navigate_to_target_dir(ftp):
    print(f"[2/4] Поиск рабочей директории сайта...")
    pwd = ftp.pwd()
    print(f" -> Текущая папка: {pwd}")
    
    candidate_paths = []
    if FTP_REMOTE_DIR:
        candidate_paths.append(FTP_REMOTE_DIR)
    candidate_paths.append('public_html')
    
    for path in candidate_paths:
        try:
            ftp.cwd(path)
            print(f" -> Перешли в директорию: {ftp.pwd()}")
            return
        except Exception:
            pass

    try:
        items = ftp.nlst()
        if 'domains' in items:
            ftp.cwd('domains')
            subitems = ftp.nlst()
            target_domain = subitems[0] if subitems else None
            if target_domain:
                ftp.cwd(target_domain)
                if 'public_html' in ftp.nlst():
                    ftp.cwd('public_html')
        elif 'public_html' in items:
            ftp.cwd('public_html')
    except Exception as e:
        print(f" -> Навигация: {e}")

    print(f" -> Рабочая папка: {ftp.pwd()}")

def clean_stale_assets(ftp):
    """Удаляет устаревшие хэшированные бандлы в удалённой папке assets."""
    local_assets = os.path.join(DIST_DIR, 'assets')
    if not os.path.isdir(local_assets):
        return
    expected = set(os.listdir(local_assets))
    base_pwd = ftp.pwd()
    try:
        ftp.cwd('assets')
        remote_items = ftp.nlst()
        for item in remote_items:
            name = os.path.basename(item.rstrip('/'))
            if name in ('.', '..') or not name:
                continue
            if name not in expected:
                try:
                    ftp.delete(name)
                    print(f" -> Удалён устаревший ассет: assets/{name}")
                except Exception as e:
                    print(f" -> Не удалось удалить assets/{name}: {e}")
    except Exception:
        pass
    finally:
        try:
            ftp.cwd(base_pwd)
        except Exception:
            pass


def should_skip_file(filename):
    return filename in EXCLUDED_FILES or filename.endswith(EXCLUDED_SUFFIXES)


def upload_directory_tree(ftp, local_dir, remote_prefix=None):
    if not os.path.isdir(local_dir):
        return 0
    file_list = []
    for root, dirs, files in os.walk(local_dir):
        for f in files:
            if should_skip_file(f):
                continue
            file_list.append(os.path.join(root, f))

    total_files = len(file_list)
    uploaded_files = 0
    base_pwd = ftp.pwd()

    try:
        if remote_prefix:
            for part in remote_prefix.split('/'):
                ensure_remote_dir(ftp, part)
                ftp.cwd(part)

        for root, dirs, files in os.walk(local_dir):
            rel_path = os.path.relpath(root, local_dir).replace('\\', '/')
            if rel_path != '.':
                for part in rel_path.split('/'):
                    ensure_remote_dir(ftp, part)
                    ftp.cwd(part)

            for filename in files:
                if should_skip_file(filename):
                    continue
                local_filepath = os.path.join(root, filename)
                filesize_kb = os.path.getsize(local_filepath) / 1024
                display_rel = os.path.join(rel_path, filename) if rel_path != '.' else filename
                display_path = os.path.join(remote_prefix, display_rel) if remote_prefix else display_rel
                print(f"  [{uploaded_files+1}/{total_files}] Загрузка {display_path} ({filesize_kb:.1f} KB)...")
                with open(local_filepath, 'rb') as f:
                    ftp.storbinary(f"STOR {filename}", f)
                uploaded_files += 1

            if rel_path != '.':
                for _ in rel_path.split('/'):
                    ftp.cwd('..')
    finally:
        try:
            ftp.cwd(base_pwd)
        except Exception:
            pass

    return uploaded_files


def upload_files(ftp):
    navigate_to_target_dir(ftp)
    clean_stale_assets(ftp)

    print(f"[3/4] Загрузка файлов сайта из {DIST_DIR}...")
    upload_directory_tree(ftp, DIST_DIR)
    if os.path.isdir(PHP_API_DIR):
        print(f"[3.5/4] Загрузка PHP + SQLite API из {PHP_API_DIR}...")
        upload_directory_tree(ftp, PHP_API_DIR, remote_prefix='api')

    print("[4/4] Загрузка успешно завершена!")

def main():
    if not os.path.exists(DIST_DIR):
        print(f"[ОШИБКА] Папка {DIST_DIR} не найдена.")
        sys.exit(1)

    ftp = connect_ftp()
    try:
        upload_files(ftp)
    finally:
        try:
            ftp.quit()
        except Exception:
            pass

    print("\n============================================================")
    print("  ГОТОВО! Сайт успешно опубликован на хостинге.")
    if SITE_URL:
        print(f"  👉 {SITE_URL}")
    print("============================================================\n")

if __name__ == '__main__':
    main()
