import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { GameId, Language, TacticalGroupId, TargetLog } from '../../types/ballistics';
import { NumberInput } from '../NumberInput';
import {
  GAME_CONFIGS,
  SNIPER_GROUPS,
  GROUP_COLORS,
  getGroupBadgeStyle,
  getGroupShortLabel,
} from '../../engine/games';
import {
  Upload,
  Maximize2,
  Check,
  MapPin,
  ZoomIn,
  ZoomOut,
  Crosshair,
  Trash2,
  Plus,
  Eye,
  EyeOff,
  Hand,
  Ruler,
  Navigation as NavIcon,
  ChevronDown,
  ChevronUp,
  Flame,
  Users,
  Share2,
  SlidersHorizontal,
} from 'lucide-react';
import { SharePayload } from '../ShareToCommunityModal';
import { processSafeMapImageFile, sanitizeImageUrl } from '../../utils/security';
import {
  ARMA_MAP_PRESETS,
  createInitialMapSession,
  MapPreset,
  MapSessionState,
  MeasureMode,
  SniperPresetSnapshot,
  TouchToolMode,
} from '../../engine/mapPresets';

export { ARMA_MAP_PRESETS, createInitialMapSession };
export type { MapPreset, MapSessionState, MeasureMode, SniperPresetSnapshot, TouchToolMode };

interface Props {
  activeGame: GameId;
  myGroupId?: TacticalGroupId;
  onChangeSniperPresets?: (presets: SniperPresetSnapshot[]) => void;
  lang: Language;
  azimuthOffset: number;
  syncedDistance?: number;
  syncedAzimuth?: number;
  syncedDeltaH?: number;
  selectedTargetId?: string | null;
  onSelectTargetId?: (id: string | null) => void;
  mapState: MapSessionState;
  onChangeMapState: React.Dispatch<React.SetStateAction<MapSessionState>>;
  onSetDistance: (dist: number) => void;
  onSetAzimuth: (azimuth: number) => void;
  customMapData?: { src: string; scalePxPerKm: number; name: string } | null;
  targets?: TargetLog[];
  onAddTarget?: (target: TargetLog) => void;
  onDeleteTarget?: (id: string) => void;
  onSwitchTab?: (tab: string) => void;
  onShareToCommunity?: (payload: SharePayload) => void;
  embedded?: boolean;
}

function isFiniteCoord(v: unknown): boolean {
  return v !== undefined && v !== null && String(v).trim() !== '' && Number.isFinite(Number(v));
}

export const MapMeasureTab: React.FC<Props> = ({
  activeGame,
  myGroupId,
  onChangeSniperPresets,
  lang,
  azimuthOffset,
  syncedDistance,
  syncedAzimuth,
  syncedDeltaH = 0,
  selectedTargetId = null,
  onSelectTargetId,
  mapState,
  onChangeMapState,
  onSetDistance,
  onSetAzimuth,
  customMapData,
  targets = [],
  onAddTarget,
  onDeleteTarget,
  onSwitchTab,
  onShareToCommunity,
  embedded = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const targetsRef = useRef<TargetLog[]>(targets);
  useEffect(() => {
    targetsRef.current = targets;
  }, [targets]);

  const gameConfig = GAME_CONFIGS[activeGame];
  const {
    presetId: selectedPresetId,
    scalePxPerKm,
    calibrationDistM,
    mode,
    touchTool,
    activeSniperGroup,
    sniperPositions,
    shooterPos,
    pointA,
    pointB,
    zoom,
    pan,
  } = mapState;

  const setScalePxPerKm = useCallback(
    (v: number | null) => onChangeMapState((p) => ({ ...p, scalePxPerKm: v })),
    [onChangeMapState]
  );
  const setCalibrationDistM = useCallback(
    (v: number) => onChangeMapState((p) => ({ ...p, calibrationDistM: v })),
    [onChangeMapState]
  );
  const setMode = useCallback(
    (v: MeasureMode) => onChangeMapState((p) => ({ ...p, mode: v })),
    [onChangeMapState]
  );
  const setTouchTool = useCallback(
    (v: TouchToolMode) => onChangeMapState((p) => ({ ...p, touchTool: v })),
    [onChangeMapState]
  );
  const setActiveSniperGroup = useCallback(
    (v: TacticalGroupId) => onChangeMapState((p) => ({ ...p, activeSniperGroup: v })),
    [onChangeMapState]
  );
  const setSniperPositions = useCallback(
    (
      v:
        | Partial<Record<TacticalGroupId, { x: number; y: number }>>
        | ((
            prev: Partial<Record<TacticalGroupId, { x: number; y: number }>>
          ) => Partial<Record<TacticalGroupId, { x: number; y: number }>>)
    ) =>
      onChangeMapState((p) => ({
        ...p,
        sniperPositions: typeof v === 'function' ? v(p.sniperPositions) : v,
      })),
    [onChangeMapState]
  );
  const setShooterPos = useCallback(
    (v: { x: number; y: number } | null) => onChangeMapState((p) => ({ ...p, shooterPos: v })),
    [onChangeMapState]
  );
  const setPointA = useCallback(
    (v: { x: number; y: number } | null) => onChangeMapState((p) => ({ ...p, pointA: v })),
    [onChangeMapState]
  );
  const setPointB = useCallback(
    (v: { x: number; y: number } | null) => onChangeMapState((p) => ({ ...p, pointB: v })),
    [onChangeMapState]
  );
  const setPan = useCallback(
    (
      v:
        | { x: number; y: number }
        | ((prev: { x: number; y: number }) => { x: number; y: number })
    ) =>
      onChangeMapState((p) => ({
        ...p,
        pan: typeof v === 'function' ? v(p.pan) : v,
      })),
    [onChangeMapState]
  );
  const setSelectedTargetId = useCallback(
    (v: string | null) => onSelectTargetId?.(v),
    [onSelectTargetId]
  );

  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [canvasDimensions, setCanvasDimensions] = useState<{ w: number; h: number }>({ w: 1200, h: 620 });
  const [isTargetsListOpen, setIsTargetsListOpen] = useState<boolean>(true);
  const [showScalePanel, setShowScalePanel] = useState<boolean>(false);

  // Pan & Zoom
  const [isPanning, setIsPanning] = useState<boolean>(false);
  const [panStart, setPanStart] = useState<{ x: number; y: number }>({ x: 0, y: 0 });

  // Pinch-to-Zoom Touch Ref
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
    initialZoom: 0.35,
    initialPan: { x: 0, y: 0 },
    centerImgX: 0,
    centerImgY: 0,
  });

  // Active Measurement & Marker dragging state
  type HoverHandle = 'pointA' | 'pointB' | 'shooter' | { kind: 'sniper'; groupId: TacticalGroupId };
  type DragHandle = HoverHandle | 'new_line';
  const [activeDragHandle, setActiveDragHandle] = useState<DragHandle | null>(null);
  const [hoveredHandle, setHoveredHandle] = useState<HoverHandle | null>(null);
  const [hoverPt, setHoverPt] = useState<{ x: number; y: number } | null>(null);
  const dragStartPosRef = useRef<{ x: number; y: number } | null>(null);
  const [isDrawing, setIsDrawing] = useState<boolean>(false);
  const [showFiringLines, setShowFiringLines] = useState<boolean>(true);
  const [notification, setNotification] = useState<string | null>(null);

  const measuredDistanceM = useMemo(() => {
    if (pointA && pointB) {
      const distPx = Math.hypot(pointB.x - pointA.x, pointB.y - pointA.y);
      if (distPx >= 2) {
        return scalePxPerKm ? Math.round((distPx / scalePxPerKm) * 1000) : Math.round(distPx);
      }
    }
    return null;
  }, [pointA, pointB, scalePxPerKm]);

  const measuredAzimuthDeg = useMemo(() => {
    if (pointA && pointB) {
      const dx = pointB.x - pointA.x;
      const dy = pointB.y - pointA.y;
      if (Math.hypot(dx, dy) >= 2) {
        let deg = Math.atan2(dx, -dy) * (180 / Math.PI);
        if (deg < 0) deg += 360;
        return Math.round(((deg - azimuthOffset + 360) % 360) * 10) / 10;
      }
    }
    return null;
  }, [pointA, pointB, azimuthOffset]);

  const currentPreset = ARMA_MAP_PRESETS.find((p) => p.id === selectedPresetId);
  const currentMapTitle =
    selectedPresetId === 'custom'
      ? mapState.customName || customMapData?.name || (lang === 'ru' ? 'Свой скриншот' : 'Custom Map')
      : currentPreset
      ? lang === 'ru'
        ? currentPreset.nameRu
        : currentPreset.nameEn
      : gameConfig.name;
  const currentGameTag =
    selectedPresetId === 'custom' && (mapState.customName || customMapData)
      ? mapState.customName || customMapData!.name
      : currentPreset?.gameTag || gameConfig.mapGameTag;
  const isSniperGame = gameConfig.supportsSniper;
  const effectiveTouchTool: TouchToolMode =
    !isSniperGame && (touchTool === 'tap_target' || touchTool === 'set_shooter')
      ? 'draw_line'
      : touchTool;

  const filteredPresets = useMemo(
    () =>
      ARMA_MAP_PRESETS.filter(
        (p) => p.gameTag === gameConfig.mapGameTag || p.gameTag === 'Custom'
      ),
    [gameConfig.mapGameTag]
  );

  const showNotification = useCallback((msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3000);
  }, []);

  const syncSniperPresets = useCallback(
    (
      positions: Partial<Record<TacticalGroupId, { x: number; y: number }>>,
      targetPt: { x: number; y: number } | null,
      pxPerKm: number | null
    ) => {
      if (!targetPt || !pxPerKm) {
        onChangeSniperPresets?.([]);
        return;
      }
      const list: SniperPresetSnapshot[] = [];
      for (const gid of SNIPER_GROUPS) {
        const pos = positions[gid];
        if (!pos) continue;
        const dx = targetPt.x - pos.x;
        const dy = targetPt.y - pos.y;
        const distPx = Math.hypot(dx, dy);
        if (distPx < 2) continue;
        const distM = Math.round((distPx / pxPerKm) * 1000);
        let deg = Math.atan2(dx, -dy) * (180 / Math.PI);
        if (deg < 0) deg += 360;
        const az = Math.round(((deg - azimuthOffset + 360) % 360) * 10) / 10;
        list.push({ groupId: gid, distance: distM, azimuth: az });
      }
      onChangeSniperPresets?.(list);
    },
    [azimuthOffset, onChangeSniperPresets]
  );

  // Compute measurement between two image points (commit=true finalizes scale calibration)
  const computeMeasurement = useCallback(
    (ptA: { x: number; y: number }, ptB: { x: number; y: number }, commit = true) => {
      const dx = ptB.x - ptA.x;
      const dy = ptB.y - ptA.y;
      const distPx = Math.sqrt(dx * dx + dy * dy);
      if (distPx < 2) return;

      if (mode === 'scale') {
        if (!commit) return;
        const refM = Math.max(10, Math.min(20000, calibrationDistM || 1000));
        const computedPxPerKm = Math.round(((distPx / refM) * 1000) * 10) / 10;
        onChangeMapState((prev) => ({
          ...prev,
          scalePxPerKm: computedPxPerKm,
          pointA: null,
          pointB: null,
          mode: 'distance',
          touchTool: 'draw_line',
        }));
        showNotification(
          lang === 'ru'
            ? `Масштаб откалиброван: ${refM} м → ${Math.round(computedPxPerKm)} px/км`
            : `Scale calibrated: ${refM} m → ${Math.round(computedPxPerKm)} px/km`
        );
        return;
      }

      if (scalePxPerKm) {
        const meters = (distPx / scalePxPerKm) * 1000;
        onSetDistance(Math.round(meters));
      }

      let deg = Math.atan2(dx, -dy) * (180 / Math.PI);
      if (deg < 0) deg += 360;
      const finalAzimuth = Math.round(((deg - azimuthOffset + 360) % 360) * 10) / 10;
      onSetAzimuth(finalAzimuth);
    },
    [mode, calibrationDistM, scalePxPerKm, azimuthOffset, lang, onChangeMapState, onSetDistance, onSetAzimuth, showNotification]
  );

  // Helper to place active sniper position and recalculate multi-group snapshots
  const placeSniperPosition = useCallback(
    (pt: { x: number; y: number }, groupToSet: TacticalGroupId = activeSniperGroup) => {
      const nextPositions = { ...sniperPositions, [groupToSet]: pt };
      onChangeMapState((prev) => ({
        ...prev,
        sniperPositions: nextPositions,
        shooterPos: pt,
        pointA: pt,
        touchTool: prev.pointB ? prev.touchTool : 'tap_target',
      }));
      if (pointB) {
        computeMeasurement(pt, pointB, true);
        syncSniperPresets(nextPositions, pointB, scalePxPerKm);
      } else {
        showNotification(
          lang === 'ru'
            ? `Позиция ${getGroupShortLabel(groupToSet, 'ru')} установлена! Нажмите на цель.`
            : `${getGroupShortLabel(groupToSet, 'en')} position set! Tap a target.`
        );
      }
    },
    [activeSniperGroup, sniperPositions, pointB, scalePxPerKm, onChangeMapState, computeMeasurement, syncSniperPresets, lang, showNotification]
  );

  const activeImgSrc =
    selectedPresetId === 'custom'
      ? sanitizeImageUrl(mapState.customSrc || customMapData?.src || '')
      : currentPreset?.src || '';

  // Load map image whenever active image source changes, preserving persistent markers across tab switches
  useEffect(() => {
    if (!activeImgSrc) return;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setImage(img);
      onChangeMapState((prev) => {
        if (prev.hasFittedZoom) return prev;
        const container = containerRef.current;
        const w = container?.clientWidth || 1000;
        const h = container?.clientHeight || 550;

        // If markers or anchored targets already exist (e.g. loaded from Community Hub), frame that tactical sector
        const anchorPts: Array<{ x: number; y: number }> = [];
        if (prev.shooterPos) anchorPts.push(prev.shooterPos);
        if (prev.pointA) anchorPts.push(prev.pointA);
        if (prev.pointB) anchorPts.push(prev.pointB);
        for (const t of targetsRef.current || []) {
          if (isFiniteCoord(t.start_pos_x) && isFiniteCoord(t.start_pos_y)) {
            anchorPts.push({ x: Number(t.start_pos_x), y: Number(t.start_pos_y) });
          }
          if (isFiniteCoord(t.target_pos_x) && isFiniteCoord(t.target_pos_y)) {
            anchorPts.push({ x: Number(t.target_pos_x), y: Number(t.target_pos_y) });
          }
        }

        if (anchorPts.length >= 2) {
          const xs = anchorPts.map((p) => p.x);
          const ys = anchorPts.map((p) => p.y);
          const minX = Math.max(0, Math.min(...xs));
          const maxX = Math.min(img.width, Math.max(...xs));
          const minY = Math.max(0, Math.min(...ys));
          const maxY = Math.min(img.height, Math.max(...ys));
          const pxPerKm = prev.scalePxPerKm || 320;
          const minSpanPx = pxPerKm * 0.9;
          const spanX = Math.max(minSpanPx, (maxX - minX) * 1.85);
          const spanY = Math.max(minSpanPx * 0.65, (maxY - minY) * 1.85);
          const sectorZoom = Math.max(0.24, Math.min(1.35, Math.min(w / spanX, h / spanY)));
          const cx = (minX + maxX) / 2;
          const cy = (minY + maxY) / 2;
          return {
            ...prev,
            hasFittedZoom: true,
            zoom: sectorZoom,
            pan: {
              x: Math.round(w / 2 - cx * sectorZoom),
              y: Math.round(h / 2 - cy * sectorZoom),
            },
          };
        }

        const fitZoom = Math.min(w / img.width, h / img.height) * 0.92;
        const initialZoom = Math.max(0.14, Math.min(0.65, fitZoom || 0.28));
        return {
          ...prev,
          hasFittedZoom: true,
          zoom: initialZoom,
          pan: {
            x: Math.round((w - img.width * initialZoom) / 2),
            y: Math.round((h - img.height * initialZoom) / 2),
          },
        };
      });
    };
    img.src = activeImgSrc;
    return () => {
      cancelled = true;
    };
  }, [activeImgSrc, onChangeMapState]);

  // Sync canvas size
  useEffect(() => {
    const updateCanvasSize = () => {
      const container = containerRef.current;
      if (!container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w > 0 && h > 0) {
        setCanvasDimensions((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
      }
    };

    updateCanvasSize();
    window.addEventListener('resize', updateCanvasSize);
    return () => window.removeEventListener('resize', updateCanvasSize);
  }, []);

  // Global mouse up
  useEffect(() => {
    const handleGlobalMouseUp = () => {
      setIsPanning(false);
    };
    window.addEventListener('mouseup', handleGlobalMouseUp);
    return () => window.removeEventListener('mouseup', handleGlobalMouseUp);
  }, []);

  // Switch preset map
  const loadPreset = useCallback(
    (presetId: string) => {
      const preset = ARMA_MAP_PRESETS.find((p) => p.id === presetId);
      if (!preset) return;
      setHoverPt(null);
      setActiveDragHandle(null);
      onChangeMapState((prev) => ({
        ...prev,
        presetId: preset.id,
        customSrc: preset.id === 'custom' ? prev.customSrc || customMapData?.src : undefined,
        customName: preset.id === 'custom' ? prev.customName || customMapData?.name : undefined,
        scalePxPerKm: preset.id === 'custom' ? (customMapData?.scalePxPerKm || prev.scalePxPerKm) : preset.scalePxPerKm,
        calibrationDistM: preset.gridSizeM || 1000,
        pointA: null,
        pointB: null,
        shooterPos: null,
        sniperPositions: {},
        mode: preset.id === 'custom' && !(prev.customSrc || customMapData?.src) ? 'scale' : 'distance',
        hasFittedZoom: false,
      }));
    },
    [onChangeMapState, customMapData]
  );

  // Reset view
  const resetView = useCallback(() => {
    const container = containerRef.current;
    if (!container || !image) return;
    const w = container.clientWidth || 1000;
    const h = container.clientHeight || 550;

    const fitZoom = Math.min(w / image.width, h / image.height) * 0.92;
    const initialZoom = Math.max(0.14, Math.min(0.65, fitZoom || 0.28));
    onChangeMapState((prev) => ({
      ...prev,
      hasFittedZoom: true,
      zoom: initialZoom,
      pan: {
        x: Math.round((w - image.width * initialZoom) / 2),
        y: Math.round((h - image.height * initialZoom) / 2),
      },
    }));
  }, [image, onChangeMapState]);

  // Sync multi-sniper distances/azimuths whenever target pointB or sniperPositions change
  useEffect(() => {
    if (!isSniperGame) {
      onChangeSniperPresets?.([]);
      return;
    }
    syncSniperPresets(sniperPositions, pointB, scalePxPerKm);
  }, [isSniperGame, sniperPositions, pointB, scalePxPerKm, syncSniperPresets, onChangeSniperPresets]);

  // Handle Ctrl+V paste
  const handlePaste = useCallback(
    (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;

      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') !== -1) {
          const file = items[i].getAsFile();
          if (file) {
            processSafeMapImageFile(file)
              .then((dataUrl) => {
                setHoverPt(null);
                setActiveDragHandle(null);
                onChangeMapState((prev) => ({
                  ...prev,
                  presetId: 'custom',
                  customSrc: dataUrl,
                  customName: lang === 'ru' ? 'Свой скриншот (Ctrl+V)' : 'Custom Screenshot',
                  scalePxPerKm: null,
                  pointA: null,
                  pointB: null,
                  shooterPos: null,
                  sniperPositions: {},
                  mode: 'scale',
                  touchTool: 'draw_line',
                  hasFittedZoom: false,
                }));
                setShowScalePanel(true);
              })
              .catch((err) => {
                alert(err?.message || (lang === 'ru' ? 'Недопустимый файл изображения' : 'Invalid image file'));
              });
          }
          break;
        }
      }
    },
    [lang, onChangeMapState]
  );

  useEffect(() => {
    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [handlePaste]);

  const screenToImage = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = (clientX - rect.left - pan.x) / zoom;
    const y = (clientY - rect.top - pan.y) / zoom;
    return { x, y };
  };

  // Hit-test interactive draggable markers (Point B, Sniper positions С-1..С-4, Shooter, Point A)
  const hitTestMarker = useCallback(
    (pt: { x: number; y: number }, hitRadiusImg: number): HoverHandle | null => {
      if (pointB && Math.hypot(pt.x - pointB.x, pt.y - pointB.y) <= hitRadiusImg) {
        return 'pointB';
      }
      if (isSniperGame) {
        const orderedGroups = [
          activeSniperGroup,
          ...SNIPER_GROUPS.filter((g) => g !== activeSniperGroup),
        ];
        for (const gid of orderedGroups) {
          const pos = sniperPositions[gid];
          if (pos && Math.hypot(pt.x - pos.x, pt.y - pos.y) <= hitRadiusImg) {
            return { kind: 'sniper', groupId: gid };
          }
        }
        if (shooterPos && Math.hypot(pt.x - shooterPos.x, pt.y - shooterPos.y) <= hitRadiusImg) {
          return 'shooter';
        }
      }
      if (pointA && Math.hypot(pt.x - pointA.x, pt.y - pointA.y) <= hitRadiusImg) {
        return 'pointA';
      }
      return null;
    },
    [pointB, isSniperGame, activeSniperGroup, sniperPositions, shooterPos, pointA]
  );

  const moveDraggedMarker = useCallback(
    (handle: HoverHandle, pt: { x: number; y: number }) => {
      if (handle === 'pointA') {
        setPointA(pt);
        if (pointB) computeMeasurement(pt, pointB, false);
        return;
      }
      if (handle === 'pointB') {
        setPointB(pt);
        if (pointA) computeMeasurement(pointA, pt, false);
        return;
      }
      if (handle === 'shooter') {
        const wasAnchored =
          effectiveTouchTool === 'tap_target' ||
          Boolean(pointA && shooterPos && Math.hypot(pointA.x - shooterPos.x, pointA.y - shooterPos.y) < 3);
        onChangeMapState((prev) => ({
          ...prev,
          shooterPos: pt,
          sniperPositions: isSniperGame
            ? { ...prev.sniperPositions, [prev.activeSniperGroup]: pt }
            : prev.sniperPositions,
          ...(prev.touchTool === 'tap_target' ||
          (prev.pointA &&
            prev.shooterPos &&
            Math.hypot(prev.pointA.x - prev.shooterPos.x, prev.pointA.y - prev.shooterPos.y) < 3)
            ? { pointA: pt }
            : {}),
        }));
        if (pointB && wasAnchored) {
          computeMeasurement(pt, pointB, false);
        }
        return;
      }
      if (typeof handle === 'object' && handle.kind === 'sniper') {
        const gid = handle.groupId;
        const oldG = sniperPositions[gid];
        const wasAnchored =
          gid === activeSniperGroup &&
          (effectiveTouchTool === 'tap_target' ||
            Boolean(pointA && oldG && Math.hypot(pointA.x - oldG.x, pointA.y - oldG.y) < 3));
        onChangeMapState((prev) => {
          const prevG = prev.sniperPositions[gid];
          const shouldSyncA =
            gid === prev.activeSniperGroup &&
            (prev.touchTool === 'tap_target' ||
              Boolean(prev.pointA && prevG && Math.hypot(prev.pointA.x - prevG.x, prev.pointA.y - prevG.y) < 3));
          return {
            ...prev,
            sniperPositions: { ...prev.sniperPositions, [gid]: pt },
            ...(gid === prev.activeSniperGroup ? { shooterPos: pt } : {}),
            ...(shouldSyncA ? { pointA: pt } : {}),
          };
        });
        if (pointB && wasAnchored) {
          computeMeasurement(pt, pointB, false);
        }
      }
    },
    [
      setPointA,
      setPointB,
      pointA,
      pointB,
      shooterPos,
      sniperPositions,
      activeSniperGroup,
      effectiveTouchTool,
      isSniperGame,
      onChangeMapState,
      computeMeasurement,
    ]
  );

  // =========================================================================
  // MOUSE HANDLERS (Desktop)
  // =========================================================================
  const handleMouseDown = (e: React.MouseEvent) => {
    if (e.button === 1 || e.button === 2 || e.altKey) {
      e.preventDefault();
      setIsPanning(true);
      setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
      return;
    }

    if (e.button === 0) {
      const pt = screenToImage(e.clientX, e.clientY);

      // Allow grabbing and dragging any existing marker in EVERY tool mode (including Pan)
      const hit = hitTestMarker(pt, 26 / zoom);
      if (hit) {
        if (typeof hit === 'object' && hit.kind === 'sniper') {
          const gPos = sniperPositions[hit.groupId];
          if (hit.groupId !== activeSniperGroup && gPos) {
            onChangeMapState((prev) => ({
              ...prev,
              activeSniperGroup: hit.groupId,
              shooterPos: gPos,
              ...(prev.touchTool === 'tap_target' ? { pointA: gPos } : {}),
            }));
          }
        }
        setActiveDragHandle(hit);
        setHoveredHandle(hit);
        setIsDrawing(true);
        return;
      }

      if (effectiveTouchTool === 'pan') {
        e.preventDefault();
        setIsPanning(true);
        setPanStart({ x: e.clientX - pan.x, y: e.clientY - pan.y });
        return;
      }

      if (effectiveTouchTool === 'set_shooter') {
        placeSniperPosition(pt);
        return;
      }

      if (effectiveTouchTool === 'tap_target' && mode !== 'scale') {
        if (!shooterPos) {
          onChangeMapState((prev) => ({
            ...prev,
            sniperPositions: { ...prev.sniperPositions, [activeSniperGroup]: pt },
            shooterPos: pt,
            pointA: pt,
            pointB: null,
          }));
          showNotification(
            lang === 'ru'
              ? `Огневая позиция ${getGroupShortLabel(activeSniperGroup, 'ru')} установлена! Нажмите на цель для замера.`
              : `${getGroupShortLabel(activeSniperGroup, 'en')} position set! Tap a target to measure.`
          );
          return;
        }
        onChangeMapState((prev) => ({ ...prev, pointA: shooterPos, pointB: pt }));
        setIsDrawing(false);
        computeMeasurement(shooterPos, pt, true);
        return;
      }

      // Mode: draw_line or scale calibration
      // If we already have Point A and waiting for Point B (Two-click flow):
      if (pointA && !pointB) {
        const dist = Math.hypot(pt.x - pointA.x, pt.y - pointA.y);
        if (dist >= 2) {
          setPointB(pt);
          computeMeasurement(pointA, pt, true);
          setActiveDragHandle(null);
          setIsDrawing(false);
          setHoverPt(null);
          return;
        }
      }

      // Otherwise start a new line measurement:
      onChangeMapState((prev) => ({ ...prev, pointA: pt, pointB: null }));
      dragStartPosRef.current = pt;
      setActiveDragHandle('new_line');
      setIsDrawing(true);
    }
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (isPanning) {
      setPan({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y,
      });
      return;
    }

    const pt = screenToImage(e.clientX, e.clientY);

    if (isDrawing) {
      if (activeDragHandle && activeDragHandle !== 'new_line') {
        moveDraggedMarker(activeDragHandle, pt);
        return;
      }
      if (activeDragHandle === 'new_line') {
        const start = dragStartPosRef.current || pointA || pt;
        const dragDist = Math.hypot(pt.x - start.x, pt.y - start.y);
        if (dragDist > 5 / zoom) {
          setPointB(pt);
          if (pointA) computeMeasurement(pointA, pt, false);
        }
        return;
      }
    }

    // Hover feedback for draggable handles
    const nextHover = hitTestMarker(pt, 26 / zoom);
    setHoveredHandle(nextHover);

    // Hover preview when Point A is set and waiting for Point B
    if (pointA && !pointB) {
      setHoverPt(pt);
    } else if (hoverPt) {
      setHoverPt(null);
    }
  };

  const handleMouseUp = () => {
    setIsPanning(false);

    if (isDrawing) {
      setIsDrawing(false);
      if (activeDragHandle === 'new_line') {
        if (pointA && pointB) {
          computeMeasurement(pointA, pointB, true);
        } else if (pointA && !pointB) {
          showNotification(
            lang === 'ru'
              ? 'Точка А установлена. Нажмите на карте точку Б для замера.'
              : 'Point A set. Tap point B on map to measure.'
          );
        }
      } else if (activeDragHandle) {
        if (pointA && pointB) {
          computeMeasurement(pointA, pointB, true);
        }
        if (isSniperGame) {
          syncSniperPresets(sniperPositions, pointB, scalePxPerKm);
        }
      }
      setActiveDragHandle(null);
    }
  };

  // =========================================================================
  // TOUCHSCREEN HANDLERS (Smartphones & Tablets: Pinch-to-Zoom + Touch Modes)
  // =========================================================================
  const handleTouchStart = (e: React.TouchEvent) => {
    if (!image) return;

    // 2-Finger Pinch-to-Zoom & Pan
    if (e.touches.length === 2) {
      e.preventDefault();
      setIsDrawing(false);
      setIsPanning(false);
      setActiveDragHandle(null);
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

      // Check touching near ANY existing marker FIRST (even in Pan mode)
      const hit = hitTestMarker(pt, 36 / zoom);
      if (hit) {
        if (typeof hit === 'object' && hit.kind === 'sniper') {
          const gPos = sniperPositions[hit.groupId];
          if (hit.groupId !== activeSniperGroup && gPos) {
            onChangeMapState((prev) => ({
              ...prev,
              activeSniperGroup: hit.groupId,
              shooterPos: gPos,
              ...(prev.touchTool === 'tap_target' ? { pointA: gPos } : {}),
            }));
          }
        }
        setActiveDragHandle(hit);
        setHoveredHandle(hit);
        setIsDrawing(true);
        return;
      }

      if (effectiveTouchTool === 'pan') {
        setIsPanning(true);
        setPanStart({ x: t.clientX - pan.x, y: t.clientY - pan.y });
        return;
      }

      if (effectiveTouchTool === 'set_shooter') {
        placeSniperPosition(pt);
        return;
      }

      if (effectiveTouchTool === 'tap_target' && mode !== 'scale') {
        if (!shooterPos) {
          onChangeMapState((prev) => ({
            ...prev,
            sniperPositions: { ...prev.sniperPositions, [activeSniperGroup]: pt },
            shooterPos: pt,
            pointA: pt,
            pointB: null,
          }));
          showNotification(
            lang === 'ru'
              ? `Позиция ${getGroupShortLabel(activeSniperGroup, 'ru')} установлена! Нажмите на цель для замера.`
              : `${getGroupShortLabel(activeSniperGroup, 'en')} position set! Tap target to measure.`
          );
          return;
        }
        onChangeMapState((prev) => ({ ...prev, pointA: shooterPos, pointB: pt }));
        setIsDrawing(false);
        computeMeasurement(shooterPos, pt, true);
        return;
      }

      // Draw line or scale calibration mode:
      if (pointA && !pointB) {
        // Tap #2
        const dist = Math.hypot(pt.x - pointA.x, pt.y - pointA.y);
        if (dist >= 2) {
          setPointB(pt);
          computeMeasurement(pointA, pt, true);
          setActiveDragHandle(null);
          setIsDrawing(false);
          return;
        }
      }

      // Start new line
      onChangeMapState((prev) => ({ ...prev, pointA: pt, pointB: null }));
      dragStartPosRef.current = pt;
      setActiveDragHandle('new_line');
      setIsDrawing(true);
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!image) return;

    // 2-Finger Pinch-to-Zoom
    if (e.touches.length === 2 && pinchRef.current.active) {
      e.preventDefault();
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const scaleFactor = dist / pinchRef.current.initialDist;
      const newZoom = Math.min(10.0, Math.max(0.08, pinchRef.current.initialZoom * scaleFactor));

      const canvas = canvasRef.current;
      const rect = canvas?.getBoundingClientRect();
      const midX = (t1.clientX + t2.clientX) / 2 - (rect?.left || 0);
      const midY = (t1.clientY + t2.clientY) / 2 - (rect?.top || 0);

      const newPanX = midX - pinchRef.current.centerImgX * newZoom;
      const newPanY = midY - pinchRef.current.centerImgY * newZoom;

      onChangeMapState((prev) => ({
        ...prev,
        hasFittedZoom: true,
        zoom: newZoom,
        pan: { x: newPanX, y: newPanY },
      }));
      return;
    }

    // 1-Finger Move
    if (e.touches.length === 1 && !pinchRef.current.active) {
      const t = e.touches[0];
      if (isPanning) {
        setPan({
          x: t.clientX - panStart.x,
          y: t.clientY - panStart.y,
        });
        return;
      }

      if (isDrawing) {
        const pt = screenToImage(t.clientX, t.clientY);
        if (activeDragHandle && activeDragHandle !== 'new_line') {
          moveDraggedMarker(activeDragHandle, pt);
          return;
        }
        if (activeDragHandle === 'new_line') {
          const start = dragStartPosRef.current || pointA || pt;
          const dragDist = Math.hypot(pt.x - start.x, pt.y - start.y);
          if (dragDist > 6 / zoom) {
            setPointB(pt);
            if (pointA) computeMeasurement(pointA, pt, false);
          }
          return;
        }
      }
    }
  };

  const handleTouchEnd = () => {
    if (pinchRef.current.active) {
      pinchRef.current.active = false;
    }
    setIsPanning(false);
    if (isDrawing) {
      setIsDrawing(false);
      if (activeDragHandle === 'new_line') {
        if (pointA && pointB) {
          computeMeasurement(pointA, pointB, true);
        } else if (pointA && !pointB) {
          showNotification(
            lang === 'ru'
              ? 'Точка А установлена. Нажмите на карте точку Б для замера.'
              : 'Point A set. Tap point B on map to measure.'
          );
        }
      } else if (activeDragHandle) {
        if (pointA && pointB) {
          computeMeasurement(pointA, pointB, true);
        }
        if (isSniperGame) {
          syncSniperPresets(sniperPositions, pointB, scalePxPerKm);
        }
      }
      setActiveDragHandle(null);
      setHoveredHandle(null);
    }
  };

  // Completely disable page scrolling when cursor/touch is over the map container (Non-passive listener)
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

      const factor = e.ctrlKey
        ? Math.exp(-e.deltaY * 0.01)
        : e.deltaY < 0
        ? 1.18
        : 1 / 1.18;

      onChangeMapState((prev) => {
        const prevZoom = prev.zoom;
        const newZoom = Math.min(10.0, Math.max(0.08, prevZoom * factor));
        if (Math.abs(newZoom - prevZoom) < 0.0001) return prev;

        const imgX = (mx - prev.pan.x) / prevZoom;
        const imgY = (my - prev.pan.y) / prevZoom;
        return {
          ...prev,
          hasFittedZoom: true,
          zoom: newZoom,
          pan: {
            x: mx - imgX * newZoom,
            y: my - imgY * newZoom,
          },
        };
      });
    };

    const onTouchMoveNative = (e: TouchEvent) => {
      if (e.cancelable) {
        e.preventDefault();
      }
    };

    container.addEventListener('wheel', onWheelNative, { passive: false });
    container.addEventListener('touchmove', onTouchMoveNative, { passive: false });

    return () => {
      container.removeEventListener('wheel', onWheelNative);
      container.removeEventListener('touchmove', onTouchMoveNative);
    };
  }, [onChangeMapState]);

  const zoomAtCenter = (factor: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const mx = rect.width / 2;
    const my = rect.height / 2;

    onChangeMapState((prev) => {
      const newZoom = Math.min(10.0, Math.max(0.08, prev.zoom * factor));
      if (Math.abs(newZoom - prev.zoom) < 0.0001) return prev;
      const imgX = (mx - prev.pan.x) / prev.zoom;
      const imgY = (my - prev.pan.y) / prev.zoom;
      return {
        ...prev,
        hasFittedZoom: true,
        zoom: newZoom,
        pan: {
          x: mx - imgX * newZoom,
          y: my - imgY * newZoom,
        },
      };
    });
  };

  // Add current measurement as permanent target / distance segment
  const handleSaveMeasurementAsTarget = () => {
    if (!measuredDistanceM || measuredAzimuthDeg === null) return;
    const tNum = (targets?.length || 0) + 1;
    const newTgt: TargetLog = {
      id: `tgt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      num: tNum,
      name: isSniperGame
        ? `${lang === 'ru' ? 'Цель' : 'Target'} #${tNum}`
        : `${lang === 'ru' ? 'Отрезок' : 'Segment'} #${tNum}`,
      distance: measuredDistanceM,
      azimuth: measuredAzimuthDeg,
      delta_h: isSniperGame ? syncedDeltaH : 0,
      cant: 0,
      start_pos_x: String(Math.round(pointA?.x || 0)),
      start_pos_y: String(Math.round(pointA?.y || 0)),
      target_pos_x: String(Math.round(pointB?.x || 0)),
      target_pos_y: String(Math.round(pointB?.y || 0)),
      weapon: isSniperGame ? 'M24 Sniper (.308 Win)' : 'Дальномер (Замер дистанции)',
      time_of_flight: isSniperGame ? +(measuredDistanceM / 780).toFixed(2) : 0,
      hud_y: isSniperGame ? `${((measuredDistanceM / 100) * 0.8).toFixed(1)} MIL` : `${measuredDistanceM} м`,
      hud_x: isSniperGame ? '0.0 MIL' : '—',
      description: isSniperGame
        ? `${lang === 'ru' ? 'Замер на карте' : 'Map measure'}: ${measuredDistanceM}м, ${measuredAzimuthDeg}°`
        : `${lang === 'ru' ? 'Замер дистанции' : 'Distance measure'}: ${measuredDistanceM} м`,
      summary_text: isSniperGame ? `${measuredDistanceM}м, ${measuredAzimuthDeg}°` : `${measuredDistanceM} м`,
      compact_payload: `${measuredDistanceM}m_${measuredAzimuthDeg}d`,
      timestamp: new Date().toISOString(),
    };

    onAddTarget?.(newTgt);
    setSelectedTargetId(newTgt.id);
    showNotification(
      isSniperGame
        ? lang === 'ru'
          ? `Цель #${tNum} зафиксирована на карте и в сети!`
          : `Target #${tNum} locked!`
        : lang === 'ru'
        ? `Отрезок #${tNum} (${measuredDistanceM} м) сохранен!`
        : `Segment #${tNum} (${measuredDistanceM} m) saved!`
    );
  };

  // Redraw canvas: renders map + (for Arma 3 / Reforger: shooter position & sniper targets; for others: pure distance segments)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    ctx.save();
    ctx.translate(pan.x, pan.y);
    ctx.scale(zoom, zoom);

    // 1. Draw base terrain map
    ctx.drawImage(image, 0, 0);

    // 2. Draw All Sniper Team Positions (С-1..С-4) & multi-position lines to target (ARMA only)
    const placedSniperEntries = SNIPER_GROUPS.filter((gid) => Boolean(sniperPositions[gid]));
    if (isSniperGame && placedSniperEntries.length > 0) {
      placedSniperEntries.forEach((gid) => {
        const pos = sniperPositions[gid]!;
        const isCurrent = gid === activeSniperGroup;
        const colorHex = GROUP_COLORS[gid] || '#34d399';
        ctx.save();
        const sRadius = Math.max(5, 7 / zoom);

        // If target pointB exists and this group isn't already the exact active pointA->pointB line, draw comparison line
        if (pointB && scalePxPerKm && (!pointA || Math.hypot(pos.x - pointA.x, pos.y - pointA.y) > 1)) {
          const dxS = pointB.x - pos.x;
          const dyS = pointB.y - pos.y;
          const distPxS = Math.hypot(dxS, dyS);
          const distMS = Math.round((distPxS / scalePxPerKm) * 1000);
          let degS = Math.atan2(dxS, -dyS) * (180 / Math.PI);
          if (degS < 0) degS += 360;
          const azS = Math.round(((degS - azimuthOffset + 360) % 360) * 10) / 10;

          ctx.strokeStyle = colorHex;
          ctx.lineWidth = Math.max(1.5, 2 / zoom);
          ctx.setLineDash([7 / zoom, 5 / zoom]);
          ctx.beginPath();
          ctx.moveTo(pos.x, pos.y);
          ctx.lineTo(pointB.x, pointB.y);
          ctx.stroke();
          ctx.setLineDash([]);

          const mX = (pos.x + pointB.x) / 2;
          const mY = (pos.y + pointB.y) / 2;
          const tagTxt = `${getGroupShortLabel(gid, lang)}: ${distMS}м • ${azS}°`;
          const bW = Math.max(96, 122 / zoom);
          const bH = Math.max(18, 22 / zoom);
          ctx.fillStyle = '#0f172ae6';
          ctx.fillRect(mX - bW / 2, mY - bH / 2, bW, bH);
          ctx.strokeStyle = colorHex;
          ctx.lineWidth = Math.max(1.2, 1.5 / zoom);
          ctx.strokeRect(mX - bW / 2, mY - bH / 2, bW, bH);
          ctx.fillStyle = colorHex;
          ctx.font = `bold ${Math.max(8, Math.round(10 / zoom))}px ui-monospace, monospace`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(tagTxt, mX, mY);
        }

        const isGidHighlighted =
          (hoveredHandle !== null &&
            typeof hoveredHandle === 'object' &&
            hoveredHandle.kind === 'sniper' &&
            hoveredHandle.groupId === gid) ||
          (activeDragHandle !== null &&
            typeof activeDragHandle === 'object' &&
            activeDragHandle.kind === 'sniper' &&
            activeDragHandle.groupId === gid);

        if (isGidHighlighted) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
          ctx.lineWidth = Math.max(2, 2.6 / zoom);
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, sRadius * 2.55, 0, Math.PI * 2);
          ctx.stroke();
        }

        if (isCurrent) {
          ctx.strokeStyle = colorHex;
          ctx.lineWidth = Math.max(1.5, 2 / zoom);
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, sRadius * 2.1, 0, Math.PI * 2);
          ctx.stroke();
        }

        ctx.fillStyle = colorHex;
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, sRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, Math.max(2, 2.5 / zoom), 0, Math.PI * 2);
        ctx.fill();

        const sLabel = `${getGroupShortLabel(gid, lang)} (${lang === 'ru' ? 'ПОЗ.' : 'POS'})`;
        ctx.fillStyle = '#0f172a';
        const labelW = Math.max(76, 98 / zoom);
        const labelH = Math.max(16, 20 / zoom);
        ctx.fillRect(pos.x - labelW / 2, pos.y - sRadius * 2 - labelH - 4 / zoom, labelW, labelH);
        ctx.strokeStyle = colorHex;
        ctx.lineWidth = Math.max(1, 1.5 / zoom);
        ctx.strokeRect(pos.x - labelW / 2, pos.y - sRadius * 2 - labelH - 4 / zoom, labelW, labelH);

        ctx.fillStyle = colorHex;
        ctx.font = `bold ${Math.max(8, Math.round(10 / zoom))}px ui-monospace, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(sLabel, pos.x, pos.y - sRadius * 2 - labelH / 2 - 4 / zoom);
        ctx.restore();
      });
    } else if (isSniperGame && shooterPos) {
      ctx.save();
      const sRadius = Math.max(5, 7 / zoom);

      if (hoveredHandle === 'shooter' || activeDragHandle === 'shooter') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = Math.max(2, 2.6 / zoom);
        ctx.beginPath();
        ctx.arc(shooterPos.x, shooterPos.y, sRadius * 2.55, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(1.5, 2 / zoom);
      ctx.beginPath();
      ctx.arc(shooterPos.x, shooterPos.y, sRadius * 2, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#2563eb';
      ctx.beginPath();
      ctx.arc(shooterPos.x, shooterPos.y, sRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(shooterPos.x, shooterPos.y, Math.max(2, 2.5 / zoom), 0, Math.PI * 2);
      ctx.fill();

      const sLabel = lang === 'ru' ? 'ОГНЕВАЯ ПОЗИЦИЯ' : 'SHOOTER POSITION';
      ctx.fillStyle = '#0f172a';
      const labelW = Math.max(100, 130 / zoom);
      const labelH = Math.max(16, 20 / zoom);
      ctx.fillRect(
        shooterPos.x - labelW / 2,
        shooterPos.y - sRadius * 2 - labelH - 4 / zoom,
        labelW,
        labelH
      );
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = Math.max(1, 1.5 / zoom);
      ctx.strokeRect(
        shooterPos.x - labelW / 2,
        shooterPos.y - sRadius * 2 - labelH - 4 / zoom,
        labelW,
        labelH
      );

      ctx.fillStyle = '#38bdf8';
      ctx.font = `bold ${Math.max(8, Math.round(10 / zoom))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(sLabel, shooterPos.x, shooterPos.y - sRadius * 2 - labelH / 2 - 4 / zoom);

      ctx.restore();
    }

    // 3. Draw All Logged Targets / Saved Distance Lines
    if (showFiringLines && targets && targets.length > 0 && scalePxPerKm) {
      targets.forEach((tgt, idx) => {
        let sx: number;
        let sy: number;
        let tx: number;
        let ty: number;

        const hasStart = isFiniteCoord(tgt.start_pos_x) && isFiniteCoord(tgt.start_pos_y);
        const hasEnd = isFiniteCoord(tgt.target_pos_x) && isFiniteCoord(tgt.target_pos_y);

        if (hasStart && hasEnd) {
          sx = Number(tgt.start_pos_x);
          sy = Number(tgt.start_pos_y);
          tx = Number(tgt.target_pos_x);
          ty = Number(tgt.target_pos_y);
        } else if (hasEnd && shooterPos) {
          sx = shooterPos.x;
          sy = shooterPos.y;
          tx = Number(tgt.target_pos_x);
          ty = Number(tgt.target_pos_y);
        } else {
          // Fallback if older target format without numeric pixel coordinates
          const anchor = shooterPos || (image ? { x: image.width / 2, y: image.height / 2 } : { x: 0, y: 0 });
          const rad = (tgt.azimuth * Math.PI) / 180;
          const distPx = (tgt.distance / 1000) * scalePxPerKm;
          sx = anchor.x;
          sy = anchor.y;
          tx = sx + Math.sin(rad) * distPx;
          ty = sy - Math.cos(rad) * distPx;
        }

        const isSelected = selectedTargetId === tgt.id;

        ctx.save();

        // Line
        const lineColor = isSelected ? '#38bdf8' : '#3b82f6';
        ctx.lineWidth = Math.max(1.8, (isSelected ? 3.5 : 2.5) / zoom);
        ctx.strokeStyle = lineColor;

        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(tx, ty);
        ctx.stroke();

        // Start & End Markers
        const tRadius = Math.max(5, 7 / zoom);
        ctx.fillStyle = isSelected ? '#38bdf8' : '#2563eb';
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(4, 6 / zoom), 0, Math.PI * 2);
        ctx.arc(tx, ty, tRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(sx, sy, Math.max(1.5, 2 / zoom), 0, Math.PI * 2);
        ctx.arc(tx, ty, Math.max(2, 2.5 / zoom), 0, Math.PI * 2);
        ctx.fill();

        if (isSniperGame) {
          // Crosshair ticks only for Sniper games
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = Math.max(1, 1.2 / zoom);
          const tick = Math.max(3, 4 / zoom);
          ctx.beginPath();
          ctx.moveTo(tx - tick, ty);
          ctx.lineTo(tx + tick, ty);
          ctx.moveTo(tx, ty - tick);
          ctx.lineTo(tx, ty + tick);
          ctx.stroke();
        }

        // Staggered Distance Badge along the vector to reduce collisions
        const tMid = 0.42 + (idx % 3) * 0.12;
        const midX = sx + (tx - sx) * tMid;
        const midY = sy + (ty - sy) * tMid;

        const badgeText = `${tgt.distance} м`;
        ctx.font = `bold ${Math.max(10, Math.round(11 / zoom))}px ui-monospace, monospace`;
        const measuredBadgeW = ctx.measureText(badgeText).width;
        const badgeW = Math.max(56 / zoom, measuredBadgeW + 14 / zoom);
        const badgeH = Math.max(18, 22 / zoom);

        ctx.fillStyle = 'rgba(15, 23, 42, 0.9)';
        ctx.fillRect(midX - badgeW / 2, midY - badgeH / 2, badgeW, badgeH);

        ctx.strokeStyle = isSelected ? '#38bdf8' : '#2563eb';
        ctx.lineWidth = Math.max(1.2, 1.6 / zoom);
        ctx.strokeRect(midX - badgeW / 2, midY - badgeH / 2, badgeW, badgeH);

        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, midX, midY);

        // Target Name & Azimuth tag ONLY for Sniper games (Arma Reforger & Arma 3)
        if (isSniperGame) {
          const nameText = `T${tgt.num || idx + 1}: ${tgt.name} (${tgt.azimuth}°)`;
          ctx.font = `bold ${Math.max(8, Math.round(9 / zoom))}px ui-monospace, monospace`;
          const measuredNameW = ctx.measureText(nameText).width;
          const nameW = Math.max(76 / zoom, measuredNameW + 14 / zoom);
          const nameH = Math.max(14, 18 / zoom);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
          ctx.fillRect(tx - nameW / 2, ty - tRadius - nameH - 4 / zoom, nameW, nameH);
          ctx.strokeStyle = '#334155';
          ctx.strokeRect(tx - nameW / 2, ty - tRadius - nameH - 4 / zoom, nameW, nameH);

          ctx.fillStyle = isSelected ? '#38bdf8' : '#cbd5e1';
          ctx.fillText(nameText, tx, ty - tRadius - nameH / 2 - 4 / zoom);
        }

        ctx.restore();
      });
    }

    // 4. Draw Active Measurement Line or Preview
    const activeEnd = pointB || hoverPt;
    if (pointA && activeEnd) {
      const dx = activeEnd.x - pointA.x;
      const dy = activeEnd.y - pointA.y;
      const distPx = Math.sqrt(dx * dx + dy * dy);

      ctx.save();
      ctx.lineWidth = Math.max(2.0, 2.8 / zoom);
      const strokeColor = mode === 'scale' ? '#f59e0b' : isSniperGame ? '#10b981' : '#3b82f6';

      // Connecting line (dashed if hovering before click 2)
      ctx.strokeStyle = strokeColor;
      if (!pointB && hoverPt) {
        ctx.setLineDash([6 / zoom, 4 / zoom]);
      }
      ctx.beginPath();
      ctx.moveTo(pointA.x, pointA.y);
      ctx.lineTo(activeEnd.x, activeEnd.y);
      ctx.stroke();
      ctx.setLineDash([]);

      // Start circle (Point A)
      if (hoveredHandle === 'pointA' || activeDragHandle === 'pointA') {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = Math.max(2, 2.6 / zoom);
        ctx.beginPath();
        ctx.arc(pointA.x, pointA.y, Math.max(9, 12 / zoom), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.arc(pointA.x, pointA.y, Math.max(5, 7 / zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pointA.x, pointA.y, Math.max(2, 2.5 / zoom), 0, Math.PI * 2);
      ctx.fill();

      // End circle (Point B or Hover)
      if (pointB && (hoveredHandle === 'pointB' || activeDragHandle === 'pointB')) {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.lineWidth = Math.max(2, 2.6 / zoom);
        ctx.beginPath();
        ctx.arc(activeEnd.x, activeEnd.y, Math.max(9, 12 / zoom), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.arc(activeEnd.x, activeEnd.y, Math.max(5, 7 / zoom), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(activeEnd.x, activeEnd.y, Math.max(2, 2.5 / zoom), 0, Math.PI * 2);
      ctx.fill();

      // Point A / Point B Labels
      const labelFont = `bold ${Math.max(8, Math.round(9 / zoom))}px ui-monospace, monospace`;
      ctx.font = labelFont;
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.fillText('A', pointA.x, pointA.y - 10 / zoom);
      if (pointB) {
        ctx.fillText('B', pointB.x, pointB.y - 10 / zoom);
      }

      // Middle badge
      const midX = (pointA.x + activeEnd.x) / 2;
      const midY = (pointA.y + activeEnd.y) / 2;

      let labelText = '';
      if (mode === 'scale') {
        labelText = `${calibrationDistM} м (${Math.round(distPx)}px)`;
      } else if (mode === 'distance') {
        if (scalePxPerKm) {
          const m = Math.round((distPx / scalePxPerKm) * 1000);
          if (isSniperGame) {
            let deg = Math.atan2(dx, -dy) * (180 / Math.PI);
            if (deg < 0) deg += 360;
            const corrected = ((deg - azimuthOffset + 360) % 360).toFixed(0);
            labelText = `${m}м • ${corrected}°`;
          } else {
            labelText = `${m} м`;
          }
        } else {
          labelText = `${Math.round(distPx)} px`;
        }
      } else if (mode === 'azimuth') {
        let deg = Math.atan2(dx, -dy) * (180 / Math.PI);
        if (deg < 0) deg += 360;
        const corrected = (deg - azimuthOffset + 360) % 360;
        labelText = `${corrected.toFixed(1)}°`;
      }

      const badgeW = mode === 'scale' ? Math.max(105, 132 / zoom) : isSniperGame ? Math.max(85, 108 / zoom) : Math.max(72, 92 / zoom);
      const badgeH = Math.max(22, 26 / zoom);

      ctx.fillStyle = !pointB ? '#0f172ae0' : '#0f172a';
      ctx.fillRect(midX - badgeW / 2, midY - badgeH / 2, badgeW, badgeH);

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = Math.max(1.5, 2.0 / zoom);
      ctx.strokeRect(midX - badgeW / 2, midY - badgeH / 2, badgeW, badgeH);

      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(10, Math.round(12 / zoom))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, midX, midY);

      ctx.restore();
    } else if (pointA && !activeEnd) {
      // Just Point A placed, waiting for Point B
      ctx.save();
      const strokeColor = mode === 'scale' ? '#f59e0b' : isSniperGame ? '#10b981' : '#3b82f6';
      ctx.fillStyle = strokeColor;
      ctx.beginPath();
      ctx.arc(pointA.x, pointA.y, Math.max(6, 8 / zoom), 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pointA.x, pointA.y, Math.max(2.5, 3 / zoom), 0, Math.PI * 2);
      ctx.fill();

      // Tooltip above Point A
      const tipText = lang === 'ru' ? 'Точка А (нажмите точку Б)' : 'Point A (tap Point B)';
      const tipW = Math.max(120, 150 / zoom);
      const tipH = Math.max(18, 22 / zoom);
      ctx.fillStyle = '#0f172ae6';
      ctx.fillRect(pointA.x - tipW / 2, pointA.y - 12 / zoom - tipH, tipW, tipH);
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = Math.max(1, 1.2 / zoom);
      ctx.strokeRect(pointA.x - tipW / 2, pointA.y - 12 / zoom - tipH, tipW, tipH);

      ctx.fillStyle = '#ffffff';
      ctx.font = `bold ${Math.max(8, Math.round(10 / zoom))}px ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tipText, pointA.x, pointA.y - 12 / zoom - tipH / 2);

      ctx.restore();
    }

    ctx.restore();
  }, [
    image,
    pan,
    zoom,
    pointA,
    pointB,
    hoverPt,
    mode,
    calibrationDistM,
    scalePxPerKm,
    azimuthOffset,
    canvasDimensions,
    shooterPos,
    sniperPositions,
    activeSniperGroup,
    targets,
    showFiringLines,
    selectedTargetId,
    hoveredHandle,
    activeDragHandle,
    lang,
    isSniperGame,
  ]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fileName = file.name;
    processSafeMapImageFile(file)
      .then((dataUrl) => {
        setHoverPt(null);
        setActiveDragHandle(null);
        onChangeMapState((prev) => ({
          ...prev,
          presetId: 'custom',
          customSrc: dataUrl,
          customName: fileName,
          scalePxPerKm: null,
          pointA: null,
          pointB: null,
          shooterPos: null,
          sniperPositions: {},
          mode: 'scale',
          touchTool: 'draw_line',
          hasFittedZoom: false,
        }));
        setShowScalePanel(true);
      })
      .catch((err) => {
        alert(err?.message || (lang === 'ru' ? 'Недопустимый файл изображения' : 'Invalid image file'));
      });
  };

  const isScalePanelOpen = mode === 'scale' || showScalePanel || !scalePxPerKm;
  const scaleCalibrationBar = isScalePanelOpen ? (
    <div
      className={`bg-[#1b1915]/95 border border-amber-500/45 rounded px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono ${
        embedded ? 'absolute bottom-12 left-2.5 right-2.5 z-20 shadow-2xl backdrop-blur-md' : ''
      }`}
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-amber-300 font-bold uppercase text-[11px] flex items-center gap-1.5">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          {lang === 'ru' ? 'Эталон калибровки:' : 'Reference Length:'}
        </span>
        <div className="flex flex-wrap items-center gap-1">
          {[100, 300, 500, 1000, 1500, 2000].map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setCalibrationDistM(m)}
              className={`px-2 py-0.5 text-[10px] font-bold border rounded transition-colors cursor-pointer ${
                calibrationDistM === m
                  ? 'bg-amber-600 text-white border-amber-400'
                  : 'bg-[#14161d] text-slate-300 border-[#2c303d] hover:border-amber-500/60'
              }`}
            >
              {m >= 1000 ? `${m / 1000} км` : `${m} м`}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <NumberInput
            min={10}
            max={20000}
            integer
            minPositive
            emptyValue={1000}
            value={calibrationDistM}
            onValueChange={(val) => setCalibrationDistM(val)}
            className="w-16 bg-[#14161d] border border-[#2c303d] rounded px-2 py-0.5 text-amber-300 font-bold text-right"
          />
          <span className="text-slate-400 text-[11px]">{lang === 'ru' ? 'м' : 'm'}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 text-[11px]">
          <span className="text-slate-400">{lang === 'ru' ? 'Итого:' : 'Scale:'}</span>
          <NumberInput
            min={10}
            step={1}
            minPositive
            emptyValue={Math.round(currentPreset?.scalePxPerKm || 500)}
            value={scalePxPerKm ? Math.round(scalePxPerKm) : 0}
            onValueChange={(v) => setScalePxPerKm(v)}
            className="w-16 bg-[#14161d] border border-[#2c303d] rounded px-2 py-0.5 text-slate-100 font-bold text-right"
          />
          <span className="text-slate-400">px/км</span>
        </div>

        {mode !== 'scale' ? (
          <button
            type="button"
            onClick={() => {
              onChangeMapState((prev) => ({
                ...prev,
                mode: 'scale',
                touchTool: 'draw_line',
                pointA: null,
                pointB: null,
              }));
            }}
            className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white rounded font-bold uppercase text-[10px] cursor-pointer"
          >
            {lang === 'ru'
              ? `Отмерить ${calibrationDistM} м на карте`
              : `Draw ${calibrationDistM}m on map`}
          </button>
        ) : (
          <span className="text-amber-200 text-[11px]">
            {lang === 'ru'
              ? `Проведите отрезок по карте (${calibrationDistM} м)`
              : `Draw ${calibrationDistM}m segment`}
          </span>
        )}
      </div>
    </div>
  ) : null;

  const sniperPositionsStrip = isSniperGame ? (
    <div className={`flex items-center gap-1 flex-wrap ${embedded ? '' : 'border-l border-[#2c303d] pl-2'}`}>
      <Users className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:block" />
      {!embedded && (
        <span className="text-[10px] font-bold uppercase text-slate-500 mr-0.5 hidden md:inline">
          {lang === 'ru' ? 'Позиции расчётов:' : 'Crew Pos:'}
        </span>
      )}
      {SNIPER_GROUPS.map((gid) => {
        const placed = Boolean(sniperPositions[gid]);
        const isSelected = activeSniperGroup === gid;
        const col = getGroupBadgeStyle(gid);
        return (
          <div key={gid} className="flex items-center">
            <button
              type="button"
              onClick={() => {
                setActiveSniperGroup(gid);
                const existing = sniperPositions[gid];
                if (existing) {
                  setShooterPos(existing);
                  setPointA(existing);
                  if (pointB) computeMeasurement(existing, pointB);
                  showNotification(
                    lang === 'ru'
                      ? `Активна позиция ${getGroupShortLabel(gid, 'ru')}`
                      : `Active: ${getGroupShortLabel(gid, 'en')}`
                  );
                } else {
                  setTouchTool('set_shooter');
                  setMode('distance');
                  showNotification(
                    lang === 'ru'
                      ? `Нажмите на карту для установки позиции ${getGroupShortLabel(gid, 'ru')}`
                      : `Click map to place ${getGroupShortLabel(gid, 'en')} position`
                  );
                }
              }}
              className={`px-2 py-0.5 text-[10px] font-black uppercase border ${
                placed ? 'rounded-l' : 'rounded'
              } transition-colors cursor-pointer ${
                isSelected
                  ? `${col.bgCls} ${col.textCls} ${col.borderCls}`
                  : placed
                  ? 'bg-[#14161d] text-slate-200 border-slate-600'
                  : 'bg-[#14161d] text-slate-500 border-[#2c303d] hover:text-slate-300'
              }`}
              title={
                placed
                  ? lang === 'ru'
                    ? 'Переключиться на эту позицию'
                    : 'Switch to this position'
                  : lang === 'ru'
                  ? 'Поставить позицию для этой группы'
                  : 'Place position for this team'
              }
            >
              {getGroupShortLabel(gid, lang)}
              {placed ? ' ✓' : ''}
            </button>
            {placed && (
              <button
                type="button"
                onClick={() => {
                  setSniperPositions((prev) => {
                    const next = { ...prev };
                    delete next[gid];
                    return next;
                  });
                  if (activeSniperGroup === gid) {
                    setShooterPos(null);
                  }
                }}
                className="px-1 py-0.5 bg-[#14161d] border border-l-0 border-[#2c303d] rounded-r text-[10px] text-slate-500 hover:text-rose-400 cursor-pointer"
                title={lang === 'ru' ? 'Удалить позицию' : 'Remove position'}
              >
                ×
              </button>
            )}
          </div>
        );
      })}
    </div>
  ) : null;

  const firingLinesBtn = (
    <button
      onClick={() => setShowFiringLines(!showFiringLines)}
      className={`flex items-center gap-1.5 px-2.5 py-1 border rounded text-[10px] sm:text-[11px] font-bold uppercase transition-colors cursor-pointer ${
        showFiringLines
          ? 'bg-emerald-950/40 text-emerald-400 border-emerald-500/50'
          : 'bg-[#14161d] text-slate-500 border-[#2c303d]'
      }`}
    >
      {showFiringLines ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
      <span>{lang === 'ru' ? 'Линии огня' : 'Firing Lines'}</span>
    </button>
  );

  const mapSelectDropdown = (
    <div className="flex items-center gap-1.5 flex-1 min-w-[160px]">
      <MapPin className="w-3.5 h-3.5 text-blue-400 shrink-0" />
      <select
        value={selectedPresetId}
        onChange={(e) => loadPreset(e.target.value)}
        className="w-full sm:w-auto flex-1 bg-[#16181f] border border-[#2c303d] rounded text-slate-100 font-bold px-2 py-1 text-xs focus:outline-none focus:border-blue-500"
      >
        {filteredPresets.map((p) => (
          <option key={p.id} value={p.id}>
            {p.id === 'custom' && (mapState.customName || customMapData)
              ? mapState.customName || customMapData!.name
              : lang === 'ru'
              ? p.nameRu
              : p.nameEn}
          </option>
        ))}
      </select>
    </div>
  );

  const toolButtonsGroup = (
    <div className="flex flex-wrap items-center gap-1 w-full sm:w-auto">
      {isSniperGame && (
        <>
          <button
            type="button"
            onClick={() => {
              setTouchTool('tap_target');
              setMode('distance');
            }}
            className={`flex-1 sm:flex-initial px-2 py-1 font-bold uppercase text-[10px] sm:text-[11px] border rounded flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              effectiveTouchTool === 'tap_target' && mode !== 'scale'
                ? 'bg-emerald-600 text-white border-emerald-400'
                : 'bg-[#14161d] text-slate-300 border-[#2c303d] hover:bg-[#252834]'
            }`}
            title={
              lang === 'ru'
                ? 'Нажмите в любое место карты для замера от огневой позиции'
                : 'Tap anywhere to measure from Shooter Position'
            }
          >
            <Crosshair className="w-3.5 h-3.5" />
            <span>{lang === 'ru' ? 'Цель' : 'Target'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setTouchTool('set_shooter');
              setMode('distance');
            }}
            className={`flex-1 sm:flex-initial px-2 py-1 font-bold uppercase text-[10px] sm:text-[11px] border rounded flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              effectiveTouchTool === 'set_shooter'
                ? 'bg-blue-600 text-white border-blue-400'
                : 'bg-[#14161d] text-slate-300 border-[#2c303d] hover:bg-[#252834]'
            }`}
            title={lang === 'ru' ? 'Установить огневую позицию стрелка на карте' : 'Set Shooter Position'}
          >
            <NavIcon className="w-3.5 h-3.5" />
            <span>{lang === 'ru' ? 'Позиция' : 'Set Pos'}</span>
          </button>
        </>
      )}

      <button
        type="button"
        onClick={() => {
          onChangeMapState((prev) => ({
            ...prev,
            touchTool: 'draw_line',
            mode: 'distance',
            pointA: null,
            pointB: null,
          }));
        }}
        className={`flex-1 sm:flex-initial px-2 py-1 font-bold uppercase text-[10px] sm:text-[11px] border rounded flex items-center justify-center gap-1 transition-colors cursor-pointer ${
          effectiveTouchTool === 'draw_line' && mode !== 'scale'
            ? 'bg-blue-600 text-white border-blue-400'
            : 'bg-[#14161d] text-slate-300 border-[#2c303d] hover:bg-[#252834]'
        }`}
        title={lang === 'ru' ? 'Провести произвольную линию от точки А до Б' : 'Draw line A to B'}
      >
        <Ruler className="w-3.5 h-3.5" />
        <span>
          {isSniperGame
            ? lang === 'ru'
              ? 'Линия А→Б'
              : 'Line A→B'
            : lang === 'ru'
            ? 'Замер дистанции (А→Б)'
            : 'Measure Distance (A→B)'}
        </span>
      </button>

      <button
        type="button"
        onClick={() => {
          setTouchTool('pan');
        }}
        className={`flex-1 sm:flex-initial px-2 py-1 font-bold uppercase text-[10px] sm:text-[11px] border rounded flex items-center justify-center gap-1 transition-colors cursor-pointer ${
          effectiveTouchTool === 'pan'
            ? 'bg-indigo-600 text-white border-indigo-400'
            : 'bg-[#14161d] text-slate-300 border-[#2c303d] hover:bg-[#252834]'
        }`}
        title={lang === 'ru' ? 'Перемещение карты (перетаскивание меток тоже работает)' : 'Pan map'}
      >
        <Hand className="w-3.5 h-3.5" />
        <span>{lang === 'ru' ? 'Двигать' : 'Pan'}</span>
      </button>

      <button
        type="button"
        onClick={() => {
          const entering = mode !== 'scale';
          onChangeMapState((prev) => ({
            ...prev,
            mode: entering ? 'scale' : 'distance',
            touchTool: 'draw_line',
            pointA: null,
            pointB: null,
          }));
          setShowScalePanel(entering);
        }}
        className={`px-2 py-1 font-bold uppercase text-[10px] sm:text-[11px] border rounded flex items-center gap-1 transition-colors cursor-pointer ${
          mode === 'scale'
            ? 'bg-amber-600 text-white border-amber-400'
            : 'bg-[#14161d] text-slate-300 border-[#2c303d] hover:bg-[#252834]'
        }`}
        title={lang === 'ru' ? 'Откалибровать масштаб под сетку карты' : 'Calibrate map scale'}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span>{lang === 'ru' ? 'Калибровка' : 'Scale'}</span>
      </button>
    </div>
  );

  const scaleAndUploadGroup = (
    <div className="flex items-center gap-1.5 ml-auto">
      <button
        type="button"
        onClick={() => setShowScalePanel((v) => !v)}
        className={`font-mono text-[10px] sm:text-[11px] px-2 py-1 border rounded transition-colors cursor-pointer ${
          !scalePxPerKm
            ? 'bg-amber-950/60 border-amber-500 text-amber-300'
            : 'bg-[#16181f] border-[#2c303d] text-slate-300 hover:border-slate-500'
        }`}
        title={lang === 'ru' ? 'Настроить масштаб вручную' : 'Configure scale'}
      >
        {scalePxPerKm ? `${Math.round(scalePxPerKm)} px/км` : lang === 'ru' ? 'Нет масшт.' : 'No scale'}
      </button>

      <label className="cursor-pointer bg-[#16181f] hover:bg-[#252834] text-slate-300 px-2 py-1 rounded font-bold uppercase text-[10px] sm:text-[11px] flex items-center gap-1 border border-[#2c303d]">
        <Upload className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{lang === 'ru' ? 'Скриншот' : 'Upload'}</span>
        <input type="file" accept="image/*" onChange={handleFileUpload} className="hidden" />
      </label>
    </div>
  );

  const canvasCursorClass =
    isPanning || (isDrawing && activeDragHandle !== 'new_line')
      ? 'cursor-grabbing'
      : hoveredHandle
      ? 'cursor-grab'
      : effectiveTouchTool === 'pan'
      ? 'cursor-grab'
      : 'cursor-crosshair';

  const mapCanvasBlock = (
    <div
      ref={containerRef}
      className={`relative w-full ${
        embedded ? 'h-[320px] sm:h-[390px] lg:h-[450px] xl:h-[480px] min-h-[300px]' : 'h-[56vh] sm:h-[580px] min-h-[380px]'
      } bg-[#12141a] border border-[#2c303d] rounded overflow-hidden select-none touch-none overscroll-none shadow-inner ${canvasCursorClass}`}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={() => {
        setHoveredHandle(null);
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

      {/* Floating Top HUD Prompt: Point A placed, waiting for Point B */}
      {pointA && !pointB && (
        <div
          className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center justify-between gap-3 bg-[#16181f]/95 border border-blue-500/80 rounded px-3.5 py-1.5 text-xs font-mono shadow-2xl backdrop-blur-md max-w-[90%]"
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        >
          <div className="flex items-center gap-2 text-blue-300">
            <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping shrink-0" />
            <span>
              {lang === 'ru'
                ? 'Точка А установлена. Нажмите на вторую точку (Б) на карте для расчета дистанции.'
                : 'Point A set. Tap second point (B) on map to measure.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              setPointA(null);
              setPointB(null);
              setHoverPt(null);
            }}
            className="px-2 py-0.5 bg-[#14161d] hover:bg-[#252834] text-slate-400 hover:text-slate-200 border border-[#2c303d] rounded text-[10px] font-bold uppercase transition-colors shrink-0 cursor-pointer"
          >
            {lang === 'ru' ? 'Сброс' : 'Clear'}
          </button>
        </div>
      )}

      {/* Live Sync Indicator when Distance/Azimuth came from SniperTab without manual map line */}
      {(!pointB || measuredDistanceM === null) && !pointA && syncedDistance !== undefined && syncedDistance > 0 && isSniperGame && (
        <div
          className="hidden sm:flex absolute top-3 left-3 z-10 items-center gap-2 bg-[#16181f]/90 border border-blue-500/40 rounded px-2.5 py-1 text-[11px] font-mono text-slate-300 backdrop-blur-sm"
          onMouseDown={(e) => e.stopPropagation()}
        >
          <span className="text-blue-400 font-bold uppercase">
            {lang === 'ru' ? 'Снайпер:' : 'Sniper:'}
          </span>
          <span>{syncedDistance} м</span>
          {syncedAzimuth !== undefined && <span>• {syncedAzimuth}°</span>}
        </div>
      )}

      {embedded && scaleCalibrationBar}

      {/* Floating Toast Notification */}
      {notification && (
        <div
          className="absolute bottom-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1.5 bg-[#16181f]/95 border border-emerald-500 rounded text-emerald-300 px-3 py-1 text-xs font-mono shadow-2xl backdrop-blur-md"
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
        >
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span>{notification}</span>
        </div>
      )}

      {/* Floating Zoom & Centering Controls */}
      <div
        className="absolute bottom-3 right-3 flex items-center gap-1 bg-[#16181f]/95 border border-[#2c303d] rounded p-1 shadow-lg backdrop-blur-sm select-none"
        onTouchStart={(e) => e.stopPropagation()}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <button
          onClick={() => zoomAtCenter(1 / 1.25)}
          title={lang === 'ru' ? 'Отдалить' : 'Zoom Out'}
          className="p-2 sm:p-1.5 rounded hover:bg-[#252834] active:bg-blue-600 text-slate-200 hover:text-white transition-colors cursor-pointer"
        >
          <ZoomOut className="w-4 h-4 sm:w-4 sm:h-4" />
        </button>
        <span className="text-[11px] font-mono px-1.5 text-slate-200 min-w-[44px] text-center font-bold">
          {Math.round(zoom * 100)}%
        </span>
        <button
          onClick={() => zoomAtCenter(1.25)}
          title={lang === 'ru' ? 'Приблизить' : 'Zoom In'}
          className="p-2 sm:p-1.5 rounded hover:bg-[#252834] active:bg-blue-600 text-slate-200 hover:text-white transition-colors cursor-pointer"
        >
          <ZoomIn className="w-4 h-4 sm:w-4 sm:h-4" />
        </button>
        <div className="w-[1px] h-5 bg-[#2c303d] mx-0.5" />
        <button
          onClick={resetView}
          title={lang === 'ru' ? 'Центрировать карту' : 'Center map'}
          className="p-2 sm:p-1.5 rounded hover:bg-[#252834] active:bg-blue-600 text-slate-200 hover:text-white transition-colors cursor-pointer"
        >
          <Maximize2 className="w-4 h-4" />
        </button>
      </div>

      {/* Informative Hint Badge (Bottom Left - standalone map only) */}
      {!embedded && (
        <div className="hidden sm:block absolute bottom-3 left-3 bg-[#16181f]/90 rounded p-2 text-[11px] font-mono text-slate-300 pointer-events-none border border-[#2c303d] backdrop-blur-sm space-y-0.5 shadow-md max-w-md">
          <div className="font-bold text-slate-200">
            {customMapData
              ? customMapData.name
              : currentPreset && currentPreset.id !== 'custom'
              ? lang === 'ru'
                ? currentPreset.nameRu
                : currentPreset.nameEn
              : `${currentGameTag} Map`}{' '}
            • {lang === 'ru' ? 'Масштаб откалиброван' : 'Pre-calibrated'}
          </div>
          <div className="text-slate-400 text-[10px]">
            {lang === 'ru' ? (
              <>
                <b>{gameConfig.name}:</b> Зажмите любую метку на карте (А, Б{isSniperGame ? ', С-1..С-4' : ''}), чтобы перетащить • 2 пальца — зум • <b>ПК:</b> ЛКМ — замер / перетаскивание, ПКМ — панорама
              </>
            ) : (
              <>
                <b>{gameConfig.name}:</b> Hold & drag any marker (A, B{isSniperGame ? ', S-1..S-4' : ''}) to move • 2-finger zoom • <b>PC:</b> LMB measure/drag, RMB pan
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );

  if (embedded) {
    return (
      <div className="flex flex-col gap-2 text-slate-200">
        <div className="bg-[#16181f] border border-[#2c303d] rounded p-2 space-y-1.5 text-xs font-mono">
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            {mapSelectDropdown}
            {sniperPositionsStrip}
            {firingLinesBtn}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1.5 border-t border-[#252834]">
            {toolButtonsGroup}
            {scaleAndUploadGroup}
          </div>
          {pointB && measuredDistanceM !== null && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-[#252834]">
              <div className="flex items-center gap-2.5">
                <span className="text-blue-400 font-bold">{measuredDistanceM} м</span>
                {measuredAzimuthDeg !== null && (
                  <span className="text-amber-400 font-bold">{measuredAzimuthDeg}°</span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleSaveMeasurementAsTarget}
                  className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded text-[10px] font-bold uppercase flex items-center gap-1 cursor-pointer"
                >
                  <Plus className="w-3 h-3" />
                  <span>{lang === 'ru' ? 'Зафиксировать цель' : 'Lock Target'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onChangeMapState((prev) => ({ ...prev, pointA: null, pointB: null }));
                    setHoverPt(null);
                  }}
                  className="px-2 py-0.5 bg-[#14161d] hover:bg-[#252834] text-slate-300 border border-[#2c303d] rounded text-[10px] font-bold uppercase cursor-pointer"
                >
                  {lang === 'ru' ? 'Сброс' : 'Clear'}
                </button>
              </div>
            </div>
          )}
        </div>
        {mapCanvasBlock}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 p-2.5 sm:p-4 text-slate-200">
      {/* Top Session Bar (Unified with SniperTab & MortarTab) */}
      <div className="lg:col-span-12 bg-[#191b22] border border-[#2c303d] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`px-2 py-1 text-[10px] font-black uppercase border ${gameConfig.badgeCls}`}>
            {gameConfig.name}
          </span>
          <span
            className={`px-2 py-0.5 text-[10px] font-bold uppercase border rounded hidden lg:inline-block ${
              isSniperGame
                ? 'bg-emerald-950/50 text-emerald-400 border-emerald-500/50'
                : 'bg-cyan-950/50 text-cyan-300 border-cyan-500/50'
            }`}
          >
            {isSniperGame
              ? lang === 'ru'
                ? 'СНАЙПИНГ И БАЛЛИСТИКА'
                : 'SNIPING & BALLISTICS'
              : lang === 'ru'
              ? 'ЗАМЕР ПО КАРТЕ • 100/200/300М'
              : 'MAP MEASURE • 100/200/300M'}
          </span>
          {sniperPositionsStrip}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {firingLinesBtn}

          {onShareToCommunity && (
            <>
              <button
                type="button"
                onClick={() =>
                  onShareToCommunity({
                    kind: 'map',
                    defaultTitle: currentMapTitle,
                    defaultDescription: `${gameConfig.name} • ${scalePxPerKm ? `${Math.round(scalePxPerKm)} px/км` : ''}`,
                    imageUrl: activeImgSrc,
                    scalePxPerKm: scalePxPerKm || 500,
                    gridSizeM: calibrationDistM || 1000,
                    gameTag: gameConfig.mapGameTag,
                  })
                }
                disabled={!activeImgSrc || !scalePxPerKm}
                title={lang === 'ru' ? 'Поделиться картой в сообществе' : 'Share map to community'}
                className="flex items-center gap-1 px-2.5 py-1 bg-amber-950/40 hover:bg-amber-900/50 disabled:opacity-40 text-amber-300 border border-amber-500/40 rounded text-[10px] sm:text-[11px] font-bold uppercase transition-colors cursor-pointer"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>{lang === 'ru' ? 'Поделиться картой' : 'Share Map'}</span>
              </button>
              {targets && targets.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onShareToCommunity({
                      kind: 'mission',
                      defaultTitle: `${currentMapTitle} (${targets.length} ${lang === 'ru' ? 'замеров' : 'pts'})`,
                      defaultDescription: `${gameConfig.name} • ${currentMapTitle}`,
                      mapName: currentMapTitle,
                      mapPresetId: selectedPresetId,
                      targets,
                    })
                  }
                  title={lang === 'ru' ? 'Поделиться списком замеров и целей' : 'Share targets/measurements'}
                  className="flex items-center gap-1 px-2.5 py-1 bg-blue-950/50 hover:bg-blue-900/60 text-blue-300 border border-blue-500/40 rounded text-[10px] sm:text-[11px] font-bold uppercase transition-colors cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>{lang === 'ru' ? `Замеры (${targets.length})` : `Targets (${targets.length})`}</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* LEFT COLUMN (5 Cols): Map Settings, Active Measurement & Targets    */}
      {/* =================================================================== */}
      <div className="lg:col-span-5 space-y-2.5">
        {/* 1. Map Preset, Screenshot & Scale Calibration Card */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            {mapSelectDropdown}
            {scaleAndUploadGroup}
          </div>
          {scaleCalibrationBar}
        </div>

        {/* 2. Live Measurement Card (Matches SniperTab & MortarTab Solution Cards) */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-3.5 flex flex-col justify-between space-y-2.5">
          <div className="flex items-center justify-between border-b border-[#2c303d] pb-2">
            <span className="text-xs font-mono font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
              {isSniperGame ? (
                <Crosshair className="w-3.5 h-3.5 text-blue-400" />
              ) : (
                <Ruler className="w-3.5 h-3.5 text-blue-400" />
              )}
              <span>{lang === 'ru' ? '■ ТЕКУЩИЙ ЗАМЕР' : '■ CURRENT MEASUREMENT'}</span>
            </span>
            <span className="text-[11px] font-mono font-bold text-blue-400 bg-[#16181f] px-2 py-0.5 rounded border border-[#2c303d]">
              {scalePxPerKm ? `${Math.round(scalePxPerKm)} px/км` : lang === 'ru' ? 'Без масшт.' : 'No scale'}
            </span>
          </div>

          {pointB && measuredDistanceM !== null ? (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-2">
                <div className="bg-[#16181f] border border-[#2c303d] border-l-4 border-l-blue-500 rounded-md p-2.5 font-mono">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block mb-0.5">
                    {lang === 'ru' ? 'ДИСТАНЦИЯ:' : 'DISTANCE:'}
                  </span>
                  <div className="text-xl sm:text-2xl font-bold text-slate-100">
                    {measuredDistanceM} <span className="text-xs text-blue-400 uppercase">м</span>
                  </div>
                  {!isSniperGame && measuredDistanceM >= 50 && (
                    <span className="text-[10px] text-cyan-300 block mt-0.5">
                      {lang === 'ru' ? 'Зероинг:' : 'Zeroing:'} ~{Math.max(100, Math.round(measuredDistanceM / 100) * 100)} м
                    </span>
                  )}
                </div>

                <div className="bg-[#16181f] border border-[#2c303d] border-l-4 border-l-amber-500 rounded-md p-2.5 font-mono">
                  <span className="text-[10px] uppercase tracking-wider text-slate-400 block mb-0.5">
                    {lang === 'ru' ? 'АЗИМУТ:' : 'AZIMUTH:'}
                  </span>
                  <div className="text-xl sm:text-2xl font-bold text-slate-100">
                    {measuredAzimuthDeg !== null ? `${measuredAzimuthDeg}°` : '—'}
                  </div>
                  <span className="text-[10px] text-slate-400 block mt-0.5">
                    {azimuthOffset !== 0
                      ? `${lang === 'ru' ? 'Попр.' : 'Offs'}: ${azimuthOffset > 0 ? `+${azimuthOffset}` : azimuthOffset}°`
                      : lang === 'ru'
                      ? 'Зажмите точку для правки'
                      : 'Drag marker to adjust'}
                  </span>
                </div>
              </div>

              <div className="space-y-2 text-xs font-mono">
                <button
                  type="button"
                  onClick={handleSaveMeasurementAsTarget}
                  className="w-full py-2 bg-emerald-600 hover:bg-emerald-500 text-white font-bold uppercase tracking-wider rounded flex items-center justify-center gap-1.5 border border-emerald-400/40 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>
                    {isSniperGame
                      ? lang === 'ru'
                        ? 'Зафиксировать цель'
                        : 'Lock Target'
                      : lang === 'ru'
                      ? 'Сохранить отрезок'
                      : 'Save Segment'}
                  </span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  {isSniperGame && (
                    <button
                      type="button"
                      onClick={() => {
                        if (measuredDistanceM) onSetDistance(measuredDistanceM);
                        if (measuredAzimuthDeg !== null) onSetAzimuth(measuredAzimuthDeg);
                        onSwitchTab?.('sniper');
                      }}
                      className="py-1.5 px-2 bg-blue-600 hover:bg-blue-500 text-white rounded font-bold uppercase text-[11px] transition-colors cursor-pointer"
                    >
                      {lang === 'ru' ? 'В снайпер →' : 'To Sniper →'}
                    </button>
                  )}

                  {gameConfig.supportsMortar && (
                    <button
                      type="button"
                      onClick={() => {
                        if (measuredDistanceM) onSetDistance(measuredDistanceM);
                        if (measuredAzimuthDeg !== null) onSetAzimuth(measuredAzimuthDeg);
                        onSwitchTab?.('mortar');
                      }}
                      className="py-1.5 px-2 bg-amber-600 hover:bg-amber-500 text-white rounded font-bold uppercase text-[11px] flex items-center justify-center gap-1 transition-colors cursor-pointer"
                    >
                      <Flame className="w-3.5 h-3.5" />
                      <span>{lang === 'ru' ? 'В миномёт →' : 'To Mortar →'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      onChangeMapState((prev) => ({
                        ...prev,
                        pointA: null,
                        pointB: null,
                      }));
                      setHoverPt(null);
                    }}
                    className={`py-1.5 px-2 bg-[#16181f] hover:bg-[#252834] text-slate-300 border border-[#2c303d] rounded font-bold uppercase text-[11px] transition-colors cursor-pointer ${
                      !isSniperGame && !gameConfig.supportsMortar ? 'col-span-2' : ''
                    }`}
                  >
                    {lang === 'ru' ? 'Сброс замера' : 'Clear'}
                  </button>
                </div>
              </div>
            </div>
          ) : pointA && !pointB ? (
            <div className="bg-[#16181f] border border-blue-500/60 rounded p-3 text-xs font-mono text-blue-300 flex items-center justify-between gap-2">
              <span>
                {lang === 'ru'
                  ? 'Точка А установлена. Выберите точку Б на карте (или зажмите А для перемещения).'
                  : 'Point A set. Click Point B on map (or hold & drag A).'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setPointA(null);
                  setPointB(null);
                  setHoverPt(null);
                }}
                className="px-2 py-1 bg-[#14161d] hover:bg-[#252834] text-slate-300 border border-[#2c303d] rounded text-[10px] font-bold uppercase shrink-0 cursor-pointer"
              >
                {lang === 'ru' ? 'Сброс' : 'Clear'}
              </button>
            </div>
          ) : (
            <div className="bg-[#16181f] border border-[#2c303d] rounded p-3 text-xs font-mono text-slate-400 space-y-1.5">
              <div>
                {lang === 'ru'
                  ? 'Нажмите на карту для замера дистанции и азимута. Любую поставленную метку можно зажать и перетащить.'
                  : 'Click on the map to measure distance and azimuth. Hold & drag any marker to reposition it.'}
              </div>
              {syncedDistance !== undefined && syncedDistance > 0 && (
                <div className="text-[11px] text-blue-300 pt-1 border-t border-[#2c303d]">
                  {lang === 'ru' ? 'Текущее значение в расчётах:' : 'Active calculator values:'}{' '}
                  <b>{syncedDistance} м</b>
                  {syncedAzimuth !== undefined ? ` • ${syncedAzimuth}°` : ''}
                </div>
              )}
            </div>
          )}
        </div>

        {/* 3. Saved Targets / Distance Segments List */}
        <div className="bg-[#1f222b] border border-[#2c303d] rounded-lg p-2.5 text-xs">
          <button
            type="button"
            onClick={() => setIsTargetsListOpen((v) => !v)}
            className="w-full flex items-center justify-between border-b border-[#2c303d] pb-1.5 text-left cursor-pointer"
          >
            <span className="font-mono font-bold text-slate-300 uppercase text-[11px] flex items-center gap-1.5">
              {isSniperGame ? (
                <Crosshair className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Ruler className="w-3.5 h-3.5 text-emerald-400" />
              )}
              <span>
                {isSniperGame
                  ? lang === 'ru'
                    ? 'Цели на карте'
                    : 'Map Targets'
                  : lang === 'ru'
                  ? 'Замеры дистанции'
                  : 'Distance Segments'}{' '}
                ({targets.length})
              </span>
            </span>
            {isTargetsListOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
            )}
          </button>

          {isTargetsListOpen && (
            <div className="mt-2">
              {targets.length === 0 ? (
                <div className="py-2.5 text-center text-slate-500 text-[11px]">
                  {lang === 'ru' ? 'Сохраняйте замеры на карте для быстрого доступа.' : 'Save map measurements here.'}
                </div>
              ) : (
                <div className="space-y-1.5 max-h-[260px] overflow-y-auto pr-1 font-mono">
                  {targets.map((t, idx) => (
                    <div
                      key={t.id}
                      onClick={() => {
                        setSelectedTargetId(t.id);
                        onSetDistance(t.distance);
                        if (isSniperGame) {
                          onSetAzimuth(t.azimuth);
                        }
                        const sx = Number(t.start_pos_x);
                        const sy = Number(t.start_pos_y);
                        const tx = Number(t.target_pos_x);
                        const ty = Number(t.target_pos_y);
                        if (
                          Number.isFinite(sx) &&
                          Number.isFinite(sy) &&
                          Number.isFinite(tx) &&
                          Number.isFinite(ty) &&
                          (sx > 0 || sy > 0) &&
                          (tx > 0 || ty > 0)
                        ) {
                          onChangeMapState((prev) => ({
                            ...prev,
                            pointA: { x: sx, y: sy },
                            pointB: { x: tx, y: ty },
                          }));
                        } else if ((pointA || shooterPos) && scalePxPerKm) {
                          const basePt = pointA || shooterPos!;
                          const rad = ((t.azimuth + azimuthOffset) * Math.PI) / 180;
                          const distPx = (t.distance / 1000) * scalePxPerKm;
                          onChangeMapState((prev) => ({
                            ...prev,
                            pointA: basePt,
                            pointB: {
                              x: basePt.x + distPx * Math.sin(rad),
                              y: basePt.y - distPx * Math.cos(rad),
                            },
                          }));
                        }
                        showNotification(
                          isSniperGame
                            ? lang === 'ru'
                              ? `Цель #${t.num || idx + 1} загружена в калькулятор!`
                              : `Target loaded!`
                            : lang === 'ru'
                            ? `Отрезок #${t.num || idx + 1}: ${t.distance} м`
                            : `Segment #${t.num || idx + 1}: ${t.distance} m`
                        );
                      }}
                      className={`p-2 border rounded cursor-pointer transition-colors flex items-center justify-between text-[11px] ${
                        selectedTargetId === t.id
                          ? 'bg-blue-950/60 border-blue-500 text-white'
                          : 'bg-[#16181f] border-[#2c303d] text-slate-300 hover:bg-[#202432] hover:border-slate-500'
                      }`}
                    >
                      <div className="truncate pr-2">
                        <span className="font-bold text-blue-400 mr-1">
                          {isSniperGame ? `T${t.num || idx + 1}:` : `#${t.num || idx + 1}:`}
                        </span>
                        <span>{t.name}</span>
                        {isSniperGame ? (
                          <div className="text-[10px] text-slate-400 mt-0.5">
                            {t.distance}м / {t.azimuth}° • <span className="text-emerald-400">{t.hud_y}</span>
                          </div>
                        ) : (
                          <div className="text-[10px] text-blue-400 font-bold mt-0.5">
                            {lang === 'ru' ? 'Дистанция:' : 'Distance:'} {t.distance} м
                          </div>
                        )}
                      </div>
                      {onDeleteTarget && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteTarget(t.id);
                          }}
                          className="text-slate-500 hover:text-rose-400 p-1 cursor-pointer"
                          title={lang === 'ru' ? 'Удалить' : 'Delete'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* =================================================================== */}
      {/* RIGHT COLUMN (7 Cols): Tools Toolbar & Interactive Tactical Map      */}
      {/* =================================================================== */}
      <div className="lg:col-span-7 space-y-3">
        <div className="bg-[#191b22] border border-[#2c303d] rounded-lg p-2.5 space-y-2">
          <div className="bg-[#16181f] border border-[#2c303d] rounded p-2 flex flex-wrap items-center justify-between gap-2 text-xs font-mono">
            {toolButtonsGroup}
            <span className="text-[10px] text-slate-500 hidden xl:inline">
              {lang === 'ru' ? 'Зажмите метку для перетаскивания' : 'Hold & drag markers'}
            </span>
          </div>
          {mapCanvasBlock}
        </div>
      </div>
    </div>
  );
};
