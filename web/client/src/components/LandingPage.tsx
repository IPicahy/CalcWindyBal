import React, { useState } from 'react';
import {
  Crosshair,
  Flame,
  Map as MapIcon,
  Radio,
  Database,
  Users,
  ArrowRight,
  CheckCircle2,
  Layers,
  Zap,
  Sliders,
  Compass,
  PictureInPicture,
  Globe,
  RadioTower,
  BookOpen,
} from 'lucide-react';
import { GameId, Language } from '../types/ballistics';
import { GAME_CONFIGS } from '../engine/games';
import { PageKey } from '../routes';
import { AppLink } from './AppLink';
import { GuideSectionId } from './GuideModal';

interface Props {
  activeGame: GameId;
  lang: Language;
  onNavigate: (page: PageKey) => void;
  onTogglePiP?: () => void;
  isPiPActive?: boolean;
  onOpenGuide?: (section?: GuideSectionId) => void;
}

export const LandingPage: React.FC<Props> = ({
  activeGame,
  lang,
  onNavigate,
  onTogglePiP,
  isPiPActive = false,
  onOpenGuide,
}) => {
  const supportsMortar = GAME_CONFIGS[activeGame].supportsMortar;
  const supportsSniper = GAME_CONFIGS[activeGame].supportsSniper;
  const [activeScenario, setActiveScenario] = useState<'sniper' | 'map' | 'mortar' | 'network'>('sniper');
  const effectiveScenario: 'sniper' | 'map' | 'mortar' | 'network' =
    !supportsSniper && activeScenario === 'sniper'
      ? supportsMortar
        ? 'mortar'
        : 'map'
      : !supportsMortar && activeScenario === 'mortar'
      ? supportsSniper
        ? 'sniper'
        : 'map'
      : activeScenario;
  const [skipLandingNextTime, setSkipLandingNextTime] = useState<boolean>(() => {
    return localStorage.getItem('windy_calc_skip_landing') === 'true';
  });

  const isRu = lang === 'ru';

  const persistSkipPreference = () => {
    if (skipLandingNextTime) {
      localStorage.setItem('windy_calc_skip_landing', 'true');
    } else {
      localStorage.removeItem('windy_calc_skip_landing');
    }
  };

  const handleEnter = (page: PageKey) => {
    persistSkipPreference();
    onNavigate(page);
  };

  const handleCheckboxChange = (checked: boolean) => {
    setSkipLandingNextTime(checked);
    if (checked) {
      localStorage.setItem('windy_calc_skip_landing', 'true');
    } else {
      localStorage.removeItem('windy_calc_skip_landing');
    }
  };

  const modules = [
    {
      key: 'sniper' as PageKey,
      icon: Crosshair,
      iconColor: 'text-blue-400',
      badge: isRu ? 'СТРАНИЦА 01' : 'PAGE 01',
      title: isRu ? 'Снайпер (расчёт, сетка и таблица)' : 'Sniper (Solver, Reticle & Table)',
      tag: isRu ? 'MRAD / MOA • ВЕТЕР • СЕТКА' : 'MRAD / MOA • WIND • RETICLE',
      desc: isRu
        ? 'Расчёт вертикальных и горизонтальных поправок по дистанции, ветру, перепаду высот и завалу. Сразу на этой же странице показаны прицельная сетка с зумом и таблица падения пули от 100 до 1500 м.'
        : 'Elevation and windage holdovers by range, wind, elevation difference, and cant. Includes the scope reticle with zoom and a 100–1500m bullet drop table on the same page.',
      features: isRu
        ? ['Поправки в MRAD и MOA', 'Дальномер по ростовой фигуре', 'Прицельная сетка и таблица дистанций', 'Отправка расчёта стрелку']
        : ['MRAD & MOA corrections', 'Silhouette rangefinder', 'Scope reticle & drop table', 'Send solution to shooter'],
    },
    {
      key: 'mortar' as PageKey,
      icon: Flame,
      iconColor: 'text-amber-400',
      badge: isRu ? 'СТРАНИЦА 02' : 'PAGE 02',
      title: isRu ? 'Миномёты' : 'Mortars',
      tag: isRu ? '82-ММ • 120-ММ • 60-ММ • 81-ММ' : '82MM • 120MM • 60MM • 81MM',
      desc: isRu
        ? 'Расчёт угла возвышения и азимута для миномётов («Поднос», «Сани», M224, M252 и др.). Автоматический подбор порохового заряда, учёт общего ветра и перепада высот, расчёт для нескольких позиций.'
        : 'Elevation and azimuth calculator for mortars (Podnos, Sani, M224, M252, etc.). Auto charge selection, shared wind and elevation diff settings, and multi-position support.',
      features: isRu
        ? ['Угол возвышения (милы и градусы)', 'Авто-подбор заряда', 'Время полёта мины в секундах', 'Одновременный залп (TOT)']
        : ['Elevation in mils & degrees', 'Auto charge selection', 'Shell flight time in seconds', 'Simultaneous impact (TOT)'],
    },
    {
      key: 'map' as PageKey,
      icon: MapIcon,
      iconColor: 'text-emerald-400',
      badge: isRu ? 'СТРАНИЦА 03' : 'PAGE 03',
      title: isRu ? 'Карта и замер' : 'Map & Measure',
      tag: isRu ? 'КАРТЫ ИГР • МАСШТАБ • ЛИНЕЙКА' : 'GAME MAPS • SCALE • RULER',
      desc: isRu
        ? 'Готовые карты локаций или загрузка своего скриншота из файла и буфера обмена. Линейка помогает откалибровать масштаб, измерить дистанцию и азимут и сразу передать их в расчёт.'
        : 'Built-in game maps or upload/paste your own screenshot. Calibrate scale, measure distance and azimuth, and transfer coordinates straight into the calculator.',
      features: isRu
        ? ['Загрузка или вставка скриншота карты', 'Замер дистанции и азимута', 'Расстановка нескольких позиций', 'Передача замеров в расчёт в 1 клик']
        : ['Upload or paste map screenshot', 'Distance & azimuth ruler', 'Multiple position markers', '1-click transfer to calculator'],
    },
    {
      key: 'network' as PageKey,
      icon: Radio,
      iconColor: 'text-indigo-400',
      badge: isRu ? 'СТРАНИЦА 04' : 'PAGE 04',
      title: isRu ? 'Связь (Споттер — Стрелок)' : 'Spotter — Shooter Network',
      tag: isRu ? 'КОД КОМНАТЫ • СИНХРОНИЗАЦИЯ • HUD' : 'ROOM CODE • SYNC • HUD',
      desc: isRu
        ? 'Совместная комната по 4-значному коду или ссылке. Споттер вводит замеры на ПК, а стрелок сразу получает готовые поправки на телефоне или втором экране со звуковым сигналом.'
        : 'Shared room via a 4-character code or link. The spotter enters measurements on PC and the shooter receives corrections on a phone or second screen with a sound alert.',
      features: isRu
        ? ['Комнаты по 4-значному коду', 'Крупный экран для телефона (HUD)', 'Звуковой сигнал новой цели', 'Общий ветер и цели отряда']
        : ['4-character room codes', 'Mobile-friendly shooter HUD', 'Sound alert on new target', 'Shared squad wind & targets'],
    },
    {
      key: 'editor' as PageKey,
      icon: Database,
      iconColor: 'text-purple-400',
      badge: isRu ? 'СТРАНИЦА 05' : 'PAGE 05',
      title: isRu ? 'Редактор профилей оружия' : 'Weapon Profile Editor',
      tag: isRu ? 'НАСТРОЙКА КРИВОЙ • JSON' : 'DROP CURVE • JSON',
      desc: isRu
        ? 'Добавление и настройка своих винтовок. По 2–3 пристрелянным дистанциям калькулятор достроит таблицу падения пули до 2000 м и покажет график.'
        : 'Create and edit custom rifle profiles. Enter 2–3 known distances and the calculator builds the drop curve up to 2000m with a chart.',
      features: isRu
        ? ['Расчёт кривой до 2000 м', 'График падения пули', 'Экспорт и импорт JSON', 'Сохранение в базу данных']
        : ['Curve extrapolation to 2000m', 'Visual drop chart', 'JSON export & import', 'Database persistence'],
    },
  ];

  return (
    <div className="flex flex-col font-sans select-none">
      {/* ================================================================= */}
      {/* MAIN CONTENT                                                      */}
      {/* ================================================================= */}
      <div className="flex-1 max-w-6xl w-full mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-8">
        
        {/* HERO BANNER */}
        <div className="relative p-6 sm:p-10 bg-gradient-to-br from-[#1b1f2b] via-[#161822] to-[#12131a] border border-[#2e3446] shadow-2xl overflow-hidden">
          <div className="absolute -right-12 -top-12 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="absolute right-12 bottom-0 w-64 h-64 bg-emerald-500/5 rounded-full blur-2xl pointer-events-none" />

          <div className="relative z-10 max-w-4xl space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-0.5 bg-blue-600/20 text-blue-400 border border-blue-500/40 text-[10px] font-mono font-bold uppercase tracking-wider">
                WINDY CALC • v2.0
              </span>
              <span className="px-2.5 py-0.5 bg-indigo-950/40 text-indigo-400 border border-indigo-500/30 text-[10px] font-mono font-bold flex items-center gap-1">
                <RadioTower className="w-3.5 h-3.5" />
                {isRu ? 'ОБЩАЯ КОМНАТА ОТРЯДА' : 'SQUAD ROOM SYNC'}
              </span>
            </div>

            <h1 className="text-2xl sm:text-4xl md:text-5xl font-extrabold tracking-tight font-mono text-slate-100 uppercase leading-tight">
              {isRu
                ? 'Баллистический калькулятор для игр'
                : 'Ballistic Calculator for Games'}
            </h1>

            <p className="text-sm sm:text-base text-slate-300 font-sans leading-relaxed">
              {isRu
                ? 'Windy Calc помогает быстро посчитать поправки для снайперской винтовки и миномёта, измерить дистанцию по карте и передать данные напарнику. Выберите нужный раздел в меню сверху или ниже.'
                : 'Windy Calc helps calculate rifle and mortar corrections, measure distance on maps, and share data with a teammate. Choose any section above or below.'}
            </p>

            {/* Main Action Links */}
            <div className="pt-2 flex flex-wrap items-center gap-2.5">
              {supportsSniper && (
                <AppLink
                  to="sniper"
                  onNavigate={handleEnter}
                  className="px-5 py-3 bg-blue-600 hover:bg-blue-500 text-white font-mono uppercase tracking-wider font-bold text-xs sm:text-sm flex items-center gap-2.5 border border-blue-400/40 shadow-xl shadow-blue-600/30 transition-all cursor-pointer active:scale-95"
                >
                  <Crosshair className="w-4 h-4 sm:w-5 sm:h-5" />
                  <span>{isRu ? 'СНАЙПЕР-КАЛЬКУЛЯТОР' : 'SNIPER SOLVER'}</span>
                  <ArrowRight className="w-4 h-4" />
                </AppLink>
              )}

              {supportsMortar && (
                <AppLink
                  to="mortar"
                  onNavigate={handleEnter}
                  className={
                    supportsSniper
                      ? 'px-4 py-3 bg-[#20232e] hover:bg-[#282d3b] text-slate-200 hover:text-amber-400 font-mono uppercase tracking-wider font-bold text-xs sm:text-sm flex items-center gap-2 border border-[#2e3446] transition-all cursor-pointer'
                      : 'px-5 py-3 bg-amber-600 hover:bg-amber-500 text-black font-mono uppercase tracking-wider font-bold text-xs sm:text-sm flex items-center gap-2.5 border border-amber-400/40 shadow-xl shadow-amber-600/20 transition-all cursor-pointer active:scale-95'
                  }
                >
                  <Flame className={supportsSniper ? 'w-4 h-4 text-amber-400' : 'w-4 h-4 sm:w-5 sm:h-5'} />
                  <span>{isRu ? 'Минометы' : 'Mortars'}</span>
                  {!supportsSniper && <ArrowRight className="w-4 h-4" />}
                </AppLink>
              )}

              <AppLink
                to="map"
                onNavigate={handleEnter}
                className={
                  !supportsSniper && !supportsMortar
                    ? 'px-5 py-3 bg-emerald-600 hover:bg-emerald-500 text-black font-mono uppercase tracking-wider font-bold text-xs sm:text-sm flex items-center gap-2.5 border border-emerald-400/40 shadow-xl shadow-emerald-600/20 transition-all cursor-pointer active:scale-95'
                    : 'px-4 py-3 bg-[#20232e] hover:bg-[#282d3b] text-slate-200 hover:text-emerald-400 font-mono uppercase tracking-wider font-bold text-xs sm:text-sm flex items-center gap-2 border border-[#2e3446] transition-all cursor-pointer'
                }
              >
                <MapIcon className={!supportsSniper && !supportsMortar ? 'w-4 h-4 sm:w-5 sm:h-5' : 'w-4 h-4 text-emerald-400'} />
                <span>{isRu ? 'Карта / Замер' : 'Map / Measure'}</span>
                {!supportsSniper && !supportsMortar && <ArrowRight className="w-4 h-4" />}
              </AppLink>

              {supportsSniper && (
                <AppLink
                  to="editor"
                  onNavigate={handleEnter}
                  className="px-4 py-3 bg-[#20232e] hover:bg-[#282d3b] text-slate-200 hover:text-purple-400 font-mono uppercase tracking-wider font-bold text-xs sm:text-sm flex items-center gap-2 border border-[#2e3446] transition-all cursor-pointer"
                >
                  <Database className="w-4 h-4 text-purple-400" />
                  <span>{isRu ? 'Профили' : 'Profiles'}</span>
                </AppLink>
              )}

              <AppLink
                to="network"
                onNavigate={handleEnter}
                className="px-4 py-3 bg-[#20232e] hover:bg-[#282d3b] text-slate-200 hover:text-indigo-400 font-mono uppercase tracking-wider font-bold text-xs sm:text-sm flex items-center gap-2 border border-[#2e3446] transition-all cursor-pointer"
              >
                <Radio className="w-4 h-4 text-indigo-400" />
                <span>{isRu ? 'Связь (Сеть)' : 'Network'}</span>
              </AppLink>

              <AppLink
                to="hub"
                onNavigate={handleEnter}
                className="px-4 py-3 bg-[#20232e] hover:bg-[#282d3b] text-slate-200 hover:text-sky-400 font-mono uppercase tracking-wider font-bold text-xs sm:text-sm flex items-center gap-2 border border-[#2e3446] transition-all cursor-pointer"
              >
                <Globe className="w-4 h-4 text-sky-400" />
                <span>{isRu ? 'Хаб Сообщества' : 'Community Hub'}</span>
              </AppLink>

              {onOpenGuide && (
                <button
                  type="button"
                  onClick={() => onOpenGuide('quickstart')}
                  className="px-4 py-3 bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 hover:text-sky-200 font-mono uppercase tracking-wider font-bold text-xs sm:text-sm flex items-center gap-2 border border-sky-500/40 transition-all cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 text-sky-400" />
                  <span>{isRu ? 'Гайды: как пользоваться' : 'User Guides'}</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* SECTION: KEY HIGHLIGHTS */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-5 bg-[#171922] border border-[#262b3a] space-y-2.5">
            <div className="w-9 h-9 rounded bg-blue-600/15 border border-blue-500/30 flex items-center justify-center text-blue-400">
              <Zap className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold font-mono text-slate-100 uppercase tracking-wide">
              {isRu ? 'Быстрый расчёт поправок' : 'Fast Calculation'}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed font-sans">
              {isRu
                ? 'В играх (Squad, Arma, DayZ) неудобно сверяться с бумажными таблицами. Калькулятор сразу считает клики прицела с учётом дистанции, ветра, перепада высот и завала.'
                : 'In games (Squad, Arma, DayZ), paper charts slow you down. The calculator gives scope corrections right away for distance, wind, elevation diff, and cant.'}
            </p>
          </div>

          <div className="p-5 bg-[#171922] border border-[#262b3a] space-y-2.5">
            <div className="w-9 h-9 rounded bg-emerald-600/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400">
              <Compass className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold font-mono text-slate-100 uppercase tracking-wide">
              {isRu ? 'Замеры по карте' : 'Map Measurements'}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed font-sans">
              {isRu
                ? 'Загрузите файл карты, выберите встроенную карту или вставьте скриншот из буфера обмена. Линейка подгоняется под сетку (1 км / 300 м) и сразу определяет дальность и азимут.'
                : 'Pick a built-in map, upload an image, or paste a screenshot from clipboard. Calibrate the ruler to a map grid square to measure range and azimuth.'}
            </p>
          </div>

          <div className="p-5 bg-[#171922] border border-[#262b3a] space-y-2.5">
            <div className="w-9 h-9 rounded bg-indigo-600/15 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
              <Users className="w-5 h-5" />
            </div>
            <h2 className="text-sm font-bold font-mono text-slate-100 uppercase tracking-wide">
              {isRu ? 'Работа в паре' : 'Partner Sync'}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed font-sans">
              {isRu
                ? 'Споттер делает замеры на компьютере, а стрелок открывает на телефоне крупный экран поправок (HUD). Когда цель рассчитана и передана, телефон подаёт звуковой сигнал и показывает цифры.'
                : 'The spotter measures on PC while the shooter keeps a large HUD open on a phone. When a target is calculated and sent, the phone beeps and displays the numbers.'}
            </p>
          </div>
        </div>

        {/* SECTION: SITE MODULES */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#252834] pb-2">
            <div>
              <h2 className="text-base sm:text-lg font-bold font-mono text-slate-100 uppercase tracking-wider flex items-center gap-2">
                <Layers className="w-5 h-5 text-blue-400" />
                {isRu ? 'Разделы сайта' : 'Site Sections'}
              </h2>
              <p className="text-xs text-slate-400 font-mono">
                {isRu
                  ? 'Выберите нужный инструмент под вашу задачу:'
                  : 'Pick the tool you need:'}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {modules
              .filter((m) => {
                if (m.key === 'mortar') return supportsMortar;
                if (m.key === 'sniper' || m.key === 'editor') {
                  return supportsSniper;
                }
                return true;
              })
              .map((m) => {
              const Icon = m.icon;
              return (
                <div
                  key={m.key}
                  className="bg-[#181a24] hover:bg-[#1d202d] border border-[#262a38] hover:border-blue-500/50 p-4 sm:p-5 flex flex-col justify-between transition-all group"
                >
                  <div className="space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <div className="p-1.5 bg-[#202330] border border-[#2b3040]">
                          <Icon className={`w-4 h-4 ${m.iconColor}`} />
                        </div>
                        <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">
                          {m.badge}
                        </span>
                      </div>
                      <span className="text-[9px] font-mono px-1.5 py-0.5 bg-[#1f222e] text-blue-300 border border-[#2b3042]">
                        {m.tag}
                      </span>
                    </div>

                    <h3 className="text-sm font-bold font-mono text-slate-100 group-hover:text-blue-400 transition-colors">
                      {m.title}
                    </h3>

                    <p className="text-xs text-slate-400 leading-relaxed font-sans">
                      {m.desc}
                    </p>

                    <div className="pt-2 border-t border-[#232734] space-y-1">
                      {m.features.map((feat, i) => (
                        <div key={i} className="flex items-center gap-1.5 text-[11px] font-mono text-slate-300">
                          <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />
                          <span className="truncate">{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <AppLink
                    to={m.key}
                    onNavigate={handleEnter}
                    className="mt-4 w-full py-2 bg-[#202432] hover:bg-blue-600 hover:text-white text-slate-300 font-mono text-xs uppercase font-bold tracking-wider flex items-center justify-center gap-1.5 border border-[#2c3142] group-hover:border-blue-500/60 transition-all cursor-pointer"
                  >
                    <span>{isRu ? 'Перейти на страницу' : 'Open Page'}</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                  </AppLink>
                </div>
              );
            })}
          </div>

          {/* MODULE 06: COMMUNITY HUB FEATURED CARD */}
          <div className="bg-[#181a24] hover:bg-[#1d202d] border border-[#262a38] hover:border-sky-500/50 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-all group">
            <div className="space-y-2 max-w-3xl">
              <div className="flex flex-wrap items-center gap-2">
                <div className="p-1.5 bg-[#202330] border border-[#2b3040]">
                  <Globe className="w-4 h-4 text-sky-400" />
                </div>
                <span className="text-[10px] font-mono text-slate-400 uppercase font-bold">
                  {isRu ? 'СТРАНИЦА 06' : 'PAGE 06'}
                </span>
                <span className="text-[9px] font-mono px-1.5 py-0.5 bg-[#1f222e] text-sky-300 border border-[#2b3042]">
                  {isRu ? 'КАРТЫ • ЗАМЕРЫ • ОРУЖИЕ' : 'MAPS • MISSIONS • WEAPONS'}
                </span>
              </div>
              <h3 className="text-sm sm:text-base font-bold font-mono text-slate-100 group-hover:text-sky-400 transition-colors">
                {isRu ? 'Хаб Сообщества (общие карты и профили)' : 'Community Hub (Shared Maps & Profiles)'}
              </h3>
              <p className="text-xs text-slate-400 leading-relaxed font-sans">
                {isRu
                  ? 'Общая база карт, сохранённых замеров и профилей оружия от игроков. Можно загрузить готовые точки на карту или забрать профиль винтовки/миномёта в свой калькулятор в 1 клик.'
                  : 'Shared library of maps, saved measurements, and weapon profiles. Load target sets onto your map or import rifle and mortar profiles in 1 click.'}
              </p>
            </div>
            <AppLink
              to="hub"
              onNavigate={handleEnter}
              className="shrink-0 px-5 py-2.5 bg-[#202432] hover:bg-sky-600 hover:text-white text-slate-200 font-mono text-xs uppercase font-bold tracking-wider flex items-center justify-center gap-2 border border-[#2c3142] group-hover:border-sky-500/60 transition-all cursor-pointer"
            >
              <span>{isRu ? 'Открыть Хаб' : 'Open Hub'}</span>
              <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
            </AppLink>
          </div>
        </div>

        {/* SECTION: HOW IT WORKS */}
        <div className="bg-[#171922] border border-[#262a38] p-4 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#232734] pb-3">
            <div className="space-y-1">
              <h2 className="text-sm sm:text-base font-bold font-mono text-slate-100 uppercase tracking-wide flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-400" />
                {isRu ? 'Краткая памятка по работе' : 'Quick Workflow Guide'}
              </h2>
              <p className="text-xs text-slate-400 font-mono">
                {isRu ? 'Выберите нужный раздел:' : 'Choose a section:'}
              </p>
              {onOpenGuide && (
                <button
                  type="button"
                  onClick={() => onOpenGuide(activeScenario)}
                  className="inline-flex items-center gap-1.5 text-[11px] font-mono font-bold text-sky-400 hover:text-sky-300 transition-colors cursor-pointer pt-0.5"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{isRu ? 'Открыть подробный гайд по выбранному разделу →' : 'Open full guide for selected section →'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1 bg-[#13151b] p-1 border border-[#2c3142]">
              {supportsSniper && (
                <button
                  type="button"
                  onClick={() => setActiveScenario('sniper')}
                  className={`px-2.5 py-1 text-xs font-mono font-bold uppercase transition-colors ${
                    effectiveScenario === 'sniper'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {isRu ? 'Снайпер' : 'Sniper'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveScenario('map')}
                className={`px-2.5 py-1 text-xs font-mono font-bold uppercase transition-colors ${
                  effectiveScenario === 'map'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {isRu ? 'Карта' : 'Map'}
              </button>
              {supportsMortar && (
                <button
                  type="button"
                  onClick={() => setActiveScenario('mortar')}
                  className={`px-2.5 py-1 text-xs font-mono font-bold uppercase transition-colors ${
                    effectiveScenario === 'mortar'
                      ? 'bg-amber-600 text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {isRu ? 'Миномет' : 'Mortar'}
                </button>
              )}
              <button
                type="button"
                onClick={() => setActiveScenario('network')}
                className={`px-2.5 py-1 text-xs font-mono font-bold uppercase transition-colors ${
                  effectiveScenario === 'network'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {isRu ? 'Связка в паре' : 'Squad Link'}
              </button>
            </div>
          </div>

          {effectiveScenario === 'sniper' && supportsSniper && (
            <div className="space-y-3 font-mono text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-blue-400 block mb-1">1. Выбор винтовки и ввод дистанции</b>
                  <p className="text-slate-300 font-sans text-xs">
                    Выберите винтовку (СВ-98, М40, AWM, Barrett). Введите дальность до цели ползунком или цифровым полем.
                  </p>
                </div>
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-blue-400 block mb-1">2. Учет ветра и угла местности</b>
                  <p className="text-slate-300 font-sans text-xs">
                    Задайте ветер и угол встречи на графическом компасе, а также угол места цели (Look Angle) и завал ствола.
                  </p>
                </div>
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-blue-400 block mb-1">3. Ввод барабанов и выстрел</b>
                  <p className="text-slate-300 font-sans text-xs">
                    HUD покажет готовые команды («↓ ВНИЗ 4.8 MRAD», «← ВЛЕВО 1.2 MRAD») с кнопкой копирования в один клик.
                  </p>
                </div>
              </div>
            </div>
          )}

          {effectiveScenario === 'map' && (
            <div className="space-y-3 font-mono text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-emerald-400 block mb-1">1. Выбор или загрузка карты</b>
                  <p className="text-slate-300 font-sans text-xs">
                    Откройте встроенную карту игры или загрузите свой скриншот на странице «Карта / Замер».
                  </p>
                </div>
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-emerald-400 block mb-1">2. Калибровка масштаба</b>
                  <p className="text-slate-300 font-sans text-xs">
                    Для своего скриншота проведите отрезок по квадрату сетки (1 км или 300 м), чтобы задать масштаб.
                  </p>
                </div>
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-emerald-400 block mb-1">3. Замер дистанции и азимута</b>
                  <p className="text-slate-300 font-sans text-xs">
                    {supportsSniper
                      ? 'Поставьте точки стрелка и цели. Нажмите «В снайпер» — дальность и азимут сразу перенесутся в калькулятор.'
                      : 'Измерьте дистанцию А→Б в метрах (и ближайший шаг зероинга 100/200/300 м) — для Squad также доступен перенос «В миномёт →».'}
                  </p>
                </div>
              </div>
            </div>
          )}

          {effectiveScenario === 'mortar' && supportsMortar && (
            <div className="space-y-3 font-mono text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-amber-400 block mb-1">1. Выбор миномёта и параметров</b>
                  <p className="text-slate-300 font-sans text-xs">
                    Выберите миномёт (82-мм, 120-мм, 60-мм, 81-мм), укажите дальность и общие параметры ветра/высоты.
                  </p>
                </div>
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-amber-400 block mb-1">2. Авто-подбор заряда</b>
                  <p className="text-slate-300 font-sans text-xs">
                    Калькулятор автоматически выберет подходящий пороховой заряд (0–4) для нужной дистанции.
                  </p>
                </div>
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-amber-400 block mb-1">3. Прицел и время полёта</b>
                  <p className="text-slate-300 font-sans text-xs">
                    Вы получите угол возвышения (милы/градусы), время полёта мины в секундах и разброс (КВО).
                  </p>
                </div>
              </div>
            </div>
          )}

          {effectiveScenario === 'network' && (
            <div className="space-y-3 font-mono text-xs">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-indigo-400 block mb-1">1. Общая комната</b>
                  <p className="text-slate-300 font-sans text-xs">
                    Скопируйте 4-значный код комнаты или ссылку-приглашение и откройте на втором устройстве.
                  </p>
                </div>
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-indigo-400 block mb-1">2. Выбор роли</b>
                  <p className="text-slate-300 font-sans text-xs">
                    Один человек выбирает «Споттер» (замеры и расчёт), второй — «Стрелок» или «Миномётчик».
                  </p>
                </div>
                <div className="p-3 bg-[#13151b] border border-[#232734]">
                  <b className="text-indigo-400 block mb-1">3. Передача и экран HUD</b>
                  <p className="text-slate-300 font-sans text-xs">
                    При расчёте выноса или отправке цели экран стрелка сразу обновляется со звуковым сигналом.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* SECTION: DOCUMENT PIP */}
        <div className="p-4 sm:p-5 bg-[#171922] border border-[#262a38] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5 max-w-3xl">
            <h2 className="text-xs font-bold font-mono text-slate-200 uppercase tracking-wider flex items-center gap-2">
              <PictureInPicture className="w-4 h-4 text-emerald-400" />
              {isRu ? 'Плавающее окно поверх игр (PiP)' : 'Picture-in-Picture Overlay'}
            </h2>
            <p className="text-xs text-slate-400 leading-relaxed font-sans">
              {isRu
                ? 'В браузерах Chrome и Edge можно нажать кнопку «PiP» в шапке, чтобы открыть небольшое окно с текущими поправками поверх игры в оконном режиме без рамки.'
                : 'In Chrome and Edge you can click "PiP" in the header to open a small floating window with current holdovers on top of borderless games.'}
            </p>
          </div>
          {onTogglePiP && (
            <button
              type="button"
              onClick={onTogglePiP}
              className="shrink-0 px-4 py-2 bg-[#202432] hover:bg-[#282e3f] text-slate-200 hover:text-blue-400 font-mono text-xs uppercase font-bold flex items-center justify-center gap-2 border border-[#2c3142] transition-colors cursor-pointer"
            >
              <PictureInPicture className="w-4 h-4 text-blue-400" />
              <span>{isPiPActive ? (isRu ? 'Закрыть окно PiP' : 'Close PiP') : (isRu ? 'Проверить PiP' : 'Test PiP')}</span>
            </button>
          )}
        </div>

        {/* BOTTOM CTA BAR */}
        <div className="p-6 bg-gradient-to-r from-blue-950/40 via-[#191b24] to-[#14161e] border border-blue-500/40 flex flex-wrap items-center justify-between gap-4 shadow-xl">
          <div className="space-y-1">
            <h2 className="text-base sm:text-lg font-bold font-mono text-slate-100 uppercase tracking-wider">
              {isRu ? 'Готовы приступить к расчетам?' : 'Ready to start firing?'}
            </h2>
            <label className="flex items-center gap-2 text-xs font-mono text-slate-400 cursor-pointer hover:text-slate-200 select-none">
              <input
                type="checkbox"
                checked={skipLandingNextTime}
                onChange={(e) => handleCheckboxChange(e.target.checked)}
                className="w-4 h-4 rounded bg-[#13151b] border-[#383d4e] text-blue-600 focus:ring-0 cursor-pointer"
              />
              <span>{isRu ? 'Запомнить и при следующем входе сразу открывать калькулятор' : 'Skip intro and open calculator directly next time'}</span>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <AppLink
              to="sniper"
              onNavigate={handleEnter}
              className="px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-mono uppercase tracking-wider font-bold text-xs sm:text-sm flex items-center gap-2 border border-blue-400/40 shadow-lg shadow-blue-600/30 transition-all cursor-pointer active:scale-95"
            >
              <Crosshair className="w-4 h-4" />
              <span>{isRu ? 'ОТКРЫТЬ КАЛЬКУЛЯТОР' : 'OPEN CALCULATOR'}</span>
              <ArrowRight className="w-4 h-4" />
            </AppLink>
          </div>
        </div>

      </div>

      {/* FOOTER */}
      <footer className="mt-auto border-t border-[#232734] bg-[#14161e] px-4 py-4 text-center text-xs font-mono text-slate-400">
        <span>Windy Calc v2.0 • Баллистический калькулятор</span>
      </footer>

    </div>
  );
};
