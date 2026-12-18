<?php
// Al Wahab Frozen — update proxy (backup for when GitHub is slow, blocked or rate-limited on your network).
// Upload to any PHP host (e.g. Hostinger: public_html/alwahab/update.php), then in the app:
// More → Settings → Update server → https://yourdomain.com/alwahab/update.php
header('Access-Control-Allow-Origin: *');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

$repo  = 'dotwaseem/alwahab';
$cache = __DIR__ . '/latest-cache.json';   // last good answer, reused for 10 minutes and if GitHub is down
$sources = [
  "https://raw.githubusercontent.com/$repo/update/latest.json",
  "https://gh-proxy.com/https://raw.githubusercontent.com/$repo/update/latest.json",
  "https://api.github.com/repos/$repo/releases/latest",
];

if (is_file($cache) && time() - filemtime($cache) < 600) { readfile($cache); exit; }

foreach ($sources as $url) {
  $ch = curl_init($url);
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_FOLLOWLOCATION => true, CURLOPT_TIMEOUT => 15,
    CURLOPT_USERAGENT => 'alwahab-update-proxy', CURLOPT_HTTPHEADER => ['Accept: application/json']]);
  $body = curl_exec($ch);
  $code = curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  if ($code === 200 && json_decode($body) !== null) { file_put_contents($cache, $body); echo $body; exit; }
}

if (is_file($cache)) { readfile($cache); exit; }   // GitHub unreachable: serve the last known version
http_response_code(502);
echo json_encode(['error' => 'GitHub could not be reached']);
