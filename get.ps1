# Balu - Daludi installer for Windows 10 and 11 (stock Windows PowerShell 5.1 and the built-in curl.exe), from the
# releases of analistasistemas-bit/balu-daludi.
#
#   curl.exe -fsSL -o get.ps1 https://raw.githubusercontent.com/analistasistemas-bit/balu-daludi/main/get.ps1
#   notepad get.ps1      # read it first
#   powershell -NoProfile -ExecutionPolicy Bypass -File .\get.ps1
#
# It finds the release (the latest, or BALU_VERSION), downloads the installer and SHA256SUMS.txt from that same
# release, and stops before running anything if the checksum file is missing, has no line for the installer, or the
# SHA-256 doesn't match. (A checksum from the same release catches a broken or swapped download; it can't help if the
# release itself was replaced, so only use releases you trust.) Then it runs the installer (per user, no admin prompt),
# which updates an installed Balu in place, and opens Balu.
# Use curl.exe, not curl: in Windows PowerShell 5.1, curl is an alias for Invoke-WebRequest.
#
# Environment:
#   BALU_VERSION    install that release (for example v1.0.0) instead of the latest
#   BALU_REPO       GitHub owner/repo to download from (default analistasistemas-bit/balu-daludi)
#   BALU_URL        exact installer URL to use instead; needs BALU_SUMS_URL
#   BALU_SUMS_URL   the SHA256SUMS.txt to check BALU_URL against
#   BALU_NO_OPEN    set to 1 to install without starting Balu
#
# Everything sits in one script block that closes on the last line, so a file cut off halfway through runs nothing.
# Keep this file ASCII; Windows PowerShell reads piped text in the console code page.

& {
  $ErrorActionPreference = 'Stop'
  $ProgressPreference = 'SilentlyContinue'

  # The release asset names: the ones the README's "Release" steps upload (names without spaces).
  $product = 'Balu - Daludi'
  $name = 'Balu-Daludi-windows-x64-setup.exe'
  $sumsName = 'SHA256SUMS.txt'
  $repo = if ($env:BALU_REPO) { $env:BALU_REPO } else { 'analistasistemas-bit/balu-daludi' }
  $curl = Get-Command curl.exe -CommandType Application -ErrorAction SilentlyContinue

  function Get-File([string]$from, [string]$to) {
    if ($curl) {
      & $curl.Source -fsSL $from -o $to
      if ($LASTEXITCODE -ne 0) { throw "download failed: $from (curl exit code $LASTEXITCODE)" }
    } else {
      [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
      Invoke-WebRequest -Uri $from -OutFile $to -UseBasicParsing
    }
  }

  if (-not [Environment]::Is64BitOperatingSystem) {
    Write-Host 'error: Balu needs 64-bit Windows.' -ForegroundColor Red
    exit 1
  }

  $tmp = Join-Path ([IO.Path]::GetTempPath()) ('balu-' + [Guid]::NewGuid().ToString('N'))
  New-Item -ItemType Directory -Force -Path $tmp | Out-Null
  $setup = Join-Path $tmp $name
  $sums = Join-Path $tmp $sumsName

  try {
    $url = $env:BALU_URL
    $sumsUrl = $env:BALU_SUMS_URL
    if ($url) {
      if (-not $sumsUrl) { throw "BALU_URL needs BALU_SUMS_URL (the $sumsName to check it against)" }
    } else {
      # One tag for both files, so the checksum file and the installer come from the same release.
      $version = $env:BALU_VERSION
      if (-not $version) {
        $latest = "https://github.com/$repo/releases/latest"
        if ($curl) { $final = & $curl.Source -fsSLI -o NUL -w '%{url_effective}' $latest }
        else {
          $r = Invoke-WebRequest -Uri $latest -UseBasicParsing -Method Head
          $final = if ($r.BaseResponse.ResponseUri) { $r.BaseResponse.ResponseUri.AbsoluteUri } else { $r.BaseResponse.RequestMessage.RequestUri.AbsoluteUri }
        }
        if ("$final" -match '/releases/tag/([^/?#]+)$') { $version = $Matches[1] }
        else { throw "couldn't find the latest release of $repo; check your internet connection, or set BALU_VERSION" }
      }
      $url = "https://github.com/$repo/releases/download/$version/$name"
      $sumsUrl = "https://github.com/$repo/releases/download/$version/$sumsName"
    }

    Write-Host "$product installer"
    Write-Host "-> downloading $sumsUrl"
    try { Get-File $sumsUrl $sums } catch { throw "the release has no $sumsName ($sumsUrl), so the installer can't be checked. Nothing was installed." }
    Write-Host "-> downloading $url"
    Get-File $url $setup
    if (-not (Test-Path $setup) -or (Get-Item $setup).Length -lt 1MB) { throw "download failed: $url" }

    # SHA-256 check before anything runs: "<hash>  <name>" or "<hash> *<name>" in SHA256SUMS.txt.
    $want = $null
    foreach ($line in (Get-Content -LiteralPath $sums)) {
      $parts = -split $line
      if ($parts.Count -ge 2 -and ($parts[1] -eq $name -or $parts[1] -eq "*$name")) { $want = $parts[0].ToLowerInvariant(); break }
    }
    if (-not $want -or $want -notmatch '^[0-9a-f]{64}$') { throw "$sumsName has no SHA-256 for $name. Nothing was installed." }
    $got = (Get-FileHash -LiteralPath $setup -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($got -ne $want) { throw "SHA-256 mismatch for $name (expected $want, got $got). The download is broken or not the released file. Nothing was installed." }
    Write-Host "-> SHA-256 ok ($got)"

    # Close a running copy so the installer can replace it.
    $dirs = @((Join-Path $env:LOCALAPPDATA $product), (Join-Path $env:ProgramFiles $product))
    Get-Process -Name jarvis -ErrorAction SilentlyContinue | Where-Object {
      $p = $_.Path; $p -and ($dirs | Where-Object { $p.StartsWith($_, [StringComparison]::OrdinalIgnoreCase) })
    } | Stop-Process -Force -ErrorAction SilentlyContinue

    Write-Host '-> installing'
    $proc = Start-Process -FilePath $setup -ArgumentList '/S' -Wait -PassThru
    if ($proc.ExitCode -ne 0) { throw "the installer failed (exit code $($proc.ExitCode))" }

    $app = $dirs | ForEach-Object { Join-Path $_ 'jarvis.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if (-not $app) { throw "the installer finished, but $product is not where it should be" }

    if ($env:BALU_NO_OPEN -ne '1') { Start-Process -FilePath $app }
    Write-Host "$product is installed in $(Split-Path $app)" -ForegroundColor Green
  } catch {
    Write-Host "error: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
  } finally {
    Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
  }
}
