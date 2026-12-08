import React, { useEffect, useRef, useState } from 'react';
import {
  GroupMissionOrder,
  Language,
  TacticalGroupId,
  TargetLog,
  TotSyncState,
} from '../../types/ballistics';
import {
  formatMortarAzimuth,
  formatMortarMilUnit,
  getGroupBadgeStyle,
  getGroupFullLabel,
} from '../../engine/games';
import { Volume2, VolumeX, Maximize, Minimize, X, Timer } from 'lucide-react';

interface Props {
  target: TargetLog | null;
  incomingMessage: string | null;
  myGroupId?: TacticalGroupId;
  personalOrder?: GroupMissionOrder | null;
  totSync?: TotSyncState | null;
  clockOffsetMs?: number;
  onClose: () => void;
  lang: Language;
}

export const ShooterHUDModal: React.FC<Props> = ({
  target,
  incomingMessage,
  myGroupId = 'command',
  personalOrder = null,
  totSync = null,
  clockOffsetMs = 0,
  onClose,
  lang,
}) => {
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const cuePlayedRef = useRef<string | null>(null);

  const isTotRunning = Boolean(totSync && totSync.active && totSync.maxTofSec > 0);
  const myDelaySec = personalOrder?.totDelaySec || 0;
  const effectiveStart = totSync ? totSync.issuedAtServerMs - clockOffsetMs : 0;
  const elapsedSec = isTotRunning ? Math.max(0, (nowMs - effectiveStart) / 1000) : 0;
  const secUntilFire = isTotRunning ? Math.max(0, myDelaySec - elapsedSec) : 0;
  const secUntilImpact = isTotRunning && totSync ? Math.max(0, totSync.maxTofSec - elapsedSec) : 0;
  const isFireNow = isTotRunning && elapsedSec >= myDelaySec && secUntilImpact > 0;

  useEffect(() => {
    if (!isTotRunning) return;
    const id = setInterval(() => setNowMs(Date.now()), 80);
    return () => clearInterval(id);
  }, [isTotRunning]);

  const playBeep = (freq = 880) => {
    try {
      const audioCtx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      gain.gain.setValueAtTime(0.22, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.25);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + 0.25);
    } catch (e) {
      console.error('Audio cue error', e);
    }
  };

  useEffect(() => {
    if (soundEnabled && (target || incomingMessage || personalOrder)) {
      playBeep(880);
    }
  }, [target, incomingMessage, personalOrder, soundEnabled]);

  useEffect(() => {
    if (!soundEnabled || !isFireNow || !totSync) return;
    const key = `${totSync.issuedAtServerMs}_${myGroupId}`;
    if (cuePlayedRef.current === key) return;
    cuePlayedRef.current = key;
    playBeep(1180);
  }, [soundEnabled, isFireNow, totSync, myGroupId]);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      document.exitFullscreen().catch(() => {});
      setIsFullscreen(false);
    }
  };

  useEffect(() => {
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, []);

  const groupCol = getGroupBadgeStyle(myGroupId);

  return (
    <div className="fixed inset-0 z-50 bg-[#101216] text-slate-100 flex flex-col p-4 sm:p-6 select-none overflow-y-auto md:overflow-hidden">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2c303d] pb-3 mb-3">
        <div className="flex items-center gap-2.5">
          <div className="w-2.5 h-2.5 bg-emerald-500 animate-pulse" />
          <span className="text-base font-bold tracking-wider text-slate-100 font-mono">
            {lang === 'ru' ? 'HUD РАСЧЁТА / СТРЕЛКА' : 'CREW / SHOOTER HUD'}
          </span>
          <span className={`px-2 py-0.5 text-[11px] font-mono font-black uppercase border ${groupCol.bgCls} ${groupCol.textCls} ${groupCol.borderCls}`}>
            {getGroupFullLabel(myGroupId, lang)}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-2 bg-[#1f222b] border border-[#2c303d] text-slate-300"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-emerald-400" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
          </button>
          <button
            onClick={toggleFullscreen}
            className="p-2 bg-[#1f222b] border border-[#2c303d] text-slate-300"
          >
            {isFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
          </button>
          <button
            onClick={onClose}
            className="p-2 bg-[#1f222b] border border-[#2c303d] text-slate-400 hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Live TOT Synchronization Banner if running */}
      {isTotRunning && totSync && (
        <div
          className={`mb-4 border p-4 font-mono flex flex-wrap items-center justify-between gap-3 ${
            isFireNow
              ? 'bg-emerald-950/70 border-emerald-400 animate-pulse'
              : secUntilImpact <= 0
              ? 'bg-slate-900 border-emerald-500/40'
              : 'bg-amber-950/50 border-amber-500/70'
          }`}
        >
          <div className="flex items-center gap-2.5">
            <Timer className="w-6 h-6 text-amber-300 shrink-0" />
            <div>
              <div className="text-[11px] text-slate-400 uppercase">
                {lang === 'ru' ? 'СИНХРОННЫЙ УДАР TOT' : 'SYNCHRONIZED TOT TIMER'}
              </div>
              <div className="text-2xl sm:text-4xl font-black text-white">
                {isFireNow
                  ? lang === 'ru'
                    ? 'ОГОНЬ СЕЙЧАС!'
                    : 'FIRE NOW!'
                  : secUntilImpact <= 0
                  ? lang === 'ru'
                    ? 'РАЗРЫВ / В ЦЕЛИ'
                    : 'SPLASH / IMPACT'
                  : lang === 'ru'
                  ? `ЖДАТЬ: ${secUntilFire.toFixed(1)} с`
                  : `HOLD FIRE: ${secUntilFire.toFixed(1)} s`}
              </div>
            </div>
          </div>
          <div className="text-right">
            <div className="text-[10px] text-slate-400 uppercase">
              {lang === 'ru' ? 'ДО ПАДЕНИЯ СНАРЯДА' : 'TIME TO IMPACT'}
            </div>
            <div className="text-xl sm:text-2xl font-bold text-blue-300">
              {secUntilImpact > 0 ? `${secUntilImpact.toFixed(1)} с` : '0.0 с'}
            </div>
          </div>
        </div>
      )}

      {/* Personal Group Mission Order (highest priority if targeted to your crew) */}
      {personalOrder && personalOrder.groupId === myGroupId ? (
        <div className="flex-1 flex flex-col justify-between py-1">
          <div className="bg-[#191b22] border border-[#2c303d] border-l-4 border-l-amber-500 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10px] text-amber-400 font-mono uppercase tracking-wider block">
                {personalOrder.groupKind === 'mortar'
                  ? lang === 'ru'
                    ? '■ ЛИЧНЫЕ ДАННЫЕ МИНОМЁТНОГО РАСЧЁТА:'
                    : '■ PERSONAL MORTAR CREW SOLUTION:'
                  : lang === 'ru'
                  ? '■ ЛИЧНЫЕ ДАННЫЕ СНАЙПЕРСКОГО РАСЧЁТА:'
                  : '■ PERSONAL SNIPER TEAM SOLUTION:'}
              </span>
              <h2 className="text-xl sm:text-2xl font-bold font-mono text-slate-100">
                {personalOrder.weaponName} {personalOrder.targetName ? `• ${personalOrder.targetName}` : ''}
              </h2>
            </div>
            <div className="flex items-center gap-6 font-mono text-right">
              <div>
                <span className="text-[10px] text-slate-400 block">{lang === 'ru' ? 'ДИСТАНЦИЯ' : 'DISTANCE'}</span>
                <span className="text-2xl font-bold text-slate-100">{personalOrder.distance} м</span>
              </div>
              <div className="border-l border-[#2c303d] pl-6">
                <span className="text-[10px] text-slate-400 block">{lang === 'ru' ? 'АЗИМУТ' : 'AZIMUTH'}</span>
                {personalOrder.groupKind === 'mortar' ? (() => {
                  const azFmt = formatMortarAzimuth(personalOrder, lang);
                  return (
                    <span className="text-2xl font-bold text-amber-300">
                      {azFmt.primary}
                      {azFmt.secondary && (
                        <span className="text-sm text-slate-300 font-normal ml-1.5">
                          ({azFmt.secondary})
                        </span>
                      )}
                    </span>
                  );
                })() : (
                  <span className="text-2xl font-bold text-amber-300">
                    {personalOrder.finalBearingDeg ?? personalOrder.azimuth}°
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-4 flex-1">
            <div className="bg-[#191b22] border border-[#2c303d] border-l-4 border-l-blue-500 p-6 flex flex-col justify-center items-center">
              <span className="text-xs text-slate-400 font-mono uppercase tracking-wider mb-1">
                {personalOrder.groupKind === 'mortar'
                  ? lang === 'ru'
                    ? 'УГОЛ / ПРИЦЕЛ'
                    : 'ELEVATION'
                  : lang === 'ru'
                  ? 'ВЕРТИКАЛЬНЫЙ ВЫНОС'
                  : 'ELEVATION HOLD'}
              </span>
              <div className="text-5xl sm:text-7xl font-bold font-mono text-slate-100 my-2">
                {personalOrder.groupKind === 'mortar'
                  ? personalOrder.gameId === 'squad'
                    ? `${personalOrder.elevationDeg !== undefined ? personalOrder.elevationDeg.toFixed(1) : 0}°`
                    : `${personalOrder.elevationMil ?? 0} ${formatMortarMilUnit(personalOrder.milType, lang)}`
                  : personalOrder.hudY || personalOrder.targetPosY || '—'}
              </div>
              {personalOrder.groupKind === 'mortar' && personalOrder.charge !== undefined ? (
                <span className="text-sm font-mono text-amber-300 font-bold">
                  {lang === 'ru' ? `ЗАРЯД ${personalOrder.charge}` : `CHARGE ${personalOrder.charge}`}
                  {personalOrder.gameId !== 'squad' && personalOrder.elevationDeg !== undefined
                    ? ` (${personalOrder.elevationDeg.toFixed(1)}°)`
                    : ''}
                </span>
              ) : (
                personalOrder.targetPosY && (
                  <span className="text-sm font-mono text-slate-400">{personalOrder.targetPosY}</span>
                )
              )}
            </div>

            <div className="bg-[#191b22] border border-[#2c303d] border-l-4 border-l-emerald-500 p-6 flex flex-col justify-center items-center">
              <span className="text-xs text-slate-400 font-mono uppercase tracking-wider mb-1">
                {personalOrder.groupKind === 'mortar'
                  ? lang === 'ru'
                    ? 'ЗАДЕРЖКА ВЫСТРЕЛА TOT'
                    : 'TOT HOLD DELAY'
                  : lang === 'ru'
                  ? 'ПОПРАВКА НА ВЕТЕР'
                  : 'WINDAGE HOLD'}
              </span>
              <div className="text-4xl sm:text-6xl font-bold font-mono text-slate-100 my-2">
                {personalOrder.groupKind === 'mortar'
                  ? `+${(personalOrder.totDelaySec || 0).toFixed(1)} с`
                  : personalOrder.hudX || personalOrder.targetPosX || '0.0'}
              </div>
              <span className="text-sm font-mono text-slate-400">
                TOF: {personalOrder.timeOfFlight.toFixed(2)} с •{' '}
                {personalOrder.totDelaySec > 0
                  ? `TOT +${personalOrder.totDelaySec.toFixed(1)}с`
                  : lang === 'ru'
                  ? 'ОГОНЬ ПЕРВЫМ'
                  : 'FIRST TO FIRE'}
              </span>
            </div>
          </div>
        </div>
      ) : target ? (
        <div className="flex-1 flex flex-col justify-between py-2">
          {/* Target Title & Range */}
          <div className="bg-[#191b22] border border-[#2c303d] border-l-4 border-l-blue-500 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="text-[10px] text-slate-400 font-mono uppercase tracking-wider block">
                {lang === 'ru' ? '■ ЦЕЛЬ:' : '■ TARGET:'}
              </span>
              <h2 className="text-2xl font-bold font-mono text-slate-100">
                {target.name} {target.description ? `• ${target.description}` : ''}
              </h2>
            </div>
            <div className="flex items-center gap-6 font-mono text-right">
              <div>
                <span className="text-[10px] text-slate-400 block">{lang === 'ru' ? 'ДИСТАНЦИЯ' : 'DISTANCE'}</span>
                <span className="text-2xl font-bold text-slate-100">{target.distance} м</span>
              </div>
              <div className="border-l border-[#2c303d] pl-6">
                <span className="text-[10px] text-slate-400 block">{lang === 'ru' ? 'АЗИМУТ' : 'AZIMUTH'}</span>
                <span className="text-2xl font-bold text-slate-100">{target.azimuth}°</span>
              </div>
            </div>
          </div>

          {/* Large Holdover Values */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 my-4 flex-1">
            {/* Elevation */}
            <div className="bg-[#191b22] border border-[#2c303d] border-l-4 border-l-blue-500 p-6 flex flex-col justify-center items-center">
              <span className="text-xs text-slate-400 font-mono uppercase tracking-wider mb-1">
                {lang === 'ru' ? 'Вертикальная поправка' : 'Vertical Holdover'}
              </span>
              <div className="text-5xl sm:text-7xl font-bold font-mono text-slate-100 my-2">
                {target.hud_y}
              </div>
              <span className="text-sm font-mono text-slate-400">{target.target_pos_y}</span>
            </div>

            {/* Windage */}
            <div className="bg-[#191b22] border border-[#2c303d] border-l-4 border-l-emerald-500 p-6 flex flex-col justify-center items-center">
              <span className="text-xs text-slate-400 font-mono uppercase tracking-wider mb-1">
                {lang === 'ru' ? 'Горизонтальная поправка' : 'Horizontal Holdover'}
              </span>
              <div className="text-5xl sm:text-7xl font-bold font-mono text-slate-100 my-2">
                {target.hud_x}
              </div>
              <span className="text-sm font-mono text-slate-400">{target.target_pos_x}</span>
            </div>
          </div>

          {/* Footer Metrics */}
          <div className="bg-[#191b22] border border-[#2c303d] p-3 flex items-center justify-between text-xs font-mono">
            <span className="text-slate-400">
              {lang === 'ru' ? 'Оружие:' : 'Weapon:'} <b className="text-slate-200">{target.weapon}</b>
            </span>
            <span className="text-slate-400">
              {lang === 'ru' ? 'Время полета:' : 'Time of Flight:'} <b className="text-slate-100">{target.time_of_flight.toFixed(2)} с</b>
            </span>
          </div>
        </div>
      ) : incomingMessage ? (
        <div className="flex-1 flex items-center justify-center">
          <pre className="text-sm font-mono text-slate-200 bg-[#191b22] border border-[#2c303d] p-6 max-w-xl whitespace-pre-wrap">
            {incomingMessage}
          </pre>
        </div>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center text-slate-500 text-xs space-y-2 font-mono">
          <div className="w-8 h-8 border-2 border-slate-700 border-t-blue-500 animate-spin mb-2" />
          <span>{lang === 'ru' ? '[ Ожидание поправок от споттера... ]' : '[ Awaiting target solution from spotter... ]'}</span>
        </div>
      )}
    </div>
  );
};
