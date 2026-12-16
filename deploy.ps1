# Professional deploy: build embedded PHP, FTP with size verify via curl.
$ErrorActionPreference = "Stop"
$LocalRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$User = $env:FTP_USER
$Pass = $env:FTP_PASS
$Netrc = Join-Path $LocalRoot ".netrc"

if ([string]::IsNullOrWhiteSpace($User) -or [string]::IsNullOrWhiteSpace($Pass)) {
  if (-not (Test-Path $Netrc)) {
    throw "Missing FTP_USER / FTP_PASS env vars (or local .netrc). KeepAlive workflow uses GitHub secrets."
  }
  Write-Host "Using local .netrc for FTP auth"
} else {
  # Prefer env; write ephemeral netrc so curl never needs password on argv long-term
  $netrcBody = @"
machine ftpupload.net
login $User
password $Pass
"@
  [System.IO.File]::WriteAllText($Netrc, $netrcBody, [System.Text.UTF8Encoding]::new($false))
}

& (Join-Path $LocalRoot "build-embedded.ps1")

# Refresh gzip sidecar from index.html
$indexBytes = [System.IO.File]::ReadAllBytes((Join-Path $LocalRoot "index.html"))
$gzPath = Join-Path $LocalRoot "iris.page.gz"
$out = [System.IO.File]::Create($gzPath)
$gzip = New-Object System.IO.Compression.GZipStream($out, [System.IO.Compression.CompressionLevel]::Optimal)
$gzip.Write($indexBytes, 0, $indexBytes.Length)
$gzip.Close(); $out.Close()
Copy-Item -Force (Join-Path $LocalRoot "index.html") (Join-Path $LocalRoot "iris.backup")

function Send-FtpCurl([string]$Local, [string]$RemoteRel) {
  $bytes = [System.IO.File]::ReadAllBytes($Local)
  if ($bytes.Length -lt 1) { throw "REFUSE empty local file: $Local" }
  $url = "ftp://ftpupload.net/htdocs/$RemoteRel"
  & curl.exe -sS --ftp-pasv --connect-timeout 30 --max-time 180 --netrc-file $Netrc -T $Local $url
  if ($LASTEXITCODE -ne 0) {
    Write-Host "PASV failed for $RemoteRel, trying PORT..."
    & curl.exe -sS --ftp-port "-" --connect-timeout 30 --max-time 180 --netrc-file $Netrc -T $Local $url
  }
  if ($LASTEXITCODE -ne 0) { throw "curl upload failed: $RemoteRel (exit $LASTEXITCODE)" }

  # Verify size via FtpWebRequest SIZE
  $sizeUrl = $url
  $nc = Get-Content $Netrc
  $u = ($nc | Where-Object { $_ -match '^\s*login\s+(\S+)' } | ForEach-Object { if ($_ -match 'login\s+(\S+)') { $Matches[1] } }) | Select-Object -First 1
  $p = ($nc | Where-Object { $_ -match '^\s*password\s+(\S+)' } | ForEach-Object { if ($_ -match 'password\s+(\S+)') { $Matches[1] } }) | Select-Object -First 1
  Start-Sleep -Milliseconds 400
  $req = [System.Net.FtpWebRequest]::Create([Uri]$sizeUrl)
  $req.Method = [System.Net.WebRequestMethods+Ftp]::GetFileSize
  $req.Credentials = New-Object System.Net.NetworkCredential($u, $p)
  $req.UsePassive = $true
  $req.KeepAlive = $false
  $resp = $req.GetResponse()
  $remoteSize = $resp.ContentLength
  $resp.Close()
  if ($remoteSize -ne $bytes.Length) {
    throw "VERIFY FAIL $RemoteRel`: local=$($bytes.Length) remote=$remoteSize"
  }
  Write-Host "OK $RemoteRel ($remoteSize bytes)"
}

# ensure api/ and language directories exist
& curl.exe -sS --ftp-pasv --netrc-file $Netrc -Q "MKD api" "ftp://ftpupload.net/htdocs/" 2>$null | Out-Null
foreach ($dir in @("lo", "zh", "en", "fonts")) {
  & curl.exe -sS --ftp-pasv --netrc-file $Netrc -Q "MKD $dir" "ftp://ftpupload.net/htdocs/" 2>$null | Out-Null
}

$files = @(
  @{ L = "index.php"; R = "index.php" },
  @{ L = "index.html"; R = "index.html" },
  @{ L = "iris.page.gz"; R = "iris.page.gz" },
  @{ L = "iris.backup"; R = "iris.backup" },
  @{ L = ".htaccess"; R = ".htaccess" },
  @{ L = "api\wishes.php"; R = "api/wishes.php" },
  @{ L = "lo\index.html"; R = "lo/index.html" },
  @{ L = "zh\index.html"; R = "zh/index.html" },
  @{ L = "en\index.html"; R = "en/index.html" },
  @{ L = "images\iris-video-poster.jpg"; R = "images/iris-video-poster.jpg" },
  @{ L = "images\gift-qr.png"; R = "images/gift-qr.png" },
  @{ L = "images\Baby Shark Dance.mp3"; R = "images/Baby Shark Dance.mp3" },
  @{ L = "images\WhatsApp Image 2026-12-11 at 11.16.19.jpeg"; R = "images/WhatsApp Image 2026-12-11 at 11.16.19.jpeg" },
  @{ L = "images\WhatsApp Image 2026-12-11 at 11.16.18 (2).jpeg"; R = "images/WhatsApp Image 2026-12-11 at 11.16.18 (2).jpeg" },
  @{ L = "images\WhatsApp Image 2026-12-11 at 11.16.18.jpeg"; R = "images/WhatsApp Image 2026-12-11 at 11.16.18.jpeg" },
  @{ L = "fonts\noto-sans-lao-looped-lao.woff2"; R = "fonts/noto-sans-lao-looped-lao.woff2" },
  @{ L = "fonts\noto-sans-lao-looped-latin.woff2"; R = "fonts/noto-sans-lao-looped-latin.woff2" },
  @{ L = "fonts\noto-sans-sc.woff2"; R = "fonts/noto-sans-sc.woff2" },
  @{ L = "fonts\noto-sans-sc-switch-700.woff2"; R = "fonts/noto-sans-sc-switch-700.woff2" },
  @{ L = "fonts\nunito-latin.woff2"; R = "fonts/nunito-latin.woff2" },
  @{ L = "fonts\cormorant-garamond-latin.woff2"; R = "fonts/cormorant-garamond-latin.woff2" },
  @{ L = "fonts\great-vibes-latin.woff2"; R = "fonts/great-vibes-latin.woff2" }
)
foreach ($f in $files) {
  Send-FtpCurl (Join-Path $LocalRoot $f.L) $f.R
}
Write-Host "Deploy complete."
