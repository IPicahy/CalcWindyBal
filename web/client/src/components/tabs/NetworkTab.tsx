import React, { useEffect, useState } from 'react';
import {
  GameId,
  GroupMissionOrder,
  Language,
  TacticalGroupId,
  TargetLog,
  TotSyncState,
  WindParams,
} from '../../types/ballistics';
import {
  GAME_CONFIGS,
  MORTAR_GROUPS,
  SNIPER_GROUPS,
  formatMortarAzimuth,
  formatMortarMilUnit,
  getGroupBadgeStyle,
  getGroupFullLabel,
  getGroupShortLabel,
  isGameId,
  isTacticalGroupId,
} from '../../engine/games';
import {
  Copy,
  Check,
  Send,
  ExternalLink,
  Wifi,
  RefreshCw,
  Users,
  Crosshair,
  Wind,
  Zap,
  Smartphone,
  Timer,
  Flame,
  Play,
} from 'lucide-react';
import {
  TacticalRoomRole,
  TacticalRoomState,
} from '../../services/api';
import { PageKey } from '../../routes';
import { AppLink } from '../AppLink';

interface Props {
  activeGame: GameId;
  myGroupId: TacticalGroupId;
  onChangeMyGroupId: (gid: TacticalGroupId) => void;
  clockOffsetMs?: number;
  onResetTotSync?: () => void;
  roomCode: string;
  onChangeRoomCode: (code: string) => void;
  onGenerateNewRoomCode: () => void;
  roomRole: TacticalRoomRole;
  onChangeRoomRole: (role: TacticalRoleAlias) => void;
  callsign: string;
  clanTag?: string;
  isRoomConnected: boolean;
  roomState: TacticalRoomState;
  groupMissions?: Record<string, GroupMissionOrder>;
  totSync?: TotSyncState | null;
  onDispatchGroupMissions?: (
    orders: GroupMissionOrder[],
    startTot?: { maxTofSec: number; weaponKind: 'mortar' | 'sniper'; groups: string[] },
    summaryMessage?: string
  ) => void;
  autoBroadcastTargets: boolean;
  onToggleAutoBroadcast: () => void;
  onBroadcastTarget: (target: TargetLog) => void;
  onBroadcastEnv: () => void;
  lastTarget: TargetLog | null;
  targets: TargetLog[];
  windParams: WindParams;
  onOpenShooterHUD: () => void;
  onReceiveRemoteTarget: (target: TargetLog) => void;
  onNavigate?: (page: PageKey) => void;
  lang: Language;
}

type TacticalRoleAlias = TacticalRoomRole;

export const NetworkTab: React.FC<Props> = ({
  activeGame,
  myGroupId,
  onChangeMyGroupId,
  clockOffsetMs = 0,
  onResetTotSync,
  roomCode,
  onChangeRoomCode,
  onGenerateNewRoomCode,
  roomRole,
  onChangeRoomRole,
  callsign,
  clanTag,
  isRoomConnected,
  roomState,
  groupMissions,
  totSync,
  onDispatchGroupMissions,
  autoBroadcastTargets,
  onToggleAutoBroadcast,
  onBroadcastTarget,
  onBroadcastEnv,
  lastTarget,
  targets,
  windParams,
  onOpenShooterHUD,
  onReceiveRemoteTarget,
  onNavigate,
  lang,
}) => {
  const [inputCode, setInputCode] = useState<string>('');
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [copiedLink, setCopiedLink] = useState<boolean>(false);
  const [sentFeedback, setSentFeedback] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const gameConfig = GAME_CONFIGS[activeGame];
  const effectiveGroupMissions =
    groupMissions && Object.keys(groupMissions).length > 0
      ? groupMissions
      : roomState.groupMissions || {};
  const myPersonalOrder = effectiveGroupMissions[myGroupId] || null;
  const activeTotSync = totSync !== undefined ? totSync : roomState.totSync || null;
  const isTotRunning = Boolean(activeTotSync && activeTotSync.active && activeTotSync.maxTofSec > 0);
  const mortarOrders = MORTAR_GROUPS.map((gid) => effectiveGroupMissions[gid]).filter(
    (o): o is GroupMissionOrder => Boolean(o && o.groupKind === 'mortar')
  );
  const maxMortarTofSec =
    mortarOrders.length > 0
      ? Math.max(...mortarOrders.map((o) => o.maxTofSec || o.timeOfFlight || 0))
      : 0;
  const formatOrderElevation = (o: GroupMissionOrder) => {
    if (o.gameId === 'squad') {
      return `${o.elevationDeg !== undefined ? o.elevationDeg.toFixed(1) : 0}°`;
    }
    return `${o.elevationMil ?? 0} ${formatMortarMilUnit(o.milType, lang)}`;
  };
  const mortarBatterySummary = mortarOrders
    .map((o) => {
      const azFmt = formatMortarAzimuth(o, lang);
      return `${o.groupLabel}: Прицел ${formatOrderElevation(o)} | Аз ${azFmt.combined} | ToF ${o.timeOfFlight.toFixed(1)}с`;
    })
    .join(' • ');

  useEffect(() => {
    if (!isTotRunning) return;
    const id = setInterval(() => setNowMs(Date.now()), 100);
    return () => clearInterval(id);
  }, [isTotRunning]);

  const totElapsedSec = activeTotSync
    ? Math.max(0, (nowMs - (activeTotSync.issuedAtServerMs - clockOffsetMs)) / 1000)
    : 0;
  const myTotDelaySec = myPersonalOrder?.totDelaySec || 0;
  const secUntilFire = isTotRunning ? Math.max(0, myTotDelaySec - totElapsedSec) : 0;
  const secUntilImpact = activeTotSync ? Math.max(0, activeTotSync.maxTofSec - totElapsedSec) : 0;

  const showSentFeedback = (msg: string) => {
    setSentFeedback(msg);
    setTimeout(() => setSentFeedback(null), 2500);
  };

  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputCode.trim().toUpperCase();
    if (cleaned.length >= 3) {
      onChangeRoomCode(cleaned);
      setInputCode('');
      showSentFeedback(
        lang === 'ru' ? `Переключено на канал #${cleaned}` : `Joined room #${cleaned}`
      );
    }
  };

  const roomLink = `${window.location.origin}/network?room=${encodeURIComponent(
    roomCode
  )}&role=${encodeURIComponent(roomRole === 'mortar' && gameConfig.supportsMortar ? 'mortar' : 'shooter')}&group=${encodeURIComponent(myGroupId)}`;

  const copyRoomCode = () => {
    navigator.clipboard.writeText(roomCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const copyRoomLink = () => {
    navigator.clipboard.writeText(roomLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleTransmitTarget = (tgt: TargetLog | null) => {
    if (!tgt) return;
    onBroadcastTarget(tgt);
    showSentFeedback(
      lang === 'ru'
        ? `Цель «${tgt.name}» (${tgt.distance}м) передана в эфир!`
        : `Target "${tgt.name}" transmitted!`
    );
  };

  const getRoleBadge = (r: string) => {
    switch (r) {
      case 'spotter':
        return { label: lang === 'ru' ? 'СПОТТЕР' : 'SPOTTER', cls: 'text-blue-400 border-blue-500/40 bg-blue-950/40' };
      case 'shooter':
        return { label: lang === 'ru' ? 'СТРЕЛОК' : 'SHOOTER', cls: 'text-emerald-400 border-emerald-500/40 bg-emerald-950/40' };
      case 'mortar':
        return { label: lang === 'ru' ? 'МИНОМЕТ' : 'MORTAR', cls: 'text-amber-400 border-amber-500/40 bg-amber-950/40' };
      case 'commander':
        return { label: lang === 'ru' ? 'КОРРЕКТИРОВЩИК' : 'SPOTTER LEAD', cls: 'text-purple-400 border-purple-500/40 bg-purple-950/40' };
      default:
        return { label: r.toUpperCase(), cls: 'text-slate-300 border-slate-600 bg-slate-800' };
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 p-2.5 sm:p-4 text-slate-200 font-mono">
      {/* Feedback Toast */}
      {sentFeedback && (
        <div className="fixed bottom-4 right-4 z-50 bg-emerald-950/95 border border-emerald-500 text-emerald-200 px-3.5 py-2 text-xs font-mono shadow-xl flex items-center gap-2">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{sentFeedback}</span>
        </div>
      )}

      {/* ================================================================== */}
      {/* LEFT COLUMN: ROOM CHANNEL, CALLSIGN, ROLE & CONNECTED SQUAD ROSTER */}
      {/* ================================================================== */}
      <div className="lg:col-span-5 space-y-3">
        {/* 1. Room Code & Connection Control */}
        <div className="bg-[#191b22] border border-[#2c303d] p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs border-b border-[#2c303d] pb-2.5">
            <span className="font-bold text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
              <Wifi className="w-4 h-4 text-blue-400" />
              {lang === 'ru' ? 'СОВМЕСТНАЯ КОМНАТА (СЕТЬ)' : 'SQUAD ROOM NETWORK'}
            </span>
            <div className="flex items-center gap-1.5 text-[11px]">
              <span
                className={`w-2 h-2 ${
                  isRoomConnected ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
                }`}
              />
              <span className={isRoomConnected ? 'text-emerald-400 font-bold' : 'text-amber-400'}>
                {isRoomConnected
                  ? lang === 'ru'
                    ? 'В ЭФИРЕ (WS + SYNC)'
                    : 'ONLINE (WS + SYNC)'
                  : lang === 'ru'
                  ? 'ПОДКЛЮЧЕНИЕ...'
                  : 'CONNECTING...'}
              </span>
            </div>
          </div>

          {/* Active Room Code Box */}
          <div className="bg-[#13151c] p-3 border border-[#2c303d] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] text-slate-400 uppercase block mb-0.5">
                {lang === 'ru'
                  ? 'Сессионный код комнаты (генерируется при входе):'
                  : 'Session Room Code (auto-generated):'}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-2xl sm:text-3xl font-black tracking-widest text-blue-400">
                  {roomCode}
                </span>
                <span className="text-[10px] bg-blue-950/60 border border-blue-500/40 text-blue-300 px-1.5 py-0.5">
                  {roomState.members.length || 1} {lang === 'ru' ? 'в сети' : 'online'}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  onGenerateNewRoomCode();
                  showSentFeedback(
                    lang === 'ru' ? 'Сгенерирован новый код комнаты!' : 'New room code generated!'
                  );
                }}
                title={lang === 'ru' ? 'Сгенерировать новый случайный код' : 'Generate new code'}
                className="px-2.5 py-1.5 bg-[#222634] hover:bg-[#2c3142] text-slate-200 border border-[#353b4d] flex items-center gap-1 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5 text-blue-400" />
                <span>{lang === 'ru' ? 'Новый код' : 'New Code'}</span>
              </button>

              <button
                type="button"
                onClick={copyRoomCode}
                className="px-2.5 py-1.5 bg-[#222634] hover:bg-[#2c3142] text-slate-200 border border-[#353b4d] flex items-center gap-1 transition-colors"
              >
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-slate-400" />
                )}
                <span>{copiedCode ? (lang === 'ru' ? 'Код скоп.' : 'Copied') : (lang === 'ru' ? 'Код' : 'Code')}</span>
              </button>

              <button
                type="button"
                onClick={copyRoomLink}
                className="px-2.5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold flex items-center gap-1 transition-colors"
              >
                {copiedLink ? <Check className="w-3.5 h-3.5" /> : <ExternalLink className="w-3.5 h-3.5" />}
                <span>
                  {copiedLink
                    ? lang === 'ru'
                      ? 'Ссылка скопирована!'
                      : 'Link Copied!'
                    : lang === 'ru'
                    ? 'Ссылка напарнику'
                    : 'Invite Link'}
                </span>
              </button>
            </div>
          </div>

          {/* Join Existing Room Input */}
          <form onSubmit={handleJoin} className="flex items-center gap-2 text-xs">
            <input
              type="text"
              placeholder={
                lang === 'ru' ? 'Введите код комнаты напарника (напр. 4821)...' : 'Enter partner room code...'
              }
              value={inputCode}
              onChange={(e) => setInputCode(e.target.value)}
              className="flex-1 bg-[#13151c] border border-[#2c303d] px-3 py-2 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-blue-500 uppercase font-bold"
            />
            <button
              type="submit"
              className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold uppercase tracking-wider transition-colors shrink-0"
            >
              {lang === 'ru' ? 'Войти в канал' : 'Join Room'}
            </button>
          </form>
        </div>

        {/* 2. Tactical Role Selector */}
        <div className="bg-[#191b22] border border-[#2c303d] p-3.5 sm:p-4 space-y-3 text-xs">
          <div>
            <span className="text-[11px] font-bold text-slate-400 uppercase block mb-2">
              {lang === 'ru' ? 'Ваша роль:' : 'Your Role:'}
            </span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    id: 'spotter',
                    titleRu: 'Споттер / Наводчик',
                    titleEn: 'Spotter',
                    descRu: 'Замер на карте и передача ЦУ',
                    descEn: 'Measures & sends targets',
                  },
                  {
                    id: 'shooter',
                    titleRu: 'Стрелок (HUD)',
                    titleEn: 'Shooter (HUD)',
                    descRu: 'Прием поправок на экран/телефон',
                    descEn: 'Receives live HUD holdovers',
                  },
                  {
                    id: 'mortar',
                    titleRu: 'Минометный расчет',
                    titleEn: 'Mortar Crew',
                    descRu: 'Прием координат и азимутов',
                    descEn: 'Artillery fire missions',
                  },
                  {
                    id: 'commander',
                    titleRu: 'Корректировщик',
                    titleEn: 'Spotter Lead',
                    descRu: 'Координация целей и ветра',
                    descEn: 'Squad target coordination',
                  },
                ] as const
              )
                .filter((r) => gameConfig.supportsMortar || r.id !== 'mortar')
                .map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onChangeRoomRole(r.id)}
                  className={`p-2.5 border text-left transition-colors ${
                    roomRole === r.id
                      ? 'bg-blue-950/60 border-blue-500 text-slate-100'
                      : 'bg-[#13151c] border-[#2c303d] text-slate-400 hover:border-slate-500'
                  }`}
                >
                  <div className="font-bold text-slate-100 text-[11px]">
                    {lang === 'ru' ? r.titleRu : r.titleEn}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5 leading-tight">
                    {lang === 'ru' ? r.descRu : r.descEn}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Personal Tactical Group Selector (Single-Session Multi-Crew) */}
          <div className="pt-2 border-t border-[#2c303d] space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-400 uppercase">
                {lang === 'ru' ? 'Ваш расчёт / группа в этой сессии:' : 'Your Crew Group in Session:'}
              </span>
              <span className={`px-1.5 py-0.5 text-[10px] font-black border ${getGroupBadgeStyle(myGroupId).bgCls} ${getGroupBadgeStyle(myGroupId).textCls} ${getGroupBadgeStyle(myGroupId).borderCls}`}>
                {getGroupFullLabel(myGroupId, lang)}
              </span>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  'command',
                  ...(gameConfig.supportsMortar ? MORTAR_GROUPS : []),
                  ...(gameConfig.supportsSniper ? SNIPER_GROUPS : []),
                ] as TacticalGroupId[]
              ).map((gid) => {
                const active = myGroupId === gid;
                const col = getGroupBadgeStyle(gid);
                return (
                  <button
                    key={gid}
                    type="button"
                    onClick={() => onChangeMyGroupId(gid)}
                    className={`px-2 py-1 text-[10px] font-bold uppercase border transition-colors ${
                      active
                        ? `${col.bgCls} ${col.textCls} ${col.borderCls}`
                        : 'bg-[#13151c] text-slate-400 border-[#2c303d] hover:text-slate-200'
                    }`}
                  >
                    {gid === 'command'
                      ? lang === 'ru'
                        ? 'Корр.'
                        : 'SPOT'
                      : getGroupShortLabel(gid, lang)}
                  </button>
                );
              })}
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenShooterHUD}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold uppercase tracking-wider text-xs flex items-center justify-center gap-2 transition-colors shadow-sm"
          >
            <Smartphone className="w-4 h-4" />
            <span>
              {lang === 'ru'
                ? 'ОТКРЫТЬ ПОЛНОЭКРАННЫЙ HUD СТРЕЛКА (ДЛЯ ТЕЛЕФОНА / ВТОРОГО ЭКРАНА)'
                : 'OPEN FULLSCREEN SHOOTER HUD'}
            </span>
          </button>
        </div>

        {/* 3. Connected Squad Members Roster */}
        <div className="bg-[#191b22] border border-[#2c303d] p-3.5 sm:p-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between border-b border-[#2c303d] pb-2">
            <span className="font-bold text-slate-200 uppercase text-[11px] flex items-center gap-1.5">
              <Users className="w-3.5 h-3.5 text-emerald-400" />
              {lang === 'ru' ? 'Бойцы в канале связи' : 'Connected Squad Members'} (
              {Math.max(1, roomState.members.length)})
            </span>
            <span className="text-[10px] text-slate-500">КАНАЛ #{roomCode}</span>
          </div>

          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {roomState.members.length > 0 ? (
              roomState.members.map((m) => {
                const badge = getRoleBadge(m.role);
                const mGroup: TacticalGroupId = isTacticalGroupId(m.groupId) ? m.groupId : 'command';
                const gCol = getGroupBadgeStyle(mGroup);
                const mGame = isGameId(m.activeGame) ? GAME_CONFIGS[m.activeGame] : null;
                return (
                  <div
                    key={m.clientId}
                    className="bg-[#13151c] border border-[#2c303d] px-3 py-2 flex flex-wrap items-center justify-between gap-1.5"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 bg-emerald-500" />
                      {m.clanTag && (
                        <span className="text-amber-400 font-bold text-[11px]">[{m.clanTag}]</span>
                      )}
                      <span className="font-bold text-slate-100">{m.callsign}</span>
                      {mGame && (
                        <span className={`px-1.5 py-0.5 text-[9px] font-bold border ${mGame.badgeCls}`}>
                          {mGame.shortName}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <span className={`px-1.5 py-0.5 text-[10px] font-black border ${gCol.bgCls} ${gCol.textCls} ${gCol.borderCls}`}>
                        {getGroupShortLabel(mGroup, lang)}
                      </span>
                      <span className={`px-2 py-0.5 text-[10px] font-bold border ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>
                  </div>
                );
              })
            ) : (
              <div className="bg-[#13151c] border border-[#2c303d] px-3 py-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-emerald-500" />
                  {clanTag && <span className="text-amber-400 font-bold">[{clanTag}]</span>}
                  <span className="font-bold text-slate-100">{callsign} (Вы)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className={`px-1.5 py-0.5 text-[10px] font-black border ${getGroupBadgeStyle(myGroupId).bgCls} ${getGroupBadgeStyle(myGroupId).textCls} ${getGroupBadgeStyle(myGroupId).borderCls}`}>
                    {getGroupShortLabel(myGroupId, lang)}
                  </span>
                  <span className={`px-2 py-0.5 text-[10px] font-bold border ${getRoleBadge(roomRole).cls}`}>
                    {getRoleBadge(roomRole).label}
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ================================================================== */}
      {/* RIGHT COLUMN: TARGET RELAY, WEATHER SYNC & TACTICAL RADIO CHAT     */}
      {/* ================================================================== */}
      <div className="lg:col-span-7 space-y-3">
        {/* Personal Group Fire Order & Live TOT Card */}
        {(myPersonalOrder || isTotRunning) && (
          <div className="bg-[#191b22] border border-amber-500/50 p-3.5 space-y-2 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2c303d] pb-2">
              <div className="flex items-center gap-2">
                <Timer className="w-4 h-4 text-amber-400" />
                <span className="font-bold text-amber-300 uppercase">
                  {lang === 'ru'
                    ? `ЛИЧНАЯ СВОДКА ДЛЯ: ${getGroupFullLabel(myGroupId, 'ru')}`
                    : `PERSONAL ORDER FOR: ${getGroupFullLabel(myGroupId, 'en')}`}
                </span>
              </div>
              {isTotRunning && activeTotSync && (
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 font-black uppercase ${
                      totElapsedSec >= myTotDelaySec && secUntilImpact > 0
                        ? 'bg-emerald-600 text-white animate-pulse'
                        : secUntilImpact <= 0
                        ? 'bg-slate-800 text-emerald-300'
                        : 'bg-amber-950/70 text-amber-300 border border-amber-500/50'
                    }`}
                  >
                    {totElapsedSec >= myTotDelaySec && secUntilImpact > 0
                      ? lang === 'ru'
                        ? `ОГОНЬ! (${secUntilImpact.toFixed(1)}с)`
                        : `FIRE! (${secUntilImpact.toFixed(1)}s)`
                      : secUntilImpact <= 0
                      ? lang === 'ru'
                        ? 'В ЦЕЛИ'
                        : 'IMPACT'
                      : lang === 'ru'
                      ? `ЖДАТЬ ${secUntilFire.toFixed(1)}с`
                      : `HOLD ${secUntilFire.toFixed(1)}s`}
                  </span>
                  {onResetTotSync && (
                    <button
                      type="button"
                      onClick={onResetTotSync}
                      className="px-2 py-0.5 bg-[#13151c] border border-[#2c303d] text-slate-400 hover:text-white text-[10px]"
                    >
                      {lang === 'ru' ? 'Сброс' : 'Reset'}
                    </button>
                  )}
                </div>
              )}
            </div>

            {myPersonalOrder && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#13151c] border border-[#2c303d] p-2.5">
                <div>
                  <span className="text-[10px] text-slate-500 block">{lang === 'ru' ? 'Система' : 'System'}</span>
                  <span className="font-bold text-slate-200">{myPersonalOrder.weaponName}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">{lang === 'ru' ? 'Дист / Аз' : 'Dist / Az'}</span>
                  {myPersonalOrder.groupKind === 'mortar' ? (() => {
                    const azFmt = formatMortarAzimuth(myPersonalOrder, lang);
                    return (
                      <span className="font-bold text-blue-300">
                        {myPersonalOrder.distance}м / <span className="text-amber-300">{azFmt.primary}</span>
                        {azFmt.secondary && (
                          <span className="text-[10px] text-slate-400 ml-1">({azFmt.secondary})</span>
                        )}
                      </span>
                    );
                  })() : (
                    <span className="font-bold text-blue-300">
                      {myPersonalOrder.distance}м / {myPersonalOrder.azimuth}°
                    </span>
                  )}
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">{lang === 'ru' ? 'Угол / Вынос' : 'Elev / Hold'}</span>
                  <span className="font-bold text-emerald-300">
                    {myPersonalOrder.groupKind === 'mortar'
                      ? `${formatOrderElevation(myPersonalOrder)}${
                          myPersonalOrder.charge !== undefined ? ` (№${myPersonalOrder.charge})` : ''
                        }`
                      : myPersonalOrder.targetPosY || myPersonalOrder.hudY || '—'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">TOF / TOT</span>
                  <span className="font-bold text-amber-300">
                    {myPersonalOrder.timeOfFlight.toFixed(1)}с • +{myPersonalOrder.totDelaySec.toFixed(1)}с
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Dedicated Mortar Battery Relay Panel (M-1..M-4 + Arma тыс. & deg / Squad deg only) */}
        {(gameConfig.supportsMortar || mortarOrders.length > 0) && (
          <div className="bg-[#191b22] border border-[#2c303d] p-3.5 sm:p-4 space-y-3 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2c303d] pb-2.5">
              <span className="font-bold text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
                <Flame className="w-4 h-4 text-amber-400" />
                {lang === 'ru'
                  ? 'ПЕРЕДАЧА ДАННЫХ МИНОМЁТУ (М-1..М-4)'
                  : 'MORTAR BATTERY FIRE RELAY'}
              </span>
              <div className="flex items-center gap-2">
                <span className="text-[10px] px-2 py-0.5 bg-[#13151c] border border-[#2c303d] text-amber-300 font-bold">
                  {mortarOrders.length}/4
                </span>
                {onNavigate && gameConfig.supportsMortar && (
                  <AppLink
                    to="mortar"
                    onNavigate={onNavigate}
                    className="text-[10px] px-2 py-0.5 bg-[#222634] hover:bg-[#2c3142] border border-[#353b4d] text-amber-300 font-bold uppercase"
                  >
                    {lang === 'ru' ? 'К миномёту →' : 'Mortars →'}
                  </AppLink>
                )}
              </div>
            </div>

            {mortarOrders.length > 0 ? (
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {mortarOrders.map((o) => {
                    const col = getGroupBadgeStyle(o.groupId);
                    const azFmt = formatMortarAzimuth(o, lang);
                    const elevUnit = formatMortarMilUnit(o.milType, lang);
                    return (
                      <div
                        key={o.groupId}
                        className="bg-[#13151c] border border-[#2c303d] p-2.5 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className={`px-1.5 py-0.5 text-[10px] font-black uppercase border ${col.bgCls} ${col.textCls} ${col.borderCls}`}>
                              {o.groupLabel}
                            </span>
                            <span className="text-[11px] font-bold text-slate-200 truncate">
                              {o.targetName}
                            </span>
                          </div>
                          <span className="text-[10px] text-blue-300 font-bold shrink-0">
                            {o.distance} м
                          </span>
                        </div>

                        <div className="grid grid-cols-3 gap-1.5 bg-[#191b22] border border-[#2c303d] p-1.5 text-center">
                          <div>
                            <span className="text-[9px] text-slate-500 block">
                              {lang === 'ru' ? 'Прицел' : 'Elev'}
                            </span>
                            {o.gameId === 'squad' ? (
                              <b className="text-white text-xs">
                                {o.elevationDeg !== undefined ? o.elevationDeg.toFixed(1) : 0}°
                              </b>
                            ) : (
                              <b className="text-white text-xs">
                                {o.elevationMil ?? 0}{' '}
                                <span className="text-[9px] text-blue-400">{elevUnit}</span>
                              </b>
                            )}
                            {o.charge !== undefined && (
                              <span className="block text-[9px] text-slate-400">
                                {lang === 'ru' ? `Заряд №${o.charge}` : `Chg #${o.charge}`}
                              </span>
                            )}
                          </div>
                          <div>
                            <span className="text-[9px] text-slate-500 block">
                              {lang === 'ru' ? 'Азимут' : 'Azimuth'}
                            </span>
                            <b className="text-amber-300 text-xs block">{azFmt.primary}</b>
                            {azFmt.secondary && (
                              <span className="block text-[9px] text-slate-400">{azFmt.secondary}</span>
                            )}
                          </div>
                          <div>
                            <span className="text-[9px] text-slate-500 block">ToF / TOT</span>
                            <b className="text-sky-300 text-xs block">
                              {o.timeOfFlight.toFixed(1)}с
                            </b>
                            <span className="block text-[9px] text-emerald-400">
                              {o.totDelaySec < 0.05
                                ? '0.0с'
                                : `+${o.totDelaySec.toFixed(1)}с`}
                            </span>
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-1.5 pt-0.5">
                          <span className="text-[10px] text-slate-400 truncate">
                            {o.weaponName}
                          </span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onChangeMyGroupId(o.groupId);
                                onOpenShooterHUD();
                              }}
                              className="px-2 py-0.5 bg-blue-950/70 hover:bg-blue-900 border border-blue-500/40 text-blue-300 text-[10px] font-bold uppercase cursor-pointer"
                            >
                              HUD
                            </button>
                            {onDispatchGroupMissions && (
                              <button
                                type="button"
                                onClick={() => {
                                  onDispatchGroupMissions(
                                    [o],
                                    undefined,
                                    `${o.groupLabel}: Прицел ${formatOrderElevation(o)} | Аз ${azFmt.combined} | ToF ${o.timeOfFlight.toFixed(1)}с`
                                  );
                                  showSentFeedback(
                                    lang === 'ru'
                                      ? `Данные для ${o.groupLabel} (${azFmt.combined}) переданы в эфир!`
                                      : `Data for ${o.groupLabel} transmitted!`
                                  );
                                }}
                                className="p-1 bg-[#222634] hover:bg-[#2c3142] border border-[#353b4d] text-slate-200 cursor-pointer"
                                title={lang === 'ru' ? 'Передать расчёту в эфир' : 'Transmit to crew'}
                              >
                                <Send className="w-3 h-3" />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {onDispatchGroupMissions && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        onDispatchGroupMissions(
                          mortarOrders,
                          undefined,
                          `[${gameConfig.shortName.toUpperCase()}] ${mortarBatterySummary}`
                        );
                        showSentFeedback(
                          lang === 'ru'
                            ? `Приказы переданы ${mortarOrders.length} миномётным расчёт(ам)!`
                            : `Orders transmitted to ${mortarOrders.length} mortar crew(s)!`
                        );
                      }}
                      className="py-2 px-3 bg-blue-600 hover:bg-blue-500 text-white font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>
                        {lang === 'ru' ? 'Передать миномётам в эфир' : 'Relay Mortar Orders'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onDispatchGroupMissions(
                          mortarOrders,
                          {
                            maxTofSec: maxMortarTofSec,
                            weaponKind: 'mortar',
                            groups: mortarOrders.map((o) => o.groupId),
                          },
                          `[TOT • ${gameConfig.shortName.toUpperCase()}] ${mortarBatterySummary}`
                        );
                        showSentFeedback(
                          lang === 'ru'
                            ? `Запущен синхр. TOT залп для ${mortarOrders.length} расчёт(ов)!`
                            : `Synchronized TOT barrage dispatched!`
                        );
                      }}
                      className="py-2 px-3 bg-emerald-600 hover:bg-emerald-500 text-white font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5" />
                      <span>{lang === 'ru' ? 'Запустить TOT залп' : 'Start TOT Volley'}</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="bg-[#13151c] border border-[#2c303d] p-3 text-center text-slate-400">
                {lang === 'ru' ? (
                  <>
                    Подготовьте расчёты на странице{' '}
                    {onNavigate ? (
                      <AppLink to="mortar" onNavigate={onNavigate} className="text-amber-400 hover:underline font-bold">
                        «Миномёты»
                      </AppLink>
                    ) : (
                      '«Миномёты»'
                    )}{' '}
                    и нажмите «Расчётам» или «В Связь →» — данные по прицелу, азимуту ({activeGame === 'squad' ? 'градусы' : 'тыс. и градусы'}) и TOT появятся здесь для рассылки.
                  </>
                ) : (
                  <>
                    Prepare firing data on the{' '}
                    {onNavigate ? (
                      <AppLink to="mortar" onNavigate={onNavigate} className="text-amber-400 hover:underline font-bold">
                        Mortars
                      </AppLink>
                    ) : (
                      'Mortars'
                    )}{' '}
                    tab and click «Send to Crews» / «To Network →» to relay orders here.
                  </>
                )}
              </div>
            )}
          </div>
        )}
        {/* 1. Target Relay & Auto-Broadcast Controls */}
        <div className="bg-[#191b22] border border-[#2c303d] p-3.5 sm:p-4 space-y-3 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2c303d] pb-2.5">
            <span className="font-bold text-slate-100 uppercase tracking-wider flex items-center gap-1.5">
              <Crosshair className="w-4 h-4 text-blue-400" />
              {lang === 'ru' ? 'ПЕРЕДАЧА ЦЕЛЕУКАЗАНИЯ И ПОПРАВОК' : 'TARGET & BALLISTIC RELAY'}
            </span>

            {/* Auto-Broadcast Toggle */}
            <button
              type="button"
              onClick={onToggleAutoBroadcast}
              className={`px-2.5 py-1 border text-[11px] font-bold uppercase flex items-center gap-1.5 transition-colors ${
                autoBroadcastTargets
                  ? 'bg-emerald-950/60 border-emerald-500 text-emerald-300'
                  : 'bg-[#13151c] border-[#2c303d] text-slate-400'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>
                {lang === 'ru'
                  ? `Авто-передача целей: ${autoBroadcastTargets ? 'ВКЛ' : 'ВЫКЛ'}`
                  : `Auto-Relay: ${autoBroadcastTargets ? 'ON' : 'OFF'}`}
              </span>
            </button>
          </div>

          {/* Active Target to Send */}
          {lastTarget ? (
            <div className="bg-[#13151c] p-3 border border-[#2c303d] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] text-slate-500 uppercase block">
                    {lang === 'ru' ? 'Текущая цель в расчете:' : 'Current Target:'}
                  </span>
                  <span className="text-sm font-bold text-slate-100">
                    {lastTarget.name} • <span className="text-blue-400">{lastTarget.distance} м</span> •{' '}
                    <span className="text-amber-400">{lastTarget.azimuth}°</span>
                  </span>
                </div>
                <span className="text-[11px] text-slate-400">{lastTarget.weapon}</span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-center">
                <div className="bg-[#191b22] p-2 border border-[#2c303d] border-l-2 border-l-blue-500">
                  <span className="text-[10px] text-slate-400 block">ВЕРТИКАЛЬ (Y)</span>
                  <span className="text-base sm:text-lg font-black text-blue-400">{lastTarget.hud_y}</span>
                </div>
                <div className="bg-[#191b22] p-2 border border-[#2c303d] border-l-2 border-l-amber-500">
                  <span className="text-[10px] text-slate-400 block">ГОРИЗОНТ (X)</span>
                  <span className="text-base sm:text-lg font-black text-amber-400">{lastTarget.hud_x}</span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleTransmitTarget(lastTarget)}
                  className="py-2 px-3 bg-blue-600 hover:bg-blue-500 text-white font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{lang === 'ru' ? 'Передать цель в эфир' : 'Transmit Target'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onBroadcastEnv();
                    showSentFeedback(
                      lang === 'ru'
                        ? `Метеоданные (${windParams.wind_speed} м/с, ${windParams.wind_dir}°) переданы отряду!`
                        : 'Wind parameters synced!'
                    );
                  }}
                  className="py-2 px-3 bg-[#222634] hover:bg-[#2c3142] border border-[#353b4d] text-slate-200 font-bold uppercase tracking-wider flex items-center justify-center gap-1.5 transition-colors"
                >
                  <Wind className="w-3.5 h-3.5 text-emerald-400" />
                  <span>
                    {lang === 'ru'
                      ? `Синхр. ветер (${windParams.wind_speed} м/с)`
                      : `Sync Wind (${windParams.wind_speed} m/s)`}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            <div className="bg-[#13151c] border border-[#2c303d] p-4 text-center text-slate-400">
              {lang === 'ru' ? (
                <>
                  {gameConfig.supportsSniper && (
                    <>
                      Рассчитайте выстрел на странице{' '}
                      {onNavigate ? (
                        <AppLink to="sniper" onNavigate={onNavigate} className="text-blue-400 hover:underline font-bold">
                          «Снайпер»
                        </AppLink>
                      ) : (
                        '«Снайпер»'
                      )}
                      {', '}
                    </>
                  )}
                  {gameConfig.supportsMortar && (
                    <>
                      задайте цель на странице{' '}
                      {onNavigate ? (
                        <AppLink to="mortar" onNavigate={onNavigate} className="text-amber-400 hover:underline font-bold">
                          «Миномёты»
                        </AppLink>
                      ) : (
                        '«Миномёты»'
                      )}{' '}
                      или{' '}
                    </>
                  )}
                  зафиксируйте точку на странице{' '}
                  {onNavigate ? (
                    <AppLink to="map" onNavigate={onNavigate} className="text-emerald-400 hover:underline font-bold">
                      «Карта / Замер»
                    </AppLink>
                  ) : (
                    '«Карта / Замер»'
                  )}{' '}
                  — цель автоматически появится здесь и передастся напарнику.
                </>
              ) : (
                <>
                  {gameConfig.supportsSniper && (
                    <>
                      Calculate a shot on the{' '}
                      {onNavigate ? (
                        <AppLink to="sniper" onNavigate={onNavigate} className="text-blue-400 hover:underline font-bold">
                          Sniper
                        </AppLink>
                      ) : (
                        'Sniper'
                      )}
                      {', '}
                    </>
                  )}
                  {gameConfig.supportsMortar && (
                    <>
                      plan fire on the{' '}
                      {onNavigate ? (
                        <AppLink to="mortar" onNavigate={onNavigate} className="text-amber-400 hover:underline font-bold">
                          Mortars
                        </AppLink>
                      ) : (
                        'Mortars'
                      )}{' '}
                      or{' '}
                    </>
                  )}
                  lock a target on the{' '}
                  {onNavigate ? (
                    <AppLink to="map" onNavigate={onNavigate} className="text-emerald-400 hover:underline font-bold">
                      Map / Measure
                    </AppLink>
                  ) : (
                    'Map'
                  )}{' '}
                  page to transmit.
                </>
              )}
            </div>
          )}

          {/* Room Shared Targets History */}
          {(roomState.targets.length > 0 || targets.length > 0) && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-bold text-slate-400 uppercase">
                {lang === 'ru' ? 'Журнал целей в радиоканале:' : 'Room Target Log:'}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto pr-1">
                {(roomState.targets.length > 0 ? roomState.targets : targets).slice(0, 8).map((t, i) => (
                  <div
                    key={t.id || i}
                    className="bg-[#13151c] border border-[#2c303d] p-2 flex items-center justify-between gap-2 text-[11px]"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-200 truncate">{t.name}</div>
                      <div className="text-slate-400 text-[10px]">
                        <b className="text-blue-400">{t.distance}м</b> • {t.azimuth}° •{' '}
                        <span className="text-emerald-400">{t.hud_y}</span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          onReceiveRemoteTarget(t);
                        }}
                        className="px-2 py-1 bg-blue-950/70 hover:bg-blue-900 border border-blue-500/40 text-blue-300 text-[10px] font-bold uppercase"
                        title={lang === 'ru' ? 'Открыть на HUD стрелка' : 'Open in HUD'}
                      >
                        HUD
                      </button>
                      <button
                        type="button"
                        onClick={() => handleTransmitTarget(t)}
                        className="p-1 bg-[#222634] hover:bg-[#2c3142] border border-[#353b4d] text-slate-300"
                        title={lang === 'ru' ? 'Повторно передать в эфир' : 'Re-send'}
                      >
                        <Send className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
};
