# ============================================================
#  STUDIO ECLIPSE - compilar STUDIO_ECLIPSE.exe en Windows
# ============================================================
# Requisitos (se instalan una sola vez):
#   1) Rust:   https://rustup.rs   (instala tambien el toolchain MSVC)
#   2) Visual Studio Build Tools con "Desarrollo para escritorio con C++"
#      https://visualstudio.microsoft.com/visual-cpp-build-tools/
#   (WebView2 ya viene en Windows 10 y 11)
#
# Uso:  boton derecho sobre este archivo > "Ejecutar con PowerShell"
#       o en una terminal:  powershell -ExecutionPolicy Bypass -File build.ps1
# ============================================================
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot

# Repositorio de GitHub donde publicaras las versiones (Releases).
# Cambia esto por tu usuario/repositorio real:
if (-not $env:ECLIPSE_GITHUB_REPO) { $env:ECLIPSE_GITHUB_REPO = "juane230918-ops/studio-eclipse" }
Write-Host "Repositorio de releases: $env:ECLIPSE_GITHUB_REPO" -ForegroundColor Cyan

# Instala la CLI de Tauri si falta
if (-not (Get-Command cargo-tauri -ErrorAction SilentlyContinue)) {
  Write-Host "Instalando la CLI de Tauri (solo la primera vez)..." -ForegroundColor Yellow
  cargo install tauri-cli --locked --version "^2.0"
}

Write-Host "Compilando (la primera vez tarda varios minutos)..." -ForegroundColor Yellow
Set-Location "$PSScriptRoot\src-tauri"
cargo tauri build

$exe = "$PSScriptRoot\src-tauri\target\release\STUDIO_ECLIPSE.exe"
$nsis = Get-ChildItem "$PSScriptRoot\src-tauri\target\release\bundle\nsis\*.exe" -ErrorAction SilentlyContinue | Select-Object -First 1
Write-Host ""
Write-Host "LISTO" -ForegroundColor Green
if (Test-Path $exe) { Write-Host "  Ejecutable:  $exe" -ForegroundColor Green }
if ($nsis)          { Write-Host "  Instalador:  $($nsis.FullName)" -ForegroundColor Green }
