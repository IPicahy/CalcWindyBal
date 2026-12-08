"""Build a Linux-compatible ZIP deployment archive for SprintHost shared hosting."""

from __future__ import annotations

import os
import sys
import zipfile
from pathlib import Path

if sys.platform == 'win32':
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except Exception:
        pass

WEB_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = WEB_DIR.parent
DIST_DIR = WEB_DIR / 'client' / 'dist'
PHP_API_DIR = WEB_DIR / 'hosting_php' / 'api'
OUTPUT_ZIP = PROJECT_ROOT / 'windy_calc_server_deploy.zip'

EXCLUDED_FILES = {
    '.secrets.php',
    '.secrets.json',
    '.schema_v3.ready',
    '.env',
    '.env.deploy',
    '.gitkeep',
}
EXCLUDED_SUFFIXES = (
    '.db',
    '.db-wal',
    '.db-shm',
    '.db-journal',
    '.log',
    '.bak',
)


def should_skip_file(filename: str) -> bool:
    """Return True if a file holds secrets, local DB state, or repo placeholders."""
    if filename in EXCLUDED_FILES:
        return True
    if filename.startswith('.schema_') and filename.endswith('.ready'):
        return True
    return filename.endswith(EXCLUDED_SUFFIXES)


def add_directory_to_zip(zf: zipfile.ZipFile, source_dir: Path, prefix: str = '') -> int:
    """Walk source_dir and write files into zf using POSIX forward-slash paths."""
    if not source_dir.is_dir():
        raise FileNotFoundError(f'Directory not found: {source_dir}')

    added = 0
    for root, dirs, files in os.walk(source_dir):
        dirs.sort()
        files.sort()
        root_path = Path(root)
        rel_dir = root_path.relative_to(source_dir)
        for filename in files:
            if should_skip_file(filename):
                continue
            local_file = root_path / filename
            rel_posix = (rel_dir / filename).as_posix()
            arcname = f'{prefix}/{rel_posix}' if prefix else rel_posix
            zf.write(local_file, arcname=arcname)
            added += 1
    return added


def main() -> None:
    if not (DIST_DIR / 'index.html').is_file():
        print(f'[ERROR] Production build missing: {DIST_DIR / "index.html"}', file=sys.stderr)
        sys.exit(1)
    if not PHP_API_DIR.is_dir():
        print(f'[ERROR] PHP API directory missing: {PHP_API_DIR}', file=sys.stderr)
        sys.exit(1)

    tmp_zip = OUTPUT_ZIP.with_suffix('.zip.tmp')
    if tmp_zip.exists():
        tmp_zip.unlink()

    with zipfile.ZipFile(tmp_zip, mode='w', compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
        dist_count = add_directory_to_zip(zf, DIST_DIR)
        api_count = add_directory_to_zip(zf, PHP_API_DIR, prefix='api')

    tmp_zip.replace(OUTPUT_ZIP)
    size_mb = OUTPUT_ZIP.stat().st_size / (1024.0 * 1024.0)
    print(
        f'Created {OUTPUT_ZIP} ({size_mb:.2f} MB): '
        f'{dist_count} frontend files + {api_count} API files'
    )


if __name__ == '__main__':
    main()
