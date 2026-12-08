# -*- coding: utf-8 -*-
"""
Универсальный скрипт внешнего технического и SEO-аудита развёрнутого сайта «Windy Calc Web».

Проверяет:
  1. Доступность маршрутов, HTTP-статусы, цепочку редиректов, TTFB, размер и сжатие (gzip).
  2. SEO-метатеги (<title>, description, viewport, canonical, OpenGraph, Schema.org JSON-LD, счётчик Метрики 114533282).
  3. Обработку несуществующей страницы (HTTP 404).
  4. Наличие и корректность /robots.txt и /sitemap.xml.
  5. HTTP-заголовки безопасности, кэширования и поддержку HTTPS/TLS.
  6. Стабильность TTFB по серии повторных запросов и отклик API-эндпоинтов.
  7. Валидацию реального HTML5-документа через W3C Nu HTML Checker.
  8. Профилирование производительности и SEO через Lighthouse CLI (Desktop и Mobile).

Сохраняет подробные отчёты в каталог utils/audit_results/:
  - latest_report.md   (удобный отчёт с таблицами)
  - latest_report.json (полные структурированные данные)
  - lighthouse/        (JSON и HTML отчёты Lighthouse)
"""

from __future__ import annotations

import argparse
import gzip
import json
import os
import re
import shutil
import ssl
import statistics
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import Any


DEFAULT_URL = os.getenv("AUDIT_URL", "http://localhost:3001")
DEFAULT_ROUTES = ["/", "/about", "/sniper", "/mortar", "/map", "/editor", "/network", "/hub"]
DEFAULT_TIMEOUT = 15
DEFAULT_RUNS = 5
USER_AGENT = "WindyCalc-SiteAudit/1.0 (+https://validator.w3.org/)"

SECURITY_HEADERS = [
    "Strict-Transport-Security",
    "Content-Security-Policy",
    "X-Content-Type-Options",
    "X-Frame-Options",
    "Referrer-Policy",
    "Permissions-Policy",
    "Cache-Control",
    "Content-Encoding",
    "Server",
    "X-Powered-By",
]


def configure_console_encoding() -> None:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            try:
                stream.reconfigure(encoding="utf-8", errors="replace")
            except Exception:
                pass


class SeoHtmlParser(HTMLParser):
    """Извлекает основные SEO-элементы и теги разметки из HTML-документа."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._in_title = False
        self._title_parts: list[str] = []
        self._in_h1 = False
        self._h1_parts: list[str] = []
        self.h1_list: list[str] = []
        self.description: str = ""
        self.viewport: str = ""
        self.robots_meta: str = ""
        self.canonical: str = ""
        self.og_tags: dict[str, str] = {}
        self.twitter_tags: dict[str, str] = {}
        self.json_ld_count: int = 0
        self.lang: str = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attr_map = {k.lower(): (v or "") for k, v in attrs}
        t = tag.lower()
        if t == "html" and attr_map.get("lang"):
            self.lang = attr_map["lang"]
        elif t == "title":
            self._in_title = True
        elif t == "h1":
            self._in_h1 = True
            self._h1_parts = []
        elif t == "meta":
            name = attr_map.get("name", "").lower()
            prop = attr_map.get("property", "").lower()
            content = attr_map.get("content", "")
            if name == "description":
                self.description = content
            elif name == "viewport":
                self.viewport = content
            elif name == "robots":
                self.robots_meta = content
            elif prop.startswith("og:"):
                self.og_tags[prop] = content
            elif name.startswith("twitter:") or prop.startswith("twitter:"):
                key = name or prop
                self.twitter_tags[key] = content
        elif t == "link":
            rel = attr_map.get("rel", "").lower().split()
            if "canonical" in rel:
                self.canonical = attr_map.get("href", "")
        elif t == "script":
            if attr_map.get("type", "").lower() == "application/ld+json":
                self.json_ld_count += 1

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t == "title":
            self._in_title = False
        elif t == "h1" and self._in_h1:
            self._in_h1 = False
            text = " ".join("".join(self._h1_parts).split())
            if text:
                self.h1_list.append(text)

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self._title_parts.append(data)
        if self._in_h1:
            self._h1_parts.append(data)

    @property
    def title(self) -> str:
        return " ".join("".join(self._title_parts).split())


def decode_body(raw_bytes: bytes, content_encoding: str | None) -> str:
    data = raw_bytes
    if content_encoding and "gzip" in content_encoding.lower():
        try:
            data = gzip.decompress(raw_bytes)
        except Exception:
            pass
    return data.decode("utf-8", errors="replace")


def fetch_url(url: str, timeout: int, extra_headers: dict[str, str] | None = None) -> dict[str, Any]:
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Encoding": "gzip, deflate",
    }
    if extra_headers:
        headers.update(extra_headers)

    req = urllib.request.Request(url, headers=headers, method="GET")
    t0 = time.perf_counter()
    status = None
    final_url = url
    resp_headers: dict[str, str] = {}
    raw_bytes = b""
    ttfb_ms = None
    error_msg = None

    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status = resp.getcode()
            final_url = resp.geturl()
            resp_headers = {k: v for k, v in resp.headers.items()}
            first = resp.read(1)
            ttfb_ms = round((time.perf_counter() - t0) * 1000, 1)
            raw_bytes = first + resp.read()
    except urllib.error.HTTPError as e:
        status = e.code
        final_url = e.geturl()
        resp_headers = {k: v for k, v in e.headers.items()} if e.headers else {}
        ttfb_ms = round((time.perf_counter() - t0) * 1000, 1)
        try:
            raw_bytes = e.read()
        except Exception:
            raw_bytes = b""
    except Exception as e:
        error_msg = f"{type(e).__name__}: {e}"

    total_ms = round((time.perf_counter() - t0) * 1000, 1)
    ce = next((v for k, v in resp_headers.items() if k.lower() == "content-encoding"), None)
    text = decode_body(raw_bytes, ce) if raw_bytes else ""

    return {
        "request_url": url,
        "final_url": final_url,
        "status": status,
        "ttfb_ms": ttfb_ms,
        "total_ms": total_ms,
        "wire_bytes": len(raw_bytes),
        "decoded_bytes": len(text.encode("utf-8")) if text else 0,
        "headers": resp_headers,
        "body_text": text,
        "error": error_msg,
    }


def analyze_html_route(base_url: str, route: str, timeout: int) -> dict[str, Any]:
    url = urllib.parse.urljoin(base_url.rstrip("/") + "/", route.lstrip("/")) if route != "/" else base_url.rstrip("/") + "/"
    res = fetch_url(url, timeout=timeout)
    parser = SeoHtmlParser()
    if res["body_text"]:
        try:
            parser.feed(res["body_text"])
        except Exception:
            pass

    body_lower = res["body_text"].lower()
    has_metrika = "114533282" in res["body_text"] or "mc.yandex.ru/metrika" in body_lower
    has_noscript_img = "mc.yandex.ru/watch/114533282" in body_lower
    has_root_div = 'id="root"' in body_lower or "id='root'" in body_lower
    lower_headers = {k.lower(): v for k, v in res["headers"].items()}

    return {
        "route": route,
        "request_url": res["request_url"],
        "final_url": res["final_url"],
        "redirected": res["final_url"].rstrip("/") != res["request_url"].rstrip("/"),
        "status": res["status"],
        "ttfb_ms": res["ttfb_ms"],
        "total_ms": res["total_ms"],
        "wire_bytes": res["wire_bytes"],
        "decoded_bytes": res["decoded_bytes"],
        "content_encoding": lower_headers.get("content-encoding", "none"),
        "cache_control": lower_headers.get("cache-control", ""),
        "lang": parser.lang,
        "title": parser.title,
        "title_len": len(parser.title),
        "description": parser.description,
        "description_len": len(parser.description),
        "viewport": parser.viewport,
        "robots_meta": parser.robots_meta,
        "canonical": parser.canonical,
        "h1_count": len(parser.h1_list),
        "og_count": len(parser.og_tags),
        "twitter_count": len(parser.twitter_tags),
        "json_ld_count": parser.json_ld_count,
        "has_metrika_114533282": has_metrika,
        "has_metrika_noscript": has_noscript_img,
        "has_spa_root": has_root_div,
        "error": res["error"],
    }


def check_security_and_https(base_url: str, headers: dict[str, str], timeout: int) -> dict[str, Any]:
    lower_headers = {k.lower(): v for k, v in headers.items()}
    header_report = {}
    for h in SECURITY_HEADERS:
        val = lower_headers.get(h.lower())
        header_report[h] = val if val is not None else None

    parsed = urllib.parse.urlparse(base_url)
    host = parsed.hostname or ""
    https_probe: dict[str, Any] = {"host": host, "tls_ok": False, "https_status": None, "error": None}
    if host:
        https_url = f"https://{host}/"
        ctx = ssl.create_default_context()
        req = urllib.request.Request(https_url, headers={"User-Agent": USER_AGENT}, method="HEAD")
        t0 = time.perf_counter()
        try:
            with urllib.request.urlopen(req, timeout=min(timeout, 10), context=ctx) as resp:
                https_probe["tls_ok"] = True
                https_probe["https_status"] = resp.getcode()
                https_probe["final_url"] = resp.geturl()
                https_probe["time_ms"] = round((time.perf_counter() - t0) * 1000, 1)
        except urllib.error.HTTPError as e:
            https_probe["tls_ok"] = True
            https_probe["https_status"] = e.code
            https_probe["final_url"] = e.geturl()
            https_probe["time_ms"] = round((time.perf_counter() - t0) * 1000, 1)
        except Exception as e:
            https_probe["error"] = f"{type(e).__name__}: {e}"

    return {"headers": header_report, "https_probe": https_probe}


def check_robots_and_sitemap(base_url: str, timeout: int) -> dict[str, Any]:
    robots_url = base_url.rstrip("/") + "/robots.txt"
    sitemap_url = base_url.rstrip("/") + "/sitemap.xml"

    r_res = fetch_url(robots_url, timeout=timeout)
    r_text = r_res["body_text"]
    r_ok = r_res["status"] == 200 and ("user-agent" in r_text.lower())
    r_has_sitemap = "sitemap:" in r_text.lower()

    s_res = fetch_url(sitemap_url, timeout=timeout)
    s_text = s_res["body_text"]
    s_xml_valid = False
    s_url_count = 0
    s_xml_error = None
    if s_res["status"] == 200 and s_text.strip():
        try:
            root = ET.fromstring(s_text)
            s_xml_valid = True
            s_url_count = sum(1 for el in root.iter() if el.tag.endswith("url"))
        except Exception as e:
            s_xml_error = str(e)

    return {
        "robots": {
            "url": robots_url,
            "status": r_res["status"],
            "valid_structure": r_ok,
            "has_sitemap_directive": r_has_sitemap,
            "bytes": r_res["decoded_bytes"],
            "preview": "\n".join(r_text.splitlines()[:12]),
            "error": r_res["error"],
        },
        "sitemap": {
            "url": sitemap_url,
            "status": s_res["status"],
            "valid_xml": s_xml_valid,
            "url_count": s_url_count,
            "xml_error": s_xml_error,
            "bytes": s_res["decoded_bytes"],
            "error": s_res["error"],
        },
    }


def benchmark_ttfb(base_url: str, runs: int, timeout: int) -> dict[str, Any]:
    target = base_url.rstrip("/") + "/about"
    samples: list[dict[str, Any]] = []
    ttfb_values: list[float] = []
    for i in range(runs):
        r = fetch_url(target, timeout=timeout, extra_headers={"Cache-Control": "no-cache", "Pragma": "no-cache"})
        samples.append({"run": i + 1, "status": r["status"], "ttfb_ms": r["ttfb_ms"], "total_ms": r["total_ms"], "error": r["error"]})
        if r["ttfb_ms"] is not None and r["error"] is None:
            ttfb_values.append(r["ttfb_ms"])

    stats: dict[str, Any] = {"target_url": target, "runs": runs, "samples": samples}
    if ttfb_values:
        stats.update({
            "min_ms": round(min(ttfb_values), 1),
            "avg_ms": round(statistics.mean(ttfb_values), 1),
            "median_ms": round(statistics.median(ttfb_values), 1),
            "max_ms": round(max(ttfb_values), 1),
        })
    return stats


def check_api_endpoints(base_url: str, timeout: int) -> list[dict[str, Any]]:
    endpoints = ["/api/health", "/api/community/maps"]
    results = []
    for ep in endpoints:
        url = base_url.rstrip("/") + ep
        r = fetch_url(url, timeout=timeout, extra_headers={"Accept": "application/json"})
        is_json = False
        if r["body_text"]:
            try:
                json.loads(r["body_text"])
                is_json = True
            except Exception:
                pass
        results.append({
            "endpoint": ep,
            "url": url,
            "status": r["status"],
            "ttfb_ms": r["ttfb_ms"],
            "total_ms": r["total_ms"],
            "is_json": is_json,
            "bytes": r["decoded_bytes"],
            "error": r["error"],
        })
    return results


def run_w3c_validator(html_text: str, timeout: int) -> dict[str, Any]:
    if not html_text.strip():
        return {"ok": False, "error": "Пустой HTML для проверки"}

    endpoint = "https://validator.w3.org/nu/?out=json"
    req = urllib.request.Request(
        endpoint,
        data=html_text.encode("utf-8"),
        headers={
            "Content-Type": "text/html; charset=utf-8",
            "User-Agent": USER_AGENT,
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=max(timeout, 25)) as resp:
            payload = json.loads(resp.read().decode("utf-8", errors="replace"))
    except Exception as e:
        return {"ok": False, "error": f"{type(e).__name__}: {e}"}

    messages = payload.get("messages", [])
    errors = [m for m in messages if m.get("type") == "error"]
    warnings = [m for m in messages if m.get("type") == "info" and m.get("subType") == "warning"]
    infos = [m for m in messages if m.get("type") == "info" and m.get("subType") != "warning"]

    return {
        "ok": True,
        "errors": len(errors),
        "warnings": len(warnings),
        "info": len(infos),
        "messages": [
            {
                "type": m.get("subType") or m.get("type"),
                "line": m.get("lastLine"),
                "message": m.get("message"),
            }
            for m in messages[:20]
        ],
    }


def find_browser_executable() -> str | None:
    env_path = os.environ.get("CHROME_PATH")
    candidates = [
        env_path,
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
        shutil.which("msedge"),
        shutil.which("chrome"),
        shutil.which("google-chrome"),
    ]
    for c in candidates:
        if c and os.path.isfile(c):
            return c
    return None


def find_npx_executable() -> str | None:
    return shutil.which("npx.cmd") or shutil.which("npx")


def run_lighthouse_mode(target_url: str, mode: str, lh_dir: Path, browser_path: str, npx_path: str) -> dict[str, Any]:
    lh_dir.mkdir(parents=True, exist_ok=True)
    out_base = lh_dir / mode
    json_path = Path(f"{out_base}.report.json")
    html_path = Path(f"{out_base}.report.html")

    cmd = [
        npx_path,
        "-y",
        "lighthouse",
        target_url,
        "--output=json",
        "--output=html",
        f"--output-path={out_base}",
        '--chrome-flags=--headless=new --no-sandbox --ignore-certificate-errors --disable-features=HttpsUpgrades,HttpsFirstBalancedModeAutoEnable',
        "--quiet",
    ]
    if mode == "desktop":
        cmd.append("--preset=desktop")

    env = os.environ.copy()
    env["CHROME_PATH"] = browser_path

    try:
        proc = subprocess.run(cmd, env=env, capture_output=True, text=True, timeout=180, encoding="utf-8", errors="replace")
    except Exception as e:
        return {"mode": mode, "ok": False, "error": f"{type(e).__name__}: {e}"}

    if proc.returncode != 0 or not json_path.is_file():
        return {
            "mode": mode,
            "ok": False,
            "returncode": proc.returncode,
            "error": (proc.stderr or proc.stdout or "Lighthouse не сформировал JSON-отчёт").strip()[:500],
        }

    data = json.loads(json_path.read_text(encoding="utf-8", errors="replace"))
    cats = data.get("categories", {})
    audits = data.get("audits", {})

    def score_of(cat_key: str) -> int | None:
        raw = cats.get(cat_key, {}).get("score")
        return round(raw * 100) if raw is not None else None

    def metric_of(audit_key: str) -> dict[str, Any]:
        item = audits.get(audit_key, {})
        return {
            "display": item.get("displayValue"),
            "numeric": round(item["numericValue"], 2) if isinstance(item.get("numericValue"), (int, float)) else None,
        }

    return {
        "mode": mode,
        "ok": True,
        "target_url": data.get("finalDisplayedUrl") or target_url,
        "json_report": str(json_path),
        "html_report": str(html_path),
        "scores": {
            "performance": score_of("performance"),
            "accessibility": score_of("accessibility"),
            "best_practices": score_of("best-practices"),
            "seo": score_of("seo"),
        },
        "metrics": {
            "fcp": metric_of("first-contentful-paint"),
            "lcp": metric_of("largest-contentful-paint"),
            "tbt": metric_of("total-blocking-time"),
            "cls": metric_of("cumulative-layout-shift"),
            "speed_index": metric_of("speed-index"),
            "server_response_time": metric_of("server-response-time"),
        },
    }


def render_markdown_report(report: dict[str, Any]) -> str:
    lines: list[str] = []
    lines.append("# Отчёт технического и SEO-аудита «Windy Calc Web»")
    lines.append("")
    lines.append(f"- **Проверяемый URL:** `{report['base_url']}`")
    lines.append(f"- **Дата проверки:** `{report['timestamp']}`")
    lines.append("")

    # 1. Маршруты
    lines.append("## 1. Проверка маршрутов, TTFB и SEO-метатегов")
    lines.append("")
    lines.append("| Маршрут | HTTP | TTFB (мс) | Всего (мс) | Размер (wire / decoded) | Gzip | `<title>` | Метрика |")
    lines.append("|---|---:|---:|---:|---|---|---|---|")
    for r in report["routes"]:
        status = str(r["status"]) if r["status"] is not None else f"ERR ({r['error']})"
        ttfb = str(r["ttfb_ms"]) if r["ttfb_ms"] is not None else "—"
        tot = str(r["total_ms"]) if r["total_ms"] is not None else "—"
        sz = f"{r['wire_bytes']} / {r['decoded_bytes']}"
        title = r["title"].replace("|", "\\|")[:55] or "—"
        metr = "Да" if r["has_metrika_114533282"] else "Нет"
        lines.append(f"| `{r['route']}` | {status} | {ttfb} | {tot} | {sz} | {r['content_encoding']} | {title} | {metr} |")
    lines.append("")

    # 2. 404, robots.txt, sitemap.xml
    lines.append("## 2. Технические файлы и обработка ошибки 404")
    lines.append("")
    nf = report["not_found_check"]
    lines.append(f"- **Несуществующий URL (`{nf['request_url']}`):** HTTP `{nf['status']}`, `<title>`: `{nf['title'] or '—'}`")
    rb = report["robots_and_sitemap"]["robots"]
    lines.append(f"- **`/robots.txt`:** HTTP `{rb['status']}`, корректная структура: `{'Да' if rb['valid_structure'] else 'Нет'}`, директива `Sitemap`: `{'Да' if rb['has_sitemap_directive'] else 'Нет'}`")
    sm = report["robots_and_sitemap"]["sitemap"]
    lines.append(f"- **`/sitemap.xml`:** HTTP `{sm['status']}`, валидный XML: `{'Да' if sm['valid_xml'] else 'Нет'}`, URL в карте: `{sm['url_count']}`")
    lines.append("")

    # 3. Заголовки безопасности и HTTPS
    lines.append("## 3. Заголовки безопасности, кэширования и HTTPS")
    lines.append("")
    hp = report["security"]["https_probe"]
    lines.append(f"- **HTTPS-зонд (`https://{hp['host']}/`):** TLS ОК = `{hp['tls_ok']}`, HTTP = `{hp['https_status']}`, ошибка = `{hp['error'] or 'нет'}`")
    lines.append("")
    lines.append("| Заголовок | Значение |")
    lines.append("|---|---|")
    for h, val in report["security"]["headers"].items():
        lines.append(f"| `{h}` | `{val if val is not None else 'отсутствует'}` |")
    lines.append("")

    # 4. Серия замеров TTFB и API
    lines.append("## 4. Серия замеров TTFB и отклик API")
    lines.append("")
    bench = report["ttfb_benchmark"]
    if "avg_ms" in bench:
        lines.append(
            f"- **TTFB `/about` ({bench['runs']} запросов):** "
            f"min = `{bench['min_ms']} мс`, avg = `{bench['avg_ms']} мс`, "
            f"median = `{bench['median_ms']} мс`, max = `{bench['max_ms']} мс`"
        )
    else:
        lines.append("- **TTFB `/about`:** не удалось получить успешные ответы.")
    for api in report["api_checks"]:
        lines.append(f"- **`{api['endpoint']}`:** HTTP `{api['status']}`, TTFB `{api['ttfb_ms']} мс`, JSON = `{api['is_json']}`, ошибка = `{api['error'] or 'нет'}`")
    lines.append("")

    # 5. W3C
    lines.append("## 5. W3C Nu HTML Checker (живой HTML с сервера)")
    lines.append("")
    w3c = report["w3c"]
    if w3c.get("skipped"):
        lines.append("- Проверка пропущена (`--skip-w3c`).")
    elif w3c.get("ok"):
        lines.append(f"- **Ошибки (Error):** `{w3c['errors']}`, **Предупреждения (Warning):** `{w3c['warnings']}`, **Инфо (Info):** `{w3c['info']}`")
        for m in w3c.get("messages", []):
            lines.append(f"  - `[{m['type']}]` (стр. {m['line']}): {m['message']}")
    else:
        lines.append(f"- Ошибка запроса к W3C Validator: `{w3c.get('error')}`")
    lines.append("")

    # 6. Lighthouse
    lines.append("## 6. Результаты Lighthouse CLI")
    lines.append("")
    lh = report["lighthouse"]
    if lh.get("skipped"):
        lines.append("- Проверка пропущена (`--skip-lighthouse`).")
    else:
        for mode in ("desktop", "mobile"):
            res = lh.get(mode, {})
            if res.get("ok"):
                sc = res["scores"]
                mt = res["metrics"]
                lines.append(
                    f"- **{mode.capitalize()}:** Performance `{sc['performance']}`, Accessibility `{sc['accessibility']}`, "
                    f"Best Practices `{sc['best_practices']}`, SEO `{sc['seo']}` | "
                    f"FCP `{mt['fcp']['display']}`, LCP `{mt['lcp']['display']}`, TBT `{mt['tbt']['display']}`, "
                    f"CLS `{mt['cls']['display']}`, Speed Index `{mt['speed_index']['display']}`, "
                    f"TTFB (LH) `{mt['server_response_time']['display']}`"
                )
            else:
                lines.append(f"- **{mode.capitalize()}:** не выполнено ({res.get('error')})")
    lines.append("")
    return "\n".join(lines)


def parse_args() -> argparse.Namespace:
    default_out = str(Path(__file__).resolve().parent / "audit_results")
    parser = argparse.ArgumentParser(description="Внешний технический и SEO-аудит развёрнутого сайта «Windy Calc Web»")
    parser.add_argument("--url", default=DEFAULT_URL, help=f"Базовый URL сайта (по умолчанию: {DEFAULT_URL})")
    parser.add_argument("--routes", nargs="+", default=DEFAULT_ROUTES, help="Список маршрутов для проверки")
    parser.add_argument("--runs", type=int, default=DEFAULT_RUNS, help=f"Число замеров TTFB (по умолчанию: {DEFAULT_RUNS})")
    parser.add_argument("--timeout", type=int, default=DEFAULT_TIMEOUT, help=f"Таймаут сетевых запросов в сек (по умолчанию: {DEFAULT_TIMEOUT})")
    parser.add_argument("--out", default=default_out, help="Каталог для сохранения отчётов")
    parser.add_argument("--skip-lighthouse", action="store_true", help="Пропустить запуск Lighthouse CLI")
    parser.add_argument("--skip-w3c", action="store_true", help="Пропустить проверку HTML в W3C Validator")
    parser.add_argument("--no-pause", action="store_true", help="Служебный флаг лаунчера без паузы")
    return parser.parse_args()


def main() -> int:
    configure_console_encoding()
    args = parse_args()
    base_url = args.url.rstrip("/")
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"=== Аудит сайта: {base_url} ===")

    print("[1/6] Проверка маршрутов и SEO-метатегов...")
    routes_report = [analyze_html_route(base_url, rt, args.timeout) for rt in args.routes]
    for r in routes_report:
        print(f"  {r['route']:10s} -> HTTP {r['status']} | TTFB={r['ttfb_ms']} ms | title={r['title'][:45]}")

    print("[2/6] Проверка страницы 404, robots.txt и sitemap.xml...")
    not_found = analyze_html_route(base_url, "/non-existent-audit-page-404", args.timeout)
    robots_sitemap = check_robots_and_sitemap(base_url, args.timeout)
    print(f"  404 -> HTTP {not_found['status']} | robots={robots_sitemap['robots']['status']} | sitemap={robots_sitemap['sitemap']['status']}")

    print("[3/6] Проверка заголовков безопасности и HTTPS...")
    first_html = fetch_url(base_url + "/about", timeout=args.timeout)
    sec_report = check_security_and_https(base_url, first_html["headers"], args.timeout)
    print(f"  HTTPS probe -> tls_ok={sec_report['https_probe']['tls_ok']} status={sec_report['https_probe']['https_status']}")

    print(f"[4/6] Серия из {args.runs} замеров TTFB на /about и проверка API...")
    ttfb_bench = benchmark_ttfb(base_url, args.runs, args.timeout)
    api_checks = check_api_endpoints(base_url, args.timeout)
    if "avg_ms" in ttfb_bench:
        print(f"  TTFB avg={ttfb_bench['avg_ms']} ms (min={ttfb_bench['min_ms']}, max={ttfb_bench['max_ms']})")

    if args.skip_w3c:
        print("[5/6] Проверка W3C Nu HTML Checker пропущена (--skip-w3c).")
        w3c_report: dict[str, Any] = {"skipped": True}
    else:
        print("[5/6] Проверка HTML5 в W3C Nu HTML Checker...")
        w3c_report = run_w3c_validator(first_html["body_text"], args.timeout)
        if w3c_report.get("ok"):
            print(f"  W3C -> Error={w3c_report['errors']}, Warning={w3c_report['warnings']}, Info={w3c_report['info']}")
        else:
            print(f"  W3C -> ошибка: {w3c_report.get('error')}")

    lh_report: dict[str, Any] = {"skipped": False}
    if args.skip_lighthouse:
        print("[6/6] Профилирование Lighthouse CLI пропущено (--skip-lighthouse).")
        lh_report = {"skipped": True}
    else:
        browser_path = find_browser_executable()
        npx_path = find_npx_executable()
        if not browser_path or not npx_path:
            msg = f"Не найден браузер ({browser_path}) или npx ({npx_path})"
            print(f"[6/6] Lighthouse пропущен: {msg}")
            lh_report = {
                "skipped": False,
                "desktop": {"mode": "desktop", "ok": False, "error": msg},
                "mobile": {"mode": "mobile", "ok": False, "error": msg},
            }
        else:
            lh_target = base_url + "/about"
            lh_dir = out_dir / "lighthouse"
            print(f"[6/6] Запуск Lighthouse CLI (Desktop и Mobile) для {lh_target}...")
            lh_report["desktop"] = run_lighthouse_mode(lh_target, "desktop", lh_dir, browser_path, npx_path)
            lh_report["mobile"] = run_lighthouse_mode(lh_target, "mobile", lh_dir, browser_path, npx_path)
            for m in ("desktop", "mobile"):
                res = lh_report[m]
                if res.get("ok"):
                    print(f"  Lighthouse {m:7s} -> Perf={res['scores']['performance']} A11y={res['scores']['accessibility']} BP={res['scores']['best_practices']} SEO={res['scores']['seo']}")
                else:
                    print(f"  Lighthouse {m:7s} -> ошибка: {res.get('error')}")

    full_report = {
        "base_url": base_url,
        "timestamp": datetime.now(timezone.utc).astimezone().isoformat(timespec="seconds"),
        "routes": routes_report,
        "not_found_check": not_found,
        "robots_and_sitemap": robots_sitemap,
        "security": sec_report,
        "ttfb_benchmark": ttfb_bench,
        "api_checks": api_checks,
        "w3c": w3c_report,
        "lighthouse": lh_report,
    }

    json_out = out_dir / "latest_report.json"
    md_out = out_dir / "latest_report.md"
    json_out.write_text(json.dumps(full_report, ensure_ascii=False, indent=2), encoding="utf-8")
    md_out.write_text(render_markdown_report(full_report), encoding="utf-8")

    print("")
    print(f"Готово! Результаты сохранены:")
    print(f"  Markdown: {md_out}")
    print(f"  JSON:     {json_out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
