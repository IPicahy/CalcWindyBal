import React, { useState, useEffect } from 'react';
import {
  CommunityMap,
  CommunityMission,
  CommunityWeapon,
  CommunityComment,
  DeletedArchiveItem,
  ModerationQueueResponse,
  ModerationStatus,
  User,
  canModerateCommunity,
  isAdminUser,
} from '../../types/community';
import { Language, TargetLog } from '../../types/ballistics';
import {
  fetchCommunityMaps,
  fetchCommunityMissions,
  fetchCommunityWeapons,
  publishCommunityMap,
  publishCommunityMission,
  publishCommunityWeapon,
  updateCommunityMap,
  updateCommunityMission,
  updateCommunityWeapon,
  likeCommunityMap,
  likeCommunityMission,
  likeCommunityWeapon,
  deleteCommunityMap,
  deleteCommunityMission,
  deleteCommunityWeapon,
  incrementItemDownload,
  fetchItemComments,
  postItemComment,
  deleteItemComment,
  fetchModerationQueue,
  moderateCommunityItem,
  fetchDeletedArchive,
  restoreDeletedArchive,
  purgeExpiredDeletedArchive,
} from '../../services/api';
import { ARMA_MAP_PRESETS } from '../../engine/mapPresets';
import { sanitizeImageUrl } from '../../utils/security';
import { NumberInput } from '../NumberInput';
import {
  Search,
  MapPin,
  Crosshair,
  Heart,
  Upload,
  Plus,
  Share2,
  Check,
  Trash2,
  Download,
  X,
  Edit3,
  MessageSquare,
  Send,
  Database,
  User as UserIcon,
  Layers,
  Sliders,
  ShieldCheck,
  RotateCcw,
  Clock,
  AlertTriangle,
  Ban,
} from 'lucide-react';

interface Props {
  currentUser: User | null;
  onOpenAuth: () => void;
  targets: TargetLog[];
  onLoadTargets: (targets: TargetLog[]) => void;
  onLoadCustomMap: (mapSrc: string, scalePxPerKm: number, mapName: string) => void;
  onSwitchTab: (tab: string) => void;
  lang: Language;
  onImportWeaponProfile?: (weapon: any) => void;
  existingRifles?: any[];
}

function resolveMissionMapPreset(mapPresetId?: string, mapName?: string) {
  const pid = (mapPresetId || '').toLowerCase();
  const mname = (mapName || '').toLowerCase();
  const found = ARMA_MAP_PRESETS.find(
    (p) =>
      p.id !== 'custom' &&
      (p.id === pid ||
        mname.includes(p.id) ||
        p.nameRu.toLowerCase().includes(mname) ||
        p.nameEn.toLowerCase().includes(mname))
  );
  if (found) return found;
  if (mname.includes('черно') || mname.includes('cherno')) {
    return ARMA_MAP_PRESETS.find((p) => p.id === 'chernarus') || ARMA_MAP_PRESETS[0];
  }
  if (mname.includes('ливон') || mname.includes('livon')) {
    return ARMA_MAP_PRESETS.find((p) => p.id === 'livonia') || ARMA_MAP_PRESETS[0];
  }
  if (mname.includes('городок') || mname.includes('gorodok')) {
    return ARMA_MAP_PRESETS.find((p) => p.id === 'gorodok') || ARMA_MAP_PRESETS[0];
  }
  if (mname.includes('фаллудж') || mname.includes('fallujah')) {
    return ARMA_MAP_PRESETS.find((p) => p.id === 'fallujah') || ARMA_MAP_PRESETS[0];
  }
  if (mname.includes('стратис') || mname.includes('stratis')) {
    return ARMA_MAP_PRESETS.find((p) => p.id === 'stratis') || ARMA_MAP_PRESETS[0];
  }
  if (mname.includes('алтис') || mname.includes('altis')) {
    return ARMA_MAP_PRESETS.find((p) => p.id === 'altis') || ARMA_MAP_PRESETS[0];
  }
  if (mname.includes('арланд') || mname.includes('arland')) {
    return ARMA_MAP_PRESETS.find((p) => p.id === 'arland') || ARMA_MAP_PRESETS[0];
  }
  return ARMA_MAP_PRESETS[0];
}

function isFiniteNum(v: unknown): boolean {
  return v !== undefined && v !== null && String(v).trim() !== '' && Number.isFinite(Number(v));
}

interface BBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

function overlapArea(a: BBox, b: BBox): number {
  const ox = Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x));
  const oy = Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return ox * oy;
}

function placeBoxAvoidOverlap(
  candidates: BBox[],
  occupied: BBox[],
  bounds: { minX: number; minY: number; maxX: number; maxY: number }
): BBox {
  let best = candidates[0];
  let bestScore = Infinity;

  for (const raw of candidates) {
    const clamped: BBox = {
      x: Math.max(bounds.minX, Math.min(bounds.maxX - raw.w, raw.x)),
      y: Math.max(bounds.minY, Math.min(bounds.maxY - raw.h, raw.y)),
      w: raw.w,
      h: raw.h,
    };
    const clipPenalty = (Math.abs(clamped.x - raw.x) + Math.abs(clamped.y - raw.y)) * 12;
    let inter = 0;
    for (const occ of occupied) {
      inter += overlapArea(clamped, occ);
    }
    const score = inter * 10 + clipPenalty;
    if (score < bestScore) {
      bestScore = score;
      best = clamped;
      if (score === 0) break;
    }
  }

  occupied.push(best);
  return best;
}

function truncateLabel(text: string, maxChars: number): string {
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…` : text;
}

const MissionPositionMapPreview: React.FC<{
  mapPresetId?: string;
  mapName?: string;
  targets: any[];
  isLarge?: boolean;
  lang: Language;
}> = ({ mapPresetId, mapName, targets = [], isLarge = false, lang }) => {
  const preset = resolveMissionMapPreset(mapPresetId, mapName);
  const isSniperMission = preset.gameTag === 'Arma Reforger' || preset.gameTag === 'Arma 3';
  const vw = isLarge ? 720 : 450;
  const vh = isLarge ? 320 : 200;

  const imgW = preset.widthPx || 2048;
  const imgH = preset.heightPx || 2048;
  const pxPerKm = preset.scalePxPerKm || 320;
  const pxPerM = pxPerKm / 1000;

  // Fallback map center anchor only when a target does not carry pixel coordinates
  const fallbackAnchor = { x: imgW * 0.5, y: imgH * 0.5 };

  const vectors = targets.map((t, idx) => {
    const dist = Math.max(25, Number(t.distance) || 500);
    const az = Number(t.azimuth) || 0;
    const rad = (az * Math.PI) / 180;
    const hasStart = isFiniteNum(t.start_pos_x) && isFiniteNum(t.start_pos_y);
    const hasEnd = isFiniteNum(t.target_pos_x) && isFiniteNum(t.target_pos_y);

    const sxPx = hasStart ? Number(t.start_pos_x) : fallbackAnchor.x;
    const syPx = hasStart ? Number(t.start_pos_y) : fallbackAnchor.y;
    const txPx = hasEnd ? Number(t.target_pos_x) : sxPx + Math.sin(rad) * dist * pxPerM;
    const tyPx = hasEnd ? Number(t.target_pos_y) : syPx - Math.cos(rad) * dist * pxPerM;

    return {
      num: t.num || idx + 1,
      name: String(t.name || `T${idx + 1}`),
      distance: Math.round(dist),
      azimuth: Math.round(az * 10) / 10,
      hud_y: t.hud_y || '',
      sxPx,
      syPx,
      txPx,
      tyPx,
    };
  });

  // Deduplicate origins (if vectors share an observation/firing point within 8 map px)
  const originsPx: Array<{ x: number; y: number }> = [];
  for (const v of vectors) {
    if (!originsPx.some((o) => Math.hypot(o.x - v.sxPx, o.y - v.syPx) < 8)) {
      originsPx.push({ x: v.sxPx, y: v.syPx });
    }
  }
  if (originsPx.length === 0) {
    originsPx.push(fallbackAnchor);
  }

  // Frame camera around the true metric sector on the actual map texture
  const allX = vectors.length > 0 ? vectors.flatMap((v) => [v.sxPx, v.txPx]) : [fallbackAnchor.x];
  const allY = vectors.length > 0 ? vectors.flatMap((v) => [v.syPx, v.tyPx]) : [fallbackAnchor.y];
  const minX = Math.min(...allX);
  const maxX = Math.max(...allX);
  const minY = Math.min(...allY);
  const maxY = Math.max(...allY);

  const rawW = Math.max(1, maxX - minX);
  const rawH = Math.max(1, maxY - minY);
  const minTerrainSpanPx = pxPerM * (isLarge ? 1050 : 950);
  const desiredWorldW = Math.max(minTerrainSpanPx, rawW * (isLarge ? 1.55 : 1.65) + pxPerM * (isLarge ? 320 : 260));
  const desiredWorldH = Math.max(
    minTerrainSpanPx * (vh / vw),
    rawH * (isLarge ? 1.7 : 1.8) + pxPerM * (isLarge ? 300 : 240)
  );

  const minZoom = Math.min(vw / imgW, vh / imgH);
  const fitScale = Math.max(minZoom, Math.min(vw / desiredWorldW, vh / desiredWorldH));
  const viewW = vw / fitScale;
  const viewH = vh / fitScale;

  const centerPxX = (minX + maxX) / 2;
  const centerPxY = (minY + maxY) / 2;
  const viewLeft =
    viewW >= imgW
      ? (imgW - viewW) / 2
      : Math.max(0, Math.min(imgW - viewW, centerPxX - viewW / 2));
  const viewTop =
    viewH >= imgH
      ? (imgH - viewH) / 2
      : Math.max(0, Math.min(imgH - viewH, centerPxY - viewH / 2));

  const toSvgX = (ix: number) => (ix - viewLeft) * fitScale;
  const toSvgY = (iy: number) => (iy - viewTop) * fitScale;

  const svgOrigins = originsPx.map((o) => ({ x: toSvgX(o.x), y: toSvgY(o.y) }));
  const svgVectors = vectors.map((v) => ({
    ...v,
    sx: toSvgX(v.sxPx),
    sy: toSvgY(v.syPx),
    tx: toSvgX(v.txPx),
    ty: toSvgY(v.tyPx),
  }));

  // Calibrated real metric scale bar in bottom-right
  const svgPxPerMeter = fitScale * pxPerM;
  const scaleStepsM = [50, 100, 200, 250, 500, 1000, 2000];
  const targetMaxBarPx = isLarge ? 116 : 76;
  const chosenBarM =
    [...scaleStepsM].reverse().find((m) => m * svgPxPerMeter <= targetMaxBarPx && m * svgPxPerMeter >= 34) ||
    scaleStepsM.find((m) => m * svgPxPerMeter >= 30) ||
    200;
  const scaleBarPx = Math.max(28, Math.min(targetMaxBarPx + 14, chosenBarM * svgPxPerMeter));
  const scaleBarLabel = chosenBarM >= 1000 ? `${chosenBarM / 1000} км` : `${chosenBarM} м`;

  // Collision-aware placement of badges
  const labelBounds = { minX: 8, minY: 28, maxX: vw - 8, maxY: vh - 8 };
  const occupied: BBox[] = [
    { x: 4, y: 4, w: isLarge ? 168 : 140, h: 24 }, // Top-left overlay badge
    { x: vw - (isLarge ? 225 : 175), y: 4, w: isLarge ? 221 : 171, h: 24 }, // Top-right overlay badge
    { x: vw - scaleBarPx - 24, y: vh - 28, w: scaleBarPx + 20, h: 24 }, // Scale bar
  ];
  for (const o of svgOrigins) {
    occupied.push({ x: o.x - 10, y: o.y - 10, w: 20, h: 20 });
  }
  for (const v of svgVectors) {
    occupied.push({ x: v.tx - 10, y: v.ty - 10, w: 20, h: 20 });
  }

  // Average ray vector from primary origin to push the origin pill in the opposite hemisphere
  const primaryOrigin = svgOrigins[0];
  let avgDx = 0;
  let avgDy = 0;
  for (const v of svgVectors) {
    const len = Math.hypot(v.tx - v.sx, v.ty - v.sy) || 1;
    avgDx += (v.tx - v.sx) / len;
    avgDy += (v.ty - v.sy) / len;
  }
  const avgLen = Math.hypot(avgDx, avgDy) || 1;
  const oppX = -avgDx / avgLen;
  const oppY = -avgDy / avgLen;

  const originLabel = isSniperMission
    ? lang === 'ru'
      ? 'ОГНЕВАЯ ПОЗИЦИЯ'
      : 'FIRING POS'
    : lang === 'ru'
    ? 'ТОЧКА ЗАМЕРА'
    : 'ORIGIN';
  const origW = isLarge ? originLabel.length * 6.0 + 16 : originLabel.length * 5.2 + 12;
  const origH = isLarge ? 17 : 14;
  const origBox = placeBoxAvoidOverlap(
    [
      {
        x: primaryOrigin.x + oppX * (origW * 0.55 + 14) - origW / 2,
        y: primaryOrigin.y + oppY * 22 - origH / 2,
        w: origW,
        h: origH,
      },
      { x: primaryOrigin.x - origW / 2, y: primaryOrigin.y + 13, w: origW, h: origH },
      { x: primaryOrigin.x - origW / 2, y: primaryOrigin.y - 13 - origH, w: origW, h: origH },
      { x: primaryOrigin.x + 14, y: primaryOrigin.y - origH / 2, w: origW, h: origH },
      { x: primaryOrigin.x - 14 - origW, y: primaryOrigin.y - origH / 2, w: origW, h: origH },
    ],
    occupied,
    labelBounds
  );

  // Target callouts + Distance pills
  const targetBoxes = svgVectors.map((v) => {
    const shortName = truncateLabel(v.name, isLarge ? 20 : 12);
    const calloutText = isLarge
      ? isSniperMission
        ? `T${v.num} · ${shortName} (${Math.round(v.azimuth)}°)`
        : `#${v.num} · ${shortName}`
      : isSniperMission
      ? `T${v.num} · ${v.distance}м`
      : `#${v.num} · ${v.distance}м`;
    const charW = isLarge ? 5.6 : 4.8;
    const cw = Math.max(isLarge ? 72 : 52, calloutText.length * charW + (isLarge ? 14 : 10));
    const ch = isLarge ? 16 : 13;

    const rLen = Math.hypot(v.tx - v.sx, v.ty - v.sy) || 1;
    const dirX = (v.tx - v.sx) / rLen;
    const dirY = (v.ty - v.sy) / rLen;

    const tipBox = placeBoxAvoidOverlap(
      [
        { x: v.tx + dirX * (cw * 0.45 + 12) - cw / 2, y: v.ty + dirY * 20 - ch / 2, w: cw, h: ch },
        { x: v.tx - cw / 2, y: v.ty - ch - 10, w: cw, h: ch },
        { x: v.tx - cw / 2, y: v.ty + 10, w: cw, h: ch },
        { x: v.tx + 12, y: v.ty - ch / 2, w: cw, h: ch },
        { x: v.tx - cw - 12, y: v.ty - ch / 2, w: cw, h: ch },
        { x: v.tx + 8, y: v.ty - ch - 8, w: cw, h: ch },
        { x: v.tx - cw - 8, y: v.ty + 8, w: cw, h: ch },
      ],
      occupied,
      labelBounds
    );

    let distBox: BBox | null = null;
    const distText = `${v.distance} м`;
    if (isLarge) {
      const dw = Math.max(46, distText.length * 6.0 + 12);
      const dh = 15;
      const perpX = -dirY;
      const perpY = dirX;
      const fractions = [0.5, 0.38, 0.64];
      const candidates: BBox[] = [];
      for (const frac of fractions) {
        const bx = v.sx + (v.tx - v.sx) * frac;
        const by = v.sy + (v.ty - v.sy) * frac;
        candidates.push({ x: bx - dw / 2, y: by - dh / 2, w: dw, h: dh });
        candidates.push({ x: bx + perpX * 16 - dw / 2, y: by + perpY * 16 - dh / 2, w: dw, h: dh });
        candidates.push({ x: bx - perpX * 16 - dw / 2, y: by - perpY * 16 - dh / 2, w: dw, h: dh });
      }
      distBox = placeBoxAvoidOverlap(candidates, occupied, labelBounds);
    }

    return { v, calloutText, tipBox, distText, distBox };
  });

  const strokeAccent = isSniperMission ? '#38bdf8' : '#60a5fa';
  const markerFill = isSniperMission ? '#0ea5e9' : '#2563eb';
  const imgTransform = `translate(${(-viewLeft * fitScale).toFixed(2)}, ${(-viewTop * fitScale).toFixed(
    2
  )}) scale(${fitScale.toFixed(6)})`;

  return (
    <div
      className={`w-full aspect-[9/4] ${
        isLarge ? 'max-h-[340px]' : ''
      } bg-[#0b0e14] relative overflow-hidden select-none border-b border-[#2c303d]`}
    >
      {/* Unified SVG Canvas: Zoomed True-Scale Real Map + Tactical Overlay */}
      <svg
        viewBox={`0 0 ${vw} ${vh}`}
        preserveAspectRatio="xMidYMid meet"
        className="w-full h-full block transition-transform duration-300 group-hover:scale-[1.03]"
      >
        <g transform={imgTransform}>
          <image href={preset.src} x={0} y={0} width={imgW} height={imgH} preserveAspectRatio="none" />
        </g>

        {/* Subtle cartographic vignette for tactical readability */}
        <rect width={vw} height={vh} fill="rgba(10, 14, 22, 0.22)" pointerEvents="none" />

        {/* Firing Lines / Range Segments */}
        {svgVectors.map((v, i) => (
          <g key={`ray_${i}`}>
            <line
              x1={v.sx}
              y1={v.sy}
              x2={v.tx}
              y2={v.ty}
              stroke="rgba(9, 13, 22, 0.78)"
              strokeWidth={isLarge ? 3.2 : 2.6}
              strokeLinecap="round"
            />
            <line
              x1={v.sx}
              y1={v.sy}
              x2={v.tx}
              y2={v.ty}
              stroke={strokeAccent}
              strokeWidth={isLarge ? 1.5 : 1.25}
              strokeDasharray={isSniperMission ? undefined : '5 3.5'}
              strokeLinecap="round"
            />
          </g>
        ))}

        {/* Target Markers & Collision-Free Callouts */}
        {targetBoxes.map(({ v, calloutText, tipBox, distText, distBox }, i) => (
          <g key={`tgt_${i}`}>
            {/* Distance Badge on Line (Modal View) */}
            {distBox && (
              <g>
                <rect
                  x={distBox.x}
                  y={distBox.y}
                  width={distBox.w}
                  height={distBox.h}
                  rx="2"
                  fill="rgba(11, 15, 23, 0.9)"
                  stroke={markerFill}
                  strokeWidth="1"
                />
                <text
                  x={distBox.x + distBox.w / 2}
                  y={distBox.y + distBox.h / 2 + 0.5}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  fill="#f8fafc"
                  fontSize="9"
                  fontWeight="bold"
                  fontFamily="ui-monospace, monospace"
                >
                  {distText}
                </text>
              </g>
            )}

            {/* Target Crosshair Pin */}
            <circle
              cx={v.tx}
              cy={v.ty}
              r={isLarge ? 6 : 4.5}
              fill="rgba(11, 15, 23, 0.72)"
              stroke={strokeAccent}
              strokeWidth="1.2"
            />
            <circle cx={v.tx} cy={v.ty} r={isLarge ? 2.2 : 1.7} fill="#ffffff" />
            {isSniperMission && (
              <g stroke={strokeAccent} strokeWidth="1" strokeOpacity="0.9">
                <line x1={v.tx - (isLarge ? 9 : 7)} y1={v.ty} x2={v.tx - (isLarge ? 4 : 3)} y2={v.ty} />
                <line x1={v.tx + (isLarge ? 4 : 3)} y1={v.ty} x2={v.tx + (isLarge ? 9 : 7)} y2={v.ty} />
                <line x1={v.tx} y1={v.ty - (isLarge ? 9 : 7)} x2={v.tx} y2={v.ty - (isLarge ? 4 : 3)} />
                <line x1={v.tx} y1={v.ty + (isLarge ? 4 : 3)} x2={v.tx} y2={v.ty + (isLarge ? 9 : 7)} />
              </g>
            )}

            {/* Target Label */}
            <rect
              x={tipBox.x}
              y={tipBox.y}
              width={tipBox.w}
              height={tipBox.h}
              rx="2"
              fill="rgba(11, 15, 23, 0.92)"
              stroke="#475569"
              strokeWidth="0.9"
            />
            <text
              x={tipBox.x + tipBox.w / 2}
              y={tipBox.y + tipBox.h / 2 + 0.5}
              textAnchor="middle"
              dominantBaseline="middle"
              fill="#e2e8f0"
              fontSize={isLarge ? 8.8 : 7.6}
              fontWeight="bold"
              fontFamily="ui-monospace, monospace"
            >
              {calloutText}
            </text>
          </g>
        ))}

        {/* Origin Marker(s) & Pill */}
        {svgOrigins.map((o, idx) => (
          <g key={`orig_${idx}`}>
            <circle
              cx={o.x}
              cy={o.y}
              r={isLarge ? 8.5 : 6.5}
              fill="rgba(11, 15, 23, 0.55)"
              stroke={isSniperMission ? '#10b981' : '#38bdf8'}
              strokeWidth="1.2"
              strokeDasharray="3 2"
            />
            <circle
              cx={o.x}
              cy={o.y}
              r={isLarge ? 3.5 : 2.8}
              fill={isSniperMission ? '#10b981' : '#38bdf8'}
              stroke="#ffffff"
              strokeWidth="1"
            />
          </g>
        ))}
        <g>
          <rect
            x={origBox.x}
            y={origBox.y}
            width={origBox.w}
            height={origBox.h}
            rx="2"
            fill="rgba(11, 15, 23, 0.92)"
            stroke={isSniperMission ? '#10b981' : '#38bdf8'}
            strokeWidth="1"
          />
          <text
            x={origBox.x + origBox.w / 2}
            y={origBox.y + origBox.h / 2 + 0.5}
            textAnchor="middle"
            dominantBaseline="middle"
            fill={isSniperMission ? '#34d399' : '#38bdf8'}
            fontSize={isLarge ? 8.5 : 7.2}
            fontWeight="bold"
            fontFamily="ui-monospace, monospace"
          >
            {originLabel}
          </text>
        </g>

        {/* True Metric Linear Scale Bar */}
        <g transform={`translate(${vw - scaleBarPx - 14}, ${vh - 16})`}>
          <rect
            x="-6"
            y="-10"
            width={scaleBarPx + 12}
            height="19"
            rx="2"
            fill="rgba(11, 15, 23, 0.85)"
            stroke="#334155"
            strokeWidth="0.8"
          />
          <line x1="0" y1="3" x2={scaleBarPx} y2="3" stroke="#e2e8f0" strokeWidth="1.5" />
          <line x1="0" y1="-1" x2="0" y2="5" stroke="#e2e8f0" strokeWidth="1.5" />
          <line x1={scaleBarPx / 2} y1="1" x2={scaleBarPx / 2} y2="5" stroke="#94a3b8" strokeWidth="1" />
          <line x1={scaleBarPx} y1="-1" x2={scaleBarPx} y2="5" stroke="#e2e8f0" strokeWidth="1.5" />
          <text
            x={scaleBarPx / 2}
            y="-4"
            textAnchor="middle"
            fill="#cbd5e1"
            fontSize="8"
            fontWeight="bold"
            fontFamily="ui-monospace, monospace"
          >
            {scaleBarLabel}
          </text>
        </g>
      </svg>

      {/* Top Overlay Badges */}
      <div className="absolute top-2 left-2 flex items-center gap-1 pointer-events-none">
        <span
          className={`bg-[#0f131b]/90 border px-2 py-0.5 text-[10px] font-mono font-bold uppercase ${
            isSniperMission
              ? 'border-emerald-500/60 text-emerald-400'
              : 'border-blue-500/60 text-blue-400'
          }`}
        >
          {isSniperMission
            ? lang === 'ru'
              ? 'СНАЙПЕРСКАЯ ПОЗИЦИЯ'
              : 'SNIPER POSITION'
            : lang === 'ru'
            ? 'ЗАМЕР ДИСТАНЦИИ'
            : 'DISTANCE MEASURE'}
        </span>
      </div>
      <div className="absolute top-2 right-2 bg-[#0f131b]/90 border border-[#2c303d] px-2 py-0.5 text-[10px] font-mono text-slate-200 font-bold pointer-events-none">
        {mapName || preset.gameTag} • {targets.length}{' '}
        {isSniperMission ? (lang === 'ru' ? 'целей' : 'tgts') : lang === 'ru' ? 'отрезков' : 'segs'}
      </div>
    </div>
  );
};

export const CommunityTab: React.FC<Props> = ({
  currentUser,
  onOpenAuth,
  targets,
  onLoadTargets,
  onLoadCustomMap,
  onSwitchTab,
  lang,
  onImportWeaponProfile,
}) => {
  const [filterType, setFilterType] = useState<'all' | 'maps' | 'missions' | 'weapons' | 'mine' | 'moderation' | 'trash'>('all');
  const [selectedTag, setSelectedTag] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'popular' | 'downloads'>('newest');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const [maps, setMaps] = useState<CommunityMap[]>([]);
  const [missions, setMissions] = useState<CommunityMission[]>([]);
  const [weapons, setWeapons] = useState<CommunityWeapon[]>([]);
  const [modQueue, setModQueue] = useState<ModerationQueueResponse | null>(null);
  const [trashItems, setTrashItems] = useState<DeletedArchiveItem[]>([]);
  const [modNotes, setModNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState<boolean>(true);

  // Inspection & Creator Edit Modal State
  const [inspectItem, setInspectItem] = useState<{
    type: 'map' | 'mission' | 'weapon';
    data: any;
  } | null>(null);
  const [isEditingItem, setIsEditingItem] = useState<boolean>(false);
  const [editForm, setEditForm] = useState<any>({});
  const [savingEdit, setSavingEdit] = useState<boolean>(false);

  // Comments inside Inspection Modal
  const [comments, setComments] = useState<CommunityComment[]>([]);
  const [newCommentText, setNewCommentText] = useState<string>('');
  const [postingComment, setPostingComment] = useState<boolean>(false);

  // Publish Modals
  const [isMapModalOpen, setIsMapModalOpen] = useState<boolean>(false);
  const [isMissionModalOpen, setIsMissionModalOpen] = useState<boolean>(false);
  const [isWeaponModalOpen, setIsWeaponModalOpen] = useState<boolean>(false);
  const [notification, setNotification] = useState<string | null>(null);

  // New Map Form State
  const [newMapTitle, setNewMapTitle] = useState('');
  const [newMapDesc, setNewMapDesc] = useState('');
  const [newMapImage, setNewMapImage] = useState<string | null>(null);
  const [newMapScale, setNewMapScale] = useState<number>(320);
  const [newMapGridSize, setNewMapGridSize] = useState<number>(1000);
  const [newMapTag, setNewMapTag] = useState<string>('Arma Reforger');

  // New Mission Form State
  const [newMissionTitle, setNewMissionTitle] = useState('');
  const [newMissionDesc, setNewMissionDesc] = useState('');
  const [newMissionMap, setNewMissionMap] = useState('Everon (12.8 km)');

  // New Weapon Form State
  const [newWeaponTitle, setNewWeaponTitle] = useState('');
  const [newWeaponDesc, setNewWeaponDesc] = useState('');
  const [newWeaponTag, setNewWeaponTag] = useState<string>('Arma Reforger');
  const [newWeaponType, setNewWeaponType] = useState<'rifle' | 'mortar'>('rifle');
  const [newWeaponCaliber, setNewWeaponCaliber] = useState('.308 Winchester');
  const [newWeaponV0, setNewWeaponV0] = useState<number>(800);
  const [newWeaponKDrag, setNewWeaponKDrag] = useState<number>(0.00038);
  const [newWeaponBulletWeight, setNewWeaponBulletWeight] = useState<number>(11.3);

  // Load Data
  const loadCommunityData = async () => {
    setLoading(true);
    try {
      const [fetchedMaps, fetchedMissions, fetchedWeapons] = await Promise.all([
        fetchCommunityMaps(searchQuery, selectedTag),
        fetchCommunityMissions(searchQuery),
        fetchCommunityWeapons(searchQuery, selectedTag),
      ]);
      setMaps(fetchedMaps);
      setMissions(fetchedMissions);
      setWeapons(fetchedWeapons);

      if (canModerateCommunity(currentUser)) {
        const [q, trash] = await Promise.all([
          fetchModerationQueue().catch(() => null),
          fetchDeletedArchive().catch(() => []),
        ]);
        if (q) setModQueue(q);
        setTrashItems(trash);
      } else {
        setModQueue(null);
        setTrashItems([]);
      }
    } catch (e) {
      console.warn('Failed to load community hub:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCommunityData();
  }, [selectedTag, currentUser?.id]);

  // Load comments when opening an item modal
  useEffect(() => {
    if (inspectItem?.data?.id) {
      fetchItemComments(inspectItem.data.id).then(setComments);
    } else {
      setComments([]);
    }
  }, [inspectItem?.data?.id]);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    loadCommunityData();
  };

  const showNotification = (msg: string) => {
    setNotification(msg);
    setTimeout(() => setNotification(null), 3500);
  };

  // Open Card Inspection Modal (optionally straight into Edit Mode)
  const openItemModal = (type: 'map' | 'mission' | 'weapon', data: any, startEditing = false) => {
    setInspectItem({ type, data });
    if (startEditing) {
      startEditMode(type, data);
    } else {
      setIsEditingItem(false);
    }
  };

  // Initialize Edit Form from item data
  const startEditMode = (type: 'map' | 'mission' | 'weapon', data: any) => {
    if (type === 'map') {
      setEditForm({
        title: data.title || '',
        description: data.description || '',
        imageUrl: data.image_url || '',
        scalePxPerKm: data.scale_px_per_km || 320,
        gridSizeM: data.grid_size_m || 1000,
        gameTag: data.game_tag || 'Arma Reforger',
      });
    } else if (type === 'weapon') {
      setEditForm({
        title: data.title || '',
        description: data.description || '',
        gameTag: data.game_tag || 'Arma Reforger',
        weaponType: data.weapon_type || 'rifle',
        caliber: data.caliber || '.308 Win',
        v0: data.v0 || 800,
        kDrag: data.k_drag || 0.00038,
        bulletWeight: data.bullet_weight || 11.3,
        windFactor: data.wind_factor || 0.045,
      });
    } else if (type === 'mission') {
      setEditForm({
        title: data.title || '',
        description: data.description || '',
        mapName: data.map_name || 'Everon (12.8 km)',
        mapPresetId: data.map_preset_id || 'everon',
        targets: Array.isArray(data.targets) ? data.targets.map((t: any) => ({ ...t })) : [],
      });
    }
    setIsEditingItem(true);
  };

  // Save Creator / Admin Edits
  const handleSaveItemEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectItem) return;
    setSavingEdit(true);
    try {
      const id = inspectItem.data.id;
      if (inspectItem.type === 'map') {
        const updated = await updateCommunityMap(id, editForm);
        setMaps((prev) => prev.map((m) => (m.id === id ? updated : m)));
        setInspectItem({ type: 'map', data: updated });
        showNotification(lang === 'ru' ? 'Карта успешно обновлена в БД!' : 'Map updated!');
      } else if (inspectItem.type === 'weapon') {
        const updated = await updateCommunityWeapon(id, editForm);
        setWeapons((prev) => prev.map((w) => (w.id === id ? updated : w)));
        setInspectItem({ type: 'weapon', data: updated });
        showNotification(lang === 'ru' ? 'Профиль оружия успешно обновлён в БД!' : 'Weapon updated!');
      } else if (inspectItem.type === 'mission') {
        const updated = await updateCommunityMission(id, editForm);
        setMissions((prev) => prev.map((m) => (m.id === id ? updated : m)));
        setInspectItem({ type: 'mission', data: updated });
        showNotification(lang === 'ru' ? 'Замеры и цели успешно обновлены в БД!' : 'Mission updated!');
      }
      setIsEditingItem(false);
    } catch (err: any) {
      showNotification(err.message || 'Ошибка сохранения');
    } finally {
      setSavingEdit(false);
    }
  };

  // Post a Comment
  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectItem || !newCommentText.trim()) return;
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    setPostingComment(true);
    try {
      const created = await postItemComment(inspectItem.data.id, inspectItem.type, newCommentText.trim());
      setComments((prev) => [...prev, created]);
      setNewCommentText('');
    } catch (err: any) {
      showNotification(err.message);
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await deleteItemComment(commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } catch (err: any) {
      showNotification(err.message);
    }
  };

  // Like handlers
  const handleLikeMap = async (id: string) => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    try {
      const res = await likeCommunityMap(id);
      setMaps((prev) => prev.map((m) => (m.id === id ? { ...m, likes_count: res.totalLikes } : m)));
      if (inspectItem?.type === 'map' && inspectItem.data.id === id) {
        setInspectItem({ ...inspectItem, data: { ...inspectItem.data, likes_count: res.totalLikes } });
      }
    } catch (e: any) {
      showNotification(e.message);
    }
  };

  const handleLikeMission = async (id: string) => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    try {
      const res = await likeCommunityMission(id);
      setMissions((prev) => prev.map((m) => (m.id === id ? { ...m, likes_count: res.totalLikes } : m)));
      if (inspectItem?.type === 'mission' && inspectItem.data.id === id) {
        setInspectItem({ ...inspectItem, data: { ...inspectItem.data, likes_count: res.totalLikes } });
      }
    } catch (e: any) {
      showNotification(e.message);
    }
  };

  const handleLikeWeapon = async (id: string) => {
    if (!currentUser) {
      onOpenAuth();
      return;
    }
    try {
      const res = await likeCommunityWeapon(id);
      setWeapons((prev) => prev.map((w) => (w.id === id ? { ...w, likes_count: res.totalLikes } : w)));
      if (inspectItem?.type === 'weapon' && inspectItem.data.id === id) {
        setInspectItem({ ...inspectItem, data: { ...inspectItem.data, likes_count: res.totalLikes } });
      }
    } catch (e: any) {
      showNotification(e.message);
    }
  };

  // Delete handlers (30-day soft delete to archive)
  const handleDeleteMap = async (id: string) => {
    try {
      await deleteCommunityMap(id);
      setMaps((prev) => prev.filter((m) => m.id !== id));
      if (inspectItem?.data?.id === id) setInspectItem(null);
      if (canModerateCommunity(currentUser)) {
        loadCommunityData();
      }
      showNotification(lang === 'ru' ? 'Карта перемещена в корзину (хранение 30 дн.)' : 'Moved to 30-day trash');
    } catch (e: any) {
      showNotification(e.message);
    }
  };

  const handleDeleteMission = async (id: string) => {
    try {
      await deleteCommunityMission(id);
      setMissions((prev) => prev.filter((m) => m.id !== id));
      if (inspectItem?.data?.id === id) setInspectItem(null);
      if (canModerateCommunity(currentUser)) {
        loadCommunityData();
      }
      showNotification(lang === 'ru' ? 'Замеры перемещены в корзину (хранение 30 дн.)' : 'Moved to 30-day trash');
    } catch (e: any) {
      showNotification(e.message);
    }
  };

  const handleDeleteWeapon = async (id: string) => {
    try {
      await deleteCommunityWeapon(id);
      setWeapons((prev) => prev.filter((w) => w.id !== id));
      if (inspectItem?.data?.id === id) setInspectItem(null);
      if (canModerateCommunity(currentUser)) {
        loadCommunityData();
      }
      showNotification(lang === 'ru' ? 'Профиль оружия перемещён в корзину (30 дн.)' : 'Moved to 30-day trash');
    } catch (e: any) {
      showNotification(e.message);
    }
  };

  const handleModerate = async (itemType: 'map' | 'mission' | 'weapon', id: string, decision: 'approved' | 'rejected') => {
    try {
      const note = modNotes[id] || '';
      await moderateCommunityItem(itemType, id, decision, note);
      showNotification(
        decision === 'approved'
          ? lang === 'ru'
            ? 'Публикация одобрена и выложена в Хаб!'
            : 'Publication approved!'
          : lang === 'ru'
          ? 'Публикация отклонена'
          : 'Publication rejected'
      );
      await loadCommunityData();
    } catch (err: any) {
      showNotification(err.message);
    }
  };

  const handleRestoreFromTrash = async (archiveId: string) => {
    try {
      const res = await restoreDeletedArchive(archiveId);
      showNotification(
        lang === 'ru' ? `Восстановлено из корзины: "${res.title}"` : `Restored "${res.title}"`
      );
      await loadCommunityData();
    } catch (err: any) {
      showNotification(err.message);
    }
  };

  const handlePurgeExpiredTrash = async () => {
    try {
      const count = await purgeExpiredDeletedArchive();
      showNotification(
        lang === 'ru' ? `Удалено истёкших записей: ${count}` : `Purged expired records: ${count}`
      );
      await loadCommunityData();
    } catch (err: any) {
      showNotification(err.message);
    }
  };

  // Action: Open Map in MapMeasureTab
  const handleUseMap = (m: CommunityMap) => {
    const safeUrl = sanitizeImageUrl(m.image_url);
    if (!safeUrl) {
      showNotification(lang === 'ru' ? 'Недопустимый URL карты' : 'Invalid map URL');
      return;
    }
    incrementItemDownload('map', m.id);
    setMaps((prev) => prev.map((item) => (item.id === m.id ? { ...item, downloads_count: (item.downloads_count || 0) + 1 } : item)));
    onLoadCustomMap(safeUrl, m.scale_px_per_km, m.title);
    onSwitchTab('map');
    showNotification(lang === 'ru' ? `Карта "${m.title}" открыта в замере!` : 'Map loaded!');
  };

  // Action: Import Weapon into Calculator
  const handleUseWeapon = (w: CommunityWeapon) => {
    incrementItemDownload('weapon', w.id);
    setWeapons((prev) => prev.map((item) => (item.id === w.id ? { ...item, downloads_count: (item.downloads_count || 0) + 1 } : item)));
    if (onImportWeaponProfile) {
      onImportWeaponProfile(w);
    }
    onSwitchTab(w.weapon_type === 'mortar' ? 'mortar' : 'sniper');
    showNotification(lang === 'ru' ? `Профиль "${w.title}" добавлен в ваш калькулятор!` : 'Profile imported!');
  };

  // Action: Load Mission Targets & Matching Map into MapMeasureTab
  const handleUseMission = (mission: CommunityMission) => {
    incrementItemDownload('mission', mission.id);
    setMissions((prev) => prev.map((item) => (item.id === mission.id ? { ...item, downloads_count: (item.downloads_count || 0) + 1 } : item)));

    // Find matching preset map so targets appear on the right terrain!
    const preset = ARMA_MAP_PRESETS.find(
      (p) =>
        p.id === mission.map_preset_id ||
        mission.map_name.toLowerCase().includes(p.id.toLowerCase())
    );
    if (preset && preset.src) {
      onLoadCustomMap(preset.src, preset.scalePxPerKm, preset.nameRu);
    }

    onLoadTargets(mission.targets);
    onSwitchTab('map');
    showNotification(
      lang === 'ru'
        ? `Загружено ${mission.targets.length} целей на карту "${mission.map_name}"!`
        : 'Targets loaded!'
    );
  };

  // Image Upload Helper
  const handleMapFileChange = (e: React.ChangeEvent<HTMLInputElement>, isEdit = false) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const dataUrl = ev.target?.result as string;
      if (isEdit) {
        setEditForm((prev: any) => ({ ...prev, imageUrl: dataUrl }));
      } else {
        setNewMapImage(dataUrl);
      }
    };
    reader.readAsDataURL(file);
  };

  // Publish New Map
  const handlePublishMap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMapTitle || !newMapImage) return;
    try {
      const created = await publishCommunityMap({
        title: newMapTitle,
        description: newMapDesc,
        imageUrl: newMapImage,
        scalePxPerKm: newMapScale,
        gridSizeM: newMapGridSize,
        gameTag: newMapTag,
      });
      setMaps((prev) => [created, ...prev]);
      setIsMapModalOpen(false);
      setNewMapTitle('');
      setNewMapDesc('');
      setNewMapImage(null);
      showNotification(
        created.moderation_status === 'pending'
          ? lang === 'ru'
            ? 'Карта отправлена на модерацию! Появится в Хабе после одобрения.'
            : 'Map submitted for moderation review!'
          : lang === 'ru'
          ? 'Карта опубликована в Мастерской!'
          : 'Map published!'
      );
    } catch (err: any) {
      showNotification(err.message);
    }
  };

  // Publish New Mission
  const handlePublishMission = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMissionTitle) return;
    const finalTargets: TargetLog[] =
      targets.length > 0
        ? targets
        : [
            {
              id: crypto.randomUUID(),
              num: 1,
              name: 'Ориентир #1 (КПП)',
              distance: 650,
              azimuth: 145,
              delta_h: 0,
              cant: 0,
              target_pos_x: '0',
              target_pos_y: '0',
              weapon: 'M24 SWS (.308 Win)',
              time_of_flight: 0.92,
              hud_y: '4.5 MIL',
              hud_x: '0.4 MIL',
              description: 'Пристрелянная позиция',
              summary_text: '650м / 145°',
              compact_payload: '650m_145d',
              timestamp: new Date().toISOString(),
            },
          ];

    const presetId = newMissionMap.toLowerCase().includes('arland')
      ? 'arland'
      : newMissionMap.toLowerCase().includes('cherna')
      ? 'chernarus'
      : newMissionMap.toLowerCase().includes('livonia')
      ? 'livonia'
      : newMissionMap.toLowerCase().includes('gorodok')
      ? 'gorodok'
      : newMissionMap.toLowerCase().includes('altis')
      ? 'altis'
      : newMissionMap.toLowerCase().includes('stratis')
      ? 'stratis'
      : 'everon';

    try {
      const created = await publishCommunityMission({
        title: newMissionTitle,
        description: newMissionDesc,
        mapName: newMissionMap,
        mapPresetId: presetId,
        targets: finalTargets,
      });
      setMissions((prev) => [created, ...prev]);
      setIsMissionModalOpen(false);
      setNewMissionTitle('');
      setNewMissionDesc('');
      showNotification(
        created.moderation_status === 'pending'
          ? lang === 'ru'
            ? 'Замеры отправлены на модерацию! Станут видны всем после одобрения.'
            : 'Mission submitted for moderation!'
          : lang === 'ru'
          ? 'Пакет замеров опубликован в Мастерской!'
          : 'Mission published!'
      );
    } catch (err: any) {
      showNotification(err.message);
    }
  };

  // Publish New Weapon
  const handlePublishWeapon = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWeaponTitle) return;
    try {
      const created = await publishCommunityWeapon({
        title: newWeaponTitle,
        description: newWeaponDesc,
        gameTag: newWeaponTag,
        weaponType: newWeaponType,
        caliber: newWeaponCaliber,
        v0: newWeaponV0,
        kDrag: newWeaponKDrag,
        bulletWeight: newWeaponBulletWeight,
      });
      setWeapons((prev) => [created, ...prev]);
      setIsWeaponModalOpen(false);
      setNewWeaponTitle('');
      setNewWeaponDesc('');
      showNotification(
        created.moderation_status === 'pending'
          ? lang === 'ru'
            ? 'Профиль отправлен на модерацию! Появится в каталоге после одобрения.'
            : 'Weapon submitted for moderation!'
          : lang === 'ru'
          ? 'Профиль оружия опубликован в Мастерской!'
          : 'Weapon published!'
      );
    } catch (err: any) {
      showNotification(err.message);
    }
  };

  // Apply filter ("mine" vs category) & sorting
  const sortItems = <T extends { created_at: string; likes_count: number; downloads_count?: number }>(list: T[]): T[] => {
    const copy = [...list];
    if (sortBy === 'popular') {
      return copy.sort((a, b) => (b.likes_count || 0) - (a.likes_count || 0));
    }
    if (sortBy === 'downloads') {
      return copy.sort((a, b) => (b.downloads_count || 0) - (a.downloads_count || 0));
    }
    return copy.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  };

  const isApprovedItem = (status?: ModerationStatus) => !status || status === 'approved';

  const displayedMaps = sortItems(
    maps.filter((m) =>
      filterType === 'mine' ? Boolean(currentUser && m.user_id === currentUser.id) : isApprovedItem(m.moderation_status)
    )
  );
  const displayedWeapons = sortItems(
    weapons.filter((w) =>
      filterType === 'mine' ? Boolean(currentUser && w.user_id === currentUser.id) : isApprovedItem(w.moderation_status)
    )
  );
  const displayedMissions = sortItems(
    missions.filter((m) =>
      filterType === 'mine' ? Boolean(currentUser && m.user_id === currentUser.id) : isApprovedItem(m.moderation_status)
    )
  );

  const renderModStatusBadge = (status?: ModerationStatus, note?: string) => {
    if (!status || status === 'approved') return null;
    if (status === 'pending') {
      return (
        <span
          className="bg-amber-950/90 border border-amber-500/70 text-amber-300 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase flex items-center gap-1"
          title={lang === 'ru' ? 'Ожидает проверки модератором' : 'Pending moderation review'}
        >
          <Clock className="w-2.5 h-2.5" />
          {lang === 'ru' ? 'НА МОДЕРАЦИИ' : 'PENDING'}
        </span>
      );
    }
    return (
      <span
        className="bg-rose-950/90 border border-rose-500/70 text-rose-300 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase flex items-center gap-1"
        title={note || (lang === 'ru' ? 'Отклонено модератором' : 'Rejected')}
      >
        <Ban className="w-2.5 h-2.5" />
        {lang === 'ru' ? 'ОТКЛОНЕНО' : 'REJECTED'}
      </span>
    );
  };

  const canModify = (itemUserId: string) =>
    Boolean(currentUser && (currentUser.id === itemUserId || canModerateCommunity(currentUser)));

  return (
    <div className="space-y-4 p-2.5 sm:p-4 select-none">
      {/* Notification Toast */}
      {notification && (
        <div className="fixed bottom-5 right-5 z-50 bg-blue-950/95 border border-blue-500 text-blue-100 px-4 py-2.5 text-xs font-mono shadow-xl flex items-center gap-2">
          <Check className="w-4 h-4 text-blue-400" />
          <span>{notification}</span>
        </div>
      )}

      {/* Top Workshop Banner & Publish Toolbar */}
      <div className="bg-[#191b22] border border-[#2c303d] p-4 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 mb-1">
            <span className="text-[10px] font-mono uppercase tracking-widest text-blue-400 font-bold">
              {lang === 'ru' ? 'СООБЩЕСТВО И ОБМЕН ФАЙЛАМИ' : 'COMMUNITY WORKSHOP'}
            </span>
            {canModerateCommunity(currentUser) && (
              <span
                className={`text-[10px] font-mono uppercase tracking-wider font-bold px-2 py-0.5 border ${
                  isAdminUser(currentUser)
                    ? 'bg-amber-950/60 border-amber-500/70 text-amber-300'
                    : 'bg-emerald-950/60 border-emerald-500/70 text-emerald-300'
                }`}
              >
                {isAdminUser(currentUser)
                  ? lang === 'ru'
                    ? 'РЕЖИМ АДМИНА'
                    : 'ADMIN ACCESS'
                  : lang === 'ru'
                  ? 'РЕЖИМ МОДЕРАЦИИ'
                  : 'MODERATION MODE'}
              </span>
            )}
          </div>
          <h2 className="text-base font-bold font-mono text-slate-100">
            {lang === 'ru'
              ? 'Карты локаций, пристрелянные позиции и баллистические профили оружия'
              : 'Community Maps, Target Coordinates & Ballistic Weapon Profiles'}
          </h2>
          <p className="text-xs font-mono text-slate-400 mt-0.5">
            {lang === 'ru'
              ? 'Нажмите на любую карточку, чтобы открыть полное описание, таблицу пристрелки или отредактировать свою публикацию.'
              : 'Click any card to inspect full tactical specs, target tables, comments, or edit your own workshop item.'}
          </p>
        </div>

        {/* Publish & Account Buttons */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          <button
            onClick={() => (currentUser ? setIsMapModalOpen(true) : onOpenAuth())}
            className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{lang === 'ru' ? '+ Карту' : '+ Map'}</span>
          </button>

          <button
            onClick={() => (currentUser ? setIsWeaponModalOpen(true) : onOpenAuth())}
            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors"
          >
            <Share2 className="w-3.5 h-3.5" />
            <span>{lang === 'ru' ? '+ Оружие' : '+ Weapon'}</span>
          </button>

          <button
            onClick={() => (currentUser ? setIsMissionModalOpen(true) : onOpenAuth())}
            className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>
              {lang === 'ru' ? `+ Замеры (${targets.length})` : `+ Targets (${targets.length})`}
            </span>
          </button>

          <button
            onClick={onOpenAuth}
            className="px-3 py-1.5 bg-[#14161d] hover:bg-[#222634] border border-[#2c303d] text-slate-200 font-bold uppercase tracking-wider flex items-center gap-1.5 transition-colors"
          >
            <UserIcon className="w-3.5 h-3.5 text-blue-400" />
            <span>
              {currentUser
                ? `${currentUser.clan_tag ? `[${currentUser.clan_tag}] ` : ''}${currentUser.username}`
                : lang === 'ru'
                ? 'Вход / Кабинет'
                : 'Account'}
            </span>
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-[#191b22] border border-[#2c303d] p-3 flex flex-wrap items-center justify-between gap-3 font-mono text-xs">
        {/* Category Switch */}
        <div className="flex flex-wrap bg-[#14161d] border border-[#2c303d] p-0.5">
          <button
            onClick={() => setFilterType('all')}
            className={`px-3 py-1 font-bold uppercase transition-colors ${
              filterType === 'all' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {lang === 'ru' ? 'Все' : 'All'}
          </button>
          <button
            onClick={() => setFilterType('maps')}
            className={`px-3 py-1 font-bold uppercase transition-colors ${
              filterType === 'maps' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {lang === 'ru' ? `Карты (${maps.length})` : `Maps (${maps.length})`}
          </button>
          <button
            onClick={() => setFilterType('weapons')}
            className={`px-3 py-1 font-bold uppercase transition-colors ${
              filterType === 'weapons' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {lang === 'ru' ? `Оружие (${weapons.length})` : `Weapons (${weapons.length})`}
          </button>
          <button
            onClick={() => setFilterType('missions')}
            className={`px-3 py-1 font-bold uppercase transition-colors ${
              filterType === 'missions' ? 'bg-emerald-600 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            {lang === 'ru' ? `Замеры (${missions.length})` : `Missions (${missions.length})`}
          </button>
          <button
            onClick={() => {
              if (!currentUser) {
                onOpenAuth();
                return;
              }
              setFilterType('mine');
            }}
            className={`px-3 py-1 font-bold uppercase transition-colors ${
              filterType === 'mine'
                ? 'bg-purple-600 text-white'
                : 'text-purple-400 hover:text-purple-300 border-l border-[#2c303d]'
            }`}
          >
            {lang === 'ru' ? 'Мои работы' : 'My Items'}
          </button>
          {canModerateCommunity(currentUser) && (
            <>
              <button
                onClick={() => setFilterType('moderation')}
                className={`px-3 py-1 font-bold uppercase transition-colors flex items-center gap-1 border-l border-[#2c303d] ${
                  filterType === 'moderation'
                    ? 'bg-emerald-600 text-white'
                    : 'text-emerald-400 hover:text-emerald-300'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>
                  {lang === 'ru'
                    ? `Модерация (${modQueue?.pendingCount || 0})`
                    : `Moderation (${modQueue?.pendingCount || 0})`}
                </span>
              </button>
              <button
                onClick={() => setFilterType('trash')}
                className={`px-3 py-1 font-bold uppercase transition-colors flex items-center gap-1 border-l border-[#2c303d] ${
                  filterType === 'trash'
                    ? 'bg-rose-600 text-white'
                    : 'text-rose-400 hover:text-rose-300'
                }`}
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>
                  {lang === 'ru'
                    ? `Корзина (${trashItems.length})`
                    : `Trash (${trashItems.length})`}
                </span>
              </button>
            </>
          )}
        </div>

        {/* Game Tag Filters */}
        <div className="flex items-center gap-1 overflow-x-auto text-[11px]">
          {['ALL', 'Arma Reforger', 'DayZ', 'Squad', 'Arma 3', 'Custom'].map((tag) => (
            <button
              key={tag}
              onClick={() => setSelectedTag(tag)}
              className={`px-2.5 py-1 border transition-colors ${
                selectedTag === tag
                  ? 'bg-[#222838] border-blue-500 text-blue-300 font-bold'
                  : 'bg-[#14161d] border-[#2c303d] text-slate-400 hover:text-slate-200'
              }`}
            >
              {tag}
            </button>
          ))}
        </div>

        {/* Sort & Search Input */}
        <div className="flex items-center gap-2 flex-1 min-w-[240px] justify-end">
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as any)}
            className="bg-[#14161d] border border-[#2c303d] px-2 py-1 text-slate-300 text-xs focus:outline-none focus:border-blue-500"
          >
            <option value="newest">{lang === 'ru' ? 'Сначала новые' : 'Newest'}</option>
            <option value="popular">{lang === 'ru' ? 'По лайкам' : 'Most Liked'}</option>
            <option value="downloads">{lang === 'ru' ? 'По загрузкам' : 'Most Used'}</option>
          </select>

          <form onSubmit={handleSearch} className="flex items-center gap-1.5 flex-1 max-w-xs">
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2 pointer-events-none" />
              <input
                type="text"
                placeholder={lang === 'ru' ? 'Поиск в мастерской...' : 'Search workshop...'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-[#14161d] border border-[#2c303d] pl-8 pr-2.5 py-1 text-slate-200 placeholder:text-slate-600 text-xs focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>
            <button
              type="submit"
              className="px-2.5 py-1 bg-[#222530] hover:bg-[#2b3040] text-slate-300 border border-[#2c303d]"
            >
              {lang === 'ru' ? 'Найти' : 'Search'}
            </button>
          </form>
        </div>
      </div>

      {/* Workshop Grid */}
      {loading ? (
        <div className="py-20 text-center font-mono text-slate-500 text-xs">
          [ ЗАГРУЗКА МАТЕРИАЛОВ МАСТЕРСКОЙ... ]
        </div>
      ) : filterType === 'moderation' && canModerateCommunity(currentUser) ? (
        <div className="space-y-4 font-mono text-xs">
          <div className="bg-[#191b22] border border-emerald-500/40 p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-emerald-300 font-bold uppercase">
              <ShieldCheck className="w-4 h-4" />
              <span>
                {lang === 'ru'
                  ? 'Очередь премодерации пользовательских публикаций'
                  : 'User Submission Pre-Moderation Queue'}
              </span>
            </div>
            <span className="text-[11px] text-slate-400">
              {lang === 'ru'
                ? `На проверке: ${modQueue?.pendingCount || 0}`
                : `Pending: ${modQueue?.pendingCount || 0}`}
            </span>
          </div>

          {!modQueue ||
          (modQueue.maps.length === 0 && modQueue.missions.length === 0 && modQueue.weapons.length === 0) ? (
            <div className="bg-[#191b22] border border-[#2c303d] p-10 text-center text-slate-500">
              {lang === 'ru'
                ? 'Очередь модерации пуста — все публикации проверены.'
                : 'Moderation queue is empty.'}
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {[
                ...modQueue.maps.map((item) => ({ kind: 'map' as const, label: 'КАРТА', item })),
                ...modQueue.missions.map((item) => ({ kind: 'mission' as const, label: 'ЗАМЕРЫ / ЦЕЛИ', item })),
                ...modQueue.weapons.map((item) => ({ kind: 'weapon' as const, label: 'ПРОФИЛЬ ОРУЖИЯ', item })),
              ].map(({ kind, label, item }) => (
                <div
                  key={`${kind}_${item.id}`}
                  className="bg-[#191b22] border border-[#2c303d] p-3.5 space-y-2.5 flex flex-col justify-between"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5">
                        <span className="px-2 py-0.5 bg-[#13151c] border border-[#2c303d] text-blue-400 font-bold text-[10px]">
                          {label}
                        </span>
                        {renderModStatusBadge(item.moderation_status, item.moderation_note)}
                      </div>
                      <span className="text-[10px] text-slate-400">
                        {item.author_clan ? `[${item.author_clan}] ` : ''}
                        {item.author_name} • {new Date(item.created_at).toLocaleString()}
                      </span>
                    </div>

                    <div className="text-sm font-bold text-slate-100">{item.title}</div>
                    {item.description && <p className="text-slate-400 text-[11px]">{item.description}</p>}

                    {kind === 'map' && (
                      <div className="flex items-center gap-3 bg-[#13151c] border border-[#2c303d] p-2">
                        <img
                          src={sanitizeImageUrl((item as CommunityMap).image_url)}
                          alt={item.title}
                          className="w-24 h-16 object-cover border border-[#2c303d]"
                        />
                        <div className="text-[11px] text-slate-300 space-y-0.5">
                          <div>Игра: <b>{(item as CommunityMap).game_tag}</b></div>
                          <div>Масштаб: <b className="text-amber-400">{(item as CommunityMap).scale_px_per_km} px/км</b></div>
                        </div>
                      </div>
                    )}

                    {kind === 'mission' && (
                      <div className="bg-[#13151c] border border-[#2c303d] p-2 text-[11px] text-slate-300">
                        Карта: <b>{(item as CommunityMission).map_name}</b> • Целей:{' '}
                        <b>{(item as CommunityMission).targets?.length || 0}</b>
                      </div>
                    )}

                    {kind === 'weapon' && (
                      <div className="bg-[#13151c] border border-[#2c303d] p-2 text-[11px] text-slate-300">
                        {(item as CommunityWeapon).game_tag} • {(item as CommunityWeapon).caliber} • V0:{' '}
                        {(item as CommunityWeapon).v0 || '—'} м/с
                      </div>
                    )}
                  </div>

                  <div className="pt-2 border-t border-[#2c303d] space-y-2">
                    <input
                      type="text"
                      value={modNotes[item.id] ?? item.moderation_note ?? ''}
                      onChange={(e) => setModNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      placeholder={
                        lang === 'ru'
                          ? 'Комментарий модератора (причина отклонения / заметка)...'
                          : 'Moderator note...'
                      }
                      className="w-full bg-[#13151c] border border-[#2c303d] px-2.5 py-1.5 text-[11px] text-slate-200 focus:border-blue-500 outline-none"
                    />
                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openItemModal(kind, item, false)}
                        className="px-2.5 py-1 bg-[#13151c] border border-[#2c303d] hover:border-slate-500 text-slate-300 text-[11px]"
                      >
                        {lang === 'ru' ? 'Открыть' : 'Inspect'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleModerate(kind, item.id, 'rejected')}
                        className="px-2.5 py-1 bg-rose-950/80 border border-rose-500/60 hover:bg-rose-900 text-rose-200 font-bold text-[11px] uppercase"
                      >
                        {lang === 'ru' ? 'Отклонить' : 'Reject'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleModerate(kind, item.id, 'approved')}
                        className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] uppercase flex items-center gap-1"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{lang === 'ru' ? 'Одобрить' : 'Approve'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : filterType === 'trash' && canModerateCommunity(currentUser) ? (
        <div className="space-y-4 font-mono text-xs">
          <div className="bg-[#191b22] border border-rose-500/40 p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-rose-300 font-bold uppercase">
              <AlertTriangle className="w-4 h-4" />
              <span>
                {lang === 'ru'
                  ? 'Архив удалённого контента (автоочистка через 30 дней)'
                  : 'Deleted Content Archive (30-Day Retention)'}
              </span>
            </div>
            <button
              type="button"
              onClick={handlePurgeExpiredTrash}
              className="px-2.5 py-1 bg-[#13151c] border border-[#2c303d] hover:border-rose-500 text-slate-300 text-[11px]"
            >
              {lang === 'ru' ? 'Очистить истёкшие (>30 дн.)' : 'Purge Expired'}
            </button>
          </div>

          {trashItems.length === 0 ? (
            <div className="bg-[#191b22] border border-[#2c303d] p-10 text-center text-slate-500">
              {lang === 'ru' ? 'Корзина пуста — удалённого контента нет.' : 'Trash archive is empty.'}
            </div>
          ) : (
            <div className="space-y-2">
              {trashItems.map((entry) => (
                <div
                  key={entry.id}
                  className="bg-[#191b22] border border-[#2c303d] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 bg-[#13151c] border border-[#2c303d] text-amber-400 font-bold text-[10px] uppercase">
                        {entry.item_type} ({entry.original_table})
                      </span>
                      <span className="px-2 py-0.5 bg-rose-950/70 border border-rose-500/50 text-rose-300 text-[10px] font-bold">
                        {lang === 'ru'
                          ? `Окончательное удаление через ${entry.daysRemaining} дн.`
                          : `Purges in ${entry.daysRemaining}d`}
                      </span>
                      <span className="font-bold text-slate-100">{entry.title}</span>
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {lang === 'ru' ? 'Удалил:' : 'Deleted by:'}{' '}
                      <b className="text-slate-300">{entry.deleted_by || 'user'}</b> •{' '}
                      {new Date(entry.deleted_at).toLocaleString()}
                      {entry.reason ? ` • Причина: ${entry.reason}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRestoreFromTrash(entry.id)}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] uppercase flex items-center gap-1.5 shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{lang === 'ru' ? 'Восстановить' : 'Restore'}</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {/* 1. COMMUNITY MAPS */}
          {(filterType === 'all' || filterType === 'maps' || filterType === 'mine') &&
            displayedMaps.map((m) => {
              const isOwner = canModify(m.user_id);
              return (
                <div
                  key={m.id}
                  onClick={() => openItemModal('map', m, false)}
                  className="bg-[#191b22] border border-[#2c303d] flex flex-col justify-between hover:border-blue-500/70 hover:shadow-lg hover:shadow-blue-950/20 transition-all cursor-pointer group"
                >
                  <div>
                    {/* Map Preview Image */}
                    <div className="w-full h-44 bg-[#12141a] overflow-hidden relative border-b border-[#2c303d]">
                      <img
                        src={sanitizeImageUrl(m.image_url)}
                        alt={m.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute top-2 left-2 flex items-center gap-1">
                        <span className="bg-[#14161d]/90 border border-[#2c303d] px-2 py-0.5 text-[10px] font-mono font-bold uppercase text-slate-200">
                          {m.game_tag}
                        </span>
                        {currentUser?.id === m.user_id && (
                          <span className="bg-blue-600/95 text-white px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase">
                            ВАША
                          </span>
                        )}
                        {renderModStatusBadge(m.moderation_status, m.moderation_note)}
                      </div>
                      <div className="absolute top-2 right-2 bg-[#14161d]/90 border border-[#2c303d] px-2 py-0.5 text-[10px] font-mono text-amber-400 font-bold">
                        {m.scale_px_per_km} px/км
                      </div>
                    </div>

                    <div className="p-3.5 pb-2">
                      <h3 className="font-bold font-mono text-sm text-slate-100 group-hover:text-blue-400 transition-colors mb-1.5">
                        {m.title}
                      </h3>
                      <p className="text-xs text-slate-400 font-mono line-clamp-2 leading-relaxed">
                        {m.description ||
                          (lang === 'ru'
                            ? 'Пользовательская карта с калиброванной сеткой'
                            : 'Custom calibrated map')}
                      </p>
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="p-3.5 pt-2 border-t border-[#2c303d] flex items-center justify-between text-xs font-mono">
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-400 text-[11px]">
                        {m.author_clan ? <b className="text-amber-400">[{m.author_clan}] </b> : null}
                        {m.author_name}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLikeMap(m.id);
                        }}
                        className="flex items-center gap-1 text-slate-400 hover:text-rose-400 transition-colors ml-1.5"
                      >
                        <Heart className="w-3.5 h-3.5" />
                        <span>{m.likes_count}</span>
                      </button>
                      {isOwner && (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openItemModal('map', m, true);
                            }}
                            className="text-blue-400 hover:text-blue-300 ml-1 p-0.5"
                            title={lang === 'ru' ? 'Редактировать карту' : 'Edit Map'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteMap(m.id);
                            }}
                            className="text-slate-500 hover:text-rose-400 p-0.5"
                            title={lang === 'ru' ? 'Удалить' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUseMap(m);
                      }}
                      className="px-2.5 py-1 bg-blue-600 hover:bg-blue-500 text-white font-mono font-bold text-[11px] uppercase tracking-wider transition-colors"
                    >
                      {lang === 'ru' ? 'Открыть карту' : 'Load Map'}
                    </button>
                  </div>
                </div>
              );
            })}

          {/* 2. COMMUNITY WEAPON PROFILES */}
          {(filterType === 'all' || filterType === 'weapons' || filterType === 'mine') &&
            displayedWeapons.map((w) => {
              const isOwner = canModify(w.user_id);
              return (
                <div
                  key={w.id}
                  onClick={() => openItemModal('weapon', w, false)}
                  className="bg-[#191b22] border border-[#2c303d] border-l-4 border-l-amber-500 flex flex-col justify-between hover:border-amber-500/70 hover:shadow-lg hover:shadow-amber-950/20 transition-all cursor-pointer group p-4"
                >
                  <div>
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-2">
                      <div className="flex items-center gap-1">
                        <span className="bg-[#14161d] border border-[#2c303d] px-2 py-0.5 text-amber-400 font-bold uppercase">
                          ■ {w.weapon_type === 'mortar' ? 'АРТИЛЛЕРИЯ' : 'БАЛЛИСТИКА'}
                        </span>
                        {currentUser?.id === w.user_id && (
                          <span className="bg-amber-600 text-white px-1.5 py-0.5 text-[9px] font-bold uppercase">
                            ВАШЕ
                          </span>
                        )}
                        {renderModStatusBadge(w.moderation_status, w.moderation_note)}
                      </div>
                      <span className="text-slate-300 font-bold">{w.game_tag}</span>
                    </div>

                    <h3 className="font-bold font-mono text-sm text-slate-100 group-hover:text-amber-400 transition-colors mb-1.5">
                      {w.title}
                    </h3>

                    <p className="text-xs text-slate-400 font-mono line-clamp-2 leading-relaxed mb-3">
                      {w.description ||
                        (lang === 'ru'
                          ? 'Выверенная баллистическая модель оружия'
                          : 'Tuned ballistic weapon profile')}
                    </p>

                    {/* Ballistic Specs Box */}
                    <div className="bg-[#14161d] border border-[#2c303d] p-2.5 space-y-1 text-[11px] font-mono mb-2">
                      <div className="flex justify-between text-slate-400">
                        <span>Калибр:</span>
                        <b className="text-slate-200">{w.caliber}</b>
                      </div>
                      {w.v0 && (
                        <div className="flex justify-between text-slate-400">
                          <span>Нач. скорость (V0):</span>
                          <b className="text-blue-400">{w.v0} м/с</b>
                        </div>
                      )}
                      {w.k_drag && (
                        <div className="flex justify-between text-slate-400">
                          <span>Коэф. drag (k):</span>
                          <b className="text-slate-300">{w.k_drag}</b>
                        </div>
                      )}
                      {w.bullet_weight && (
                        <div className="flex justify-between text-slate-400">
                          <span>Вес пули:</span>
                          <b className="text-slate-300">{w.bullet_weight} г</b>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="pt-2 border-t border-[#2c303d] flex items-center justify-between text-xs font-mono mt-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-400 text-[11px]">
                        {w.author_clan ? <b className="text-amber-400">[{w.author_clan}] </b> : null}
                        {w.author_name}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLikeWeapon(w.id);
                        }}
                        className="flex items-center gap-1 text-slate-400 hover:text-rose-400 transition-colors ml-1.5"
                      >
                        <Heart className="w-3.5 h-3.5" />
                        <span>{w.likes_count}</span>
                      </button>
                      {isOwner && (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openItemModal('weapon', w, true);
                            }}
                            className="text-amber-400 hover:text-amber-300 ml-1 p-0.5"
                            title={lang === 'ru' ? 'Редактировать оружие' : 'Edit Weapon'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteWeapon(w.id);
                            }}
                            className="text-slate-500 hover:text-rose-400 p-0.5"
                            title={lang === 'ru' ? 'Удалить' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUseWeapon(w);
                      }}
                      className="px-2.5 py-1 bg-amber-600 hover:bg-amber-500 text-white font-mono font-bold text-[11px] uppercase tracking-wider transition-colors flex items-center gap-1"
                    >
                      <Download className="w-3 h-3" />
                      <span>{lang === 'ru' ? 'Взять' : 'Import'}</span>
                    </button>
                  </div>
                </div>
              );
            })}

          {/* 3. COMMUNITY MISSIONS / FIRING SPOTS */}
          {(filterType === 'all' || filterType === 'missions' || filterType === 'mine') &&
            displayedMissions.map((mission) => {
              const isOwner = canModify(mission.user_id);
              const mPreset = resolveMissionMapPreset(mission.map_preset_id, mission.map_name);
              const isSniperMission = mPreset.gameTag === 'Arma Reforger' || mPreset.gameTag === 'Arma 3';
              return (
                <div
                  key={mission.id}
                  onClick={() => openItemModal('mission', mission, false)}
                  className="bg-[#191b22] border border-[#2c303d] border-l-4 border-l-emerald-500 flex flex-col justify-between hover:border-emerald-500/70 hover:shadow-lg hover:shadow-emerald-950/20 transition-all cursor-pointer group"
                >
                  <div>
                    {/* Visual Map with Shooter Position & Firing Lines */}
                    <MissionPositionMapPreview
                      mapPresetId={mission.map_preset_id}
                      mapName={mission.map_name}
                      targets={mission.targets}
                      isLarge={false}
                      lang={lang}
                    />

                    <div className="p-3.5 pb-2">
                      <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 mb-1.5">
                        <div className="flex items-center gap-1">
                          <span className="bg-[#14161d] border border-[#2c303d] px-2 py-0.5 text-emerald-400 font-bold uppercase">
                            {isSniperMission ? '■ СНАЙПИНГ / ЦЕЛИ' : '■ ЗАМЕР ДИСТАНЦИИ'}
                          </span>
                          {currentUser?.id === mission.user_id && (
                            <span className="bg-emerald-600 text-white px-1.5 py-0.5 text-[9px] font-bold uppercase">
                              ВАШИ
                            </span>
                          )}
                          {renderModStatusBadge(mission.moderation_status, mission.moderation_note)}
                        </div>
                        <span className="text-slate-300 font-bold">{mission.map_name}</span>
                      </div>

                      <h3 className="font-bold font-mono text-sm text-slate-100 group-hover:text-emerald-400 transition-colors mb-1.5">
                        {mission.title}
                      </h3>

                      <p className="text-xs text-slate-400 font-mono line-clamp-2 leading-relaxed mb-2.5">
                        {mission.description ||
                          (lang === 'ru'
                            ? 'Набор замеров дистанции и ориентиров на карте'
                            : 'Target coordinates')}
                      </p>

                      {/* Targets Snippet */}
                      <div className="bg-[#14161d] border border-[#2c303d] p-2 space-y-1 text-[11px] font-mono">
                        {mission.targets.slice(0, 2).map((tgt, idx) => (
                          <div key={idx} className="flex justify-between text-slate-400">
                            <span className="truncate pr-2">
                              <b className="text-emerald-400">
                                {isSniperMission ? `T${tgt.num || idx + 1}:` : `#${tgt.num || idx + 1}:`}
                              </b>{' '}
                              {tgt.name}
                            </span>
                            <span className="text-slate-200 font-bold shrink-0">
                              {isSniperMission ? `${tgt.distance}м • ${tgt.azimuth}°` : `${tgt.distance} м`}
                            </span>
                          </div>
                        ))}
                        {mission.targets.length > 2 && (
                          <div className="text-[10px] text-slate-500">
                            + ещё {mission.targets.length - 2} отрезков на карте...
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Footer Actions */}
                  <div className="p-3.5 pt-2.5 border-t border-[#2c303d] flex items-center justify-between text-xs font-mono mt-2">
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-400 text-[11px]">
                        {mission.author_clan ? (
                          <b className="text-amber-400">[{mission.author_clan}] </b>
                        ) : null}
                        {mission.author_name}
                      </span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleLikeMission(mission.id);
                        }}
                        className="flex items-center gap-1 text-slate-400 hover:text-rose-400 transition-colors ml-1.5"
                      >
                        <Heart className="w-3.5 h-3.5" />
                        <span>{mission.likes_count}</span>
                      </button>
                      {isOwner && (
                        <>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              openItemModal('mission', mission, true);
                            }}
                            className="text-emerald-400 hover:text-emerald-300 ml-1 p-0.5"
                            title={lang === 'ru' ? 'Редактировать замеры' : 'Edit Mission'}
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteMission(mission.id);
                            }}
                            className="text-slate-500 hover:text-rose-400 p-0.5"
                            title={lang === 'ru' ? 'Удалить' : 'Delete'}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleUseMission(mission);
                      }}
                      className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-500 text-white font-mono font-bold text-[11px] uppercase tracking-wider transition-colors"
                    >
                      {lang === 'ru' ? 'На карту' : 'Load Targets'}
                    </button>
                  </div>
                </div>
              );
            })}
        </div>
      )}

      {/* ========================================================================== */}
      {/* 4. DETAILED WORKSHOP ITEM WINDOW + CREATOR EDITOR + COMMENTS               */}
      {/* ========================================================================== */}
      {inspectItem && (
        <div
          className="fixed inset-0 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-in fade-in duration-150"
          onClick={() => setInspectItem(null)}
        >
          <div
            className="bg-[#191b22] border border-[#2c303d] w-full max-w-3xl max-h-[92vh] flex flex-col shadow-2xl font-mono text-slate-100 rounded-sm overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="p-4 border-b border-[#2c303d] flex items-center justify-between bg-[#14161d]">
              <div className="flex flex-wrap items-center gap-2">
                {inspectItem.type === 'map' && (
                  <span className="bg-blue-900/60 text-blue-400 border border-blue-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {lang === 'ru' ? 'КАРТА ЛОКАЦИИ' : 'TERRAIN MAP'}
                  </span>
                )}
                {inspectItem.type === 'weapon' && (
                  <span className="bg-amber-900/60 text-amber-400 border border-amber-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                    <Crosshair className="w-3 h-3" />
                    {inspectItem.data.weapon_type === 'mortar'
                      ? lang === 'ru'
                        ? 'АРТИЛЛЕРИЯ'
                        : 'ARTILLERY'
                      : lang === 'ru'
                      ? 'БАЛЛИСТИЧЕСКИЙ ПРОФИЛЬ'
                      : 'WEAPON PROFILE'}
                  </span>
                )}
                {inspectItem.type === 'mission' && (
                  <span className="bg-emerald-900/60 text-emerald-400 border border-emerald-600 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                    <Crosshair className="w-3 h-3" />
                    {lang === 'ru' ? 'РАЗВЕДКА И ЦЕЛИ' : 'TARGETS MISSION'}
                  </span>
                )}

                <span className="bg-[#1f232e] text-slate-300 border border-[#3b4152] px-2 py-0.5 text-[10px] font-bold">
                  {inspectItem.data.game_tag || inspectItem.data.map_name || 'Tactical Sim'}
                </span>

                <span className="bg-[#14161d] text-slate-400 border border-[#2c303d] px-2 py-0.5 text-[10px]">
                  {inspectItem.data.origin_region === 'GLOBAL' ? 'GLOBAL' : 'RU-NODE'}
                </span>
              </div>

              <div className="flex items-center gap-2">
                {/* Creator / Admin Edit Toggle Button */}
                {canModify(inspectItem.data.user_id) && (
                  <button
                    type="button"
                    onClick={() =>
                      isEditingItem
                        ? setIsEditingItem(false)
                        : startEditMode(inspectItem.type, inspectItem.data)
                    }
                    className={`px-3 py-1 text-[11px] font-bold uppercase flex items-center gap-1.5 border transition-colors ${
                      isEditingItem
                        ? 'bg-slate-700 border-slate-500 text-white'
                        : 'bg-blue-600/20 hover:bg-blue-600/40 border-blue-500 text-blue-300'
                    }`}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>
                      {isEditingItem
                        ? lang === 'ru'
                          ? 'Отменить ред.'
                          : 'Cancel Edit'
                        : lang === 'ru'
                        ? 'Редактировать'
                        : 'Edit Item'}
                    </span>
                  </button>
                )}

                <button
                  onClick={() => setInspectItem(null)}
                  className="text-slate-400 hover:text-white p-1 hover:bg-[#252a38] transition-colors"
                  title="Закрыть"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-5 flex-1 text-xs">
              {/* ============================================================ */}
              {/* MODE A: CREATOR / ADMIN EDIT FORM                            */}
              {/* ============================================================ */}
              {isEditingItem ? (
                <form onSubmit={handleSaveItemEdit} className="space-y-4 bg-[#14161d] border border-blue-500/50 p-4">
                  <div className="text-xs font-bold text-blue-400 uppercase tracking-wider flex items-center gap-2 border-b border-[#2c303d] pb-2">
                    <Sliders className="w-4 h-4" />
                    <span>
                      {currentUser && currentUser.id !== inspectItem.data.user_id
                        ? lang === 'ru'
                          ? 'Модерация публикации (Сохранение напрямую в БД)'
                          : 'Moderator Edit Mode'
                        : lang === 'ru'
                        ? 'Режим редактирования публикации (Сохранение напрямую в БД)'
                        : 'Creator Edit Mode'}
                    </span>
                  </div>

                  {/* Common Title */}
                  <div>
                    <label className="block text-slate-400 mb-1">Название публикации:</label>
                    <input
                      type="text"
                      required
                      value={editForm.title || ''}
                      onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                      className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  {/* MAP EDIT FIELDS */}
                  {inspectItem.type === 'map' && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-slate-400 mb-1">Игра / Дисциплина:</label>
                          <select
                            value={editForm.gameTag || 'Arma Reforger'}
                            onChange={(e) => setEditForm({ ...editForm, gameTag: e.target.value })}
                            className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100"
                          >
                            <option value="Arma Reforger">Arma Reforger</option>
                            <option value="Arma 3">Arma 3</option>
                            <option value="DayZ">DayZ</option>
                            <option value="Squad">Squad</option>
                            <option value="Custom">Custom</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Масштаб (px на 1 км):</label>
                          <NumberInput
                            required
                            minPositive
                            emptyValue={320}
                            value={Number(editForm.scalePxPerKm ?? 320)}
                            onValueChange={(v) => setEditForm({ ...editForm, scalePxPerKm: v })}
                            className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-amber-400 font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Сетка квадрата (м):</label>
                          <NumberInput
                            required
                            minPositive
                            emptyValue={1000}
                            value={Number(editForm.gridSizeM ?? 1000)}
                            onValueChange={(v) => setEditForm({ ...editForm, gridSizeM: v })}
                            className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-slate-400 mb-1">Заменить изображение карты (необязательно):</label>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleMapFileChange(e, true)}
                          className="w-full bg-[#191b22] border border-[#2c303d] p-1.5 text-slate-300 text-[11px]"
                        />
                      </div>
                    </>
                  )}

                  {/* WEAPON EDIT FIELDS */}
                  {inspectItem.type === 'weapon' && (
                    <>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-slate-400 mb-1">Игра:</label>
                          <select
                            value={editForm.gameTag || 'Arma Reforger'}
                            onChange={(e) => setEditForm({ ...editForm, gameTag: e.target.value })}
                            className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100"
                          >
                            <option value="Arma Reforger">Arma Reforger</option>
                            <option value="Arma 3">Arma 3</option>
                            <option value="DayZ">DayZ</option>
                            <option value="Squad">Squad</option>
                            <option value="Custom">Custom</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Тип оружия:</label>
                          <select
                            value={editForm.weaponType || 'rifle'}
                            onChange={(e) => setEditForm({ ...editForm, weaponType: e.target.value })}
                            className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100"
                          >
                            <option value="rifle">Стрелковое / Снайперское</option>
                            <option value="mortar">Миномет / Артиллерия</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Калибр:</label>
                          <input
                            type="text"
                            required
                            value={editForm.caliber || ''}
                            onChange={(e) => setEditForm({ ...editForm, caliber: e.target.value })}
                            className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div>
                          <label className="block text-slate-400 mb-1">Нач. скорость V0 (м/с):</label>
                          <NumberInput
                            value={Number(editForm.v0 ?? 800)}
                            onValueChange={(v) => setEditForm({ ...editForm, v0: v })}
                            className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-blue-400 font-bold"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Коэф. Drag (k):</label>
                          <NumberInput
                            step="0.00001"
                            value={Number(editForm.kDrag ?? 0.00038)}
                            onValueChange={(v) => setEditForm({ ...editForm, kDrag: v })}
                            className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 mb-1">Вес пули / мины (г):</label>
                          <NumberInput
                            step="0.1"
                            value={Number(editForm.bulletWeight ?? 11.3)}
                            onValueChange={(v) => setEditForm({ ...editForm, bulletWeight: v })}
                            className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {/* MISSION & TARGETS INTERACTIVE EDITOR */}
                  {inspectItem.type === 'mission' && (
                    <>
                      <div>
                        <label className="block text-slate-400 mb-1">Карта местности:</label>
                        <select
                          value={editForm.mapName || 'Everon (12.8 km)'}
                          onChange={(e) => setEditForm({ ...editForm, mapName: e.target.value })}
                          className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100"
                        >
                          <option value="Everon (12.8 km)">Everon (Arma Reforger)</option>
                          <option value="Arland (4.1 km)">Arland (Arma Reforger)</option>
                          <option value="Chernarus+ (15.4 km)">Chernarus+ (DayZ)</option>
                          <option value="Livonia (12.8 km)">Livonia (DayZ)</option>
                          <option value="Gorodok Valley (4.1 km)">Gorodok (Squad)</option>
                          <option value="Fallujah (3.0 km)">Fallujah (Squad)</option>
                          <option value="Stratis (8.2 km)">Stratis (Arma 3)</option>
                          <option value="Altis (30.7 km)">Altis (Arma 3)</option>
                        </select>
                      </div>

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <label className="text-slate-300 font-bold">
                            Цели и ориентиры миссии ({editForm.targets?.length || 0}):
                          </label>
                          <button
                            type="button"
                            onClick={() => {
                              const nextNum = (editForm.targets?.length || 0) + 1;
                              setEditForm({
                                ...editForm,
                                targets: [
                                  ...(editForm.targets || []),
                                  {
                                    num: nextNum,
                                    name: `Ориентир #${nextNum}`,
                                    distance: 600,
                                    azimuth: 180,
                                    weapon: 'M24 SWS',
                                    time_of_flight: 0.85,
                                    hud_y: '4.2 MIL',
                                    hud_x: '0.0 MIL',
                                  },
                                ],
                              });
                            }}
                            className="px-2 py-1 bg-emerald-700 hover:bg-emerald-600 text-white text-[10px] font-bold uppercase"
                          >
                            + Добавить цель
                          </button>
                        </div>

                        <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                          {(editForm.targets || []).map((t: any, idx: number) => (
                            <div
                              key={idx}
                              className="grid grid-cols-12 gap-1.5 items-center bg-[#191b22] border border-[#2c303d] p-1.5 text-[11px]"
                            >
                              <input
                                type="text"
                                placeholder="Ориентир"
                                value={t.name || ''}
                                onChange={(e) => {
                                  const next = [...editForm.targets];
                                  next[idx] = { ...next[idx], name: e.target.value };
                                  setEditForm({ ...editForm, targets: next });
                                }}
                                className="col-span-4 bg-[#14161d] border border-[#2c303d] p-1 text-slate-100"
                              />
                              <NumberInput
                                placeholder="Дист. м"
                                value={Number(t.distance ?? 0)}
                                onValueChange={(v) => {
                                  const next = [...editForm.targets];
                                  next[idx] = { ...next[idx], distance: v };
                                  setEditForm({ ...editForm, targets: next });
                                }}
                                className="col-span-3 bg-[#14161d] border border-[#2c303d] p-1 text-blue-400 font-bold"
                              />
                              <NumberInput
                                placeholder="Азимут °"
                                value={Number(t.azimuth ?? 0)}
                                onValueChange={(v) => {
                                  const next = [...editForm.targets];
                                  next[idx] = { ...next[idx], azimuth: v };
                                  setEditForm({ ...editForm, targets: next });
                                }}
                                className="col-span-2 bg-[#14161d] border border-[#2c303d] p-1 text-amber-400 font-bold"
                              />
                              <input
                                type="text"
                                placeholder="MIL"
                                value={t.hud_y || ''}
                                onChange={(e) => {
                                  const next = [...editForm.targets];
                                  next[idx] = { ...next[idx], hud_y: e.target.value };
                                  setEditForm({ ...editForm, targets: next });
                                }}
                                className="col-span-2 bg-[#14161d] border border-[#2c303d] p-1 text-emerald-400"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const next = editForm.targets.filter((_: any, i: number) => i !== idx);
                                  setEditForm({ ...editForm, targets: next });
                                }}
                                className="col-span-1 text-slate-500 hover:text-rose-400 flex justify-center"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {/* Description */}
                  <div>
                    <label className="block text-slate-400 mb-1">Подробное описание:</label>
                    <textarea
                      rows={3}
                      value={editForm.description || ''}
                      onChange={(e) => setEditForm({ ...editForm, description: e.target.value })}
                      className="w-full bg-[#191b22] border border-[#2c303d] p-2 text-slate-100 focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2 border-t border-[#2c303d]">
                    <button
                      type="button"
                      onClick={() => setIsEditingItem(false)}
                      className="px-4 py-1.5 bg-[#191b22] border border-[#2c303d] text-slate-400 hover:text-slate-200"
                    >
                      Отмена
                    </button>
                    <button
                      type="submit"
                      disabled={savingEdit}
                      className="px-5 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold uppercase tracking-wider flex items-center gap-1.5"
                    >
                      <Check className="w-4 h-4" />
                      <span>{savingEdit ? 'Сохранение...' : 'Сохранить изменения в БД'}</span>
                    </button>
                  </div>
                </form>
              ) : (
                /* ============================================================ */
                /* MODE B: DETAILED TACTICAL VIEW                               */
                /* ============================================================ */
                <>
                  {/* Title & Author Info */}
                  <div>
                    <h2 className="text-lg font-bold text-white mb-1.5 leading-snug">
                      {inspectItem.data.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-3 text-slate-400 text-[11px]">
                      <span>
                        {lang === 'ru' ? 'Автор:' : 'Author:'}{' '}
                        {inspectItem.data.author_clan ? (
                          <b className="text-amber-400">[{inspectItem.data.author_clan}] </b>
                        ) : null}
                        <b className="text-slate-200">{inspectItem.data.author_name}</b>
                      </span>
                      <span>•</span>
                      <div className="flex items-center gap-1 text-rose-400">
                        <Heart className="w-3.5 h-3.5 fill-rose-500/30" />
                        <b>{inspectItem.data.likes_count || 0}</b>
                      </div>
                      <span>•</span>
                      <div className="flex items-center gap-1 text-emerald-400">
                        <Download className="w-3.5 h-3.5" />
                        <b>{inspectItem.data.downloads_count || 0} загрузок</b>
                      </div>
                      {inspectItem.data.created_at && (
                        <>
                          <span>•</span>
                          <span>{new Date(inspectItem.data.created_at).toLocaleDateString()}</span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* MAP INSPECTION */}
                  {inspectItem.type === 'map' && (
                    <div className="space-y-4">
                      <div className="w-full h-64 bg-[#12141a] border border-[#2c303d] overflow-hidden rounded relative">
                        <img
                          src={sanitizeImageUrl(inspectItem.data.image_url)}
                          alt={inspectItem.data.title}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute bottom-2 right-2 bg-black/85 border border-[#2c303d] px-2.5 py-1 text-[11px] text-amber-400 font-bold">
                          {inspectItem.data.scale_px_per_km} px/км • Сетка {inspectItem.data.grid_size_m || 1000}м
                        </div>
                      </div>

                      <div className="bg-[#14161d] border border-[#2c303d] p-3 space-y-2">
                        <div className="text-[11px] font-bold text-blue-400 uppercase tracking-wider">
                          {lang === 'ru' ? 'Параметры карты:' : 'Map Parameters:'}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-[11px]">
                          <div className="bg-[#191b22] border border-[#2c303d] p-2">
                            <span className="text-slate-500 block">Масштаб:</span>
                            <b className="text-slate-200">{inspectItem.data.scale_px_per_km} px/1000м</b>
                          </div>
                          <div className="bg-[#191b22] border border-[#2c303d] p-2">
                            <span className="text-slate-500 block">Размер квадрата:</span>
                            <b className="text-slate-200">{inspectItem.data.grid_size_m || 1000} м</b>
                          </div>
                          <div className="bg-[#191b22] border border-[#2c303d] p-2">
                            <span className="text-slate-500 block">Дисциплина:</span>
                            <b className="text-slate-200">{inspectItem.data.game_tag}</b>
                          </div>
                        </div>
                      </div>

                      <div className="bg-[#14161d] border border-[#2c303d] p-3 space-y-1.5">
                        <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                          {lang === 'ru' ? 'Описание и ориентиры:' : 'Description & Landmarks:'}
                        </div>
                        <p className="text-slate-300 leading-relaxed text-xs whitespace-pre-wrap">
                          {inspectItem.data.description ||
                            (lang === 'ru' ? 'Подробное описание отсутствует.' : 'No description provided.')}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* WEAPON INSPECTION */}
                  {inspectItem.type === 'weapon' && (
                    <div className="space-y-4">
                      <div className="bg-[#14161d] border border-[#2c303d] p-3.5 space-y-2">
                        <div className="text-[11px] font-bold text-amber-400 uppercase tracking-wider">
                          {lang === 'ru'
                            ? 'Баллистическая спецификация патрона и оружия:'
                            : 'Ballistic Specifications:'}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                          <div className="bg-[#191b22] border border-[#2c303d] p-2">
                            <span className="text-slate-500 block">Калибр:</span>
                            <b className="text-slate-100">{inspectItem.data.caliber}</b>
                          </div>
                          {inspectItem.data.v0 && (
                            <div className="bg-[#191b22] border border-[#2c303d] p-2">
                              <span className="text-slate-500 block">Нач. скорость (V0):</span>
                              <b className="text-blue-400">{inspectItem.data.v0} м/с</b>
                            </div>
                          )}
                          {inspectItem.data.k_drag && (
                            <div className="bg-[#191b22] border border-[#2c303d] p-2">
                              <span className="text-slate-500 block">Коэф. Drag (k):</span>
                              <b className="text-slate-200">{inspectItem.data.k_drag}</b>
                            </div>
                          )}
                          {inspectItem.data.bullet_weight && (
                            <div className="bg-[#191b22] border border-[#2c303d] p-2">
                              <span className="text-slate-500 block">Вес пули / мины:</span>
                              <b className="text-slate-200">{inspectItem.data.bullet_weight} г</b>
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="bg-[#14161d] border border-[#2c303d] p-3 space-y-1.5">
                        <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider">
                          {lang === 'ru' ? 'Описание и применение:' : 'Description & Use Cases:'}
                        </div>
                        <p className="text-slate-300 leading-relaxed text-xs whitespace-pre-wrap">
                          {inspectItem.data.description ||
                            (lang === 'ru'
                              ? 'Профиль настроен для точной стрельбы на дальние дистанции.'
                              : 'Tuned weapon profile.')}
                        </p>
                      </div>

                      {inspectItem.data.scope_table && Object.keys(inspectItem.data.scope_table).length > 0 && (
                        <div className="bg-[#14161d] border border-[#2c303d] p-3 space-y-2">
                          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                            {lang === 'ru' ? 'Таблица пристрелки прицела (MIL / клики):' : 'Zeroing Table (MIL):'}
                          </div>
                          <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5 text-center text-[11px]">
                            {Object.entries(inspectItem.data.scope_table).map(([dist, val]) => (
                              <div key={dist} className="bg-[#191b22] border border-[#2c303d] p-1.5">
                                <span className="text-slate-500 block text-[10px]">{dist}м</span>
                                <b className="text-blue-400">{String(val)} MIL</b>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* MISSION INSPECTION */}
                  {inspectItem.type === 'mission' && (() => {
                    const mPreset = resolveMissionMapPreset(
                      inspectItem.data.map_preset_id,
                      inspectItem.data.map_name
                    );
                    const isSniperMission =
                      mPreset.gameTag === 'Arma Reforger' || mPreset.gameTag === 'Arma 3';

                    return (
                      <div className="space-y-4">
                        {/* Large Tactical Map with Shooter Position & Firing Lines */}
                        <div className="border border-[#2c303d] overflow-hidden">
                          <MissionPositionMapPreview
                            mapPresetId={inspectItem.data.map_preset_id}
                            mapName={inspectItem.data.map_name}
                            targets={inspectItem.data.targets || []}
                            isLarge={true}
                            lang={lang}
                          />
                        </div>

                        <div className="bg-[#14161d] border border-[#2c303d] p-3 space-y-1.5">
                          <div className="text-[11px] font-bold text-emerald-400 uppercase tracking-wider">
                            {isSniperMission
                              ? lang === 'ru'
                                ? 'Описание цели и позиции:'
                                : 'Mission Description:'
                              : lang === 'ru'
                              ? 'Описание замеров дистанции на карте:'
                              : 'Distance Measurement Notes:'}
                          </div>
                          <p className="text-slate-300 leading-relaxed text-xs whitespace-pre-wrap">
                            {inspectItem.data.description ||
                              (lang === 'ru' ? 'Набор замеров дистанции на карте.' : 'Distance segments.')}
                          </p>
                        </div>

                        {/* Target / Distance Table */}
                        <div className="bg-[#14161d] border border-[#2c303d] overflow-hidden">
                          <div className="p-2.5 bg-[#191b22] border-b border-[#2c303d] flex justify-between items-center text-[11px]">
                            <span className="font-bold text-slate-200">
                              {isSniperMission
                                ? lang === 'ru'
                                  ? 'ПРИСТРЕЛЯННЫЕ ЦЕЛИ И ОРИЕНТИРЫ'
                                  : 'TARGET DIRECTORY'
                                : lang === 'ru'
                                ? 'ОТРЕЗКИ И ЗАМЕРЫ ДИСТАНЦИИ'
                                : 'DISTANCE SEGMENTS'}{' '}
                              ({inspectItem.data.targets?.length || 0})
                            </span>
                            <span className="text-emerald-400">{inspectItem.data.map_name}</span>
                          </div>

                          <div className="overflow-x-auto">
                            <table className="w-full text-left text-[11px] font-mono">
                              <thead className="bg-[#12141a] text-slate-400 border-b border-[#2c303d]">
                                <tr>
                                  <th className="py-1.5 px-2.5">#</th>
                                  <th className="py-1.5 px-2.5">
                                    {isSniperMission
                                      ? lang === 'ru'
                                        ? 'Ориентир / Цель'
                                        : 'Target'
                                      : lang === 'ru'
                                      ? 'Отрезок / Ориентир'
                                      : 'Segment'}
                                  </th>
                                  <th className="py-1.5 px-2.5 text-right">
                                    {lang === 'ru' ? 'Дистанция' : 'Distance'}
                                  </th>
                                  {isSniperMission && (
                                    <>
                                      <th className="py-1.5 px-2.5 text-right">
                                        {lang === 'ru' ? 'Азимут' : 'Azimuth'}
                                      </th>
                                      <th className="py-1.5 px-2.5 text-right">
                                        {lang === 'ru' ? 'Время (с)' : 'TOF'}
                                      </th>
                                      <th className="py-1.5 px-2.5 text-right">
                                        {lang === 'ru' ? 'Поправка' : 'HUD MIL'}
                                      </th>
                                    </>
                                  )}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-[#2c303d]">
                                {inspectItem.data.targets?.map((tgt: any, idx: number) => (
                                  <tr key={idx} className="hover:bg-[#1f232e] transition-colors">
                                    <td className="py-2 px-2.5 text-slate-500 font-bold">
                                      #{tgt.num || idx + 1}
                                    </td>
                                    <td className="py-2 px-2.5 text-slate-100 font-semibold">{tgt.name}</td>
                                    <td className="py-2 px-2.5 text-right text-blue-400 font-bold">
                                      {tgt.distance} м
                                    </td>
                                    {isSniperMission && (
                                      <>
                                        <td className="py-2 px-2.5 text-right text-amber-400 font-bold">
                                          {tgt.azimuth}°
                                        </td>
                                        <td className="py-2 px-2.5 text-right text-slate-400">
                                          {tgt.time_of_flight ? `${tgt.time_of_flight}s` : '-'}
                                        </td>
                                        <td className="py-2 px-2.5 text-right font-bold text-emerald-400">
                                          {tgt.hud_y || '-'}
                                        </td>
                                      </>
                                    )}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* ========================================================== */}
                  {/* WORKSHOP COMMENTS & REVIEWS SECTION                        */}
                  {/* ========================================================== */}
                  <div className="bg-[#14161d] border border-[#2c303d] p-3.5 space-y-3">
                    <div className="text-[11px] font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                      <MessageSquare className="w-3.5 h-3.5 text-blue-400" />
                      <span>
                        {lang === 'ru'
                          ? `Комментарии (${comments.length})`
                          : `Comments (${comments.length})`}
                      </span>
                    </div>

                    {comments.length > 0 ? (
                      <div className="space-y-2 max-h-40 overflow-y-auto pr-1">
                        {comments.map((c) => (
                          <div
                            key={c.id}
                            className="bg-[#191b22] border border-[#2c303d] p-2.5 flex items-start justify-between gap-2"
                          >
                            <div>
                              <div className="flex items-center gap-1.5 text-[10px] mb-1">
                                {c.author_clan && (
                                  <span className="text-amber-400 font-bold">[{c.author_clan}]</span>
                                )}
                                <b className="text-blue-300">{c.author_name}</b>
                                {c.author_role === 'admin' && (
                                  <span className="px-1 bg-amber-950/70 border border-amber-600/60 text-amber-300 font-bold uppercase text-[9px]">
                                    {lang === 'ru' ? 'АДМИН' : 'ADMIN'}
                                  </span>
                                )}
                                {c.author_role === 'moderator' && (
                                  <span className="px-1 bg-emerald-950/70 border border-emerald-600/60 text-emerald-300 font-bold uppercase text-[9px]">
                                    {lang === 'ru' ? 'МОД' : 'MOD'}
                                  </span>
                                )}
                                <span className="text-slate-500">
                                  • {new Date(c.created_at).toLocaleString()}
                                </span>
                              </div>
                              <p className="text-slate-200 text-xs">{c.content}</p>
                            </div>
                            {canModify(c.user_id) && (
                              <button
                                type="button"
                                onClick={() => handleDeleteComment(c.id)}
                                className="text-slate-500 hover:text-rose-400"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="text-[11px] text-slate-500">
                        {lang === 'ru'
                          ? 'Пока нет комментариев. Оставьте первый комментарий!'
                          : 'No comments yet.'}
                      </div>
                    )}

                    <form onSubmit={handlePostComment} className="flex items-center gap-2 pt-1">
                      <input
                        type="text"
                        placeholder={
                          currentUser
                            ? lang === 'ru'
                              ? 'Написать отзыв или уточнение по пристрелке...'
                              : 'Write a tactical comment...'
                            : lang === 'ru'
                            ? 'Войдите в аккаунт, чтобы оставить комментарий...'
                            : 'Login to comment...'
                        }
                        value={newCommentText}
                        onChange={(e) => setNewCommentText(e.target.value)}
                        className="flex-1 bg-[#191b22] border border-[#2c303d] px-3 py-1.5 text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-blue-500"
                      />
                      <button
                        type="submit"
                        disabled={postingComment}
                        className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold uppercase text-[11px] flex items-center gap-1"
                      >
                        <Send className="w-3 h-3" />
                        <span>{lang === 'ru' ? 'Отправить' : 'Send'}</span>
                      </button>
                    </form>
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 bg-[#14161d] border-t border-[#2c303d] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    if (inspectItem.type === 'map') handleLikeMap(inspectItem.data.id);
                    else if (inspectItem.type === 'weapon') handleLikeWeapon(inspectItem.data.id);
                    else if (inspectItem.type === 'mission') handleLikeMission(inspectItem.data.id);
                  }}
                  className="px-3 py-1.5 bg-[#191b22] hover:bg-[#252a38] border border-[#2c303d] text-slate-300 hover:text-rose-400 transition-colors flex items-center gap-1.5 text-xs"
                >
                  <Heart className="w-4 h-4 fill-rose-500/20" />
                  <span>{inspectItem.data.likes_count || 0}</span>
                </button>

                {canModify(inspectItem.data.user_id) && (
                  <button
                    onClick={() => {
                      if (inspectItem.type === 'map') handleDeleteMap(inspectItem.data.id);
                      else if (inspectItem.type === 'weapon') handleDeleteWeapon(inspectItem.data.id);
                      else if (inspectItem.type === 'mission') handleDeleteMission(inspectItem.data.id);
                    }}
                    className="px-3 py-1.5 bg-rose-950/40 hover:bg-rose-900/60 border border-rose-800/70 text-rose-300 transition-colors flex items-center gap-1.5 text-xs"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{lang === 'ru' ? 'Удалить' : 'Delete'}</span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setInspectItem(null)}
                  className="px-3 py-1.5 bg-[#191b22] border border-[#2c303d] text-slate-400 hover:text-slate-200 text-xs"
                >
                  {lang === 'ru' ? 'Закрыть' : 'Close'}
                </button>

                {inspectItem.type === 'map' && (
                  <button
                    onClick={() => {
                      handleUseMap(inspectItem.data);
                      setInspectItem(null);
                    }}
                    className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <MapPin className="w-3.5 h-3.5" />
                    <span>{lang === 'ru' ? 'Открыть карту в замере' : 'Load Map to Measure'}</span>
                  </button>
                )}

                {inspectItem.type === 'weapon' && (
                  <button
                    onClick={() => {
                      handleUseWeapon(inspectItem.data);
                      setInspectItem(null);
                    }}
                    className="px-4 py-1.5 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>{lang === 'ru' ? 'Взять в калькулятор' : 'Import to Calculator'}</span>
                  </button>
                )}

                {inspectItem.type === 'mission' && (
                  <button
                    onClick={() => {
                      handleUseMission(inspectItem.data);
                      setInspectItem(null);
                    }}
                    className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs uppercase tracking-wider flex items-center gap-1.5"
                  >
                    <Crosshair className="w-3.5 h-3.5" />
                    <span>{lang === 'ru' ? 'Загрузить цели на карту' : 'Load Targets to Map'}</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Publish Custom Map */}
      {isMapModalOpen && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <div className="bg-[#191b22] border border-[#2c303d] w-full max-w-md p-5 font-mono">
            <h3 className="font-bold text-sm text-slate-100 uppercase mb-4 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-blue-400" />
              {lang === 'ru' ? 'Опубликовать карту в Мастерской' : 'Publish Map'}
            </h3>

            <form onSubmit={handlePublishMap} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">
                  {lang === 'ru' ? 'Название карты / локации:' : 'Map Title:'}
                </label>
                <input
                  type="text"
                  required
                  placeholder="Everon - Монтиньяк HD"
                  value={newMapTitle}
                  onChange={(e) => setNewMapTitle(e.target.value)}
                  className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-blue-500 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">
                    {lang === 'ru' ? 'Игра / Дисциплина:' : 'Game Tag:'}
                  </label>
                  <select
                    value={newMapTag}
                    onChange={(e) => setNewMapTag(e.target.value)}
                    className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-blue-500 font-mono"
                  >
                    <option value="Arma Reforger">Arma Reforger</option>
                    <option value="Arma 3">Arma 3</option>
                    <option value="DayZ">DayZ</option>
                    <option value="Squad">Squad</option>
                    <option value="Custom">Custom</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">
                    {lang === 'ru' ? 'Масштаб (px / 1 км):' : 'Scale (px/km):'}
                  </label>
                  <NumberInput
                    required
                    minPositive
                    emptyValue={320}
                    value={newMapScale}
                    onValueChange={setNewMapScale}
                    className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  {lang === 'ru' ? 'Изображение карты:' : 'Map Image:'}
                </label>
                <input
                  type="file"
                  accept="image/*"
                  required
                  onChange={(e) => handleMapFileChange(e, false)}
                  className="w-full bg-[#14161d] border border-[#2c303d] p-1.5 text-slate-300 font-mono text-[11px]"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  {lang === 'ru' ? 'Описание и ориентиры:' : 'Description:'}
                </label>
                <textarea
                  rows={2}
                  placeholder="Особенности местности, ориентиры..."
                  value={newMapDesc}
                  onChange={(e) => setNewMapDesc(e.target.value)}
                  className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-blue-500 font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#2c303d]">
                <button
                  type="button"
                  onClick={() => setIsMapModalOpen(false)}
                  className="px-3 py-1.5 bg-[#14161d] border border-[#2c303d] text-slate-400 hover:text-slate-200"
                >
                  {lang === 'ru' ? 'Отмена' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold uppercase tracking-wider"
                >
                  {lang === 'ru' ? 'Опубликовать' : 'Publish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Publish Targets & Spots */}
      {isMissionModalOpen && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <div className="bg-[#191b22] border border-[#2c303d] w-full max-w-md p-5 font-mono">
            <h3 className="font-bold text-sm text-slate-100 uppercase mb-4 flex items-center gap-2">
              <Crosshair className="w-4 h-4 text-emerald-400" />
              {lang === 'ru' ? 'Опубликовать разведанные цели' : 'Publish Targets'}
            </h3>

            <form onSubmit={handlePublishMission} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">
                  {lang === 'ru' ? 'Название пакета замеров:' : 'Mission Title:'}
                </label>
                <input
                  type="text"
                  required
                  placeholder="Оборона высоты 114"
                  value={newMissionTitle}
                  onChange={(e) => setNewMissionTitle(e.target.value)}
                  className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  {lang === 'ru' ? 'Карта местности:' : 'Map Name:'}
                </label>
                <select
                  value={newMissionMap}
                  onChange={(e) => setNewMissionMap(e.target.value)}
                  className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-emerald-500 font-mono"
                >
                  <option value="Everon (12.8 km)">Everon (Arma Reforger)</option>
                  <option value="Arland (4.1 km)">Arland (Arma Reforger)</option>
                  <option value="Chernarus+ (15.4 km)">Chernarus+ (DayZ)</option>
                  <option value="Livonia (12.8 km)">Livonia (DayZ)</option>
                  <option value="Gorodok (4.1 km)">Gorodok (Squad)</option>
                  <option value="Altis (30.7 km)">Altis (Arma 3)</option>
                  <option value="Stratis (8.2 km)">Stratis (Arma 3)</option>
                </select>
              </div>

              <div className="bg-[#14161d] border border-[#2c303d] p-2.5">
                <span className="text-slate-400">
                  {lang === 'ru' ? 'Будет опубликовано текущих целей:' : 'Targets to include:'}{' '}
                </span>
                <b className="text-emerald-400 text-sm ml-1">{targets.length || 1}</b>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  {lang === 'ru' ? 'Описание:' : 'Description:'}
                </label>
                <textarea
                  rows={2}
                  placeholder="Винтовка, метеоусловия, ориентиры..."
                  value={newMissionDesc}
                  onChange={(e) => setNewMissionDesc(e.target.value)}
                  className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-emerald-500 font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#2c303d]">
                <button
                  type="button"
                  onClick={() => setIsMissionModalOpen(false)}
                  className="px-3 py-1.5 bg-[#14161d] border border-[#2c303d] text-slate-400 hover:text-slate-200"
                >
                  {lang === 'ru' ? 'Отмена' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold uppercase tracking-wider"
                >
                  {lang === 'ru' ? 'Опубликовать' : 'Publish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Publish Weapon Profile */}
      {isWeaponModalOpen && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center p-4 z-50">
          <div className="bg-[#191b22] border border-[#2c303d] w-full max-w-md p-5 font-mono">
            <h3 className="font-bold text-sm text-slate-100 uppercase mb-4 flex items-center gap-2">
              <Share2 className="w-4 h-4 text-amber-400" />
              {lang === 'ru' ? 'Поделиться профилем оружия' : 'Share Weapon Profile'}
            </h3>

            <form onSubmit={handlePublishWeapon} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1">
                  {lang === 'ru' ? 'Название профиля:' : 'Title:'}
                </label>
                <input
                  type="text"
                  required
                  placeholder="M24 SWS Match 175gr"
                  value={newWeaponTitle}
                  onChange={(e) => setNewWeaponTitle(e.target.value)}
                  className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-amber-500 font-mono"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">
                    {lang === 'ru' ? 'Игра (Снайпинг: Arma 3 / Reforger):' : 'Game:'}
                  </label>
                  <select
                    value={newWeaponTag}
                    onChange={(e) => setNewWeaponTag(e.target.value)}
                    className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-amber-500 font-mono"
                  >
                    <option value="Arma Reforger">Arma Reforger</option>
                    <option value="Arma 3">Arma 3</option>
                  </select>
                </div>

                <div>
                  <label className="block text-slate-400 mb-1">
                    {lang === 'ru' ? 'Калибр:' : 'Caliber:'}
                  </label>
                  <input
                    type="text"
                    required
                    value={newWeaponCaliber}
                    onChange={(e) => setNewWeaponCaliber(e.target.value)}
                    className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-amber-500 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-slate-400 mb-1">V0 (м/с):</label>
                  <NumberInput
                    value={newWeaponV0}
                    onValueChange={setNewWeaponV0}
                    className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Drag (k):</label>
                  <NumberInput
                    step="0.00001"
                    value={newWeaponKDrag}
                    onValueChange={setNewWeaponKDrag}
                    className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 mb-1">Пуля (г):</label>
                  <NumberInput
                    step="0.1"
                    value={newWeaponBulletWeight}
                    onValueChange={setNewWeaponBulletWeight}
                    className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-400 mb-1">
                  {lang === 'ru' ? 'Описание и рекомендации:' : 'Description:'}
                </label>
                <textarea
                  rows={2}
                  placeholder="Рекомендуемый прицел, дистанции эффективной стрельбы..."
                  value={newWeaponDesc}
                  onChange={(e) => setNewWeaponDesc(e.target.value)}
                  className="w-full bg-[#14161d] border border-[#2c303d] p-2 text-slate-100 focus:outline-none focus:border-amber-500 font-mono"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#2c303d]">
                <button
                  type="button"
                  onClick={() => setIsWeaponModalOpen(false)}
                  className="px-3 py-1.5 bg-[#14161d] border border-[#2c303d] text-slate-400 hover:text-slate-200"
                >
                  {lang === 'ru' ? 'Отмена' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-500 text-white font-bold uppercase tracking-wider"
                >
                  {lang === 'ru' ? 'Опубликовать' : 'Publish'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
