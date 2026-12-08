import React from 'react';
import { GameId, Language, TacticalGroupId } from '../types/ballistics';
import { User, getUserRole } from '../types/community';
import { GAME_CONFIGS, GAME_ORDER, getGroupShortLabel } from '../engine/games';
import { PageKey } from '../routes';
import { AppLink } from './AppLink';
import {
  Crosshair,
  PictureInPicture,
  Maximize,
  Minimize,
  Radio,
  User as UserIcon,
  LogOut,
  Database,
  Wifi,
  BookOpen,
  Gamepad2,
} from 'lucide-react';

interface Props {
  lang: Language;
  onToggleLang: () => void;
  activeGame: GameId;
  onChangeGame: (game: GameId) => void;
  myGroupId?: TacticalGroupId;
  onTogglePiP: () => void;
  isPiPActive: boolean;
  onOpenShooterHUD: () => void;
  currentUser: User | null;
  onOpenAuth: () => void;
  onLogout: () => void;
  roomCode?: string;
  isRoomConnected?: boolean;
  roomPeersCount?: number;
  onNavigate: (page: PageKey) => void;
  onOpenGuide: () => void;
  hasUnseenGuide?: boolean;
}

export const Header: React.FC<Props> = ({
  lang,
  onToggleLang,
  activeGame,
  onChangeGame,
  myGroupId,
  onTogglePiP,
  isPiPActive,
  onOpenShooterHUD,
  currentUser,
  onOpenAuth,
  onLogout,
  roomCode,
  isRoomConnected,
  roomPeersCount = 1,
  onNavigate,
  onOpenGuide,
  hasUnseenGuide = false,
}) => {
  const [isFullscreen, setIsFullscreen] = React.useState<boolean>(false);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  const getRoleLabel = (role: string, isAdmin?: boolean) => {
    if (isAdmin || role === 'admin') {
      return lang === 'ru' ? 'АДМИН' : 'ADMIN';
    }
    if (role === 'moderator') {
      return lang === 'ru' ? 'МОДЕРАТОР' : 'MODERATOR';
    }
    if (lang === 'ru') {
      switch (role) {
        case 'sniper': return 'СНАЙПЕР';
        case 'spotter': return 'СПОТТЕР';
        case 'artillery': return 'АРТИЛЛЕРИЯ';
        case 'commander': return 'КОРРЕКТИРОВЩИК';
        case 'player': return 'ИГРОК';
        default: return 'БОЕЦ';
      }
    }
    return role.toUpperCase();
  };

  return (
    <header className="bg-[#191b22] border-b border-[#252834] px-2.5 sm:px-4 py-2 flex items-center justify-between gap-2 select-none">
      {/* Brand, Logo & Global Game Switcher */}
      <div className="flex items-center gap-2 min-w-0 flex-wrap sm:flex-nowrap">
        <AppLink
          to="landing"
          onNavigate={onNavigate}
          title={lang === 'ru' ? 'Главная страница: О системе' : 'About / Overview'}
          className="flex items-center gap-1.5 sm:gap-2 cursor-pointer hover:opacity-80 transition-opacity shrink-0"
        >
          <Crosshair className="w-4 h-4 sm:w-5 sm:h-5 text-blue-400 shrink-0" />
          <span className="text-sm sm:text-base font-bold tracking-wide text-slate-100 font-mono truncate">
            Windy Calc
          </span>
        </AppLink>

        {/* Global Game Switcher (Desktop segmented pills + Mobile select) */}
        <div
          className="hidden xl:flex items-center gap-1 bg-[#13151c] border border-[#2c303d] p-0.5 ml-1"
          title={lang === 'ru' ? 'Активная игра (фильтрует карты, баллистику и доступные модули)' : 'Active game (filters maps, weapons & physics)'}
        >
          <Gamepad2 className="w-3.5 h-3.5 text-slate-500 mx-1 shrink-0" />
          {GAME_ORDER.map((gid) => {
            const cfg = GAME_CONFIGS[gid];
            const isSelected = activeGame === gid;
            return (
              <button
                key={gid}
                type="button"
                onClick={() => onChangeGame(gid)}
                title={lang === 'ru' ? cfg.descRu : cfg.descEn}
                className={`px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider border transition-colors cursor-pointer ${
                  isSelected
                    ? cfg.activeBtnCls
                    : 'border-transparent text-slate-400 hover:text-slate-100 hover:bg-[#1e222d]'
                }`}
              >
                {cfg.shortName}
              </button>
            );
          })}
        </div>

        <div className="flex xl:hidden items-center bg-[#13151c] border border-[#2c303d] px-1.5 py-0.5 gap-1">
          <Gamepad2 className="w-3 h-3 text-blue-400 shrink-0" />
          <select
            aria-label={lang === 'ru' ? 'Выбор игры' : 'Select game'}
            value={activeGame}
            onChange={(e) => onChangeGame(e.target.value as GameId)}
            className="bg-transparent text-[10px] sm:text-[11px] font-mono font-bold text-slate-100 uppercase focus:outline-none cursor-pointer"
          >
            {GAME_ORDER.map((gid) => {
              const cfg = GAME_CONFIGS[gid];
              return (
                <option key={gid} value={gid} className="bg-[#191b22] text-slate-100">
                  {cfg.shortName}
                </option>
              );
            })}
          </select>
        </div>

        {/* Live Room Pill in Header */}
        {roomCode && (
          <AppLink
            to="network"
            onNavigate={onNavigate}
            title={lang === 'ru' ? 'Активная радиосеть отряда (Перейти на страницу Связи)' : 'Active Squad Room'}
            className="hidden lg:flex items-center gap-1.5 bg-[#13151c] hover:bg-[#1e222d] border border-[#2c303d] px-2 py-0.5 text-[10px] font-mono transition-colors ml-0.5 shrink-0"
          >
            <span className={`w-1.5 h-1.5 ${isRoomConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'}`} />
            <Wifi className="w-3 h-3 text-blue-400" />
            <b className="text-blue-400 tracking-wider">#{roomCode}</b>
            {myGroupId && (
              <span className="text-amber-300 border-l border-[#2c303d] pl-1 font-bold">
                {getGroupShortLabel(myGroupId, lang)}
              </span>
            )}
            <span className="text-emerald-400 border-l border-[#2c303d] pl-1">
              {roomPeersCount}
            </span>
          </AppLink>
        )}
      </div>

      {/* Action Tools */}
      <div className="flex items-center gap-1 sm:gap-2 text-xs shrink-0">
        {/* User Account / Callsign Badge */}
        {currentUser ? (
          <div className="flex items-center bg-[#14161d] border border-[#2c303d] hover:border-blue-500/60 transition-colors">
            <button
              type="button"
              onClick={onOpenAuth}
              title={lang === 'ru' ? 'Открыть личный кабинет бойца и настройки кластера БД' : 'Open Profile & DB Cluster'}
              className="flex items-center gap-1 sm:gap-1.5 px-2 sm:px-2.5 py-1 hover:bg-[#1d212b] transition-colors"
            >
              <span
                className="w-2 h-2 sm:w-2.5 sm:h-2.5 shrink-0"
                style={{ backgroundColor: currentUser.avatar_color || '#3b82f6' }}
              />
              {currentUser.clan_tag && (
                <span className="font-mono font-bold text-amber-400 text-[10px] sm:text-[11px]">
                  [{currentUser.clan_tag}]
                </span>
              )}
              <span className="font-mono font-bold text-slate-100 uppercase tracking-wider text-[10px] sm:text-[11px] max-w-[90px] sm:max-w-none truncate">
                {currentUser.username}
              </span>
              <span
                className={`hidden md:inline text-[10px] font-mono border-l border-[#2c303d] pl-1.5 ml-0.5 font-bold ${
                  getUserRole(currentUser) === 'admin'
                    ? 'text-amber-400'
                    : getUserRole(currentUser) === 'moderator'
                    ? 'text-emerald-400'
                    : 'text-blue-400'
                }`}
              >
                {getRoleLabel(currentUser.role, currentUser.is_admin)}
              </span>
              <span className="text-[10px] font-mono text-emerald-400 border-l border-[#2c303d] pl-1.5 hidden xl:inline-flex items-center gap-1">
                <Database className="w-3 h-3 inline mr-0.5" />
                {currentUser.region === 'GLOBAL' ? 'GL-NODE' : 'RU-NODE'}
              </span>
            </button>
            <button
              type="button"
              onClick={onLogout}
              title={lang === 'ru' ? 'Выйти из аккаунта' : 'Logout'}
              className="px-1.5 sm:px-2 py-1 border-l border-[#2c303d] text-slate-400 hover:text-rose-400 transition-colors"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        ) : (
          <button
            onClick={onOpenAuth}
            className="px-2 sm:px-2.5 py-1 sm:py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-mono uppercase tracking-wider font-bold text-[10px] sm:text-[11px] flex items-center gap-1 sm:gap-1.5 border border-blue-400/40 shadow-sm transition-colors"
          >
            <UserIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden xs:inline">{lang === 'ru' ? 'КАБИНЕТ / ВХОД' : 'ACCOUNT'}</span>
            <span className="xs:hidden">{lang === 'ru' ? 'ВХОД' : 'LOGIN'}</span>
          </button>
        )}

        {/* Shooter HUD shortcut */}
        <button
          onClick={onOpenShooterHUD}
          title={lang === 'ru' ? 'Экран стрелка (HUD)' : 'Shooter HUD'}
          className="px-2 sm:px-2.5 py-1 sm:py-1.5 bg-[#222530] hover:bg-[#2a2e3c] border border-[#2c303d] text-slate-300 font-mono uppercase tracking-wider font-semibold flex items-center gap-1 transition-colors"
        >
          <Radio className="w-3.5 h-3.5 text-emerald-400" />
          <span className="hidden sm:inline text-[11px]">HUD</span>
        </button>

        {/* Picture-in-Picture Button */}
        <button
          onClick={onTogglePiP}
          title={lang === 'ru' ? 'Мини-окно поверх всех программ' : 'Mini PiP window'}
          className={`hidden md:flex px-2.5 py-1.5 border font-mono uppercase tracking-wider font-semibold items-center gap-1.5 transition-colors ${
            isPiPActive
              ? 'bg-blue-600 text-white border-blue-500'
              : 'bg-[#222530] hover:bg-[#2a2e3c] text-slate-300 border-[#2c303d]'
          }`}
        >
          <PictureInPicture className="w-3.5 h-3.5 text-slate-400" />
          <span>PiP</span>
        </button>

        {/* Interactive User Guides Button */}
        <button
          type="button"
          onClick={onOpenGuide}
          title={lang === 'ru' ? 'Интерактивные гайды по сайту' : 'Interactive User Guides'}
          className="relative px-2 py-1 sm:py-1.5 bg-sky-500/10 hover:bg-sky-500/20 border border-sky-500/40 text-sky-300 hover:text-sky-200 transition-colors cursor-pointer flex items-center gap-1.5 font-mono text-[10px] sm:text-xs font-bold uppercase tracking-wider shrink-0"
        >
          <BookOpen className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{lang === 'ru' ? 'Гайды' : 'Guides'}</span>
          {hasUnseenGuide && (
            <span
              className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse border border-[#191b22]"
              aria-hidden="true"
            />
          )}
        </button>

        {/* Language Toggle */}
        <button
          onClick={onToggleLang}
          className="px-2 py-1 sm:px-2.5 sm:py-1.5 bg-[#222530] hover:bg-[#2a2e3c] border border-[#2c303d] font-mono font-bold text-slate-300 text-[11px] transition-colors"
        >
          {lang.toUpperCase()}
        </button>

        {/* Fullscreen */}
        <button
          type="button"
          onClick={toggleFullscreen}
          title={isFullscreen ? (lang === 'ru' ? 'Выйти из полноэкранного режима' : 'Exit fullscreen') : (lang === 'ru' ? 'Полноэкранный режим' : 'Fullscreen')}
          aria-label={isFullscreen ? (lang === 'ru' ? 'Выйти из полноэкранного режима' : 'Exit fullscreen') : (lang === 'ru' ? 'Полноэкранный режим' : 'Fullscreen')}
          className="p-1 sm:p-1.5 bg-[#222530] hover:bg-[#2a2e3c] border border-[#2c303d] text-slate-400 hover:text-slate-200 transition-colors"
        >
          {isFullscreen ? <Minimize className="w-3.5 h-3.5" /> : <Maximize className="w-3.5 h-3.5" />}
        </button>
      </div>
    </header>
  );
};
