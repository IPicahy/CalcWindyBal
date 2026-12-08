import { WeaponProfile } from '../types/ballistics';

const SAFE_DATA_IMAGE_RE = /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/i;
const SAFE_LOCAL_MAP_RE = /^\/maps\/[a-zA-Z0-9._-]+$/;

/**
 * Validates and sanitizes image URLs before rendering in <img> or submitting to backend.
 * Blocks javascript:, data:text/html, data:image/svg+xml, and untrusted protocols.
 */
export function sanitizeImageUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (SAFE_LOCAL_MAP_RE.test(trimmed)) return trimmed;
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }
  return '';
}

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;
const MAX_MAP_DIMENSION_PX = 4096;

/**
 * Validates an uploaded/pasted image file, strips any embedded metadata/polyglot payloads
 * by re-encoding through an offscreen canvas, downscales oversized textures, and exports WebP.
 */
export async function processSafeMapImageFile(file: File): Promise<string> {
  if (!file || !ALLOWED_IMAGE_MIMES.has((file.type || '').toLowerCase())) {
    throw new Error('Разрешены только растровые изображения PNG, JPG или WebP');
  }
  if (file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Размер файла изображения не должен превышать 15 МБ');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Не удалось декодировать изображение'));
      el.src = objectUrl;
    });

    const srcW = Math.max(1, img.naturalWidth || img.width);
    const srcH = Math.max(1, img.naturalHeight || img.height);
    const scale = Math.min(1, MAX_MAP_DIMENSION_PX / Math.max(srcW, srcH));
    const dstW = Math.max(1, Math.round(srcW * scale));
    const dstH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = dstW;
    canvas.height = dstH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Не удалось инициализировать Canvas для обработки карты');
    }
    ctx.drawImage(img, 0, 0, dstW, dstH);

    const webpUrl = canvas.toDataURL('image/webp', 0.86);
    if (SAFE_DATA_IMAGE_RE.test(webpUrl)) {
      return webpUrl;
    }
    const pngUrl = canvas.toDataURL('image/png');
    if (SAFE_DATA_IMAGE_RE.test(pngUrl)) {
      return pngUrl;
    }
    throw new Error('Ошибка кодирования изображения');
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

/**
 * Safely parses and validates imported rifle profile JSON to prevent prototype pollution
 * and malformed numeric values.
 */
export function sanitizeImportedProfiles(raw: unknown): Record<string, WeaponProfile> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('Неверный формат JSON профилей');
  }

  const out: Record<string, WeaponProfile> = {};
  let count = 0;
  for (const [key, value] of Object.entries(raw as Record<string, any>)) {
    if (FORBIDDEN_KEYS.has(key) || !value || typeof value !== 'object' || Array.isArray(value)) {
      continue;
    }
    const safeName = String(value.name ?? key).trim().slice(0, 100);
    if (!safeName || FORBIDDEN_KEYS.has(safeName)) continue;

    const cleanScope: Record<string, number> = {};
    if (value.scope_table && typeof value.scope_table === 'object' && !Array.isArray(value.scope_table)) {
      for (const [distKey, mradVal] of Object.entries(value.scope_table)) {
        if (FORBIDDEN_KEYS.has(distKey)) continue;
        const d = Number(distKey);
        const m = Number(mradVal);
        if (Number.isFinite(d) && d >= 50 && d <= 5000 && Number.isFinite(m) && m >= -50 && m <= 500) {
          cleanScope[String(Math.round(d))] = Math.round(m * 100) / 100;
        }
      }
    }

    out[safeName] = {
      id: String(value.id || `imported_${Date.now()}_${count}`).trim().slice(0, 64),
      name: safeName,
      v0: clampNum(value.v0, 850, 100, 3000),
      k_drag: clampNum(value.k_drag, 0.2, 0.00001, 5),
      wind_factor: clampNum(value.wind_factor, 4.0, 0, 20),
      gravity_factor: clampNum(value.gravity_factor, 1.0, 0.1, 10),
      scope_table: Object.keys(cleanScope).length > 0 ? cleanScope : { '100': 0 },
      gameTags: Array.isArray(value.gameTags)
        ? value.gameTags.filter((g: unknown): g is any => typeof g === 'string').slice(0, 6)
        : undefined,
    };
    count += 1;
    if (count >= 100) break;
  }

  if (count === 0) {
    throw new Error('Файл не содержит корректных профилей оружия');
  }
  return out;
}
