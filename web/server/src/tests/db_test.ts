import assert from 'node:assert';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tempDbPath =
  process.env.WINDY_DB_PATH ||
  path.join(os.tmpdir(), `windy_calc_test_${Date.now()}_${process.pid}.db`);
const usingTempDb = !process.env.WINDY_DB_PATH;
process.env.WINDY_DB_PATH = tempDbPath;

const {
  db,
  initDatabase,
  hashPassword,
  verifyPassword,
  generateSessionToken,
  verifySessionToken,
  verifyClusterSecret,
  isValidImageUrl,
  validateSafeClusterUrl,
  canModerateCommunity,
  dbService,
} = await import('../db.js');

let passed = 0;
let failed = 0;

function test(name: string, fn: () => void) {
  try {
    fn();
    console.log(`  ✅ [PASS] ${name}`);
    passed++;
  } catch (err: any) {
    console.error(`  ❌ [FAIL] ${name}`);
    console.error(`     Error: ${err.message}`);
    failed++;
  }
}

console.log('============================================================');
console.log('  Windy Calc - Тестирование Базы Данных и Системы Безопасности');
console.log('============================================================\n');

// 1. Database Connection & Schema
test('Инициализация БД и создание таблиц', () => {
  initDatabase();
  const tables = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all()
    .map((r: any) => r.name);

  const requiredTables = [
    'users',
    'community_maps',
    'community_missions',
    'community_weapons',
    'community_comments',
    'deleted_content_archive',
    'likes',
    'rifle_profiles',
    'mortar_profiles',
    'targets',
    'rooms',
    'settings',
  ];

  for (const t of requiredTables) {
    assert.ok(tables.includes(t), `Таблица ${t} должна существовать в БД`);
  }
});

test('Наличие колонки is_admin в таблице users', () => {
  const columns = db.prepare('PRAGMA table_info(users)').all() as any[];
  const colNames = columns.map((c) => c.name);
  assert.ok(colNames.includes('is_admin'), 'Колонка is_admin должна присутствовать');
  assert.ok(colNames.includes('password_hash'), 'Колонка password_hash должна присутствовать');
  assert.ok(colNames.includes('salt'), 'Колонка salt должна присутствовать');
});

// 2. Cryptography & Password Hashing
test('Криптография: scrypt хэширование паролей и уникальность соли', () => {
  const pass = 'SecretMilitaryPassword123!';
  const h1 = hashPassword(pass);
  const h2 = hashPassword(pass);

  assert.strictEqual(typeof h1.salt, 'string');
  assert.strictEqual(h1.salt.length, 32, 'Соль должна быть 16 байт (32 hex-символа)');
  assert.strictEqual(h1.hash.length, 128, 'scrypt хэш должен быть 64 байта (128 hex-символов)');

  // Два одинаковых пароля имеют разную соль и разный хэш!
  assert.notStrictEqual(h1.salt, h2.salt, 'Каждый вызов должен генерировать уникальную соль');
  assert.notStrictEqual(h1.hash, h2.hash, 'Хэши одного пароля должны различаться из-за соли');

  // Верификация правильного и ложного пароля
  assert.strictEqual(verifyPassword(pass, h1.salt, h1.hash), true, 'Правильный пароль должен пройти верификацию');
  assert.strictEqual(verifyPassword('WrongPassword', h1.salt, h1.hash), false, 'Неверный пароль должен быть отклонён');
  assert.strictEqual(verifyPassword('', h1.salt, h1.hash), false, 'Пустой пароль должен быть отклонён');
});

test('Криптография: HMAC-SHA256 сессионные токены', () => {
  const fakeUserId = 'user-abc-123';
  const token = generateSessionToken(fakeUserId);

  assert.ok(typeof token === 'string');
  assert.ok(token.includes('.'), 'Токен должен содержать разделители структуры');

  const verifiedId = verifySessionToken(token);
  assert.strictEqual(verifiedId, fakeUserId, 'Токен должен успешно подтверждать id пользователя');

  // Проверка защиты от подделки (tamper resistance)
  const tamperedToken = token.slice(0, -4) + 'abcd';
  assert.strictEqual(verifySessionToken(tamperedToken), null, 'Модифицированный токен должен быть отклонён');
});

// 3. User Accounts (Player vs Admin)
test('Создание пользователя Игрок (Player)', () => {
  const username = `test_player_${Date.now()}`;
  const { salt, hash } = hashPassword('playerPass123');
  const user = dbService.createUser(username, hash, salt, 'sniper', false);

  assert.ok(user.id);
  assert.strictEqual(user.username, username);
  assert.strictEqual(user.is_admin, false);

  const fromDb = dbService.findUserByUsername(username);
  assert.ok(fromDb);
  assert.strictEqual(fromDb.is_admin, false);
});

test('Создание пользователя Администратор (Admin)', () => {
  const adminName = `test_admin_${Date.now()}`;
  const { salt, hash } = hashPassword('adminPass123');
  const admin = dbService.createUser(adminName, hash, salt, 'admin', true);

  assert.ok(admin.id);
  assert.strictEqual(admin.username, adminName);
  assert.strictEqual(admin.is_admin, true);

  const fromDb = dbService.findUserByUsername(adminName);
  assert.ok(fromDb);
  assert.strictEqual(fromDb.is_admin, true);
});

test('Защита от дубликатов позывных (UNIQUE constraint)', () => {
  const dupName = `unique_user_${Date.now()}`;
  const { salt, hash } = hashPassword('pass1');
  dbService.createUser(dupName, hash, salt, 'player', false);

  assert.throws(() => {
    // Повторное создание должно вызвать исключение SQL UNIQUE
    dbService.createUser(dupName, hash, salt, 'player', false);
  }, /UNIQUE constraint failed/);
});

// 4. Permissions & Moderation (Player vs Admin Powers)
test('Модерация: Обычный игрок не может удалить чужую карту, а Админ может', () => {
  const user1 = dbService.createUser(`author_${Date.now()}`, 'hash', 'salt', 'player', false);
  const user2 = dbService.createUser(`other_player_${Date.now()}`, 'hash', 'salt', 'player', false);
  const admin = dbService.createUser(`mod_admin_${Date.now()}`, 'hash', 'salt', 'admin', true);

  // Автор публикует карту (по умолчанию попадает на премодерацию)
  const map = dbService.createCommunityMap({
    userId: user1.id,
    authorName: user1.username,
    title: 'Secret Defense Map',
    imageUrl: '/maps/everon.webp',
    scalePxPerKm: 320,
    gameTag: 'Arma Reforger',
  });
  assert.strictEqual(map.moderation_status, 'pending', 'Новая публикация должна ожидать премодерации');
  assert.ok(
    dbService.getCommunityMaps(undefined, undefined, { viewerUserId: user1.id }).some((m) => m.id === map.id),
    'Автор должен видеть свою карту на премодерации'
  );
  assert.strictEqual(
    dbService.getCommunityMaps().some((m) => m.id === map.id),
    false,
    'Неодобренная карта не должна быть видна публично'
  );

  // Одобряем карту перед проверкой публичной видимости и удаления
  dbService.moderateCommunityItem('map', map.id, admin.id, 'approved');

  // Игрок 2 пытается удалить карту Игрока 1
  const deletedByOther = dbService.deleteCommunityMap(map.id, user2.id, false);
  assert.strictEqual(deletedByOther, false, 'Обычный игрок не имеет права удалять чужую карту');

  // Одобренная карта всё ещё в базе
  const stillExists = dbService.getCommunityMaps().some((m) => m.id === map.id);
  assert.ok(stillExists, 'Карта должна остаться нетронутой');

  // Администратор удаляет карту (права суперпользователя -> в корзину на 30 дней)
  const deletedByAdmin = dbService.deleteCommunityMap(map.id, admin.id, true);
  assert.strictEqual(deletedByAdmin, true, 'Администратор должен успешно удалить карту');

  const nowGone = dbService.getCommunityMaps().some((m) => m.id === map.id);
  assert.strictEqual(nowGone, false, 'Карта должна быть удалена из публичного списка после действия администратора');
});

// 5. Moderator Role (Community Powers WITHOUT Admin Rights)
test('Модератор: создание, сохранение роли при редактировании профиля и смена ролей', () => {
  const modName = `test_mod_${Date.now()}`;
  const mod = dbService.createUser(modName, 'hash', 'salt', 'moderator', false);
  assert.strictEqual(mod.role, 'moderator');
  assert.strictEqual(mod.is_admin, false);
  assert.strictEqual(canModerateCommunity(mod), true);

  const updatedProfile = dbService.updateUserProfile(mod.id, { bio: 'Обновленное описание модератора' });
  assert.strictEqual(updatedProfile.role, 'moderator', 'Роль модератора должна сохраняться при обновлении профиля');
  assert.strictEqual(updatedProfile.is_admin, false, 'Модератор не должен становиться админом');

  const promoted = dbService.adminUpdateUserRole(mod.id, 'admin', true);
  assert.strictEqual(promoted.role, 'admin');
  assert.strictEqual(promoted.is_admin, true);

  const demotedToMod = dbService.adminUpdateUserRole(mod.id, 'moderator', false);
  assert.strictEqual(demotedToMod.role, 'moderator');
  assert.strictEqual(demotedToMod.is_admin, false);

  const demotedToPlayer = dbService.adminUpdateUserRole(mod.id, 'player', false);
  assert.strictEqual(demotedToPlayer.role, 'player');
  assert.strictEqual(demotedToPlayer.is_admin, false);
  assert.strictEqual(canModerateCommunity(demotedToPlayer), false);
});

test('Модератор: может редактировать и удалять чужие публикации и комментарии в комьюнити', () => {
  const author = dbService.createUser(`comm_author_${Date.now()}`, 'hash', 'salt', 'player', false);
  const mod = dbService.createUser(`comm_mod_${Date.now()}`, 'hash', 'salt', 'moderator', false);

  const map = dbService.createCommunityMap({
    userId: author.id,
    authorName: author.username,
    title: 'Original Title',
    imageUrl: '/maps/everon.webp',
    scalePxPerKm: 320,
    gameTag: 'Arma Reforger',
  });
  const mission = dbService.createCommunityMission({
    userId: author.id,
    authorName: author.username,
    title: 'Original Mission',
    mapName: 'Everon',
    mapPresetId: 'everon',
    targets: [],
  });
  const weapon = dbService.createCommunityWeapon({
    userId: author.id,
    authorName: author.username,
    title: 'Original Rifle',
    weaponType: 'rifle',
    caliber: '.308 Win',
  });
  const comment = dbService.addComment({
    itemId: map.id,
    itemType: 'map',
    userId: author.id,
    authorName: author.username,
    authorRole: 'player',
    content: 'Спам-комментарий',
  });

  const canMod = canModerateCommunity(mod);
  assert.strictEqual(canMod, true);

  const editedMap = dbService.updateCommunityMap(map.id, mod.id, canMod, { title: 'Moderated Map Title' });
  assert.strictEqual(editedMap.title, 'Moderated Map Title');

  const editedMission = dbService.updateCommunityMission(mission.id, mod.id, canMod, { title: 'Moderated Mission' });
  assert.strictEqual(editedMission.title, 'Moderated Mission');

  const editedWeapon = dbService.updateCommunityWeapon(weapon.id, mod.id, canMod, { title: 'Moderated Weapon' });
  assert.strictEqual(editedWeapon.title, 'Moderated Weapon');

  assert.strictEqual(dbService.deleteComment(comment.id, mod.id, canMod), true);
  assert.strictEqual(dbService.deleteCommunityMap(map.id, mod.id, canMod), true);
  assert.strictEqual(dbService.deleteCommunityMission(mission.id, mod.id, canMod), true);
  assert.strictEqual(dbService.deleteCommunityWeapon(weapon.id, mod.id, canMod), true);
});

// 6. Community Hub (Maps, Missions, Likes)
test('Хаб Сообщества: Публикация миссии с массивом замеров и лайки', () => {
  const author = dbService.createUser(`spotter_${Date.now()}`, 'hash', 'salt', 'spotter', false);
  const liker = dbService.createUser(`liker_${Date.now()}`, 'hash', 'salt', 'player', false);

  const targets = [
    { num: 1, name: 'Снайперская вышка', distance: 640, azimuth: 120 },
    { num: 2, name: 'БТР в лесополосе', distance: 890, azimuth: 135 },
  ];

  const mission = dbService.createCommunityMission({
    userId: author.id,
    authorName: author.username,
    title: 'Замеры высоты 114',
    mapName: 'Everon',
    mapPresetId: 'everon',
    targets,
  });

  assert.ok(mission.id);
  assert.strictEqual(mission.targets.length, 2);

  // Поставим лайк
  const likeRes1 = dbService.likeCommunityMission(mission.id, liker.id);
  assert.strictEqual(likeRes1.liked, true);
  assert.strictEqual(likeRes1.totalLikes, 1);

  // Повторный клик снимает лайк (toggle)
  const likeRes2 = dbService.likeCommunityMission(mission.id, liker.id);
  assert.strictEqual(likeRes2.liked, false);
  assert.strictEqual(likeRes2.totalLikes, 0);
});

// 7. System Stats
test('Статистика СУБД SQLite и размер файла', () => {
  const stats = dbService.getSystemStats();
  assert.ok(stats.usersCount > 0, 'Количество пользователей должно быть больше 0');
  assert.ok(stats.dbSizeBytes > 0, 'Размер файла БД должен быть больше 0 байт');
  assert.strictEqual(stats.engine, 'SQLite + Multi-Region Cluster Replication');
  assert.strictEqual(typeof stats.pendingModerationCount, 'number');
  assert.strictEqual(typeof stats.archivedTrashCount, 'number');
});

// 8. Pre-moderation Workflow
test('Премодерация: публикация скрыта до одобрения, отклонение сохраняет причину', () => {
  const author = dbService.createUser(`premod_author_${Date.now()}`, 'hash', 'salt', 'player', false);
  const mod = dbService.createUser(`premod_mod_${Date.now()}`, 'hash', 'salt', 'moderator', false);

  const pendingMap = dbService.createCommunityMap({
    userId: author.id,
    authorName: author.username,
    title: 'Pending Map',
    imageUrl: '/maps/altis.webp',
    scalePxPerKm: 133,
    gameTag: 'Arma 3',
  });
  const pendingMission = dbService.createCommunityMission({
    userId: author.id,
    authorName: author.username,
    title: 'Pending Mission',
    mapName: 'Altis',
    mapPresetId: 'altis',
    targets: [{ num: 1, name: 'Т1', distance: 500, azimuth: 90 }],
  });
  const pendingWeapon = dbService.createCommunityWeapon({
    userId: author.id,
    authorName: author.username,
    title: 'Pending Weapon',
    weaponType: 'rifle',
    caliber: '.338 LM',
  });

  // Скрыто от посторонних, видно автору и в очереди модерации
  assert.strictEqual(dbService.getCommunityMaps().some((m) => m.id === pendingMap.id), false);
  assert.strictEqual(dbService.getCommunityMissions().some((m) => m.id === pendingMission.id), false);
  assert.strictEqual(dbService.getCommunityWeapons().some((w) => w.id === pendingWeapon.id), false);
  assert.ok(
    dbService.getCommunityMissions(undefined, { viewerUserId: author.id }).some((m) => m.id === pendingMission.id)
  );

  const queueBefore = dbService.getModerationQueue();
  assert.ok(queueBefore.maps.some((m) => m.id === pendingMap.id));
  assert.ok(queueBefore.missions.some((m) => m.id === pendingMission.id));
  assert.ok(queueBefore.weapons.some((w) => w.id === pendingWeapon.id));

  // Модератор одобряет карту и оружие, отклоняет миссию с комментарием
  const approvedMap = dbService.moderateCommunityItem('map', pendingMap.id, mod.id, 'approved', 'Проверено');
  const approvedWeapon = dbService.moderateCommunityItem('weapon', pendingWeapon.id, mod.id, 'approved', 'ОК');
  const rejectedMission = dbService.moderateCommunityItem(
    'mission',
    pendingMission.id,
    mod.id,
    'rejected',
    'Укажите точную дистанцию'
  );

  assert.strictEqual(approvedMap.moderation_status, 'approved');
  assert.strictEqual(approvedWeapon.moderation_status, 'approved');
  assert.strictEqual(rejectedMission.moderation_status, 'rejected');
  assert.strictEqual(rejectedMission.moderation_note, 'Укажите точную дистанцию');

  assert.ok(dbService.getCommunityMaps().some((m) => m.id === pendingMap.id));
  assert.ok(dbService.getCommunityWeapons().some((w) => w.id === pendingWeapon.id));
  assert.strictEqual(dbService.getCommunityMissions().some((m) => m.id === pendingMission.id), false);
});

// 9. 30-Day Soft-Delete Trash Archive & Restore
test('Корзина 30 дней: перенос при удалении, восстановление и автоочистка истёкших записей', () => {
  const author = dbService.createUser(`trash_author_${Date.now()}`, 'hash', 'salt', 'player', false);
  const mod = dbService.createUser(`trash_mod_${Date.now()}`, 'hash', 'salt', 'moderator', false);

  const map = dbService.createCommunityMap({
    userId: author.id,
    authorName: author.username,
    title: 'Archived Map',
    imageUrl: '/maps/livonia.webp',
    scalePxPerKm: 320,
    gameTag: 'DayZ',
    moderationStatus: 'approved',
  });
  dbService.addComment({
    itemId: map.id,
    itemType: 'map',
    userId: author.id,
    authorName: author.username,
    authorRole: 'player',
    content: 'Комментарий к карте',
  });
  dbService.likeCommunityMap(map.id, mod.id);

  // Удаление переносит в deleted_content_archive со сроком 30 дней
  const deleted = dbService.deleteCommunityMap(map.id, mod.id, true, 'Проверка корзины');
  assert.strictEqual(deleted, true);
  assert.strictEqual(dbService.getCommunityMaps().some((m) => m.id === map.id), false);
  assert.strictEqual(dbService.getCommentsForItem(map.id).length, 0);

  const trashList = dbService.getDeletedArchive();
  const entry = trashList.find((r) => r.original_id === map.id);
  assert.ok(entry, 'Удалённая карта должна появиться в таблице deleted_content_archive');
  assert.strictEqual(entry.original_table, 'community_maps');
  assert.strictEqual(entry.reason, 'Проверка корзины');
  assert.ok(entry.daysRemaining >= 29 && entry.daysRemaining <= 30, 'Срок хранения должен составлять ~30 дней');
  const retentionMs = Date.parse(entry.purge_after) - Date.parse(entry.deleted_at);
  assert.strictEqual(retentionMs, 30 * 24 * 60 * 60 * 1000, 'Окно удержания должно равняться ровно 30 суткам');

  // Восстановление возвращает карту, комментарии и лайки
  const restored = dbService.restoreDeletedArchive(entry.id);
  assert.strictEqual(restored.originalId, map.id);
  assert.ok(dbService.getCommunityMaps().some((m) => m.id === map.id));
  assert.strictEqual(dbService.getCommentsForItem(map.id).length, 1);
  assert.ok(dbService.getUserLikedItemIds(mod.id).includes(map.id));
  assert.strictEqual(dbService.getDeletedArchive().some((r) => r.id === entry.id), false);

  // Проверка автоудаления просроченных записей из корзины
  const tempMission = dbService.createCommunityMission({
    userId: author.id,
    authorName: author.username,
    title: 'Expired Trash Mission',
    mapName: 'Livonia',
    mapPresetId: 'livonia',
    targets: [],
    moderationStatus: 'approved',
  });
  dbService.deleteCommunityMission(tempMission.id, mod.id, true, 'Истёкший элемент');
  const expiredEntry = dbService.getDeletedArchive().find((r) => r.original_id === tempMission.id);
  assert.ok(expiredEntry);

  const pastDate = new Date(Date.now() - 60_000).toISOString();
  db.prepare('UPDATE deleted_content_archive SET purge_after = ? WHERE id = ?').run(pastDate, expiredEntry.id);
  const purged = dbService.purgeExpiredDeletedArchive();
  assert.ok(purged >= 1, 'Просроченная запись должна быть удалена очисткой');
  assert.strictEqual(dbService.getDeletedArchive().some((r) => r.id === expiredEntry.id), false);
});

// 10. Migration of Legacy Seeded Test Missions Without Map Anchor Coordinates
test('Миграция тестовых замеров: старые сид-миссии получают точные координаты карты, пользовательские не затираются', () => {
  const user = dbService.createUser(`mig_author_${Date.now()}`, 'hash', 'salt', 'player', false);
  const legacyMission = dbService.createCommunityMission({
    userId: user.id,
    authorName: user.username,
    title: 'Arma 3: Контрснайперский сектор Аэродром Стратис',
    mapName: 'Stratis (8.2 km)',
    mapPresetId: 'stratis',
    targets: [{ num: 1, name: 'Старая точка без координат', distance: 890, azimuth: 44 }],
    moderationStatus: 'approved',
  });
  const customMission = dbService.createCommunityMission({
    userId: user.id,
    authorName: user.username,
    title: 'Arma 3: Пользовательский замер Аэродром Стратис',
    mapName: 'Stratis (8.2 km)',
    mapPresetId: 'stratis',
    targets: [
      {
        num: 1,
        name: 'Своя точка',
        distance: 500,
        azimuth: 180,
        start_pos_x: '1000',
        start_pos_y: '1000',
        target_pos_x: '1000',
        target_pos_y: '1220',
      },
    ],
    moderationStatus: 'approved',
  });

  initDatabase();

  const updatedLegacy = dbService.getCommunityMissions().find((m) => m.id === legacyMission.id);
  const untouchedCustom = dbService.getCommunityMissions().find((m) => m.id === customMission.id);
  assert.ok(updatedLegacy);
  assert.ok(Number.isFinite(Number(updatedLegacy.targets[0].start_pos_x)), 'Должны проставиться точные пиксельные координаты');
  assert.ok(Number.isFinite(Number(updatedLegacy.targets[0].target_pos_x)));
  assert.strictEqual(untouchedCustom.targets[0].name, 'Своя точка', 'Пользовательская миссия с координатами не должна измениться');
});

// 11. Security Hardening Verification Suite
test('Безопасность: отзыв сессионного токена при смене пароля или роли', () => {
  const uname = `sec_rev_${Date.now()}`;
  const { salt, hash } = hashPassword('StrongPass123!');
  const user = dbService.createUser(uname, hash, salt, 'admin', true);

  const tokenBefore = generateSessionToken(user.id);
  assert.strictEqual(verifySessionToken(tokenBefore), user.id, 'Токен должен быть валидным до изменений');

  // Смена пароля должна инвалидировать прежний токен
  const newHp = hashPassword('NewStrongPass456!');
  dbService.changeUserPassword(user.id, newHp.hash, newHp.salt);
  assert.strictEqual(verifySessionToken(tokenBefore), null, 'Старый токен должен быть отозван после смены пароля');

  const tokenAfterPwd = generateSessionToken(user.id);
  assert.strictEqual(verifySessionToken(tokenAfterPwd), user.id, 'Новый токен должен работать');

  // Понижение роли должно инвалидировать токен с прежней ролью
  dbService.adminUpdateUserRole(user.id, 'player', false);
  assert.strictEqual(verifySessionToken(tokenAfterPwd), null, 'Токен должен быть отозван после изменения роли');
});

test('Безопасность: отклонение сверхдлинных паролей (> 128) и поддельного X-Cluster-Secret', () => {
  const longPass = 'A'.repeat(200);
  assert.throws(() => hashPassword(longPass), /от 1 до 128/);
  assert.strictEqual(verifyPassword(longPass, '00'.repeat(16), '00'.repeat(64)), false);

  assert.strictEqual(verifyClusterSecret('secret-abc-123', 'secret-abc-123'), true);
  assert.strictEqual(verifyClusterSecret('secret-abc-124', 'secret-abc-123'), false);
  assert.strictEqual(verifyClusterSecret('', ''), false);
});

test('Безопасность: изоляция учётных записей в корзине и скрытие password_hash от модераторов', () => {
  const targetUser = dbService.createUser(`trash_u_${Date.now()}`, 'secret_hash_val', 'secret_salt_val', 'admin', true);
  const deleted = dbService.deleteUser(targetUser.id, 'admin');
  assert.strictEqual(deleted, true);

  // Модератор не видит удалённые аккаунты в корзине
  const modTrash = dbService.getDeletedArchive(150, false);
  assert.strictEqual(modTrash.some((r) => r.original_table === 'users' && r.original_id === targetUser.id), false);

  // Администратор видит запись, но password_hash и salt очищены
  const adminTrash = dbService.getDeletedArchive(150, true);
  const entry = adminTrash.find((r) => r.original_table === 'users' && r.original_id === targetUser.id);
  assert.ok(entry, 'Админ должен видеть удалённого пользователя в корзине');
  assert.strictEqual(entry.payload.password_hash, undefined, 'password_hash не должен утекать в API корзины');
  assert.strictEqual(entry.payload.salt, undefined, 'salt не должен утекать в API корзины');

  // Модератор не может восстановить аккаунт из корзины
  assert.throws(() => dbService.restoreDeletedArchive(entry.id, false), /только администратору/);

  // Администратор может восстановить
  const restored = dbService.restoreDeletedArchive(entry.id, true);
  assert.strictEqual(restored.originalId, targetUser.id);
});

test('Безопасность: защита дефолтных профилей и изоляция приватных целей комнат', () => {
  const defaultRifle = dbService.getRifles().find((r) => r.is_default);
  assert.ok(defaultRifle, 'Должен существовать встроенный профиль винтовки');
  assert.throws(
    () => dbService.upsertRifle({ ...defaultRifle, v0: 9999 }, false),
    /только администратору/
  );

  const secretRoom = `SEC_${Date.now()}`;
  dbService.addTarget({
    id: `tgt_priv_${Date.now()}`,
    session_id: secretRoom,
    num: 1,
    name: 'Секретная цель',
    distance: 700,
    azimuth: 90,
    target_pos_y: '100',
    target_pos_x: '100',
    weapon: 'M40A5',
    time_of_flight: 1.1,
    hud_y: '↓ 4.5 MRAD',
    hud_x: '↔ 0.0 MRAD',
  });
  const globalTargets = dbService.getTargets();
  assert.strictEqual(
    globalTargets.some((t) => t.session_id === secretRoom),
    false,
    'Цели приватных комнат не должны возвращаться без sessionId'
  );
  const roomTargets = dbService.getTargets(secretRoom);
  assert.strictEqual(roomTargets.length, 1);
});

test('Безопасность: валидация imageUrl (anti-XSS) и cluster URL (anti-SSRF)', () => {
  assert.strictEqual(isValidImageUrl('/maps/everon_hd.webp'), true);
  assert.strictEqual(isValidImageUrl('https://cdn.windycalc.com/map.webp'), true);
  assert.strictEqual(isValidImageUrl('data:image/webp;base64,UklGRh4AAABXRUJQ'), true);
  assert.strictEqual(isValidImageUrl('javascript:alert(1)'), false);
  assert.strictEqual(isValidImageUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.strictEqual(isValidImageUrl('data:text/html;base64,PHNjcmlwdD4='), false);

  assert.strictEqual(validateSafeClusterUrl('https://db.windycalc.com').ok, true);
  assert.strictEqual(validateSafeClusterUrl('http://127.0.0.1:3001').ok, false);
  assert.strictEqual(validateSafeClusterUrl('http://169.254.169.254/latest/meta-data').ok, false);
  assert.strictEqual(validateSafeClusterUrl('http://localhost:3001').ok, false);
  assert.strictEqual(validateSafeClusterUrl('http://192.168.1.10:3001').ok, false);
  assert.strictEqual(validateSafeClusterUrl('file:///etc/passwd').ok, false);
});

test('Оптимизация: созданы все 14 SQLite-индексов и пакетная выборка пользователей работает корректно', () => {
  const indexes = db
    .prepare("SELECT name FROM sqlite_master WHERE type='index' AND name LIKE 'idx_%'")
    .all()
    .map((r: any) => r.name);
  assert.ok(indexes.length >= 14, `Ожидалось >= 14 индексов, найдено ${indexes.length}`);

  const users = dbService.getAllUsers();
  assert.ok(Array.isArray(users) && users.length > 0);
  assert.ok(users[0].stats && typeof users[0].stats.totalItems === 'number');
});

console.log('\n============================================================');
console.log(`  ИТОГ ТЕСТИРОВАНИЯ: ${passed} пройдено, ${failed} провалено`);
console.log('============================================================\n');

try {
  db.close();
} catch {}
if (usingTempDb) {
  for (const suffix of ['', '-wal', '-shm']) {
    try {
      fs.unlinkSync(`${tempDbPath}${suffix}`);
    } catch {}
  }
}

if (failed > 0) {
  process.exit(1);
}
