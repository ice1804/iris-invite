# Build single-file index.php with gzip+base64 page body.
$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
$htmlPath = Join-Path $Root "index.html"
$outPath = Join-Path $Root "index.php"
$html = [System.IO.File]::ReadAllBytes($htmlPath)
if ($html.Length -lt 1000) { throw "index.html too small" }

$ms = New-Object System.IO.MemoryStream
$gz = New-Object System.IO.Compression.GZipStream($ms, [System.IO.Compression.CompressionLevel]::Optimal)
$gz.Write($html, 0, $html.Length)
$gz.Close()
$b64 = [Convert]::ToBase64String($ms.ToArray())
$ms.Close()

$chunks = New-Object System.Collections.Generic.List[string]
for ($i = 0; $i -lt $b64.Length; $i += 120) {
  $len = [Math]::Min(120, $b64.Length - $i)
  [void]$chunks.Add('  "' + $b64.Substring($i, $len) + '"')
}
$payload = [string]::Join(" ." + [Environment]::NewLine, $chunks)

$sb = New-Object System.Text.StringBuilder
[void]$sb.AppendLine('<?php')
[void]$sb.AppendLine('declare(strict_types=1);')
[void]$sb.AppendLine('header("Content-Type: text/html; charset=utf-8");')
[void]$sb.AppendLine('header("Cache-Control: no-store");')
[void]$sb.AppendLine('')
[void]$sb.AppendLine('$b64 =')
[void]$sb.AppendLine($payload + ';')
[void]$sb.AppendLine('')
[void]$sb.AppendLine('$raw = base64_decode($b64, true);')
[void]$sb.AppendLine('$html = (is_string($raw) && $raw !== "" && function_exists("gzdecode")) ? gzdecode($raw) : false;')
[void]$sb.AppendLine('if (!is_string($html) || strlen($html) < 1000) {')
[void]$sb.AppendLine('  http_response_code(500);')
[void]$sb.AppendLine('  echo "<!doctype html><meta charset=\"utf-8\"><p>Invite unavailable.</p>";')
[void]$sb.AppendLine('  exit;')
[void]$sb.AppendLine('}')
[void]$sb.AppendLine('')
[void]$sb.AppendLine('$path = __DIR__ . DIRECTORY_SEPARATOR . "index.html";')
[void]$sb.AppendLine('$cur = is_file($path) ? (string)@file_get_contents($path) : "";')
[void]$sb.AppendLine('if (strlen($cur) < 1000) {')
[void]$sb.AppendLine('  @file_put_contents($path, $html, LOCK_EX);')
[void]$sb.AppendLine('}')
[void]$sb.AppendLine('')
[void]$sb.AppendLine('$gzPath = __DIR__ . DIRECTORY_SEPARATOR . "iris.page.gz";')
[void]$sb.AppendLine('if ((!is_file($gzPath) || filesize($gzPath) < 100) && function_exists("gzencode")) {')
[void]$sb.AppendLine('  $enc = gzencode($html, 9);')
[void]$sb.AppendLine('  if (is_string($enc)) { @file_put_contents($gzPath, $enc, LOCK_EX); }')
[void]$sb.AppendLine('}')
[void]$sb.AppendLine('')
[void]$sb.AppendLine('echo $html;')

[System.IO.File]::WriteAllText($outPath, $sb.ToString(), [System.Text.UTF8Encoding]::new($false))
Write-Host "Wrote $outPath ($((Get-Item $outPath).Length) bytes)"

$htmlText = [System.IO.File]::ReadAllText($htmlPath, [System.Text.UTF8Encoding]::new($false))
if ($htmlText -notmatch 'id="lang-switch"') { throw "index.html missing language switcher" }
if ($htmlText.Contains("<base ")) { throw "root index.html must not include a base tag" }
$langHtml = $htmlText.Replace('<meta charset="utf-8">', "<meta charset=`"utf-8`">`n  <base href=`"../`">")
foreach ($code in @("lo", "zh", "en")) {
  $dir = Join-Path $Root $code
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  $dest = Join-Path $dir "index.html"
  [System.IO.File]::WriteAllText($dest, $langHtml, [System.Text.UTF8Encoding]::new($false))
  Write-Host "Wrote $dest"
}
