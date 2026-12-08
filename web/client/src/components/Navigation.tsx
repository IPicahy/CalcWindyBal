import React, { useRef, useState, useEffect, useCallback } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Home,
  Crosshair,
  Flame,
  Map as MapIcon,
  Sliders,
  Radio,
  Globe,
} from 'lucide-react';
import { Language, GameId } from '../types/ballistics';
import { getGameConfig } from '../engine/games';
import { APP_PAGES, PageKey } from '../routes';

export type { PageKey, TabKey } from '../routes';

interface Props {
  activePage: PageKey | null;
  onSelectPage: (page: PageKey) => void;
  lang: Language;
  activeGame: GameId;
  roomCode?: string;
  isRoomConnected?: boolean;
  roomPeersCount?: number;
}

const PAGE_ICONS: Record<PageKey, React.ComponentType<{ className?: string }>> = {
  landing: Home,
  sniper: Crosshair,
  mortar: Flame,
  map: MapIcon,
  editor: Sliders,
  network: Radio,
  hub: Globe,
};

export const Navigation: React.FC<Props> = ({
  activePage,
  onSelectPage,
  lang,
  activeGame,
  roomCode,
  isRoomConnected,
  roomPeersCount = 1,
}) => {
  const gameConfig = getGameConfig(activeGame);
  const visiblePages = APP_PAGES.filter((p) => {
    if (p.key === 'mortar') return gameConfig.supportsMortar;
    if (p.key === 'sniper' || p.key === 'editor') {
      return gameConfig.supportsSniper;
    }
    return true;
  });
  const navRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const isDraggingRef = useRef(false);
  const startXRef = useRef(0);
  const scrollLeftRef = useRef(0);
  const dragDistanceRef = useRef(0);

  const checkScroll = useCallback(() => {
    const el = navRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setCanScrollLeft(scrollLeft > 2);
    setCanScrollRight(scrollLeft < scrollWidth - clientWidth - 2);
  }, []);

  useEffect(() => {
    const el = navRef.current;
    if (!el) return;

    checkScroll();

    const ro = new ResizeObserver(() => checkScroll());
    ro.observe(el);

    const onScroll = () => checkScroll();
    el.addEventListener('scroll', onScroll, { passive: true });

    const onWheel = (e: WheelEvent) => {
      if (el.scrollWidth > el.clientWidth) {
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (delta !== 0) {
          el.scrollLeft += delta;
          e.preventDefault();
        }
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });

    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', onScroll);
      el.removeEventListener('wheel', onWheel);
    };
  }, [checkScroll]);

  // Auto-scroll the active page link into view
  useEffect(() => {
    if (navRef.current) {
      const activeEl = navRef.current.querySelector<HTMLElement>('[data-active="true"]');
      if (activeEl) {
        activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
      }
    }
  }, [activePage]);

  const scrollByAmount = (amount: number) => {
    if (navRef.current) {
      navRef.current.scrollBy({ left: amount, behavior: 'smooth' });
    }
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0 || !navRef.current) return;
    isDraggingRef.current = true;
    startXRef.current = e.pageX;
    scrollLeftRef.current = navRef.current.scrollLeft;
    dragDistanceRef.current = 0;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingRef.current || !navRef.current) return;
    const walk = e.pageX - startXRef.current;
    dragDistanceRef.current = Math.abs(walk);
    navRef.current.scrollLeft = scrollLeftRef.current - walk;
  };

  const handleMouseUpOrLeave = () => {
    isDraggingRef.current = false;
  };

  const handleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>, key: PageKey) => {
    if (dragDistanceRef.current > 6) {
      e.preventDefault();
      dragDistanceRef.current = 0;
      return;
    }
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    e.preventDefault();
    onSelectPage(key);
  };

  return (
    <div className="relative bg-[#15171e] border-b border-[#252834] flex items-center select-none group">
      {/* Scroll Left Button & Gradient */}
      {canScrollLeft && (
        <button
          type="button"
          onClick={() => scrollByAmount(-220)}
          title={lang === 'ru' ? 'Прокрутить меню влево' : 'Scroll navigation left'}
          className="absolute left-0 top-0 bottom-0 z-20 w-8 bg-gradient-to-r from-[#15171e] via-[#15171e]/95 to-transparent flex items-center justify-start pl-1 text-slate-400 hover:text-blue-400 hover:scale-110 active:scale-95 transition-all cursor-pointer"
          aria-label={lang === 'ru' ? 'Прокрутить меню влево' : 'Scroll navigation left'}
        >
          <ChevronLeft className="w-4 h-4 drop-shadow" />
        </button>
      )}

      {/* Pages navigation bar */}
      <nav
        ref={navRef}
        aria-label={lang === 'ru' ? 'Навигация по страницам' : 'Page navigation'}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUpOrLeave}
        onMouseLeave={handleMouseUpOrLeave}
        className={`w-full px-2 sm:px-4 py-1.5 flex items-center gap-1 overflow-x-auto tactical-scrollbar cursor-grab active:cursor-grabbing touch-pan-x ${canScrollLeft ? 'pl-9 sm:pl-10' : ''} ${canScrollRight ? 'pr-9 sm:pr-10' : ''}`}
      >
        {visiblePages.map((page) => {
          const isActive = activePage === page.key;
          const isNet = page.key === 'network';
          const Icon = PAGE_ICONS[page.key];

          return (
            <a
              key={page.key}
              href={page.path}
              draggable={false}
              data-active={isActive ? 'true' : 'false'}
              aria-current={isActive ? 'page' : undefined}
              onClick={(e) => handleLinkClick(e, page.key)}
              className={`py-1.5 px-2.5 sm:px-3 text-[10px] sm:text-[11px] font-mono uppercase tracking-wider font-bold transition-colors whitespace-nowrap border flex items-center gap-1.5 shrink-0 ${
                isActive
                  ? 'bg-blue-600/20 border-blue-500/70 text-blue-300 shadow-sm'
                  : 'border-transparent text-slate-400 hover:text-slate-100 hover:bg-[#1f222d] hover:border-[#2c303d]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-blue-400' : 'text-slate-500'}`} />
              <span>{lang === 'ru' ? page.labelRu : page.labelEn}</span>
              {isNet && roomCode && (
                <span
                  className={`px-1.5 py-0.2 text-[9px] font-mono border ${
                    isRoomConnected
                      ? 'bg-emerald-950/70 border-emerald-600/60 text-emerald-300'
                      : 'bg-slate-800 border-slate-600 text-slate-300'
                  }`}
                >
                  #{roomCode} {roomPeersCount > 1 ? `(${roomPeersCount})` : ''}
                </span>
              )}
            </a>
          );
        })}
      </nav>

      {/* Scroll Right Button & Gradient */}
      {canScrollRight && (
        <button
          type="button"
          onClick={() => scrollByAmount(220)}
          title={lang === 'ru' ? 'Прокрутить меню вправо' : 'Scroll navigation right'}
          className="absolute right-0 top-0 bottom-0 z-20 w-8 bg-gradient-to-l from-[#15171e] via-[#15171e]/95 to-transparent flex items-center justify-end pr-1 text-slate-400 hover:text-blue-400 hover:scale-110 active:scale-95 transition-all cursor-pointer"
          aria-label={lang === 'ru' ? 'Прокрутить меню вправо' : 'Scroll navigation right'}
        >
          <ChevronRight className="w-4 h-4 drop-shadow" />
        </button>
      )}
    </div>
  );
};
