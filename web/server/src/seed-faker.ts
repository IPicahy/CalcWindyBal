import { faker } from '@faker-js/faker';
import { db, initDatabase, hashPassword, dbService } from './db.js';
import { SEEDED_MISSION_PRESETS } from './defaults.js';

// Initialize tables if needed
initDatabase();

console.log('============================================================');
console.log('  Windy Calc - Генерация данных: Arma 3, Reforger, DayZ, Squad');
console.log('============================================================\n');

// Очищаем старые таблицы community для чистой генерации
db.prepare('DELETE FROM community_maps').run();
db.prepare('DELETE FROM community_missions').run();
db.prepare('DELETE FROM community_weapons').run();
db.prepare('DELETE FROM community_comments').run();
db.prepare('DELETE FROM likes').run();

// 1. Создаем учетную запись Администратора
const adminUsername = 'Admin';
const adminPass = process.env.WINDY_ADMIN_PASSWORD || 'admin_demo_pass';
let adminUser = dbService.findUserByUsername(adminUsername);

if (!adminUser) {
  const { salt, hash } = hashPassword(adminPass);
  adminUser = dbService.createUser(adminUsername, hash, salt, 'admin', true, {
    clanTag: 'HQ',
    bio: 'Главный администратор и координатор кластера Windy Calc (RU / GLOBAL).',
    preferredGame: 'Arma Reforger',
    region: 'RU',
  });
  console.log(`[+] Создан аккаунт АДМИНИСТРАТОРА: ${adminUsername} / ${adminPass}`);
} else {
  dbService.updateUserProfile(adminUser.id, {
    clanTag: 'HQ',
    bio: 'Главный администратор и координатор кластера Windy Calc (RU / GLOBAL).',
    preferredGame: 'Arma Reforger',
    region: 'RU',
  });
  adminUser = dbService.findUserById(adminUser.id);
  console.log(`[*] Администратор '${adminUsername}' обновлен.`);
}

// 2. Создаем базового игрока
const playerUsername = 'PlayerOne';
const playerPass = process.env.WINDY_PLAYER_PASSWORD || 'player_demo_pass';
let playerUser = dbService.findUserByUsername(playerUsername);

if (!playerUser) {
  const { salt, hash } = hashPassword(playerPass);
  playerUser = dbService.createUser(playerUsername, hash, salt, 'player', false, {
    clanTag: 'SSO',
    bio: 'Старший снайпер-разведчик. Специализация: калибры .308 Win, 7.62x54R и .338 Lapua.',
    preferredGame: 'DayZ',
    region: 'RU',
  });
  console.log(`[+] Создан базовый аккаунт ИГРОКА: ${playerUsername} / ${playerPass}\n`);
} else {
  dbService.updateUserProfile(playerUser.id, {
    role: 'player',
    clanTag: 'SSO',
    bio: 'Старший снайпер-разведчик. Специализация: калибры .308 Win, 7.62x54R и .338 Lapua.',
    preferredGame: 'DayZ',
    region: 'RU',
  });
  playerUser = dbService.findUserById(playerUser.id);
  console.log(`[*] Игрок '${playerUsername}' обновлен.\n`);
}

// 2.5 Создаем базового модератора сообщества
const modUsername = 'Moderator';
const modPass = process.env.WINDY_MOD_PASSWORD || 'mod_demo_pass';
let modUser = dbService.findUserByUsername(modUsername);

if (!modUser) {
  const { salt, hash } = hashPassword(modPass);
  modUser = dbService.createUser(modUsername, hash, salt, 'moderator', false, {
    clanTag: 'MOD',
    bio: 'Модератор сообщества: контроль качества карт, замеров, профилей оружия и комментариев.',
    preferredGame: 'Arma Reforger',
    region: 'RU',
  });
  console.log(`[+] Создан аккаунт МОДЕРАТОРА: ${modUsername} / ${modPass}\n`);
} else {
  dbService.adminUpdateUserRole(modUser.id, 'moderator', false);
  dbService.updateUserProfile(modUser.id, {
    clanTag: 'MOD',
    bio: 'Модератор сообщества: контроль качества карт, замеров, профилей оружия и комментариев.',
    preferredGame: 'Arma Reforger',
    region: 'RU',
  });
  modUser = dbService.findUserById(modUser.id);
  console.log(`[*] Модератор '${modUsername}' обновлен.\n`);
}

// 3. Создаем пул тактических пользователей (RU и GLOBAL узлы)
const createdUsers: any[] = [adminUser, modUser, playerUser];
const tacticalCallsigns = [
  { name: 'Ghost_Viper', role: 'player', clan: '75th', game: 'Arma Reforger', region: 'GLOBAL', bio: 'Designated Marksman, Everon operations.' },
  { name: 'Cherno_Hawk', role: 'player', clan: 'BEAR', game: 'DayZ', region: 'RU', bio: 'Корректировщик огня в секторе Зеленогорск — СЗП.' },
  { name: 'Squad_Actual', role: 'player', clan: '1st-CAV', game: 'Squad', region: 'GLOBAL', bio: 'Squad Leader & FOB fire support coordinator.' },
  { name: 'Mortar_Ivan', role: 'player', clan: 'VDV', game: 'Squad', region: 'RU', bio: 'Командир минометного расчета 2Б14 Поднос.' },
  { name: 'Altis_Reaper', role: 'player', clan: 'TF-141', game: 'Arma 3', region: 'GLOBAL', bio: 'Extreme long-range .408 CheyTac ballistics specialist.' },
  { name: 'Livonia_Scout', role: 'player', clan: 'GROM', game: 'DayZ', region: 'GLOBAL', bio: 'Reconnaissance & terrain grid calibration.' },
  { name: 'Fallujah_Lead', role: 'player', clan: 'USMC', game: 'Squad', region: 'GLOBAL', bio: 'Urban mortar & counter-sniper grid planner.' },
  { name: 'Everon_Marksman', role: 'player', clan: 'GRU', game: 'Arma Reforger', region: 'RU', bio: 'Дальнобойная пристрелка высот Сен-Филипп и Монтиньяк.' },
];

for (const item of tacticalCallsigns) {
  let u = dbService.findUserByUsername(item.name);
  if (!u) {
    const userPass = process.env.WINDY_USER_PASSWORD || 'user_demo_pass';
    const { salt, hash } = hashPassword(userPass);
    u = dbService.createUser(item.name, hash, salt, item.role, false, {
      clanTag: item.clan,
      bio: item.bio,
      preferredGame: item.game,
      region: item.region,
    });
  } else {
    dbService.updateUserProfile(u.id, {
      role: item.role,
      clanTag: item.clan,
      bio: item.bio,
      preferredGame: item.game,
      region: item.region,
    });
    u = dbService.findUserById(u.id);
  }
  createdUsers.push(u);
}

// 4. Карты сообщества для Arma 3, Arma Reforger, DayZ, Squad
console.log('[+] Добавление карт сообщества (Arma 3, Reforger, DayZ, Squad)...');

const gameMapPresets = [
  // Arma Reforger
  {
    title: 'Everon - Сектор Сен-Филипп & Монтиньяк',
    tag: 'Arma Reforger',
    scale: 320,
    gridSize: 1000,
    desc: 'Топографическая карта высот острова Эверон. Детальная разметка холмов и дорог вокруг Сен-Филиппа.',
    url: '/maps/everon_hd.webp',
  },
  {
    title: 'Arland - ВПП и Островной Гарнизон',
    tag: 'Arma Reforger',
    scale: 1000,
    gridSize: 500,
    desc: 'Остров Арланд. Сетка для минометного расчета вокруг взлетно-посадочной полосы.',
    url: '/maps/arland_hd.webp',
  },

  // DayZ
  {
    title: 'Chernarus+ - Зеленогорск & Военная база',
    tag: 'DayZ',
    scale: 252,
    gridSize: 1000,
    desc: 'Топографическая сетка Chernarus+ с изолиниями высот. Засады вокруг военной базы и высоты 280м.',
    url: '/maps/chernarus.webp',
  },
  {
    title: 'Livonia - Река Брена & Южные Бункеры',
    tag: 'DayZ',
    scale: 445,
    gridSize: 1000,
    desc: 'Ливония. Пристрелянная речная долина и густые южные лесные массивы для снайперских пар.',
    url: '/maps/livonia.webp',
  },

  // Squad
  {
    title: 'Squad - Долина Городок (Tactical Topo)',
    tag: 'Squad',
    scale: 500,
    gridSize: 500,
    desc: 'Сетка для минометов 2Б14 Поднос и ПТРК Корнет. Перепады высот до 180 метров между холмами.',
    url: '/maps/gorodok.webp',
  },
  {
    title: 'Squad - Фаллуджа: Городские Кварталы',
    tag: 'Squad',
    scale: 680,
    gridSize: 300,
    desc: 'Сетка плотной городской застройки. Снайперские секторы обстрела перекрестков и мостов.',
    url: '/maps/fallujah.webp',
  },
  {
    title: 'Squad - Егоровка: Открытые Поля',
    tag: 'Squad',
    scale: 500,
    gridSize: 500,
    desc: 'Степные секторы обстрела на дистанции 1000+ метров. Склады и элеватор.',
    url: '/maps/yehorivka.webp',
  },

  // Arma 3
  {
    title: 'Arma 3 - Altis: Побережье Кавалы & Залив',
    tag: 'Arma 3',
    scale: 109,
    gridSize: 1000,
    desc: 'Остров Алтис. Координатная разметка побережья и горного хребта для дальнобойной снайперской стрельбы.',
    url: '/maps/altis.webp',
  },
  {
    title: 'Arma 3 - Stratis: Аэродром & Бухта Агия Марина',
    tag: 'Arma 3',
    scale: 440,
    gridSize: 1000,
    desc: 'Скалистый остров Стратис. Пристрелянные доминирующие высоты над радиолокационной станцией.',
    url: '/maps/stratis.webp',
  },
  {
    title: 'Arma 3 - Malden 2035: Островная Гряда',
    tag: 'Arma 3',
    scale: 232,
    gridSize: 1000,
    desc: 'Остров Мальден. Тактическая сетка для минометов и винтовок калибра 7.62x51 и .338 Lapua.',
    url: '/maps/malden.webp',
  },
];

const createdMaps: any[] = [];
for (let idx = 0; idx < gameMapPresets.length; idx++) {
  const tmpl = gameMapPresets[idx];
  // Гарантируем, что у PlayerOne и Admin есть свои работы для демонстрации "Мои работы" и редактирования
  const author = idx === 0 ? playerUser : idx === 1 ? adminUser : faker.helpers.arrayElement(createdUsers);
  const map = dbService.createCommunityMap({
    userId: author.id,
    authorName: author.username,
    authorClan: author.clan_tag || '',
    title: tmpl.title,
    description: tmpl.desc,
    imageUrl: tmpl.url,
    scalePxPerKm: tmpl.scale,
    gridSizeM: tmpl.gridSize,
    gameTag: tmpl.tag,
    originRegion: author.region || 'RU',
    moderationStatus: 'approved',
  });

  const likes = faker.number.int({ min: 18, max: 85 });
  db.prepare('UPDATE community_maps SET likes_count = ?, downloads_count = ? WHERE id = ?')
    .run(likes, likes * 2 + 10, map.id);
  createdMaps.push(map);

  console.log(`    - [${tmpl.tag.padEnd(14)}] "${tmpl.title}" (❤️ ${likes})`);
}

// 5. Огневые миссии с позициями и линиями стрельбы
console.log('\n[+] Добавление разведывательных миссий с координатами целей...');

const missionPresets = SEEDED_MISSION_PRESETS;

const createdMissions: any[] = [];
for (let idx = 0; idx < missionPresets.length; idx++) {
  const tmpl = missionPresets[idx];
  const author = idx === 0 ? playerUser : idx === 1 ? adminUser : faker.helpers.arrayElement(createdUsers);
  const m = dbService.createCommunityMission({
    userId: author.id,
    authorName: author.username,
    authorClan: author.clan_tag || '',
    title: tmpl.title,
    description: tmpl.desc,
    mapName: tmpl.mapName,
    mapPresetId: tmpl.mapPresetId,
    targets: tmpl.targets,
    originRegion: author.region || 'RU',
    moderationStatus: 'approved',
  });

  const likes = faker.number.int({ min: 15, max: 64 });
  db.prepare('UPDATE community_missions SET likes_count = ?, downloads_count = ? WHERE id = ?')
    .run(likes, likes * 2 + 5, m.id);
  createdMissions.push(m);

  console.log(`    - [${tmpl.gameTag.padEnd(14)}] "${tmpl.title}" (${tmpl.targets.length} целей, ❤️ ${likes})`);
}

// 6. Профили оружия для Сообщества (Снайпинг ТОЛЬКО для Arma Reforger и Arma 3)
console.log('\n[+] Добавление снайперских и минометных профилей (Arma Reforger & Arma 3)...');

const weaponPresets = [
  // Arma Reforger
  {
    title: 'M24 SWS Match 175gr (Arma Reforger)',
    desc: 'Идеально выверенная баллистика для армейской M24. Матчевый патрон M118LR 175 гран.',
    gameTag: 'Arma Reforger',
    weaponType: 'rifle' as const,
    caliber: '.308 Win / 7.62x51 NATO',
    v0: 790,
    kDrag: 0.00038,
    windFactor: 0.045,
    bulletWeight: 11.34,
    twistStep: 285,
    scopeTable: { 100: 0, 200: 0.5, 300: 1.3, 400: 2.3, 500: 3.4, 600: 4.8, 700: 6.3, 800: 8.0, 900: 10.0, 1000: 12.3 },
  },
  {
    title: 'СВД 7.62х54R 7Н1 Снайперский (Arma Reforger)',
    desc: 'Профиль для классической СВД с прицелом ПСО-1 в Arma Reforger. Специальный снайперский патрон 7Н1.',
    gameTag: 'Arma Reforger',
    weaponType: 'rifle' as const,
    caliber: '7.62x54mm R',
    v0: 830,
    kDrag: 0.00036,
    windFactor: 0.042,
    bulletWeight: 9.8,
    twistStep: 240,
    scopeTable: { 100: 0, 200: 0.4, 300: 1.1, 400: 2.0, 500: 3.1, 600: 4.4, 700: 5.9, 800: 7.6, 900: 9.6, 1000: 11.9 },
  },
  {
    title: 'M21 SWS 7.62x51mm ART-II (Arma Reforger)',
    desc: 'Полуавтоматическая снайперская винтовка армии США с оптикой ART-II для средних и дальних дистанций.',
    gameTag: 'Arma Reforger',
    weaponType: 'rifle' as const,
    caliber: '7.62x51mm NATO',
    v0: 810,
    kDrag: 0.00037,
    windFactor: 0.044,
    bulletWeight: 11.0,
    twistStep: 254,
    scopeTable: { 100: 0, 200: 0.5, 300: 1.2, 400: 2.2, 500: 3.3, 600: 4.6, 700: 6.1, 800: 7.8, 900: 9.8, 1000: 12.1 },
  },
  {
    title: 'Миномет 2Б14 "Поднос" 82-мм (Arma Reforger)',
    desc: 'Полная артиллерийская таблица прицелов в тысячных (MIL). Заряды 0, 1, 2 для баллистического вычислителя.',
    gameTag: 'Arma Reforger',
    weaponType: 'mortar' as const,
    caliber: '82mm High Explosive',
    mortarData: {
      minRange: 80,
      maxRange: 3100,
      milType: 'soviet',
      charges: ['Charge 0 (80-450m)', 'Charge 1 (450-1600m)', 'Charge 2 (1600-3100m)'],
    },
  },

  // Arma 3
  {
    title: 'M320 LRR .408 CheyTac (Arma 3)',
    desc: 'Сверхдальнобойная антиматериальная винтовка для дистанций свыше 1500-2200 метров.',
    gameTag: 'Arma 3',
    weaponType: 'rifle' as const,
    caliber: '.408 CheyTac (10.36x77mm)',
    v0: 910,
    kDrag: 0.00028,
    windFactor: 0.028,
    bulletWeight: 27.1,
    twistStep: 330,
    scopeTable: { 200: 0, 400: 1.1, 600: 2.4, 800: 4.0, 1000: 5.8, 1200: 7.9, 1400: 10.4, 1600: 13.3, 1800: 16.7, 2000: 20.6 },
  },
  {
    title: 'GM6 Lynx 12.7x108mm APDS (Arma 3)',
    desc: 'Крупнокалиберная снайперская винтовка булл-пап. Бронебойный подкалиберный боеприпас APDS.',
    gameTag: 'Arma 3',
    weaponType: 'rifle' as const,
    caliber: '12.7x108mm',
    v0: 865,
    kDrag: 0.00033,
    windFactor: 0.035,
    bulletWeight: 48.0,
    twistStep: 380,
    scopeTable: { 100: 0, 200: 0.4, 300: 1.0, 400: 1.9, 500: 2.9, 600: 4.1, 700: 5.5, 800: 7.1, 900: 9.0, 1000: 11.2 },
  },
  {
    title: 'MAR-10 .338 Lapua Magnum (Arma 3 Marksmen)',
    desc: 'Высокоточная снайперская винтовка под патрон .338 Lapua Magnum для работы на дистанциях до 1600м.',
    gameTag: 'Arma 3',
    weaponType: 'rifle' as const,
    caliber: '.338 Lapua Magnum',
    v0: 835,
    kDrag: 0.00031,
    windFactor: 0.032,
    bulletWeight: 16.2,
    twistStep: 254,
    scopeTable: { 100: 0, 200: 0.4, 300: 1.1, 400: 2.0, 500: 3.1, 600: 4.4, 700: 5.9, 800: 7.6, 900: 9.5, 1000: 11.7 },
  },
  {
    title: 'Cyrus 9.3x64mm Marksman (Arma 3 Marksmen)',
    desc: 'Мощная снайперская винтовка под патрон 9.3 мм. Высокое останавливающее действие.',
    gameTag: 'Arma 3',
    weaponType: 'rifle' as const,
    caliber: '9.3x64mm Brenneke',
    v0: 750,
    kDrag: 0.00034,
    windFactor: 0.038,
    bulletWeight: 16.5,
    twistStep: 250,
    scopeTable: { 100: 0, 200: 0.5, 300: 1.3, 400: 2.3, 500: 3.5, 600: 4.9, 700: 6.6, 800: 8.5, 900: 10.7, 1000: 13.2 },
  },
];

const createdWeapons: any[] = [];
for (let idx = 0; idx < weaponPresets.length; idx++) {
  const tmpl = weaponPresets[idx];
  const author = idx === 0 ? playerUser : idx === 1 ? adminUser : faker.helpers.arrayElement(createdUsers);
  const w = dbService.createCommunityWeapon({
    userId: author.id,
    authorName: author.username,
    authorClan: author.clan_tag || '',
    title: tmpl.title,
    description: tmpl.desc,
    gameTag: tmpl.gameTag,
    weaponType: tmpl.weaponType,
    caliber: tmpl.caliber,
    v0: (tmpl as any).v0,
    kDrag: (tmpl as any).kDrag,
    windFactor: (tmpl as any).windFactor,
    bulletWeight: (tmpl as any).bulletWeight,
    twistStep: (tmpl as any).twistStep,
    scopeTable: (tmpl as any).scopeTable,
    mortarData: (tmpl as any).mortarData,
    originRegion: author.region || 'RU',
    moderationStatus: 'approved',
  });

  const likes = faker.number.int({ min: 18, max: 92 });
  db.prepare('UPDATE community_weapons SET likes_count = ?, downloads_count = ? WHERE id = ?')
    .run(likes, likes * 3 + 8, w.id);
  createdWeapons.push(w);

  console.log(`    - [${tmpl.gameTag.padEnd(14)}] "${tmpl.title}" (❤️ ${likes})`);
}

// 6.5 Добавляем комментарии в Мастерскую
console.log('\n[+] Добавление комментариев в Мастерскую Сообщества...');
const sampleComments = [
  'Отличная калибровка! Сетка идеально ложится на внутриигровые квадраты.',
  'Проверил на дистанции 850м при боковом ветре 4 м/с — поправка сошлась в первый милдот.',
  'Забрал в арсенал нашего отряда. Удобно работать парой снайпер-корректировщик.',
  'Точные ориентиры по азимуту, минометная батарея накрыла цель со второго залпа!',
];

for (const map of createdMaps.slice(0, 5)) {
  const commenter = faker.helpers.arrayElement(createdUsers);
  dbService.addComment({
    itemId: map.id,
    itemType: 'map',
    userId: commenter.id,
    authorName: commenter.username,
    authorClan: commenter.clan_tag || '',
    authorRole: commenter.role || 'sniper',
    content: faker.helpers.arrayElement(sampleComments),
  });
}
for (const w of createdWeapons.slice(0, 5)) {
  const commenter = faker.helpers.arrayElement(createdUsers);
  dbService.addComment({
    itemId: w.id,
    itemType: 'weapon',
    userId: commenter.id,
    authorName: commenter.username,
    authorClan: commenter.clan_tag || '',
    authorRole: commenter.role || 'sniper',
    content: faker.helpers.arrayElement(sampleComments),
  });
}
for (const m of createdMissions) {
  const commenter = faker.helpers.arrayElement(createdUsers);
  dbService.addComment({
    itemId: m.id,
    itemType: 'mission',
    userId: commenter.id,
    authorName: commenter.username,
    authorClan: commenter.clan_tag || '',
    authorRole: commenter.role || 'sniper',
    content: faker.helpers.arrayElement(sampleComments),
  });
}

// 7. Выводим итоговую статистику
console.log('\n============================================================');
const stats = dbService.getSystemStats();
const weaponsCount = (db.prepare('SELECT count(*) as cnt FROM community_weapons').get() as any)?.cnt || 0;
console.log('  БАЗА ДАННЫХ УСПЕШНО ОБНОВЛЕНА:');
console.log(`  - Карты (Arma 3, Reforger, DayZ, Squad) : ${stats.mapsCount}`);
console.log(`  - Развед. миссии с координатами         : ${stats.missionsCount}`);
console.log(`  - Профили оружия сообщества             : ${weaponsCount}`);
console.log('============================================================\n');
