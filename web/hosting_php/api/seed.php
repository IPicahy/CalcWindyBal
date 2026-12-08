<?php
if (!defined('WINDY_API_ENTRY')) {
    http_response_code(403);
    exit;
}

function windy_build_seeded_target($p)
{
    $dx = $p['tx'] - $p['sx'];
    $dy = $p['ty'] - $p['sy'];
    $distPx = hypot($dx, $dy);
    $distance = (int) round(($distPx / $p['scalePxPerKm']) * 1000.0);
    $rawAz = fmod((rad2deg(atan2($dx, -$dy)) + 360.0), 360.0);
    if ($rawAz < 0) {
        $rawAz += 360.0;
    }
    $azimuth = round($rawAz, 1);
    $tofPerKm = isset($p['tofPerKm']) ? (float) $p['tofPerKm'] : 0.0;
    $milAt1Km = isset($p['milAt1Km']) ? (float) $p['milAt1Km'] : 0.0;
    $isSniper = ($tofPerKm > 0.0 && $milAt1Km > 0.0);
    $tof = $isSniper ? round(pow($distance / 1000.0, 1.18) * $tofPerKm, 2) : 0;
    $dropMil = $isSniper ? round(pow($distance / 1000.0, 1.45) * $milAt1Km, 1) : 0;
    $windMil = isset($p['windMil']) ? $p['windMil'] : '0.3 MIL';

    return array(
        'id' => $p['id'],
        'num' => (int) $p['num'],
        'name' => $p['name'],
        'distance' => $distance,
        'azimuth' => $azimuth,
        'delta_h' => 0,
        'cant' => 0,
        'start_pos_x' => (string) $p['sx'],
        'start_pos_y' => (string) $p['sy'],
        'target_pos_x' => (string) $p['tx'],
        'target_pos_y' => (string) $p['ty'],
        'weapon' => $p['weapon'],
        'time_of_flight' => $tof,
        'hud_y' => $isSniper ? ($dropMil . ' MIL') : ($distance . ' м'),
        'hud_x' => $isSniper ? $windMil : '—',
        'description' => $isSniper ? ($p['name'] . ': ' . $distance . ' м, азимут ' . $azimuth . '°') : ($p['name'] . ': ' . $distance . ' м'),
        'summary_text' => $isSniper ? ($distance . 'м • ' . $azimuth . '° • ' . $dropMil . ' MIL') : ($distance . ' м'),
        'compact_payload' => $distance . 'm_' . $azimuth . 'd',
    );
}

function windy_get_hardened_seed_users()
{
    $adminPass = getenv('WINDY_ADMIN_PASSWORD') ?: 'admin_demo_pass';
    $modPass = getenv('WINDY_MOD_PASSWORD') ?: 'mod_demo_pass';
    $playerPass = getenv('WINDY_PLAYER_PASSWORD') ?: 'player_demo_pass';
    $userPass = getenv('WINDY_USER_PASSWORD') ?: 'user_demo_pass';

    return array(
        array('id' => 'usr_admin', 'username' => 'Admin', 'legacy' => 'admin1234', 'pass' => $adminPass, 'role' => 'admin', 'is_admin' => 1, 'color' => '#ef4444', 'clan' => 'HQ', 'game' => 'Arma Reforger', 'region' => 'RU', 'bio' => 'Администратор базы данных и настроек Windy Calc.'),
        array('id' => 'usr_mod', 'username' => 'Moderator', 'legacy' => 'mod1234', 'pass' => $modPass, 'role' => 'moderator', 'is_admin' => 0, 'color' => '#10b981', 'clan' => 'MOD', 'game' => 'Arma Reforger', 'region' => 'RU', 'bio' => 'Модератор сообщества: проверка карт, замеров, профилей оружия и комментариев.'),
        array('id' => 'usr_player1', 'username' => 'PlayerOne', 'legacy' => 'player1234', 'pass' => $playerPass, 'role' => 'player', 'is_admin' => 0, 'color' => '#3b82f6', 'clan' => 'SSO', 'game' => 'DayZ', 'region' => 'RU', 'bio' => 'Снайпер-разведчик. Калибры .308 Win, 7.62x54R и .338 Lapua.'),
        array('id' => 'usr_ghost', 'username' => 'Ghost_Viper', 'legacy' => 'tactical123', 'pass' => $userPass, 'role' => 'player', 'is_admin' => 0, 'color' => '#8b5cf6', 'clan' => '75TH', 'game' => 'Arma Reforger', 'region' => 'GLOBAL', 'bio' => 'Designated Marksman, Everon operations.'),
        array('id' => 'usr_cherno', 'username' => 'Cherno_Hawk', 'legacy' => 'tactical123', 'pass' => $userPass, 'role' => 'player', 'is_admin' => 0, 'color' => '#f59e0b', 'clan' => 'BEAR', 'game' => 'DayZ', 'region' => 'RU', 'bio' => 'Корректировщик в секторе Зеленогорск — СЗП.'),
        array('id' => 'usr_squad', 'username' => 'Squad_Actual', 'legacy' => 'tactical123', 'pass' => $userPass, 'role' => 'player', 'is_admin' => 0, 'color' => '#06b6d4', 'clan' => '1ST-CAV', 'game' => 'Squad', 'region' => 'GLOBAL', 'bio' => 'Squad Leader & FOB fire support coordinator.'),
        array('id' => 'usr_mortar', 'username' => 'Mortar_Ivan', 'legacy' => 'tactical123', 'pass' => $userPass, 'role' => 'player', 'is_admin' => 0, 'color' => '#ec4899', 'clan' => 'VDV', 'game' => 'Squad', 'region' => 'RU', 'bio' => 'Командир минометного расчета 2Б14 Поднос.'),
        array('id' => 'usr_altis', 'username' => 'Altis_Reaper', 'legacy' => 'tactical123', 'pass' => $userPass, 'role' => 'player', 'is_admin' => 0, 'color' => '#3b82f6', 'clan' => 'TF-141', 'game' => 'Arma 3', 'region' => 'GLOBAL', 'bio' => 'Extreme long-range .408 CheyTac ballistics specialist.'),
        array('id' => 'usr_livonia', 'username' => 'Livonia_Scout', 'legacy' => 'tactical123', 'pass' => $userPass, 'role' => 'player', 'is_admin' => 0, 'color' => '#10b981', 'clan' => 'GROM', 'game' => 'DayZ', 'region' => 'GLOBAL', 'bio' => 'Reconnaissance & terrain grid calibration.'),
        array('id' => 'usr_fallujah', 'username' => 'Fallujah_Lead', 'legacy' => 'tactical123', 'pass' => $userPass, 'role' => 'player', 'is_admin' => 0, 'color' => '#f59e0b', 'clan' => 'USMC', 'game' => 'Squad', 'region' => 'GLOBAL', 'bio' => 'Urban mortar & counter-sniper grid planner.'),
        array('id' => 'usr_everon', 'username' => 'Everon_Marksman', 'legacy' => 'tactical123', 'pass' => $userPass, 'role' => 'player', 'is_admin' => 0, 'color' => '#8b5cf6', 'clan' => 'GRU', 'game' => 'Arma Reforger', 'region' => 'RU', 'bio' => 'Пристрелка высот Сен-Филипп и Монтиньяк.'),
    );
}

function windy_harden_legacy_seed_passwords(PDO $pdo)
{
    $flagStmt = $pdo->prepare('SELECT value FROM settings WHERE key = ? LIMIT 1');
    $flagStmt->execute(array('seed_passwords_hardened_v2'));
    $flag = $flagStmt->fetchColumn();
    if ($flag === '1') {
        return;
    }

    $now = windy_now_iso();
    $upd = $pdo->prepare('UPDATE users SET password_hash = ?, salt = ?, updated_at = ? WHERE id = ?');
    foreach (windy_get_hardened_seed_users() as $u) {
        $existing = windy_find_user_by_username($pdo, $u['username']);
        if ($existing && windy_verify_password($u['legacy'], $existing['password_hash'])) {
            $hp = windy_hash_password($u['pass']);
            $upd->execute(array($hp['hash'], $hp['salt'], $now, $existing['id']));
        }
    }

    $setFlag = $pdo->prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    $setFlag->execute(array('seed_passwords_hardened_v2', '1'));
}

function windy_seed_if_empty(PDO $pdo)
{
    $usersCount = (int) $pdo->query('SELECT count(*) FROM users')->fetchColumn();
    $riflesCount = (int) $pdo->query('SELECT count(*) FROM rifle_profiles')->fetchColumn();
    if ($usersCount === 0 || $riflesCount === 0) {
        windy_seed_all($pdo, false);
    } else {
        windy_harden_legacy_seed_passwords($pdo);
    }
}

function windy_seed_all(PDO $pdo, $resetCommunity = false)
{
    $now = windy_now_iso();

    return windy_with_tx($pdo, function () use ($pdo, $resetCommunity, $now) {
        if ($resetCommunity) {
            $pdo->exec('DELETE FROM community_maps');
            $pdo->exec('DELETE FROM community_missions');
            $pdo->exec('DELETE FROM community_weapons');
            $pdo->exec('DELETE FROM community_comments');
            $pdo->exec('DELETE FROM likes');
            $pdo->exec('DELETE FROM deleted_content_archive');
        }

        // 1. Default + Custom Rifles
        $rifles = array(
            array(
                'id' => 'm40a5',
                'name' => 'M40A5 (.308 Win / M61)',
                'v0' => 845.0,
                'k_drag' => 0.22,
                'wind_factor' => 4.8,
                'gravity_factor' => 1.0,
                'twist_step' => 254.0,
                'bullet_weight' => 11.3,
                'caliber' => '7.62x51mm',
                'is_default' => 1,
                'scope_table' => array(
                    '100' => 0.0, '200' => 0.4, '300' => 1.0, '400' => 1.6, '500' => 2.5,
                    '600' => 3.8, '700' => 4.5, '800' => 5.7, '900' => 7.0, '1000' => 8.2,
                    '1100' => 10.1, '1200' => 12.7, '1300' => 16.0, '1400' => 20.0, '1500' => 24.7,
                    '1600' => 30.1, '1700' => 36.2, '1800' => 43.0, '1900' => 50.5, '2000' => 58.7,
                ),
            ),
            array(
                'id' => 'm200',
                'name' => 'M200_Intervention (.408 CheyTac)',
                'v0' => 915.0,
                'k_drag' => 0.12,
                'wind_factor' => 3.296,
                'gravity_factor' => 1.0,
                'twist_step' => 330.0,
                'bullet_weight' => 27.1,
                'caliber' => '.408 CheyTac',
                'is_default' => 1,
                'scope_table' => array(
                    '100' => 0.0, '200' => 0.0, '300' => 0.0, '400' => 0.1, '500' => 0.6,
                    '600' => 1.0, '700' => 1.4, '800' => 2.1, '900' => 2.5, '1000' => 3.2,
                    '1100' => 3.8, '1200' => 4.2, '1300' => 4.8, '1400' => 5.5, '1500' => 6.4,
                    '1600' => 7.2, '1700' => 8.0, '1800' => 9.1, '1900' => 10.4, '2000' => 12.0,
                ),
            ),
            array(
                'id' => 'dvl10',
                'name' => 'DVL-10 (.308 Win / M61)',
                'v0' => 845.0,
                'k_drag' => 0.22,
                'wind_factor' => 3.662,
                'gravity_factor' => 1.0,
                'twist_step' => 254.0,
                'bullet_weight' => 11.3,
                'caliber' => '7.62x51mm',
                'is_default' => 1,
                'scope_table' => array(
                    '100' => 0.0, '200' => 0.3, '300' => 0.8, '400' => 1.5, '500' => 2.0,
                    '600' => 3.2, '700' => 4.2, '800' => 5.5, '900' => 6.7, '1000' => 8.3,
                    '1100' => 10.2, '1200' => 12.4, '1300' => 15.0, '1400' => 18.2, '1500' => 21.9,
                    '1600' => 26.2, '1700' => 31.0, '1800' => 36.5, '1900' => 42.6, '2000' => 49.3,
                ),
            ),
            array(
                'id' => 'orsis_t5000',
                'name' => 'Орсис_Т-5000 (СЦ-152 8.6х70 мм)',
                'v0' => 900.0,
                'k_drag' => 0.2,
                'wind_factor' => 3.652,
                'gravity_factor' => 1.0,
                'twist_step' => 254.0,
                'bullet_weight' => 16.2,
                'caliber' => '.338 Lapua Mag',
                'is_default' => 1,
                'scope_table' => array(
                    '100' => 0.0, '200' => 0.2, '300' => 0.7, '400' => 1.2, '500' => 1.9,
                    '600' => 2.7, '700' => 3.6, '800' => 4.6, '900' => 5.7, '1000' => 6.9,
                    '1100' => 8.2, '1200' => 9.7, '1300' => 11.4, '1400' => 13.3, '1500' => 15.4,
                    '1600' => 17.8, '1700' => 20.4, '1800' => 23.3, '1900' => 26.5, '2000' => 30.1,
                ),
            ),
            array(
                'id' => 'sv98',
                'name' => 'СВ-98 (7Н14 7.62х54 мм)',
                'v0' => 825.0,
                'k_drag' => 0.24,
                'wind_factor' => 4.12,
                'gravity_factor' => 1.0,
                'twist_step' => 240.0,
                'bullet_weight' => 9.9,
                'caliber' => '7.62x54R',
                'is_default' => 1,
                'scope_table' => array(
                    '100' => 0.0, '200' => 0.4, '300' => 1.0, '400' => 1.8, '500' => 2.8,
                    '600' => 4.0, '700' => 5.4, '800' => 7.1, '900' => 9.1, '1000' => 11.4,
                    '1100' => 14.1, '1200' => 17.2, '1300' => 20.8, '1400' => 24.9, '1500' => 29.6,
                    '1600' => 35.0, '1700' => 41.2, '1800' => 48.2, '1900' => 56.1, '2000' => 65.0,
                ),
            ),
            array(
                'id' => 'm110_sass',
                'name' => 'M110 SASS (.308 Win / M118LR)',
                'v0' => 783.0,
                'k_drag' => 0.25,
                'wind_factor' => 4.45,
                'gravity_factor' => 1.0,
                'twist_step' => 285.0,
                'bullet_weight' => 11.34,
                'caliber' => '7.62x51mm NATO',
                'is_default' => 0,
                'scope_table' => array(
                    '100' => 0.0, '200' => 0.5, '300' => 1.3, '400' => 2.3, '500' => 3.5,
                    '600' => 4.9, '700' => 6.4, '800' => 8.2, '900' => 10.3, '1000' => 12.6,
                    '1100' => 15.2, '1200' => 18.1, '1300' => 21.4, '1400' => 25.0, '1500' => 29.1,
                ),
            ),
        );

        $insRifle = $pdo->prepare('INSERT OR IGNORE INTO rifle_profiles (id, name, v0, k_drag, wind_factor, gravity_factor, twist_step, bullet_weight, caliber, scope_table, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        foreach ($rifles as $r) {
            $insRifle->execute(array(
                $r['id'], $r['name'], $r['v0'], $r['k_drag'], $r['wind_factor'],
                $r['gravity_factor'], $r['twist_step'], $r['bullet_weight'], $r['caliber'],
                json_encode($r['scope_table'], JSON_UNESCAPED_UNICODE),
                $r['is_default'], $now, $now,
            ));
        }

        // 2. Default Mortars
        $mortars = array(
            array(
                'id' => '2b14',
                'name' => '82-мм 2Б14 «Поднос» • О-832ДУ (ОФ)',
                'caliber' => 82,
                'min_range' => 50,
                'max_range' => 2300,
                'mil_type' => 'USSR_6000',
                'charges' => array(
                    '0' => array('v0' => 76, 'minDist' => 50, 'maxDist' => 500, 'dispersion' => 13),
                    '1' => array('v0' => 100, 'minDist' => 100, 'maxDist' => 800, 'dispersion' => 21),
                    '2' => array('v0' => 132, 'minDist' => 200, 'maxDist' => 1400, 'dispersion' => 33),
                    '3' => array('v0' => 159, 'minDist' => 300, 'maxDist' => 1800, 'dispersion' => 44),
                    '4' => array('v0' => 187, 'minDist' => 400, 'maxDist' => 2300, 'dispersion' => 55),
                ),
            ),
            array(
                'id' => '2s12',
                'name' => '2С12 «Сани» (120-мм)',
                'caliber' => 120,
                'min_range' => 480,
                'max_range' => 7100,
                'mil_type' => 'USSR_6000',
                'charges' => array(
                    '0' => array('v0' => 119, 'minDist' => 480, 'maxDist' => 1400),
                    '1' => array('v0' => 172, 'minDist' => 900, 'maxDist' => 2800),
                    '2' => array('v0' => 221, 'minDist' => 1500, 'maxDist' => 4300),
                    '3' => array('v0' => 263, 'minDist' => 2000, 'maxDist' => 5700),
                    '4' => array('v0' => 302, 'minDist' => 2500, 'maxDist' => 7100),
                ),
            ),
            array(
                'id' => 'm224',
                'name' => 'M224 Mortar (60-mm NATO)',
                'caliber' => 60,
                'min_range' => 70,
                'max_range' => 3500,
                'mil_type' => 'NATO_6400',
                'charges' => array(
                    '0' => array('v0' => 68, 'minDist' => 70, 'maxDist' => 450),
                    '1' => array('v0' => 128, 'minDist' => 250, 'maxDist' => 1400),
                    '2' => array('v0' => 174, 'minDist' => 550, 'maxDist' => 2400),
                    '3' => array('v0' => 215, 'minDist' => 900, 'maxDist' => 3500),
                ),
            ),
            array(
                'id' => 'm252',
                'name' => '81-мм M252 • M821 (ОФ / HE)',
                'caliber' => 81,
                'min_range' => 50,
                'max_range' => 2900,
                'mil_type' => 'NATO_6400',
                'charges' => array(
                    '0' => array('v0' => 66, 'minDist' => 50, 'maxDist' => 400, 'dispersion' => 10),
                    '1' => array('v0' => 101, 'minDist' => 100, 'maxDist' => 900, 'dispersion' => 23),
                    '2' => array('v0' => 138, 'minDist' => 200, 'maxDist' => 1600, 'dispersion' => 39),
                    '3' => array('v0' => 168, 'minDist' => 300, 'maxDist' => 2300, 'dispersion' => 54),
                    '4' => array('v0' => 196, 'minDist' => 400, 'maxDist' => 2900, 'dispersion' => 69),
                ),
            ),
        );

        $insMortar = $pdo->prepare('INSERT OR IGNORE INTO mortar_profiles (id, name, caliber, min_range, max_range, mil_type, charges, elevation_table, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 1, ?, ?)');
        foreach ($mortars as $m) {
            $insMortar->execute(array(
                $m['id'], $m['name'], $m['caliber'], $m['min_range'], $m['max_range'],
                $m['mil_type'], json_encode($m['charges'], JSON_UNESCAPED_UNICODE), $now, $now,
            ));
        }

        // 3. Users (11 accounts with hardened passwords)
        $seedUsersDef = windy_get_hardened_seed_users();

        $usersByName = array();
        $insUser = $pdo->prepare('INSERT OR IGNORE INTO users (id, username, password_hash, salt, role, is_admin, avatar_color, bio, clan_tag, preferred_game, region, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        foreach ($seedUsersDef as $u) {
            $existing = windy_find_user_by_username($pdo, $u['username']);
            if (!$existing) {
                $hp = windy_hash_password($u['pass']);
                $insUser->execute(array(
                    $u['id'], $u['username'], $hp['hash'], $hp['salt'],
                    $u['role'], $u['is_admin'], $u['color'], $u['bio'],
                    $u['clan'], $u['game'], $u['region'], $now, $now,
                ));
                $usersByName[$u['username']] = array(
                    'id' => $u['id'],
                    'username' => $u['username'],
                    'clan' => $u['clan'],
                    'region' => $u['region'],
                    'role' => $u['role'],
                );
            } else {
                $usersByName[$u['username']] = array(
                    'id' => $existing['id'],
                    'username' => $existing['username'],
                    'clan' => isset($existing['clan_tag']) ? $existing['clan_tag'] : $u['clan'],
                    'region' => isset($existing['region']) ? $existing['region'] : $u['region'],
                    'role' => $existing['role'],
                );
            }
        }

        // 4. Community Maps (10 approved + 1 pending)
        $existingMapsCount = (int) $pdo->query('SELECT count(*) FROM community_maps')->fetchColumn();
        $createdMapIds = array();
        if ($existingMapsCount === 0) {
            $maps = array(
                array('id' => 'map_everon_hd', 'author' => 'PlayerOne', 'title' => 'Everon - Сектор Сен-Филипп & Монтиньяк', 'tag' => 'Arma Reforger', 'scale' => 320, 'grid' => 1000, 'desc' => 'Топографическая карта высот острова Эверон. Детальная разметка холмов и дорог вокруг Сен-Филиппа.', 'url' => '/maps/everon_hd.webp', 'likes' => 64, 'dl' => 138, 'status' => 'approved'),
                array('id' => 'map_arland_hd', 'author' => 'Admin', 'title' => 'Arland - ВПП и Островной Гарнизон', 'tag' => 'Arma Reforger', 'scale' => 1000, 'grid' => 500, 'desc' => 'Остров Арланд. Сетка для минометного расчета вокруг взлетно-посадочной полосы.', 'url' => '/maps/arland_hd.webp', 'likes' => 52, 'dl' => 114, 'status' => 'approved'),
                array('id' => 'map_chernarus', 'author' => 'Cherno_Hawk', 'title' => 'Chernarus+ - Зеленогорск & Военная база', 'tag' => 'DayZ', 'scale' => 252, 'grid' => 1000, 'desc' => 'Топографическая сетка Chernarus+ с изолиниями высот. Засады вокруг военной базы и высоты 280м.', 'url' => '/maps/chernarus.webp', 'likes' => 79, 'dl' => 168, 'status' => 'approved'),
                array('id' => 'map_livonia', 'author' => 'Livonia_Scout', 'title' => 'Livonia - Река Брена & Южные Бункеры', 'tag' => 'DayZ', 'scale' => 445, 'grid' => 1000, 'desc' => 'Ливония. Пристрелянная речная долина и густые южные лесные массивы для снайперских пар.', 'url' => '/maps/livonia.webp', 'likes' => 47, 'dl' => 104, 'status' => 'approved'),
                array('id' => 'map_gorodok', 'author' => 'Mortar_Ivan', 'title' => 'Squad - Долина Городок (Tactical Topo)', 'tag' => 'Squad', 'scale' => 500, 'grid' => 500, 'desc' => 'Сетка для минометов 2Б14 Поднос и ПТРК Корнет. Перепады высот до 180 метров между холмами.', 'url' => '/maps/gorodok.webp', 'likes' => 71, 'dl' => 152, 'status' => 'approved'),
                array('id' => 'map_fallujah', 'author' => 'Fallujah_Lead', 'title' => 'Squad - Фаллуджа: Городские Кварталы', 'tag' => 'Squad', 'scale' => 680, 'grid' => 300, 'desc' => 'Сетка плотной городской застройки. Снайперские секторы обстрела перекрестков и мостов.', 'url' => '/maps/fallujah.webp', 'likes' => 43, 'dl' => 96, 'status' => 'approved'),
                array('id' => 'map_yehorivka', 'author' => 'Squad_Actual', 'title' => 'Squad - Егоровка: Открытые Поля', 'tag' => 'Squad', 'scale' => 500, 'grid' => 500, 'desc' => 'Степные секторы обстрела на дистанции 1000+ метров. Склады и элеватор.', 'url' => '/maps/yehorivka.webp', 'likes' => 58, 'dl' => 126, 'status' => 'approved'),
                array('id' => 'map_altis', 'author' => 'Altis_Reaper', 'title' => 'Arma 3 - Altis: Побережье Кавалы & Залив', 'tag' => 'Arma 3', 'scale' => 109, 'grid' => 1000, 'desc' => 'Остров Алтис. Координатная разметка побережья и горного хребта для дальнобойной снайперской стрельбы.', 'url' => '/maps/altis.webp', 'likes' => 83, 'dl' => 176, 'status' => 'approved'),
                array('id' => 'map_stratis', 'author' => 'Ghost_Viper', 'title' => 'Arma 3 - Stratis: Аэродром & Бухта Агия Марина', 'tag' => 'Arma 3', 'scale' => 440, 'grid' => 1000, 'desc' => 'Скалистый остров Стратис. Пристрелянные доминирующие высоты над радиолокационной станцией.', 'url' => '/maps/stratis.webp', 'likes' => 39, 'dl' => 88, 'status' => 'approved'),
                array('id' => 'map_malden', 'author' => 'Everon_Marksman', 'title' => 'Arma 3 - Malden 2035: Островная Гряда', 'tag' => 'Arma 3', 'scale' => 232, 'grid' => 1000, 'desc' => 'Остров Мальден. Тактическая сетка для минометов и винтовок калибра 7.62x51 и .338 Lapua.', 'url' => '/maps/malden.webp', 'likes' => 45, 'dl' => 100, 'status' => 'approved'),
                array('id' => 'map_pending_1', 'author' => 'PlayerOne', 'title' => 'Everon — Тест сектора Монтиньяк (на модерации)', 'tag' => 'Arma Reforger', 'scale' => 320, 'grid' => 1000, 'desc' => 'Новая пользовательская разметка перекрёстка Монтиньяк для проверки премодерации.', 'url' => '/maps/everon.webp', 'likes' => 0, 'dl' => 0, 'status' => 'pending'),
            );

            $insMap = $pdo->prepare('INSERT INTO community_maps (id, user_id, author_name, author_clan, title, description, image_url, scale_px_per_km, grid_size_m, game_tag, likes_count, downloads_count, created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($maps as $m) {
                $au = $usersByName[$m['author']];
                $modBy = $m['status'] === 'approved' ? $usersByName['Moderator']['id'] : '';
                $modAt = $m['status'] === 'approved' ? $now : '';
                $insMap->execute(array(
                    $m['id'], $au['id'], $au['username'], $au['clan'], $m['title'], $m['desc'],
                    $m['url'], $m['scale'], $m['grid'], $m['tag'], $m['likes'], $m['dl'],
                    $now, $now, $au['region'], $m['status'], '', $modBy, $modAt,
                ));
                $createdMapIds[] = $m['id'];
            }
        }

        // 5. Community Missions (4 approved + 1 pending)
        $existingMissionsCount = (int) $pdo->query('SELECT count(*) FROM community_missions')->fetchColumn();
        $createdMissionIds = array();
        if ($existingMissionsCount === 0) {
            $missions = array(
                array(
                    'id' => 'mis_dayz_zelenogorsk',
                    'author' => 'PlayerOne',
                    'title' => 'DayZ: Сектор Зеленогорск — Военная база & Green Mountain',
                    'mapName' => 'Chernarus+ (15.4 km)',
                    'mapPresetId' => 'chernarus',
                    'desc' => 'Реальные замеры с высоты 296 восточнее Зеленогорска: казармы западной военной базы, северная АЗС и радиовышка Green Mountain.',
                    'likes' => 54,
                    'dl' => 113,
                    'status' => 'approved',
                    'targets' => array(
                        windy_build_seeded_target(array('id' => 'seed_dayz_1', 'num' => 1, 'name' => 'Казармы военной базы', 'sx' => 835, 'sy' => 2525, 'tx' => 575, 'ty' => 2568, 'scalePxPerKm' => 252, 'weapon' => 'Дальномер')),
                        windy_build_seeded_target(array('id' => 'seed_dayz_2', 'num' => 2, 'name' => 'АЗС северный въезд', 'sx' => 835, 'sy' => 2525, 'tx' => 672, 'ty' => 2456, 'scalePxPerKm' => 252, 'weapon' => 'Дальномер')),
                        windy_build_seeded_target(array('id' => 'seed_dayz_3', 'num' => 3, 'name' => 'Вышка Green Mountain', 'sx' => 835, 'sy' => 2525, 'tx' => 928, 'ty' => 2368, 'scalePxPerKm' => 252, 'weapon' => 'Дальномер')),
                    ),
                ),
                array(
                    'id' => 'mis_squad_gorodok',
                    'author' => 'Admin',
                    'title' => 'Squad: Замеры в долине "Городок" — Речная переправа',
                    'mapName' => 'Gorodok (4.1 km)',
                    'mapPresetId' => 'gorodok',
                    'desc' => 'Реальные ориентиры в излучине реки с западного гребня: резервуары нефтебазы, восточный мост и южный перекрёсток.',
                    'likes' => 48,
                    'dl' => 101,
                    'status' => 'approved',
                    'targets' => array(
                        windy_build_seeded_target(array('id' => 'seed_squad_1', 'num' => 1, 'name' => 'Резервуары нефтебазы', 'sx' => 1070, 'sy' => 575, 'tx' => 860, 'ty' => 265, 'scalePxPerKm' => 500, 'weapon' => 'Дальномер')),
                        windy_build_seeded_target(array('id' => 'seed_squad_2', 'num' => 2, 'name' => 'Восточный мост реки', 'sx' => 1070, 'sy' => 575, 'tx' => 1485, 'ty' => 512, 'scalePxPerKm' => 500, 'weapon' => 'Дальномер')),
                        windy_build_seeded_target(array('id' => 'seed_squad_3', 'num' => 3, 'name' => 'Южный перекрёсток', 'sx' => 1070, 'sy' => 575, 'tx' => 1318, 'ty' => 815, 'scalePxPerKm' => 500, 'weapon' => 'Дальномер')),
                    ),
                ),
                array(
                    'id' => 'mis_reforger_stphilippe',
                    'author' => 'Everon_Marksman',
                    'title' => 'Arma Reforger: Сектор Сен-Филипп — Трасса & ВПП',
                    'mapName' => 'Everon (12.8 km)',
                    'mapPresetId' => 'everon',
                    'desc' => 'Снайперская позиция на гребне восточнее Сен-Филиппа: контроль южной развязки шоссе, КПП аэродрома и северных ангаров ВПП.',
                    'likes' => 61,
                    'dl' => 127,
                    'status' => 'approved',
                    'targets' => array(
                        windy_build_seeded_target(array('id' => 'seed_ref_1', 'num' => 1, 'name' => 'Южная развязка шоссе', 'sx' => 1735, 'sy' => 620, 'tx' => 1568, 'ty' => 668, 'scalePxPerKm' => 320, 'weapon' => 'M24 Sniper (.308 Win)', 'tofPerKm' => 1.48, 'milAt1Km' => 8.8, 'windMil' => '0.4 MIL')),
                        windy_build_seeded_target(array('id' => 'seed_ref_2', 'num' => 2, 'name' => 'Южный торец ВПП / КПП', 'sx' => 1735, 'sy' => 620, 'tx' => 1518, 'ty' => 505, 'scalePxPerKm' => 320, 'weapon' => 'M24 Sniper (.308 Win)', 'tofPerKm' => 1.48, 'milAt1Km' => 8.8, 'windMil' => '0.7 MIL')),
                        windy_build_seeded_target(array('id' => 'seed_ref_3', 'num' => 3, 'name' => 'Северные ангары ВПП', 'sx' => 1735, 'sy' => 620, 'tx' => 1582, 'ty' => 328, 'scalePxPerKm' => 320, 'weapon' => 'M24 Sniper (.308 Win)', 'tofPerKm' => 1.48, 'milAt1Km' => 8.8, 'windMil' => '-0.3 MIL')),
                    ),
                ),
                array(
                    'id' => 'mis_arma3_stratis',
                    'author' => 'Altis_Reaper',
                    'title' => 'Arma 3: Контрснайперский сектор Аэродром Стратис',
                    'mapName' => 'Stratis (8.2 km)',
                    'mapPresetId' => 'stratis',
                    'desc' => 'Пристрелка перрона, диспетчерской вышки и РЛС взлётно-посадочной полосы аэродрома Стратис с высоты 110.',
                    'likes' => 42,
                    'dl' => 89,
                    'status' => 'approved',
                    'targets' => array(
                        windy_build_seeded_target(array('id' => 'seed_a3_1', 'num' => 1, 'name' => 'Перрон и ангары ВПП', 'sx' => 1255, 'sy' => 1275, 'tx' => 892, 'ty' => 1198, 'scalePxPerKm' => 440, 'weapon' => 'M320 LRR (.408 CheyTac)', 'tofPerKm' => 1.18, 'milAt1Km' => 5.5, 'windMil' => '0.2 MIL')),
                        windy_build_seeded_target(array('id' => 'seed_a3_2', 'num' => 2, 'name' => 'Диспетчерская вышка ВПП', 'sx' => 1255, 'sy' => 1275, 'tx' => 877, 'ty' => 1098, 'scalePxPerKm' => 440, 'weapon' => 'M320 LRR (.408 CheyTac)', 'tofPerKm' => 1.18, 'milAt1Km' => 5.5, 'windMil' => '0.4 MIL')),
                        windy_build_seeded_target(array('id' => 'seed_a3_3', 'num' => 3, 'name' => 'РЛС южного торца ВПП', 'sx' => 1255, 'sy' => 1275, 'tx' => 736, 'ty' => 1418, 'scalePxPerKm' => 440, 'weapon' => 'M320 LRR (.408 CheyTac)', 'tofPerKm' => 1.18, 'milAt1Km' => 5.5, 'windMil' => '0.6 MIL')),
                    ),
                ),
                array(
                    'id' => 'mis_pending_arland',
                    'author' => 'PlayerOne',
                    'title' => 'Arland: Замеры маяка и бухты Арланда (ожидает модерации)',
                    'mapName' => 'Arland (4.0 km)',
                    'mapPresetId' => 'arland',
                    'desc' => 'Тестовая миссия для проверки очереди премодерации модератором/администратором.',
                    'likes' => 0,
                    'dl' => 0,
                    'status' => 'pending',
                    'targets' => array(
                        windy_build_seeded_target(array('id' => 'seed_arl_1', 'num' => 1, 'name' => 'Маяк северной косы', 'sx' => 920, 'sy' => 1100, 'tx' => 540, 'ty' => 680, 'scalePxPerKm' => 1000, 'weapon' => 'M40A5 (.308 Win / M61)', 'tofPerKm' => 1.33, 'milAt1Km' => 8.2, 'windMil' => '0.5 MIL')),
                    ),
                ),
            );

            $insMission = $pdo->prepare('INSERT INTO community_missions (id, user_id, author_name, author_clan, title, description, map_name, map_preset_id, targets_json, likes_count, downloads_count, created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($missions as $ms) {
                $au = $usersByName[$ms['author']];
                $modBy = $ms['status'] === 'approved' ? $usersByName['Moderator']['id'] : '';
                $modAt = $ms['status'] === 'approved' ? $now : '';
                $insMission->execute(array(
                    $ms['id'], $au['id'], $au['username'], $au['clan'], $ms['title'], $ms['desc'],
                    $ms['mapName'], $ms['mapPresetId'], json_encode($ms['targets'], JSON_UNESCAPED_UNICODE),
                    $ms['likes'], $ms['dl'], $now, $now, $au['region'], $ms['status'], '', $modBy, $modAt,
                ));
                $createdMissionIds[] = $ms['id'];
            }
        }

        // 6. Community Weapons (8 approved)
        $existingWeaponsCount = (int) $pdo->query('SELECT count(*) FROM community_weapons')->fetchColumn();
        $createdWeaponIds = array();
        if ($existingWeaponsCount === 0) {
            $weapons = array(
                array(
                    'id' => 'wpn_m24_sws', 'author' => 'PlayerOne', 'title' => 'M24 SWS Match 175gr (Arma Reforger)',
                    'desc' => 'Идеально выверенная баллистика для армейской M24. Матчевый патрон M118LR 175 гран.',
                    'gameTag' => 'Arma Reforger', 'weaponType' => 'rifle', 'caliber' => '.308 Win / 7.62x51 NATO',
                    'v0' => 790, 'kDrag' => 0.00038, 'windFactor' => 0.045, 'bulletWeight' => 11.34, 'twistStep' => 285,
                    'scopeTable' => array('100' => 0, '200' => 0.5, '300' => 1.3, '400' => 2.3, '500' => 3.4, '600' => 4.8, '700' => 6.3, '800' => 8.0, '900' => 10.0, '1000' => 12.3),
                    'mortarData' => null, 'likes' => 68, 'dl' => 212,
                ),
                array(
                    'id' => 'wpn_svd_7n1', 'author' => 'Admin', 'title' => 'СВД 7.62х54R 7Н1 Снайперский (Arma Reforger)',
                    'desc' => 'Профиль для классической СВД с прицелом ПСО-1 в Arma Reforger. Специальный снайперский патрон 7Н1.',
                    'gameTag' => 'Arma Reforger', 'weaponType' => 'rifle', 'caliber' => '7.62x54mm R',
                    'v0' => 830, 'kDrag' => 0.00036, 'windFactor' => 0.042, 'bulletWeight' => 9.8, 'twistStep' => 240,
                    'scopeTable' => array('100' => 0, '200' => 0.4, '300' => 1.1, '400' => 2.0, '500' => 3.1, '600' => 4.4, '700' => 5.9, '800' => 7.6, '900' => 9.6, '1000' => 11.9),
                    'mortarData' => null, 'likes' => 74, 'dl' => 230,
                ),
                array(
                    'id' => 'wpn_m21_art2', 'author' => 'Ghost_Viper', 'title' => 'M21 SWS 7.62x51mm ART-II (Arma Reforger)',
                    'desc' => 'Полуавтоматическая снайперская винтовка армии США с оптикой ART-II для средних и дальних дистанций.',
                    'gameTag' => 'Arma Reforger', 'weaponType' => 'rifle', 'caliber' => '7.62x51mm NATO',
                    'v0' => 810, 'kDrag' => 0.00037, 'windFactor' => 0.044, 'bulletWeight' => 11.0, 'twistStep' => 254,
                    'scopeTable' => array('100' => 0, '200' => 0.5, '300' => 1.2, '400' => 2.2, '500' => 3.3, '600' => 4.6, '700' => 6.1, '800' => 7.8, '900' => 9.8, '1000' => 12.1),
                    'mortarData' => null, 'likes' => 41, 'dl' => 131,
                ),
                array(
                    'id' => 'wpn_2b14_podnos', 'author' => 'Mortar_Ivan', 'title' => 'Миномет 2Б14 "Поднос" 82-мм (Arma Reforger)',
                    'desc' => 'Полная артиллерийская таблица прицелов в тысячных (MIL). Заряды 0, 1, 2 для баллистического вычислителя.',
                    'gameTag' => 'Arma Reforger', 'weaponType' => 'mortar', 'caliber' => '82mm High Explosive',
                    'v0' => null, 'kDrag' => null, 'windFactor' => null, 'bulletWeight' => 11.3, 'twistStep' => 254,
                    'scopeTable' => null,
                    'mortarData' => array(
                        'minRange' => 80,
                        'maxRange' => 3100,
                        'milType' => 'soviet',
                        'charges' => array('Charge 0 (80-450m)', 'Charge 1 (450-1600m)', 'Charge 2 (1600-3100m)'),
                    ),
                    'likes' => 86, 'dl' => 266,
                ),
                array(
                    'id' => 'wpn_m320_lrr', 'author' => 'Altis_Reaper', 'title' => 'M320 LRR .408 CheyTac (Arma 3)',
                    'desc' => 'Сверхдальнобойная антиматериальная винтовка для дистанций свыше 1500-2200 метров.',
                    'gameTag' => 'Arma 3', 'weaponType' => 'rifle', 'caliber' => '.408 CheyTac (10.36x77mm)',
                    'v0' => 910, 'kDrag' => 0.00028, 'windFactor' => 0.028, 'bulletWeight' => 27.1, 'twistStep' => 330,
                    'scopeTable' => array('200' => 0, '400' => 1.1, '600' => 2.4, '800' => 4.0, '1000' => 5.8, '1200' => 7.9, '1400' => 10.4, '1600' => 13.3, '1800' => 16.7, '2000' => 20.6),
                    'mortarData' => null, 'likes' => 89, 'dl' => 275,
                ),
                array(
                    'id' => 'wpn_gm6_lynx', 'author' => 'Altis_Reaper', 'title' => 'GM6 Lynx 12.7x108mm APDS (Arma 3)',
                    'desc' => 'Крупнокалиберная снайперская винтовка булл-пап. Бронебойный подкалиберный боеприпас APDS.',
                    'gameTag' => 'Arma 3', 'weaponType' => 'rifle', 'caliber' => '12.7x108mm',
                    'v0' => 865, 'kDrag' => 0.00033, 'windFactor' => 0.035, 'bulletWeight' => 48.0, 'twistStep' => 380,
                    'scopeTable' => array('100' => 0, '200' => 0.4, '300' => 1.0, '400' => 1.9, '500' => 2.9, '600' => 4.1, '700' => 5.5, '800' => 7.1, '900' => 9.0, '1000' => 11.2),
                    'mortarData' => null, 'likes' => 55, 'dl' => 173,
                ),
                array(
                    'id' => 'wpn_mar10_338', 'author' => 'Everon_Marksman', 'title' => 'MAR-10 .338 Lapua Magnum (Arma 3 Marksmen)',
                    'desc' => 'Высокоточная снайперская винтовка под патрон .338 Lapua Magnum для работы на дистанциях до 1600м.',
                    'gameTag' => 'Arma 3', 'weaponType' => 'rifle', 'caliber' => '.338 Lapua Magnum',
                    'v0' => 835, 'kDrag' => 0.00031, 'windFactor' => 0.032, 'bulletWeight' => 16.2, 'twistStep' => 254,
                    'scopeTable' => array('100' => 0, '200' => 0.4, '300' => 1.1, '400' => 2.0, '500' => 3.1, '600' => 4.4, '700' => 5.9, '800' => 7.6, '900' => 9.5, '1000' => 11.7),
                    'mortarData' => null, 'likes' => 63, 'dl' => 197,
                ),
                array(
                    'id' => 'wpn_cyrus_93', 'author' => 'Squad_Actual', 'title' => 'Cyrus 9.3x64mm Marksman (Arma 3 Marksmen)',
                    'desc' => 'Мощная снайперская винтовка под патрон 9.3 мм. Высокое останавливающее действие.',
                    'gameTag' => 'Arma 3', 'weaponType' => 'rifle', 'caliber' => '9.3x64mm Brenneke',
                    'v0' => 750, 'kDrag' => 0.00034, 'windFactor' => 0.038, 'bulletWeight' => 16.5, 'twistStep' => 250,
                    'scopeTable' => array('100' => 0, '200' => 0.5, '300' => 1.3, '400' => 2.3, '500' => 3.5, '600' => 4.9, '700' => 6.6, '800' => 8.5, '900' => 10.7, '1000' => 13.2),
                    'mortarData' => null, 'likes' => 34, 'dl' => 110,
                ),
            );

            $insWeapon = $pdo->prepare('INSERT INTO community_weapons (id, user_id, author_name, author_clan, title, description, game_tag, weapon_type, caliber, v0, k_drag, wind_factor, gravity_factor, twist_step, bullet_weight, scope_table_json, mortar_data_json, likes_count, downloads_count, created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($weapons as $w) {
                $au = $usersByName[$w['author']];
                $insWeapon->execute(array(
                    $w['id'], $au['id'], $au['username'], $au['clan'], $w['title'], $w['desc'],
                    $w['gameTag'], $w['weaponType'], $w['caliber'],
                    $w['v0'], $w['kDrag'], $w['windFactor'], 1.0, $w['twistStep'], $w['bulletWeight'],
                    $w['scopeTable'] !== null ? json_encode($w['scopeTable'], JSON_UNESCAPED_UNICODE) : null,
                    $w['mortarData'] !== null ? json_encode($w['mortarData'], JSON_UNESCAPED_UNICODE) : null,
                    $w['likes'], $w['dl'], $now, $now, $au['region'], 'approved', '', $usersByName['Moderator']['id'], $now,
                ));
                $createdWeaponIds[] = $w['id'];
            }
        }

        // 7. Comments (15)
        $existingCommentsCount = (int) $pdo->query('SELECT count(*) FROM community_comments')->fetchColumn();
        if ($existingCommentsCount === 0) {
            $sampleComments = array(
                'Отличная калибровка! Сетка идеально ложится на внутриигровые квадраты.',
                'Проверил на дистанции 850м при боковом ветре 4 м/с — поправка сошлась в первый милдот.',
                'Забрал в арсенал нашего отряда. Удобно работать парой снайпер-корректировщик.',
                'Точные ориентиры по азимуту, минометная батарея накрыла цель со второго залпа!',
                'Использую эту схему уже вторую неделю на серверах RU-кластера — стабильно и точно.',
            );
            $insComment = $pdo->prepare('INSERT INTO community_comments (id, item_id, item_type, user_id, author_name, author_clan, author_role, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $commentSpecs = array(
                array('map_everon_hd', 'map', 'Ghost_Viper', 0),
                array('map_arland_hd', 'map', 'Everon_Marksman', 1),
                array('map_chernarus', 'map', 'PlayerOne', 2),
                array('map_gorodok', 'map', 'Mortar_Ivan', 3),
                array('map_altis', 'map', 'Altis_Reaper', 4),
                array('wpn_m24_sws', 'weapon', 'Everon_Marksman', 1),
                array('wpn_svd_7n1', 'weapon', 'Cherno_Hawk', 0),
                array('wpn_2b14_podnos', 'weapon', 'Squad_Actual', 3),
                array('wpn_m320_lrr', 'weapon', 'Ghost_Viper', 2),
                array('wpn_mar10_338', 'weapon', 'PlayerOne', 4),
                array('mis_dayz_zelenogorsk', 'mission', 'Cherno_Hawk', 0),
                array('mis_squad_gorodok', 'mission', 'Mortar_Ivan', 3),
                array('mis_reforger_stphilippe', 'mission', 'PlayerOne', 1),
                array('mis_arma3_stratis', 'mission', 'Altis_Reaper', 2),
                array('map_everon_hd', 'map', 'Admin', 4),
            );
            foreach ($commentSpecs as $idx => $spec) {
                $au = $usersByName[$spec[2]];
                $insComment->execute(array(
                    'cmt_seed_' . ($idx + 1),
                    $spec[0], $spec[1], $au['id'], $au['username'], $au['clan'], $au['role'],
                    $sampleComments[$spec[3]], $now,
                ));
            }
        }

        // 8. Initial Likes rows
        $existingLikes = (int) $pdo->query('SELECT count(*) FROM likes')->fetchColumn();
        if ($existingLikes === 0) {
            $insLike = $pdo->prepare('INSERT OR IGNORE INTO likes (id, user_id, item_id, created_at) VALUES (?, ?, ?, ?)');
            $likePairs = array(
                array($usersByName['PlayerOne']['id'], 'map_gorodok'),
                array($usersByName['PlayerOne']['id'], 'wpn_svd_7n1'),
                array($usersByName['Admin']['id'], 'map_everon_hd'),
                array($usersByName['Admin']['id'], 'mis_dayz_zelenogorsk'),
            );
            foreach ($likePairs as $idx => $pair) {
                $insLike->execute(array('like_seed_' . ($idx + 1), $pair[0], $pair[1], $now));
            }
        }

        // 9. Sample Targets & Demo Room "2026"
        $existingTargets = (int) $pdo->query('SELECT count(*) FROM targets')->fetchColumn();
        $demoRoomTargets = array();
        if ($existingTargets === 0) {
            $targetsSeed = array(
                array('id' => 'tgt_seed_1', 'session_id' => '2026', 'num' => 1, 'name' => 'Блокпост Монтиньяк', 'distance' => 840, 'azimuth' => 142.5, 'y' => '620', 'x' => '1735', 'weapon' => 'M40A5 (.308 Win / M61)', 'tof' => 1.09, 'hud_y' => '↓ ВНИЗ 6.3 MRAD', 'hud_x' => '→ ВПРАВО 1.8 MRAD', 'desc' => 'Высота у входа в Монтиньяк, ветер 4 м/с'),
                array('id' => 'tgt_seed_2', 'session_id' => '2026', 'num' => 2, 'name' => 'Вышка Сен-Филипп', 'distance' => 1150, 'azimuth' => 214.0, 'y' => '505', 'x' => '1518', 'weapon' => 'Орсис_Т-5000 (СЦ-152 8.6х70 мм)', 'tof' => 1.46, 'hud_y' => '↓ ВНИЗ 9.0 MRAD', 'hud_x' => '← ВЛЕВО 2.1 MRAD', 'desc' => 'Оперативный наблюдательный пункт на хребте'),
                array('id' => 'tgt_seed_3', 'session_id' => 'LOCAL', 'num' => 3, 'name' => 'Ангар ВПП Стратис', 'distance' => 1320, 'azimuth' => 88.4, 'y' => '1198', 'x' => '892', 'weapon' => 'M200_Intervention (.408 CheyTac)', 'tof' => 1.54, 'hud_y' => '↓ ВНИЗ 4.9 MRAD', 'hud_x' => '→ ВПРАВО 1.1 MRAD', 'desc' => 'Дальний рубеж аэродрома'),
                array('id' => 'tgt_seed_4', 'session_id' => 'LOCAL', 'num' => 4, 'name' => 'Миномётный расчёт В-1', 'distance' => 1650, 'azimuth' => 315.2, 'y' => '815', 'x' => '1318', 'weapon' => '2Б14 «Поднос» (82-мм)', 'tof' => 21.8, 'hud_y' => 'ПРИЦЕЛ 1185 тыс.', 'hud_x' => 'АЗИМУТ 315.2°', 'desc' => 'Батарея в излучине долины Городок'),
                array('id' => 'tgt_seed_5', 'session_id' => 'LOCAL', 'num' => 5, 'name' => 'КПП Зеленогорск', 'distance' => 640, 'azimuth' => 271.5, 'y' => '2568', 'x' => '575', 'weapon' => 'СВ-98 (7Н14 7.62х54 мм)', 'tof' => 0.86, 'hud_y' => '↓ ВНИЗ 4.5 MRAD', 'hud_x' => '→ ВПРАВО 0.9 MRAD', 'desc' => 'Западная военная база Chernarus+'),
                array('id' => 'tgt_seed_6', 'session_id' => 'LOCAL', 'num' => 6, 'name' => 'Мост Фаллуджа Юг', 'distance' => 980, 'azimuth' => 44.0, 'y' => '910', 'x' => '1120', 'weapon' => 'DVL-10 (.308 Win / M61)', 'tof' => 1.28, 'hud_y' => '↓ ВНИЗ 8.0 MRAD', 'hud_x' => '← ВЛЕВО 1.5 MRAD', 'desc' => 'Сектор переправы городских кварталов'),
            );
            $insTgt = $pdo->prepare('INSERT INTO targets (id, session_id, num, name, distance, azimuth, target_pos_y, target_pos_x, weapon, time_of_flight, hud_y, hud_x, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            foreach ($targetsSeed as $t) {
                $insTgt->execute(array(
                    $t['id'], $t['session_id'], $t['num'], $t['name'], $t['distance'], $t['azimuth'],
                    $t['y'], $t['x'], $t['weapon'], $t['tof'], $t['hud_y'], $t['hud_x'], $t['desc'], $now,
                ));
                if ($t['session_id'] === '2026') {
                    $demoRoomTargets[] = array(
                        'id' => $t['id'],
                        'session_id' => $t['session_id'],
                        'num' => $t['num'],
                        'name' => $t['name'],
                        'distance' => $t['distance'],
                        'azimuth' => $t['azimuth'],
                        'target_pos_y' => $t['y'],
                        'target_pos_x' => $t['x'],
                        'weapon' => $t['weapon'],
                        'time_of_flight' => $t['tof'],
                        'hud_y' => $t['hud_y'],
                        'hud_x' => $t['hud_x'],
                        'description' => $t['desc'],
                        'created_at' => $now,
                    );
                }
            }
        }

        // Demo room "2026"
        $existingDemoRoom = $pdo->prepare('SELECT code FROM rooms WHERE code = ?');
        $existingDemoRoom->execute(array('2026'));
        if (!$existingDemoRoom->fetch()) {
            $roomState = array(
                'members' => array(),
                'messages' => array(
                    array(
                        'id' => 'msg_seed_2026_1',
                        'sender' => 'PlayerOne',
                        'clanTag' => 'SSO',
                        'role' => 'spotter',
                        'text' => 'Демо-канал #2026 готов: цели Блокпост Монтиньяк (840м) и Вышка Сен-Филипп (1150м) синхронизированы.',
                        'timestamp' => gmdate('H:i:s'),
                        'isQuickCommand' => true,
                    ),
                ),
                'sharedEnv' => array(
                    'windSpeed' => 4.2,
                    'windDir' => 115,
                    'mapPresetId' => 'everon',
                    'updatedBy' => 'PlayerOne',
                    'updatedAt' => gmdate('H:i:s'),
                ),
                'groupMissions' => new \stdClass(),
                'totSync' => null,
            );
            $insRoom = $pdo->prepare('INSERT INTO rooms (code, last_target_id, last_message, state_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)');
            $insRoom->execute(array(
                '2026',
                'tgt_seed_1',
                'Демо-канал #2026 активен',
                json_encode($roomState, JSON_UNESCAPED_UNICODE),
                $now,
                $now,
            ));
        }

        // 10. Sample deleted item in 30-day archive for testing Trash Restore
        $existingArchive = (int) $pdo->query('SELECT count(*) FROM deleted_content_archive')->fetchColumn();
        if ($existingArchive === 0) {
            $archivedPayload = array(
                'id' => 'map_archived_test',
                'user_id' => $usersByName['PlayerOne']['id'],
                'author_name' => 'PlayerOne',
                'author_clan' => 'SSO',
                'title' => 'Malden — Учебный полигон (архив для теста восстановления)',
                'description' => 'Удалённая публикация в 30-дневной корзине для проверки функции восстановления модератором.',
                'image_url' => '/maps/malden.webp',
                'scale_px_per_km' => 232,
                'grid_size_m' => 1000,
                'game_tag' => 'Arma 3',
                'likes_count' => 7,
                'downloads_count' => 14,
                'created_at' => $now,
                'updated_at' => $now,
                'origin_region' => 'RU',
                'moderation_status' => 'approved',
                'moderation_note' => '',
                'moderated_by' => $usersByName['Moderator']['id'],
                'moderated_at' => $now,
            );
            windy_archive_record($pdo, array(
                'originalTable' => 'community_maps',
                'originalId' => 'map_archived_test',
                'itemType' => 'map',
                'title' => $archivedPayload['title'],
                'authorId' => $usersByName['PlayerOne']['id'],
                'deletedBy' => 'Moderator',
                'reason' => 'Тестовая запись 30-дневного архива',
                'payload' => $archivedPayload,
                'related' => array('comments' => array(), 'likes' => array()),
            ));
        }

        return windy_get_system_stats($pdo, '');
    });
}
