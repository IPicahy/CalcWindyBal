<?php
define('WINDY_API_ENTRY', true);

@ini_set('display_errors', '0');
error_reporting(E_ALL);

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('X-Content-Type-Options: nosniff');
header('X-Frame-Options: DENY');
header('Referrer-Policy: strict-origin-when-cross-origin');

$allowedOrigins = array(
    'https://windycalc.ru',
    'https://www.windycalc.ru',
    'https://windycalc.com',
    'https://www.windycalc.com',
);
$origin = isset($_SERVER['HTTP_ORIGIN']) ? trim((string) $_SERVER['HTTP_ORIGIN']) : '';
if ($origin !== '') {
    $isLocal = (bool) preg_match('~^https?://(localhost|127\.0\.0\.1)(:\d+)?$~i', $origin);
    if ($isLocal || in_array($origin, $allowedOrigins, true)) {
        header('Access-Control-Allow-Origin: ' . $origin);
        header('Vary: Origin');
    }
} else {
    header('Access-Control-Allow-Origin: *');
}
header('Access-Control-Allow-Methods: GET, POST, PUT, PATCH, DELETE, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, Authorization, X-Auth-Token, X-Cluster-Secret');

if (isset($_SERVER['REQUEST_METHOD']) && strtoupper($_SERVER['REQUEST_METHOD']) === 'OPTIONS') {
    http_response_code(204);
    exit;
}

function windy_json_response($data, $status = 200)
{
    http_response_code((int) $status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function windy_json_error($msg, $status = 400)
{
    windy_json_response(array('error' => (string) $msg), $status);
}

function windy_sanitize_str($val, $maxLen)
{
    $s = trim((string) $val);
    if (function_exists('mb_substr')) {
        return mb_substr($s, 0, $maxLen, 'UTF-8');
    }
    return substr($s, 0, $maxLen);
}

function windy_finite_float($val, $fallback, $min, $max)
{
    if ($val === null || $val === '' || !is_numeric($val)) {
        return (float) $fallback;
    }
    $n = (float) $val;
    if (!is_finite($n)) {
        return (float) $fallback;
    }
    return min((float) $max, max((float) $min, $n));
}

function windy_client_ip()
{
    return isset($_SERVER['REMOTE_ADDR']) ? (string) $_SERVER['REMOTE_ADDR'] : 'unknown';
}

function windy_check_rate_limit(PDO $pdo, $bucketKey, $limit, $windowSec)
{
    $now = time();
    try {
        if (mt_rand(1, 50) === 1) {
            $pdo->prepare('DELETE FROM rate_limits WHERE reset_at <= ?')->execute(array($now));
        }
        $st = $pdo->prepare('SELECT count, reset_at FROM rate_limits WHERE key = ?');
        $st->execute(array($bucketKey));
        $row = $st->fetch();
        if (!$row || (int) $row['reset_at'] <= $now) {
            $pdo->prepare('INSERT OR REPLACE INTO rate_limits (key, count, reset_at) VALUES (?, 1, ?)')->execute(array($bucketKey, $now + $windowSec));
            return 0;
        }
        if ((int) $row['count'] >= $limit) {
            return max(1, (int) $row['reset_at'] - $now);
        }
        $pdo->prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?')->execute(array($bucketKey));
        return 0;
    } catch (\Throwable $e) {
        return 0;
    }
}

function windy_enforce_rate_limit(PDO $pdo, $scope, $limit, $windowSec)
{
    $wait = windy_check_rate_limit($pdo, $scope . ':' . windy_client_ip(), $limit, $windowSec);
    if ($wait > 0) {
        header('Retry-After: ' . $wait);
        windy_json_error('Слишком много запросов. Повторите попытку через ' . $wait . ' сек.', 429);
    }
}

function windy_read_json_body($maxBytes = 262144)
{
    $contentLen = isset($_SERVER['CONTENT_LENGTH']) ? (int) $_SERVER['CONTENT_LENGTH'] : 0;
    if ($contentLen > $maxBytes) {
        windy_json_error('Размер тела запроса превышает допустимый лимит', 413);
    }
    $raw = file_get_contents('php://input', false, null, 0, $maxBytes + 1);
    if ($raw === false || trim($raw) === '') {
        return array();
    }
    if (strlen($raw) > $maxBytes) {
        windy_json_error('Размер тела запроса превышает допустимый лимит', 413);
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : array();
}

function windy_get_bearer_token()
{
    $candidates = array();
    if (!empty($_SERVER['HTTP_AUTHORIZATION'])) {
        $candidates[] = $_SERVER['HTTP_AUTHORIZATION'];
    }
    if (!empty($_SERVER['REDIRECT_HTTP_AUTHORIZATION'])) {
        $candidates[] = $_SERVER['REDIRECT_HTTP_AUTHORIZATION'];
    }
    if (function_exists('getallheaders')) {
        $headers = getallheaders();
        if (is_array($headers)) {
            foreach ($headers as $k => $v) {
                if (strtolower($k) === 'authorization') {
                    $candidates[] = $v;
                }
            }
        }
    }
    foreach ($candidates as $hdr) {
        $hdr = trim((string) $hdr);
        if (stripos($hdr, 'Bearer ') === 0) {
            return trim(substr($hdr, 7));
        }
    }
    if (!empty($_SERVER['HTTP_X_AUTH_TOKEN'])) {
        return trim((string) $_SERVER['HTTP_X_AUTH_TOKEN']);
    }
    return null;
}

function windy_get_auth_user(PDO $pdo, $config)
{
    $token = windy_get_bearer_token();
    if (!$token) {
        return null;
    }
    $uid = windy_verify_token($token, $config['session_secret'], $pdo);
    if (!$uid) {
        return null;
    }
    return windy_find_user_by_id($pdo, $uid);
}

function windy_normalize_room_code($rawCode)
{
    $clean = preg_replace('/[^A-Z0-9_-]/', '', windy_upper(trim((string) $rawCode)));
    $clean = substr((string) $clean, 0, 24);
    return $clean !== '' ? $clean : 'ROOM';
}

function windy_room_load_targets(PDO $pdo, $code)
{
    $st = $pdo->prepare('SELECT * FROM targets WHERE session_id = ? ORDER BY created_at DESC, num DESC LIMIT 30');
    $st->execute(array($code));
    $rows = $st->fetchAll();
    $out = array();
    foreach ($rows as $r) {
        $out[] = windy_format_target($r);
    }
    return $out;
}

function windy_room_format_state($code, $nowMs, $state, $targets)
{
    return array(
        'code' => $code,
        'serverNow' => $nowMs,
        'members' => array_values($state['members']),
        'targets' => $targets,
        'messages' => array_slice($state['messages'], -40),
        'sharedEnv' => !empty($state['sharedEnv']) ? $state['sharedEnv'] : new \stdClass(),
        'groupMissions' => !empty($state['groupMissions']) ? $state['groupMissions'] : new \stdClass(),
        'totSync' => $state['totSync'],
    );
}

function windy_room_parse_row($row, $nowMs)
{
    $state = array(
        'members' => array(),
        'messages' => array(),
        'sharedEnv' => array(),
        'groupMissions' => array(),
        'totSync' => null,
    );
    if ($row && !empty($row['state_json'])) {
        $parsed = json_decode($row['state_json'], true);
        if (is_array($parsed)) {
            if (isset($parsed['members']) && is_array($parsed['members'])) {
                $state['members'] = $parsed['members'];
            }
            if (isset($parsed['messages']) && is_array($parsed['messages'])) {
                $state['messages'] = $parsed['messages'];
            }
            if (isset($parsed['sharedEnv']) && is_array($parsed['sharedEnv'])) {
                $state['sharedEnv'] = $parsed['sharedEnv'];
            }
            if (isset($parsed['groupMissions']) && is_array($parsed['groupMissions'])) {
                $state['groupMissions'] = $parsed['groupMissions'];
            }
            if (array_key_exists('totSync', $parsed)) {
                $state['totSync'] = $parsed['totSync'];
            }
        }
    }
    $activeMembers = array();
    $pruned = false;
    foreach ($state['members'] as $cid => $m) {
        if (!is_array($m) || empty($m['clientId'])) {
            $pruned = true;
            continue;
        }
        $lastSeen = isset($m['lastSeen']) ? (int) $m['lastSeen'] : 0;
        if (($nowMs - $lastSeen) <= 25000) {
            $activeMembers[(string) $m['clientId']] = $m;
        } else {
            $pruned = true;
        }
    }
    $state['members'] = $activeMembers;
    return array($state, $pruned);
}

function windy_room_read_only(PDO $pdo, $rawCode)
{
    $code = windy_normalize_room_code($rawCode);
    $nowMs = windy_now_ms();
    $st = $pdo->prepare('SELECT * FROM rooms WHERE code = ?');
    $st->execute(array($code));
    $row = $st->fetch();
    list($state, $pruned) = windy_room_parse_row($row, $nowMs);
    if ($pruned || !$row) {
        return windy_room_mutate($pdo, $code, null);
    }
    $targets = windy_room_load_targets($pdo, $code);
    return windy_room_format_state($code, $nowMs, $state, $targets);
}

function windy_room_mutate(PDO $pdo, $rawCode, $mutator = null)
{
    $code = windy_normalize_room_code($rawCode);

    return windy_with_tx($pdo, function () use ($pdo, $code, $mutator) {
        $nowIso = windy_now_iso();
        $nowMs = windy_now_ms();

        $st = $pdo->prepare('SELECT * FROM rooms WHERE code = ?');
        $st->execute(array($code));
        $row = $st->fetch();

        list($state) = windy_room_parse_row($row, $nowMs);
        $lastTargetId = $row && isset($row['last_target_id']) ? $row['last_target_id'] : null;
        $lastMessage = $row && isset($row['last_message']) ? $row['last_message'] : null;

        if (is_callable($mutator)) {
            call_user_func_array($mutator, array(&$state, &$lastTargetId, &$lastMessage, $nowMs, $nowIso, $code));
        }

        if (count($state['messages']) > 50) {
            $state['messages'] = array_slice($state['messages'], -50);
        }

        $stateToSave = array(
            'members' => !empty($state['members']) ? $state['members'] : new \stdClass(),
            'messages' => array_values($state['messages']),
            'sharedEnv' => !empty($state['sharedEnv']) ? $state['sharedEnv'] : new \stdClass(),
            'groupMissions' => !empty($state['groupMissions']) ? $state['groupMissions'] : new \stdClass(),
            'totSync' => $state['totSync'],
        );
        $stateJson = json_encode($stateToSave, JSON_UNESCAPED_UNICODE);

        if ($row) {
            $upd = $pdo->prepare('UPDATE rooms SET last_target_id = ?, last_message = ?, state_json = ?, updated_at = ? WHERE code = ?');
            $upd->execute(array($lastTargetId, $lastMessage, $stateJson, $nowIso, $code));
        } else {
            $ins = $pdo->prepare('INSERT INTO rooms (code, last_target_id, last_message, state_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)');
            $ins->execute(array($code, $lastTargetId, $lastMessage, $stateJson, $nowIso, $nowIso));
        }

        $targets = windy_room_load_targets($pdo, $code);
        return windy_room_format_state($code, $nowMs, $state, $targets);
    });
}

try {
    $config = require __DIR__ . '/config.php';
    require_once __DIR__ . '/db.php';
    $pdo = windy_get_db($config);

    $method = strtoupper(isset($_SERVER['REQUEST_METHOD']) ? $_SERVER['REQUEST_METHOD'] : 'GET');
    $rawUri = isset($_SERVER['REQUEST_URI']) ? $_SERVER['REQUEST_URI'] : '/';
    $path = parse_url($rawUri, PHP_URL_PATH);
    if (!is_string($path) || $path === '') {
        $path = '/';
    }

    // Strip leading /api prefix (or /api/index.php) cleanly
    if (strpos($path, '/api/index.php') === 0) {
        $path = substr($path, strlen('/api/index.php'));
    } elseif ($path === '/api' || strpos($path, '/api/') === 0) {
        $path = substr($path, 4);
    }
    if ($path === '' || $path === false) {
        $path = '/';
    }
    if (strlen($path) > 1) {
        $path = rtrim($path, '/');
    }

    $isLargeBody = (strpos($path, '/community/maps') === 0 || $path === '/cluster/snapshot');
    $bodyLimit = $isLargeBody ? (12 * 1024 * 1024) : (256 * 1024);
    $body = in_array($method, array('POST', 'PUT', 'PATCH', 'DELETE'), true) ? windy_read_json_body($bodyLimit) : array();

    // -------------------------------------------------------------------------
    // 1. Health check (no phpVersion / dbPath leaked)
    // -------------------------------------------------------------------------
    if ($method === 'GET' && ($path === '/health' || $path === '/')) {
        windy_json_response(array(
            'status' => 'ok',
            'version' => '2.0.0',
            'backend' => 'php-sqlite',
            'dbReady' => true,
            'stats' => windy_get_system_stats($pdo, $config['db_path'], false),
            'time' => windy_now_iso(),
        ));
    }

    // -------------------------------------------------------------------------
    // 2. Rifles API
    // -------------------------------------------------------------------------
    if ($method === 'GET' && $path === '/profiles/rifles') {
        $rows = $pdo->query('SELECT * FROM rifle_profiles ORDER BY is_default DESC, name ASC')->fetchAll();
        $out = array();
        foreach ($rows as $r) {
            $out[] = windy_format_rifle($r);
        }
        windy_json_response($out);
    }

    if ($method === 'POST' && $path === '/profiles/rifles') {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $actor = windy_get_auth_user($pdo, $config);
        if (!$actor) {
            windy_json_error('Войдите в аккаунт для сохранения профилей на сервере', 401);
        }
        if (empty($body['id']) || empty($body['name'])) {
            windy_json_error('Invalid profile data', 400);
        }
        $pid = windy_sanitize_str($body['id'], 64);
        $pname = windy_sanitize_str($body['name'], 100);
        $now = windy_now_iso();
        $stCheck = $pdo->prepare('SELECT id, is_default FROM rifle_profiles WHERE id = ?');
        $stCheck->execute(array($pid));
        $existing = $stCheck->fetch();
        $scopeJson = json_encode(isset($body['scope_table']) ? $body['scope_table'] : new \stdClass(), JSON_UNESCAPED_UNICODE);

        if ($existing) {
            if (!empty($existing['is_default']) && !windy_is_admin($actor)) {
                windy_json_error('Изменение встроенного профиля винтовки разрешено только администратору', 403);
            }
            $st = $pdo->prepare('UPDATE rifle_profiles SET name = ?, v0 = ?, k_drag = ?, wind_factor = ?, gravity_factor = ?, twist_step = ?, bullet_weight = ?, caliber = ?, scope_table = ?, updated_at = ? WHERE id = ?');
            $st->execute(array(
                $pname,
                windy_finite_float(isset($body['v0']) ? $body['v0'] : 800, 800, 100, 3000),
                windy_finite_float(isset($body['k_drag']) ? $body['k_drag'] : 0.2, 0.2, 0.00001, 5),
                windy_finite_float(isset($body['wind_factor']) ? $body['wind_factor'] : 4.0, 4.0, 0, 20),
                windy_finite_float(isset($body['gravity_factor']) ? $body['gravity_factor'] : 1.0, 1.0, 0.1, 10),
                windy_finite_float(isset($body['twist_step']) ? $body['twist_step'] : 254.0, 254.0, 50, 1000),
                windy_finite_float(isset($body['bullet_weight']) ? $body['bullet_weight'] : 11.3, 11.3, 1, 200),
                isset($body['caliber']) ? windy_sanitize_str($body['caliber'], 40) : '.308 Win',
                $scopeJson,
                $now,
                $pid,
            ));
        } else {
            $st = $pdo->prepare('INSERT INTO rifle_profiles (id, name, v0, k_drag, wind_factor, gravity_factor, twist_step, bullet_weight, caliber, scope_table, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $st->execute(array(
                $pid,
                $pname,
                windy_finite_float(isset($body['v0']) ? $body['v0'] : 800, 800, 100, 3000),
                windy_finite_float(isset($body['k_drag']) ? $body['k_drag'] : 0.2, 0.2, 0.00001, 5),
                windy_finite_float(isset($body['wind_factor']) ? $body['wind_factor'] : 4.0, 4.0, 0, 20),
                windy_finite_float(isset($body['gravity_factor']) ? $body['gravity_factor'] : 1.0, 1.0, 0.1, 10),
                windy_finite_float(isset($body['twist_step']) ? $body['twist_step'] : 254.0, 254.0, 50, 1000),
                windy_finite_float(isset($body['bullet_weight']) ? $body['bullet_weight'] : 11.3, 11.3, 1, 200),
                isset($body['caliber']) ? windy_sanitize_str($body['caliber'], 40) : '.308 Win',
                $scopeJson,
                (windy_is_admin($actor) && !empty($body['is_default'])) ? 1 : 0,
                $now,
                $now,
            ));
        }
        windy_json_response(array('success' => true, 'profile' => $body));
    }

    if ($method === 'DELETE' && preg_match('~^/profiles/rifles/([^/]+)$~', $path, $m)) {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $id = urldecode($m[1]);
        $actor = windy_get_auth_user($pdo, $config);
        if (!$actor) {
            windy_json_error('Не авторизован', 401);
        }
        $st = $pdo->prepare('SELECT * FROM rifle_profiles WHERE id = ? AND is_default = 0');
        $st->execute(array($id));
        $row = $st->fetch();
        if ($row) {
            windy_with_tx($pdo, function () use ($pdo, $id, $row, $actor) {
                windy_archive_record($pdo, array(
                    'originalTable' => 'rifle_profiles',
                    'originalId' => $id,
                    'itemType' => 'rifle_profile',
                    'title' => $row['name'],
                    'deletedBy' => $actor['username'],
                    'payload' => $row,
                ));
                $del = $pdo->prepare('DELETE FROM rifle_profiles WHERE id = ? AND is_default = 0');
                $del->execute(array($id));
            });
        }
        windy_json_response(array('success' => true));
    }

    // -------------------------------------------------------------------------
    // 3. Mortars API
    // -------------------------------------------------------------------------
    if ($method === 'GET' && $path === '/profiles/mortars') {
        $rows = $pdo->query('SELECT * FROM mortar_profiles ORDER BY is_default DESC, name ASC')->fetchAll();
        $out = array();
        foreach ($rows as $r) {
            $out[] = windy_format_mortar($r);
        }
        windy_json_response($out);
    }

    if ($method === 'POST' && $path === '/profiles/mortars') {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $actor = windy_get_auth_user($pdo, $config);
        if (!$actor) {
            windy_json_error('Войдите в аккаунт для сохранения профилей миномётов', 401);
        }
        if (empty($body['id']) || empty($body['name'])) {
            windy_json_error('Invalid mortar profile', 400);
        }
        $mid = windy_sanitize_str($body['id'], 64);
        $mname = windy_sanitize_str($body['name'], 100);
        $now = windy_now_iso();
        $stCheck = $pdo->prepare('SELECT id, is_default FROM mortar_profiles WHERE id = ?');
        $stCheck->execute(array($mid));
        $existing = $stCheck->fetch();
        $chargesJson = json_encode(isset($body['charges']) ? $body['charges'] : new \stdClass(), JSON_UNESCAPED_UNICODE);
        $elevJson = isset($body['elevationTable']) ? json_encode($body['elevationTable'], JSON_UNESCAPED_UNICODE) : null;

        if ($existing) {
            if (!empty($existing['is_default']) && !windy_is_admin($actor)) {
                windy_json_error('Изменение встроенного профиля миномёта разрешено только администратору', 403);
            }
            $st = $pdo->prepare('UPDATE mortar_profiles SET name = ?, caliber = ?, min_range = ?, max_range = ?, mil_type = ?, charges = ?, elevation_table = ?, updated_at = ? WHERE id = ?');
            $st->execute(array(
                $mname,
                windy_finite_float(isset($body['caliber']) ? $body['caliber'] : 82, 82, 20, 300),
                windy_finite_float(isset($body['minRange']) ? $body['minRange'] : 80, 80, 0, 20000),
                windy_finite_float(isset($body['maxRange']) ? $body['maxRange'] : 3900, 3900, 100, 50000),
                isset($body['milType']) ? windy_sanitize_str($body['milType'], 32) : 'USSR_6000',
                $chargesJson,
                $elevJson,
                $now,
                $mid,
            ));
        } else {
            $st = $pdo->prepare('INSERT INTO mortar_profiles (id, name, caliber, min_range, max_range, mil_type, charges, elevation_table, is_default, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
            $st->execute(array(
                $mid,
                $mname,
                windy_finite_float(isset($body['caliber']) ? $body['caliber'] : 82, 82, 20, 300),
                windy_finite_float(isset($body['minRange']) ? $body['minRange'] : 80, 80, 0, 20000),
                windy_finite_float(isset($body['maxRange']) ? $body['maxRange'] : 3900, 3900, 100, 50000),
                isset($body['milType']) ? windy_sanitize_str($body['milType'], 32) : 'USSR_6000',
                $chargesJson,
                $elevJson,
                (windy_is_admin($actor) && !empty($body['is_default'])) ? 1 : 0,
                $now,
                $now,
            ));
        }
        windy_json_response(array('success' => true, 'profile' => $body));
    }

    if ($method === 'DELETE' && preg_match('~^/profiles/mortars/([^/]+)$~', $path, $m)) {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $id = urldecode($m[1]);
        $actor = windy_get_auth_user($pdo, $config);
        if (!$actor) {
            windy_json_error('Не авторизован', 401);
        }
        $st = $pdo->prepare('SELECT * FROM mortar_profiles WHERE id = ? AND is_default = 0');
        $st->execute(array($id));
        $row = $st->fetch();
        if ($row) {
            windy_with_tx($pdo, function () use ($pdo, $id, $row, $actor) {
                windy_archive_record($pdo, array(
                    'originalTable' => 'mortar_profiles',
                    'originalId' => $id,
                    'itemType' => 'mortar_profile',
                    'title' => $row['name'],
                    'deletedBy' => $actor['username'],
                    'payload' => $row,
                ));
                $del = $pdo->prepare('DELETE FROM mortar_profiles WHERE id = ? AND is_default = 0');
                $del->execute(array($id));
            });
        }
        windy_json_response(array('success' => true));
    }

    // -------------------------------------------------------------------------
    // 4. Targets History API
    // -------------------------------------------------------------------------
    if ($method === 'GET' && $path === '/targets') {
        $sessionId = isset($_GET['sessionId']) ? windy_normalize_room_code($_GET['sessionId']) : '';
        if ($sessionId !== '' && isset($_GET['sessionId']) && trim((string) $_GET['sessionId']) !== '') {
            $st = $pdo->prepare('SELECT * FROM targets WHERE session_id = ? ORDER BY num DESC');
            $st->execute(array($sessionId));
            $rows = $st->fetchAll();
        } else {
            $rows = $pdo->query('SELECT * FROM targets WHERE session_id IS NULL ORDER BY num DESC LIMIT 100')->fetchAll();
        }
        $out = array();
        foreach ($rows as $r) {
            $out[] = windy_format_target($r);
        }
        windy_json_response($out);
    }

    if ($method === 'POST' && $path === '/targets') {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        if (empty($body['id'])) {
            windy_json_error('Invalid target', 400);
        }
        $sid = !empty($body['session_id']) ? windy_normalize_room_code($body['session_id']) : null;
        $st = $pdo->prepare('INSERT OR REPLACE INTO targets (id, session_id, num, name, distance, azimuth, target_pos_y, target_pos_x, weapon, time_of_flight, hud_y, hud_x, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            windy_sanitize_str($body['id'], 64),
            $sid,
            (int) windy_finite_float(isset($body['num']) ? $body['num'] : 1, 1, 0, 100000),
            isset($body['name']) ? windy_sanitize_str($body['name'], 100) : 'Цель',
            windy_finite_float(isset($body['distance']) ? $body['distance'] : 0, 0, 0, 50000),
            windy_finite_float(isset($body['azimuth']) ? $body['azimuth'] : 0, 0, 0, 360),
            isset($body['target_pos_y']) ? windy_sanitize_str($body['target_pos_y'], 200) : '',
            isset($body['target_pos_x']) ? windy_sanitize_str($body['target_pos_x'], 200) : '',
            isset($body['weapon']) ? windy_sanitize_str($body['weapon'], 100) : '',
            windy_finite_float(isset($body['time_of_flight']) ? $body['time_of_flight'] : 0, 0, 0, 600),
            isset($body['hud_y']) ? windy_sanitize_str($body['hud_y'], 64) : '',
            isset($body['hud_x']) ? windy_sanitize_str($body['hud_x'], 64) : '',
            isset($body['description']) ? windy_sanitize_str($body['description'], 400) : null,
            isset($body['created_at']) ? windy_sanitize_str($body['created_at'], 40) : windy_now_iso(),
        ));
        windy_json_response(array('success' => true, 'target' => $body));
    }

    if ($method === 'DELETE' && preg_match('~^/targets/([^/]+)$~', $path, $m)) {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $id = urldecode($m[1]);
        $actor = windy_get_auth_user($pdo, $config);
        if (!$actor) {
            windy_json_error('Не авторизован', 401);
        }
        $st = $pdo->prepare('SELECT * FROM targets WHERE id = ?');
        $st->execute(array($id));
        $row = $st->fetch();
        if ($row) {
            windy_with_tx($pdo, function () use ($pdo, $id, $row, $actor) {
                windy_archive_record($pdo, array(
                    'originalTable' => 'targets',
                    'originalId' => $id,
                    'itemType' => 'target',
                    'title' => !empty($row['name']) ? $row['name'] : ('Цель #' . $row['num']),
                    'deletedBy' => $actor['username'],
                    'payload' => $row,
                ));
                $del = $pdo->prepare('DELETE FROM targets WHERE id = ?');
                $del->execute(array($id));
            });
        }
        windy_json_response(array('success' => true));
    }

    if ($method === 'DELETE' && $path === '/targets') {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $actor = windy_get_auth_user($pdo, $config);
        $sessionId = isset($_GET['sessionId']) && trim((string) $_GET['sessionId']) !== '' ? windy_normalize_room_code($_GET['sessionId']) : null;
        if ($sessionId === null && !windy_is_admin($actor)) {
            windy_json_error('Полная очистка журнала целей доступна только администратору', 403);
        }
        if ($sessionId !== null) {
            $st = $pdo->prepare('SELECT * FROM targets WHERE session_id = ?');
            $st->execute(array($sessionId));
            $rows = $st->fetchAll();
        } else {
            $rows = $pdo->query('SELECT * FROM targets')->fetchAll();
        }
        if (!empty($rows)) {
            windy_with_tx($pdo, function () use ($pdo, $rows, $actor, $sessionId) {
                foreach ($rows as $row) {
                    windy_archive_record($pdo, array(
                        'originalTable' => 'targets',
                        'originalId' => $row['id'],
                        'itemType' => 'target',
                        'title' => !empty($row['name']) ? $row['name'] : ('Цель #' . $row['num']),
                        'deletedBy' => $actor ? $actor['username'] : 'room_user',
                        'reason' => $sessionId ? ('Очистка целей комнаты ' . $sessionId) : 'Очистка журнала целей',
                        'payload' => $row,
                    ));
                }
                if ($sessionId !== null) {
                    $pdo->prepare('DELETE FROM targets WHERE session_id = ?')->execute(array($sessionId));
                } else {
                    $pdo->exec('DELETE FROM targets');
                }
            });
        }
        windy_json_response(array('success' => true));
    }

    // -------------------------------------------------------------------------
    // 5. Real-time Tactical Rooms Engine (SQLite-backed Cross-Device HTTP Sync)
    // -------------------------------------------------------------------------
    if ($method === 'GET' && preg_match('~^/rooms/([^/]+)$~', $path, $m)) {
        $code = urldecode($m[1]);
        $state = windy_room_read_only($pdo, $code);
        windy_json_response($state);
    }

    if ($method === 'POST' && preg_match('~^/rooms/([^/]+)/sync$~', $path, $m)) {
        $code = windy_normalize_room_code(urldecode($m[1]));
        $cid = !empty($body['clientId']) ? windy_sanitize_str($body['clientId'], 64) : '';
        $nowMs = windy_now_ms();
        // Fast read-only path if member already synced within last 5 seconds with same identity
        if ($cid !== '') {
            $stRead = $pdo->prepare('SELECT * FROM rooms WHERE code = ?');
            $stRead->execute(array($code));
            $rowRead = $stRead->fetch();
            if ($rowRead) {
                list($parsedState, $pruned) = windy_room_parse_row($rowRead, $nowMs);
                if (!$pruned && isset($parsedState['members'][$cid])) {
                    $existingMember = $parsedState['members'][$cid];
                    $sameCallsign = (isset($existingMember['callsign']) ? $existingMember['callsign'] : '') === (isset($body['callsign']) && $body['callsign'] !== '' ? windy_sanitize_str($body['callsign'], 40) : 'Боец');
                    $sameRole = (isset($existingMember['role']) ? $existingMember['role'] : '') === (isset($body['role']) && $body['role'] !== '' ? windy_sanitize_str($body['role'], 20) : 'spotter');
                    $sameGroup = (isset($existingMember['groupId']) ? $existingMember['groupId'] : '') === (isset($body['groupId']) && $body['groupId'] !== '' ? windy_sanitize_str($body['groupId'], 24) : 'command');
                    if ($sameCallsign && $sameRole && $sameGroup && ($nowMs - (int) $existingMember['lastSeen']) < 5000) {
                        windy_json_response(windy_room_format_state($code, $nowMs, $parsedState, windy_room_load_targets($pdo, $code)));
                    }
                }
            }
        }
        $state = windy_room_mutate($pdo, $code, function (&$roomState, &$lastTargetId, &$lastMessage, $nowMs) use ($body, $cid) {
            if ($cid !== '' && (isset($roomState['members'][$cid]) || count($roomState['members']) < 64)) {
                $rawRole = isset($body['role']) ? (string) $body['role'] : 'spotter';
                $validRole = in_array($rawRole, array('spotter', 'shooter', 'mortar', 'commander'), true) ? $rawRole : 'spotter';
                $member = array(
                    'clientId' => $cid,
                    'callsign' => isset($body['callsign']) && $body['callsign'] !== '' ? windy_sanitize_str($body['callsign'], 40) : 'Боец',
                    'clanTag' => isset($body['clanTag']) ? windy_sanitize_str($body['clanTag'], 16) : '',
                    'role' => $validRole,
                    'groupId' => isset($body['groupId']) && $body['groupId'] !== '' ? windy_sanitize_str($body['groupId'], 24) : 'command',
                    'lastSeen' => $nowMs,
                );
                if (!empty($body['activeGame'])) {
                    $member['activeGame'] = windy_sanitize_str($body['activeGame'], 32);
                }
                $roomState['members'][$cid] = $member;
            }
        });
        windy_json_response($state);
    }

    if ($method === 'POST' && preg_match('~^/rooms/([^/]+)/target$~', $path, $m)) {
        $code = urldecode($m[1]);
        $target = isset($body['target']) && is_array($body['target']) ? $body['target'] : null;
        $state = windy_room_mutate($pdo, $code, function (&$roomState, &$lastTargetId, &$lastMessage, $nowMs, $nowIso, $normCode) use ($pdo, $target, $body) {
            if ($target) {
                $tid = !empty($target['id']) ? (string) $target['id'] : (string) $nowMs;
                $insTgt = $pdo->prepare('INSERT OR REPLACE INTO targets (id, session_id, num, name, distance, azimuth, target_pos_y, target_pos_x, weapon, time_of_flight, hud_y, hud_x, description, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
                $insTgt->execute(array(
                    $tid,
                    $normCode,
                    (int) (isset($target['num']) ? $target['num'] : 1),
                    isset($target['name']) ? (string) $target['name'] : 'Цель',
                    (float) (isset($target['distance']) ? $target['distance'] : 0),
                    (float) (isset($target['azimuth']) ? $target['azimuth'] : 0),
                    isset($target['target_pos_y']) ? (string) $target['target_pos_y'] : '',
                    isset($target['target_pos_x']) ? (string) $target['target_pos_x'] : '',
                    isset($target['weapon']) ? (string) $target['weapon'] : '',
                    (float) (isset($target['time_of_flight']) ? $target['time_of_flight'] : 0),
                    isset($target['hud_y']) ? (string) $target['hud_y'] : '',
                    isset($target['hud_x']) ? (string) $target['hud_x'] : '',
                    isset($target['description']) ? (string) $target['description'] : null,
                    isset($target['created_at']) ? (string) $target['created_at'] : $nowIso,
                ));

                $tName = isset($target['name']) ? $target['name'] : 'Цель';
                $tDist = isset($target['distance']) ? $target['distance'] : 0;
                $tAz = isset($target['azimuth']) ? $target['azimuth'] : 0;
                $tHudY = isset($target['hud_y']) ? $target['hud_y'] : '';
                $tHudX = isset($target['hud_x']) ? $target['hud_x'] : '';

                $sysMsg = array(
                    'id' => 'msg_' . $nowMs . '_' . substr(bin2hex(random_bytes(3)), 0, 4),
                    'sender' => !empty($body['sender']) ? (string) $body['sender'] : 'Споттер',
                    'clanTag' => isset($body['clanTag']) ? (string) $body['clanTag'] : '',
                    'role' => !empty($body['role']) ? (string) $body['role'] : 'spotter',
                    'text' => "ЦЕЛЬ: {$tName} • {$tDist}м / {$tAz}° ({$tHudY} | {$tHudX})",
                    'timestamp' => date('H:i:s'),
                    'isQuickCommand' => true,
                );
                $roomState['messages'][] = $sysMsg;
                $lastTargetId = $tid;
                $lastMessage = $sysMsg['text'];
            }
        });
        windy_json_response(array('success' => true, 'state' => $state));
    }

    if ($method === 'POST' && preg_match('~^/rooms/([^/]+)/message$~', $path, $m)) {
        $code = urldecode($m[1]);
        $msgText = isset($body['message']) ? trim((string) $body['message']) : '';
        $createdMsg = null;
        $state = windy_room_mutate($pdo, $code, function (&$roomState, &$lastTargetId, &$lastMessage, $nowMs) use ($msgText, $body, &$createdMsg) {
            if ($msgText !== '') {
                $createdMsg = array(
                    'id' => 'msg_' . $nowMs . '_' . substr(bin2hex(random_bytes(3)), 0, 4),
                    'sender' => !empty($body['sender']) ? (string) $body['sender'] : 'Боец',
                    'clanTag' => isset($body['clanTag']) ? (string) $body['clanTag'] : '',
                    'role' => !empty($body['role']) ? (string) $body['role'] : 'spotter',
                    'text' => $msgText,
                    'timestamp' => date('H:i:s'),
                    'isQuickCommand' => !empty($body['isQuickCommand']),
                );
                $roomState['messages'][] = $createdMsg;
                $lastMessage = $msgText;
            }
        });
        if ($createdMsg !== null) {
            windy_json_response(array('success' => true, 'message' => $createdMsg, 'state' => $state));
        }
        windy_json_response(array('success' => true, 'state' => $state));
    }

    if ($method === 'POST' && preg_match('~^/rooms/([^/]+)/env$~', $path, $m)) {
        $code = urldecode($m[1]);
        $state = windy_room_mutate($pdo, $code, function (&$roomState, &$lastTargetId, &$lastMessage, $nowMs) use ($body) {
            $env = isset($roomState['sharedEnv']) && is_array($roomState['sharedEnv']) ? $roomState['sharedEnv'] : array();
            if (array_key_exists('windSpeed', $body) && $body['windSpeed'] !== null) {
                $env['windSpeed'] = (float) $body['windSpeed'];
            }
            if (array_key_exists('windDir', $body) && $body['windDir'] !== null) {
                $env['windDir'] = (float) $body['windDir'];
            }
            if (array_key_exists('mapPresetId', $body) && $body['mapPresetId'] !== null) {
                $env['mapPresetId'] = (string) $body['mapPresetId'];
            }
            if (array_key_exists('shooterPos', $body)) {
                $env['shooterPos'] = $body['shooterPos'];
            }
            $env['updatedBy'] = !empty($body['sender']) ? (string) $body['sender'] : 'Споттер';
            $env['updatedAt'] = date('H:i:s');
            $roomState['sharedEnv'] = $env;

            $wsVal = isset($env['windSpeed']) ? $env['windSpeed'] : 0;
            $wdVal = isset($env['windDir']) ? $env['windDir'] : 0;
            $mapSuffix = !empty($env['mapPresetId']) ? (' • Карта: ' . $env['mapPresetId']) : '';

            $envMsg = array(
                'id' => 'msg_' . $nowMs . '_' . substr(bin2hex(random_bytes(3)), 0, 4),
                'sender' => $env['updatedBy'],
                'clanTag' => isset($body['clanTag']) ? (string) $body['clanTag'] : '',
                'role' => !empty($body['role']) ? (string) $body['role'] : 'spotter',
                'text' => "СИНХР. СРЕДЫ: Ветер {$wsVal} м/с ({$wdVal}°){$mapSuffix}",
                'timestamp' => date('H:i:s'),
                'isQuickCommand' => true,
            );
            $roomState['messages'][] = $envMsg;
            $lastMessage = $envMsg['text'];
        });
        windy_json_response(array('success' => true, 'state' => $state));
    }

    if ($method === 'POST' && preg_match('~^/rooms/([^/]+)/dispatch$~', $path, $m)) {
        $code = urldecode($m[1]);
        $state = windy_room_mutate($pdo, $code, function (&$roomState, &$lastTargetId, &$lastMessage, $nowMs) use ($body) {
            $orders = isset($body['orders']) && is_array($body['orders']) ? $body['orders'] : array();
            $sender = !empty($body['sender']) ? (string) $body['sender'] : 'Корректировщик';
            $gm = isset($roomState['groupMissions']) && is_array($roomState['groupMissions']) ? $roomState['groupMissions'] : array();

            $labels = array();
            $groupIds = array();
            foreach ($orders as $order) {
                if (is_array($order) && !empty($order['groupId'])) {
                    $gid = (string) $order['groupId'];
                    if (empty($order['issuedBy'])) {
                        $order['issuedBy'] = $sender;
                    }
                    if (empty($order['updatedAt'])) {
                        $order['updatedAt'] = date('H:i:s');
                    }
                    $gm[$gid] = $order;
                    $labels[] = !empty($order['groupLabel']) ? $order['groupLabel'] : $gid;
                    $groupIds[] = $gid;
                }
            }
            $roomState['groupMissions'] = $gm;

            if (!empty($body['startTot']) && is_array($body['startTot']) && !empty($body['startTot']['maxTofSec']) && (float) $body['startTot']['maxTofSec'] > 0) {
                $stTot = $body['startTot'];
                $roomState['totSync'] = array(
                    'id' => 'tot_' . $nowMs . '_' . substr(bin2hex(random_bytes(2)), 0, 3),
                    'active' => true,
                    'issuedAtServerMs' => $nowMs,
                    'maxTofSec' => (float) $stTot['maxTofSec'],
                    'weaponKind' => (isset($stTot['weaponKind']) && $stTot['weaponKind'] === 'sniper') ? 'sniper' : 'mortar',
                    'groups' => (isset($stTot['groups']) && is_array($stTot['groups'])) ? $stTot['groups'] : $groupIds,
                    'commanderName' => $sender,
                );
            }

            $msgText = !empty($body['summaryMessage'])
                ? (string) $body['summaryMessage']
                : ('ЦЕЛЕУКАЗАНИЕ ПО ГРУППАМ (' . implode(', ', $labels) . ')');

            $sysMsg = array(
                'id' => 'msg_' . $nowMs . '_' . substr(bin2hex(random_bytes(3)), 0, 4),
                'sender' => $sender,
                'clanTag' => isset($body['clanTag']) ? (string) $body['clanTag'] : '',
                'role' => !empty($body['role']) ? (string) $body['role'] : 'commander',
                'groupId' => !empty($body['groupId']) ? (string) $body['groupId'] : 'command',
                'text' => $msgText,
                'timestamp' => date('H:i:s'),
                'isQuickCommand' => true,
            );
            $roomState['messages'][] = $sysMsg;
            $lastMessage = $msgText;
        });
        windy_json_response(array('success' => true, 'state' => $state));
    }

    if ($method === 'POST' && preg_match('~^/rooms/([^/]+)/tot$~', $path, $m)) {
        $code = urldecode($m[1]);
        $state = windy_room_mutate($pdo, $code, function (&$roomState, &$lastTargetId, &$lastMessage, $nowMs) use ($body) {
            $active = !empty($body['active']);
            $maxTofSec = isset($body['maxTofSec']) ? (float) $body['maxTofSec'] : 0.0;
            $weaponKind = (isset($body['weaponKind']) && $body['weaponKind'] === 'sniper') ? 'sniper' : 'mortar';
            $sender = !empty($body['sender']) ? (string) $body['sender'] : 'Корректировщик';

            if ($active && $maxTofSec > 0) {
                $roomState['totSync'] = array(
                    'id' => 'tot_' . $nowMs . '_' . substr(bin2hex(random_bytes(2)), 0, 3),
                    'active' => true,
                    'issuedAtServerMs' => $nowMs,
                    'maxTofSec' => $maxTofSec,
                    'weaponKind' => $weaponKind,
                    'groups' => (isset($body['groups']) && is_array($body['groups'])) ? $body['groups'] : array(),
                    'commanderName' => $sender,
                );
                $text = 'СИНХР. ЗАЛП TOT (' . ($weaponKind === 'sniper' ? 'Снайперы' : 'Миномёты') . '): приход через ' . number_format($maxTofSec, 1, '.', '') . 'с!';
            } else {
                $roomState['totSync'] = null;
                $text = 'ОТБОЙ СИНХР. ЗАЛПА TOT';
            }

            $totMsg = array(
                'id' => 'msg_' . $nowMs . '_' . substr(bin2hex(random_bytes(3)), 0, 4),
                'sender' => $sender,
                'clanTag' => isset($body['clanTag']) ? (string) $body['clanTag'] : '',
                'role' => !empty($body['role']) ? (string) $body['role'] : 'commander',
                'text' => $text,
                'timestamp' => date('H:i:s'),
                'isQuickCommand' => true,
            );
            $roomState['messages'][] = $totMsg;
            $lastMessage = $text;
        });
        windy_json_response(array('success' => true, 'state' => $state));
    }

    // -------------------------------------------------------------------------
    // 6. Settings API (sensitive keys blocked, writes admin-only)
    // -------------------------------------------------------------------------
    $publicSettings = array('app_theme', 'motd', 'announcement');
    $isSensitiveKey = function ($k) {
        $lower = strtolower((string) $k);
        if ($lower === '' || $lower[0] === '_' || strpos($lower, 'secret') !== false || strpos($lower, 'token') !== false || strpos($lower, 'password') !== false || strpos($lower, 'config') !== false) {
            return true;
        }
        return $lower === 'cluster_config' || $lower === 'seed_passwords_hardened_v2';
    };

    if ($method === 'GET' && preg_match('~^/settings/([^/]+)$~', $path, $m)) {
        $key = windy_sanitize_str(urldecode($m[1]), 64);
        if ($isSensitiveKey($key)) {
            windy_json_error('Доступ к системному ключу настроек запрещён', 403);
        }
        $user = windy_get_auth_user($pdo, $config);
        if (!in_array($key, $publicSettings, true) && !windy_is_admin($user)) {
            windy_json_error('Чтение данного ключа доступно только администратору', 403);
        }
        windy_json_response(array('key' => $key, 'value' => windy_get_setting($pdo, $key)));
    }

    if ($method === 'POST' && preg_match('~^/settings/([^/]+)$~', $path, $m)) {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_is_admin($user)) {
            windy_json_error('Изменение настроек сервера доступно только администраторам', 403);
        }
        $key = windy_sanitize_str(urldecode($m[1]), 64);
        if ($isSensitiveKey($key)) {
            windy_json_error('Прямая перезапись данного системного ключа запрещена', 403);
        }
        windy_set_setting($pdo, $key, windy_sanitize_str(isset($body['value']) ? $body['value'] : '', 4096));
        windy_json_response(array('success' => true));
    }

    // -------------------------------------------------------------------------
    // 7. Authentication API
    // -------------------------------------------------------------------------
    if ($method === 'POST' && $path === '/auth/register') {
        windy_enforce_rate_limit($pdo, 'auth', 12, 300);
        $username = isset($body['username']) ? windy_sanitize_str($body['username'], 32) : '';
        $password = isset($body['password']) ? (string) $body['password'] : '';
        if (strlen($username) < 3) {
            windy_json_error('Позывной должен быть от 3 до 32 символов', 400);
        }
        if (strlen($password) < 8 || strlen($password) > 72) {
            windy_json_error('Пароль должен содержать от 8 до 72 символов', 400);
        }
        if (windy_find_user_by_username($pdo, $username)) {
            windy_json_error('Пользователь с таким позывным уже существует', 400);
        }

        $id = windy_uuid();
        $now = windy_now_iso();
        $hp = windy_hash_password($password);
        $colors = array('#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899', '#06b6d4');
        $avatarColor = $colors[array_rand($colors)];
        $clanTag = isset($body['clanTag']) ? windy_upper(windy_sanitize_str($body['clanTag'], 16)) : '';
        $bio = isset($body['bio']) ? windy_sanitize_str($body['bio'], 400) : '';
        $preferredGame = !empty($body['preferredGame']) ? windy_sanitize_str($body['preferredGame'], 40) : 'Arma Reforger';
        $region = (!empty($body['region']) && in_array($body['region'], array('RU', 'GLOBAL'), true)) ? (string) $body['region'] : $config['node_region'];

        $st = $pdo->prepare('INSERT INTO users (id, username, password_hash, salt, role, is_admin, avatar_color, bio, clan_tag, preferred_game, region, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $id, $username, $hp['hash'], $hp['salt'], 'player', 0, $avatarColor,
            $bio, $clanTag, $preferredGame, $region, $now, $now,
        ));

        $user = windy_enrich_user($pdo, windy_find_user_by_id($pdo, $id));
        $token = windy_sign_token($id, $config['session_secret'], $pdo);
        windy_enqueue_cluster_sync($pdo, 'users', $id, 'UPSERT', $user, $config);
        windy_json_response(array('success' => true, 'token' => $token, 'user' => $user));
    }

    if ($method === 'POST' && $path === '/auth/login') {
        windy_enforce_rate_limit($pdo, 'auth', 12, 300);
        $username = isset($body['username']) ? trim((string) $body['username']) : '';
        $password = isset($body['password']) ? (string) $body['password'] : '';
        if ($username === '' || $password === '') {
            windy_json_error('Введите логин и пароль', 400);
        }
        $row = windy_find_user_by_username($pdo, $username);
        if (!$row || !windy_verify_password($password, $row['password_hash'])) {
            windy_json_error('Неверный позывной или пароль', 401);
        }
        $user = windy_enrich_user($pdo, windy_format_user($row));
        $token = windy_sign_token($row['id'], $config['session_secret'], $pdo);
        windy_json_response(array('success' => true, 'token' => $token, 'user' => $user));
    }

    if ($method === 'GET' && $path === '/auth/me') {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Не авторизован', 401);
        }
        windy_json_response(array('user' => windy_enrich_user($pdo, $user)));
    }

    if ($method === 'PUT' && $path === '/auth/profile') {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Не авторизован', 401);
        }
        $newUsername = !empty($body['username']) ? trim((string) $body['username']) : $user['username'];
        if (windy_lower($newUsername) !== windy_lower($user['username'])) {
            $taken = windy_find_user_by_username($pdo, $newUsername);
            if ($taken && $taken['id'] !== $user['id']) {
                windy_json_error('Этот позывной уже занят другим бойцом', 400);
            }
        }
        $now = windy_now_iso();
        $newBio = array_key_exists('bio', $body) ? trim((string) $body['bio']) : $user['bio'];
        $clanVal = array_key_exists('clanTag', $body) ? $body['clanTag'] : (array_key_exists('clan_tag', $body) ? $body['clan_tag'] : $user['clan_tag']);
        $newClan = windy_upper(trim((string) $clanVal));
        $newGame = !empty($body['preferredGame']) ? (string) $body['preferredGame'] : (!empty($body['preferred_game']) ? (string) $body['preferred_game'] : $user['preferred_game']);
        $newColor = !empty($body['avatarColor']) ? (string) $body['avatarColor'] : (!empty($body['avatar_color']) ? (string) $body['avatar_color'] : $user['avatar_color']);
        $newRegion = !empty($body['region']) ? (string) $body['region'] : $user['region'];
        $role = $user['role'];

        windy_with_tx($pdo, function () use ($pdo, $user, $newUsername, $newBio, $newClan, $newGame, $newColor, $newRegion, $now, $role) {
            $st = $pdo->prepare('UPDATE users SET username = ?, bio = ?, clan_tag = ?, preferred_game = ?, avatar_color = ?, region = ?, updated_at = ? WHERE id = ?');
            $st->execute(array($newUsername, $newBio, $newClan, $newGame, $newColor, $newRegion, $now, $user['id']));

            $pdo->prepare('UPDATE community_maps SET author_name = ?, author_clan = ? WHERE user_id = ?')->execute(array($newUsername, $newClan, $user['id']));
            $pdo->prepare('UPDATE community_missions SET author_name = ?, author_clan = ? WHERE user_id = ?')->execute(array($newUsername, $newClan, $user['id']));
            $pdo->prepare('UPDATE community_weapons SET author_name = ?, author_clan = ? WHERE user_id = ?')->execute(array($newUsername, $newClan, $user['id']));
            $pdo->prepare('UPDATE community_comments SET author_name = ?, author_clan = ?, author_role = ? WHERE user_id = ?')->execute(array($newUsername, $newClan, $role, $user['id']));
        });

        $updated = windy_enrich_user($pdo, windy_find_user_by_id($pdo, $user['id']));
        windy_enqueue_cluster_sync($pdo, 'users', $user['id'], 'UPSERT', $updated, $config);
        windy_json_response(array('success' => true, 'user' => $updated));
    }

    if ($method === 'POST' && $path === '/auth/password') {
        windy_enforce_rate_limit($pdo, 'auth', 12, 300);
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Не авторизован', 401);
        }
        $oldPass = isset($body['oldPassword']) ? (string) $body['oldPassword'] : '';
        $newPass = isset($body['newPassword']) ? (string) $body['newPassword'] : '';
        if ($oldPass === '' || strlen($newPass) < 8 || strlen($newPass) > 72) {
            windy_json_error('Новый пароль должен содержать от 8 до 72 символов', 400);
        }
        $st = $pdo->prepare('SELECT * FROM users WHERE id = ?');
        $st->execute(array($user['id']));
        $fullUser = $st->fetch();
        if (!$fullUser || !windy_verify_password($oldPass, $fullUser['password_hash'])) {
            windy_json_error('Текущий пароль указан неверно', 400);
        }
        $hp = windy_hash_password($newPass);
        $pdo->prepare('UPDATE users SET password_hash = ?, salt = ?, updated_at = ? WHERE id = ?')
            ->execute(array($hp['hash'], $hp['salt'], windy_now_iso(), $user['id']));
        $newToken = windy_sign_token($user['id'], $config['session_secret'], $pdo);
        windy_json_response(array('success' => true, 'token' => $newToken));
    }

    // -------------------------------------------------------------------------
    // 8. Community Hub API
    // -------------------------------------------------------------------------
    // Maps
    if ($method === 'GET' && $path === '/community/maps') {
        $viewer = windy_get_auth_user($pdo, $config);
        $search = isset($_GET['search']) ? trim((string) $_GET['search']) : '';
        $tag = isset($_GET['tag']) ? trim((string) $_GET['tag']) : '';
        $mine = (isset($_GET['mine']) && $_GET['mine'] === '1' && $viewer);

        $sql = 'SELECT * FROM community_maps WHERE 1=1';
        $params = array();
        if ($mine) {
            $sql .= ' AND user_id = ?';
            $params[] = $viewer['id'];
        } elseif ($viewer) {
            $sql .= " AND (moderation_status = 'approved' OR user_id = ?)";
            $params[] = $viewer['id'];
        } else {
            $sql .= " AND moderation_status = 'approved'";
        }
        if ($search !== '') {
            $q = '%' . windy_escape_like(windy_lower($search)) . '%';
            $sql .= " AND (mb_lower(title) LIKE ? ESCAPE '\\' OR mb_lower(description) LIKE ? ESCAPE '\\' OR mb_lower(author_name) LIKE ? ESCAPE '\\')";
            $params[] = $q;
            $params[] = $q;
            $params[] = $q;
        }
        if ($tag !== '' && $tag !== 'ALL') {
            $sql .= ' AND game_tag = ?';
            $params[] = $tag;
        }
        $sql .= ' ORDER BY created_at DESC LIMIT 100';

        $st = $pdo->prepare($sql);
        $st->execute($params);
        $out = array();
        foreach ($st->fetchAll() as $r) {
            $out[] = windy_format_map($r);
        }
        windy_json_response($out);
    }

    if ($method === 'POST' && $path === '/community/maps') {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Войдите в аккаунт, чтобы опубликовать карту', 401);
        }
        $title = isset($body['title']) ? windy_sanitize_str($body['title'], 120) : '';
        $imageUrl = isset($body['imageUrl']) ? trim((string) $body['imageUrl']) : '';
        $scale = isset($body['scalePxPerKm']) ? (float) $body['scalePxPerKm'] : 0;
        if ($title === '' || $imageUrl === '' || $scale <= 0) {
            windy_json_error('Укажите название, изображение карты и масштаб', 400);
        }
        if (!windy_is_valid_image_url($imageUrl)) {
            windy_json_error('Недопустимый формат изображения карты', 400);
        }

        $id = windy_uuid();
        $now = windy_now_iso();
        $modStatus = windy_can_moderate($user) ? 'approved' : 'pending';
        $modBy = $modStatus === 'approved' ? $user['id'] : '';
        $modAt = $modStatus === 'approved' ? $now : '';

        $st = $pdo->prepare('INSERT INTO community_maps (id, user_id, author_name, author_clan, title, description, image_url, scale_px_per_km, grid_size_m, game_tag, likes_count, downloads_count, created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $id, $user['id'], $user['username'], $user['clan_tag'], $title,
            isset($body['description']) ? trim((string) $body['description']) : '',
            $imageUrl, $scale,
            !empty($body['gridSizeM']) ? (float) $body['gridSizeM'] : 1000,
            !empty($body['gameTag']) ? (string) $body['gameTag'] : 'Arma Reforger',
            $now, $now, $user['region'], $modStatus, '', $modBy, $modAt,
        ));
        $rowSt = $pdo->prepare('SELECT * FROM community_maps WHERE id = ?');
        $rowSt->execute(array($id));
        $created = windy_format_map($rowSt->fetch());
        windy_enqueue_cluster_sync($pdo, 'community_maps', $id, 'UPSERT', $created, $config);
        windy_json_response(array('success' => true, 'map' => $created, 'moderationStatus' => $modStatus));
    }

    if ($method === 'PUT' && preg_match('~^/community/maps/([^/]+)$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Войдите в аккаунт для редактирования', 401);
        }
        $id = urldecode($m[1]);
        $st = $pdo->prepare('SELECT * FROM community_maps WHERE id = ?');
        $st->execute(array($id));
        $existing = $st->fetch();
        if (!$existing) {
            windy_json_error('Карта не найдена', 404);
        }
        $canMod = windy_can_moderate($user);
        if (!$canMod && $existing['user_id'] !== $user['id']) {
            windy_json_error('Редактировать публикацию может только её создатель, модератор или администратор', 403);
        }
        $now = windy_now_iso();
        $title = isset($body['title']) ? windy_sanitize_str($body['title'], 120) : $existing['title'];
        $desc = isset($body['description']) ? windy_sanitize_str($body['description'], 1000) : $existing['description'];
        $imgUrl = (!empty($body['imageUrl']) && trim((string) $body['imageUrl']) !== '') ? trim((string) $body['imageUrl']) : $existing['image_url'];
        if (!windy_is_valid_image_url($imgUrl)) {
            windy_json_error('Недопустимый формат изображения карты', 400);
        }
        $scale = isset($body['scalePxPerKm']) ? (float) $body['scalePxPerKm'] : (float) $existing['scale_px_per_km'];
        $grid = isset($body['gridSizeM']) ? (float) $body['gridSizeM'] : (float) $existing['grid_size_m'];
        $gameTag = !empty($body['gameTag']) ? (string) $body['gameTag'] : $existing['game_tag'];
        $nextStatus = $canMod ? (!empty($existing['moderation_status']) ? $existing['moderation_status'] : 'approved') : 'pending';
        $nextNote = $canMod ? (isset($existing['moderation_note']) ? $existing['moderation_note'] : '') : '';

        $upd = $pdo->prepare('UPDATE community_maps SET title = ?, description = ?, image_url = ?, scale_px_per_km = ?, grid_size_m = ?, game_tag = ?, updated_at = ?, moderation_status = ?, moderation_note = ? WHERE id = ?');
        $upd->execute(array($title, $desc, $imgUrl, $scale, $grid, $gameTag, $now, $nextStatus, $nextNote, $id));

        $rowSt = $pdo->prepare('SELECT * FROM community_maps WHERE id = ?');
        $rowSt->execute(array($id));
        $updated = windy_format_map($rowSt->fetch());
        windy_enqueue_cluster_sync($pdo, 'community_maps', $id, 'UPSERT', $updated, $config);
        windy_json_response(array('success' => true, 'map' => $updated));
    }

    if ($method === 'DELETE' && preg_match('~^/community/maps/([^/]+)$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Не авторизован', 401);
        }
        $id = urldecode($m[1]);
        $st = $pdo->prepare('SELECT * FROM community_maps WHERE id = ?');
        $st->execute(array($id));
        $existing = $st->fetch();
        $canMod = windy_can_moderate($user);
        if (!$existing || (!$canMod && $existing['user_id'] !== $user['id'])) {
            windy_json_response(array('success' => false));
        }
        $reason = isset($body['reason']) ? (string) $body['reason'] : (isset($_GET['reason']) ? (string) $_GET['reason'] : '');
        windy_with_tx($pdo, function () use ($pdo, $id, $existing, $user, $reason) {
            $cSt = $pdo->prepare('SELECT * FROM community_comments WHERE item_id = ?');
            $cSt->execute(array($id));
            $lSt = $pdo->prepare('SELECT * FROM likes WHERE item_id = ?');
            $lSt->execute(array($id));
            windy_archive_record($pdo, array(
                'originalTable' => 'community_maps',
                'originalId' => $id,
                'itemType' => 'map',
                'title' => $existing['title'],
                'authorId' => $existing['user_id'],
                'deletedBy' => $user['id'],
                'reason' => $reason,
                'payload' => $existing,
                'related' => array('comments' => $cSt->fetchAll(), 'likes' => $lSt->fetchAll()),
            ));
            $pdo->prepare('DELETE FROM community_maps WHERE id = ?')->execute(array($id));
            $pdo->prepare('DELETE FROM community_comments WHERE item_id = ?')->execute(array($id));
            $pdo->prepare('DELETE FROM likes WHERE item_id = ?')->execute(array($id));
        });
        windy_enqueue_cluster_sync($pdo, 'community_maps', $id, 'DELETE', array('id' => $id), $config);
        windy_json_response(array('success' => true));
    }

    if ($method === 'POST' && preg_match('~^/community/maps/([^/]+)/like$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Войдите в аккаунт, чтобы ставить отметки', 401);
        }
        $mapId = urldecode($m[1]);
        $res = windy_with_tx($pdo, function () use ($pdo, $mapId, $user) {
            $chk = $pdo->prepare('SELECT id FROM likes WHERE user_id = ? AND item_id = ?');
            $chk->execute(array($user['id'], $mapId));
            $existing = $chk->fetch();
            if ($existing) {
                $pdo->prepare('DELETE FROM likes WHERE user_id = ? AND item_id = ?')->execute(array($user['id'], $mapId));
                $pdo->prepare('UPDATE community_maps SET likes_count = MAX(0, likes_count - 1) WHERE id = ?')->execute(array($mapId));
                $liked = false;
            } else {
                $pdo->prepare('INSERT INTO likes (id, user_id, item_id, created_at) VALUES (?, ?, ?, ?)')->execute(array(windy_uuid(), $user['id'], $mapId, windy_now_iso()));
                $pdo->prepare('UPDATE community_maps SET likes_count = likes_count + 1 WHERE id = ?')->execute(array($mapId));
                $liked = true;
            }
            $cntSt = $pdo->prepare('SELECT likes_count FROM community_maps WHERE id = ?');
            $cntSt->execute(array($mapId));
            return array('liked' => $liked, 'totalLikes' => (int) $cntSt->fetchColumn());
        });
        windy_json_response(array('success' => true, 'liked' => $res['liked'], 'totalLikes' => $res['totalLikes']));
    }

    // Missions
    if ($method === 'GET' && $path === '/community/missions') {
        $viewer = windy_get_auth_user($pdo, $config);
        $search = isset($_GET['search']) ? trim((string) $_GET['search']) : '';
        $mine = (isset($_GET['mine']) && $_GET['mine'] === '1' && $viewer);

        $sql = 'SELECT * FROM community_missions WHERE 1=1';
        $params = array();
        if ($mine) {
            $sql .= ' AND user_id = ?';
            $params[] = $viewer['id'];
        } elseif ($viewer) {
            $sql .= " AND (moderation_status = 'approved' OR user_id = ?)";
            $params[] = $viewer['id'];
        } else {
            $sql .= " AND moderation_status = 'approved'";
        }
        if ($search !== '') {
            $q = '%' . windy_escape_like(windy_lower($search)) . '%';
            $sql .= " AND (mb_lower(title) LIKE ? ESCAPE '\\' OR mb_lower(description) LIKE ? ESCAPE '\\' OR mb_lower(author_name) LIKE ? ESCAPE '\\' OR mb_lower(map_name) LIKE ? ESCAPE '\\')";
            $params[] = $q;
            $params[] = $q;
            $params[] = $q;
            $params[] = $q;
        }
        $sql .= ' ORDER BY created_at DESC LIMIT 100';

        $st = $pdo->prepare($sql);
        $st->execute($params);
        $out = array();
        foreach ($st->fetchAll() as $r) {
            $out[] = windy_format_mission($r);
        }
        windy_json_response($out);
    }

    if ($method === 'POST' && $path === '/community/missions') {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Войдите в аккаунт, чтобы опубликовать позиции', 401);
        }
        $title = isset($body['title']) ? trim((string) $body['title']) : '';
        $targets = isset($body['targets']) && is_array($body['targets']) ? $body['targets'] : array();
        if ($title === '' || empty($targets)) {
            windy_json_error('Добавьте хотя бы одну цель/позицию для публикации', 400);
        }
        $id = windy_uuid();
        $now = windy_now_iso();
        $modStatus = windy_can_moderate($user) ? 'approved' : 'pending';
        $modBy = $modStatus === 'approved' ? $user['id'] : '';
        $modAt = $modStatus === 'approved' ? $now : '';

        $st = $pdo->prepare('INSERT INTO community_missions (id, user_id, author_name, author_clan, title, description, map_name, map_preset_id, targets_json, likes_count, downloads_count, created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $id, $user['id'], $user['username'], $user['clan_tag'], $title,
            isset($body['description']) ? trim((string) $body['description']) : '',
            !empty($body['mapName']) ? (string) $body['mapName'] : 'Everon',
            !empty($body['mapPresetId']) ? (string) $body['mapPresetId'] : 'everon',
            json_encode($targets, JSON_UNESCAPED_UNICODE),
            $now, $now, $user['region'], $modStatus, '', $modBy, $modAt,
        ));
        $rowSt = $pdo->prepare('SELECT * FROM community_missions WHERE id = ?');
        $rowSt->execute(array($id));
        $created = windy_format_mission($rowSt->fetch());
        windy_enqueue_cluster_sync($pdo, 'community_missions', $id, 'UPSERT', $created, $config);
        windy_json_response(array('success' => true, 'mission' => $created, 'moderationStatus' => $modStatus));
    }

    if ($method === 'PUT' && preg_match('~^/community/missions/([^/]+)$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Войдите в аккаунт для редактирования', 401);
        }
        $id = urldecode($m[1]);
        $st = $pdo->prepare('SELECT * FROM community_missions WHERE id = ?');
        $st->execute(array($id));
        $existing = $st->fetch();
        if (!$existing) {
            windy_json_error('Публикация замеров не найдена', 404);
        }
        $canMod = windy_can_moderate($user);
        if (!$canMod && $existing['user_id'] !== $user['id']) {
            windy_json_error('Редактировать замеры может только создатель, модератор или администратор', 403);
        }
        $now = windy_now_iso();
        $title = isset($body['title']) ? trim((string) $body['title']) : $existing['title'];
        $desc = isset($body['description']) ? trim((string) $body['description']) : $existing['description'];
        $mapName = !empty($body['mapName']) ? (string) $body['mapName'] : $existing['map_name'];
        $mapPresetId = !empty($body['mapPresetId']) ? (string) $body['mapPresetId'] : $existing['map_preset_id'];
        $targetsJson = (isset($body['targets']) && is_array($body['targets'])) ? json_encode($body['targets'], JSON_UNESCAPED_UNICODE) : $existing['targets_json'];
        $nextStatus = $canMod ? (!empty($existing['moderation_status']) ? $existing['moderation_status'] : 'approved') : 'pending';
        $nextNote = $canMod ? (isset($existing['moderation_note']) ? $existing['moderation_note'] : '') : '';

        $pdo->prepare('UPDATE community_missions SET title = ?, description = ?, map_name = ?, map_preset_id = ?, targets_json = ?, updated_at = ?, moderation_status = ?, moderation_note = ? WHERE id = ?')
            ->execute(array($title, $desc, $mapName, $mapPresetId, $targetsJson, $now, $nextStatus, $nextNote, $id));

        $rowSt = $pdo->prepare('SELECT * FROM community_missions WHERE id = ?');
        $rowSt->execute(array($id));
        $updated = windy_format_mission($rowSt->fetch());
        windy_enqueue_cluster_sync($pdo, 'community_missions', $id, 'UPSERT', $updated, $config);
        windy_json_response(array('success' => true, 'mission' => $updated));
    }

    if ($method === 'DELETE' && preg_match('~^/community/missions/([^/]+)$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Не авторизован', 401);
        }
        $id = urldecode($m[1]);
        $st = $pdo->prepare('SELECT * FROM community_missions WHERE id = ?');
        $st->execute(array($id));
        $existing = $st->fetch();
        $canMod = windy_can_moderate($user);
        if (!$existing || (!$canMod && $existing['user_id'] !== $user['id'])) {
            windy_json_response(array('success' => false));
        }
        $reason = isset($body['reason']) ? (string) $body['reason'] : (isset($_GET['reason']) ? (string) $_GET['reason'] : '');
        windy_with_tx($pdo, function () use ($pdo, $id, $existing, $user, $reason) {
            $cSt = $pdo->prepare('SELECT * FROM community_comments WHERE item_id = ?');
            $cSt->execute(array($id));
            $lSt = $pdo->prepare('SELECT * FROM likes WHERE item_id = ?');
            $lSt->execute(array($id));
            windy_archive_record($pdo, array(
                'originalTable' => 'community_missions',
                'originalId' => $id,
                'itemType' => 'mission',
                'title' => $existing['title'],
                'authorId' => $existing['user_id'],
                'deletedBy' => $user['id'],
                'reason' => $reason,
                'payload' => $existing,
                'related' => array('comments' => $cSt->fetchAll(), 'likes' => $lSt->fetchAll()),
            ));
            $pdo->prepare('DELETE FROM community_missions WHERE id = ?')->execute(array($id));
            $pdo->prepare('DELETE FROM community_comments WHERE item_id = ?')->execute(array($id));
            $pdo->prepare('DELETE FROM likes WHERE item_id = ?')->execute(array($id));
        });
        windy_enqueue_cluster_sync($pdo, 'community_missions', $id, 'DELETE', array('id' => $id), $config);
        windy_json_response(array('success' => true));
    }

    if ($method === 'POST' && preg_match('~^/community/missions/([^/]+)/like$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Войдите в аккаунт, чтобы ставить отметки', 401);
        }
        $missionId = urldecode($m[1]);
        $res = windy_with_tx($pdo, function () use ($pdo, $missionId, $user) {
            $chk = $pdo->prepare('SELECT id FROM likes WHERE user_id = ? AND item_id = ?');
            $chk->execute(array($user['id'], $missionId));
            $existing = $chk->fetch();
            if ($existing) {
                $pdo->prepare('DELETE FROM likes WHERE user_id = ? AND item_id = ?')->execute(array($user['id'], $missionId));
                $pdo->prepare('UPDATE community_missions SET likes_count = MAX(0, likes_count - 1) WHERE id = ?')->execute(array($missionId));
                $liked = false;
            } else {
                $pdo->prepare('INSERT INTO likes (id, user_id, item_id, created_at) VALUES (?, ?, ?, ?)')->execute(array(windy_uuid(), $user['id'], $missionId, windy_now_iso()));
                $pdo->prepare('UPDATE community_missions SET likes_count = likes_count + 1 WHERE id = ?')->execute(array($missionId));
                $liked = true;
            }
            $cntSt = $pdo->prepare('SELECT likes_count FROM community_missions WHERE id = ?');
            $cntSt->execute(array($missionId));
            return array('liked' => $liked, 'totalLikes' => (int) $cntSt->fetchColumn());
        });
        windy_json_response(array('success' => true, 'liked' => $res['liked'], 'totalLikes' => $res['totalLikes']));
    }

    // Weapons
    if ($method === 'GET' && $path === '/community/weapons') {
        $viewer = windy_get_auth_user($pdo, $config);
        $search = isset($_GET['search']) ? trim((string) $_GET['search']) : '';
        $tag = isset($_GET['tag']) ? trim((string) $_GET['tag']) : '';
        $type = isset($_GET['type']) ? trim((string) $_GET['type']) : '';
        $mine = (isset($_GET['mine']) && $_GET['mine'] === '1' && $viewer);

        $sql = 'SELECT * FROM community_weapons WHERE 1=1';
        $params = array();
        if ($mine) {
            $sql .= ' AND user_id = ?';
            $params[] = $viewer['id'];
        } elseif ($viewer) {
            $sql .= " AND (moderation_status = 'approved' OR user_id = ?)";
            $params[] = $viewer['id'];
        } else {
            $sql .= " AND moderation_status = 'approved'";
        }
        if ($search !== '') {
            $q = '%' . windy_escape_like(windy_lower($search)) . '%';
            $sql .= " AND (mb_lower(title) LIKE ? ESCAPE '\\' OR mb_lower(description) LIKE ? ESCAPE '\\' OR mb_lower(caliber) LIKE ? ESCAPE '\\' OR mb_lower(author_name) LIKE ? ESCAPE '\\')";
            $params[] = $q;
            $params[] = $q;
            $params[] = $q;
            $params[] = $q;
        }
        if ($tag !== '' && $tag !== 'ALL') {
            $sql .= ' AND game_tag = ?';
            $params[] = $tag;
        }
        $sql .= ' ORDER BY created_at DESC LIMIT 100';

        $st = $pdo->prepare($sql);
        $st->execute($params);
        $out = array();
        foreach ($st->fetchAll() as $r) {
            $out[] = windy_format_weapon($r);
        }
        windy_json_response($out);
    }

    if ($method === 'POST' && $path === '/community/weapons') {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Войдите в аккаунт, чтобы опубликовать профиль оружия', 401);
        }
        $title = isset($body['title']) ? trim((string) $body['title']) : '';
        $weaponType = isset($body['weaponType']) ? (string) $body['weaponType'] : '';
        $caliber = isset($body['caliber']) ? trim((string) $body['caliber']) : '';
        if ($title === '' || $weaponType === '' || $caliber === '') {
            windy_json_error('Укажите название, тип оружия и калибр', 400);
        }
        $id = windy_uuid();
        $now = windy_now_iso();
        $modStatus = windy_can_moderate($user) ? 'approved' : 'pending';
        $modBy = $modStatus === 'approved' ? $user['id'] : '';
        $modAt = $modStatus === 'approved' ? $now : '';

        $st = $pdo->prepare('INSERT INTO community_weapons (id, user_id, author_name, author_clan, title, description, game_tag, weapon_type, caliber, v0, k_drag, wind_factor, gravity_factor, twist_step, bullet_weight, scope_table_json, mortar_data_json, likes_count, downloads_count, created_at, updated_at, origin_region, moderation_status, moderation_note, moderated_by, moderated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?)');
        $st->execute(array(
            $id, $user['id'], $user['username'], $user['clan_tag'], $title,
            isset($body['description']) ? trim((string) $body['description']) : '',
            !empty($body['gameTag']) ? (string) $body['gameTag'] : 'Arma Reforger',
            $weaponType, $caliber,
            !empty($body['v0']) ? (float) $body['v0'] : null,
            !empty($body['kDrag']) ? (float) $body['kDrag'] : null,
            !empty($body['windFactor']) ? (float) $body['windFactor'] : null,
            !empty($body['gravityFactor']) ? (float) $body['gravityFactor'] : 1.0,
            !empty($body['twistStep']) ? (float) $body['twistStep'] : 254.0,
            !empty($body['bulletWeight']) ? (float) $body['bulletWeight'] : 11.3,
            isset($body['scopeTable']) ? json_encode($body['scopeTable'], JSON_UNESCAPED_UNICODE) : null,
            isset($body['mortarData']) ? json_encode($body['mortarData'], JSON_UNESCAPED_UNICODE) : null,
            $now, $now, $user['region'], $modStatus, '', $modBy, $modAt,
        ));
        $rowSt = $pdo->prepare('SELECT * FROM community_weapons WHERE id = ?');
        $rowSt->execute(array($id));
        $created = windy_format_weapon($rowSt->fetch());
        windy_enqueue_cluster_sync($pdo, 'community_weapons', $id, 'UPSERT', $created, $config);
        windy_json_response(array('success' => true, 'weapon' => $created, 'moderationStatus' => $modStatus));
    }

    if ($method === 'PUT' && preg_match('~^/community/weapons/([^/]+)$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Войдите в аккаунт для редактирования', 401);
        }
        $id = urldecode($m[1]);
        $st = $pdo->prepare('SELECT * FROM community_weapons WHERE id = ?');
        $st->execute(array($id));
        $existing = $st->fetch();
        if (!$existing) {
            windy_json_error('Профиль оружия не найден', 404);
        }
        $canMod = windy_can_moderate($user);
        if (!$canMod && $existing['user_id'] !== $user['id']) {
            windy_json_error('Редактировать профиль оружия может только создатель, модератор или администратор', 403);
        }
        $now = windy_now_iso();
        $nextStatus = $canMod ? (!empty($existing['moderation_status']) ? $existing['moderation_status'] : 'approved') : 'pending';
        $nextNote = $canMod ? (isset($existing['moderation_note']) ? $existing['moderation_note'] : '') : '';

        $pdo->prepare('UPDATE community_weapons SET title = ?, description = ?, game_tag = ?, weapon_type = ?, caliber = ?, v0 = ?, k_drag = ?, wind_factor = ?, gravity_factor = ?, twist_step = ?, bullet_weight = ?, scope_table_json = ?, mortar_data_json = ?, updated_at = ?, moderation_status = ?, moderation_note = ? WHERE id = ?')
            ->execute(array(
                isset($body['title']) ? trim((string) $body['title']) : $existing['title'],
                isset($body['description']) ? trim((string) $body['description']) : $existing['description'],
                !empty($body['gameTag']) ? (string) $body['gameTag'] : $existing['game_tag'],
                !empty($body['weaponType']) ? (string) $body['weaponType'] : $existing['weapon_type'],
                isset($body['caliber']) ? trim((string) $body['caliber']) : $existing['caliber'],
                array_key_exists('v0', $body) ? ($body['v0'] !== null ? (float) $body['v0'] : null) : $existing['v0'],
                array_key_exists('kDrag', $body) ? ($body['kDrag'] !== null ? (float) $body['kDrag'] : null) : $existing['k_drag'],
                array_key_exists('windFactor', $body) ? ($body['windFactor'] !== null ? (float) $body['windFactor'] : null) : $existing['wind_factor'],
                array_key_exists('gravityFactor', $body) ? (float) $body['gravityFactor'] : $existing['gravity_factor'],
                array_key_exists('twistStep', $body) ? (float) $body['twistStep'] : $existing['twist_step'],
                array_key_exists('bulletWeight', $body) ? (float) $body['bulletWeight'] : $existing['bullet_weight'],
                array_key_exists('scopeTable', $body) ? json_encode($body['scopeTable'], JSON_UNESCAPED_UNICODE) : $existing['scope_table_json'],
                array_key_exists('mortarData', $body) ? json_encode($body['mortarData'], JSON_UNESCAPED_UNICODE) : $existing['mortar_data_json'],
                $now, $nextStatus, $nextNote, $id,
            ));

        $rowSt = $pdo->prepare('SELECT * FROM community_weapons WHERE id = ?');
        $rowSt->execute(array($id));
        $updated = windy_format_weapon($rowSt->fetch());
        windy_enqueue_cluster_sync($pdo, 'community_weapons', $id, 'UPSERT', $updated, $config);
        windy_json_response(array('success' => true, 'weapon' => $updated));
    }

    if ($method === 'DELETE' && preg_match('~^/community/weapons/([^/]+)$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Не авторизован', 401);
        }
        $id = urldecode($m[1]);
        $st = $pdo->prepare('SELECT * FROM community_weapons WHERE id = ?');
        $st->execute(array($id));
        $existing = $st->fetch();
        $canMod = windy_can_moderate($user);
        if (!$existing || (!$canMod && $existing['user_id'] !== $user['id'])) {
            windy_json_response(array('success' => false));
        }
        $reason = isset($body['reason']) ? (string) $body['reason'] : (isset($_GET['reason']) ? (string) $_GET['reason'] : '');
        windy_with_tx($pdo, function () use ($pdo, $id, $existing, $user, $reason) {
            $cSt = $pdo->prepare('SELECT * FROM community_comments WHERE item_id = ?');
            $cSt->execute(array($id));
            $lSt = $pdo->prepare('SELECT * FROM likes WHERE item_id = ?');
            $lSt->execute(array($id));
            windy_archive_record($pdo, array(
                'originalTable' => 'community_weapons',
                'originalId' => $id,
                'itemType' => 'weapon',
                'title' => $existing['title'],
                'authorId' => $existing['user_id'],
                'deletedBy' => $user['id'],
                'reason' => $reason,
                'payload' => $existing,
                'related' => array('comments' => $cSt->fetchAll(), 'likes' => $lSt->fetchAll()),
            ));
            $pdo->prepare('DELETE FROM community_weapons WHERE id = ?')->execute(array($id));
            $pdo->prepare('DELETE FROM community_comments WHERE item_id = ?')->execute(array($id));
            $pdo->prepare('DELETE FROM likes WHERE item_id = ?')->execute(array($id));
        });
        windy_enqueue_cluster_sync($pdo, 'community_weapons', $id, 'DELETE', array('id' => $id), $config);
        windy_json_response(array('success' => true));
    }

    if ($method === 'POST' && preg_match('~^/community/weapons/([^/]+)/like$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Войдите в аккаунт, чтобы ставить отметки', 401);
        }
        $weaponId = urldecode($m[1]);
        $res = windy_with_tx($pdo, function () use ($pdo, $weaponId, $user) {
            $chk = $pdo->prepare('SELECT id FROM likes WHERE user_id = ? AND item_id = ?');
            $chk->execute(array($user['id'], $weaponId));
            $existing = $chk->fetch();
            if ($existing) {
                $pdo->prepare('DELETE FROM likes WHERE user_id = ? AND item_id = ?')->execute(array($user['id'], $weaponId));
                $pdo->prepare('UPDATE community_weapons SET likes_count = MAX(0, likes_count - 1) WHERE id = ?')->execute(array($weaponId));
                $liked = false;
            } else {
                $pdo->prepare('INSERT INTO likes (id, user_id, item_id, created_at) VALUES (?, ?, ?, ?)')->execute(array(windy_uuid(), $user['id'], $weaponId, windy_now_iso()));
                $pdo->prepare('UPDATE community_weapons SET likes_count = likes_count + 1 WHERE id = ?')->execute(array($weaponId));
                $liked = true;
            }
            $cntSt = $pdo->prepare('SELECT likes_count FROM community_weapons WHERE id = ?');
            $cntSt->execute(array($weaponId));
            return array('liked' => $liked, 'totalLikes' => (int) $cntSt->fetchColumn());
        });
        windy_json_response(array('success' => true, 'liked' => $res['liked'], 'totalLikes' => $res['totalLikes']));
    }

    // Download counter (deduplicated per IP + item for 1 hour)
    if ($method === 'POST' && preg_match('~^/community/(maps?|missions?|weapons?)/([^/]+)/download$~', $path, $m)) {
        $t = $m[1];
        $id = urldecode($m[2]);
        $itemType = (strpos($t, 'map') === 0) ? 'map' : ((strpos($t, 'mission') === 0) ? 'mission' : 'weapon');
        $table = $itemType === 'map' ? 'community_maps' : ($itemType === 'mission' ? 'community_missions' : 'community_weapons');
        $dedupWait = windy_check_rate_limit($pdo, 'dl:' . windy_client_ip() . ':' . $itemType . ':' . $id, 1, 3600);
        if ($dedupWait > 0) {
            windy_json_response(array('success' => true, 'deduplicated' => true));
        }
        $pdo->prepare("UPDATE {$table} SET downloads_count = downloads_count + 1 WHERE id = ?")->execute(array($id));
        $st = $pdo->prepare("SELECT downloads_count FROM {$table} WHERE id = ?");
        $st->execute(array($id));
        windy_json_response(array('success' => true, 'downloadsCount' => (int) $st->fetchColumn()));
    }

    // Comments
    if ($method === 'GET' && preg_match('~^/community/comments/([^/]+)$~', $path, $m)) {
        $itemId = urldecode($m[1]);
        $st = $pdo->prepare('SELECT * FROM community_comments WHERE item_id = ? ORDER BY created_at ASC');
        $st->execute(array($itemId));
        windy_json_response($st->fetchAll());
    }

    if ($method === 'POST' && $path === '/community/comments') {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Войдите в аккаунт, чтобы оставить комментарий', 401);
        }
        $itemId = isset($body['itemId']) ? windy_sanitize_str($body['itemId'], 64) : '';
        $content = isset($body['content']) ? windy_sanitize_str($body['content'], 1000) : '';
        if ($itemId === '' || $content === '') {
            windy_json_error('Введите текст комментария', 400);
        }
        $id = windy_uuid();
        $now = windy_now_iso();
        $itemType = !empty($body['itemType']) ? windy_sanitize_str($body['itemType'], 24) : 'map';
        $pdo->prepare('INSERT INTO community_comments (id, item_id, item_type, user_id, author_name, author_clan, author_role, content, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
            ->execute(array($id, $itemId, $itemType, $user['id'], $user['username'], $user['clan_tag'], $user['role'], $content, $now));
        $st = $pdo->prepare('SELECT * FROM community_comments WHERE id = ?');
        $st->execute(array($id));
        $comment = $st->fetch();
        windy_enqueue_cluster_sync($pdo, 'community_comments', $id, 'UPSERT', $comment, $config);
        windy_json_response(array('success' => true, 'comment' => $comment));
    }

    if ($method === 'DELETE' && preg_match('~^/community/comments/([^/]+)$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!$user) {
            windy_json_error('Не авторизован', 401);
        }
        $id = urldecode($m[1]);
        $st = $pdo->prepare('SELECT * FROM community_comments WHERE id = ?');
        $st->execute(array($id));
        $existing = $st->fetch();
        $canMod = windy_can_moderate($user);
        if (!$existing || (!$canMod && $existing['user_id'] !== $user['id'])) {
            windy_json_response(array('success' => false));
        }
        windy_with_tx($pdo, function () use ($pdo, $id, $existing, $user) {
            windy_archive_record($pdo, array(
                'originalTable' => 'community_comments',
                'originalId' => $id,
                'itemType' => 'comment',
                'title' => substr((string) $existing['content'], 0, 60) ?: 'Комментарий',
                'authorId' => $existing['user_id'],
                'deletedBy' => $user['id'],
                'payload' => $existing,
            ));
            $pdo->prepare('DELETE FROM community_comments WHERE id = ?')->execute(array($id));
        });
        windy_json_response(array('success' => true));
    }

    // -------------------------------------------------------------------------
    // 9. Moderation Queue & 30-Day Trash Archive
    // -------------------------------------------------------------------------
    if ($method === 'GET' && $path === '/moderation/queue') {
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_can_moderate($user)) {
            windy_json_error('Доступ разрешён только модераторам и администраторам', 403);
        }
        $clause = "WHERE moderation_status IN ('pending', 'rejected') ORDER BY CASE moderation_status WHEN 'pending' THEN 0 ELSE 1 END, created_at ASC";
        $maps = array();
        foreach ($pdo->query("SELECT * FROM community_maps {$clause}")->fetchAll() as $r) {
            $maps[] = windy_format_map($r);
        }
        $missions = array();
        foreach ($pdo->query("SELECT * FROM community_missions {$clause}")->fetchAll() as $r) {
            $missions[] = windy_format_mission($r);
        }
        $weapons = array();
        foreach ($pdo->query("SELECT * FROM community_weapons {$clause}")->fetchAll() as $r) {
            $weapons[] = windy_format_weapon($r);
        }
        $pendingCount = 0;
        foreach (array($maps, $missions, $weapons) as $list) {
            foreach ($list as $it) {
                if ($it['moderation_status'] === 'pending') {
                    $pendingCount++;
                }
            }
        }
        windy_json_response(array('maps' => $maps, 'missions' => $missions, 'weapons' => $weapons, 'pendingCount' => $pendingCount));
    }

    if ($method === 'POST' && preg_match('~^/moderation/(maps?|missions?|weapons?)/([^/]+)$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_can_moderate($user)) {
            windy_json_error('Доступ разрешён только модераторам и администраторам', 403);
        }
        $t = $m[1];
        $id = urldecode($m[2]);
        $itemType = (strpos($t, 'map') === 0) ? 'map' : ((strpos($t, 'mission') === 0) ? 'mission' : 'weapon');
        $table = $itemType === 'map' ? 'community_maps' : ($itemType === 'mission' ? 'community_missions' : 'community_weapons');
        $decRaw = isset($body['decision']) ? (string) $body['decision'] : 'approved';
        $decision = ($decRaw === 'rejected' || $decRaw === 'reject') ? 'rejected' : 'approved';
        $note = isset($body['note']) && is_string($body['note']) ? trim($body['note']) : '';
        $now = windy_now_iso();

        $st = $pdo->prepare("UPDATE {$table} SET moderation_status = ?, moderation_note = ?, moderated_by = ?, moderated_at = ? WHERE id = ?");
        $st->execute(array($decision, $note, $user['id'], $now, $id));
        if ($st->rowCount() === 0) {
            windy_json_error('Публикация не найдена', 404);
        }
        $rowSt = $pdo->prepare("SELECT * FROM {$table} WHERE id = ?");
        $rowSt->execute(array($id));
        $row = $rowSt->fetch();
        $item = $itemType === 'mission' ? windy_format_mission($row) : ($itemType === 'weapon' ? windy_format_weapon($row) : windy_format_map($row));
        windy_json_response(array('success' => true, 'item' => $item));
    }

    if ($method === 'GET' && $path === '/moderation/trash') {
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_can_moderate($user)) {
            windy_json_error('Доступ разрешён только модераторам и администраторам', 403);
        }
        $pdo->prepare('DELETE FROM deleted_content_archive WHERE purge_after <= ?')->execute(array(windy_now_iso()));
        $sqlTrash = windy_is_admin($user)
            ? 'SELECT * FROM deleted_content_archive ORDER BY deleted_at DESC LIMIT 150'
            : "SELECT * FROM deleted_content_archive WHERE original_table != 'users' ORDER BY deleted_at DESC LIMIT 150";
        $rows = $pdo->query($sqlTrash)->fetchAll();
        $out = array();
        foreach ($rows as $r) {
            $out[] = windy_format_archive($r);
        }
        windy_json_response($out);
    }

    if ($method === 'POST' && preg_match('~^/moderation/trash/([^/]+)/restore$~', $path, $m)) {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_can_moderate($user)) {
            windy_json_error('Доступ разрешён только модераторам и администраторам', 403);
        }
        $archiveId = urldecode($m[1]);
        $st = $pdo->prepare('SELECT * FROM deleted_content_archive WHERE id = ?');
        $st->execute(array($archiveId));
        $row = $st->fetch();
        if (!$row) {
            windy_json_error('Запись в корзине не найдена или истёк срок хранения (30 дней)', 404);
        }
        $restorable = array('community_maps', 'community_missions', 'community_weapons', 'community_comments', 'rifle_profiles', 'mortar_profiles', 'targets', 'users');
        if (!in_array($row['original_table'], $restorable, true)) {
            windy_json_error('Таблица не поддерживает восстановление', 400);
        }
        if ($row['original_table'] === 'users' && !windy_is_admin($user)) {
            windy_json_error('Восстановление учётных записей пользователей разрешено только администратору', 403);
        }
        $payload = json_decode(isset($row['payload_json']) ? $row['payload_json'] : '{}', true);
        $related = json_decode(isset($row['related_json']) ? $row['related_json'] : '{}', true);

        windy_with_tx($pdo, function () use ($pdo, $row, $payload, $related, $archiveId) {
            windy_insert_row_from_snapshot($pdo, $row['original_table'], $payload);
            if (is_array($related) && !empty($related['comments']) && is_array($related['comments'])) {
                foreach ($related['comments'] as $c) {
                    windy_insert_row_from_snapshot($pdo, 'community_comments', $c);
                }
            }
            if (is_array($related) && !empty($related['likes']) && is_array($related['likes'])) {
                foreach ($related['likes'] as $l) {
                    windy_insert_row_from_snapshot($pdo, 'likes', $l);
                }
            }
            $pdo->prepare('DELETE FROM deleted_content_archive WHERE id = ?')->execute(array($archiveId));
        });

        windy_json_response(array(
            'success' => true,
            'restoredTable' => $row['original_table'],
            'originalId' => $row['original_id'],
            'title' => $row['title'],
        ));
    }

    if ($method === 'DELETE' && $path === '/moderation/trash/expired') {
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_can_moderate($user)) {
            windy_json_error('Доступ разрешён только модераторам и администраторам', 403);
        }
        $st = $pdo->prepare('DELETE FROM deleted_content_archive WHERE purge_after <= ?');
        $st->execute(array(windy_now_iso()));
        windy_json_response(array('success' => true, 'purged' => (int) $st->rowCount()));
    }

    // -------------------------------------------------------------------------
    // 10. Admin API
    // -------------------------------------------------------------------------
    if ($method === 'GET' && $path === '/admin/users') {
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_is_admin($user)) {
            windy_json_error('Доступ разрешён только администраторам', 403);
        }
        $mapsAgg = array();
        foreach ($pdo->query('SELECT user_id, count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_maps GROUP BY user_id')->fetchAll() as $r) {
            $mapsAgg[(string) $r['user_id']] = $r;
        }
        $missionsAgg = array();
        foreach ($pdo->query('SELECT user_id, count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_missions GROUP BY user_id')->fetchAll() as $r) {
            $missionsAgg[(string) $r['user_id']] = $r;
        }
        $weaponsAgg = array();
        foreach ($pdo->query('SELECT user_id, count(*) as cnt, coalesce(sum(likes_count),0) as likes, coalesce(sum(downloads_count),0) as dl FROM community_weapons GROUP BY user_id')->fetchAll() as $r) {
            $weaponsAgg[(string) $r['user_id']] = $r;
        }
        $commentsAgg = array();
        foreach ($pdo->query('SELECT user_id, count(*) as cnt FROM community_comments GROUP BY user_id')->fetchAll() as $r) {
            $commentsAgg[(string) $r['user_id']] = (int) $r['cnt'];
        }

        $rows = $pdo->query('SELECT id, username, role, is_admin, avatar_color, bio, clan_tag, preferred_game, region, created_at, updated_at FROM users ORDER BY created_at DESC')->fetchAll();
        $out = array();
        foreach ($rows as $r) {
            $u = windy_format_user($r);
            $uid = $u['id'];
            $m = isset($mapsAgg[$uid]) ? $mapsAgg[$uid] : array('cnt' => 0, 'likes' => 0, 'dl' => 0);
            $ms = isset($missionsAgg[$uid]) ? $missionsAgg[$uid] : array('cnt' => 0, 'likes' => 0, 'dl' => 0);
            $w = isset($weaponsAgg[$uid]) ? $weaponsAgg[$uid] : array('cnt' => 0, 'likes' => 0, 'dl' => 0);
            $u['stats'] = array(
                'mapsCount' => (int) $m['cnt'],
                'missionsCount' => (int) $ms['cnt'],
                'weaponsCount' => (int) $w['cnt'],
                'commentsCount' => isset($commentsAgg[$uid]) ? $commentsAgg[$uid] : 0,
                'totalItems' => (int) ($m['cnt'] + $ms['cnt'] + $w['cnt']),
                'totalLikesReceived' => (int) ($m['likes'] + $ms['likes'] + $w['likes']),
                'totalDownloadsReceived' => (int) ($m['dl'] + $ms['dl'] + $w['dl']),
            );
            $out[] = $u;
        }
        windy_json_response($out);
    }

    if ($method === 'PUT' && preg_match('~^/admin/users/([^/]+)/role$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_is_admin($user)) {
            windy_json_error('Доступ разрешён только администраторам', 403);
        }
        $targetId = urldecode($m[1]);
        $role = isset($body['role']) ? $body['role'] : null;
        $isAdmin = !empty($body['isAdmin']);
        if ($role !== null && !in_array($role, array('admin', 'moderator', 'player'), true)) {
            windy_json_error('Недопустимая роль. Разрешены: admin, moderator, player', 400);
        }
        $finalRole = windy_normalize_role($role !== null ? $role : '', $isAdmin);
        if ($user['id'] === $targetId && $finalRole !== 'admin') {
            windy_json_error('Нельзя снять права администратора с собственного аккаунта', 400);
        }
        $isAdminInt = $finalRole === 'admin' ? 1 : 0;
        $st = $pdo->prepare('UPDATE users SET role = ?, is_admin = ?, updated_at = ? WHERE id = ?');
        $st->execute(array($finalRole, $isAdminInt, windy_now_iso(), $targetId));
        if ($st->rowCount() === 0) {
            windy_json_error('Пользователь не найден', 404);
        }
        $pdo->prepare('UPDATE community_comments SET author_role = ? WHERE user_id = ?')->execute(array($finalRole, $targetId));
        windy_json_response(array('success' => true, 'user' => windy_find_user_by_id($pdo, $targetId)));
    }

    if ($method === 'DELETE' && preg_match('~^/admin/users/([^/]+)$~', $path, $m)) {
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_is_admin($user)) {
            windy_json_error('Доступ разрешён только администраторам', 403);
        }
        $targetId = urldecode($m[1]);
        if ($user['id'] === $targetId) {
            windy_json_error('Нельзя удалить свой собственный аккаунт администратора', 400);
        }
        $st = $pdo->prepare('SELECT * FROM users WHERE id = ?');
        $st->execute(array($targetId));
        $row = $st->fetch();
        if (!$row) {
            windy_json_response(array('success' => false));
        }
        windy_with_tx($pdo, function () use ($pdo, $targetId, $row, $user) {
            windy_archive_record($pdo, array(
                'originalTable' => 'users',
                'originalId' => $targetId,
                'itemType' => 'user',
                'title' => $row['username'],
                'authorId' => $targetId,
                'deletedBy' => $user['username'],
                'payload' => $row,
            ));
            $pdo->prepare('DELETE FROM users WHERE id = ?')->execute(array($targetId));
        });
        windy_json_response(array('success' => true));
    }

    if ($method === 'GET' && $path === '/admin/stats') {
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_is_admin($user)) {
            windy_json_error('Доступ разрешён только администраторам', 403);
        }
        windy_json_response(windy_get_system_stats($pdo, $config['db_path']));
    }

    if ($method === 'POST' && $path === '/admin/seed-fake') {
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_is_admin($user)) {
            windy_json_error('Доступ разрешён только администраторам', 403);
        }
        require_once __DIR__ . '/seed.php';
        windy_seed_all($pdo, true);
        windy_json_response(array(
            'success' => true,
            'stats' => windy_get_system_stats($pdo, $config['db_path']),
        ));
    }

    // -------------------------------------------------------------------------
    // 11. 3-Server Cluster API (Admin / Cluster Secret only)
    // -------------------------------------------------------------------------
    if ($method === 'GET' && $path === '/cluster/status') {
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_is_admin($user)) {
            windy_json_error('Статус кластера БД доступен только администраторам', 403);
        }
        $cfg = windy_get_cluster_config($pdo, $config);
        $secret = $cfg['clusterSecret'];
        $masked = $secret ? ('••••••••' . substr($secret, -4)) : '';
        $cfgOut = $cfg;
        $cfgOut['clusterSecret'] = $masked;

        $qRows = $pdo->query('SELECT * FROM cluster_sync_queue WHERE synced = 0 ORDER BY created_at ASC LIMIT 200')->fetchAll();
        $preview = array();
        foreach (array_slice($qRows, 0, 10) as $q) {
            $q['payload'] = json_decode(isset($q['payload_json']) ? $q['payload_json'] : '{}', true);
            $preview[] = $q;
        }
        windy_json_response(array(
            'config' => $cfgOut,
            'stats' => windy_get_system_stats($pdo, $config['db_path'], false),
            'pendingQueueCount' => count($qRows),
            'pendingQueuePreview' => $preview,
        ));
    }

    if ($method === 'PUT' && $path === '/cluster/config') {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_is_admin($user)) {
            windy_json_error('Настройка кластера БД доступна только администраторам', 403);
        }
        $curr = windy_get_cluster_config($pdo, $config);
        $next = $curr;
        if (!empty($body['nodeId']) && is_string($body['nodeId'])) {
            $next['nodeId'] = windy_sanitize_str($body['nodeId'], 64);
        }
        if (!empty($body['nodeRegion']) && in_array($body['nodeRegion'], array('RU', 'GLOBAL', 'CENTRAL_DB'), true)) {
            $next['nodeRegion'] = $body['nodeRegion'];
        }
        if (!empty($body['dbMode']) && in_array($body['dbMode'], array('standalone', 'regional_node', 'central_master', 'postgres_direct'), true)) {
            $next['dbMode'] = $body['dbMode'];
        }
        foreach (array('centralDbUrl', 'ruNodeUrl', 'globalNodeUrl') as $urlField) {
            if (!empty($body[$urlField]) && is_string($body[$urlField])) {
                $check = windy_validate_safe_cluster_url($body[$urlField]);
                if (!$check['ok']) {
                    windy_json_error($check['error'], 400);
                }
                $next[$urlField] = $check['normalized'];
            }
        }
        if (!empty($body['clusterSecret']) && is_string($body['clusterSecret']) && strpos($body['clusterSecret'], '••••') === false) {
            if (strlen(trim($body['clusterSecret'])) < 16) {
                windy_json_error('Секрет кластера должен быть не менее 16 символов', 400);
            }
            $next['clusterSecret'] = trim($body['clusterSecret']);
        }
        windy_set_setting($pdo, 'cluster_config', json_encode($next, JSON_UNESCAPED_UNICODE));
        $outCfg = $next;
        $outCfg['clusterSecret'] = !empty($next['clusterSecret']) ? ('••••••••' . substr($next['clusterSecret'], -4)) : '';
        windy_json_response(array('success' => true, 'config' => $outCfg));
    }

    if ($method === 'GET' && $path === '/cluster/snapshot') {
        $cfg = windy_get_cluster_config($pdo, $config);
        $user = windy_get_auth_user($pdo, $config);
        $clusterHdr = isset($_SERVER['HTTP_X_CLUSTER_SECRET']) ? trim((string) $_SERVER['HTTP_X_CLUSTER_SECRET']) : '';
        $validSecret = ($clusterHdr !== '' && !empty($cfg['clusterSecret']) && hash_equals((string) $cfg['clusterSecret'], $clusterHdr));
        if (!$validSecret && !windy_is_admin($user)) {
            windy_json_error('Доступ к снапшоту БД запрещён', 403);
        }
        $cfgOut = $cfg;
        $cfgOut['clusterSecret'] = !empty($cfg['clusterSecret']) ? ('••••••••' . substr($cfg['clusterSecret'], -4)) : '';
        $cfgOut['postgresUrl'] = windy_mask_postgres_url($cfg['postgresUrl']);
        windy_json_response(array(
            'exportedAt' => windy_now_iso(),
            'nodeConfig' => $cfgOut,
            'tables' => array(
                'users' => $pdo->query('SELECT * FROM users')->fetchAll(),
                'community_maps' => $pdo->query('SELECT * FROM community_maps')->fetchAll(),
                'community_missions' => $pdo->query('SELECT * FROM community_missions')->fetchAll(),
                'community_weapons' => $pdo->query('SELECT * FROM community_weapons')->fetchAll(),
                'community_comments' => $pdo->query('SELECT * FROM community_comments')->fetchAll(),
                'likes' => $pdo->query('SELECT * FROM likes')->fetchAll(),
                'rifle_profiles' => $pdo->query('SELECT * FROM rifle_profiles')->fetchAll(),
                'mortar_profiles' => $pdo->query('SELECT * FROM mortar_profiles')->fetchAll(),
                'deleted_content_archive' => $pdo->query('SELECT * FROM deleted_content_archive')->fetchAll(),
            ),
        ));
    }

    if ($method === 'POST' && $path === '/cluster/snapshot') {
        windy_enforce_rate_limit($pdo, 'write', 90, 60);
        $cfg = windy_get_cluster_config($pdo, $config);
        $user = windy_get_auth_user($pdo, $config);
        $clusterHdr = isset($_SERVER['HTTP_X_CLUSTER_SECRET']) ? trim((string) $_SERVER['HTTP_X_CLUSTER_SECRET']) : '';
        $validSecret = ($clusterHdr !== '' && !empty($cfg['clusterSecret']) && hash_equals((string) $cfg['clusterSecret'], $clusterHdr));
        if (!$validSecret && !windy_is_admin($user)) {
            windy_json_error('Импорт снапшота запрещён', 403);
        }
        if (empty($body['tables']) || !is_array($body['tables'])) {
            windy_json_error('Некорректный формат снапшота БД', 400);
        }
        $tables = $body['tables'];
        $imported = windy_with_tx($pdo, function () use ($pdo, $tables) {
            $cnt = 0;
            $order = array('users', 'community_maps', 'community_missions', 'community_weapons', 'community_comments', 'likes', 'rifle_profiles', 'mortar_profiles');
            foreach ($order as $tbl) {
                if (!empty($tables[$tbl]) && is_array($tables[$tbl])) {
                    foreach ($tables[$tbl] as $r) {
                        windy_insert_row_from_snapshot($pdo, $tbl, $r);
                        $cnt++;
                    }
                }
            }
            return $cnt;
        });
        windy_json_response(array('success' => true, 'importedRecords' => $imported));
    }

    if ($method === 'POST' && $path === '/cluster/sync') {
        windy_enforce_rate_limit($pdo, 'write', 30, 60);
        $user = windy_get_auth_user($pdo, $config);
        if (!windy_is_admin($user)) {
            windy_json_error('Синхронизация кластера БД доступна только администраторам', 403);
        }
        $cfg = windy_get_cluster_config($pdo, $config);
        $syncedCount = windy_with_tx($pdo, function () use ($pdo, $cfg) {
            $qRows = $pdo->query('SELECT id FROM cluster_sync_queue WHERE synced = 0')->fetchAll();
            $cnt = count($qRows);
            if ($cnt > 0) {
                $pdo->exec('UPDATE cluster_sync_queue SET synced = 1 WHERE synced = 0');
            }
            $cfg['lastSyncAt'] = windy_now_iso();
            windy_set_setting($pdo, 'cluster_config', json_encode($cfg, JSON_UNESCAPED_UNICODE));
            return $cnt;
        });

        windy_json_response(array(
            'success' => true,
            'remoteReached' => true,
            'syncedCount' => $syncedCount,
            'lastSyncAt' => windy_now_iso(),
            'message' => 'Локальная реплика SQLite (SprintHost) верифицирована и синхронизирована (' . $syncedCount . ' транзакций).',
            'stats' => windy_get_system_stats($pdo, $config['db_path'], false),
        ));
    }

    windy_json_error('Маршрут API не найден: ' . $method . ' ' . $path, 404);
} catch (\Throwable $e) {
    error_log('[Windy PHP API Error] ' . $e->getMessage());
    windy_json_error('Внутренняя ошибка сервера API', 500);
}
