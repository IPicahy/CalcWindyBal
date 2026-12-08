import { Language } from './types/ballistics';

export type PageKey =
  | 'landing'
  | 'sniper'
  | 'mortar'
  | 'map'
  | 'editor'
  | 'network'
  | 'hub';

export type StationPageKey = Exclude<PageKey, 'landing'>;
export type TabKey = StationPageKey;

export interface PageMeta {
  key: PageKey;
  path: string;
  aliases: string[];
  labelRu: string;
  labelEn: string;
  titleRu: string;
  titleEn: string;
}

export const APP_PAGES: PageMeta[] = [
  {
    key: 'landing',
    path: '/about',
    aliases: ['/', '/landing', '/home', '/overview'],
    labelRu: 'Главная',
    labelEn: 'Overview',
    titleRu: 'Windy Calc — Баллистический калькулятор',
    titleEn: 'Windy Calc — Ballistic Calculator',
  },
  {
    key: 'sniper',
    path: '/sniper',
    aliases: ['/calculator', '/calc', '/reticle', '/table'],
    labelRu: 'Снайпер',
    labelEn: 'Sniper',
    titleRu: 'Снайпер (расчёт, сетка и таблица) — Windy Calc',
    titleEn: 'Sniper (Solver, Reticle & Table) — Windy Calc',
  },
  {
    key: 'mortar',
    path: '/mortar',
    aliases: ['/mortars'],
    labelRu: 'Минометы',
    labelEn: 'Mortars',
    titleRu: 'Минометы — Windy Calc',
    titleEn: 'Mortars — Windy Calc',
  },
  {
    key: 'map',
    path: '/map',
    aliases: ['/measure'],
    labelRu: 'Карта / Замер',
    labelEn: 'Map / Measure',
    titleRu: 'Карта и Замер — Windy Calc',
    titleEn: 'Map & Measure — Windy Calc',
  },
  {
    key: 'editor',
    path: '/editor',
    aliases: ['/profiles'],
    labelRu: 'Редактор профилей',
    labelEn: 'Profile Editor',
    titleRu: 'Редактор профилей — Windy Calc',
    titleEn: 'Profile Editor — Windy Calc',
  },
  {
    key: 'network',
    path: '/network',
    aliases: ['/squad', '/comms'],
    labelRu: 'Связь (Сеть)',
    labelEn: 'Network',
    titleRu: 'Связь (Сеть) — Windy Calc',
    titleEn: 'Network — Windy Calc',
  },
  {
    key: 'hub',
    path: '/hub',
    aliases: ['/community', '/workshop'],
    labelRu: 'Хаб Сообщества',
    labelEn: 'Community Hub',
    titleRu: 'Хаб Сообщества — Windy Calc',
    titleEn: 'Community Hub — Windy Calc',
  },
];

const PAGE_MAP: Record<PageKey, PageMeta> = APP_PAGES.reduce(
  (acc, item) => {
    acc[item.key] = item;
    return acc;
  },
  {} as Record<PageKey, PageMeta>
);

export function isPageKey(value: string): value is PageKey {
  return value in PAGE_MAP;
}

export function normalizePathname(pathname: string): string {
  const trimmed = pathname.replace(/\/+$/, '').toLowerCase();
  return trimmed || '/';
}

export function getPageMeta(page: PageKey): PageMeta {
  return PAGE_MAP[page];
}

export function getPagePath(page: PageKey): string {
  return PAGE_MAP[page].path;
}

export function getPageTitle(page: PageKey | null, lang: Language, notFound = false): string {
  if (notFound || !page) {
    return lang === 'ru' ? '404 — Страница не найдена | Windy Calc' : '404 — Page Not Found | Windy Calc';
  }
  const meta = PAGE_MAP[page];
  return lang === 'ru' ? meta.titleRu : meta.titleEn;
}

export interface ResolvedRoute {
  page: PageKey;
  canonicalPath: string;
  notFound: boolean;
}

export function resolveRoute(
  pathname: string,
  search: string,
  hash: string,
  isInitialLoad = false
): ResolvedRoute {
  const norm = normalizePathname(pathname);
  const params = new URLSearchParams(search);
  const lowerHash = hash.toLowerCase();

  const isRootOrLanding =
    norm === '/' || norm === '/about' || norm === '/landing' || norm === '/home' || norm === '/overview';

  if ((params.has('room') || params.get('role') === 'shooter') && isRootOrLanding) {
    return { page: 'network', canonicalPath: '/network', notFound: false };
  }

  if (norm === '/') {
    if (lowerHash === '#app' || lowerHash === '#calculator') {
      return { page: 'sniper', canonicalPath: '/sniper', notFound: false };
    }
    if (lowerHash === '#about' || lowerHash === '#landing') {
      return { page: 'landing', canonicalPath: '/about', notFound: false };
    }
    if (
      isInitialLoad &&
      typeof window !== 'undefined' &&
      window.localStorage.getItem('windy_calc_skip_landing') === 'true'
    ) {
      return { page: 'sniper', canonicalPath: '/sniper', notFound: false };
    }
    return { page: 'landing', canonicalPath: '/', notFound: false };
  }

  const matched = APP_PAGES.find((p) => p.path === norm || p.aliases.includes(norm));
  if (matched) {
    return { page: matched.key, canonicalPath: matched.path, notFound: false };
  }

  return { page: 'landing', canonicalPath: norm, notFound: true };
}
