import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Crosshair,
  Flame,
  HelpCircle,
  Lightbulb,
  Map as MapIcon,
  Radio,
  Rocket,
  Search,
  Sliders,
  Users,
  X,
} from 'lucide-react';
import { Language } from '../types/ballistics';
import { PageKey } from '../routes';

export type GuideSectionId =
  | 'quickstart'
  | 'sniper'
  | 'mortar'
  | 'map'
  | 'editor'
  | 'network'
  | 'hub'
  | 'cheatsheet';

interface GuideStep {
  title: string;
  body: string;
  hint?: string;
}

interface GuidePair {
  term: string;
  desc: string;
}

interface GuideSectionContent {
  summary: string;
  whoIsItFor: string;
  steps: GuideStep[];
  tips: string[];
  mistakes?: string[];
  glossary?: GuidePair[];
}

interface GuideSectionDef {
  id: GuideSectionId;
  targetPage?: PageKey;
  accent: string;
  badgeText: string;
  icon: React.FC<{ className?: string }>;
  titleRu: string;
  titleEn: string;
  ru: GuideSectionContent;
  en: GuideSectionContent;
}

const GUIDE_SECTIONS: GuideSectionDef[] = [
  {
    id: 'quickstart',
    targetPage: 'sniper',
    accent: 'blue',
    badgeText: '01',
    icon: Rocket,
    titleRu: 'Быстрый старт',
    titleEn: 'Quick Start',
    ru: {
      summary: 'Как получить точные поправки за 30–60 секунд, даже если вы открыли сайт впервые.',
      whoIsItFor: 'Для новых пользователей: базовая схема работы для одиночной стрельбы, миномёта и игры в паре.',
      steps: [
        {
          title: 'Шаг 1. Выберите игру в шапке и модуль',
          body: 'В самой верхней панели выберите вашу игру (Arma Reforger, Squad, Arma 3 или DayZ) — карты, физика и разделы подстроятся автоматически. Снайпер (MRAD/MOA) доступен только для Arma Reforger и Arma 3; для Squad (без ветра, шаг прицела 100/200/300 м) открыты «Карта / Замер» и «Миномёты», а для DayZ — «Карта / Замер».',
          hint: 'Подсказка: в мультиплеерной сессии каждый боец также указывает свою группу (Корректировщик, М-1..М-4 или С-1..С-4) для приёма личных поправок и синхронного TOT-огня.',
        },
        {
          title: 'Шаг 2. Выберите оружие и дистанцию',
          body: 'В калькуляторе выберите свой профиль винтовки (или миномёт). Укажите дистанцию до цели числом, ползунком, встроенным дальномером по ростовой фигуре или перенесите её одним кликом с карты.',
        },
        {
          title: 'Шаг 3. Укажите ветер и наклон',
          body: 'Задайте скорость и направление ветра (во вкладках «Метео», «Вектор» или «Боковой»). При стрельбе сильно вверх или вниз добавьте угол места цели, а при завале прицела — угол завала.',
        },
        {
          title: 'Шаг 4. Перенесите поправки в прицел или напарнику',
          body: 'Справа в блоке HUD появятся готовые команды («ВНИЗ / ВВЕРХ», «ВЛЕВО / ВПРАВО» в MRAD или MOA) и время полёта пули. Нажмите «Копировать», либо отправьте цель напарнику через «Связь (Сеть)».',
        },
      ],
      tips: [
        'В правом верхнем углу можно мгновенно переключать язык (RU / EN) и открыть учётную запись («Кабинет / Вход»).',
        'Все профили и цели сохраняются и автоматически синхронизируются с сервером SQLite.',
      ],
      mistakes: [
        'Не забывайте сверять единицы прицела: MRAD (тысячные/милы) и MOA — это разные шкалы кликов.',
      ],
    },
    en: {
      summary: 'Get accurate firing corrections in under 60 seconds on your very first visit.',
      whoIsItFor: 'New users looking for a quick workflow for solo sniping, mortar fire, or spotter-shooter teams.',
      steps: [
        {
          title: 'Step 1. Select your game in the header',
          body: 'Pick Arma Reforger, Squad, Arma 3, or DayZ at the top. MRAD/MOA Sniper ballistics, Reticle & Profile Editor are enabled for ARMA only; Squad provides Map Measure (100/200/300m zeroing) + UE4 Mortars, and DayZ provides Map Measure.',
          hint: 'Tip: The HUD button opens a high-contrast shooter display, and PiP pins a mini overlay window above your game (Chrome / Edge).',
        },
        {
          title: 'Step 2. Choose weapon profile and range',
          body: 'Select your rifle or mortar system, then enter distance manually, via the silhouette rangefinder, or send it directly from Map / Measure.',
        },
        {
          title: 'Step 3. Configure wind and terrain angle',
          body: 'Enter wind speed and direction using Meteo, Vector, or Cross mode. Set Look Angle when shooting steep uphill/downhill and Cant if your weapon is tilted.',
        },
        {
          title: 'Step 4. Dial turrets or broadcast to squad',
          body: 'Read exact hold/click commands in the HUD panel (MRAD or MOA), copy them with one click, or send the target straight to your teammate in Network.',
        },
      ],
      tips: [
        'Use the top-right RU/EN toggle to switch UI language at any time.',
        'Profiles and target logs are saved and synced automatically with the SQLite server.',
      ],
      mistakes: [
        'Always verify whether your in-game scope uses MRAD or MOA before dialing turret clicks.',
      ],
    },
  },
  {
    id: 'sniper',
    targetPage: 'sniper',
    accent: 'blue',
    badgeText: '02',
    icon: Crosshair,
    titleRu: 'Снайперский калькулятор',
    titleEn: 'Sniper Solver',
    ru: {
      summary: 'Полный расчёт вертикальных и горизонтальных поправок для дальней стрельбы.',
      whoIsItFor: 'Снайперы, марксманы и корректировщики в Arma Reforger и Arma 3 (для Squad и DayZ MRAD/MOA скрыты — используется замер дистанции 100/200/300м по карте).',
      steps: [
        {
          title: '1. Оружие и единицы измерения (MRAD / MOA)',
          body: 'Выберите винтовку из списка. Переключатель MRAD / MOA меняет все выходные значения. Если вы привыкли считать щелчки барабанчиков — ориентируйтесь на итоговую поправку в нужных единицах.',
        },
        {
          title: '2. Дистанция и «Дальномер» по ростовой фигуре',
          body: 'Если дальность известна — введите её вручную. Если в игре нет лазерного дальномера, откройте встроенный «Дальномер» по сетке: укажите рост цели (обычно 1.75–1.80 м) и сколько делений (милов/МОА) она занимает в прицеле.',
        },
        {
          title: '3. Три способа ввода ветра',
          body: '• «Метео» — введите общую скорость ветра (м/с) и азимут, ОТКУДА он дует (по компасу). • «Вектор» — раздельное задание боковой и встречной/попутной составляющих (формат KAC). • «Боковой» — быстрый ввод только чистого бокового ветра (влево или вправо).',
          hint: 'При использовании режима «Метео» обязательно укажите корректный «Азимут стрельбы», чтобы калькулятор вычислил угол встречи ветра с пулей!',
        },
        {
          title: '4. Угол наклона (Look Angle), завал и компас',
          body: 'Задайте высоты стрелка и цели (или прямой угол), если цель сильно выше/ниже. Если в вашей игре на карте есть магнитное склонение — скорректируйте поправку компаса.',
        },
        {
          title: '5. Прицельная сетка и таблица поправок',
          body: 'Сразу внизу вкладки «Снайпер» показаны прицельная сетка с зумом (1x–25x) и таблица падения от 100 до 1500 м. При нажатии «Рассчитать вынос» цель сохраняется в список и сразу обновляется у стрелка в HUD.',
        },
      ],
      tips: [
        'Параметры ветра, перепада высот и поправки компаса синхронизированы между вкладками «Снайпер» и «Миномёты».',
      ],
      mistakes: [
        'Частая ошибка в режиме «Метео» — перепутать направление ветра: вводите градус, ОТКУДА дует ветер, а не куда он летит.',
      ],
    },
    en: {
      summary: 'Full elevation and windage ballistic solver for precision long-range shooting.',
      whoIsItFor: 'Snipers, designated marksmen, and spotters in Arma Reforger & Arma 3 (Squad & DayZ use 100/200/300m map measurement instead of MRAD/MOA).',
      steps: [
        {
          title: '1. Select rifle profile and units (MRAD / MOA)',
          body: 'Pick your weapon profile from the dropdown and switch between MRAD and MOA to match your scope turrets.',
        },
        {
          title: '2. Set range or use the built-in Rangefinder',
          body: 'Type the exact distance or use the "Rangefinder" stadiametric tool: measure how many mils/MOA a standing human figure (~1.75–1.8m) spans in your reticle.',
        },
        {
          title: '3. Three Wind input modes',
          body: '• Meteo: total wind speed (m/s) + direction FROM (°). • Vector: separate crosswind & headwind components (KAC style). • Cross: pure left/right crosswind speed.',
          hint: 'In Meteo mode, make sure your Firing Azimuth is accurate so crosswind projection is computed properly.',
        },
        {
          title: '4. Terrain Look Angle, Cant & Compass Offset',
          body: 'Enter shooter/target altitudes when firing steeply uphill or downhill, weapon cant angle if tilted, and compass declination if needed.',
        },
        {
          title: '5. Scope Reticle, Table & Synced Shooter Send',
          body: 'Below the calculator on the Sniper tab you will find the live reticle with zoom (1x–25x) and 100–1500m drop table. Clicking Calculate Holdover saves the target and updates the shooter HUD.',
        },
      ],
      tips: [
        'Wind, elevation diff, and compass offset are shared and synced between Sniper and Mortars.',
      ],
      mistakes: [
        'In Meteo mode, always enter the compass bearing the wind blows FROM, not where it blows toward.',
      ],
    },
  },
  {
    id: 'mortar',
    targetPage: 'mortar',
    accent: 'amber',
    badgeText: '03',
    icon: Flame,
    titleRu: 'Минометы и артиллерия',
    titleEn: 'Mortars & Artillery',
    ru: {
      summary: 'Многопозиционный миномётный калькулятор (М-1..М-4), физика Squad и Arma Reforger, синхронный залп TOT.',
      whoIsItFor: 'Миномётные расчёты в Squad (M252, 2B14, Hell Cannon, УБ-32, БМ-21) и Arma Reforger («Поднос», «Сани», M224, M252). Для Arma 3 и DayZ миномёты отключены.',
      steps: [
        {
          title: '1. Выберите игру в шапке и свою группу (Корр. / М-1..М-4)',
          body: 'Для Squad включена точная параболическая физика 6400 mil без ветрового сноса (и плоская траектория low-arc для ракет УБ-32/Града). Для Arma Reforger учитывается ветер и шкала WARSAW 6000 / NATO 6400. Укажите свой расчёт сверху (М-1..М-4), чтобы получать только свои поправки.',
        },
        {
          title: '2. Расставьте несколько огневых позиций на тактической сетке (М-1..М-4)',
          body: 'Добавляйте до 4 миномётных расчётов на разные координаты сетки X/Y (или двигайте их мышкой по карте) и перетащите цель (Ц). Калькулятор независимо рассчитает дальность, азимут и угол возвышения для каждого расчёта.',
        },
        {
          title: '3. Оцените синхронное время выстрела TOT (+X.X с)',
          body: 'Если расчёты находятся на разном удалении от цели, время полёта мины различается. Расчёт с самым долгим полётом стреляет первым (0.0 с), а более близкие получают персональную задержку выстрела TOT — так все мины упадут в одну секунду.',
        },
        {
          title: '4. Отправьте личные данные и запустите общий таймер TOT',
          body: 'Нажмите «Разослать по группам» или «ЗАПУСТИТЬ TOT» — каждый участник в одной сессии получит свои углы, заряд и живой обратный отсчёт со звуковым сигналом «ОГОНЬ!».',
        },
      ],
      tips: [
        'В Squad время полёта на высокой траектории уменьшается с ростом дистанции (~22.4с на 100м и ~17.6с на 1200м) — TOT учитывает это автоматически.',
        'Нажмите на мини-карту расстановки расчётов правой кнопкой или ползунками X/Y, чтобы задать высоты ствола и цели (Δh).',
      ],
      mistakes: [
        'Не путайте 6000 тыс. в Reforger WARSAW и 6400 mil в Squad / NATO — всегда проверяйте выбранную игру в шапке сайта.',
      ],
    },
    en: {
      summary: 'Multi-position mortar battery (M-1..M-4), authentic Squad 6400 mil & Reforger physics, and synchronized TOT volley.',
      whoIsItFor: 'Mortar & artillery teams in Squad and Arma Reforger (mortars are disabled in Arma 3 & DayZ).',
      steps: [
        {
          title: '1. Select Game in Header & Your Session Group (CMD / M-1..M-4)',
          body: 'Squad uses exact UE4 6400-mil gravity physics with zero wind drift (plus low-arc rockets). Arma Reforger supports crosswind and 6000/6400 mil sights. Pick M-1..M-4 to receive only your crew orders.',
        },
        {
          title: '2. Place Multiple Mortar Positions on the Tactical Canvas',
          body: 'Add M-1..M-4 at distinct X/Y coordinates or drag them directly on the grid canvas around Target (T). Each position gets its own range, bearing, charge, and elevation.',
        },
        {
          title: '3. Synchronized Time-On-Target (TOT) Fire Delay',
          body: 'Crews at different ranges have different shell flight times. The longest-TOF crew fires first (+0.0s); closer batteries get their exact hold delay (+X.Xs) so shells splash simultaneously.',
        },
        {
          title: '4. Dispatch Personal Orders & Sync Room TOT Timer',
          body: 'Click "Dispatch Groups" or "START TOT" so everyone in the single room receives their personal hold data and synced live audio countdown.',
        },
      ],
      tips: [
        'Use individual shooter & target altitudes (Δh) per mortar pit for hillside corrections.',
      ],
    },
  },
  {
    id: 'map',
    targetPage: 'map',
    accent: 'emerald',
    badgeText: '04',
    icon: MapIcon,
    titleRu: 'Карта и Замер (Ctrl+V)',
    titleEn: 'Map & Screenshot Measure',
    ru: {
      summary: 'Замер дистанции и азимута по встроенной карте игры или по любому скриншоту через Ctrl+V.',
      whoIsItFor: 'Все игроки: быстрый и точный способ узнать дальность и направление без игрового дальномера.',
      steps: [
        {
          title: '1. Откройте готовую карту или вставьте скриншот (Ctrl+V)',
          body: 'Выберите пресет карты из списка (Everon, Arland, Chernarus+, Livonia и др.) — их масштаб уже настроен. Либо сделайте скриншот игровой карты (Win+Shift+S / PrintScreen), откройте этот раздел и нажмите Ctrl+V.',
        },
        {
          title: '2. Откалибруйте масштаб по эталону 1 км (для своих скриншотов)',
          body: 'Если вы вставили свой снимок, обязательно включите инструмент калибровки масштаба, проведите линию ровно по стороне одного квадрата сетки карты и укажите его реальную длину (обычно 1000 м, 500 м или 300 м).',
          hint: 'Без калибровки эталона на новом скриншоте калькулятор не знает, сколько метров в одном пикселе!',
        },
        {
          title: '3. Поставьте позицию стрелка (или С-1..С-4 в Arma) и цель',
          body: 'В Arma переключайте группы С-1..С-4 сверху, чтобы расставить до 4 снайперских точек. В Squad и DayZ просто проведите линию А→Б — сверху сразу покажется точная дистанция в метрах и ближайший зероинг (100/200/300 м).',
        },
        {
          title: '4. Передайте замеры в «Снайпер» (Arma) или «Миномёты» (Squad / Reforger)',
          body: 'Нажмите «В снайпер →» (для Arma) или «В миномёт →» (для Reforger и Squad), чтобы перенести дистанцию и азимут в калькулятор в один клик.',
        },
      ],
      tips: [
        'Используйте колёсико мыши для масштабирования карты и перетаскивание для точной установки маркеров по ориентирам.',
        'Готовые карты с откалиброванным масштабом также можно скачать на странице «Хаб Сообщества».',
      ],
      mistakes: [
        'Если после Ctrl+V дистанция кажется вдвое больше или меньше реальной — проверьте длину квадрата сетки при калибровке эталона.',
      ],
    },
    en: {
      summary: 'Measure exact range and azimuth on game presets or any pasted map screenshot (Ctrl+V).',
      whoIsItFor: 'Spotters, snipers, and mortar gunners needing accurate map-derived range & bearing.',
      steps: [
        {
          title: '1. Pick a Preset Map or Paste via Ctrl+V',
          body: 'Select a pre-calibrated game map, or take an in-game map screenshot (Win+Shift+S / PrintScreen) and press Ctrl+V directly inside Map / Measure.',
        },
        {
          title: '2. Calibrate the 1km Reference Bar (Custom Screenshots)',
          body: 'Enable calibration mode, drag the ruler across one known grid square on your screenshot, and enter its real-world size (e.g., 1000 m, 500 m, or 300 m).',
          hint: 'Always calibrate after pasting a custom screenshot so pixel-to-meter scaling is exact.',
        },
        {
          title: '3. Click Shooter & Target Pins',
          body: 'Place Point A (shooter) and Point B (target). Distance (m) and true firing azimuth (°) are calculated automatically.',
        },
        {
          title: '4. Export Straight to Sniper or Lock Target',
          body: 'Click "To Sniper →" to transfer range and azimuth into the sniper solver in 1 click, or "Lock Target" to store it in the mission log.',
        },
      ],
      tips: [
        'Zoom in tightly with the mouse wheel before dropping pins on rooftops, hilltops, or intersections.',
      ],
    },
  },
  {
    id: 'editor',
    targetPage: 'editor',
    accent: 'purple',
    badgeText: '05',
    icon: Sliders,
    titleRu: 'Редактор профилей',
    titleEn: 'Profile Editor',
    ru: {
      summary: 'Создание собственных винтовок (например, для модов Arma) по 2–3 пристрелочным точкам.',
      whoIsItFor: 'Игроки Arma Reforger / Arma 3 с кастомным оружием и модами (для Squad и DayZ MRAD/MOA профили не требуются).',
      steps: [
        {
          title: '1. Создайте новый профиль или выберите существующий',
          body: 'Укажите название винтовки, начальную скорость пули (V0, м/с), коэффициент аэродинамического сопротивления (k_drag) и чувствительность к ветру.',
        },
        {
          title: '2. Впишите 2–3 известные дистанции и нажмите «Авто-экстраполяция»',
          body: 'Если вы пристреляли оружие в игре, например, на 300 м, 600 м и 900 м — заполните эти строки в таблице поправок и нажмите кнопку «Авто-экстраполяция». Алгоритм сам плавно рассчитает кривую падения до 2000 м.',
        },
        {
          title: '3. Сохраните профиль или поделитесь им в Хабе',
          body: 'После сохранения профиль сразу появится в списке оружия на странице «Снайпер». Базу профилей можно выгрузить/загрузить через JSON.',
        },
      ],
      tips: [
        'Чем точнее 2–3 опорные точки на средних и дальних дистанциях (400 м, 800 м, 1000 м), тем точнее экстраполяция на 1500+ м.',
      ],
    },
    en: {
      summary: 'Build custom weapon profiles for mods or niche rifles from just 2–3 zeroing data points.',
      whoIsItFor: 'Players tuning modded rifles or creating custom ballistic curves.',
      steps: [
        {
          title: '1. Create or Pick a Rifle Profile',
          body: 'Enter name, muzzle velocity (V0 m/s), drag coefficient (k_drag), and wind factor.',
        },
        {
          title: '2. Enter 2–3 Known Distances & Click "Auto Extrapolate"',
          body: 'Fill in 2–3 verified scope drops (e.g., 300m, 600m, 900m) and click "Auto Extrapolate" to smoothly generate the entire ballistic curve out to 2000m.',
        },
        {
          title: '3. Save or Export JSON',
          body: 'Saved profiles appear immediately in the Sniper page dropdown and can be backed up as JSON.',
        },
      ],
      tips: [
        'Testing at least one short (300m) and one long (800m+) distance yields the most reliable extrapolation curve.',
      ],
    },
  },
  {
    id: 'network',
    targetPage: 'network',
    accent: 'indigo',
    badgeText: '07',
    icon: Radio,
    titleRu: 'Связь (Сеть) и HUD',
    titleEn: 'Squad Network & HUD',
    ru: {
      summary: 'Работа в реальном времени между Споттером, Снайпером и Миномётчиком — в том числе с телефона.',
      whoIsItFor: 'Снайперские пары, артрасчёты и те, кто хочет вывести поправки на второй экран или смартфон.',
      steps: [
        {
          title: '1. Создайте или введите 4-значный код комнаты',
          body: 'На странице «Связь (Сеть)» уже сгенерирован код комнаты и ссылка-приглашение. Скопируйте ссылку и отправьте напарнику — он сможет открыть её прямо в браузере телефона или ПК.',
        },
        {
          title: '2. Выберите роль в отряде',
          body: 'Укажите роль в комнате: «Споттер» (наводчик), «Снайпер», «Минометчик» или «Корректировщик».',
        },
        {
          title: '3. Передавайте общие или персональные данные по группам (С-1..С-4, М-1..М-4)',
          body: 'Споттер или корректировщик может отправлять общие цели или запускать групповую рассылку с синхронизацией времени удара (TOT): каждый участник видит свои поправки и живой обратный отсчёт выстрела в HUD.',
        },
        {
          title: '4. Включите HUD Стрелка или PiP мини-окно',
          body: 'Нажмите кнопку «HUD» в шапке: экран покажет личные поправки вашей группы (прицел/вынос, заряд, дистанцию) и звуковой сигнал «ОГОНЬ!» при синхронном ударе TOT. Кнопка «PiP» выводит компактное окно поверх игры.',
        },
      ],
      tips: [
        'Смартфон рядом с клавиатурой в режиме «HUD Стрелка» работает как выносной тактический планшет без сворачивания игры.',
      ],
    },
    en: {
      summary: 'Real-time Spotter–Shooter–Mortar WebSocket rooms with mobile Shooter HUD & PiP overlay.',
      whoIsItFor: 'Sniper-spotter pairs, artillery squads, or anyone using a phone as a second tactical screen.',
      steps: [
        {
          title: '1. Share Your 4-Character Room Code or Link',
          body: 'Copy the invite URL on the Network page and open it on a teammate’s PC or smartphone.',
        },
        {
          title: '2. Pick Tactical Role',
          body: 'Choose Spotter, Sniper, Mortar, or Spotter Lead so teammates see who is broadcasting.',
        },
        {
          title: '3. Broadcast Targets & Weather',
          body: 'Send firing solutions, TOT strike sync, and wind updates to all connected room members instantly.',
        },
        {
          title: '4. Open Shooter HUD or PiP Window',
          body: 'Click "HUD" in the header for large, high-contrast firing corrections with audio alerts on new targets, or use "PiP" (Chrome/Edge) to pin a mini overlay above your game.',
        },
      ],
      tips: [
        'Opening the invite link with ?role=shooter on a phone boots straight into Shooter HUD mode.',
      ],
    },
  },
  {
    id: 'hub',
    targetPage: 'hub',
    accent: 'sky',
    badgeText: '08',
    icon: Users,
    titleRu: 'Хаб Сообщества и Аккаунт',
    titleEn: 'Community Hub & Account',
    ru: {
      summary: 'Общая библиотека карт, пристрелянных позиций и оружия от игроков + система аккаунтов и ролей.',
      whoIsItFor: 'Все пользователи, кто хочет скачать готовые карты/оружие или поделиться своими наработками.',
      steps: [
        {
          title: '1. Использование готовых материалов (можно без входа)',
          body: 'На странице «Хаб Сообщества» ищите карты локаций, наборы целей и профили оружия по игре или названию. Нажмите «Открыть карту», «На карту» (для замеров) или «Взять» (для оружия), чтобы загрузить их в свой калькулятор.',
        },
        {
          title: '2. Регистрация / Вход («Кабинет / Вход» в шапке)',
          body: 'После входа вы можете публиковать свои откалиброванные карты, миссии и винтовки, ставить лайки и оставлять комментарии к публикациям.',
        },
        {
          title: '3. Роли в системе (Игрок / Модератор / Администратор)',
          body: '• Игрок — публикует и редактирует свои работы и комментарии. • Модератор — следит за порядком в Мастерской: может исправлять и удалять любые публикации и комментарии сообщества (без доступа к БД и аккаунтам). • Администратор — полное управление ролями, серверами и базой данных.',
        },
      ],
      tips: [
        'Зарегистрируйте собственный аккаунт с надёжным паролем или войдите под существующей учётной записью.',
      ],
    },
    en: {
      summary: 'Shared workshop of calibrated maps, firing missions, weapon profiles, and user roles.',
      whoIsItFor: 'Anyone downloading community presets or publishing their own ballistic setups.',
      steps: [
        {
          title: '1. Browse & Import Workshop Content',
          body: 'Search maps, target packs, and weapon profiles by game tag. Load them straight into Map / Measure or your Weapon Dropdown in 1 click.',
        },
        {
          title: '2. Sign In to Publish, Like & Comment',
          body: 'Open "Account" in the header to register a callsign, set a clan tag, upload maps/profiles, and comment on builds.',
        },
        {
          title: '3. Account Roles (Player / Moderator / Admin)',
          body: '• Player: manages their own posts & comments. • Moderator: edits or removes any community map, mission, weapon, or comment (no DB/account admin powers). • Admin: full user role & database cluster control.',
        },
      ],
      tips: [
        'Register your own account with a strong password or sign in with an existing account.',
      ],
    },
  },
  {
    id: 'cheatsheet',
    accent: 'emerald',
    badgeText: '09',
    icon: HelpCircle,
    titleRu: 'Шпаргалка терминов',
    titleEn: 'Glossary & FAQ',
    ru: {
      summary: 'Краткий словарь баллистических терминов и ответы на частые вопросы новичков.',
      whoIsItFor: 'Если встретили незнакомое сокращение (MRAD, MOA, KAC, КВО, PiP) или что-то пошло не так.',
      steps: [
        {
          title: 'Почему не работает плавающее окно PiP поверх игры?',
          body: 'Технология Document Picture-in-Picture поддерживается только в браузерах Chrome и Edge на ПК (и игра должна работать в режиме «Окно без рамки» / Borderless, а не в эксклюзивном полноэкранном режиме).',
        },
        {
          title: 'Почему после Ctrl+V дистанция на карте неправильная?',
          body: 'Скриншоты имеют разное разрешение и зум. Перед замером на новом скриншоте обязательно проведите калибровку по эталону квадрата сетки (например, 1000 м).',
        },
      ],
      tips: [
        'Если сомневаетесь в направлении поправки: стрелка «↑ ВНИЗ» в HUD означает направление перемещения точки попадания или клика, сверяйте с подписями барабанчиков прицела в вашей игре.',
      ],
      glossary: [
        { term: 'MRAD (MIL)', desc: 'Миллирадиан: 1 MRAD = 10 см на 100 м (1 м на 1000 м). Стандартный клик = 0.1 MRAD (1 см на 100 м).' },
        { term: 'MOA', desc: 'Угловая минута: 1 MOA ≈ 2.91 см на 100 м. Стандартный клик = 1/4 (0.25) MOA.' },
        { term: 'WARSAW / NATO', desc: 'Деления угломера для миномётов: WARSAW = 6000 тыс. (РФ/СССР), NATO = 6400 mil (США/НАТО).' },
        { term: 'V0 и k_drag', desc: 'Начальная скорость пули у дульного среза (м/с) и коэффициент торможения пули в воздухе.' },
        { term: 'Look Angle', desc: 'Угол места цели (вверх/вниз от горизонта). При стрельбе под большим углом пуля летит выше.' },
        { term: 'Cant (Завал)', desc: 'Наклон винтовки влево/вправо относительно горизонта — вызывает боковой увод пули.' },
        { term: 'КВО (CEP)', desc: 'Круговое вероятное отклонение мины — радиус круга, куда упадёт 50% мин выбранного заряда.' },
        { term: 'PiP / HUD', desc: 'PiP — мини-окно поверх программ; HUD — крупный полноэкранный режим стрелка для пары.' },
      ],
    },
    en: {
      summary: 'Quick ballistic terminology cheat sheet and answers to common beginner questions.',
      whoIsItFor: 'Quick reference when encountering MRAD, MOA, CEP, Look Angle, Cant, or PiP.',
      steps: [
        {
          title: 'Why doesn’t PiP float over my game?',
          body: 'Document Picture-in-Picture requires desktop Chrome or Edge, and your game must run in Borderless Windowed mode instead of Exclusive Fullscreen.',
        },
        {
          title: 'Why is measured distance wrong after Ctrl+V?',
          body: 'Every screenshot has a different zoom level. Always calibrate the 1km reference bar on a freshly pasted map screenshot before placing target pins.',
        },
      ],
      tips: [
        'Use the Chapter navigation on the left anytime while working — clicking any module button jumps straight there.',
      ],
      glossary: [
        { term: 'MRAD (MIL)', desc: 'Milliradian: 1 MRAD = 10 cm at 100m. Common scope click = 0.1 MRAD.' },
        { term: 'MOA', desc: 'Minute of Angle: 1 MOA ≈ 2.91 cm at 100m. Common click = 0.25 MOA.' },
        { term: 'WARSAW / NATO', desc: 'Artillery circle divisions: 6000 mils (Eastern) vs 6400 mils (NATO).' },
        { term: 'V0 & k_drag', desc: 'Muzzle velocity (m/s) and aerodynamic drag coefficient.' },
        { term: 'Look Angle', desc: 'Vertical angle to target above/below horizon.' },
        { term: 'Cant', desc: 'Lateral rifle tilt angle causing horizontal point-of-impact shift.' },
        { term: 'CEP (КВО)', desc: 'Circular Error Probable: radius containing 50% of mortar shell impacts.' },
        { term: 'PiP / HUD', desc: 'PiP is an always-on-top mini overlay; HUD is a fullscreen shooter readout.' },
      ],
    },
  },
];

interface Props {
  isOpen: boolean;
  onClose: () => void;
  initialSection?: GuideSectionId;
  lang: Language;
  onNavigate: (page: PageKey) => void;
}

export const GuideModal: React.FC<Props> = ({
  isOpen,
  onClose,
  initialSection = 'quickstart',
  lang,
  onNavigate,
}) => {
  const [selectedId, setSelectedId] = useState<GuideSectionId>(initialSection);
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  const isRu = lang === 'ru';

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return GUIDE_SECTIONS;
    return GUIDE_SECTIONS.filter((sec) => {
      const content = isRu ? sec.ru : sec.en;
      const title = isRu ? sec.titleRu : sec.titleEn;
      const haystack = [
        title,
        content.summary,
        content.whoIsItFor,
        ...content.steps.map((s) => `${s.title} ${s.body} ${s.hint || ''}`),
        ...content.tips,
        ...(content.mistakes || []),
        ...(content.glossary || []).map((g) => `${g.term} ${g.desc}`),
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [searchQuery, isRu]);

  if (!isOpen) return null;

  const activeSection =
    filteredSections.find((s) => s.id === selectedId) ||
    filteredSections[0] ||
    GUIDE_SECTIONS[0];

  const activeContent = isRu ? activeSection.ru : activeSection.en;
  const activeIdx = GUIDE_SECTIONS.findIndex((s) => s.id === activeSection.id);
  const prevSection = activeIdx > 0 ? GUIDE_SECTIONS[activeIdx - 1] : null;
  const nextSection = activeIdx >= 0 && activeIdx < GUIDE_SECTIONS.length - 1 ? GUIDE_SECTIONS[activeIdx + 1] : null;

  const ActiveIcon = activeSection.icon;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 select-none"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={isRu ? 'Окно гайдов Windy Calc' : 'Windy Calc Guides'}
    >
      <div
        className="bg-[#191b22] border border-[#2c303d] w-full max-w-5xl max-h-[92vh] shadow-2xl flex flex-col overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 bg-[#14161d] border-b border-[#2c303d] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 bg-blue-600/15 border border-blue-500/40 text-blue-400 shrink-0">
              <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-mono uppercase tracking-widest text-blue-400 font-bold">
                {isRu ? 'РУКОВОДСТВО ПОЛЬЗОВАТЕЛЯ • ВВОДНЫЙ ИНСТРУКТАЖ' : 'FIELD MANUAL & ONBOARDING GUIDES'}
              </div>
              <h2 className="text-sm sm:text-base font-bold font-mono uppercase tracking-wide text-slate-100 truncate">
                {isRu ? 'Гайды по работе с сайтом Windy Calc' : 'How to Use Windy Calc'}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1.5 hover:bg-[#252a38] transition-colors shrink-0"
            title={isRu ? 'Закрыть (Esc)' : 'Close (Esc)'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body Layout: Sidebar Chapters + Scrollable Guide Content */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Sidebar / Top Chapter Strip */}
          <aside className="md:w-72 shrink-0 bg-[#14161d] border-b md:border-b-0 md:border-r border-[#2c303d] flex flex-col overflow-hidden">
            {/* Search Filter */}
            <div className="p-2.5 border-b border-[#2c303d]">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-500 absolute left-2.5 top-2.5 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={isRu ? 'Поиск: ветер, Ctrl+V, HUD...' : 'Search: wind, Ctrl+V, HUD...'}
                  className="w-full bg-[#191b22] border border-[#2c303d] pl-8 pr-7 py-1.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-2 text-slate-500 hover:text-slate-300"
                    title={isRu ? 'Очистить' : 'Clear'}
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>

            {/* Chapter List */}
            <nav className="flex md:flex-col gap-1 p-2 overflow-x-auto md:overflow-y-auto shrink-0 md:flex-1">
              {filteredSections.length > 0 ? (
                filteredSections.map((sec) => {
                  const Icon = sec.icon;
                  const isActive = sec.id === activeSection.id;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setSelectedId(sec.id)}
                      className={`shrink-0 md:w-full text-left px-2.5 py-2 text-xs font-mono flex items-center gap-2 border transition-colors ${
                        isActive
                          ? 'bg-blue-600/20 border-blue-500 text-white font-bold'
                          : 'bg-[#191b22]/60 border-transparent hover:bg-[#1e222d] hover:border-[#2c303d] text-slate-300'
                      }`}
                    >
                      <span
                        className={`text-[10px] px-1.5 py-0.5 border font-bold ${
                          isActive
                            ? 'bg-blue-600 border-blue-400 text-white'
                            : 'bg-[#14161d] border-[#2c303d] text-slate-400'
                        }`}
                      >
                        {sec.badgeText}
                      </span>
                      <Icon className={`w-3.5 h-3.5 shrink-0 ${isActive ? 'text-blue-400' : 'text-slate-400'}`} />
                      <span className="truncate">{isRu ? sec.titleRu : sec.titleEn}</span>
                    </button>
                  );
                })
              ) : (
                <div className="p-3 text-xs font-mono text-slate-500">
                  {isRu ? 'Ничего не найдено по запросу.' : 'No matching guide sections.'}
                </div>
              )}
            </nav>
          </aside>

          {/* Main Section Detail */}
          <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
            {/* Section Title & Audience */}
            <div className="space-y-2 border-b border-[#2c303d] pb-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 bg-[#14161d] border border-[#2c303d] text-blue-400">
                    <ActiveIcon className="w-5 h-5" />
                  </div>
                  <div>
                    <span className="text-[10px] font-mono uppercase tracking-widest text-slate-400">
                      {isRu ? `Раздел ${activeSection.badgeText}` : `Chapter ${activeSection.badgeText}`}
                    </span>
                    <h3 className="text-lg sm:text-xl font-bold font-mono text-slate-100 uppercase">
                      {isRu ? activeSection.titleRu : activeSection.titleEn}
                    </h3>
                  </div>
                </div>

                {activeSection.targetPage && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigate(activeSection.targetPage!);
                      onClose();
                    }}
                    className="px-3.5 py-2 bg-blue-600 hover:bg-blue-500 text-white font-mono text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 border border-blue-400/40 transition-colors"
                  >
                    <span>
                      {isRu ? `Открыть «${activeSection.titleRu}»` : `Open ${activeSection.titleEn}`}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <p className="text-sm text-slate-200 leading-relaxed">{activeContent.summary}</p>
              <div className="bg-[#14161d] border border-[#2c303d] px-3 py-2 text-xs font-mono text-slate-300">
                <b className="text-blue-400">{isRu ? 'Кому пригодится: ' : 'Best for: '}</b>
                {activeContent.whoIsItFor}
              </div>
            </div>

            {/* Step-by-step Instructions */}
            <div className="space-y-3">
              <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400">
                {isRu ? 'Пошаговая инструкция' : 'Step-by-Step Guide'}
              </div>
              <div className="space-y-2.5">
                {activeContent.steps.map((step, idx) => (
                  <div
                    key={idx}
                    className="bg-[#14161d] border border-[#2c303d] p-3.5 space-y-1.5"
                  >
                    <div className="font-mono font-bold text-xs sm:text-sm text-slate-100 flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      <span>{step.title}</span>
                    </div>
                    <p className="text-xs sm:text-[13px] text-slate-300 leading-relaxed pl-6">
                      {step.body}
                    </p>
                    {step.hint && (
                      <div className="ml-6 mt-1.5 px-2.5 py-1.5 bg-blue-950/30 border border-blue-700/50 text-[11px] font-mono text-blue-300">
                        {step.hint}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Glossary Grid (if section defines glossary terms) */}
            {activeContent.glossary && activeContent.glossary.length > 0 && (
              <div className="space-y-2.5">
                <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400">
                  {isRu ? 'Основные сокращения и параметры' : 'Key Terms & Controls'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {activeContent.glossary.map((item) => (
                    <div key={item.term} className="bg-[#14161d] border border-[#2c303d] p-3 space-y-1">
                      <div className="font-mono font-bold text-xs text-amber-400">{item.term}</div>
                      <p className="text-xs text-slate-300 leading-relaxed">{item.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tips & Common Mistakes */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
              {activeContent.tips.length > 0 && (
                <div className="bg-emerald-950/20 border border-emerald-700/50 p-3.5 space-y-2">
                  <div className="text-xs font-mono font-bold uppercase text-emerald-400 flex items-center gap-1.5">
                    <Lightbulb className="w-4 h-4" />
                    <span>{isRu ? 'Полезные советы' : 'Tips'}</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
                    {activeContent.tips.map((tip, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {tip}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {activeContent.mistakes && activeContent.mistakes.length > 0 && (
                <div className="bg-amber-950/20 border border-amber-700/50 p-3.5 space-y-2">
                  <div className="text-xs font-mono font-bold uppercase text-amber-400 flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4" />
                    <span>{isRu ? 'На что обратить внимание' : 'Watch Out For'}</span>
                  </div>
                  <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-4">
                    {activeContent.mistakes.map((m, idx) => (
                      <li key={idx} className="leading-relaxed">
                        {m}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer Chapter Navigation */}
        <div className="px-4 sm:px-6 py-3 bg-[#14161d] border-t border-[#2c303d] flex flex-wrap items-center justify-between gap-2 text-xs font-mono shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!prevSection}
              onClick={() => prevSection && setSelectedId(prevSection.id)}
              className="px-3 py-1.5 bg-[#191b22] hover:bg-[#252a38] border border-[#2c303d] text-slate-300 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1 transition-colors"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
              <span>{prevSection ? (isRu ? prevSection.titleRu : prevSection.titleEn) : isRu ? 'Начало' : 'Start'}</span>
            </button>

            <button
              type="button"
              disabled={!nextSection}
              onClick={() => nextSection && setSelectedId(nextSection.id)}
              className="px-3 py-1.5 bg-[#191b22] hover:bg-[#252a38] border border-[#2c303d] text-slate-300 disabled:opacity-40 disabled:pointer-events-none flex items-center gap-1 transition-colors"
            >
              <span>{nextSection ? (isRu ? nextSection.titleRu : nextSection.titleEn) : isRu ? 'Конец' : 'End'}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold uppercase tracking-wider transition-colors"
          >
            {isRu ? 'Понятно, к работе' : 'Got It, Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
