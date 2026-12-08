import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  GameId,
  GroupMissionOrder,
  Language,
  MortarCalculationResult,
  MortarProfile,
  TacticalGroupId,
  TargetLog,
  TotSyncState,
  WindParams,
} from '../../types/ballistics';
import {
  computeMortarBallistics,
  computeTotSchedule,
  normalizeMortarProfile,
} from '../../engine/mortar';
import { computeWindComponents } from '../../engine/ballistics';
import { NumberInput } from '../NumberInput';
import {
  doesMortarMatchGame,
  formatMortarAzimuth,
  formatMortarMilUnit,
  getGameConfig,
  getGroupBadgeStyle,
  getGroupFullLabel,
  getGroupShortLabel,
  GROUP_COLORS,
  MORTAR_GROUPS,
} from '../../engine/games';
import { ARMA_MAP_PRESETS } from '../../engine/mapPresets';
import { AppLink } from '../AppLink';
import { GameFeatureGuard } from '../GameFeatureGuard';
import { SharePayload } from '../ShareToCommunityModal';
import { WindControlsPanel } from '../WindControlsPanel';
import {
  Copy,
  Check,
  MapPin,
  Crosshair,
  Target,
  Shield,
  Play,
  RotateCcw,
  ZoomIn,
  ZoomOut,
  Maximize2,
  AlertTriangle,
  Compass,
  Layers,
  ChevronRight,
  Trash2,
  Plus,
  Send,
  Timer,
  Users,
  Radio,
  Share2,
  Ruler,
} from 'lucide-react';

interface MortarPositionUnit {
  id: TacticalGroupId; // 'mortar-1' | 'mortar-2' | 'mortar-3' | 'mortar-4'
  label: string;
  color: string;
  pos: { x: number; y: number } | null;
  altitudeM: number;
  selectedCharge: number | 'auto';
  enabled: boolean;
}

interface ComputedMortarUnit {
  unit: MortarPositionUnit;
  distance: number;
  azimuth: number;
  deltaH: number;
  result: MortarCalculationResult;
  totDelaySec: number;
  maxTofSec: number;
  isFirstToFire: boolean;
}

interface SavedFireMission {
  id: string;
  name: string;
  groupId: TacticalGroupId;
  distance: number;
  azimuth: number;
  deltaH: number;
  charge: number;
  elevationMil: number;
  timeOfFlight: number;
  targetPos?: { x: number; y: number };
}

interface Props {
  activeGame: GameId;
  onChangeGame: (game: GameId) => void;
  myGroupId: TacticalGroupId;
  onChangeMyGroupId: (groupId: TacticalGroupId) => void;
  mortarProfiles: Record<string, MortarProfile>;
  activeMortarKey: string;
  onSelectMortar: (key: string) => void;
  distance: number;
  onChangeDistance: (dist: number) => void;
  azimuth: number;
  onChangeAzimuth: (azimuth: number) => void;
  deltaH: number;
  onChangeDeltaH: (dh: number) => void;
  azimuthOffset: number;
  onChangeAzimuthOffset: (offset: number) => void;
  windParams: WindParams;
  onChangeWindParams: (params: WindParams) => void;
  onSwitchTab: (tabKey: string) => void;
  onDispatchGroupMissions?: (
    orders: GroupMissionOrder[],
    startTot?: { maxTofSec: number; weaponKind: 'mortar'; groups: string[] },
    summaryMessage?: string
  ) => void;
  incomingPersonalOrder?: GroupMissionOrder | null;
  totSync?: TotSyncState | null;
  clockOffsetMs?: number;
  onResetTotSync?: () => void;
  roomCode?: string;
  isRoomConnected?: boolean;
  onShareToCommunity?: (payload: SharePayload) => void;
  lang: Language;
}

function playMortarTone(freq: number, duration = 0.22) {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(0.18, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  } catch {
    // Ignore audio context errors
  }
}

export const MortarTab: React.FC<Props> = ({
  activeGame,
  onChangeGame,
  myGroupId,
  onChangeMyGroupId,
  mortarProfiles,
  activeMortarKey,
  onSelectMortar,
  distance,
  onChangeDistance,
  azimuth,
  onChangeAzimuth,
  deltaH,
  onChangeDeltaH,
  azimuthOffset,
  onChangeAzimuthOffset,
  windParams,
  onChangeWindParams,
  onSwitchTab,
  onDispatchGroupMissions,
  incomingPersonalOrder,
  totSync,
  clockOffsetMs = 0,
  onResetTotSync,
  roomCode,
  isRoomConnected,
  onShareToCommunity,
  lang,
}) => {
  const isRu = lang === 'ru';
  const gameConfig = getGameConfig(activeGame);
  const isSquadGame = activeGame === 'squad';

  // Filter mortar weapons strictly for active game
  const gameMortarEntries = useMemo(() => {
    return Object.entries(mortarProfiles).filter(([, m]) => doesMortarMatchGame(m, activeGame));
  }, [mortarProfiles, activeGame]);

  const currentMortar = useMemo(() => {
    const selected = mortarProfiles[activeMortarKey];
    if (selected && doesMortarMatchGame(selected, activeGame)) {
      return normalizeMortarProfile(selected);
    }
    const fallback = gameMortarEntries[0]?.[1] || Object.values(mortarProfiles)[0];
    return normalizeMortarProfile(fallback);
  }, [mortarProfiles, activeMortarKey, activeGame, gameMortarEntries]);

  // Filter map presets strictly for active game (+ Custom)
  const gameMaps = useMemo(() => {
    return ARMA_MAP_PRESETS.filter(
      (p) => p.gameTag === gameConfig.mapGameTag && p.src
    );
  }, [gameConfig.mapGameTag]);

  const [fdcMode, setFdcMode] = useState<'map_fdc' | 'terminal'>('map_fdc');
  const [selectedMapId, setSelectedMapId] = useState<string>(gameConfig.defaultMapId);
  const [customUploadMap, setCustomUploadMap] = useState<{ src: string; scalePxPerKm: number; name: string } | null>(null);
  const [customScaleOverride, setCustomScaleOverride] = useState<Record<string, number>>({});
  const [calDistM, setCalDistM] = useState<number>(isSquadGame ? 300 : 1000);
  const [calPtA, setCalPtA] = useState<{ x: number; y: number } | null>(null);
  const [calHoverPt, setCalHoverPt] = useState<{ x: number; y: number } | null>(null);

  const activePreset = useMemo(() => {
    if (selectedMapId === 'custom_upload' && customUploadMap) {
      return {
        id: 'custom_upload',
        nameRu: customUploadMap.name,
        nameEn: customUploadMap.name,
        gameTag: 'Custom' as const,
        src: customUploadMap.src,
        scalePxPerKm: customUploadMap.scalePxPerKm,
        gridSizeM: 1000,
      };
    }
    return (
      gameMaps.find((p) => p.id === selectedMapId) ||
      gameMaps[0] ||
      ARMA_MAP_PRESETS.find((p) => p.id === gameConfig.defaultMapId) ||
      ARMA_MAP_PRESETS[0]
    );
  }, [gameMaps, selectedMapId, customUploadMap, gameConfig.defaultMapId]);

  const effectiveScalePxPerKm =
    customScaleOverride[selectedMapId] ?? activePreset?.scalePxPerKm ?? 500;

  // Keep map synced cleanly when user switches game in header
  useEffect(() => {
    setSelectedMapId(gameConfig.defaultMapId);
    setCalDistM(gameConfig.id === 'squad' ? 300 : 1000);
    setCalPtA(null);
    setCalHoverPt(null);
  }, [gameConfig.defaultMapId, gameConfig.id]);

  // Multi-position mortar crews (M-1 .. M-4)
  const [units, setUnits] = useState<MortarPositionUnit[]>([
    {
      id: 'mortar-1',
      label: 'М-1',
      color: GROUP_COLORS['mortar-1'],
      pos: null,
      altitudeM: 0,
      selectedCharge: 'auto',
      enabled: true,
    },
    {
      id: 'mortar-2',
      label: 'М-2',
      color: GROUP_COLORS['mortar-2'],
      pos: null,
      altitudeM: 0,
      selectedCharge: 'auto',
      enabled: true,
    },
  ]);

  const [focusedUnitId, setFocusedUnitId] = useState<TacticalGroupId>('mortar-1');
  const [targetPos, setTargetPos] = useState<{ x: number; y: number } | null>(null);
  const [targetAltM, setTargetAltM] = useState<number>(0);
  const [targetNameInput, setTargetNameInput] = useState<string>(isRu ? 'Цель А' : 'Target A');
  const [mapTool, setMapTool] = useState<'set_tube' | 'set_target' | 'calibrate' | 'pan'>('set_target');

  // Canvas & pan/zoom
  const [mapImage, setMapImage] = useState<HTMLImageElement | null>(null);
  const [zoom, setZoom] = useState<number>(0.4);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 50, y: 50 });
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [panStart, setPanStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [draggingEntity, setDraggingEntity] = useState<{ kind: 'unit'; id: TacticalGroupId } | { kind: 'target' } | null>(null);
  const [hoveredEntity, setHoveredEntity] = useState<{ kind: 'unit'; id: TacticalGroupId } | { kind: 'target' } | null>(null);
  const pinchRef = useRef<{
    active: boolean;
    initialDist: number;
    initialZoom: number;
    initialPan: { x: number; y: number };
    centerImgX: number;
    centerImgY: number;
  }>({
    active: false,
    initialDist: 0,
    initialZoom: 0.4,
    initialPan: { x: 50, y: 50 },
    centerImgX: 0,
    centerImgY: 0,
  });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasDimensions, setCanvasDimensions] = useState<{ w: number; h: number }>({ w: 900, h: 560 });

  // Terminal manual inputs (synced with Sniper deltaH)
  const [copied, setCopied] = useState<boolean>(false);
  const [dispatchNotice, setDispatchNotice] = useState<string | null>(null);
  const [savedMissions, setSavedMissions] = useState<SavedFireMission[]>([]);

  // Local TOT Countdown state + Network Synced TOT integration
  const [localTotStartMs, setLocalTotStartMs] = useState<number | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const firedBeepGroupsRef = useRef<Set<string>>(new Set());

  // Sync focused unit when user selects a mortar group for themselves
  useEffect(() => {
    if (myGroupId.startsWith('mortar-') && units.some((u) => u.id === myGroupId)) {
      setFocusedUnitId(myGroupId);
    }
  }, [myGroupId, units]);

  // Sync canvas dimensions
  useEffect(() => {
    const updateSize = () => {
      const container = containerRef.current;
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) setCanvasDimensions({ w, h });
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Load tactical map image & place default separated mortar positions + target
  useEffect(() => {
    if (!activePreset || !activePreset.src) return;
    const img = new Image();
    img.onload = () => {
      setMapImage(img);
      const container = containerRef.current;
      const w = container?.clientWidth || 900;
      const h = container?.clientHeight || 560;
      const fitZoom = Math.min(w / img.width, h / img.height) * 0.95;
      const initZoom = Math.max(0.18, Math.min(0.8, fitZoom || 0.35));
      setZoom(initZoom);
      setPan({
        x: Math.round((w - img.width * initZoom) / 2),
        y: Math.round((h - img.height * initZoom) / 2),
      });

      const scale = activePreset.scalePxPerKm || 500;
      // Place M-1 and M-2 ~600m and ~900m away from Target on initial map load
      const tgt = { x: Math.round(img.width * 0.56), y: Math.round(img.height * 0.42) };
      const offset1Px = Math.min(img.width * 0.2, scale * 0.65);
      const offset2Px = Math.min(img.width * 0.28, scale * 0.92);
      const pos1 = {
        x: Math.max(40, Math.round(tgt.x - offset1Px * 0.85)),
        y: Math.min(img.height - 40, Math.round(tgt.y + offset1Px * 0.52)),
      };
      const pos2 = {
        x: Math.min(img.width - 40, Math.round(tgt.x + offset2Px * 0.72)),
        y: Math.min(img.height - 40, Math.round(tgt.y + offset2Px * 0.68)),
      };

      setTargetPos(tgt);
      setUnits((prev) =>
        prev.map((u, idx) => ({
          ...u,
          pos:
            idx === 0
              ? pos1
              : idx === 1
              ? pos2
              : {
                  x: Math.max(40, Math.round(tgt.x - offset2Px * 0.4)),
                  y: Math.max(40, Math.round(tgt.y - offset1Px * 0.6)),
                },
        }))
      );
    };
    img.src = activePreset.src;
  }, [activePreset]);

  // Helper to compute distance + azimuth from image coordinates
  const measureCoords = useCallback(
    (from: { x: number; y: number }, to: { x: number; y: number }, scalePxPerKm: number) => {
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const distPx = Math.hypot(dx, dy);
      const distM = Math.round((distPx / (scalePxPerKm || 500)) * 1000);
      let deg = Math.atan2(dx, -dy) * (180 / Math.PI);
      if (deg < 0) deg += 360;
      const azDeg = Math.round(((deg - azimuthOffset + 360) % 360) * 10) / 10;
      return { distM, azDeg };
    },
    [azimuthOffset]
  );

  // Compute ballistic solutions + TOT schedule across ALL mortar positions
  const computedUnits: ComputedMortarUnit[] = useMemo(() => {
    const scale = effectiveScalePxPerKm || 500;
    const raw = units.map((u) => {
      let dist = distance;
      let az = azimuth;
      let dH = deltaH;

      if (fdcMode === 'map_fdc' && u.pos && targetPos) {
        const m = measureCoords(u.pos, targetPos, scale);
        dist = m.distM;
        az = m.azDeg;
        dH = targetAltM - u.altitudeM + deltaH;
      } else {
        dH = targetAltM - u.altitudeM + deltaH;
      }

      const windComponents = gameConfig.supportsWindOnMortar
        ? computeWindComponents(windParams, az)
        : { crosswind: 0, headwind: 0 };

      const result = computeMortarBallistics(
        {
          distance: dist,
          azimuth: az,
          delta_h: dH,
          cant: 0,
        },
        currentMortar,
        u.selectedCharge,
        windComponents.crosswind,
        lang,
        windComponents.headwind
      );

      return {
        unit: u,
        distance: dist,
        azimuth: az,
        deltaH: dH,
        result,
      };
    });

    const schedule = computeTotSchedule(
      raw.map((r) => ({
        id: r.unit.id,
        timeOfFlight: r.result.time_of_flight,
        valid: r.unit.enabled && r.result.isInRange,
      }))
    );

    return raw.map((r) => {
      const tot = schedule[r.unit.id];
      return {
        ...r,
        totDelaySec: tot ? tot.fireDelaySec : 0,
        maxTofSec: tot ? tot.maxTofSec : r.result.time_of_flight,
        isFirstToFire: tot ? tot.isFirstToFire : true,
      };
    });
  }, [
    units,
    targetPos,
    targetAltM,
    deltaH,
    fdcMode,
    distance,
    azimuth,
    measureCoords,
    effectiveScalePxPerKm,
    gameConfig.supportsWindOnMortar,
    windParams,
    currentMortar,
    lang,
  ]);

  const focusedComputed = useMemo(() => {
    return computedUnits.find((c) => c.unit.id === focusedUnitId) || computedUnits[0];
  }, [computedUnits, focusedUnitId]);

  const personalComputed = useMemo(() => {
    if (myGroupId.startsWith('mortar-')) {
      return computedUnits.find((c) => c.unit.id === myGroupId) || null;
    }
    return null;
  }, [computedUnits, myGroupId]);

  // Keep top-level App distance/azimuth synced with focused unit on map clicks/drags
  useEffect(() => {
    if (fdcMode === 'map_fdc' && focusedComputed) {
      if (focusedComputed.distance !== distance) {
        onChangeDistance(focusedComputed.distance);
      }
      if (focusedComputed.azimuth !== azimuth) {
        onChangeAzimuth(focusedComputed.azimuth);
      }
    }
  }, [fdcMode, focusedComputed?.distance, focusedComputed?.azimuth]);

  // TOT live ticker (uses room totSync if active, or local TOT timer)
  const activeTot = useMemo(() => {
    if (totSync && totSync.active && totSync.weaponKind === 'mortar') {
      return {
        isRemote: true,
        startClientMs: totSync.issuedAtServerMs - clockOffsetMs,
        maxTofSec: totSync.maxTofSec,
        commanderName: totSync.commanderName,
      };
    }
    if (localTotStartMs !== null) {
      const maxTof = Math.max(
        0,
        ...computedUnits
          .filter((c) => c.unit.enabled && c.result.isInRange)
          .map((c) => c.maxTofSec)
      );
      if (maxTof > 0) {
        return {
          isRemote: false,
          startClientMs: localTotStartMs,
          maxTofSec: maxTof,
          commanderName: isRu ? 'Командир' : 'Commander',
        };
      }
    }
    return null;
  }, [totSync, clockOffsetMs, localTotStartMs, computedUnits, isRu]);

  useEffect(() => {
    if (!activeTot) {
      firedBeepGroupsRef.current.clear();
      return;
    }
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => clearInterval(interval);
  }, [activeTot]);

  const elapsedTotSec = activeTot ? Math.max(0, (nowMs - activeTot.startClientMs) / 1000) : 0;

  // Audio cue when our crew reaches its FIRE moment
  useEffect(() => {
    if (!activeTot) return;
    const myComputed = personalComputed || focusedComputed;
    if (!myComputed) return;
    const myDelay = myComputed.totDelaySec;
    if (elapsedTotSec >= myDelay && !firedBeepGroupsRef.current.has(myComputed.unit.id)) {
      firedBeepGroupsRef.current.add(myComputed.unit.id);
      playMortarTone(880, 0.28);
    }
    if (elapsedTotSec >= activeTot.maxTofSec && !firedBeepGroupsRef.current.has('SPLASH')) {
      firedBeepGroupsRef.current.add('SPLASH');
      playMortarTone(520, 0.35);
    }
  }, [activeTot, elapsedTotSec, personalComputed, focusedComputed]);

  const handleAddMortarPosition = () => {
    const existingIds = new Set(units.map((u) => u.id));
    const nextGroup = MORTAR_GROUPS.find((g) => !existingIds.has(g));
    if (!nextGroup) return;

    const num = nextGroup.split('-')[1];
    const basePos = targetPos || units[0]?.pos || { x: 400, y: 400 };
    const newPos = mapImage
      ? {
          x: Math.max(40, Math.min(mapImage.width - 40, basePos.x + (units.length % 2 === 0 ? -160 : 160))),
          y: Math.max(40, Math.min(mapImage.height - 40, basePos.y + (units.length > 1 ? -140 : 140))),
        }
      : { x: 300, y: 300 };

    const newUnit: MortarPositionUnit = {
      id: nextGroup,
      label: `М-${num}`,
      color: GROUP_COLORS[nextGroup] || '#22d3ee',
      pos: newPos,
      altitudeM: 0,
      selectedCharge: 'auto',
      enabled: true,
    };
    setUnits((prev) => [...prev, newUnit]);
    setFocusedUnitId(nextGroup);
    setMapTool('set_tube');
  };

  const handleRemoveMortarPosition = (id: TacticalGroupId) => {
    if (units.length <= 1) return;
    const next = units.filter((u) => u.id !== id);
    setUnits(next);
    if (focusedUnitId === id && next[0]) {
      setFocusedUnitId(next[0].id);
    }
  };

  const handleDispatchBatteryOrders = (startSimultaneousTot = false) => {
    const activeValid = computedUnits.filter((c) => c.unit.enabled && c.result.isInRange);
    if (activeValid.length === 0) return;

    const nowTime = new Date().toLocaleTimeString();
    const maxTofSec = activeValid[0].maxTofSec;

    const orders: GroupMissionOrder[] = activeValid.map((c) => {
      const unitNum = c.unit.id.split('-')[1];
      const totHeader =
        activeValid.length > 1
          ? isRu
            ? `\n⏱ ОГОНЬ (TOT): ${c.isFirstToFire ? 'ПЕРВЫМ (+0.0с)' : `ЧЕРЕЗ +${c.totDelaySec.toFixed(1)}с`} (прилёт в ${maxTofSec.toFixed(1)}с)`
            : `\n⏱ TOT FIRE: ${c.isFirstToFire ? 'FIRST (+0.0s)' : `WAIT +${c.totDelaySec.toFixed(1)}s`} (impact @ ${maxTofSec.toFixed(1)}s)`
          : '';
      return {
        groupId: c.unit.id,
        groupLabel: `М-${unitNum}`,
        groupKind: 'mortar',
        gameId: activeGame,
        targetName: targetNameInput || (isRu ? 'Цель' : 'Target'),
        distance: c.distance,
        azimuth: c.azimuth,
        finalBearingDeg: c.result.final_bearing_deg,
        finalBearingMil: isSquadGame ? undefined : c.result.final_bearing_mil,
        deltaH: c.deltaH,
        weaponName: currentMortar.name,
        timeOfFlight: c.result.time_of_flight,
        totDelaySec: c.totDelaySec,
        maxTofSec,
        charge: c.result.charge,
        elevationMil: c.result.elevation_mil,
        elevationDeg: c.result.elevation_deg,
        milType: c.result.mil_type,
        windDriftMil: c.result.wind_drift_mil,
        dispersionRadius: c.result.dispersion_radius,
        summaryText: `[РАСЧЁТ М-${unitNum} • ${targetNameInput}]\n${c.result.summary_text}${totHeader}`,
        issuedBy: getGroupShortLabel(myGroupId, lang),
        updatedAt: nowTime,
      };
    });

    if (onDispatchGroupMissions) {
      const summaryLines = orders
        .map((o) => {
          const azFmt = formatMortarAzimuth(
            {
              gameId: activeGame,
              azimuth: o.azimuth,
              finalBearingDeg: o.finalBearingDeg,
              finalBearingMil: o.finalBearingMil,
              milType: o.milType,
            },
            lang
          );
          const elevStr = isSquadGame
            ? `${o.elevationDeg ?? 0}°`
            : `${o.elevationMil ?? 0} ${formatMortarMilUnit(o.milType, lang)}`;
          return `${o.groupLabel}: Прицел ${elevStr} | Аз ${azFmt.combined} | ToF ${o.timeOfFlight}с (${
            o.totDelaySec < 0.05 ? '0.0с' : `+${o.totDelaySec.toFixed(1)}с`
          })`;
        })
        .join(' • ');
      onDispatchGroupMissions(
        orders,
        startSimultaneousTot
          ? {
              maxTofSec,
              weaponKind: 'mortar',
              groups: orders.map((o) => o.groupId),
            }
          : undefined,
        `${isSquadGame ? '[SQUAD]' : '[REFORGER]'} ${targetNameInput}: ${summaryLines}`
      );
      setDispatchNotice(
        startSimultaneousTot
          ? isRu
            ? `Запущен синхр. залп (TOT) и разосланы поправки для ${orders.length} расчёт(ов)!`
            : `Synced TOT barrage & personal orders sent to ${orders.length} crew(s)!`
          : isRu
          ? `Персональные данные отправлены ${orders.length} расчёт(ам) в сессии #${roomCode}!`
          : `Personal firing orders sent to ${orders.length} crew(s)!`
      );
      setTimeout(() => setDispatchNotice(null), 3200);
    }

    if (startSimultaneousTot) {
      firedBeepGroupsRef.current.clear();
      setLocalTotStartMs(Date.now());
      setNowMs(Date.now());
    }
  };

  // Screen -> Image coordinates
  const screenToImage = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !mapImage) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - pan.x) / zoom,
      y: (clientY - rect.top - pan.y) / zoom,
    };
  };

  // Hit-test target & mortar unit markers (Target + focused unit prioritized)
  const hitTestMortarEntity = (
    pt: { x: number; y: number },
    hitRadiusImg: number
  ): { kind: 'unit'; id: TacticalGroupId } | { kind: 'target' } | null => {
    if (targetPos && Math.hypot(pt.x - targetPos.x, pt.y - targetPos.y) <= hitRadiusImg) {
      return { kind: 'target' };
    }
    const orderedUnits = [
      ...units.filter((u) => u.id === focusedUnitId),
      ...units.filter((u) => u.id !== focusedUnitId),
    ];
    for (const u of orderedUnits) {
      if (u.pos && Math.hypot(pt.x - u.pos.x, pt.y - u.pos.y) <= hitRadiusImg) {
        return { kind: 'unit', id: u.id };
      }
    }
    return null;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || e.button === 2 || e.altKey) {
      e.preventDefault();
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }

    if (e.button === 0) {
      const pt = screenToImage(e.clientX, e.clientY);

      // Allow grabbing & dragging ANY mortar or target marker in EVERY mode (including Pan)
      const hit = hitTestMortarEntity(pt, 28 / zoom);
      if (hit) {
        if (hit.kind === 'unit') {
          setFocusedUnitId(hit.id);
        }
        setHoveredEntity(hit);
        setDraggingEntity(hit);
        return;
      }

      if (mapTool === 'pan') {
        e.preventDefault();
        setIsPanning(true);
        setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
        return;
      }

      if (mapTool === 'calibrate') {
        if (!calPtA) {
          setCalPtA(pt);
          setCalHoverPt(pt);
          return;
        }
        const distPx = Math.hypot(pt.x - calPtA.x, pt.y - calPtA.y);
        if (distPx >= 4) {
          const refM = Math.max(10, Math.min(20000, calDistM || 1000));
          const nextPxPerKm = Math.round(((distPx / refM) * 1000) * 10) / 10;
          setCustomScaleOverride((prev) => ({ ...prev, [selectedMapId]: nextPxPerKm }));
          setCalPtA(null);
          setCalHoverPt(null);
          setMapTool('set_target');
          setDispatchNotice(
            isRu
              ? `Масштаб откалиброван: ${refM} м → ${Math.round(nextPxPerKm)} px/км`
              : `Scale calibrated: ${refM} m → ${Math.round(nextPxPerKm)} px/km`
          );
          setTimeout(() => setDispatchNotice(null), 3000);
        }
        return;
      }

      if (mapTool === 'set_tube') {
        setUnits((prev) => prev.map((u) => (u.id === focusedUnitId ? { ...u, pos: pt } : u)));
        setMapTool('set_target');
        return;
      }

      if (mapTool === 'set_target') {
        setTargetPos(pt);
        setDraggingEntity({ kind: 'target' });
        setHoveredEntity({ kind: 'target' });
        return;
      }
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      setPan({ x: e.clientX - panStart.x, y: e.clientY - panStart.y });
      return;
    }

    const pt = screenToImage(e.clientX, e.clientY);

    if (mapTool === 'calibrate' && calPtA) {
      setCalHoverPt(pt);
      return;
    }

    if (draggingEntity) {
      if (draggingEntity.kind === 'unit') {
        const uid = draggingEntity.id;
        setUnits((prev) => prev.map((u) => (u.id === uid ? { ...u, pos: pt } : u)));
      } else {
        setTargetPos(pt);
      }
      return;
    }

    setHoveredEntity(hitTestMortarEntity(pt, 28 / zoom));
  };

  const handleMouseUp = () => {
    setIsPanning(false);
    setDraggingEntity(null);
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!mapImage) return;

    // 2-Finger Pinch-to-Zoom & Pan
    if (e.touches.length === 2) {
      e.preventDefault();
      setIsPanning(false);
      setDraggingEntity(null);
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const canvas = canvasRef.current;
      const rect = canvas?.getBoundingClientRect();
      const midX = (t1.clientX + t2.clientX) / 2 - (rect?.left || 0);
      const midY = (t1.clientY + t2.clientY) / 2 - (rect?.top || 0);

      pinchRef.current = {
        active: true,
        initialDist: Math.max(10, dist),
        initialZoom: zoom,
        initialPan: { ...pan },
        centerImgX: (midX - pan.x) / zoom,
        centerImgY: (midY - pan.y) / zoom,
      };
      return;
    }

    // 1-Finger Touch
    if (e.touches.length === 1) {
      const t = e.touches[0];
      const pt = screenToImage(t.clientX, t.clientY);

      const hit = hitTestMortarEntity(pt, 36 / zoom);
      if (hit) {
        if (hit.kind === 'unit') {
          setFocusedUnitId(hit.id);
        }
        setHoveredEntity(hit);
        setDraggingEntity(hit);
        return;
      }

      if (mapTool === 'pan') {
        setIsPanning(true);
        setPanStart({ x: t.clientX - pan.x, y: t.clientY - pan.y });
        return;
      }

      if (mapTool === 'calibrate') {
        if (!calPtA) {
          setCalPtA(pt);
          setCalHoverPt(pt);
          return;
        }
        const distPx = Math.hypot(pt.x - calPtA.x, pt.y - calPtA.y);
        if (distPx >= 4) {
          const refM = Math.max(10, Math.min(20000, calDistM || 1000));
          const nextPxPerKm = Math.round(((distPx / refM) * 1000) * 10) / 10;
          setCustomScaleOverride((prev) => ({ ...prev, [selectedMapId]: nextPxPerKm }));
          setCalPtA(null);
          setCalHoverPt(null);
          setMapTool('set_target');
          setDispatchNotice(
            isRu
              ? `Масштаб откалиброван: ${refM} м → ${Math.round(nextPxPerKm)} px/км`
              : `Scale calibrated: ${refM} m → ${Math.round(nextPxPerKm)} px/km`
          );
          setTimeout(() => setDispatchNotice(null), 3000);
        }
        return;
      }

      if (mapTool === 'set_tube') {
        setUnits((prev) => prev.map((u) => (u.id === focusedUnitId ? { ...u, pos: pt } : u)));
        setMapTool('set_target');
        return;
      }

      if (mapTool === 'set_target') {
        setTargetPos(pt);
        setDraggingEntity({ kind: 'target' });
      }
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!mapImage) return;

    if (e.touches.length === 2 && pinchRef.current.active) {
      e.preventDefault();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const scaleFactor = dist / pinchRef.current.initialDist;
      const newZoom = Math.min(8.0, Math.max(0.1, pinchRef.current.initialZoom * scaleFactor));

      const canvas = canvasRef.current;
      const rect = canvas?.getBoundingClientRect();
      const midX = (t1.clientX + t2.clientX) / 2 - (rect?.left || 0);
      const midY = (t1.clientY + t2.clientY) / 2 - (rect?.top || 0);

      setZoom(newZoom);
      setPan({
        x: midX - pinchRef.current.centerImgX * newZoom,
        y: midY - pinchRef.current.centerImgY * newZoom,
      });
      return;
    }

    if (e.touches.length === 1 && !pinchRef.current.active) {
      const t = e.touches[0];
      if (isPanning) {
        setPan({ x: t.clientX - panStart.x, y: t.clientY - panStart.y });
        return;
      }
      if (draggingEntity) {
        const pt = screenToImage(t.clientX, t.clientY);
        if (draggingEntity.kind === 'unit') {
          const uid = draggingEntity.id;
          setUnits((prev) => prev.map((u) => (u.id === uid ? { ...u, pos: pt } : u)));
        } else {
          setTargetPos(pt);
        }
      }
    }
  };

  const handleTouchEnd = () => {
    if (pinchRef.current.active) {
      pinchRef.current.active = false;
    }
    setIsPanning(false);
    setDraggingEntity(null);
    setHoveredEntity(null);
  };

  // Non-passive wheel / touchmove lock on canvas container
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;

      setZoom((prevZoom) => {
        const newZoom = Math.min(8.0, Math.max(0.1, prevZoom * factor));
        if (Math.abs(newZoom - prevZoom) < 0.0001) return prevZoom;
        setPan((prevPan) => {
          const imgX = (mx - prevPan.x) / prevZoom;
          const imgY = (my - prevPan.y) / prevZoom;
          return { x: mx - imgX * newZoom, y: my - imgY * newZoom };
        });
        return newZoom;
      });
    };

    const onTouchMoveNative = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };

    container.addEventListener('wheel', onWheelNative, { passive: false });
    container.addEventListener('touchmove', onTouchMoveNative, { passive: false });
    return () => {
      container.removeEventListener('wheel', onWheelNative);
      container.removeEventListener('touchmove', onTouchMoveNative);
    };
  }, []);

  const zoomAtCenter = (factor: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const mx = canvas.width / 2;
    const my = canvas.height / 2;
    const newZoom = Math.min(8.0, Math.max(0.1, zoom * factor));
    const imgX = (mx - pan.x) / zoom;
    const imgY = (my - pan.y) / zoom;
    setZoom(newZoom);
    setPan({ x: mx - imgX * newZoom, y: my - imgY * newZoom });
  };

  const resetView = () => {
    if (!mapImage || !containerRef.current) return;
    const w = containerRef.current.clientWidth || 900;
    const h = containerRef.current.clientHeight || 560;
    const fitZoom = Math.min(w / mapImage.width, h / mapImage.height) * 0.95;
    const initZoom = Math.max(0.18, Math.min(0.8, fitZoom || 0.35));
    setZoom(initZoom);
    setPan({
      x: Math.round((w - mapImage.width * initZoom) / 2),
      y: Math.round((h - mapImage.height * initZoom) / 2),
    });
  };

  // Draw Interactive Multi-Position Map Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !mapImage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    ctx.drawImage(mapImage, 0, 0);

    // 1. Draw firing lines & badges from all enabled mortar positions
    for (let i = 0; i < computedUnits.length; i++) {
      const c = computedUnits[i];
      if (!c.unit.pos || !targetPos) continue;
      const isFocused = c.unit.id === focusedUnitId;

      ctx.save();
      if (!c.unit.enabled) {
        ctx.globalAlpha = 0.35;
      }

      ctx.strokeStyle = c.result.isInRange ? c.unit.color : '#ef4444';
      ctx.lineWidth = isFocused ? Math.max(2.4, 3.2 / zoom) : Math.max(1.5, 2 / zoom);
      if (!isFocused) {
        ctx.setLineDash([6 / zoom, 4 / zoom]);
      }
      ctx.beginPath();
      ctx.moveTo(c.unit.pos.x, c.unit.pos.y);
      ctx.lineTo(targetPos.x, targetPos.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Stagger mid-line badge slightly so multiple lines don't collide identically
      const tPos = 0.45 + ((i % 3) - 1) * 0.1;
      const midX = c.unit.pos.x + (targetPos.x - c.unit.pos.x) * tPos;
      const midY = c.unit.pos.y + (targetPos.y - c.unit.pos.y) * tPos;

      const milUnit = c.result.mil_type === 'WARSAW' ? 'тыс.' : 'mil';
      const elevBadge = isSquadGame
        ? `${c.result.elevation_deg}°`
        : `${c.result.elevation_mil}${milUnit}`;
      const delayLabel = c.isFirstToFire ? '0.0с' : `+${c.totDelaySec.toFixed(1)}с`;
      const badgeText = c.result.isInRange
        ? `${c.unit.label}: ${c.distance}м • ${elevBadge} • ${c.result.time_of_flight}с (${delayLabel})`
        : `${c.unit.label}: ${c.distance}м • ВНЕ ЗОНЫ`;

      const badgeW = Math.max(150, 215 / zoom);
      const badgeH = Math.max(18, 22 / zoom);
      ctx.fillStyle = isFocused ? '#0f172af5' : '#0f172ad8';
      ctx.fillRect(midX - badgeW / 2, midY - badgeH / 2, badgeW, badgeH);
      ctx.strokeStyle = c.result.isInRange ? c.unit.color : '#ef4444';
      ctx.lineWidth = Math.max(1.1, (isFocused ? 1.8 : 1.2) / zoom);
      ctx.strokeRect(midX - badgeW / 2, midY - badgeH / 2, badgeW, badgeH);

      ctx.fillStyle = '#f8fafc';
      ctx.font = `bold ${Math.max(8, Math.round(10 / zoom))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeText, midX, midY);

      ctx.restore();
    }

    // 2. Draw Target + lethal / fragmentation splash circles
    if (targetPos && effectiveScalePxPerKm) {
      ctx.save();
      const pxPerMeter = effectiveScalePxPerKm / 1000;
      const lethalR = (focusedComputed?.result.dispersion_radius || 15) * pxPerMeter;
      const fragR = lethalR * 2;

      ctx.strokeStyle = '#f59e0b88';
      ctx.lineWidth = Math.max(1.2, 1.6 / zoom);
      ctx.setLineDash([4 / zoom, 3 / zoom]);
      ctx.beginPath();
      ctx.arc(targetPos.x, targetPos.y, fragR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = '#ef444428';
      ctx.beginPath();
      ctx.arc(targetPos.x, targetPos.y, lethalR, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = Math.max(1.5, 2.0 / zoom);
      ctx.stroke();

      const tRadius = Math.max(5, 7 / zoom);
      if (hoveredEntity?.kind === 'target' || draggingEntity?.kind === 'target') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = Math.max(2, 2.6 / zoom);
        ctx.beginPath();
        ctx.arc(targetPos.x, targetPos.y, tRadius * 2.2, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(targetPos.x, targetPos.y, tRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(targetPos.x, targetPos.y, Math.max(2, 2.5 / zoom), 0, Math.PI * 2);
      ctx.fill();

      const tLabel = `${targetNameInput || 'ЦЕЛЬ'} (${isRu ? 'СПЛЭШ' : 'SPLASH'})`;
      const tLabelW = Math.max(115, 145 / zoom);
      const tLabelH = Math.max(14, 18 / zoom);
      ctx.fillStyle = '#0f172ae6';
      ctx.fillRect(targetPos.x - tLabelW / 2, targetPos.y - tRadius - tLabelH - 3 / zoom, tLabelW, tLabelH);
      ctx.strokeStyle = '#ef444499';
      ctx.lineWidth = Math.max(1, 1.2 / zoom);
      ctx.strokeRect(targetPos.x - tLabelW / 2, targetPos.y - tRadius - tLabelH - 3 / zoom, tLabelW, tLabelH);

      ctx.fillStyle = '#fca5a5';
      ctx.font = `bold ${Math.max(7, Math.round(9 / zoom))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tLabel, targetPos.x, targetPos.y - tRadius - tLabelH / 2 - 3 / zoom);
      ctx.restore();
    }

    // 3. Draw All Mortar Unit Markers
    for (const c of computedUnits) {
      if (!c.unit.pos) continue;
      const isFocused = c.unit.id === focusedUnitId;
      const isMine = c.unit.id === myGroupId;
      ctx.save();
      if (!c.unit.enabled) ctx.globalAlpha = 0.45;

      const sRadius = isFocused ? Math.max(6, 8 / zoom) : Math.max(5, 6.5 / zoom);
      const isUnitHighlighted =
        (hoveredEntity?.kind === 'unit' && hoveredEntity.id === c.unit.id) ||
        (draggingEntity?.kind === 'unit' && draggingEntity.id === c.unit.id);

      if (isUnitHighlighted) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = Math.max(2, 2.6 / zoom);
        ctx.beginPath();
        ctx.arc(c.unit.pos.x, c.unit.pos.y, sRadius * 2.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      if (isFocused || isMine) {
        ctx.strokeStyle = c.unit.color;
        ctx.lineWidth = Math.max(1.4, 2 / zoom);
        ctx.beginPath();
        ctx.arc(c.unit.pos.x, c.unit.pos.y, sRadius * 2, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = c.unit.color;
      ctx.beginPath();
      ctx.arc(c.unit.pos.x, c.unit.pos.y, sRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(c.unit.pos.x, c.unit.pos.y, Math.max(2, 2.5 / zoom), 0, Math.PI * 2);
      ctx.fill();

      const tag = isMine
        ? `${c.unit.label} (${isRu ? 'ВЫ' : 'YOU'})`
        : isFocused
        ? `${c.unit.label} •`
        : c.unit.label;
      const labelW = Math.max(58, (isMine ? 88 : 58) / zoom);
      const labelH = Math.max(14, 17 / zoom);
      ctx.fillStyle = '#0f172af0';
      ctx.fillRect(
        c.unit.pos.x - labelW / 2,
        c.unit.pos.y - sRadius * 2 - labelH - 4 / zoom,
        labelW,
        labelH
      );
      ctx.strokeStyle = c.unit.color;
      ctx.lineWidth = Math.max(1, 1.3 / zoom);
      ctx.strokeRect(
        c.unit.pos.x - labelW / 2,
        c.unit.pos.y - sRadius * 2 - labelH - 4 / zoom,
        labelW,
        labelH
      );

      ctx.fillStyle = c.unit.color;
      ctx.font = `bold ${Math.max(8, Math.round(9.5 / zoom))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        tag,
        c.unit.pos.x,
        c.unit.pos.y - sRadius * 2 - labelH / 2 - 4 / zoom
      );
      ctx.restore();
    }

    // 4. Scale calibration overlay line (if calibrating)
    if (mapTool === 'calibrate' && calPtA) {
      const endPt = calHoverPt || calPtA;
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = Math.max(2, 2.6 / zoom);
      ctx.setLineDash([6 / zoom, 4 / zoom]);
      ctx.beginPath();
      ctx.moveTo(calPtA.x, calPtA.y);
      ctx.lineTo(endPt.x, endPt.y);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const p of [calPtA, endPt]) {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(5, 6 / zoom), 0, Math.PI * 2);
        ctx.fill();
      }

      const midX = (calPtA.x + endPt.x) / 2;
      const midY = (calPtA.y + endPt.y) / 2;
      const bw = Math.max(92, 114 / zoom);
      const bh = Math.max(18, 22 / zoom);
      ctx.fillStyle = '#0f172af0';
      ctx.fillRect(midX - bw / 2, midY - bh / 2, bw, bh);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = Math.max(1.2, 1.5 / zoom);
      ctx.strokeRect(midX - bw / 2, midY - bh / 2, bw, bh);
      ctx.fillStyle = '#fde68a';
      ctx.font = `bold ${Math.max(8, Math.round(10 / zoom))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`${calDistM} м`, midX, midY);
      ctx.restore();
    }

    ctx.restore();
  }, [
    mapImage,
    pan,
    zoom,
    computedUnits,
    focusedComputed,
    focusedUnitId,
    myGroupId,
    targetPos,
    targetNameInput,
    effectiveScalePxPerKm,
    mapTool,
    calPtA,
    calHoverPt,
    calDistM,
    hoveredEntity,
    draggingEntity,
    isSquadGame,
    isRu,
  ]);

  // Upload custom map screenshot inside Mortar FDC
  const handleCustomMapUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const src = ev.target?.result as string;
      if (src) {
        setCustomUploadMap({
          src,
          scalePxPerKm: activePreset?.scalePxPerKm || 500,
          name: file.name,
        });
        setSelectedMapId('custom_upload');
      }
    };
    reader.readAsDataURL(file);
  };

  // =========================================================================
  // BLOCKED GUARD FOR ARMA 3 & DAYZ (Prevent user confusion!)
  // =========================================================================
  if (!gameConfig.supportsMortar) {
    return (
      <GameFeatureGuard
        feature="mortar"
        activeGame={activeGame}
        lang={lang}
        onChangeGame={onChangeGame}
        onSwitchTab={onSwitchTab}
      />
    );
  }

  const displayComputed = personalComputed || focusedComputed;
  const chargeKeys = Object.keys(currentMortar.charges || { 0: { charge: 0 } })
    .map(Number)
    .sort((a, b) => a - b);

  const handleSaveMission = () => {
    if (!displayComputed?.result.isInRange) return;
    const mNum = savedMissions.length + 1;
    const newMission: SavedFireMission = {
      id: `msn_${Date.now()}`,
      name: targetNameInput || `${isRu ? 'Задача' : 'Mission'} #${mNum}`,
      groupId: displayComputed.unit.id,
      distance: displayComputed.distance,
      azimuth: displayComputed.azimuth,
      deltaH: displayComputed.deltaH,
      charge: displayComputed.result.charge,
      elevationMil: displayComputed.result.elevation_mil,
      timeOfFlight: displayComputed.result.time_of_flight,
      targetPos: targetPos || undefined,
    };
    setSavedMissions([newMission, ...savedMissions]);
  };

  const handleCopyCommand = () => {
    const textToCopy = incomingPersonalOrder?.summaryText || displayComputed?.result.summary_text;
    if (!textToCopy) return;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 p-2.5 sm:p-4 text-slate-200">
      {/* Feedback Toast */}
      {dispatchNotice && (
        <div className="fixed bottom-4 right-4 z-50 bg-emerald-950/95 border border-emerald-500 text-emerald-200 px-3.5 py-2 rounded text-xs font-mono shadow-xl flex items-center gap-2 pointer-events-none">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{dispatchNotice}</span>
        </div>
      )}

      {/* =================================================================== */}
      {/* TOP SESSION BAR: Game Tag + Group Selector (М-1..М-4) + FDC Mode    */}
      {/* =================================================================== */}
      <div className="lg:col-span-12 bg-[#191b22] border border-[#2c303d] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-2 py-1 text-[10px] font-black uppercase border ${gameConfig.badgeCls}`}>
            {isSquadGame ? 'SQUAD • UE4 6400 MIL' : gameConfig.name}
          </span>
          <span className="text-[11px] text-slate-400">
            {isRu ? 'Ваша группа:' : 'Your Group:'}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {(['command', ...MORTAR_GROUPS] as TacticalGroupId[]).map((gid) => {
              const active = myGroupId === gid;
              const col = getGroupBadgeStyle(gid);
              return (
                <button
                  key={gid}
                  type="button"
                  onClick={() => onChangeMyGroupId(gid)}
                  className={`px-2 py-0.5 text-[10px] font-bold uppercase border transition-colors cursor-pointer ${
                    active
                      ? `${col.bgCls} ${col.textCls} ${col.borderCls}`
                      : 'bg-[#14161d] text-slate-400 border-[#2c303d] hover:text-slate-200'
                  }`}
                >
                  {gid === 'command'
                    ? isRu
                      ? 'Корр. / Все'
                      : 'SPOT'
                    : getGroupShortLabel(gid, lang)}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px]">
          <div className="flex bg-[#16181f] p-0.5 rounded border border-[#2c303d]">
            <button
              type="button"
              onClick={() => setFdcMode('map_fdc')}
              className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded transition-colors flex items-center gap-1 cursor-pointer ${
                fdcMode === 'map_fdc'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <MapPin className="w-3 h-3" />
              <span>{isRu ? 'Карта FDC' : 'Map FDC'}</span>
            </button>

            <button
              type="button"
              onClick={() => setFdcMode('terminal')}
              className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded transition-colors flex items-center gap-1 cursor-pointer ${
                fdcMode === 'terminal'
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Layers className="w-3 h-3" />
              <span>{isRu ? 'Ручной ввод' : 'Manual'}</span>
            </button>
          </div>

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
              {isRu ? 'Подключить сессию →' : 'Join Session →'}
            </AppLink>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* PERSONAL REMOTE FIRE ORDER BANNER (for M-1 / M-2 / M-3 / M-4 client) */}
      {/* =================================================================== */}
      {myGroupId.startsWith('mortar-') && incomingPersonalOrder && incomingPersonalOrder.groupKind === 'mortar' && (
        <div className="lg:col-span-12 bg-emerald-950/35 border border-emerald-500/70 rounded-lg p-3 font-mono flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="flex items-center gap-2 text-[11px] font-bold text-emerald-300 uppercase">
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              <span>
                {isRu
                  ? `ЛИЧНЫЙ ПРИКАЗ ИЗ ЭФИРА ДЛЯ ${incomingPersonalOrder.groupLabel} (от ${incomingPersonalOrder.issuedBy} • ${incomingPersonalOrder.updatedAt})`
                  : `INCOMING ORDER FOR ${incomingPersonalOrder.groupLabel}`}
              </span>
            </div>
            <div className="text-xs text-slate-300">
              {incomingPersonalOrder.targetName} • {incomingPersonalOrder.distance}м •{' '}
              {incomingPersonalOrder.weaponName}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <div className="bg-[#16181f] border border-blue-500/60 rounded px-3 py-1.5 text-center">
              <span className="text-[9px] text-slate-400 block">{isRu ? 'ПРИЦЕЛ' : 'ELEV'}</span>
              {incomingPersonalOrder.gameId === 'squad' ? (
                <b className="text-lg text-white">
                  {incomingPersonalOrder.elevationDeg ?? 0}°
                </b>
              ) : (
                <b className="text-lg text-white">
                  {incomingPersonalOrder.elevationMil}{' '}
                  <span className="text-[10px] text-blue-400">
                    {formatMortarMilUnit(incomingPersonalOrder.milType, lang)}
                  </span>
                </b>
              )}
            </div>
            <div className="bg-[#16181f] border border-amber-500/60 rounded px-3 py-1.5 text-center">
              <span className="text-[9px] text-slate-400 block">{isRu ? 'АЗИМУТ' : 'AZIMUTH'}</span>
              {(() => {
                const azFmt = formatMortarAzimuth(incomingPersonalOrder, lang);
                return (
                  <b className="text-lg text-amber-300">
                    {azFmt.primary}
                    {azFmt.secondary && (
                      <span className="text-[10px] text-slate-300 ml-1">({azFmt.secondary})</span>
                    )}
                  </b>
                );
              })()}
            </div>
            <div className="bg-[#16181f] border border-emerald-500/60 rounded px-3 py-1.5 text-center">
              <span className="text-[9px] text-slate-400 block">TOT</span>
              <b className="text-lg text-emerald-300">
                {incomingPersonalOrder.totDelaySec < 0.05
                  ? isRu
                    ? '0.0с (1-й)'
                    : '0.0s'
                  : `+${incomingPersonalOrder.totDelaySec.toFixed(1)}с`}
              </b>
            </div>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* LEFT COLUMN (5 Cols): System, Parameters, Wind, Actions & Solution  */}
      {/* =================================================================== */}
      <div className="lg:col-span-5 space-y-2.5">
        {/* 1. Mortar System & Charge Card */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-2.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 flex-1 min-w-[185px]">
            <span className="text-xs text-slate-400 font-medium whitespace-nowrap">
              {isRu ? 'Система:' : 'System:'}
            </span>
            <select
              value={currentMortar.name}
              onChange={(e) => {
                onSelectMortar(e.target.value);
                setUnits((prev) => prev.map((u) => ({ ...u, selectedCharge: 'auto' })));
              }}
              className="w-full min-w-0 bg-[#16181f] border border-[#2c303d] text-slate-100 text-xs rounded px-2 py-1 focus:outline-none focus:border-blue-500"
            >
              {gameMortarEntries.map(([name]) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>
          </div>

          {isSquadGame ? (
            <span className="px-2 py-1 bg-amber-950/40 border border-amber-500/40 text-amber-300 text-[10px] font-mono font-bold rounded">
              {isRu ? 'Без ветра (UE4)' : 'Zero Wind (UE4)'}
            </span>
          ) : (
            <div className="flex items-center gap-1.5">
              <span className="text-xs text-slate-400 font-medium whitespace-nowrap">
                {isRu ? `Заряд (${focusedComputed?.unit.label}):` : `Chg (${focusedComputed?.unit.label}):`}
              </span>
              <div className="flex bg-[#16181f] p-0.5 rounded border border-[#2c303d] text-xs font-mono">
                <button
                  type="button"
                  onClick={() =>
                    setUnits((prev) =>
                      prev.map((u) => (u.id === focusedUnitId ? { ...u, selectedCharge: 'auto' } : u))
                    )
                  }
                  className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                    focusedComputed?.unit.selectedCharge === 'auto'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {isRu ? 'Авто' : 'Auto'}
                </button>
                {chargeKeys.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() =>
                      setUnits((prev) =>
                        prev.map((u) => (u.id === focusedUnitId ? { ...u, selectedCharge: c } : u))
                      )
                    }
                    className={`px-2 py-0.5 text-[11px] font-semibold rounded cursor-pointer ${
                      focusedComputed?.unit.selectedCharge === c
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {c}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* 2. Primary Firing Parameters & Terrain Altitudes */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-2.5 space-y-2">
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {isRu ? 'Дистанция (м):' : 'Distance (m):'}
              </label>
              <NumberInput
                value={distance}
                onValueChange={onChangeDistance}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {isRu ? 'Азимут (°):' : 'Azimuth (°):'}
              </label>
              <NumberInput
                value={azimuth}
                onValueChange={onChangeAzimuth}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {isRu ? 'Перепад высот (м):' : 'Elevation diff (m):'}
              </label>
              <NumberInput
                value={deltaH}
                onValueChange={onChangeDeltaH}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {isRu ? 'Поправка компаса (°):' : 'Compass offset (°):'}
              </label>
              <NumberInput
                value={azimuthOffset}
                onValueChange={onChangeAzimuthOffset}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Target Metadata & Target Altitude */}
          <div className="grid grid-cols-2 gap-2 pt-2 border-t border-[#2c303d] text-xs">
            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {isRu ? 'Название цели:' : 'Target Name:'}
              </label>
              <input
                type="text"
                value={targetNameInput}
                onChange={(e) => setTargetNameInput(e.target.value)}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1 text-xs font-mono text-slate-100 focus:outline-none focus:border-blue-500"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {isRu ? 'Высота цели (м):' : 'Target Alt (m):'}
              </label>
              <NumberInput
                value={targetAltM}
                onValueChange={setTargetAltM}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2.5 py-1 text-xs font-mono text-amber-300 text-right focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Per-Unit Terrain Altitudes */}
          <div className="pt-2 border-t border-[#2c303d] space-y-1.5">
            <span className="block text-[11px] text-slate-400">
              {isRu ? 'Высоты позиций (м):' : 'Position Altitudes (m):'}
            </span>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {computedUnits.map((c) => (
                <div
                  key={c.unit.id}
                  className="bg-[#16181f] border border-[#2c303d] rounded p-1.5 flex flex-col gap-1 font-mono"
                >
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-bold" style={{ color: c.unit.color }}>
                      {c.unit.label}
                    </span>
                    <span className="text-slate-400">
                      {c.deltaH >= 0 ? `+${c.deltaH}` : c.deltaH}м
                    </span>
                  </div>
                  <NumberInput
                    value={c.unit.altitudeM}
                    onValueChange={(val) =>
                      setUnits((prev) =>
                        prev.map((u) => (u.id === c.unit.id ? { ...u, altitudeM: val } : u))
                      )
                    }
                    className="w-full bg-[#191b22] border border-[#2c303d] rounded px-1.5 py-0.5 text-slate-100 font-bold text-xs text-center focus:outline-none focus:border-blue-500"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 3. Shared Wind Parameters (synced with Sniper) */}
        <WindControlsPanel
          windParams={windParams}
          onChangeWindParams={onChangeWindParams}
          supportsWind={gameConfig.supportsWindOnMortar}
          gameShortName={gameConfig.shortName}
          lang={lang}
          className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-2.5 space-y-2"
        />

        {/* 4. Action Buttons */}
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => handleDispatchBatteryOrders(true)}
            disabled={!computedUnits.some((c) => c.unit.enabled && c.result.isInRange)}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-mono uppercase tracking-wider font-bold text-xs rounded transition-colors flex items-center justify-center gap-2 border border-emerald-400/40 shadow-sm cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>{isRu ? 'ЗАПУСТИТЬ СИНХР. ЗАЛП (TOT)' : 'START TOT VOLLEY'}</span>
          </button>

          <div className="grid grid-cols-2 gap-2 text-xs font-mono">
            <button
              type="button"
              onClick={handleCopyCommand}
              disabled={!displayComputed?.result.isInRange && !incomingPersonalOrder}
              className="py-1.5 bg-[#1f222b] hover:bg-[#282c38] text-slate-300 border border-[#2c303d] rounded font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? (isRu ? 'СКОПИРОВАНО' : 'COPIED') : isRu ? 'КОПИРОВАТЬ' : 'COPY ORDER'}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveMission}
              disabled={!displayComputed?.result.isInRange}
              className="py-1.5 bg-[#1f222b] hover:bg-[#282c38] text-emerald-300 border border-[#2c303d] rounded font-semibold flex items-center justify-center gap-1.5 transition-colors disabled:opacity-40 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isRu ? 'В СПИСОК ЦЕЛЕЙ' : 'SAVE TARGET'}</span>
            </button>
          </div>

          {onDispatchGroupMissions && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
              <button
                type="button"
                onClick={() => handleDispatchBatteryOrders(false)}
                disabled={!computedUnits.some((c) => c.unit.enabled && c.result.isInRange)}
                title={
                  isRoomConnected
                    ? isRu
                      ? `Отправить расчётам в комнату #${roomCode}`
                      : `Send to room #${roomCode}`
                    : undefined
                }
                className="py-2 px-2 bg-[#1f222b] hover:bg-[#282c38] disabled:opacity-40 text-blue-300 border border-[#2c303d] rounded uppercase tracking-wider font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isRu ? 'Расчётам' : 'To Crews'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  handleDispatchBatteryOrders(false);
                  onSwitchTab('network');
                }}
                disabled={!computedUnits.some((c) => c.unit.enabled && c.result.isInRange)}
                className="py-2 px-2 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white border border-blue-400/50 rounded uppercase tracking-wider font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{isRu ? 'В Связь →' : 'To Network →'}</span>
              </button>
            </div>
          )}

          {onShareToCommunity && displayComputed && (
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              <button
                type="button"
                onClick={() => {
                  const fallbackTarget: TargetLog = {
                    id: `mortar_tgt_${Date.now()}`,
                    num: 1,
                    name: targetNameInput || (isRu ? 'Огневая задача' : 'Fire Mission'),
                    distance: displayComputed.distance,
                    azimuth: displayComputed.azimuth,
                    delta_h: displayComputed.deltaH,
                    cant: 0,
                    weapon: currentMortar.name,
                    time_of_flight: displayComputed.result.time_of_flight,
                    target_pos_y: `${displayComputed.result.elevation_mil} mil`,
                    target_pos_x: `${displayComputed.result.final_bearing_deg}°`,
                    hud_y: `${displayComputed.result.elevation_mil} mil`,
                    hud_x: `${displayComputed.result.final_bearing_deg}°`,
                    description: `Заряд ${displayComputed.result.charge} • ToF ${displayComputed.result.time_of_flight}с`,
                    summary_text: displayComputed.result.summary_text,
                    compact_payload: `${displayComputed.distance}m_${displayComputed.azimuth}d`,
                    timestamp: new Date().toISOString(),
                  };
                  const shareTargets: TargetLog[] =
                    savedMissions.length > 0
                      ? savedMissions.map((m, i) => ({
                          id: m.id,
                          num: i + 1,
                          name: m.name,
                          distance: m.distance,
                          azimuth: m.azimuth,
                          delta_h: 0,
                          cant: 0,
                          weapon: currentMortar.name,
                          time_of_flight: m.timeOfFlight,
                          target_pos_y: `${m.elevationMil} mil`,
                          target_pos_x: `${m.azimuth}°`,
                          hud_y: `${m.elevationMil} mil`,
                          hud_x: `${m.azimuth}°`,
                          description: `${getGroupShortLabel(m.groupId, lang)} • ${m.elevationMil} mil`,
                          summary_text: `${m.name}: ${m.distance}м • ${m.azimuth}° • ${m.elevationMil} mil`,
                          compact_payload: `${m.distance}m_${m.azimuth}d`,
                          timestamp: new Date().toISOString(),
                        }))
                      : [fallbackTarget];

                  const mapLabel = activePreset
                    ? isRu
                      ? activePreset.nameRu
                      : activePreset.nameEn
                    : gameConfig.name;
                  onShareToCommunity({
                    kind: 'mission',
                    defaultTitle: `${currentMortar.name}: ${
                      savedMissions.length > 0
                        ? `${savedMissions.length} ${isRu ? 'задач' : 'missions'}`
                        : `${displayComputed.distance} м`
                    }`,
                    defaultDescription: `${gameConfig.name} • ${mapLabel}`,
                    mapName: mapLabel,
                    mapPresetId: activePreset?.id || gameConfig.defaultMapId,
                    targets: shareTargets,
                  });
                }}
                className="py-1.5 px-2 bg-amber-950/35 hover:bg-amber-900/50 text-amber-300 border border-amber-500/40 rounded font-bold uppercase flex items-center justify-center gap-1 transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {isRu ? 'Поделиться замерами' : 'Share Targets'}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onShareToCommunity({
                    kind: 'weapon',
                    defaultTitle: currentMortar.name,
                    defaultDescription: `${gameConfig.name} • ${currentMortar.caliber}`,
                    gameTag: gameConfig.mapGameTag,
                    weaponType: 'mortar',
                    caliber: currentMortar.caliber,
                    mortarData: currentMortar,
                  })
                }
                className="py-1.5 px-2 bg-amber-950/35 hover:bg-amber-900/50 text-amber-300 border border-amber-500/40 rounded font-bold uppercase flex items-center justify-center gap-1 transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {isRu ? 'Поделиться миномётом' : 'Share Mortar'}
                </span>
              </button>
            </div>
          )}
        </div>

        {/* 5. Focused / Personal Live Fire Solution Card */}
        {displayComputed && (
          <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-3.5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between border-b border-[#2c303d] pb-2 mb-2.5">
                <span className="text-xs font-mono font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Target className="w-3.5 h-3.5 text-blue-400" />
                  <span>
                    {personalComputed
                      ? isRu
                        ? `■ ВАШ РАСЧЁТ (${personalComputed.unit.label})`
                        : `■ YOUR CREW (${personalComputed.unit.label})`
                      : isRu
                      ? `■ ПРИКАЗ: ${displayComputed.unit.label}`
                      : `■ ORDER: ${displayComputed.unit.label}`}
                  </span>
                </span>
                <span className="text-[11px] font-mono font-bold text-blue-400 bg-[#16181f] px-2 py-0.5 rounded border border-[#2c303d]">
                  {isSquadGame
                    ? 'SQUAD (°)'
                    : `${displayComputed.result.mil_type} (${displayComputed.result.mil_type === 'WARSAW' ? '6000' : '6400'})`}
                </span>
              </div>

              {displayComputed.result.isInRange ? (() => {
                const res = displayComputed.result;
                const milUnit = res.mil_type === 'WARSAW' ? 'тыс.' : 'mil';
                const fullCircleMil = res.mil_type === 'WARSAW' ? 6000 : 6400;
                const rawAzDiff =
                  res.final_bearing_mil !== undefined && res.bearing_mil !== undefined
                    ? res.final_bearing_mil - res.bearing_mil
                    : 0;
                const signedCrossMil =
                  Math.abs(rawAzDiff) > fullCircleMil / 2
                    ? rawAzDiff > 0
                      ? rawAzDiff - fullCircleMil
                      : rawAzDiff + fullCircleMil
                    : rawAzDiff;
                const hCorr = res.height_correction_mil;
                const wLong = res.wind_long_m ?? 0;
                return (
                  <div className="space-y-2.5">
                    <div className="grid grid-cols-2 gap-2">
                      <div className="bg-[#16181f] border border-[#2c303d] border-l-4 border-l-blue-500 rounded-md p-2.5 font-mono">
                        <span className="text-[10px] uppercase tracking-wider text-slate-400 block mb-0.5">
                          {isRu ? 'ПРИЦЕЛ:' : 'ELEVATION:'}
                        </span>
                        {isSquadGame ? (
                          <>
                            <div className="text-xl sm:text-2xl font-bold text-slate-100">
                              <span>{res.elevation_deg}°</span>
                            </div>
                            <span className="text-[10px] text-slate-400 block mt-0.5">
                              Δh: {displayComputed.deltaH >= 0 ? `+${displayComputed.deltaH}` : displayComputed.deltaH} м
                            </span>
                          </>
                        ) : (
                          <>
                            <div className="text-xl sm:text-2xl font-bold text-slate-100 flex items-baseline gap-1.5">
                              <span>{res.elevation_mil}</span>
                              <span className="text-[10px] text-blue-400 font-bold uppercase">
                                {milUnit}
                              </span>
                            </div>
                            <span className="text-[10px] text-slate-400 block mt-0.5">
                              {res.elevation_deg}°
                              {hCorr !== undefined && (
                                <span className="text-slate-300">
                                  {' '}
                                  • ΔП: {hCorr >= 0 ? `+${hCorr}` : hCorr} {milUnit}
                                </span>
                              )}
                            </span>
                          </>
                        )}
                      </div>

                      <div className="bg-[#16181f] border border-[#2c303d] border-l-4 border-l-amber-500 rounded-md p-2.5 font-mono">
                        <span className="text-[10px] uppercase tracking-wider text-slate-400 block mb-0.5">
                          {isRu ? 'АЗИМУТ:' : 'AZIMUTH:'}
                        </span>
                        {(() => {
                          const azFmt = formatMortarAzimuth(
                            {
                              gameId: activeGame,
                              azimuth: displayComputed.azimuth,
                              finalBearingDeg: res.final_bearing_deg,
                              finalBearingMil: isSquadGame ? undefined : res.final_bearing_mil,
                              milType: res.mil_type,
                            },
                            lang
                          );
                          return (
                            <div className="text-xl sm:text-2xl font-bold text-slate-100 flex items-baseline gap-1.5 flex-wrap">
                              <span>{azFmt.primary}</span>
                              {azFmt.secondary && (
                                <span className="text-xs font-bold text-amber-300">
                                  / {azFmt.secondary}
                                </span>
                              )}
                            </div>
                          );
                        })()}
                        <span className="text-[10px] text-slate-400 block mt-0.5">
                          {isSquadGame
                            ? isRu
                              ? 'Ветер отключен'
                              : 'Zero wind'
                            : `${isRu ? 'Ветер:' : 'Wind:'} ${
                                signedCrossMil >= 0 ? `+${signedCrossMil}` : signedCrossMil
                              } ${milUnit}${
                                wLong !== 0 ? ` • ΔД ${wLong >= 0 ? `+${wLong}` : wLong}м` : ''
                              }`}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-xs bg-[#16181f] p-2 rounded border border-[#2c303d] font-mono">
                      <div>
                        <span className="text-[10px] text-slate-500 block">
                          {isSquadGame ? (isRu ? 'Заряд:' : 'Charge:') : isRu ? 'Кольцо:' : 'Ring:'}
                        </span>
                        <span className="text-slate-200 font-bold">№{res.charge}</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">
                          {isRu ? 'Дисперсия:' : 'Dispersion:'}
                        </span>
                        <span className="text-rose-300 font-bold">±{res.dispersion_radius} м</span>
                      </div>
                      <div>
                        <span className="text-[10px] text-slate-500 block">
                          {isRu ? 'Полет:' : 'ToF:'}
                        </span>
                        <span className="text-sky-300 font-bold">{res.time_of_flight} с</span>
                      </div>
                    </div>

                    <div>
                      <pre className="text-[11px] font-mono text-slate-300 bg-[#16181f] p-2 rounded border border-[#2c303d] overflow-x-auto whitespace-pre leading-relaxed">
                        {res.summary_text}
                      </pre>
                    </div>
                  </div>
                );
              })() : (
                <div className="bg-[#24171a] border border-rose-800 rounded p-3 text-rose-300 text-xs">
                  <div className="flex items-center gap-2 font-bold mb-1">
                    <AlertTriangle className="w-4 h-4 text-rose-400" />
                    <span>{isRu ? 'ВНЕ ЗОНЫ ДОСЯГАЕМОСТИ' : 'OUT OF RANGE'}</span>
                  </div>
                  <p className="text-[11px]">{displayComputed.result.message}</p>
                </div>
              )}
            </div>

            <div className="pt-2 mt-2 border-t border-[#2c303d] text-[10px] text-slate-500 flex justify-between font-mono">
              <span>{currentMortar.name}</span>
              <span>
                {displayComputed.distance}м • {displayComputed.azimuth}°
              </span>
            </div>
          </div>
        )}

        {/* 6. Saved Fire Missions List */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-2.5 text-xs">
          <div className="flex items-center justify-between border-b border-[#2c303d] pb-1.5 mb-2">
            <span className="font-mono font-bold text-slate-300 uppercase text-[11px] flex items-center gap-1.5">
              <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
              <span>{isRu ? `ОГНЕВЫЕ ЗАДАЧИ (${savedMissions.length})` : `FIRE MISSIONS (${savedMissions.length})`}</span>
            </span>
            {savedMissions.length > 0 && (
              <button
                type="button"
                onClick={() => setSavedMissions([])}
                className="text-[10px] text-slate-500 hover:text-rose-400 cursor-pointer"
              >
                {isRu ? 'Очистить' : 'Clear'}
              </button>
            )}
          </div>

          {savedMissions.length === 0 ? (
            <div className="py-2.5 text-center text-slate-500 text-[11px]">
              {isRu ? 'Сохраняйте пристрелянные ориентиры.' : 'Save zeroed targets here.'}
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[170px] overflow-y-auto pr-1 font-mono">
              {savedMissions.map((m, idx) => (
                <div
                  key={m.id}
                  onClick={() => {
                    setFocusedUnitId(m.groupId);
                    onChangeDistance(m.distance);
                    onChangeAzimuth(m.azimuth);
                    if (m.targetPos) setTargetPos(m.targetPos);
                  }}
                  className="p-2 bg-[#16181f] hover:bg-[#202432] border border-[#2c303d] rounded flex items-center justify-between cursor-pointer transition-colors"
                >
                  <div>
                    <div className="font-bold text-slate-200 flex items-center gap-2">
                      <span className="text-emerald-400">Т{idx + 1}</span>
                      <span>{m.name}</span>
                      <span className="text-[10px] text-blue-400 font-normal">
                        [{getGroupShortLabel(m.groupId, lang)}]
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {m.distance}м • {m.azimuth}° • {m.elevationMil} mil • {m.timeOfFlight}с
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <ChevronRight className="w-3.5 h-3.5 text-slate-500" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSavedMissions(savedMissions.filter((x) => x.id !== m.id));
                      }}
                      className="p-1 hover:text-rose-400 text-slate-600 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* RIGHT COLUMN (7 Cols): Interactive FDC Map + Battery TOT Grid        */}
      {/* =================================================================== */}
      <div className="lg:col-span-7 space-y-3">
        {/* 1. Interactive FDC Map Card OR Manual Terminal Card */}
        <div className="bg-[#191b22] border border-[#2c303d] rounded-lg p-2.5 space-y-2">
          {fdcMode === 'map_fdc' ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 bg-[#16181f] border border-[#2c303d] rounded p-2 text-xs font-mono">
                {/* Strictly Filtered Maps for Active Game */}
                <div className="flex items-center gap-1.5 flex-1 min-w-[180px]">
                  <Compass className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <select
                    value={activePreset?.id || ''}
                    onChange={(e) => setSelectedMapId(e.target.value)}
                    className="w-full bg-[#14161d] border border-[#2c303d] rounded text-slate-100 font-bold px-2 py-1 text-xs focus:outline-none focus:border-blue-500"
                  >
                    {gameMaps.map((p) => (
                      <option key={p.id} value={p.id}>
                        {isRu ? p.nameRu : p.nameEn}
                      </option>
                    ))}
                    {customUploadMap && (
                      <option value="custom_upload">{customUploadMap.name}</option>
                    )}
                  </select>
                  <label className="px-2 py-1 bg-[#14161d] hover:bg-[#222532] border border-[#2c303d] rounded text-[10px] text-slate-300 cursor-pointer shrink-0">
                    {isRu ? 'Файл' : 'File'}
                    <input type="file" accept="image/*" onChange={handleCustomMapUpload} className="hidden" />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setMapTool('set_tube')}
                    className={`px-2 py-1 text-[10px] font-bold uppercase border rounded transition-colors flex items-center gap-1 cursor-pointer ${
                      mapTool === 'set_tube'
                        ? 'bg-blue-600 text-white border-blue-400'
                        : 'bg-[#14161d] text-slate-300 border-[#2c303d] hover:bg-[#222532]'
                    }`}
                  >
                    <Shield className="w-3 h-3" />
                    <span>{isRu ? `Поставить ${focusedComputed?.unit.label}` : `Place ${focusedComputed?.unit.label}`}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMapTool('set_target')}
                    className={`px-2 py-1 text-[10px] font-bold uppercase border rounded transition-colors flex items-center gap-1 cursor-pointer ${
                      mapTool === 'set_target'
                        ? 'bg-rose-600 text-white border-rose-400'
                        : 'bg-[#14161d] text-slate-300 border-[#2c303d] hover:bg-[#222532]'
                    }`}
                  >
                    <Target className="w-3 h-3" />
                    <span>{isRu ? 'Цель' : 'Target'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setCalPtA(null);
                      setCalHoverPt(null);
                      setMapTool(mapTool === 'calibrate' ? 'set_target' : 'calibrate');
                    }}
                    className={`px-2 py-1 text-[10px] font-bold uppercase border rounded transition-colors flex items-center gap-1 cursor-pointer ${
                      mapTool === 'calibrate'
                        ? 'bg-amber-600 text-white border-amber-400'
                        : 'bg-[#14161d] text-slate-300 border-[#2c303d] hover:bg-[#222532]'
                    }`}
                    title={isRu ? 'Откалибровать масштаб карты' : 'Calibrate map scale'}
                  >
                    <Ruler className="w-3 h-3" />
                    <span>{isRu ? 'Масштаб' : 'Scale'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setMapTool('pan')}
                    className={`px-2 py-1 text-[10px] font-bold uppercase border rounded transition-colors cursor-pointer ${
                      mapTool === 'pan'
                        ? 'bg-indigo-600 text-white border-indigo-400'
                        : 'bg-[#14161d] text-slate-300 border-[#2c303d] hover:bg-[#222532]'
                    }`}
                  >
                    {isRu ? 'Двигать' : 'Pan'}
                  </button>

                  {onShareToCommunity && activePreset?.src && (
                    <button
                      type="button"
                      onClick={() =>
                        onShareToCommunity({
                          kind: 'map',
                          defaultTitle: isRu ? activePreset.nameRu : activePreset.nameEn,
                          defaultDescription: `${gameConfig.name} • ${Math.round(effectiveScalePxPerKm)} px/км`,
                          imageUrl: activePreset.src,
                          scalePxPerKm: effectiveScalePxPerKm,
                          gridSizeM: calDistM || activePreset.gridSizeM || 1000,
                          gameTag: gameConfig.mapGameTag,
                        })
                      }
                      className="px-2 py-1 text-[10px] font-bold uppercase border rounded bg-amber-950/40 hover:bg-amber-900/50 text-amber-300 border-amber-500/40 flex items-center gap-1 cursor-pointer"
                      title={isRu ? 'Поделиться картой в сообществе' : 'Share map'}
                    >
                      <Share2 className="w-3 h-3" />
                      <span>{isRu ? 'Картой' : 'Share Map'}</span>
                    </button>
                  )}
                </div>
              </div>

              {(mapTool === 'calibrate' || selectedMapId === 'custom_upload') && (
                <div className="bg-[#1b1915] border border-amber-500/45 rounded px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-amber-300 font-bold uppercase text-[10px]">
                      {isRu ? 'Эталон:' : 'Ref:'}
                    </span>
                    {[100, 300, 500, 1000, 2000].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setCalDistM(m)}
                        className={`px-1.5 py-0.5 text-[10px] font-bold border rounded cursor-pointer ${
                          calDistM === m
                            ? 'bg-amber-600 text-white border-amber-400'
                            : 'bg-[#14161d] text-slate-300 border-[#2c303d]'
                        }`}
                      >
                        {m >= 1000 ? `${m / 1000}км` : `${m}м`}
                      </button>
                    ))}
                    <NumberInput
                      min={10}
                      max={20000}
                      integer
                      minPositive
                      emptyValue={isSquadGame ? 300 : 1000}
                      value={calDistM}
                      onValueChange={setCalDistM}
                      className="w-16 bg-[#14161d] border border-[#2c303d] rounded px-1.5 py-0.5 text-amber-300 font-bold text-right"
                    />
                    <span className="text-slate-400">м</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="text-slate-400">{Math.round(effectiveScalePxPerKm)} px/км</span>
                    <NumberInput
                      min={10}
                      minPositive
                      emptyValue={Math.round(activePreset?.scalePxPerKm || 500)}
                      value={Math.round(effectiveScalePxPerKm)}
                      onValueChange={(v) =>
                        setCustomScaleOverride((prev) => ({ ...prev, [selectedMapId]: v }))
                      }
                      className="w-16 bg-[#14161d] border border-[#2c303d] rounded px-1.5 py-0.5 text-slate-100 font-bold text-right"
                    />
                  </div>
                </div>
              )}

              <div
                ref={containerRef}
                className={`relative w-full h-[52vh] sm:h-[470px] min-h-[340px] bg-[#12141a] border border-[#2c303d] rounded overflow-hidden select-none touch-none overscroll-none shadow-inner ${
                  isPanning || draggingEntity
                    ? 'cursor-grabbing'
                    : hoveredEntity
                    ? 'cursor-grab'
                    : mapTool === 'pan'
                    ? 'cursor-grab'
                    : 'cursor-crosshair'
                }`}
                onMouseDown={handleMouseDown}
                onMouseMove={handleMouseMove}
                onMouseUp={handleMouseUp}
                onMouseLeave={() => {
                  setHoveredEntity(null);
                  handleMouseUp();
                }}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onContextMenu={(e) => e.preventDefault()}
              >
                <canvas
                  ref={canvasRef}
                  width={canvasDimensions.w}
                  height={canvasDimensions.h}
                  className="w-full h-full block"
                />

                {/* Top In-Map HUD Strip */}
                {focusedComputed && (
                  <div
                    className="absolute top-2.5 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center gap-2 bg-[#16181f]/95 border border-[#2c303d] rounded px-3 py-1 text-xs font-mono shadow-2xl backdrop-blur-md"
                    onMouseDown={(e) => e.stopPropagation()}
                    onTouchStart={(e) => e.stopPropagation()}
                  >
                    <span className="font-bold" style={{ color: focusedComputed.unit.color }}>
                      {focusedComputed.unit.label}:
                    </span>
                    <span className="text-blue-400 font-bold">{focusedComputed.distance} м</span>
                    <span className="text-slate-600">•</span>
                    <span className="text-amber-400 font-bold">
                      {
                        formatMortarAzimuth(
                          {
                            gameId: activeGame,
                            azimuth: focusedComputed.azimuth,
                            finalBearingDeg: focusedComputed.result.final_bearing_deg,
                            finalBearingMil: isSquadGame ? undefined : focusedComputed.result.final_bearing_mil,
                            milType: focusedComputed.result.mil_type,
                          },
                          lang
                        ).combined
                      }
                    </span>
                    <span className="text-slate-600">•</span>
                    <span className="text-emerald-400 font-bold">
                      {focusedComputed.result.isInRange
                        ? isSquadGame
                          ? `${focusedComputed.result.elevation_deg}°`
                          : `${focusedComputed.result.elevation_mil} ${focusedComputed.result.mil_type === 'WARSAW' ? 'тыс.' : 'mil'}`
                        : isRu
                        ? 'ВНЕ ЗОНЫ'
                        : 'OOB'}
                    </span>
                    <span className="text-slate-600">•</span>
                    <span className="text-slate-300">{focusedComputed.result.time_of_flight} с</span>
                  </div>
                )}

                {/* Zoom Controls */}
                <div
                  className="absolute bottom-2.5 right-2.5 flex items-center gap-1 bg-[#16181f]/95 border border-[#2c303d] rounded p-1 shadow-lg backdrop-blur-sm select-none z-20"
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    onClick={() => zoomAtCenter(1 / 1.25)}
                    className="p-1 rounded hover:bg-[#252834] text-slate-200 hover:text-white cursor-pointer"
                  >
                    <ZoomOut className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-[10px] font-mono px-1 text-slate-200 min-w-[36px] text-center font-bold">
                    {Math.round(zoom * 100)}%
                  </span>
                  <button
                    type="button"
                    onClick={() => zoomAtCenter(1.25)}
                    className="p-1 rounded hover:bg-[#252834] text-slate-200 hover:text-white cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5" />
                  </button>
                  <div className="w-[1px] h-4 bg-[#2c303d] mx-0.5" />
                  <button
                    type="button"
                    onClick={resetView}
                    className="p-1 rounded hover:bg-[#252834] text-slate-200 hover:text-white cursor-pointer"
                  >
                    <Maximize2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-[#16181f] border border-[#2c303d] rounded p-3.5 space-y-3 text-xs font-mono">
              <div className="text-[11px] font-bold text-blue-400 uppercase tracking-wider border-b border-[#2c303d] pb-2 flex items-center justify-between gap-2">
                <span>
                  {isRu ? `РУЧНОЙ ТЕРМИНАЛ (${focusedComputed?.unit.label})` : `MANUAL TERMINAL (${focusedComputed?.unit.label})`}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-slate-400 text-[10px]">
                    {isSquadGame ? 'Squad 6400 mil (g=9.81)' : `${currentMortar.milType}`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setFdcMode('map_fdc')}
                    className="px-2 py-0.5 bg-blue-600 hover:bg-blue-500 text-white rounded text-[10px] font-bold uppercase cursor-pointer"
                  >
                    {isRu ? 'Открыть карту' : 'Open Map'}
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-400 text-[11px] mb-1">
                    {isRu ? 'Дистанция до цели (м):' : 'Target Distance (m):'}
                  </label>
                  <NumberInput
                    value={distance}
                    onValueChange={onChangeDistance}
                    className="w-full bg-[#14161d] border border-[#2c303d] rounded px-2.5 py-1.5 text-slate-100 font-bold focus:outline-none focus:border-blue-500"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 text-[11px] mb-1">
                    {isRu ? 'Угломер / Азимут (°):' : 'Bearing / Azimuth (°):'}
                  </label>
                  <NumberInput
                    value={azimuth}
                    onValueChange={onChangeAzimuth}
                    className="w-full bg-[#14161d] border border-[#2c303d] rounded px-2.5 py-1.5 text-slate-100 font-bold focus:outline-none focus:border-blue-500"
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        {/* 2. Multi-Position Mortar Battery (M-1..M-4) & Synchronized TOT Volley */}
        <div className="bg-[#191b22] border border-[#2c303d] rounded-lg overflow-hidden font-mono">
          <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 border-b border-[#2c303d] bg-[#16181f]">
            <div className="flex items-center gap-2">
              <Users className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-bold uppercase tracking-wider text-slate-200">
                {isRu
                  ? `МИНОМЁТНАЯ БАТАРЕЯ (${units.length}/4) И ЗАЛП (TOT)`
                  : `MORTAR BATTERY (${units.length}/4) & TOT VOLLEY`}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {units.length < 4 && (
                <button
                  type="button"
                  onClick={handleAddMortarPosition}
                  className="px-2 py-1 bg-emerald-950/60 hover:bg-emerald-900/60 text-emerald-300 border border-emerald-500/40 rounded text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{isRu ? 'Позиция' : 'Add Pos'}</span>
                </button>
              )}

              {activeTot && (
                <button
                  type="button"
                  onClick={() => {
                    setLocalTotStartMs(null);
                    onResetTotSync?.();
                  }}
                  className="px-2 py-1 bg-[#222532] hover:bg-rose-950 text-slate-300 hover:text-rose-300 border border-[#2c303d] rounded text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>{isRu ? 'Сброс TOT' : 'Reset'}</span>
                </button>
              )}

              {onDispatchGroupMissions && (
                <button
                  type="button"
                  onClick={() => handleDispatchBatteryOrders(false)}
                  disabled={!computedUnits.some((c) => c.unit.enabled && c.result.isInRange)}
                  title={
                    isRoomConnected
                      ? isRu
                        ? `Отправить расчётам в комнату #${roomCode}`
                        : `Send to room #${roomCode}`
                      : undefined
                  }
                  className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white rounded text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
                >
                  <Send className="w-3 h-3" />
                  <span>{isRu ? 'Разослать по группам' : 'Send to Crews'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleDispatchBatteryOrders(true)}
                disabled={!computedUnits.some((c) => c.unit.enabled && c.result.isInRange)}
                className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white rounded text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
              >
                <Timer className="w-3 h-3" />
                <span>{isRu ? 'ЗАПУСТИТЬ TOT ЗАЛП' : 'START TOT VOLLEY'}</span>
              </button>
            </div>
          </div>

          <div className="p-2.5 space-y-2.5">
            {/* Multi-Position Crew Selector Strip */}
            <div className="flex flex-wrap items-center gap-1.5">
              {units.map((u) => {
                const isFocused = u.id === focusedUnitId;
                return (
                  <div
                    key={u.id}
                    className={`flex items-center border rounded transition-colors ${
                      isFocused ? 'bg-[#212534] border-blue-500' : 'bg-[#14161d] border-[#2c303d]'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={u.enabled}
                      onChange={(e) =>
                        setUnits((prev) =>
                          prev.map((x) => (x.id === u.id ? { ...x, enabled: e.target.checked } : x))
                        )
                      }
                      title={isRu ? 'Включён в расчёт одновременного залпа (TOT)' : 'Include in TOT volley'}
                      className="ml-2 accent-emerald-500 cursor-pointer"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setFocusedUnitId(u.id);
                        setMapTool('set_tube');
                      }}
                      className="px-2 py-1 text-[11px] font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: u.color }} />
                      <span className="text-slate-100">{u.label}</span>
                    </button>
                    {units.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveMortarPosition(u.id)}
                        className="px-1.5 py-1 text-slate-500 hover:text-rose-400 border-l border-[#2c303d] cursor-pointer"
                        title={isRu ? 'Удалить позицию' : 'Remove'}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* 2-Column Battery Matrix Cards (matching SniperTab С-1..С-4) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {computedUnits.map((c) => {
                const isSelected = c.unit.id === focusedUnitId;
                const isMyGroup = c.unit.id === myGroupId;
                const milUnit = c.result.mil_type === 'WARSAW' ? 'тыс.' : 'mil';

                // Compute live state if TOT countdown active
                let countdownLabel = c.isFirstToFire
                  ? isRu
                    ? 'СТРЕЛЯЕТ 1-М (0.0с)'
                    : 'FIRE FIRST (0.0s)'
                  : isRu
                  ? `ЗАДЕРЖКА +${c.totDelaySec.toFixed(1)} с`
                  : `DELAY +${c.totDelaySec.toFixed(1)}s`;
                let countdownCls = c.isFirstToFire
                  ? 'text-emerald-400 border-emerald-500/40 bg-emerald-950/30'
                  : 'text-amber-300 border-amber-500/40 bg-amber-950/30';

                if (activeTot && c.unit.enabled && c.result.isInRange) {
                  if (elapsedTotSec < c.totDelaySec) {
                    const remWait = (c.totDelaySec - elapsedTotSec).toFixed(1);
                    countdownLabel = isRu ? `ЖДАТЬ: ${remWait} с` : `WAIT: ${remWait}s`;
                    countdownCls = 'text-amber-300 border-amber-500 bg-amber-950/60';
                  } else if (elapsedTotSec < c.totDelaySec + 2.2 && elapsedTotSec < activeTot.maxTofSec) {
                    countdownLabel = isRu ? 'ОГОНЬ! (FIRE!)' : 'FIRE NOW!';
                    countdownCls = 'text-black bg-emerald-400 border-emerald-300 animate-pulse font-black';
                  } else if (elapsedTotSec < activeTot.maxTofSec) {
                    const remImpact = (activeTot.maxTofSec - elapsedTotSec).toFixed(1);
                    countdownLabel = isRu ? `ПОЛЁТ: ${remImpact} с` : `FLIGHT: ${remImpact}s`;
                    countdownCls = 'text-blue-300 border-blue-500/60 bg-blue-950/50';
                  } else {
                    countdownLabel = isRu ? 'РАЗРЫВ!' : 'SPLASH!';
                    countdownCls = 'text-white bg-rose-600 border-rose-400 font-black animate-pulse';
                  }
                }

                return (
                  <div
                    key={c.unit.id}
                    onClick={() => setFocusedUnitId(c.unit.id)}
                    className={`p-2.5 border rounded space-y-2 text-xs cursor-pointer transition-colors ${
                      isMyGroup
                        ? 'bg-emerald-950/25 border-emerald-500/80'
                        : isSelected
                        ? 'bg-[#202432] border-blue-500/80'
                        : c.unit.enabled
                        ? 'bg-[#14161d] border-[#373c4d] hover:border-slate-500'
                        : 'bg-[#12141a]/60 border-[#222530]'
                    } ${!c.unit.enabled ? 'opacity-45' : ''}`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5">
                        <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: c.unit.color }} />
                        <span className="font-black text-slate-100">{c.unit.label}</span>
                        {isMyGroup && (
                          <span className="px-1.5 py-0.2 bg-emerald-600 text-white text-[9px] font-black uppercase rounded">
                            {isRu ? 'ВЫ' : 'YOU'}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400">
                          {c.distance}м • {c.azimuth}°
                        </span>
                      </div>

                      {c.result.isInRange && c.unit.enabled ? (
                        <span className={`px-2 py-0.5 text-[10px] font-bold border rounded ${countdownCls}`}>
                          {countdownLabel}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 text-[10px] font-bold border rounded border-rose-500/50 text-rose-400 bg-rose-950/40">
                          {!c.unit.enabled ? (isRu ? 'ОТКЛ' : 'OFF') : isRu ? 'ВНЕ ЗОНЫ' : 'OOB'}
                        </span>
                      )}
                    </div>

                    {c.result.isInRange && (
                      <div className="grid grid-cols-4 gap-1 pt-2 border-t border-[#232735] text-[10px] text-center bg-[#191b22] rounded p-1.5">
                        <div>
                          <span className="text-slate-500 block">{isRu ? 'Прицел' : 'Elev'}</span>
                          <b className="text-white text-xs">
                            {isSquadGame ? (
                              <>{c.result.elevation_deg}°</>
                            ) : (
                              <>
                                {c.result.elevation_mil}{' '}
                                <span className="text-blue-400 text-[9px]">{milUnit}</span>
                              </>
                            )}
                          </b>
                        </div>
                        <div>
                          <span className="text-slate-500 block">{isRu ? 'Угломер' : 'Azimuth'}</span>
                          {(() => {
                            const azFmt = formatMortarAzimuth(
                              {
                                gameId: activeGame,
                                azimuth: c.azimuth,
                                finalBearingDeg: c.result.final_bearing_deg,
                                finalBearingMil: isSquadGame ? undefined : c.result.final_bearing_mil,
                                milType: c.result.mil_type,
                              },
                              lang
                            );
                            return (
                              <b className="text-amber-300 text-xs leading-tight block">
                                {azFmt.primary}
                                {azFmt.secondary && (
                                  <span className="text-[9px] text-slate-400 font-normal ml-0.5">
                                    ({azFmt.secondary})
                                  </span>
                                )}
                              </b>
                            );
                          })()}
                        </div>
                        <div>
                          <span className="text-slate-500 block">
                            {isSquadGame ? 'Δh' : isRu ? 'Заряд' : 'Chg'}
                          </span>
                          <b className="text-slate-200 text-xs">
                            {isSquadGame
                              ? `${c.deltaH >= 0 ? '+' : ''}${c.deltaH}м`
                              : `№${c.result.charge}`}
                          </b>
                        </div>
                        <div>
                          <span className="text-slate-500 block">ToF</span>
                          <b className="text-sky-300 text-xs">{c.result.time_of_flight} с</b>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
