import React from 'react';
import { AlertTriangle, Compass, Crosshair } from 'lucide-react';
import { GameId, Language } from '../types/ballistics';
import { getGameConfig } from '../engine/games';

export type GuardedFeature = 'mortar' | 'sniper' | 'reticle' | 'editor';

interface Props {
  feature: GuardedFeature;
  activeGame: GameId;
  lang: Language;
  onChangeGame: (game: GameId) => void;
  onSwitchTab: (tabKey: string) => void;
}

export const GameFeatureGuard: React.FC<Props> = ({
  feature,
  activeGame,
  lang,
  onChangeGame,
  onSwitchTab,
}) => {
  const isRu = lang === 'ru';
  const gameConfig = getGameConfig(activeGame);

  if (feature === 'mortar') {
    return (
      <div className="max-w-3xl mx-auto p-4 sm:p-8 text-slate-200 font-mono">
        <div className="bg-[#191b22] border border-amber-500/40 p-6 sm:p-8 space-y-5 shadow-2xl">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-7 h-7 text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <div className="text-[11px] uppercase tracking-wider text-amber-400 font-bold">
                {isRu
                  ? `ИГРА: ${gameConfig.name} • МИНОМЁТЫ ОТКЛЮЧЕНЫ`
                  : `GAME: ${gameConfig.name} • MORTARS DISABLED`}
              </div>
              <h2 className="text-lg sm:text-xl font-black text-slate-100">
                {isRu
                  ? `Миномётный калькулятор недоступен для ${gameConfig.name}`
                  : `Mortar Calculator is disabled for ${gameConfig.name}`}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 font-sans leading-relaxed">
                {isRu
                  ? `Для ${gameConfig.name} миномётные таблицы скрыты, чтобы не вводить расчёт в заблуждение. Выберите игру с поддержкой артиллерии (Arma Reforger или Squad) или перейдите к доступным инструментам.`
                  : `Mortar fire control is disabled for ${gameConfig.name} to avoid ballistic confusion. Switch to Arma Reforger or Squad below, or open available tools.`}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onChangeGame('squad')}
              className="px-4 py-2.5 bg-amber-600 hover:bg-amber-500 text-black font-bold text-xs uppercase tracking-wider cursor-pointer"
            >
              {isRu ? 'Переключить на Squad (Миномёт UE4)' : 'Switch to Squad Mortars'}
            </button>
            <button
              type="button"
              onClick={() => onChangeGame('arma_reforger')}
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs uppercase tracking-wider cursor-pointer"
            >
              {isRu ? 'Переключить на Arma Reforger' : 'Switch to Arma Reforger'}
            </button>
            {gameConfig.supportsSniper ? (
              <button
                type="button"
                onClick={() => onSwitchTab('sniper')}
                className="px-4 py-2.5 bg-[#222532] hover:bg-[#2b3040] border border-[#2c303d] text-slate-200 font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                {isRu ? 'Перейти к Снайперу →' : 'Go to Sniper →'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onSwitchTab('map')}
                className="px-4 py-2.5 bg-[#222532] hover:bg-[#2b3040] border border-[#2c303d] text-slate-200 font-bold text-xs uppercase tracking-wider cursor-pointer"
              >
                {isRu ? 'Замер по карте (Метры) →' : 'Map Measure (Meters) →'}
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  const featureTitleRu =
    feature === 'reticle'
      ? `Баллистическая сетка MRAD/MOA доступна только для Arma`
      : feature === 'editor'
      ? `Редактор профилей MRAD/MOA доступен только для Arma`
      : `Снайперский калькулятор MRAD/MOA доступен только для Arma`;

  const featureTitleEn =
    feature === 'reticle'
      ? `MRAD/MOA Reticle Visualizer is ARMA-only`
      : feature === 'editor'
      ? `MRAD/MOA Rifle Profile Editor is ARMA-only`
      : `Sniper MRAD/MOA Calculator is ARMA-only`;

  return (
    <div className="max-w-3xl mx-auto p-4 sm:p-8 text-slate-200 font-mono">
      <div className="bg-[#191b22] border border-cyan-500/40 p-6 sm:p-8 space-y-5 shadow-2xl">
        <div className="flex items-start gap-3">
          <Crosshair className="w-7 h-7 text-cyan-400 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <div className="text-[11px] uppercase tracking-wider text-cyan-400 font-bold">
              {isRu
                ? `ИГРА: ${gameConfig.name} • ТОЛЬКО МЕТРЫ (100 / 200 / 300 М)`
                : `GAME: ${gameConfig.name} • METERS ZEROING ONLY`}
            </div>
            <h2 className="text-lg sm:text-xl font-black text-slate-100">
              {isRu ? featureTitleRu : featureTitleEn}
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 font-sans leading-relaxed">
              {isRu
                ? `В ${gameConfig.name} у прицелов нет поправок в MRAD/MOA — дальность выставляется прямым зероингом по дистанции (100, 200, 300 м и т.д.). Используйте «Замер по карте» для быстрого определения дистанции в метрах и азимута${gameConfig.supportsMortar ? ' (или «Миномёт» для расчётов артиллерии Squad)' : ''}.`
                : `In ${gameConfig.name}, optics do not use MRAD/MOA clicks — sights zero directly in 100m, 200m, 300m steps. Use Map Measure for instant meter range & azimuth${gameConfig.supportsMortar ? ' (or Mortar Calculator for Squad artillery)' : ''}.`}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => onSwitchTab('map')}
            className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-500 text-black font-bold text-xs uppercase tracking-wider cursor-pointer flex items-center gap-1.5"
          >
            <Compass className="w-4 h-4" />
            {isRu ? 'Замер по карте (Метры) →' : 'Map Measure (Meters) →'}
          </button>
          {gameConfig.supportsMortar && (
            <button
              type="button"
              onClick={() => onSwitchTab('mortar')}
              className="px-4 py-2.5 bg-amber-600 hover:bg-amber-500 text-black font-bold text-xs uppercase tracking-wider cursor-pointer"
            >
              {isRu ? 'Миномёт Squad →' : 'Squad Mortar →'}
            </button>
          )}
          <button
            type="button"
            onClick={() => onChangeGame('arma_reforger')}
            className="px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs uppercase tracking-wider cursor-pointer"
          >
            {isRu ? 'Arma Reforger (MRAD/MOA)' : 'Arma Reforger (MRAD/MOA)'}
          </button>
          <button
            type="button"
            onClick={() => onChangeGame('arma3')}
            className="px-4 py-2.5 bg-emerald-700 hover:bg-emerald-600 text-white font-bold text-xs uppercase tracking-wider cursor-pointer"
          >
            {isRu ? 'Arma 3 (MRAD/MOA)' : 'Arma 3 (MRAD/MOA)'}
          </button>
        </div>
      </div>
    </div>
  );
};
