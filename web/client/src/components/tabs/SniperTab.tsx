import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  GameId,
  GroupMissionOrder,
  Language,
  RifleCalculationResult,
  TacticalGroupId,
  TargetLog,
  TotSyncState,
  UnitType,
  WeaponProfile,
  WindParams,
} from '../../types/ballistics';
import {
  calculateAzimuthCalibration,
  calculateVisualDistance,
  computeRifleBallistics,
  computeWindComponents,
  safeFloat,
} from '../../engine/ballistics';
import { NumberInput } from '../NumberInput';
import {
  GAME_CONFIGS,
  SNIPER_GROUPS,
  doesWeaponMatchGame,
  getGroupBadgeStyle,
  getGroupFullLabel,
  getGroupShortLabel,
} from '../../engine/games';
import { computeTotSchedule } from '../../engine/mortar';
import {
  Crosshair,
  Copy,
  Check,
  Trash2,
  Table as TableIcon,
  Send,
  Timer,
  Users,
  Radio,
  MapPin,
  Share2,
} from 'lucide-react';
import { AppLink } from '../AppLink';
import { GameFeatureGuard } from '../GameFeatureGuard';
import { MapSessionState, MeasureMode } from '../../engine/mapPresets';
const MapMeasureTab = React.lazy(() =>
  import('./MapMeasureTab').then((m) => ({ default: m.MapMeasureTab }))
);
import { SharePayload } from '../ShareToCommunityModal';
import { WindControlsPanel } from '../WindControlsPanel';
import { ReticleAndTableSection } from './ReticleTab';

export interface SniperMapPresetItem {
  groupId: TacticalGroupId;
  distance: number;
  azimuth: number;
}

interface Props {
  activeGame: GameId;
  onChangeGame: (game: GameId) => void;
  myGroupId: TacticalGroupId;
  onChangeMyGroupId: (gid: TacticalGroupId) => void;
  sniperPresetsFromMap?: SniperMapPresetItem[];
  onDispatchGroupMissions?: (
    orders: GroupMissionOrder[],
    startTot?: { maxTofSec: number; weaponKind: 'mortar' | 'sniper'; groups: string[] },
    summaryMessage?: string
  ) => void;
  incomingPersonalOrder?: GroupMissionOrder | null;
  totSync?: TotSyncState | null;
  clockOffsetMs?: number;
  onResetTotSync?: () => void;
  roomCode?: string;
  isRoomConnected?: boolean;
  profiles: Record<string, WeaponProfile>;
  activeProfileKey: string;
  onSelectProfile: (key: string) => void;
  unitType: UnitType;
  onChangeUnitType: (unit: UnitType) => void;
  distance: number;
  onChangeDistance: (dist: number) => void;
  azimuth: number;
  onChangeAzimuth: (azimuth: number) => void;
  deltaH?: number;
  onChangeDeltaH?: (dh: number) => void;
  selectedTargetId?: string;
  onSelectTargetId?: (id: string) => void;
  mapSyncSummary?: {
    mapName: string;
    mapPresetId: string;
    scalePxPerKm: number | null;
    placedGroupsCount: number;
    hasVector: boolean;
  };
  onOpenMapTool?: (mode: MeasureMode) => void;
  mapState?: MapSessionState;
  onChangeMapState?: React.Dispatch<React.SetStateAction<MapSessionState>>;
  customMapData?: { src: string; scalePxPerKm: number; name: string } | null;
  onChangeSniperPresets?: (presets: SniperMapPresetItem[]) => void;
  onShareToCommunity?: (payload: SharePayload) => void;
  azimuthOffset: number;
  onChangeAzimuthOffset: (offset: number) => void;
  cant: number;
  onChangeCant: (cant: number) => void;
  windParams: WindParams;
  onChangeWindParams: (params: WindParams) => void;
  targets: TargetLog[];
  onAddTarget: (target: TargetLog) => void;
  onUpdateTarget?: (target: TargetLog) => void;
  onDeleteTarget: (id: string) => void;
  onSwitchTab: (tabKey: string) => void;
  onSyncToShooter?: (summary: string) => void;
  onSendToShooter?: (summary: string) => void;
  lang: Language;
}

export const SniperTab: React.FC<Props> = ({
  activeGame,
  onChangeGame,
  myGroupId,
  onChangeMyGroupId,
  sniperPresetsFromMap = [],
  onDispatchGroupMissions,
  incomingPersonalOrder,
  totSync,
  clockOffsetMs = 0,
  onResetTotSync,
  roomCode,
  isRoomConnected,
  profiles,
  activeProfileKey,
  onSelectProfile,
  unitType,
  onChangeUnitType,
  distance,
  onChangeDistance,
  azimuth,
  onChangeAzimuth,
  deltaH: propDeltaH,
  onChangeDeltaH,
  selectedTargetId: propSelectedTargetId,
  onSelectTargetId,
  mapSyncSummary,
  onOpenMapTool,
  mapState,
  onChangeMapState,
  customMapData,
  onChangeSniperPresets,
  onShareToCommunity,
  azimuthOffset,
  onChangeAzimuthOffset,
  cant,
  onChangeCant,
  windParams,
  onChangeWindParams,
  targets,
  onAddTarget,
  onDeleteTarget,
  onSwitchTab,
  onSyncToShooter,
  onSendToShooter,
  lang,
}) => {
  const gameConfig = GAME_CONFIGS[activeGame];
  const [showAllGameWeapons, setShowAllGameWeapons] = useState<boolean>(false);

  // Topo state
  const [topoTab, setTopoTab] = useState<'rangefinder' | 'map'>('rangefinder');
  const [localDeltaH, setLocalDeltaH] = useState<number>(0);
  const deltaH = propDeltaH !== undefined ? propDeltaH : localDeltaH;
  const setDeltaH = (val: number) => {
    setLocalDeltaH(val);
    onChangeDeltaH?.(val);
  };
  const [shooterH, setShooterH] = useState<number>(0);
  const [targetH, setTargetH] = useState<number>(0);

  // Visual rangefinder
  const [visHeight, setVisHeight] = useState<number>(1.7);
  const [visMrad, setVisMrad] = useState<number>(0);

  // Azimuth calibration
  const [calibRealAz, setCalibRealAz] = useState<string>('');
  const [calibMeasAz, setCalibMeasAz] = useState<string>('');

  // Target notes & management
  const [targetDesc, setTargetDesc] = useState<string>('');
  const [localSelectedTargetId, setLocalSelectedTargetId] = useState<string>('');
  const selectedTargetId = propSelectedTargetId !== undefined ? propSelectedTargetId : localSelectedTargetId;
  const setSelectedTargetId = (id: string) => {
    setLocalSelectedTargetId(id);
    onSelectTargetId?.(id);
  };

  // Results & Feedback
  const [copied, setCopied] = useState<boolean>(false);
  const [calcResult, setCalcResult] = useState<RifleCalculationResult | null>(null);
  const [lastSyncedSignature, setLastSyncedSignature] = useState<string>('');
  const [syncToast, setSyncToast] = useState<string | null>(null);
  const reticleSectionRef = useRef<HTMLDivElement | null>(null);
  const mapTeamsSectionRef = useRef<HTMLDivElement | null>(null);

  // Multi-sniper crew overrides (merged cleanly with sniperPresetsFromMap)
  const [teamOverrides, setTeamOverrides] = useState<
    Partial<Record<TacticalGroupId, { enabled?: boolean; distance?: number; azimuth?: number; deltaH?: number }>>
  >({ 'sniper-1': { enabled: true } });
  const [localTotStartMs, setLocalTotStartMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const cuePlayedRef = useRef<string | null>(null);

  const visibleProfileEntries = useMemo(() => {
    const all = Object.entries(profiles);
    if (showAllGameWeapons) return all;
    const matched = all.filter(([, p]) => doesWeaponMatchGame(p, activeGame));
    return matched.length > 0 ? matched : all;
  }, [profiles, activeGame, showAllGameWeapons]);

  const effectiveProfileKey = useMemo(() => {
    const existsInVisible = visibleProfileEntries.some(([k]) => k === activeProfileKey);
    if (existsInVisible && profiles[activeProfileKey]) return activeProfileKey;
    return visibleProfileEntries[0]?.[0] || Object.keys(profiles)[0];
  }, [visibleProfileEntries, activeProfileKey, profiles]);

  const currentProfile = profiles[effectiveProfileKey] || Object.values(profiles)[0];

  const effWindParams = useMemo<WindParams>(() => {
    if (gameConfig.supportsWindOnRifle) return windParams;
    return {
      ...windParams,
      wind_speed: 0,
      kac_cross: 0,
      kac_head: 0,
      cw_speed: 0,
    };
  }, [gameConfig.supportsWindOnRifle, windParams]);

  // Multi-sniper teams (С-1..С-4) state combining Map presets + user overrides
  const sniperTeams = useMemo(() => {
    const byMap = new Map<TacticalGroupId, SniperMapPresetItem>();
    for (const item of sniperPresetsFromMap) byMap.set(item.groupId, item);
    return SNIPER_GROUPS.map((gid, idx) => {
      const ov = teamOverrides[gid] || {};
      const mapItem = byMap.get(gid);
      const enabled = ov.enabled !== undefined ? ov.enabled : Boolean(mapItem) || idx === 0;
      const distVal = ov.distance !== undefined ? ov.distance : mapItem?.distance ?? (idx === 0 ? distance : 500 + idx * 150);
      const azVal = ov.azimuth !== undefined ? ov.azimuth : mapItem?.azimuth ?? azimuth;
      const dhVal = ov.deltaH !== undefined ? ov.deltaH : topoTab === 'map' ? targetH - shooterH : deltaH;
      const calc = computeRifleBallistics(
        { distance: distVal, delta_h: dhVal, azimuth: azVal, cant, description: '' },
        currentProfile,
        effWindParams,
        unitType,
        lang,
        idx + 1
      );
      return {
        groupId: gid,
        hasMapPreset: Boolean(mapItem),
        enabled,
        distance: distVal,
        azimuth: azVal,
        deltaH: dhVal,
        calc,
      };
    });
  }, [sniperPresetsFromMap, teamOverrides, distance, azimuth, topoTab, targetH, shooterH, deltaH, cant, currentProfile, effWindParams, unitType, lang]);

  const totByGroup = useMemo(() => {
    const activeItems = sniperTeams
      .filter((t) => t.enabled && t.calc)
      .map((t) => ({ id: t.groupId, timeOfFlight: t.calc!.time_of_flight, valid: t.distance > 0 }));
    return computeTotSchedule(activeItems);
  }, [sniperTeams]);

  const activeTotEntries = useMemo(() => Object.values(totByGroup), [totByGroup]);
  const maxSniperTofSec = activeTotEntries.length > 0 ? activeTotEntries[0].maxTofSec : 0;

  // Live TOT countdown ticker (synced room timer or local solo timer)
  const effectiveTotStart =
    totSync && totSync.active && totSync.weaponKind === 'sniper'
      ? totSync.issuedAtServerMs - clockOffsetMs
      : localTotStartMs;
  const effectiveMaxTof =
    totSync && totSync.active && totSync.weaponKind === 'sniper' ? totSync.maxTofSec : maxSniperTofSec;
  const isTotRunning = Boolean(effectiveTotStart && effectiveMaxTof > 0);
  const mySniperDelaySec =
    incomingPersonalOrder && incomingPersonalOrder.groupId === myGroupId && incomingPersonalOrder.groupKind === 'sniper'
      ? incomingPersonalOrder.totDelaySec || 0
      : totByGroup[myGroupId]?.fireDelaySec || 0;

  useEffect(() => {
    if (!isTotRunning) return;
    const id = setInterval(() => setNowMs(Date.now()), 80);
    return () => clearInterval(id);
  }, [isTotRunning]);

  const totElapsedSec = effectiveTotStart ? Math.max(0, (nowMs - effectiveTotStart) / 1000) : 0;
  const secUntilMyShot = isTotRunning ? Math.max(0, mySniperDelaySec - totElapsedSec) : 0;
  const secUntilImpact = isTotRunning ? Math.max(0, effectiveMaxTof - totElapsedSec) : 0;
  const isFireNow = isTotRunning && totElapsedSec >= mySniperDelaySec && secUntilImpact > 0;

  useEffect(() => {
    if (!isFireNow || !effectiveTotStart) return;
    const cueKey = `${effectiveTotStart}_${myGroupId}`;
    if (cuePlayedRef.current === cueKey) return;
    cuePlayedRef.current = cueKey;
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.frequency.value = 1040;
      gain.gain.setValueAtTime(0.14, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
      osc.start();
      osc.stop(ctx.currentTime + 0.25);
    } catch {
      // Audio blocked by autoplay policy
    }
  }, [isFireNow, effectiveTotStart, myGroupId]);

  const buildSniperGroupOrders = (): GroupMissionOrder[] => {
    const nowIso = new Date().toISOString();
    return sniperTeams
      .filter((t) => t.enabled && t.calc)
      .map((t) => {
        const entry = totByGroup[t.groupId];
        return {
          groupId: t.groupId,
          groupLabel: getGroupFullLabel(t.groupId, lang),
          groupKind: 'sniper' as const,
          gameId: activeGame,
          targetName: targetDesc || `${lang === 'ru' ? 'Цель' : 'Target'} (${t.distance}м)`,
          distance: t.distance,
          azimuth: t.azimuth,
          deltaH: t.deltaH,
          weaponName: currentProfile.name,
          timeOfFlight: t.calc!.time_of_flight,
          totDelaySec: entry ? entry.fireDelaySec : 0,
          maxTofSec: entry ? entry.maxTofSec : t.calc!.time_of_flight,
          hudY: t.calc!.hud_y,
          hudX: t.calc!.hud_x,
          targetPosY: t.calc!.target_pos_y,
          targetPosX: t.calc!.target_pos_x,
          unitLabel: unitType,
          summaryText: `${getGroupShortLabel(t.groupId, lang)}: ${t.distance}м / ${t.azimuth}° • ${t.calc!.target_pos_y} | ${t.calc!.target_pos_x} (TOT +${(entry ? entry.fireDelaySec : 0).toFixed(2)}с)`,
          issuedBy: getGroupShortLabel(myGroupId, lang),
          updatedAt: nowIso,
        };
      });
  };

  const effDeltaHForSync = topoTab === 'map' ? targetH - shooterH : deltaH;
  const currentInputSignature = JSON.stringify({
    profile: currentProfile.name,
    unitType,
    distance,
    azimuth,
    effDeltaH: effDeltaHForSync,
    cant,
    targetDesc,
    wind: effWindParams,
  });
  const isSyncedWithCurrentInputs = Boolean(calcResult && lastSyncedSignature === currentInputSignature);

  const liveCalcResult = useMemo<RifleCalculationResult>(
    () =>
      computeRifleBallistics(
        {
          distance,
          delta_h: effDeltaHForSync,
          azimuth,
          cant,
          description: targetDesc,
        },
        currentProfile,
        effWindParams,
        unitType,
        lang,
        targets.length + 1
      ),
    [distance, effDeltaHForSync, azimuth, cant, targetDesc, currentProfile, effWindParams, unitType, lang, targets.length]
  );
  const displayResult = isSyncedWithCurrentInputs && calcResult ? calcResult : liveCalcResult;

  const runSyncedCalculation = (dispatchAndNavigate: boolean) => {
    const effDeltaH = topoTab === 'map' ? targetH - shooterH : deltaH;
    const res = computeRifleBallistics(
      {
        distance,
        delta_h: effDeltaH,
        azimuth,
        cant,
        description: targetDesc,
      },
      currentProfile,
      effWindParams,
      unitType,
      lang,
      targets.length + 1
    );
    setCalcResult(res);

    const shouldCreateTarget = lastSyncedSignature !== currentInputSignature || !selectedTargetId;
    if (shouldCreateTarget) {
      const newTarget: TargetLog = {
        id: String(Date.now()),
        num: targets.length + 1,
        name: `${lang === 'ru' ? 'Цель' : 'Target'} ${targets.length + 1}`,
        distance,
        azimuth,
        delta_h: effDeltaH,
        cant,
        description: targetDesc,
        weapon: currentProfile.name,
        time_of_flight: res.time_of_flight,
        hud_y: res.hud_y,
        hud_x: res.hud_x,
        target_pos_y: res.target_pos_y,
        target_pos_x: res.target_pos_x,
        summary_text: res.summary_text,
        compact_payload: res.compact_payload,
        timestamp: new Date().toLocaleTimeString(),
      };
      onAddTarget(newTarget);
      setSelectedTargetId(newTarget.id);
      setLastSyncedSignature(currentInputSignature);
    }

    onSyncToShooter?.(res.summary_text);
    if (dispatchAndNavigate && onSendToShooter) {
      onSendToShooter(res.summary_text);
    }
    setSyncToast(
      lang === 'ru'
        ? isRoomConnected && roomCode
          ? `Вынос рассчитан и передан стрелку (#${roomCode})`
          : 'Вынос рассчитан и обновлён в HUD стрелка'
        : isRoomConnected && roomCode
        ? `Calculated and synced to shooter (#${roomCode})`
        : 'Calculated and updated in Shooter HUD'
    );
    setTimeout(() => setSyncToast(null), 3000);
  };

  const handleCalculate = () => {
    runSyncedCalculation(false);
  };

  const handleSendToShooterSynced = () => {
    runSyncedCalculation(true);
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(displayResult.summary_text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleVisualRangeChange = (h: number, mrad: number) => {
    setVisHeight(h);
    setVisMrad(mrad);
    if (mrad > 0) {
      const dist = calculateVisualDistance(h, mrad);
      onChangeDistance(dist);
    }
  };

  const handleApplyAzCalibration = () => {
    const real = safeFloat(calibRealAz);
    const meas = safeFloat(calibMeasAz);
    if (real >= 0 && meas >= 0) {
      const offset = calculateAzimuthCalibration(real, meas);
      onChangeAzimuthOffset(offset);
    }
  };

  const handleLoadTarget = (targetId: string) => {
    const tgt = targets.find((t) => t.id === targetId);
    if (tgt) {
      onChangeDistance(tgt.distance);
      onChangeAzimuth(tgt.azimuth);
      setDeltaH(tgt.delta_h);
      onChangeCant(tgt.cant);
      setTargetDesc(tgt.description);
      setSelectedTargetId(tgt.id);

      const res = computeRifleBallistics(
        {
          distance: tgt.distance,
          delta_h: tgt.delta_h,
          azimuth: tgt.azimuth,
          cant: tgt.cant,
          description: tgt.description,
        },
        currentProfile,
        effWindParams,
        unitType,
        lang,
        tgt.num
      );
      setCalcResult(res);
    }
  };

  if (!gameConfig.supportsSniper) {
    return (
      <GameFeatureGuard
        feature="sniper"
        activeGame={activeGame}
        lang={lang}
        onChangeGame={onChangeGame}
        onSwitchTab={onSwitchTab}
      />
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 p-2.5 sm:p-4 text-slate-200">
      {/* Top Session Bar: Game Tag + Crew Group Selector (Command / С-1..С-4) */}
      <div className="lg:col-span-12 bg-[#191b22] border border-[#2c303d] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-2 py-1 text-[10px] font-black uppercase border ${gameConfig.badgeCls}`}>
            {gameConfig.name}
          </span>
          <span className="text-[11px] text-slate-400">
            {lang === 'ru' ? 'Ваша группа:' : 'Your Group:'}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {(['command', ...SNIPER_GROUPS] as TacticalGroupId[]).map((gid) => {
              const active = myGroupId === gid;
              const col = getGroupBadgeStyle(gid);
              return (
                <button
                  key={gid}
                  type="button"
                  onClick={() => onChangeMyGroupId(gid)}
                  className={`px-2 py-0.5 text-[10px] font-bold uppercase border transition-colors ${
                    active
                      ? `${col.bgCls} ${col.textCls} ${col.borderCls}`
                      : 'bg-[#14161d] text-slate-400 border-[#2c303d] hover:text-slate-200'
                  }`}
                >
                  {gid === 'command'
                    ? lang === 'ru'
                      ? 'Корр. / Все'
                      : 'SPOT'
                    : getGroupShortLabel(gid, lang)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex items-center gap-2 text-[11px]">
          {isRoomConnected && roomCode ? (
            <span className="flex items-center gap-1.5 text-emerald-400 bg-emerald-950/30 border border-emerald-500/40 px-2 py-0.5">
              <Radio className="w-3 h-3 animate-pulse" />
              {roomCode} • {getGroupFullLabel(myGroupId, lang)}
            </span>
          ) : (
            <AppLink
              to="network"
              onNavigate={onSwitchTab}
              className="text-slate-400 hover:text-blue-400 border border-[#2c303d] px-2 py-0.5 bg-[#14161d]"
            >
              {lang === 'ru' ? 'Подключить сессию →' : 'Join Session →'}
            </AppLink>
          )}
        </div>
      </div>

      {/* Incoming Personal Sniper Order / Live TOT Banner */}
      {((incomingPersonalOrder && incomingPersonalOrder.groupKind === 'sniper') || isTotRunning) && (
        <div
          className={`lg:col-span-12 border rounded-lg p-3 font-mono transition-colors ${
            isFireNow
              ? 'bg-emerald-950/60 border-emerald-400'
              : 'bg-[#1a1d26] border-blue-500/60'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className={`px-2 py-0.5 font-black uppercase border ${getGroupBadgeStyle(myGroupId).bgCls} ${getGroupBadgeStyle(myGroupId).textCls} ${getGroupBadgeStyle(myGroupId).borderCls}`}>
                {getGroupFullLabel(myGroupId, lang)}
              </span>
              {incomingPersonalOrder && incomingPersonalOrder.groupKind === 'sniper' && (
                <>
                  <span className="text-white font-bold">
                    {lang === 'ru' ? 'ВЫНОС:' : 'HOLD:'}{' '}
                    <span className="text-blue-300">
                      {incomingPersonalOrder.targetPosY || incomingPersonalOrder.hudY || '—'}
                    </span>
                  </span>
                  <span className="text-slate-300">
                    {lang === 'ru' ? 'ВЕТЕР:' : 'WIND:'}{' '}
                    <span className="text-amber-300">
                      {incomingPersonalOrder.targetPosX || incomingPersonalOrder.hudX || '0'}
                    </span>
                  </span>
                  <span className="text-slate-400">
                    {incomingPersonalOrder.distance}м / {incomingPersonalOrder.azimuth}°
                  </span>
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              {isTotRunning ? (
                <div className="flex items-center gap-2 text-xs">
                  {isFireNow ? (
                    <span className="px-2.5 py-1 bg-emerald-600 text-white font-black uppercase animate-pulse">
                      {lang === 'ru' ? `ОГОНЬ! (РАЗРЫВ ЧЕРЕЗ ${secUntilImpact.toFixed(1)}с)` : `FIRE NOW! (${secUntilImpact.toFixed(1)}s)`}
                    </span>
                  ) : secUntilImpact <= 0 ? (
                    <span className="px-2.5 py-1 bg-slate-800 text-emerald-300 font-bold uppercase border border-emerald-500/40">
                      {lang === 'ru' ? 'ПОПАДАНИЕ / ЗАЛП ВЫПОЛНЕН' : 'IMPACT / COMPLETE'}
                    </span>
                  ) : (
                    <span className="px-2.5 py-1 bg-amber-950/70 text-amber-300 font-black uppercase border border-amber-500/60">
                      {lang === 'ru' ? `ЖДАТЬ: ${secUntilMyShot.toFixed(1)} с` : `WAIT: ${secUntilMyShot.toFixed(1)} s`}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setLocalTotStartMs(null);
                      onResetTotSync?.();
                    }}
                    className="px-2 py-1 bg-[#14161d] border border-[#2c303d] text-slate-400 hover:text-white text-[10px] uppercase"
                  >
                    {lang === 'ru' ? 'Сброс' : 'Reset'}
                  </button>
                </div>
              ) : (
                incomingPersonalOrder && (
                  <span className="text-xs text-amber-300 font-bold">
                    {lang === 'ru'
                      ? `TOT задержка: +${(incomingPersonalOrder.totDelaySec || 0).toFixed(2)} с`
                      : `TOT delay: +${(incomingPersonalOrder.totDelaySec || 0).toFixed(2)} s`}
                  </span>
                )
              )}
            </div>
          </div>
        </div>
      )}

      {syncToast && (
        <div className="fixed bottom-4 right-4 z-50 bg-emerald-950/95 border border-emerald-500 text-emerald-200 px-3.5 py-2 text-xs font-mono shadow-xl flex items-center gap-2 pointer-events-none">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{syncToast}</span>
        </div>
      )}

      {/* =================================================================== */}
      {/* LEFT COLUMN (5 Cols): Parameter Inputs, Action Buttons & Solution    */}
      {/* =================================================================== */}
      <div className="lg:col-span-5 space-y-2.5">
        {/* Weapon Profile & Unit Switch */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-1 min-w-[175px]">
            <span className="text-xs text-slate-400 font-medium whitespace-nowrap">
              {lang === 'ru' ? 'Оружие:' : 'Weapon:'}
            </span>
            <select
              value={effectiveProfileKey}
              onChange={(e) => onSelectProfile(e.target.value)}
              className="w-full min-w-0 bg-[#16181f] border border-[#2c303d] text-slate-100 text-xs rounded px-2 py-1 focus:outline-none focus:border-blue-500"
            >
              {visibleProfileEntries.map(([name]) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setShowAllGameWeapons((v) => !v)}
              title={lang === 'ru' ? 'Показать винтовки всех игр или только текущей' : 'Filter weapons by active game'}
              className={`px-2 py-1 text-[10px] font-bold uppercase border rounded whitespace-nowrap ${
                showAllGameWeapons
                  ? 'bg-amber-950/50 border-amber-500/50 text-amber-300'
                  : 'bg-[#16181f] border-[#2c303d] text-slate-400 hover:text-slate-200'
              }`}
            >
              {showAllGameWeapons ? (lang === 'ru' ? 'Все' : 'All') : gameConfig.shortName}
            </button>
          </div>

          <div className="flex items-center gap-1">
            <div className="flex bg-[#16181f] p-0.5 rounded border border-[#2c303d]">
              <button
                onClick={() => onChangeUnitType('MRAD')}
                className={`px-2 py-0.5 text-xs font-semibold rounded ${
                  unitType === 'MRAD' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                MRAD
              </button>
              <button
                onClick={() => onChangeUnitType('MOA')}
                className={`px-2 py-0.5 text-xs font-semibold rounded ${
                  unitType === 'MOA' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                MOA
              </button>
            </div>
          </div>
        </div>

        {/* Compact Primary Firing Parameters */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-2.5 space-y-2">
          {mapSyncSummary && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 bg-[#141720] border border-emerald-500/35 rounded px-2.5 py-1 text-[11px] font-mono">
              <div className="flex flex-wrap items-center gap-1.5 text-slate-300 min-w-0">
                <MapPin className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span className="truncate max-w-[160px] font-semibold text-slate-100">
                  {mapSyncSummary.mapName}
                </span>
                <span className="text-slate-500">•</span>
                <span className="text-amber-300">
                  {mapSyncSummary.scalePxPerKm
                    ? `${Math.round(mapSyncSummary.scalePxPerKm)} px/км`
                    : lang === 'ru'
                    ? 'без масшт.'
                    : 'unscaled'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  onOpenMapTool?.('distance');
                  if (mapState && onChangeMapState) {
                    mapTeamsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  } else {
                    onSwitchTab('map');
                  }
                }}
                className="px-2 py-0.5 bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-300 border border-emerald-500/40 rounded text-[10px] font-bold uppercase cursor-pointer"
              >
                {lang === 'ru' ? 'Карта →' : 'Map →'}
              </button>
            </div>
          )}

          {/* 2x2 Grid for Distance, Azimuth, Offset, Cant */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {lang === 'ru' ? 'Дистанция (м):' : 'Distance (m):'}
              </label>
              <NumberInput
                value={distance}
                onValueChange={onChangeDistance}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {lang === 'ru' ? 'Азимут на цель (°):' : 'Target Azimuth (°):'}
              </label>
              <NumberInput
                value={azimuth}
                onValueChange={onChangeAzimuth}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {lang === 'ru' ? 'Погрешность (°):' : 'Compass Offset (°):'}
              </label>
              <NumberInput
                value={azimuthOffset}
                onValueChange={onChangeAzimuthOffset}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {lang === 'ru' ? 'Завал винтовки (°):' : 'Rifle Cant (°):'}
              </label>
              <NumberInput
                value={cant}
                onValueChange={onChangeCant}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Visual Rangefinder */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2c303d] text-xs">
            <span className="text-slate-400">
              {lang === 'ru' ? 'Дальномер по сетке:' : 'Reticle Range:'}
            </span>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">{lang === 'ru' ? 'H (м):' : 'H:'}</span>
              <NumberInput
                step="0.1"
                value={visHeight}
                onValueChange={(v) => handleVisualRangeChange(v, visMrad)}
                className="w-14 bg-[#16181f] border border-[#2c303d] rounded px-1.5 py-0.5 text-center font-mono text-slate-200"
              />
              <span className="text-slate-400">MRAD:</span>
              <input
                type="number"
                step="0.1"
                placeholder="2.5"
                value={visMrad || ''}
                onChange={(e) => handleVisualRangeChange(visHeight, safeFloat(e.target.value))}
                className="w-14 bg-[#16181f] border border-[#2c303d] rounded px-1.5 py-0.5 text-center font-mono text-blue-400 focus:outline-none focus:border-blue-400"
              />
            </div>
          </div>

          {/* Azimuth Calibration Tool */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2c303d] text-xs">
            <span className="text-slate-400">
              {lang === 'ru' ? 'Калибровка азимута:' : 'Azimuth Calib:'}
            </span>
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                placeholder={lang === 'ru' ? 'Реал' : 'Real'}
                value={calibRealAz}
                onChange={(e) => setCalibRealAz(e.target.value)}
                className="w-14 bg-[#16181f] border border-[#2c303d] rounded px-1.5 py-0.5 text-center font-mono text-slate-200"
              />
              <input
                type="number"
                placeholder={lang === 'ru' ? 'Замер' : 'Meas'}
                value={calibMeasAz}
                onChange={(e) => setCalibMeasAz(e.target.value)}
                className="w-14 bg-[#16181f] border border-[#2c303d] rounded px-1.5 py-0.5 text-center font-mono text-slate-200"
              />
              <button
                type="button"
                onClick={handleApplyAzCalibration}
                className="px-2 py-0.5 bg-blue-600 hover:bg-blue-500 text-white rounded font-medium"
              >
                {lang === 'ru' ? 'Задать' : 'Set'}
              </button>
            </div>
          </div>
        </div>

        {/* Fixed-Height Topography Card */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-2.5 space-y-2">
          <div className="flex items-center justify-between border-b border-[#2c303d] pb-1.5">
            <span className="text-xs text-slate-400 font-medium">
              {lang === 'ru' ? 'Перепад высот' : 'Terrain Elevation'}
            </span>
            <div className="flex bg-[#16181f] p-0.5 rounded border border-[#2c303d] text-xs">
              <button
                type="button"
                onClick={() => setTopoTab('rangefinder')}
                className={`px-2 py-0.5 rounded ${topoTab === 'rangefinder' ? 'bg-[#262934] text-white' : 'text-slate-400'}`}
              >
                {lang === 'ru' ? 'Дальномер' : 'Rangefinder'}
              </button>
              <button
                type="button"
                onClick={() => setTopoTab('map')}
                className={`px-2 py-0.5 rounded ${topoTab === 'map' ? 'bg-[#262934] text-white' : 'text-slate-400'}`}
              >
                {lang === 'ru' ? 'По карте' : 'By Map'}
              </button>
            </div>
          </div>

          <div className="min-h-[34px] flex items-center">
            {topoTab === 'rangefinder' ? (
              <div className="flex items-center justify-between gap-2 w-full">
                <label className="text-xs text-slate-300">
                  {lang === 'ru' ? 'Перепад высоты (м, - ниже / + выше):' : 'Elevation diff (m):'}
                </label>
                <NumberInput
                  value={deltaH}
                  onValueChange={setDeltaH}
                  className="w-24 bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 text-xs font-mono text-right text-slate-100"
                />
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2 w-full text-xs">
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-slate-400 whitespace-nowrap">{lang === 'ru' ? 'Стрелок:' : 'Shooter:'}</label>
                  <NumberInput
                    value={shooterH}
                    onValueChange={setShooterH}
                    className="w-full max-w-[90px] bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 font-mono text-right text-slate-100"
                  />
                </div>
                <div className="flex items-center justify-between gap-1.5">
                  <label className="text-slate-400 whitespace-nowrap">{lang === 'ru' ? 'Цель:' : 'Target:'}</label>
                  <NumberInput
                    value={targetH}
                    onValueChange={setTargetH}
                    className="w-full max-w-[90px] bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 font-mono text-right text-slate-100"
                  />
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Fixed-Height Wind */}
        <WindControlsPanel
          windParams={windParams}
          onChangeWindParams={onChangeWindParams}
          supportsWind={gameConfig.supportsWindOnRifle}
          gameShortName={gameConfig.shortName}
          lang={lang}
          className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-2.5 space-y-2"
        />

        {/* Target Notes & Selection */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-2.5 space-y-2 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-slate-400 w-20 shrink-0">{lang === 'ru' ? 'Пометка:' : 'Note:'}</span>
            <input
              type="text"
              placeholder={lang === 'ru' ? "Например: 'Блиндаж у холма'" : "E.g. 'Bunker'"}
              value={targetDesc}
              onChange={(e) => setTargetDesc(e.target.value)}
              className="flex-1 bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 text-slate-100 placeholder:text-slate-600"
            />
          </div>

          <div className="flex items-center gap-2 pt-1.5 border-t border-[#2c303d]">
            <span className="text-slate-400 w-20 shrink-0">{lang === 'ru' ? 'Цели:' : 'Targets:'}</span>
            <select
              value={selectedTargetId}
              onChange={(e) => handleLoadTarget(e.target.value)}
              className="flex-1 min-w-0 bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 text-slate-200"
            >
              <option value="">{targets.length === 0 ? (lang === 'ru' ? 'Нет сохраненных целей' : 'No targets') : (lang === 'ru' ? '-- Выбрать цель --' : '-- Select target --')}</option>
              {targets.map((tgt) => (
                <option key={tgt.id} value={tgt.id}>
                  {tgt.name} ({tgt.distance}м, {tgt.azimuth}°) {tgt.description ? `• ${tgt.description}` : ''}
                </option>
              ))}
            </select>
            {selectedTargetId && (
              <button
                onClick={() => onDeleteTarget(selectedTargetId)}
                title={lang === 'ru' ? 'Удалить цель' : 'Delete target'}
                className="p-1 bg-[#262934] hover:bg-rose-950 text-slate-400 hover:text-rose-400 rounded border border-[#2c303d]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2">
          <button
            onClick={handleCalculate}
            className="w-full py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-mono uppercase tracking-wider font-bold text-xs transition-colors flex items-center justify-center gap-2 border border-blue-400/40 shadow-sm cursor-pointer"
          >
            <Crosshair className="w-4 h-4" />
            <span>{lang === 'ru' ? 'РАССЧИТАТЬ ВЫНОС' : 'CALCULATE HOLDOVER'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <button
              type="button"
              onClick={() => reticleSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
              className="py-1.5 bg-[#1f222b] hover:bg-[#282c38] text-slate-300 font-semibold border border-[#2c303d] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              <TableIcon className="w-3.5 h-3.5 text-slate-400" />
              <span>{lang === 'ru' ? 'СЕТКА И ТАБЛИЦА ↓' : 'RETICLE & TABLE ↓'}</span>
            </button>

            <button
              onClick={handleCopy}
              className="py-1.5 bg-[#1f222b] hover:bg-[#282c38] text-slate-300 border border-[#2c303d] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? (lang === 'ru' ? 'СКОПИРОВАНО' : 'COPIED') : (lang === 'ru' ? 'КОПИРОВАТЬ' : 'COPY')}</span>
            </button>
          </div>

          {onSendToShooter && (
            <button
              type="button"
              onClick={handleSendToShooterSynced}
              className={`w-full py-2 border font-mono uppercase tracking-wider font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                isSyncedWithCurrentInputs
                  ? 'bg-emerald-950/40 hover:bg-emerald-900/50 text-emerald-300 border-emerald-500/50'
                  : 'bg-[#1f222b] hover:bg-[#282c38] text-emerald-400 border-[#2c303d]'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              <span>
                {isSyncedWithCurrentInputs
                  ? lang === 'ru'
                    ? 'СИНХРОНИЗИРОВАНО • ОТКРЫТЬ СЕТЬ'
                    : 'SYNCED • OPEN NETWORK'
                  : lang === 'ru'
                  ? 'РАССЧИТАТЬ И ПЕРЕДАТЬ СТРЕЛКУ'
                  : 'CALCULATE & SEND TO SHOOTER'}
              </span>
            </button>
          )}

          {onShareToCommunity && (
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              <button
                type="button"
                onClick={() => {
                  const effDh = topoTab === 'map' ? targetH - shooterH : deltaH;
                  const fallbackTarget: TargetLog = {
                    id: `tgt_${Date.now()}`,
                    num: 1,
                    name: targetDesc || `${lang === 'ru' ? 'Цель' : 'Target'} (${distance}м)`,
                    distance,
                    azimuth,
                    delta_h: effDh,
                    cant,
                    weapon: currentProfile.name,
                    time_of_flight: displayResult.time_of_flight,
                    target_pos_y: displayResult.target_pos_y,
                    target_pos_x: displayResult.target_pos_x,
                    hud_y: displayResult.hud_y,
                    hud_x: displayResult.hud_x,
                    description: targetDesc || `${distance}м • ${azimuth}°`,
                    summary_text: displayResult.summary_text,
                    compact_payload: `${distance}m_${azimuth}d`,
                    timestamp: new Date().toISOString(),
                  };
                  const exportTargets = targets.length > 0 ? targets : [fallbackTarget];
                  onShareToCommunity({
                    kind: 'mission',
                    defaultTitle:
                      targetDesc ||
                      `${gameConfig.name}: ${
                        targets.length > 0
                          ? `${targets.length} ${lang === 'ru' ? 'целей' : 'targets'}`
                          : `${distance} м (${currentProfile.name.split(' ')[0]})`
                      }`,
                    defaultDescription: `${gameConfig.name} • ${currentProfile.name}`,
                    mapName: mapSyncSummary?.mapName || gameConfig.name,
                    mapPresetId: mapSyncSummary?.mapPresetId || gameConfig.defaultMapId,
                    targets: exportTargets,
                  });
                }}
                className="py-1.5 px-2 bg-amber-950/35 hover:bg-amber-900/50 text-amber-300 border border-amber-500/40 font-bold uppercase flex items-center justify-center gap-1 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {lang === 'ru' ? 'Поделиться замерами' : 'Share Targets'}
                </span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onShareToCommunity({
                    kind: 'weapon',
                    defaultTitle: currentProfile.name,
                    defaultDescription: `${gameConfig.name} • V0=${currentProfile.v0} m/s, k=${currentProfile.k_drag}`,
                    gameTag: gameConfig.mapGameTag,
                    weaponType: 'rifle',
                    caliber: currentProfile.name,
                    v0: currentProfile.v0,
                    kDrag: currentProfile.k_drag,
                    windFactor: currentProfile.wind_factor,
                    gravityFactor: currentProfile.gravity_factor,
                    scopeTable: currentProfile.scope_table,
                  })
                }
                className="py-1.5 px-2 bg-amber-950/35 hover:bg-amber-900/50 text-amber-300 border border-amber-500/40 font-bold uppercase flex items-center justify-center gap-1 transition-colors"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {lang === 'ru' ? 'Поделиться винтовкой' : 'Share Rifle'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Constant-Height Live Solution Card */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-3.5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between border-b border-[#2c303d] pb-2 mb-2.5">
              <span className="text-xs font-mono font-bold text-slate-300 uppercase tracking-wider">
                {lang === 'ru' ? '■ РЕЗУЛЬТАТ СТРЕЛЬБЫ' : '■ FIRE SOLUTION'}
              </span>
              <div className="flex items-center gap-1.5">
                <span
                  className={`text-[10px] font-mono font-bold px-2 py-0.5 border ${
                    isSyncedWithCurrentInputs
                      ? 'bg-emerald-950/60 border-emerald-500/60 text-emerald-300'
                      : 'bg-amber-950/50 border-amber-500/40 text-amber-300'
                  }`}
                >
                  {isSyncedWithCurrentInputs
                    ? lang === 'ru'
                      ? 'СИНХРОНИЗИРОВАНО'
                      : 'SYNCED'
                    : lang === 'ru'
                    ? 'ПРЕДПРОСМОТР'
                    : 'PREVIEW'}
                </span>
                <span className="text-xs font-mono font-bold text-blue-400 bg-[#16181f] px-2 py-0.5 border border-[#2c303d]">
                  {unitType}
                </span>
              </div>
            </div>

            <div className="space-y-2.5">
              {/* Holdover Elevation */}
              <div className="bg-[#16181f] border border-[#2c303d] border-l-4 border-l-blue-500 p-2.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block mb-0.5">
                  {lang === 'ru' ? 'ВЕРТИКАЛЬ (ВЫНОС):' : 'ELEVATION (HOLDOVER):'}
                </span>
                <div className="text-xl sm:text-2xl font-bold font-mono text-slate-100">
                  {displayResult.target_pos_y}
                </div>
              </div>

              {/* Holdover Windage */}
              <div className="bg-[#16181f] border border-[#2c303d] border-l-4 border-l-blue-500 p-2.5">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400 block mb-0.5">
                  {lang === 'ru' ? 'ГОРИЗОНТАЛЬ (ВЕТЕР):' : 'WINDAGE (WIND):'}
                </span>
                <div className="text-xl sm:text-2xl font-bold font-mono text-slate-100">
                  {displayResult.target_pos_x}
                </div>
              </div>

              {/* Key Metrics */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs bg-[#16181f] p-2 border border-[#2c303d] font-mono">
                <div>
                  <span className="text-[10px] text-slate-500 block">{lang === 'ru' ? 'Полет:' : 'ToF:'}</span>
                  <span className="text-slate-200">{displayResult.time_of_flight.toFixed(2)} с</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">{lang === 'ru' ? 'Боковой:' : 'Cross:'}</span>
                  <span className="text-slate-200">{displayResult.crosswind.toFixed(1)} м/с</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">{lang === 'ru' ? 'Уклон:' : 'Slope:'}</span>
                  <span className="text-slate-200">{displayResult.angle_deg.toFixed(1)}°</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">{lang === 'ru' ? 'Встречный:' : 'Head:'}</span>
                  <span className="text-slate-200">{displayResult.headwind.toFixed(1)} м/с</span>
                </div>
              </div>

              {/* Log snippet */}
              <div>
                <pre className="text-[11px] font-mono text-slate-300 bg-[#16181f] p-2 border border-[#2c303d] overflow-x-auto whitespace-pre leading-relaxed">
                  {displayResult.summary_text}
                </pre>
              </div>
            </div>
          </div>

          <div className="pt-2 mt-2 border-t border-[#2c303d] text-[10px] text-slate-500 flex justify-between font-mono">
            <span>{currentProfile.name.split(' ')[0]}</span>
            <span>Zero: 100m</span>
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* RIGHT COLUMN (7 Cols): Always-Visible Map + Sniper Groups (С-1..С-4) */}
      {/* =================================================================== */}
      <div className="lg:col-span-7 space-y-3">
        {mapState && onChangeMapState && (
          <div
            id="sniper-map-teams"
            ref={mapTeamsSectionRef}
            className="bg-[#191b22] border border-[#2c303d] rounded-lg p-2.5"
          >
            <React.Suspense
              fallback={
                <div className="p-6 text-center text-xs font-mono text-slate-400">
                  {lang === 'ru' ? 'Загрузка карты...' : 'Loading map...'}
                </div>
              }
            >
              <MapMeasureTab
                embedded
                activeGame={activeGame}
                myGroupId={myGroupId}
                onChangeSniperPresets={onChangeSniperPresets}
                lang={lang}
                azimuthOffset={azimuthOffset}
                syncedDistance={distance}
                syncedAzimuth={azimuth}
                syncedDeltaH={deltaH}
                selectedTargetId={selectedTargetId || null}
                onSelectTargetId={(id) => setSelectedTargetId(id || '')}
                mapState={mapState}
                onChangeMapState={onChangeMapState}
                onSetDistance={onChangeDistance}
                onSetAzimuth={onChangeAzimuth}
                customMapData={customMapData}
                targets={targets}
                onAddTarget={onAddTarget}
                onDeleteTarget={onDeleteTarget}
                onSwitchTab={onSwitchTab}
                onShareToCommunity={onShareToCommunity}
              />
            </React.Suspense>
          </div>
        )}

        {/* Sniper Groups (С-1..С-4) & Synchronized TOT Volley */}
        <div className="bg-[#191b22] border border-[#2c303d] rounded-lg overflow-hidden font-mono">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#2c303d] bg-[#16181f]">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                {lang === 'ru'
                  ? 'СНАЙПЕРСКИЕ РАСЧЁТЫ (С-1..С-4) И ЗАЛП (TOT)'
                  : 'SNIPER TEAMS (S-1..S-4) & TOT VOLLEY'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {sniperPresetsFromMap.length > 0 && (
                <button
                  type="button"
                  onClick={() => setTeamOverrides({})}
                  className="px-2 py-1 bg-blue-950/60 hover:bg-blue-900/60 text-blue-300 border border-blue-500/40 text-[10px] font-bold uppercase"
                >
                  {lang === 'ru'
                    ? `Синхр. с картой (${sniperPresetsFromMap.length})`
                    : `Sync Map (${sniperPresetsFromMap.length})`}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const orders = buildSniperGroupOrders();
                  const summary = orders.map((o) => o.summaryText).join(' | ');
                  onDispatchGroupMissions?.(orders, undefined, summary);
                }}
                disabled={!onDispatchGroupMissions}
                className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white text-[10px] font-bold uppercase flex items-center gap-1"
              >
                <Send className="w-3 h-3" />
                <span>{lang === 'ru' ? 'Разослать по группам' : 'Dispatch Groups'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const orders = buildSniperGroupOrders();
                  const summary = orders.map((o) => o.summaryText).join(' | ');
                  if (isRoomConnected && onDispatchGroupMissions && maxSniperTofSec > 0) {
                    onDispatchGroupMissions(
                      orders,
                      { maxTofSec: maxSniperTofSec, weaponKind: 'sniper', groups: orders.map((o) => o.groupId) },
                      summary
                    );
                  } else {
                    setLocalTotStartMs(Date.now());
                  }
                }}
                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold uppercase flex items-center gap-1"
              >
                <Timer className="w-3 h-3" />
                <span>{lang === 'ru' ? 'ЗАПУСТИТЬ TOT ЗАЛП' : 'START TOT VOLLEY'}</span>
              </button>
            </div>
          </div>

          <div className="p-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2">
            {sniperTeams.map((team) => {
              const col = getGroupBadgeStyle(team.groupId);
              const tot = totByGroup[team.groupId];
              return (
                <div
                  key={team.groupId}
                  className={`border rounded p-2.5 space-y-2 text-xs transition-colors ${
                    team.enabled
                      ? 'bg-[#14161d] border-[#373c4d]'
                      : 'bg-[#12141a]/60 border-[#222530]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <div className="flex items-center gap-1.5">
                      <span className={`px-1.5 py-0.5 text-[10px] font-black uppercase border ${col.bgCls} ${col.textCls} ${col.borderCls}`}>
                        {getGroupShortLabel(team.groupId, lang)}
                      </span>
                      {team.hasMapPreset && (
                        <span className="text-[9px] text-emerald-400 uppercase font-bold">
                          [{lang === 'ru' ? 'КАРТА' : 'MAP'}]
                        </span>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setTeamOverrides((prev) => ({
                          ...prev,
                          [team.groupId]: { ...prev[team.groupId], enabled: !team.enabled },
                        }))
                      }
                      className={`px-2 py-0.5 text-[10px] font-bold uppercase border cursor-pointer ${
                        team.enabled
                          ? 'bg-emerald-950/50 text-emerald-300 border-emerald-500/40'
                          : 'bg-[#1f222b] text-slate-400 border-[#2c303d]'
                      }`}
                    >
                      {team.enabled ? (lang === 'ru' ? 'АКТИВ' : 'ON') : (lang === 'ru' ? 'ВКЛ' : 'ADD')}
                    </button>
                  </div>

                  {/* Constant-height body even when group is disabled */}
                  <div className={`space-y-2 ${team.enabled ? '' : 'opacity-45 pointer-events-none select-none'}`}>
                    <div className="grid grid-cols-3 gap-1.5 text-[10px]">
                      <div>
                        <span className="text-slate-500 block">{lang === 'ru' ? 'Дист (м)' : 'Dist'}</span>
                        <NumberInput
                          tabIndex={team.enabled ? 0 : -1}
                          value={team.distance}
                          onValueChange={(v) =>
                            setTeamOverrides((prev) => ({
                              ...prev,
                              [team.groupId]: { ...prev[team.groupId], enabled: true, distance: v },
                            }))
                          }
                          className="w-full bg-[#191b22] border border-[#2c303d] px-1.5 py-1 text-slate-100"
                        />
                      </div>
                      <div>
                        <span className="text-slate-500 block">{lang === 'ru' ? 'Азим (°)' : 'Az'}</span>
                        <NumberInput
                          tabIndex={team.enabled ? 0 : -1}
                          value={team.azimuth}
                          onValueChange={(v) =>
                            setTeamOverrides((prev) => ({
                              ...prev,
                              [team.groupId]: { ...prev[team.groupId], enabled: true, azimuth: v },
                            }))
                          }
                          className="w-full bg-[#191b22] border border-[#2c303d] px-1.5 py-1 text-slate-100"
                        />
                      </div>
                      <div>
                        <span className="text-slate-500 block">Δh (м)</span>
                        <NumberInput
                          tabIndex={team.enabled ? 0 : -1}
                          value={team.deltaH}
                          onValueChange={(v) =>
                            setTeamOverrides((prev) => ({
                              ...prev,
                              [team.groupId]: { ...prev[team.groupId], enabled: true, deltaH: v },
                            }))
                          }
                          className="w-full bg-[#191b22] border border-[#2c303d] px-1.5 py-1 text-slate-100"
                        />
                      </div>
                    </div>

                    <div className="bg-[#191b22] border border-[#2c303d] p-2 space-y-1 text-[11px]">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400 shrink-0">Y / X:</span>
                        <span className="text-slate-100 font-bold truncate">
                          {team.calc.target_pos_y} | {team.calc.target_pos_x}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">TOF:</span>
                        <span className="text-blue-300 font-bold">{team.calc.time_of_flight.toFixed(2)} с</span>
                      </div>
                      <div className="flex justify-between pt-1 border-t border-[#2c303d]">
                        <span className="text-slate-400">TOT:</span>
                        <span
                          className={
                            !team.enabled
                              ? 'text-slate-500 font-bold'
                              : tot?.isFirstToFire
                              ? 'text-emerald-400 font-black'
                              : 'text-amber-300 font-black'
                          }
                        >
                          {!team.enabled
                            ? lang === 'ru'
                              ? 'ОТКЛЮЧЕНА'
                              : 'DISABLED'
                            : tot?.isFirstToFire
                            ? lang === 'ru'
                              ? 'ОГОНЬ ПЕРВЫМ (0.0с)'
                              : 'FIRE FIRST (0.0s)'
                            : `+${(tot?.fireDelaySec || 0).toFixed(2)} с`}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Merged Scope Reticle & Ballistic Table */}
      <div
        id="sniper-reticle-table"
        ref={reticleSectionRef}
        className="lg:col-span-12 space-y-2 pt-1"
      >
        <div className="bg-[#191b22] border border-[#2c303d] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
          <span className="font-bold uppercase tracking-wider text-slate-200 flex items-center gap-2">
            <TableIcon className="w-4 h-4 text-cyan-400" />
            <span>{lang === 'ru' ? 'ПРИЦЕЛЬНАЯ СЕТКА И ТАБЛИЦА ПОПРАВОК' : 'SCOPE RETICLE & DROP TABLE'}</span>
          </span>
          <span className="text-[11px] text-slate-400">
            {currentProfile.name} • {unitType} • {distance} м
          </span>
        </div>

        <ReticleAndTableSection
          profile={currentProfile}
          unitType={unitType}
          crosswind={computeWindComponents(effWindParams, azimuth).crosswind}
          activeDistance={distance}
          onSelectDistance={(d) => onChangeDistance(d)}
          lang={lang}
        />
      </div>
    </div>
  );
};
