<?php
if (!defined('WINDY_API_ENTRY')) {
    http_response_code(403);
    exit;
}

function windy_uuid()
{
    $data = random_bytes(16);
    $data[6] = chr((ord($data[6]) & 0x0f) | 0x40);
    $data[8] = chr((ord($data[8]) & 0x3f) | 0x80);
    $hex = bin2hex($data);
    return sprintf(
        '%s-%s-%s-%s-%s',
        substr($hex, 0, 8),
        substr($hex, 8, 4),
        substr($hex, 12, 4),
        substr($hex, 16, 4),
        substr($hex, 20, 12)
    );
}

function windy_now_iso()
{
    $mt = microtime(true);
    $sec = (int) floor($mt);
    $ms = (int) floor(($mt - $sec) * 1000);
    if ($ms < 0) {
        $ms = 0;
    }
    if ($ms > 999) {
        $ms = 999;
    }
    return gmdate('Y-m-d\TH:i:s.', $sec) . sprintf('%03d', $ms) . 'Z';
}

function windy_iso_plus_days($days)
{
    $ts = time() + ((int) $days * 86400);
    return gmdate('Y-m-d\TH:i:s.000\Z', $ts);
}

function windy_now_ms()
{
    return (int) round(microtime(true) * 1000);
}

function windy_lower($s)
{
    $str = (string) $s;
    if (function_exists('mb_strtolower')) {
        return mb_strtolower($str, 'UTF-8');
    }
    return strtolower($str);
}

function windy_upper($s)
{
    $str = (string) $s;
    if (function_exists('mb_strtoupper')) {
        return mb_strtoupper($str, 'UTF-8');
    }
    return strtoupper($str);
}

function windy_base64url_encode($data)
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function windy_base64url_decode($data)
{
    $padded = strtr($data, '-_', '+/');
    $rem = strlen($padded) % 4;
    if ($rem > 0) {
        $padded .= str_repeat('=', 4 - $rem);
    }
    return base64_decode($padded, true);
}

function windy_hash_password($password)
{
    $pass = (string) $password;
    if (strlen($pass) === 0 || strlen($pass) > 72) {
        throw new \RuntimeException('Пароль должен содержать от 1 до 72 байт');
    }
    $salt = bin2hex(random_bytes(16));
    $hash = password_hash($pass, PASSWORD_BCRYPT);
    return array('salt' => $salt, 'hash' => $hash);
}

function windy_verify_password($password, $hash)
{
    $pass = (string) $password;
    if (!is_string($hash) || $hash === '' || $pass === '' || strlen($pass) > 128) {
        return false;
    }
    return password_verify($pass, $hash);
}

function windy_compute_user_fingerprint(PDO $pdo, $userId, $secret)
{
    try {
        $st = $pdo->prepare('SELECT password_hash, role FROM users WHERE id = ? LIMIT 1');
        $st->execute(array((string) $userId));
        $row = $st->fetch();
        if (!$row || empty($row['password_hash'])) {
            return '';
        }
        return substr(hash_hmac('sha256', $row['password_hash'] . ':' . (isset($row['role']) ? $row['role'] : 'player'), $secret), 0, 16);
    } catch (\Throwable $e) {
        return '';
    }
}

function windy_sign_token($userId, $secret, ?PDO $pdo = null)
{
    $nowMs = windy_now_ms();
    $expMs = $nowMs + (7 * 86400 * 1000);
    $payloadObj = array('uid' => (string) $userId, 'iat' => $nowMs, 'exp' => $expMs);
    if ($pdo !== null) {
        $fp = windy_compute_user_fingerprint($pdo, $userId, $secret);
        if ($fp !== '') {
            $payloadObj['fp'] = $fp;
        }
    }
    $payload = windy_base64url_encode(json_encode($payloadObj, JSON_UNESCAPED_UNICODE));
    $sig = windy_base64url_encode(hash_hmac('sha256', $payload, $secret, true));
    return $payload . '.' . $sig;
}

function windy_verify_token($token, $secret, ?PDO $pdo = null)
{
    if (!is_string($token) || strlen($token) > 512 || strpos($token, '.') === false) {
        return null;
    }
    $parts = explode('.', $token, 2);
    if (count($parts) !== 2 || $parts[0] === '' || $parts[1] === '') {
        return null;
    }
    $expectedSig = windy_base64url_encode(hash_hmac('sha256', $parts[0], $secret, true));
    if (!hash_equals($expectedSig, $parts[1])) {
        return null;
    }
    $decodedRaw = windy_base64url_decode($parts[0]);
    if ($decodedRaw === false) {
        return null;
    }
    $decoded = json_decode($decodedRaw, true);
    if (!is_array($decoded) || empty($decoded['uid'])) {
        return null;
    }
    $nowMs = windy_now_ms();
    $iat = isset($decoded['iat']) ? (float) $decoded['iat'] : 0;
    $exp = isset($decoded['exp']) ? (float) $decoded['exp'] : ($iat + 7 * 86400 * 1000);
    if ($iat <= 0 || $iat > $nowMs + 60000 || $exp < $nowMs) {
        return null;
    }
    $uid = (string) $decoded['uid'];
    if ($pdo !== null) {
        $currentFp = windy_compute_user_fingerprint($pdo, $uid, $secret);
        if ($currentFp === '') {
            return null;
        }
        if (empty($decoded['fp']) || !hash_equals($currentFp, (string) $decoded['fp'])) {
            return null;
        }
    }
    return $uid;
}

function windy_escape_like($s)
{
    return str_replace(array('\\', '%', '_'), array('\\\\', '\\%', '\\_'), (string) $s);
}

function windy_mask_postgres_url($url)
{
    $url = (string) $url;
    return preg_replace('~://([^:/?#]+):([^@/?#]+)@~', '://$1:****@', $url);
}

function windy_is_valid_image_url($url)
{
    if (!is_string($url)) {
        return false;
    }
    $trimmed = trim($url);
    if ($trimmed === '' || strlen($trimmed) > 10 * 1024 * 1024) {
        return false;
    }
    if (preg_match('~^/maps/[a-zA-Z0-9._-]+$~', $trimmed)) {
        return true;
    }
    if (preg_match('~^data:image/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$~i', $trimmed)) {
        return true;
    }
    $parts = @parse_url($trimmed);
    return is_array($parts) && isset($parts['scheme']) && strtolower($parts['scheme']) === 'https' && !empty($parts['host']);
}

function windy_is_private_ip($ip)
{
    $ip = strtolower(trim((string) $ip));
    if ($ip === '') {
        return true;
    }
    if (filter_var($ip, FILTER_VALIDATE_IP)) {
        return filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_NO_PRIV_RANGE | FILTER_FLAG_NO_RES_RANGE) === false;
    }
    return true;
}

function windy_validate_safe_cluster_url($rawUrl)
{
    if (!is_string($rawUrl) || trim($rawUrl) === '') {
        return array('ok' => false, 'error' => 'URL кластера не задан');
    }
    $trimmed = rtrim(trim($rawUrl), '/');
    $parts = @parse_url($trimmed);
    if (!is_array($parts) || empty($parts['scheme']) || empty($parts['host'])) {
        return array('ok' => false, 'error' => 'Некорректный формат URL кластера');
    }
    $scheme = strtolower($parts['scheme']);
    if ($scheme !== 'http' && $scheme !== 'https') {
        return array('ok' => false, 'error' => 'Разрешены только протоколы HTTP и HTTPS');
    }
    if (!empty($parts['user']) || !empty($parts['pass'])) {
        return array('ok' => false, 'error' => 'Учётные данные в URL запрещены');
    }
    $host = strtolower($parts['host']);
    if ($host === 'localhost' || substr($host, -6) === '.local' || substr($host, -9) === '.internal') {
        return array('ok' => false, 'error' => 'Внутренние и локальные адреса запрещены');
    }
    if (filter_var($host, FILTER_VALIDATE_IP) && windy_is_private_ip($host)) {
        return array('ok' => false, 'error' => 'Приватные или зарезервированные IP-адреса запрещены');
    }
    $port = isset($parts['port']) ? (':' . (int) $parts['port']) : '';
    return array('ok' => true, 'normalized' => $scheme . '://' . $host . $port);
}

function windy_normalize_role($role, $isAdmin = 0)
{
    if ($role === 'admin' || !empty($isAdmin)) {
        return 'admin';
    }
    if ($role === 'moderator') {
        return 'moderator';
    }
    return 'player';
}

function windy_is_admin($user)
{
    if (!$user || !is_array($user)) {
        return false;
    }
    return windy_normalize_role(isset($user['role']) ? $user['role'] : '', isset($user['is_admin']) ? $user['is_admin'] : 0) === 'admin';
}

function windy_can_moderate($user)
{
    if (!$user || !is_array($user)) {
        return false;
    }
    $role = windy_normalize_role(isset($user['role']) ? $user['role'] : '', isset($user['is_admin']) ? $user['is_admin'] : 0);
    return $role === 'admin' || $role === 'moderator';
}

function windy_with_tx(PDO $pdo, $fn)
{
    $pdo->exec('BEGIN IMMEDIATE');
    try {
        $result = call_user_func($fn);
        $pdo->exec('COMMIT');
        return $result;
    } catch (\Throwable $e) {
        try {
            $pdo->exec('ROLLBACK');
        } catch (\Throwable $ignore) {
        }
        throw $e;
    }
}

function windy_format_user($row)
{
    if (!$row || !is_array($row)) {
        return null;
    }
    $role = windy_normalize_role(isset($row['role']) ? $row['role'] : '', isset($row['is_admin']) ? $row['is_admin'] : 0);
    return array(
        'id' => (string) $row['id'],
        'username' => (string) $row['username'],
        'role' => $role,
        'is_admin' => ($role === 'admin'),
        'avatar_color' => isset($row['avatar_color']) && $row['avatar_color'] ? (string) $row['avatar_color'] : '#3b82f6',
        'bio' => isset($row['bio']) ? (string) $row['bio'] : '',
        'clan_tag' => isset($row['clan_tag']) ? (string) $row['clan_tag'] : '',
        'preferred_game' => isset($row['preferred_game']) && $row['preferred_game'] ? (string) $row['preferred_game'] : 'Arma Reforger',
        'region' => isset($row['region']) && $row['region'] ? (string) $row['region'] : 'RU',
        'created_at' => isset($row['created_at']) ? (string) $row['created_at'] : '',
        'updated_at' => isset($row['updated_at']) ? (string) $row['updated_at'] : '',
    );
}

function windy_format_rifle($row)
{
    $scope = json_decode(isset($row['scope_table']) ? $row['scope_table'] : '{}', true);
    if (!is_array($scope) || empty($scope)) {
        $scope = new \stdClass();
    }
    return array(
        'id' => (string) $row['id'],
        'name' => (string) $row['name'],
        'v0' => (float) $row['v0'],
        'k_drag' => (float) $row['k_drag'],
        'wind_factor' => (float) $row['wind_factor'],
        'gravity_factor' => isset($row['gravity_factor']) ? (float) $row['gravity_factor'] : 1.0,
        'twist_step' => isset($row['twist_step']) ? (float) $row['twist_step'] : 254.0,
        'bullet_weight' => isset($row['bullet_weight']) ? (float) $row['bullet_weight'] : 11.3,
        'caliber' => isset($row['caliber']) ? (string) $row['caliber'] : '.308 Win',
        'scope_table' => $scope,
        'is_default' => !empty($row['is_default']),
    );
}

function windy_format_mortar($row)
{
    $charges = json_decode(isset($row['charges']) ? $row['charges'] : '{}', true);
    if (!is_array($charges) || empty($charges)) {
        $charges = new \stdClass();
    }
    $out = array(
        'id' => (string) $row['id'],
        'name' => (string) $row['name'],
        'caliber' => (float) $row['caliber'],
        'minRange' => (float) $row['min_range'],
        'maxRange' => (float) $row['max_range'],
        'milType' => (string) $row['mil_type'],
        'charges' => $charges,
        'is_default' => !empty($row['is_default']),
    );
    if (!empty($row['elevation_table'])) {
        $elev = json_decode($row['elevation_table'], true);
        if (is_array($elev)) {
            $out['elevationTable'] = $elev;
        }
    }
    return $out;
}

function windy_format_target($row)
{
    return array(
        'id' => (string) $row['id'],
        'session_id' => isset($row['session_id']) ? $row['session_id'] : null,
        'num' => (int) $row['num'],
        'name' => (string) $row['name'],
        'distance' => (float) $row['distance'],
        'azimuth' => (float) $row['azimuth'],
        'target_pos_y' => (string) $row['target_pos_y'],
        'target_pos_x' => (string) $row['target_pos_x'],
        'weapon' => (string) $row['weapon'],
        'time_of_flight' => (float) $row['time_of_flight'],
        'hud_y' => (string) $row['hud_y'],
        'hud_x' => (string) $row['hud_x'],
        'description' => isset($row['description']) ? $row['description'] : '',
        'created_at' => isset($row['created_at']) ? (string) $row['created_at'] : '',
    );
}

function windy_format_map($row)
{
    return array(
        'id' => (string) $row['id'],
        'user_id' => (string) $row['user_id'],
        'author_name' => (string) $row['author_name'],
        'author_clan' => isset($row['author_clan']) ? (string) $row['author_clan'] : '',
        'title' => (string) $row['title'],
        'description' => isset($row['description']) ? (string) $row['description'] : '',
        'image_url' => (string) $row['image_url'],
        'scale_px_per_km' => (float) $row['scale_px_per_km'],
        'grid_size_m' => isset($row['grid_size_m']) ? (float) $row['grid_size_m'] : 1000.0,
        'game_tag' => isset($row['game_tag']) ? (string) $row['game_tag'] : 'Arma Reforger',
        'likes_count' => (int) (isset($row['likes_count']) ? $row['likes_count'] : 0),
        'downloads_count' => (int) (isset($row['downloads_count']) ? $row['downloads_count'] : 0),
        'created_at' => (string) $row['created_at'],
        'updated_at' => isset($row['updated_at']) ? (string) $row['updated_at'] : '',
        'origin_region' => isset($row['origin_region']) ? (string) $row['origin_region'] : 'RU',
        'moderation_status' => isset($row['moderation_status']) && $row['moderation_status'] ? (string) $row['moderation_status'] : 'approved',
        'moderation_note' => isset($row['moderation_note']) ? (string) $row['moderation_note'] : '',
        'moderated_by' => isset($row['moderated_by']) ? (string) $row['moderated_by'] : '',
        'moderated_at' => isset($row['moderated_at']) ? (string) $row['moderated_at'] : '',
    );
}

function windy_format_mission($row)
{
    $targets = array();
    if (!empty($row['targets_json'])) {
        $decoded = json_decode($row['targets_json'], true);
        if (is_array($decoded)) {
            $targets = $decoded;
        }
    }
    return array(
        'id' => (string) $row['id'],
        'user_id' => (string) $row['user_id'],
        'author_name' => (string) $row['author_name'],
        'author_clan' => isset($row['author_clan']) ? (string) $row['author_clan'] : '',
        'title' => (string) $row['title'],
        'description' => isset($row['description']) ? (string) $row['description'] : '',
        'map_name' => (string) $row['map_name'],
        'map_preset_id' => (string) $row['map_preset_id'],
        'targets' => $targets,
        'likes_count' => (int) (isset($row['likes_count']) ? $row['likes_count'] : 0),
        'downloads_count' => (int) (isset($row['downloads_count']) ? $row['downloads_count'] : 0),
        'created_at' => (string) $row['created_at'],
        'updated_at' => isset($row['updated_at']) ? (string) $row['updated_at'] : '',
        'origin_region' => isset($row['origin_region']) ? (string) $row['origin_region'] : 'RU',
        'moderation_status' => isset($row['moderation_status']) && $row['moderation_status'] ? (string) $row['moderation_status'] : 'approved',
        'moderation_note' => isset($row['moderation_note']) ? (string) $row['moderation_note'] : '',
        'moderated_by' => isset($row['moderated_by']) ? (string) $row['moderated_by'] : '',
        'moderated_at' => isset($row['moderated_at']) ? (string) $row['moderated_at'] : '',
    );
}

function windy_format_weapon($row)
{
    $scopeTable = null;
    if (!empty($row['scope_table_json'])) {
        $dec = json_decode($row['scope_table_json'], true);
        if (is_array($dec)) {
            $scopeTable = $dec;
        }
    }
    $mortarData = null;
    if (!empty($row['mortar_data_json'])) {
        $dec = json_decode($row['mortar_data_json'], true);
        if (is_array($dec)) {
            $mortarData = $dec;
        }
    }
    return array(
        'id' => (string) $row['id'],
        'user_id' => (string) $row['user_id'],
        'author_name' => (string) $row['author_name'],
        'author_clan' => isset($row['author_clan']) ? (string) $row['author_clan'] : '',
        'title' => (string) $row['title'],
        'description' => isset($row['description']) ? (string) $row['description'] : '',
        'game_tag' => isset($row['game_tag']) ? (string) $row['game_tag'] : 'Arma Reforger',
        'weapon_type' => (string) $row['weapon_type'],
        'caliber' => (string) $row['caliber'],
        'v0' => isset($row['v0']) && $row['v0'] !== null ? (float) $row['v0'] : null,
        'k_drag' => isset($row['k_drag']) && $row['k_drag'] !== null ? (float) $row['k_drag'] : null,
        'wind_factor' => isset($row['wind_factor']) && $row['wind_factor'] !== null ? (float) $row['wind_factor'] : null,
        'gravity_factor' => isset($row['gravity_factor']) && $row['gravity_factor'] !== null ? (float) $row['gravity_factor'] : 1.0,
        'twist_step' => isset($row['twist_step']) && $row['twist_step'] !== null ? (float) $row['twist_step'] : 254.0,
        'bullet_weight' => isset($row['bullet_weight']) && $row['bullet_weight'] !== null ? (float) $row['bullet_weight'] : 11.3,
        'scope_table' => $scopeTable,
        'mortar_data' => $mortarData,
        'likes_count' => (int) (isset($row['likes_count']) ? $row['likes_count'] : 0),
        'downloads_count' => (int) (isset($row['downloads_count']) ? $row['downloads_count'] : 0),
        'created_at' => (string) $row['created_at'],
        'updated_at' => isset($row['updated_at']) ? (string) $row['updated_at'] : '',
        'origin_region' => isset($row['origin_region']) ? (string) $row['origin_region'] : 'RU',
        'moderation_status' => isset($row['moderation_status']) && $row['moderation_status'] ? (string) $row['moderation_status'] : 'approved',
        'moderation_note' => isset($row['moderation_note']) ? (string) $row['moderation_note'] : '',
        'moderated_by' => isset($row['moderated_by']) ? (string) $row['moderated_by'] : '',
        'moderated_at' => isset($row['moderated_at']) ? (string) $row['moderated_at'] : '',
    );
}

function windy_format_archive($row)
{
    $now = time();
    $purgeTs = strtotime(isset($row['purge_after']) ? $row['purge_after'] : '');
    if ($purgeTs === false) {
        $purgeTs = $now;
    }
    $daysRemaining = max(0, (int) ceil(($purgeTs - $now) / 86400));
    $payload = json_decode(isset($row['payload_json']) ? $row['payload_json'] : '{}', true);
    if (is_array($payload)) {
        unset($payload['password_hash'], $payload['salt']);
    }
    $related = json_decode(isset($row['related_json']) ? $row['related_json'] : '{}', true);
    return array(
        'id' => (string) $row['id'],
        'original_table' => (string) $row['original_table'],
        'original_id' => (string) $row['original_id'],
        'item_type' => (string) $row['item_type'],
        'title' => (string) $row['title'],
        'author_id' => isset($row['author_id']) ? (string) $row['author_id'] : '',
        'deleted_by' => isset($row['deleted_by']) ? (string) $row['deleted_by'] : '',
        'reason' => isset($row['reason']) ? (string) $row['reason'] : '',
        'deleted_at' => (string) $row['deleted_at'],
        'purge_after' => (string) $row['purge_after'],
        'daysRemaining' => $daysRemaining,
        'payload' => is_array($payload) ? $payload : new \stdClass(),
        'related' => is_array($related) ? $related : new \stdClass(),
    );
}

function windy_find_user_by_id(PDO $pdo, $id)
{
    $st = $pdo->prepare('SELECT id, username, role, is_admin, avatar_color, bio, clan_tag, preferred_game, region, created_at, updated_at FROM users WHERE id = ?');
    $st->execute(array((string) $id));
    $row = $st->fetch();
    return $row ? windy_format_user($row) : null;
}

function windy_find_user_by_username(PDO $pdo, $username)
{
    $st = $pdo->prepare('SELECT * FROM users WHERE mb_lower(username) = mb_lower(?)');
    $st->execute(array(trim((string) $username)));
    $row = $st->fetch();
    return $row ? $row : null;
}

function windy_get_user_stats(PDO $pdo, $userId)
{
    $stM = $pdo->prepare('SELECT count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_maps WHERE user_id = ?');
    $stM->execute(array($userId));
    $mapsRow = $stM->fetch();

    $stMs = $pdo->prepare('SELECT count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_missions WHERE user_id = ?');
    $stMs->execute(array($userId));
    $missionsRow = $stMs->fetch();

    $stW = $pdo->prepare('SELECT count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_weapons WHERE user_id = ?');
    $stW->execute(array($userId));
    $weaponsRow = $stW->fetch();

    $stC = $pdo->prepare('SELECT count(*) as cnt FROM community_comments WHERE user_id = ?');
    $stC->execute(array($userId));
    $commentsCount = (int) $stC->fetchColumn();

    return array(
        'mapsCount' => (int) (isset($mapsRow['cnt']) ? $mapsRow['cnt'] : 0),
        'missionsCount' => (int) (isset($missionsRow['cnt']) ? $missionsRow['cnt'] : 0),
        'weaponsCount' => (int) (isset($weaponsRow['cnt']) ? $weaponsRow['cnt'] : 0),
        'commentsCount' => $commentsCount,
        'totalItems' => (int) ($mapsRow['cnt'] + $missionsRow['cnt'] + $weaponsRow['cnt']),
        'totalLikesReceived' => (int) ($mapsRow['likes'] + $missionsRow['likes'] + $weaponsRow['likes']),
        'totalDownloadsReceived' => (int) ($mapsRow['dl'] + $missionsRow['dl'] + $weaponsRow['dl']),
    );
}

function windy_get_user_liked_ids(PDO $pdo, $userId)
{
    $st = $pdo->prepare('SELECT item_id FROM likes WHERE user_id = ?');
    $st->execute(array($userId));
    $rows = $st->fetchAll();
    $ids = array();
    foreach ($rows as $r) {
        $ids[] = (string) $r['item_id'];
    }
    return $ids;
}

function windy_enrich_user(PDO $pdo, $user)
{
    if (!$user) {
        return null;
    }
    $user['stats'] = windy_get_user_stats($pdo, $user['id']);
    $user['likedItemIds'] = windy_get_user_liked_ids($pdo, $user['id']);
    return $user;
}

function windy_get_setting(PDO $pdo, $key)
{
    $st = $pdo->prepare('SELECT value FROM settings WHERE key = ?');
    $st->execute(array((string) $key));
    $val = $st->fetchColumn();
    return $val !== false ? (string) $val : null;
}

function windy_set_setting(PDO $pdo, $key, $value)
{
    $st = $pdo->prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
    $st->execute(array((string) $key, (string) $value));
}

function windy_get_cluster_config(PDO $pdo, $config)
{
    $raw = windy_get_setting($pdo, 'cluster_config');
    $saved = $raw ? json_decode($raw, true) : array();
    if (!is_array($saved)) {
        $saved = array();
    }
    return array(
        'nodeId' => isset($saved['nodeId']) && $saved['nodeId'] ? $saved['nodeId'] : $config['node_id'],
        'nodeRegion' => isset($saved['nodeRegion']) && $saved['nodeRegion'] ? $saved['nodeRegion'] : $config['node_region'],
        'dbMode' => isset($saved['dbMode']) && $saved['dbMode'] ? $saved['dbMode'] : 'standalone',
        'centralDbUrl' => isset($saved['centralDbUrl']) ? $saved['centralDbUrl'] : 'http://185.200.0.3:3001',
        'clusterSecret' => isset($saved['clusterSecret']) && $saved['clusterSecret'] ? $saved['clusterSecret'] : $config['cluster_secret'],
        'postgresUrl' => isset($saved['postgresUrl']) ? $saved['postgresUrl'] : 'postgresql://windy_admin:****@185.200.0.3:5432/windycalc_central',
        'ruNodeUrl' => isset($saved['ruNodeUrl']) && $saved['ruNodeUrl'] ? $saved['ruNodeUrl'] : (getenv('WINDY_RU_NODE_URL') ?: 'https://windycalc.ru'),
        'globalNodeUrl' => isset($saved['globalNodeUrl']) ? $saved['globalNodeUrl'] : 'https://windycalc.com',
        'lastSyncAt' => isset($saved['lastSyncAt']) ? $saved['lastSyncAt'] : null,
    );
}

function windy_enqueue_cluster_sync(PDO $pdo, $tableName, $recordId, $action, $payload, $config)
{
    $cfg = windy_get_cluster_config($pdo, $config);
    $st = $pdo->prepare('INSERT INTO cluster_sync_queue (id, table_name, record_id, action, payload_json, origin_node, created_at, synced) VALUES (?, ?, ?, ?, ?, ?, ?, 0)');
    $st->execute(array(
        windy_uuid(),
        $tableName,
        (string) $recordId,
        $action,
        json_encode($payload ? $payload : array(), JSON_UNESCAPED_UNICODE),
        $cfg['nodeId'],
        windy_now_iso(),
    ));
}

function windy_get_system_stats(PDO $pdo, $dbPath, $includeDbPath = true)
{
    $row = $pdo->query("
        SELECT
            (SELECT count(*) FROM users) AS usersCount,
            (SELECT count(*) FROM community_maps) AS mapsCount,
            (SELECT count(*) FROM community_missions) AS missionsCount,
            (SELECT count(*) FROM community_weapons) AS weaponsCount,
            (SELECT count(*) FROM community_comments) AS commentsCount,
            (SELECT count(*) FROM targets) AS targetsCount,
            (SELECT count(*) FROM likes) AS likesCount,
            (SELECT count(*) FROM cluster_sync_queue WHERE synced = 0) AS pendingSyncCount,
            (
                (SELECT count(*) FROM community_maps WHERE moderation_status = 'pending') +
                (SELECT count(*) FROM community_missions WHERE moderation_status = 'pending') +
                (SELECT count(*) FROM community_weapons WHERE moderation_status = 'pending')
            ) AS pendingModerationCount,
            (SELECT count(*) FROM deleted_content_archive) AS archivedTrashCount
    ")->fetch();

    $dbSizeBytes = 0;
    if (file_exists($dbPath)) {
        $dbSizeBytes = (int) filesize($dbPath);
    }

    $stats = array(
        'engine' => 'SQLite (PHP PDO_SQLite) + Multi-Region Cluster Replication',
        'usersCount' => (int) (isset($row['usersCount']) ? $row['usersCount'] : 0),
        'mapsCount' => (int) (isset($row['mapsCount']) ? $row['mapsCount'] : 0),
        'missionsCount' => (int) (isset($row['missionsCount']) ? $row['missionsCount'] : 0),
        'weaponsCount' => (int) (isset($row['weaponsCount']) ? $row['weaponsCount'] : 0),
        'commentsCount' => (int) (isset($row['commentsCount']) ? $row['commentsCount'] : 0),
        'targetsCount' => (int) (isset($row['targetsCount']) ? $row['targetsCount'] : 0),
        'likesCount' => (int) (isset($row['likesCount']) ? $row['likesCount'] : 0),
        'pendingSyncCount' => (int) (isset($row['pendingSyncCount']) ? $row['pendingSyncCount'] : 0),
        'pendingModerationCount' => (int) (isset($row['pendingModerationCount']) ? $row['pendingModerationCount'] : 0),
        'archivedTrashCount' => (int) (isset($row['archivedTrashCount']) ? $row['archivedTrashCount'] : 0),
        'dbSizeBytes' => $dbSizeBytes,
    );
    if ($includeDbPath) {
        $stats['dbPath'] = $dbPath;
    }
    return $stats;
}

function windy_archive_record(PDO $pdo, $params)
{
    $st = $pdo->prepare('INSERT INTO deleted_content_archive (id, original_table, original_id, item_type, title, author_id, deleted_by, reason, payload_json, related_json, deleted_at, purge_after) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $st->execute(array(
        windy_uuid(),
        $params['originalTable'],
        (string) $params['originalId'],
        $params['itemType'],
        (string) $params['title'],
        isset($params['authorId']) ? (string) $params['authorId'] : '',
        isset($params['deletedBy']) ? (string) $params['deletedBy'] : 'system',
        isset($params['reason']) ? (string) $params['reason'] : '',
        json_encode(isset($params['payload']) ? $params['payload'] : array(), JSON_UNESCAPED_UNICODE),
        json_encode(isset($params['related']) ? $params['related'] : array(), JSON_UNESCAPED_UNICODE),
        windy_now_iso(),
        windy_iso_plus_days(30),
    ));
}

function windy_insert_row_from_snapshot(PDO $pdo, $table, $row)
{
    if (!is_array($row)) {
        return;
    }
    if ($table === 'community_maps') {
        $st = $pdo->prepare('INSERT OR REPLACE INTO community_maps (id, user_id, author_name, author_clan, title, description, image_url, scale_px_per_km, grid_size_m, game_tag, likes_count, downloads_count, created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $row['id'], $row['user_id'], $row['author_name'], isset($row['author_clan']) ? $row['author_clan'] : '',
            $row['title'], isset($row['description']) ? $row['description'] : '', $row['image_url'],
            isset($row['scale_px_per_km']) ? $row['scale_px_per_km'] : 320,
            isset($row['grid_size_m']) ? $row['grid_size_m'] : 1000,
            isset($row['game_tag']) ? $row['game_tag'] : 'Arma Reforger',
            isset($row['likes_count']) ? $row['likes_count'] : 0,
            isset($row['downloads_count']) ? $row['downloads_count'] : 0,
            $row['created_at'], isset($row['updated_at']) ? $row['updated_at'] : $row['created_at'],
            isset($row['origin_region']) ? $row['origin_region'] : 'RU',
            isset($row['moderation_status']) ? $row['moderation_status'] : 'approved',
            isset($row['moderation_note']) ? $row['moderation_note'] : '',
            isset($row['moderated_by']) ? $row['moderated_by'] : '',
            isset($row['moderated_at']) ? $row['moderated_at'] : '',
        ));
    } elseif ($table === 'community_missions') {
        $targetsJson = isset($row['targets_json']) ? $row['targets_json'] : json_encode(isset($row['targets']) ? $row['targets'] : array(), JSON_UNESCAPED_UNICODE);
        $st = $pdo->prepare('INSERT OR REPLACE INTO community_missions (id, user_id, author_name, author_clan, title, description, map_name, map_preset_id, targets_json, likes_count, downloads_count, created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $row['id'], $row['user_id'], $row['author_name'], isset($row['author_clan']) ? $row['author_clan'] : '',
            $row['title'], isset($row['description']) ? $row['description'] : '', $row['map_name'], $row['map_preset_id'],
            $targetsJson,
            isset($row['likes_count']) ? $row['likes_count'] : 0,
            isset($row['downloads_count']) ? $row['downloads_count'] : 0,
            $row['created_at'], isset($row['updated_at']) ? $row['updated_at'] : $row['created_at'],
            isset($row['origin_region']) ? $row['origin_region'] : 'RU',
            isset($row['moderation_status']) ? $row['moderation_status'] : 'approved',
            isset($row['moderation_note']) ? $row['moderation_note'] : '',
            isset($row['moderated_by']) ? $row['moderated_by'] : '',
            isset($row['moderated_at']) ? $row['moderated_at'] : '',
        ));
    } elseif ($table === 'community_weapons') {
        $scopeJson = array_key_exists('scope_table_json', $row) ? $row['scope_table_json'] : (isset($row['scope_table']) ? json_encode($row['scope_table'], JSON_UNESCAPED_UNICODE) : null);
        $mortarJson = array_key_exists('mortar_data_json', $row) ? $row['mortar_data_json'] : (isset($row['mortar_data']) ? json_encode($row['mortar_data'], JSON_UNESCAPED_UNICODE) : null);
        $st = $pdo->prepare('INSERT OR REPLACE INTO community_weapons (id, user_id, author_name, author_clan, title, description, game_tag, weapon_type, caliber, v0, k_drag, wind_factor, gravity_factor, twist_step, bullet_weight, scope_table_json, mortar_data_json, likes_count, downloads_count, created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $row['id'], $row['user_id'], $row['author_name'], isset($row['author_clan']) ? $row['author_clan'] : '',
            $row['title'], isset($row['description']) ? $row['description'] : '',
            isset($row['game_tag']) ? $row['game_tag'] : 'Arma Reforger',
            $row['weapon_type'], $row['caliber'],
            isset($row['v0']) ? $row['v0'] : null,
            isset($row['k_drag']) ? $row['k_drag'] : null,
            isset($row['wind_factor']) ? $row['wind_factor'] : null,
            isset($row['gravity_factor']) ? $row['gravity_factor'] : 1.0,
            isset($row['twist_step']) ? $row['twist_step'] : 254.0,
            isset($row['bullet_weight']) ? $row['bullet_weight'] : 11.3,
            $scopeJson, $mortarJson,
            isset($row['likes_count']) ? $row['likes_count'] : 0,
            isset($row['downloads_count']) ? $row['downloads_count'] : 0,
            $row['created_at'], isset($row['updated_at']) ? $row['updated_at'] : $row['created_at'],
            isset($row['origin_region']) ? $row['origin_region'] : 'RU',
            isset($row['moderation_status']) ? $row['moderation_status'] : 'approved',
            isset($row['moderation_note']) ? $row['moderation_note'] : '',
            isset($row['moderated_by']) ? $row['moderated_by'] : '',
            isset($row['moderated_at']) ? $row['moderated_at'] : '',
        ));
    } elseif ($table === 'community_comments') {
        $st = $pdo->prepare('INSERT OR REPLACE INTO community_comments (id, item_id, item_type, user_id, author_name, author_clan, author_role, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $row['id'], $row['item_id'], $row['item_type'], $row['user_id'], $row['author_name'],
            isset($row['author_clan']) ? $row['author_clan'] : '',
            isset($row['author_role']) ? $row['author_role'] : 'player',
            $row['content'], $row['created_at'],
        ));
    } elseif ($table === 'likes') {
        $st = $pdo->prepare('INSERT OR IGNORE INTO likes (id, user_id, item_id, created_at) VALUES (?, ?, ?, ?)');
        $st->execute(array($row['id'], $row['user_id'], $row['item_id'], isset($row['created_at']) ? $row['created_at'] : windy_now_iso()));
    } elseif ($table === 'rifle_profiles') {
        $scopeJson = is_string($row['scope_table']) ? $row['scope_table'] : json_encode($row['scope_table'], JSON_UNESCAPED_UNICODE);
        $st = $pdo->prepare('INSERT OR REPLACE INTO rifle_profiles (id, name, v0, k_drag, wind_factor, gravity_factor, twist_step, bullet_weight, caliber, scope_table, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $row['id'], $row['name'], $row['v0'], $row['k_drag'], $row['wind_factor'],
            isset($row['gravity_factor']) ? $row['gravity_factor'] : 1.0,
            isset($row['twist_step']) ? $row['twist_step'] : 254.0,
            isset($row['bullet_weight']) ? $row['bullet_weight'] : 11.3,
            isset($row['caliber']) ? $row['caliber'] : '.308 Win',
            $scopeJson,
            !empty($row['is_default']) ? 1 : 0,
            isset($row['created_at']) ? $row['created_at'] : windy_now_iso(),
            isset($row['updated_at']) ? $row['updated_at'] : windy_now_iso(),
        ));
    } elseif ($table === 'mortar_profiles') {
        $chargesJson = is_string($row['charges']) ? $row['charges'] : json_encode($row['charges'], JSON_UNESCAPED_UNICODE);
        $elevJson = isset($row['elevation_table']) ? (is_string($row['elevation_table']) ? $row['elevation_table'] : json_encode($row['elevation_table'], JSON_UNESCAPED_UNICODE)) : null;
        $st = $pdo->prepare('INSERT OR REPLACE INTO mortar_profiles (id, name, caliber, min_range, max_range, mil_type, charges, elevation_table, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $row['id'], $row['name'], $row['caliber'], $row['min_range'], $row['max_range'], $row['mil_type'],
            $chargesJson, $elevJson, !empty($row['is_default']) ? 1 : 0,
            isset($row['created_at']) ? $row['created_at'] : windy_now_iso(),
            isset($row['updated_at']) ? $row['updated_at'] : windy_now_iso(),
        ));
    } elseif ($table === 'targets') {
        $st = $pdo->prepare('INSERT OR REPLACE INTO targets (id, session_id, num, name, distance, azimuth, target_pos_y, target_pos_x, weapon, time_of_flight, hud_y, hud_x, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $row['id'], isset($row['session_id']) ? $row['session_id'] : null,
            $row['num'], $row['name'], $row['distance'], $row['azimuth'],
            $row['target_pos_y'], $row['target_pos_x'], $row['weapon'],
            $row['time_of_flight'], $row['hud_y'], $row['hud_x'],
            isset($row['description']) ? $row['description'] : '',
            isset($row['created_at']) ? $row['created_at'] : windy_now_iso(),
        ));
    } elseif ($table === 'users') {
        $normRole = windy_normalize_role(isset($row['role']) ? $row['role'] : '', isset($row['is_admin']) ? $row['is_admin'] : 0);
        $isAdm = $normRole === 'admin' ? 1 : 0;
        $st = $pdo->prepare('INSERT OR REPLACE INTO users (id, username, password_hash, salt, role, is_admin, avatar_color, bio, clan_tag, preferred_game, region, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $row['id'], $row['username'], $row['password_hash'], isset($row['salt']) ? $row['salt'] : '',
            $normRole, $isAdm,
            isset($row['avatar_color']) ? $row['avatar_color'] : '#3b82f6',
            isset($row['bio']) ? $row['bio'] : '',
            isset($row['clan_tag']) ? $row['clan_tag'] : '',
            isset($row['preferred_game']) ? $row['preferred_game'] : 'Arma Reforger',
            isset($row['region']) ? $row['region'] : 'RU',
            isset($row['created_at']) ? $row['created_at'] : windy_now_iso(),
            isset($row['updated_at']) ? $row['updated_at'] : windy_now_iso(),
        ));
    }
}

function windy_get_db($config)
{
    $dbPath = $config['db_path'];
    $dir = dirname($dbPath);
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    $schemaMarker = $dir . '/.schema_v3.ready';
    $dbExistsBefore = is_file($dbPath) && filesize($dbPath) > 0;

    $pdo = new PDO('sqlite:' . $dbPath);
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->exec('PRAGMA busy_timeout = 5000;');
    $pdo->exec('PRAGMA synchronous = NORMAL;');
    $pdo->exec('PRAGMA temp_store = MEMORY;');
    $pdo->exec('PRAGMA cache_size = -16000;');
    try {
        $pdo->exec('PRAGMA journal_mode = WAL;');
    } catch (\Throwable $e) {
    }
    $pdo->sqliteCreateFunction('mb_lower', 'windy_lower', 1);

    // Fast path: skip heavy DDL, ALTER TABLE, and seed checks once schema v3 is initialized
    if ($dbExistsBefore && is_file($schemaMarker)) {
        return $pdo;
    }

    // 1. Rifle profiles
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS rifle_profiles (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            v0 REAL NOT NULL,
            k_drag REAL NOT NULL,
            wind_factor REAL NOT NULL,
            gravity_factor REAL DEFAULT 1.0,
            twist_step REAL DEFAULT 254.0,
            bullet_weight REAL DEFAULT 11.3,
            caliber TEXT DEFAULT '.308 Win',
            scope_table TEXT NOT NULL,
            is_default INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
    ");

    // 2. Mortar profiles
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS mortar_profiles (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            caliber REAL NOT NULL,
            min_range REAL NOT NULL,
            max_range REAL NOT NULL,
            mil_type TEXT NOT NULL,
            charges TEXT NOT NULL,
            elevation_table TEXT,
            is_default INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
    ");

    // 3. Targets
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS targets (
            id TEXT PRIMARY KEY,
            session_id TEXT,
            num INTEGER NOT NULL,
            name TEXT NOT NULL,
            distance REAL NOT NULL,
            azimuth REAL NOT NULL,
            target_pos_y TEXT NOT NULL,
            target_pos_x TEXT NOT NULL,
            weapon TEXT NOT NULL,
            time_of_flight REAL NOT NULL,
            hud_y TEXT NOT NULL,
            hud_x TEXT NOT NULL,
            description TEXT,
            created_at TEXT NOT NULL
        );
    ");

    // 4. Collaborative Rooms (extended with state_json for PHP cross-device sync)
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS rooms (
            code TEXT PRIMARY KEY,
            last_target_id TEXT,
            last_message TEXT,
            state_json TEXT DEFAULT '{}',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );
    ");
    try {
        $pdo->exec("ALTER TABLE rooms ADD COLUMN state_json TEXT DEFAULT '{}';");
    } catch (\Throwable $e) {
    }

    // 5. Settings
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        );
    ");

    // 6. Users
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            username TEXT UNIQUE NOT NULL,
            password_hash TEXT NOT NULL,
            salt TEXT NOT NULL,
            role TEXT DEFAULT 'player',
            is_admin INTEGER DEFAULT 0,
            avatar_color TEXT DEFAULT '#3b82f6',
            bio TEXT DEFAULT '',
            clan_tag TEXT DEFAULT '',
            preferred_game TEXT DEFAULT 'Arma Reforger',
            region TEXT DEFAULT 'RU',
            created_at TEXT NOT NULL,
            updated_at TEXT DEFAULT ''
        );
    ");

    // 7. Community maps
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS community_maps (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            author_name TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT,
            image_url TEXT NOT NULL,
            scale_px_per_km REAL NOT NULL,
            grid_size_m REAL DEFAULT 1000,
            game_tag TEXT DEFAULT 'Arma Reforger',
            likes_count INTEGER DEFAULT 0,
            downloads_count INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT,
            origin_region TEXT DEFAULT 'RU',
            author_clan TEXT DEFAULT '',
            moderation_status TEXT DEFAULT 'pending',
            moderation_note TEXT DEFAULT '',
            moderated_by TEXT DEFAULT '',
            moderated_at TEXT DEFAULT ''
        );
    ");

    // 8. Community missions
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS community_missions (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            author_name TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT,
            map_name TEXT NOT NULL,
            map_preset_id TEXT NOT NULL,
            targets_json TEXT NOT NULL,
            likes_count INTEGER DEFAULT 0,
            downloads_count INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT,
            origin_region TEXT DEFAULT 'RU',
            author_clan TEXT DEFAULT '',
            moderation_status TEXT DEFAULT 'pending',
            moderation_note TEXT DEFAULT '',
            moderated_by TEXT DEFAULT '',
            moderated_at TEXT DEFAULT ''
        );
    ");

    // 9. Likes
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS likes (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            item_id TEXT NOT NULL,
            created_at TEXT NOT NULL,
            UNIQUE(user_id, item_id)
        );
    ");

    // 10. Community weapons
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS community_weapons (
            id TEXT PRIMARY KEY,
            user_id TEXT NOT NULL,
            author_name TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT,
            game_tag TEXT DEFAULT 'Arma Reforger',
            weapon_type TEXT NOT NULL,
            caliber TEXT NOT NULL,
            v0 REAL,
            k_drag REAL,
            wind_factor REAL,
            gravity_factor REAL DEFAULT 1.0,
            twist_step REAL DEFAULT 254.0,
            bullet_weight REAL DEFAULT 11.3,
            scope_table_json TEXT,
            mortar_data_json TEXT,
            likes_count INTEGER DEFAULT 0,
            downloads_count INTEGER DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT,
            origin_region TEXT DEFAULT 'RU',
            author_clan TEXT DEFAULT '',
            moderation_status TEXT DEFAULT 'pending',
            moderation_note TEXT DEFAULT '',
            moderated_by TEXT DEFAULT '',
            moderated_at TEXT DEFAULT ''
        );
    ");

    // 11. Community comments
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS community_comments (
            id TEXT PRIMARY KEY,
            item_id TEXT NOT NULL,
            item_type TEXT NOT NULL,
            user_id TEXT NOT NULL,
            author_name TEXT NOT NULL,
            author_clan TEXT DEFAULT '',
            author_role TEXT DEFAULT 'sniper',
            content TEXT NOT NULL,
            created_at TEXT NOT NULL
        );
    ");

    // 12. Cluster sync queue
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS cluster_sync_queue (
            id TEXT PRIMARY KEY,
            table_name TEXT NOT NULL,
            record_id TEXT NOT NULL,
            action TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            origin_node TEXT NOT NULL,
            created_at TEXT NOT NULL,
            synced INTEGER DEFAULT 0
        );
    ");

    // 13. 30-day trash archive
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS deleted_content_archive (
            id TEXT PRIMARY KEY,
            original_table TEXT NOT NULL,
            original_id TEXT NOT NULL,
            item_type TEXT NOT NULL,
            title TEXT NOT NULL,
            author_id TEXT DEFAULT '',
            deleted_by TEXT DEFAULT '',
            reason TEXT DEFAULT '',
            payload_json TEXT NOT NULL,
            related_json TEXT DEFAULT '{}',
            deleted_at TEXT NOT NULL,
            purge_after TEXT NOT NULL
        );
    ");

    // 14. Rate Limits & Download Deduplication
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS rate_limits (
            key TEXT PRIMARY KEY,
            count INTEGER NOT NULL DEFAULT 0,
            reset_at INTEGER NOT NULL
        );
    ");

    // Performance indexes
    $indexes = array(
        'CREATE INDEX IF NOT EXISTS idx_targets_session_num ON targets(session_id, num DESC);',
        'CREATE INDEX IF NOT EXISTS idx_targets_created ON targets(created_at DESC);',
        'CREATE INDEX IF NOT EXISTS idx_maps_mod_created ON community_maps(moderation_status, created_at DESC);',
        'CREATE INDEX IF NOT EXISTS idx_maps_user_created ON community_maps(user_id, created_at DESC);',
        'CREATE INDEX IF NOT EXISTS idx_missions_mod_created ON community_missions(moderation_status, created_at DESC);',
        'CREATE INDEX IF NOT EXISTS idx_missions_user_created ON community_missions(user_id, created_at DESC);',
        'CREATE INDEX IF NOT EXISTS idx_weapons_mod_created ON community_weapons(moderation_status, created_at DESC);',
        'CREATE INDEX IF NOT EXISTS idx_weapons_user_created ON community_weapons(user_id, created_at DESC);',
        'CREATE INDEX IF NOT EXISTS idx_comments_item_created ON community_comments(item_id, created_at ASC);',
        'CREATE INDEX IF NOT EXISTS idx_comments_user ON community_comments(user_id);',
        'CREATE INDEX IF NOT EXISTS idx_likes_user ON likes(user_id);',
        'CREATE INDEX IF NOT EXISTS idx_likes_item ON likes(item_id);',
        'CREATE INDEX IF NOT EXISTS idx_cluster_sync_pending ON cluster_sync_queue(synced, created_at ASC);',
        'CREATE INDEX IF NOT EXISTS idx_archive_purge_deleted ON deleted_content_archive(purge_after, deleted_at DESC);',
    );
    foreach ($indexes as $idxSql) {
        try {
            $pdo->exec($idxSql);
        } catch (\Throwable $e) {
        }
    }

    try {
        $st = $pdo->prepare('DELETE FROM deleted_content_archive WHERE purge_after <= ?');
        $st->execute(array(windy_now_iso()));
    } catch (\Throwable $e) {
    }

    require_once __DIR__ . '/seed.php';
    windy_seed_if_empty($pdo);

    @file_put_contents($schemaMarker, windy_now_iso());

    return $pdo;
}
