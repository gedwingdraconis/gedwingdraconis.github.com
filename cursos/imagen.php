<?php
declare(strict_types=1);

/**
 * Sirve una imagen de certificado solo si la firma es válida, no ha expirado
 * y la petición proviene del mismo sitio como imagen.
 */

$privateRoot = '/var/www/certificados_privados';
$secretPath = $privateRoot . '/.secret';

$fail = static function (int $code): void {
    http_response_code($code);
    header('Content-Type: text/plain; charset=utf-8');
    echo $code === 403 ? 'Acceso denegado' : 'No encontrado';
    exit;
};

if (!is_file($secretPath)) {
    $fail(404);
}

$secret = trim((string) file_get_contents($secretPath));
$file = isset($_GET['f']) ? (string) $_GET['f'] : '';
$kind = isset($_GET['k']) ? (string) $_GET['k'] : '';
$exp = isset($_GET['exp']) ? (int) $_GET['exp'] : 0;
$sig = isset($_GET['sig']) ? (string) $_GET['sig'] : '';

if ($file === '' || $sig === '' || $exp < time() || !in_array($kind, ['preview', 'thumb'], true)) {
    $fail(403);
}

if (basename($file) !== $file || !preg_match('/^[A-Za-z0-9._-]+$/', $file)) {
    $fail(403);
}

$expected = hash_hmac('sha256', $file . '|' . $kind . '|' . $exp, $secret);
if (!hash_equals($expected, $sig)) {
    $fail(403);
}

$host = (string) ($_SERVER['HTTP_HOST'] ?? '');
$referer = (string) ($_SERVER['HTTP_REFERER'] ?? '');
$dest = (string) ($_SERVER['HTTP_SEC_FETCH_DEST'] ?? '');

if ($referer === '' || $dest !== 'image') {
    $fail(403);
}

$refHost = parse_url($referer, PHP_URL_HOST);
$refPort = parse_url($referer, PHP_URL_PORT);
$selfHost = parse_url('http://' . $host, PHP_URL_HOST);
$selfPort = parse_url('http://' . $host, PHP_URL_PORT);

if ($refHost !== $selfHost || (string) $refPort !== (string) $selfPort) {
    $fail(403);
}

$dir = $privateRoot . DIRECTORY_SEPARATOR . ($kind === 'thumb' ? 'thumbs' : 'previews');
$realDir = realpath($dir);
$path = realpath($dir . DIRECTORY_SEPARATOR . $file);

if (
    $realDir === false
    || $path === false
    || !is_file($path)
    || strpos($path, $realDir . DIRECTORY_SEPARATOR) !== 0
) {
    $fail(404);
}

header('Content-Type: image/jpeg');
header('Content-Length: ' . (string) filesize($path));
header('Content-Disposition: inline; filename="certificado.jpg"');
header('Cache-Control: no-store, max-age=0, must-revalidate');
header('Pragma: no-cache');
header('X-Content-Type-Options: nosniff');

readfile($path);
