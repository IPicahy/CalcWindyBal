import React, { useEffect, useMemo, useRef, useState } from 'react';
import { GameId, Language, UnitType, WeaponProfile } from '../../types/ballistics';
import { getMradFromTable, MRAD_TO_MOA } from '../../engine/ballistics';
import { getGameConfig } from '../../engine/games';
import { GameFeatureGuard } from '../GameFeatureGuard';
import { NumberInput } from '../NumberInput';

interface ReticleSectionProps {
  profile: WeaponProfile;
  unitType: UnitType;
  crosswind: number;
  activeDistance?: number;
  onSelectDistance?: (dist: number) => void;
  lang: Language;
  className?: string;
}

const RETICLE_DISTANCES = Array.from({ length: 15 }, (_, i) => (i + 1) * 100);

export const ReticleAndTableSection: React.FC<ReticleSectionProps> = React.memo(({
  profile,
  unitType,
  crosswind,
  activeDistance,
  onSelectDistance,
  lang,
  className = 'grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-4 text-slate-200',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [zoomScale, setZoomScale] = useState<number>(0.7);
  const [turretElevation, setTurretElevation] = useState<number>(0);
  const [selectedDistance, setSelectedDistance] = useState<number | null>(null);
  const highlightedDistance =
    selectedDistance ??
    (activeDistance ? Math.max(100, Math.min(1500, Math.round(activeDistance / 100) * 100)) : null);

  const isMoa = unitType === 'MOA';
  const unitMult = isMoa ? MRAD_TO_MOA : 1.0;
  const unitName = isMoa ? 'MOA' : 'MRAD';

  const v0 = Math.max(50, profile.v0 || 850);
  const kAero = Math.max(0.000001, (profile.k_drag || 0.2) / 1000.0);
  const windFactor = profile.wind_factor || 1.0;

  const ballisticRows = useMemo(() => {
    const baseZeroMrad = getMradFromTable(100, profile.scope_table);
    return RETICLE_DISTANCES.map((dist) => {
      const baseTargetMrad = getMradFromTable(dist, profile.scope_table);
      const dropMrad = baseTargetMrad - baseZeroMrad;
      const expArg = Math.min(50, kAero * dist);
      const tof = (Math.exp(expArg) - 1) / (kAero * v0);
      const driftMeters = crosswind * (tof - dist / v0) * windFactor;
      const driftMrad = dist > 0 ? (driftMeters * 1000) / dist : 0;
      const vel = v0 / Math.exp(expArg);

      return {
        distance: dist,
        dropMrad,
        dropDisplay: dropMrad * unitMult,
        driftMrad,
        driftDisplay: driftMrad * unitMult,
        timeOfFlight: tof,
        velocity: vel,
      };
    });
  }, [profile.scope_table, kAero, v0, crosswind, windFactor, unitMult]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = 400;
    const height = 400;
    if (canvas.width !== width * dpr || canvas.height !== height * dpr) {
      canvas.width = width * dpr;
      canvas.height = height * dpr;
    }

    const cx = width / 2;
    const cy = height / 2;
    const radius = Math.min(width, height) / 2 - 15;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#272b38';
    ctx.stroke();
    ctx.clip();

    const rangeUnits = isMoa ? 35.0 : 10.0;
    const pxPerUnit = (radius / rangeUnits) * zoomScale;

    // Crosshairs
    ctx.strokeStyle = '#181a22';
    ctx.lineWidth = 1.2;

    ctx.beginPath();
    ctx.moveTo(cx, cy - radius);
    ctx.lineTo(cx, cy + radius);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(cx - radius, cy);
    ctx.lineTo(cx + radius, cy);
    ctx.stroke();

    // Center dot
    ctx.beginPath();
    ctx.arc(cx, cy, 2, 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();

    ctx.font = '10px -apple-system, BlinkMacSystemFont, sans-serif';
    ctx.fillStyle = '#475569';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const maxUnits = Math.ceil(radius / pxPerUnit);

    // Horizontal hashes
    for (let i = 1; i <= maxUnits; i++) {
      if (isMoa && i % 2 !== 0) continue;
      const pxOffset = i * pxPerUnit;
      const isMajor = isMoa ? i % 10 === 0 : i % 5 === 0;
      const tickH = isMajor ? 8 : 4;

      ctx.beginPath();
      ctx.moveTo(cx + pxOffset, cy - tickH);
      ctx.lineTo(cx + pxOffset, cy + tickH);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx - pxOffset, cy - tickH);
      ctx.lineTo(cx - pxOffset, cy + tickH);
      ctx.stroke();

      if (isMajor || (!isMoa && i % 2 === 0)) {
        ctx.fillText(String(i), cx + pxOffset, cy - tickH - 7);
        ctx.fillText(String(i), cx - pxOffset, cy - tickH - 7);
      }
    }

    // Vertical hashes
    for (let i = 1; i <= maxUnits; i++) {
      if (isMoa && i % 2 !== 0) continue;
      const pyOffset = i * pxPerUnit;
      const isMajor = isMoa ? i % 10 === 0 : i % 5 === 0;
      const tickW = isMajor ? 8 : 4;

      ctx.beginPath();
      ctx.moveTo(cx - tickW, cy - pyOffset);
      ctx.lineTo(cx + tickW, cy - pyOffset);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx - tickW, cy + pyOffset);
      ctx.lineTo(cx + tickW, cy + pyOffset);
      ctx.stroke();

      if (isMajor || (!isMoa && i % 2 === 0)) {
        ctx.fillText(String(i), cx + tickW + 8, cy + pyOffset);
      }

      if (i <= 15) {
        const dotsCount = Math.min(i, 8);
        ctx.fillStyle = 'rgba(30, 41, 59, 0.4)';
        for (let d = 1; d <= dotsCount; d++) {
          const dotStep = isMoa ? d * 4 : d * 1;
          const dotPx = dotStep * pxPerUnit;
          ctx.beginPath();
          ctx.arc(cx + dotPx, cy + pyOffset, 1.2, 0, Math.PI * 2);
          ctx.arc(cx - dotPx, cy + pyOffset, 1.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Trajectory Points
    const points: { x: number; y: number; dist: number; color: string; isMajor: boolean }[] = [];

    ballisticRows.forEach((row, idx) => {
      const adjustedDrop = row.dropDisplay - turretElevation;
      const pxX = cx + row.driftDisplay * pxPerUnit;
      const pxY = cy + adjustedDrop * pxPerUnit;

      const t = idx / (ballisticRows.length - 1);
      const r = Math.round(34 + t * (239 - 34));
      const g = Math.round(197 - t * (197 - 68));
      const b = Math.round(94 - t * (94 - 68));
      const color = `rgb(${r}, ${g}, ${b})`;

      points.push({
        x: pxX,
        y: pxY,
        dist: row.distance,
        color,
        isMajor: row.distance % 200 === 0,
      });
    });

    if (points.length >= 2) {
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(234, 88, 12, 0.7)';
      ctx.lineWidth = 1.8;
      ctx.moveTo(points[0].x, points[0].y);
      for (let i = 1; i < points.length; i++) {
        ctx.lineTo(points[i].x, points[i].y);
      }
      ctx.stroke();
    }

    points.forEach((pt) => {
      const dx = pt.x - cx;
      const dy = pt.y - cy;
      if (Math.sqrt(dx * dx + dy * dy) > radius - 10) return;

      const isSelected = highlightedDistance === pt.dist;

      ctx.beginPath();
      ctx.arc(pt.x, pt.y, isSelected ? 5 : pt.isMajor ? 3.5 : 2.5, 0, Math.PI * 2);
      ctx.fillStyle = isSelected ? '#2563eb' : pt.color;
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = isSelected ? 'bold 11px sans-serif' : '9px sans-serif';
      ctx.fillText(`${pt.dist}m`, pt.x + 16, pt.y - 2);
    });

    ctx.restore();
  }, [zoomScale, turretElevation, isMoa, ballisticRows, profile, highlightedDistance]);

  return (
    <div className={className}>
      {/* Reticle Canvas & Controls */}
      <div className="lg:col-span-6 bg-[#1f222b] border border-[#2c303d] rounded-lg p-4 flex flex-col items-center">
        <div className="flex items-center justify-between w-full mb-3 text-xs">
          <span className="font-semibold text-slate-300">
            {lang === 'ru' ? 'Прицельная сетка' : 'Scope Reticle'}
          </span>
          <span className="font-mono text-slate-400">
            {unitName} • {profile.name.split(' ')[0]}
          </span>
        </div>

        <div className="p-2 bg-[#12141a] rounded-full border border-[#2c303d]">
          <canvas ref={canvasRef} width={400} height={400} className="rounded-full max-w-full h-auto cursor-crosshair" />
        </div>

        <div className="w-full mt-3 space-y-2.5 bg-[#16181f] p-3 rounded border border-[#2c303d] text-xs">
          <div className="flex items-center justify-between">
            <span className="text-slate-400">{lang === 'ru' ? 'Кратность (Zoom):' : 'Zoom:'}</span>
            <div className="flex items-center gap-2">
              <input
                type="range"
                min="0.3"
                max="2.0"
                step="0.05"
                value={zoomScale}
                onChange={(e) => setZoomScale(parseFloat(e.target.value))}
                className="w-28 accent-blue-500 cursor-pointer"
              />
              <span className="font-mono text-slate-300 w-10 text-right">
                {(zoomScale * 15).toFixed(1)}x
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-[#2c303d] pt-2">
            <span className="text-slate-400">{lang === 'ru' ? 'Барабанчик вертикали:' : 'Turret Elevation:'}</span>
            <div className="flex items-center gap-2">
              <NumberInput
                step="0.1"
                value={turretElevation}
                onValueChange={setTurretElevation}
                className="w-16 bg-[#1f222b] border border-[#2c303d] rounded px-1.5 py-0.5 text-center font-mono text-xs"
              />
              <span className="text-slate-400">{unitName}</span>
              {turretElevation !== 0 && (
                <button
                  onClick={() => setTurretElevation(0)}
                  className="text-[11px] text-slate-400 hover:text-white px-1.5 py-0.5 rounded bg-[#262934]"
                >
                  {lang === 'ru' ? 'Сброс' : 'Reset'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Ballistic Table */}
      <div className="lg:col-span-6 bg-[#1f222b] border border-[#2c303d] rounded-lg p-4 flex flex-col">
        <div className="flex items-center justify-between mb-3 text-xs">
          <span className="font-semibold text-slate-300">
            {lang === 'ru' ? 'Таблица поправок' : 'Ballistic Drop Table'}
          </span>
          <span className="text-slate-400 font-mono">
            {lang === 'ru' ? 'Ветер:' : 'Wind:'} {crosswind.toFixed(1)} м/с
          </span>
        </div>

        <div className="overflow-x-auto flex-1 max-h-[480px] rounded border border-[#2c303d]">
          <table className="w-full text-xs text-left">
            <thead className="bg-[#16181f] text-slate-400 font-medium sticky top-0 border-b border-[#2c303d]">
              <tr>
                <th className="py-2 px-3">{lang === 'ru' ? 'Дист (м)' : 'Dist (m)'}</th>
                <th className="py-2 px-3">{lang === 'ru' ? 'Падение' : 'Drop'} ({unitName})</th>
                <th className="py-2 px-3">{lang === 'ru' ? 'Снос' : 'Drift'} ({unitName})</th>
                <th className="py-2 px-3">{lang === 'ru' ? 'Время (с)' : 'Time (s)'}</th>
                <th className="py-2 px-3">{lang === 'ru' ? 'V (м/с)' : 'Vel (m/s)'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#272b38] font-mono">
              {ballisticRows.map((row) => {
                const isSelected = highlightedDistance === row.distance;
                return (
                  <tr
                    key={row.distance}
                    onClick={() => {
                      setSelectedDistance(row.distance);
                      onSelectDistance?.(row.distance);
                    }}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-900/40 text-blue-200' : 'hover:bg-[#252834] text-slate-300'
                    }`}
                  >
                    <td className="py-1.5 px-3 font-semibold text-slate-100">{row.distance}</td>
                    <td className="py-1.5 px-3 text-blue-400">{row.dropDisplay.toFixed(1)}</td>
                    <td className="py-1.5 px-3 text-amber-400">{row.driftDisplay.toFixed(1)}</td>
                    <td className="py-1.5 px-3 text-slate-400">{row.timeOfFlight.toFixed(2)}</td>
                    <td className="py-1.5 px-3 text-slate-400">{Math.round(row.velocity)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
});

interface Props {
  activeGame: GameId;
  onChangeGame: (game: GameId) => void;
  onSwitchTab: (tabKey: string) => void;
  profile: WeaponProfile;
  unitType: UnitType;
  crosswind: number;
  windSpeed: number;
  windDir: number;
  targetAzimuth: number;
  lang: Language;
}

export const ReticleTab: React.FC<Props> = ({
  activeGame,
  onChangeGame,
  onSwitchTab,
  profile,
  unitType,
  crosswind,
  lang,
}) => {
  if (!getGameConfig(activeGame).supportsSniper) {
    return (
      <GameFeatureGuard
        feature="reticle"
        activeGame={activeGame}
        lang={lang}
        onChangeGame={onChangeGame}
        onSwitchTab={onSwitchTab}
      />
    );
  }

  return (
    <ReticleAndTableSection
      profile={profile}
      unitType={unitType}
      crosswind={crosswind}
      lang={lang}
      className="grid grid-cols-1 lg:grid-cols-12 gap-4 p-4 text-slate-200"
    />
  );
};
