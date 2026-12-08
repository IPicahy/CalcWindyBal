<?php
if (!defined('WINDY_API_ENTRY')) {
    http_response_code(403);
    exit;
}

$dataDir = __DIR__ . '/data';
if (!is_dir($dataDir)) {
    @mkdir($dataDir, 0755, true);
}

$secretsFile = $dataDir . '/.secrets.php';
$secrets = array();
if (is_file($secretsFile)) {
    $loaded = @include $secretsFile;
    if (is_array($loaded)) {
        $secrets = $loaded;
    }
}

$envSession = getenv('WINDY_SESSION_SECRET') ?: (isset($_ENV['WINDY_SESSION_SECRET']) ? $_ENV['WINDY_SESSION_SECRET'] : '');
$envCluster = getenv('WINDY_CLUSTER_SECRET') ?: (isset($_ENV['WINDY_CLUSTER_SECRET']) ? $_ENV['WINDY_CLUSTER_SECRET'] : '');

$sessionSecret = (is_string($envSession) && strlen($envSession) >= 32)
    ? $envSession
    : (!empty($secrets['session_secret']) ? (string) $secrets['session_secret'] : '');
$clusterSecret = (is_string($envCluster) && strlen($envCluster) >= 32)
    ? $envCluster
    : (!empty($secrets['cluster_secret']) ? (string) $secrets['cluster_secret'] : '');

$dirty = false;
if ($sessionSecret === '') {
    $sessionSecret = bin2hex(random_bytes(32));
    $secrets['session_secret'] = $sessionSecret;
    $dirty = true;
}
if ($clusterSecret === '') {
    $clusterSecret = bin2hex(random_bytes(32));
    $secrets['cluster_secret'] = $clusterSecret;
    $dirty = true;
}

if ($dirty && (empty($envSession) || empty($envCluster))) {
    $phpBody = "<?php\nif (!defined('WINDY_API_ENTRY')) { http_response_code(403); exit; }\nreturn " . var_export($secrets, true) . ";\n";
    $tmp = $secretsFile . '.tmp.' . bin2hex(random_bytes(4));
    if (@file_put_contents($tmp, $phpBody, LOCK_EX) !== false) {
        @chmod($tmp, 0600);
        @rename($tmp, $secretsFile);
    }
}

return array(
    'db_path' => $dataDir . '/windy_calc.db',
    'session_secret' => $sessionSecret,
    'cluster_secret' => $clusterSecret,
    'node_id' => getenv('WINDY_NODE_ID') ?: 'RU-SPRINTHOST-01',
    'node_region' => getenv('WINDY_NODE_REGION') ?: 'RU',
);
