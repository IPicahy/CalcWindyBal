import React from 'react';
import { Wind } from 'lucide-react';
import { Language, WindMode, WindParams } from '../types/ballistics';
import { NumberInput } from './NumberInput';

interface Props {
  windParams: WindParams;
  onChangeWindParams: (params: WindParams) => void;
  supportsWind: boolean;
  gameShortName: string;
  lang: Language;
  className?: string;
}

/**
 * Shared 3-mode wind controls panel used by both Sniper and Mortar calculators.
 */
export const WindControlsPanel: React.FC<Props> = ({
  windParams,
  onChangeWindParams,
  supportsWind,
  gameShortName,
  lang,
  className = 'bg-[#1f222b] border border-[#2c303d] rounded-lg p-3 space-y-2',
}) => {
  return (
    <div className={className}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2c303d] pb-1.5">
        <span className="text-xs text-slate-400 font-medium flex items-center gap-1.5">
          <Wind className="w-3.5 h-3.5 text-slate-400" />
          {lang === 'ru' ? 'Ветер' : 'Wind'}
          {!supportsWind && (
            <span className="text-[10px] font-mono bg-amber-950/60 text-amber-300 border border-amber-600/40 px-1.5 py-0.5 rounded">
              {lang === 'ru' ? `${gameShortName}: ветер=0 в игре` : `${gameShortName}: wind=0`}
            </span>
          )}
        </span>
        <div className="flex bg-[#16181f] p-0.5 rounded border border-[#2c303d] text-xs">
          {(['meteo', 'vector', 'cross'] as WindMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChangeWindParams({ ...windParams, tab: m })}
              className={`px-2 py-0.5 rounded capitalize ${
                windParams.tab === m ? 'bg-[#262934] text-white' : 'text-slate-400'
              }`}
            >
              {m === 'meteo'
                ? lang === 'ru'
                  ? 'Метео'
                  : 'Meteo'
                : m === 'vector'
                ? lang === 'ru'
                  ? 'Вектор'
                  : 'Vector'
                : lang === 'ru'
                ? 'Боковой'
                : 'Cross'}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-[54px] flex flex-col justify-center">
        {windParams.tab === 'meteo' && (
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">
                {lang === 'ru' ? 'Скорость (м/с):' : 'Speed (m/s):'}
              </label>
              <NumberInput
                step="0.5"
                value={windParams.wind_speed}
                onValueChange={(v) => onChangeWindParams({ ...windParams, wind_speed: v })}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 font-mono text-slate-100"
              />
            </div>
            <div>
              <label className="block text-slate-400 mb-1">
                {lang === 'ru' ? 'Откуда дует (°):' : 'Direction (FROM, °):'}
              </label>
              <NumberInput
                value={windParams.wind_dir}
                onValueChange={(v) => onChangeWindParams({ ...windParams, wind_dir: v })}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 font-mono text-slate-100"
              />
            </div>
          </div>
        )}

        {windParams.tab === 'vector' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <div>
              <label className="block text-slate-400 mb-1">
                {lang === 'ru' ? 'Боковой (м/с):' : 'Crosswind (m/s):'}
              </label>
              <div className="flex items-center gap-1.5">
                <NumberInput
                  step="0.5"
                  value={windParams.kac_cross}
                  onValueChange={(v) => onChangeWindParams({ ...windParams, kac_cross: v })}
                  className="w-16 bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 font-mono text-slate-100"
                />
                <select
                  value={windParams.kac_cross_dir}
                  onChange={(e) =>
                    onChangeWindParams({ ...windParams, kac_cross_dir: e.target.value as 'LEFT' | 'RIGHT' })
                  }
                  className="flex-1 min-w-0 bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 text-slate-100"
                >
                  <option value="LEFT">&lt;&lt; {lang === 'ru' ? 'Влево' : 'Left'}</option>
                  <option value="RIGHT">{lang === 'ru' ? 'Вправо' : 'Right'} &gt;&gt;</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1">
                {lang === 'ru' ? 'Прямой (м/с):' : 'Head/Tail (m/s):'}
              </label>
              <div className="flex items-center gap-1.5">
                <NumberInput
                  step="0.5"
                  value={windParams.kac_head}
                  onValueChange={(v) => onChangeWindParams({ ...windParams, kac_head: v })}
                  className="w-16 bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 font-mono text-slate-100"
                />
                <select
                  value={windParams.kac_head_dir}
                  onChange={(e) =>
                    onChangeWindParams({ ...windParams, kac_head_dir: e.target.value as 'HEAD' | 'TAIL' })
                  }
                  className="flex-1 min-w-0 bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 text-slate-100"
                >
                  <option value="HEAD">↑ {lang === 'ru' ? 'Встречный' : 'Headwind'}</option>
                  <option value="TAIL">↓ {lang === 'ru' ? 'Попутный' : 'Tailwind'}</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {windParams.tab === 'cross' && (
          <div className="flex items-center justify-between gap-3 text-xs">
            <div className="flex-1">
              <label className="block text-slate-400 mb-1">
                {lang === 'ru' ? 'Снос (м/с):' : 'Drift (m/s):'}
              </label>
              <NumberInput
                step="0.5"
                value={windParams.cw_speed}
                onValueChange={(v) => onChangeWindParams({ ...windParams, cw_speed: v })}
                className="w-full bg-[#16181f] border border-[#2c303d] rounded px-2 py-1 font-mono text-slate-100"
              />
            </div>
            <div className="flex-1">
              <label className="block text-slate-400 mb-1">
                {lang === 'ru' ? 'Откуда:' : 'From:'}
              </label>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeWindParams({ ...windParams, cw_dir: 'LEFT' })}
                  className={`flex-1 py-1 rounded border ${
                    windParams.cw_dir === 'LEFT'
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-[#16181f] border-[#2c303d] text-slate-400'
                  }`}
                >
                  {lang === 'ru' ? 'Слева' : 'Left'}
                </button>
                <button
                  type="button"
                  onClick={() => onChangeWindParams({ ...windParams, cw_dir: 'RIGHT' })}
                  className={`flex-1 py-1 rounded border ${
                    windParams.cw_dir === 'RIGHT'
                      ? 'bg-blue-600 border-blue-500 text-white'
                      : 'bg-[#16181f] border-[#2c303d] text-slate-400'
                  }`}
                >
                  {lang === 'ru' ? 'Справа' : 'Right'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
