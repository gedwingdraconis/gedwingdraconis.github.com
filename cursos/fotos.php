<?php
declare(strict_types=1);

/**
 * Devuelve el listado de certificados con URLs firmadas y temporales.
 * Las imágenes viven fuera del sitio público; nunca se exponen sus rutas reales.
 */

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store, max-age=0');

$host = (string) ($_SERVER['HTTP_HOST'] ?? '');
$referer = (string) ($_SERVER['HTTP_REFERER'] ?? '');
$dest = (string) ($_SERVER['HTTP_SEC_FETCH_DEST'] ?? '');

if ($referer === '' || $dest !== 'empty') {
    http_response_code(403);
    echo '[]';
    exit;
}

$refHost = parse_url($referer, PHP_URL_HOST);
$refPort = parse_url($referer, PHP_URL_PORT);
$selfHost = parse_url('http://' . $host, PHP_URL_HOST);
$selfPort = parse_url('http://' . $host, PHP_URL_PORT);

if ($refHost !== $selfHost || (string) $refPort !== (string) $selfPort) {
    http_response_code(403);
    echo '[]';
    exit;
}

$privateRoot = '/var/www/certificados_privados';
$manifestPath = $privateRoot . '/manifest.json';
$secretPath = $privateRoot . '/.secret';

if (!is_file($manifestPath) || !is_file($secretPath)) {
    echo '[]';
    exit;
}

$secret = trim((string) file_get_contents($secretPath));
$data = json_decode((string) file_get_contents($manifestPath), true);

if (!is_array($data) || $secret === '') {
    echo '[]';
    exit;
}

$ttl = 21600; // 6 horas
$exp = time() + $ttl;

$sign = static function (string $file, string $kind, int $exp, string $secret): string {
    return hash_hmac('sha256', $file . '|' . $kind . '|' . $exp, $secret);
};

$makeUrl = static function (string $file, string $kind, int $exp, string $secret, callable $sign): string {
    $sig = $sign($file, $kind, $exp, $secret);
    return 'cursos/imagen.php?f=' . rawurlencode($file) . '&k=' . $kind . '&exp=' . $exp . '&sig=' . $sig;
};

$result = [];

foreach ($data as $institution) {
    $files = [];
    foreach (($institution['files'] ?? []) as $file) {
        $preview = (string) ($file['preview'] ?? '');
        $thumb = (string) ($file['thumb'] ?? '');
        if ($preview === '' || $thumb === '') {
            continue;
        }
        $files[] = [
            'fileName' => (string) ($file['fileName'] ?? ''),
            'title' => (string) ($file['title'] ?? $file['fileName'] ?? ''),
            'type' => 'image/jpeg',
            'url' => $makeUrl($preview, 'preview', $exp, $secret, $sign),
            'thumb' => $makeUrl($thumb, 'thumb', $exp, $secret, $sign),
        ];
    }
    if ($files) {
        $result[] = [
            'institution' => (string) ($institution['institution'] ?? ''),
            'files' => $files,
        ];
    }
}

echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
