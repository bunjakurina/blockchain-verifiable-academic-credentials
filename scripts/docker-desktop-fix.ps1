# Docker Desktop on some Windows builds cannot delete the AF_UNIX socket files it left behind
# ("The file cannot be accessed by the system"), and then crashes at start with
# "initializing Inference manager / Secrets Engine: ... remove ...: The file cannot be accessed".
# This script stops Docker Desktop, moves the folders that hold those stale sockets aside
# (renaming works even when deleting does not) and starts Docker Desktop again.
# Usage (PowerShell):  powershell -ExecutionPolicy Bypass -File scripts\docker-desktop-fix.ps1

$ErrorActionPreference = "Stop"
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$folders = @("$env:LOCALAPPDATA\Docker\run", "$env:LOCALAPPDATA\docker-secrets-engine")

Get-Process | Where-Object { $_.Name -like "Docker Desktop*" -or $_.Name -like "com.docker.*" } | ForEach-Object {
  Write-Host "Ndalet $($_.Name) ($($_.Id))"
  Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue
}
Start-Sleep -Seconds 3

foreach ($folder in $folders) {
  if (-not (Test-Path -LiteralPath $folder)) { continue }
  $sockets = Get-ChildItem -LiteralPath $folder -Force -Attributes ReparsePoint -ErrorAction SilentlyContinue
  if ($sockets) {
    $target = "$(Split-Path $folder -Leaf)-stale-$stamp"
    Rename-Item -LiteralPath $folder -NewName $target
    Write-Host "U zhvendos $folder -> $target ($($sockets.Count) socket të mbetur)"
  }
}

$exe = "$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe"
if (-not (Test-Path $exe)) { $exe = "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe" }
Start-Process $exe
Write-Host "Docker Desktop u nis. Prisni rreth 15 sekonda, pastaj: docker version"
