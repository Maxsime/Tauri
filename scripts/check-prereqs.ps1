<#
.SYNOPSIS
    Vérifie les prérequis Windows pour développer Liseuse (Tauri 2).

.DESCRIPTION
    Lecture seule : le script n'installe ni ne modifie rien. Il affiche l'état
    de chaque outil et, pour chaque manque, la commande d'installation.
    Compatible Windows PowerShell 5.1 et PowerShell 7.

.EXAMPLE
    powershell -NoProfile -ExecutionPolicy Bypass -File scripts/check-prereqs.ps1
#>
[CmdletBinding()]
param()

Set-StrictMode -Version Latest

# $LASTEXITCODE n'existe qu'après le premier programme natif lancé : on
# l'initialise pour que StrictMode ne lève pas d'erreur à sa lecture.
$global:LASTEXITCODE = 0

$results = New-Object 'System.Collections.Generic.List[object]'

function Add-Result {
    param(
        [Parameter(Mandatory = $true)][string]$Name,
        [Parameter(Mandatory = $true)][bool]$Ok,
        [string]$Detail = '',
        [string]$Fix = '',
        [bool]$Required = $true
    )
    $results.Add([pscustomobject]@{
            Name     = $Name
            Ok       = $Ok
            Detail   = $Detail
            Fix      = $Fix
            Required = $Required
        })
}

# Première ligne de sortie d'une commande, ou $null si elle est absente ou échoue.
function Get-FirstLine {
    param(
        [Parameter(Mandatory = $true)][string]$Command,
        [string[]]$Arguments = @()
    )
    if (-not (Get-Command $Command -ErrorAction SilentlyContinue)) { return $null }
    # Local à la fonction : une sortie sur stderr ne doit pas interrompre le script.
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $Command @Arguments 2>$null
    }
    catch {
        return $null
    }
    if ($LASTEXITCODE -ne 0 -or $null -eq $output) { return $null }
    $first = @($output)[0]
    if ($null -eq $first) { return $null }
    return ([string]$first).Trim()
}

# Git
$git = Get-FirstLine 'git' @('--version')
if ($git) {
    Add-Result -Name 'Git' -Ok $true -Detail $git
}
else {
    Add-Result -Name 'Git' -Ok $false -Detail 'introuvable' -Fix 'winget install --id Git.Git -e'
}

# Node.js : Vite exige une version LTS récente.
$nodeFix = 'winget install --id OpenJS.NodeJS.LTS -e'
$node = Get-FirstLine 'node' @('--version')
if ($node -and $node -match '^v(\d+)\.(\d+)') {
    $major = [int]$Matches[1]
    $minor = [int]$Matches[2]
    $nodeOk = ($major -gt 22) -or ($major -eq 22 -and $minor -ge 12)
    $nodeDetail = $node
    if (-not $nodeOk) { $nodeDetail = "$node (22.12 minimum)" }
    Add-Result -Name 'Node.js' -Ok $nodeOk -Detail $nodeDetail -Fix $nodeFix
}
else {
    Add-Result -Name 'Node.js' -Ok $false -Detail 'introuvable' -Fix $nodeFix
}

$npm = Get-FirstLine 'npm' @('--version')
if ($npm) {
    Add-Result -Name 'npm' -Ok $true -Detail $npm
}
else {
    Add-Result -Name 'npm' -Ok $false -Detail 'introuvable' -Fix 'fourni avec Node.js'
}

# Rust : toolchain MSVC exigée par Tauri sous Windows.
$rustupFix = 'winget install --id Rustlang.Rustup -e'
$rustc = Get-FirstLine 'rustc' @('--version')
if ($rustc) {
    Add-Result -Name 'Rust (rustc)' -Ok $true -Detail $rustc
}
else {
    Add-Result -Name 'Rust (rustc)' -Ok $false -Detail 'introuvable' -Fix $rustupFix
}

$cargo = Get-FirstLine 'cargo' @('--version')
if ($cargo) {
    Add-Result -Name 'Cargo' -Ok $true -Detail $cargo
}
else {
    Add-Result -Name 'Cargo' -Ok $false -Detail 'introuvable' -Fix $rustupFix
}

$toolchain = Get-FirstLine 'rustup' @('show', 'active-toolchain')
if ($toolchain -and $toolchain -match 'msvc') {
    Add-Result -Name 'Toolchain Rust MSVC' -Ok $true -Detail $toolchain
}
elseif ($toolchain) {
    Add-Result -Name 'Toolchain Rust MSVC' -Ok $false -Detail $toolchain -Fix 'rustup default stable-msvc'
}
else {
    Add-Result -Name 'Toolchain Rust MSVC' -Ok $false -Detail 'aucune toolchain active' -Fix 'rustup default stable-msvc'
}

# Build Tools C++ : détection par vswhere, livré avec Visual Studio Installer.
$vcComponent = 'Microsoft.VisualStudio.Component.VC.Tools.x86.x64'
if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') {
    $vcComponent = 'Microsoft.VisualStudio.Component.VC.Tools.ARM64'
}
$buildToolsFix = 'winget install --id Microsoft.VisualStudio.2022.BuildTools -e --override "--passive --wait --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended"'
$programFilesX86 = ${env:ProgramFiles(x86)}
if (-not $programFilesX86) { $programFilesX86 = $env:ProgramFiles }
$vsPath = $null
if ($programFilesX86) {
    $vswhere = Join-Path $programFilesX86 'Microsoft Visual Studio\Installer\vswhere.exe'
    if (Test-Path $vswhere) {
        $vsPath = Get-FirstLine $vswhere @('-latest', '-products', '*', '-requires', $vcComponent, '-property', 'installationPath')
    }
}
if ($vsPath) {
    Add-Result -Name 'Build Tools C++' -Ok $true -Detail $vsPath
}
else {
    Add-Result -Name 'Build Tools C++' -Ok $false -Detail 'charge de travail C++ introuvable' -Fix $buildToolsFix
}

# WebView2 : clé de registre documentée par Microsoft (installation machine ou utilisateur).
$wv2Guid = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}'
$wv2Keys = @(
    "HKLM:\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\$wv2Guid",
    "HKLM:\SOFTWARE\Microsoft\EdgeUpdate\Clients\$wv2Guid",
    "HKCU:\Software\Microsoft\EdgeUpdate\Clients\$wv2Guid"
)
$wv2Version = $null
foreach ($key in $wv2Keys) {
    $item = Get-ItemProperty -Path $key -Name 'pv' -ErrorAction SilentlyContinue
    if ($null -ne $item -and $item.pv -and $item.pv -ne '0.0.0.0') {
        $wv2Version = [string]$item.pv
        break
    }
}
if ($wv2Version) {
    Add-Result -Name 'WebView2' -Ok $true -Detail $wv2Version
}
else {
    Add-Result -Name 'WebView2' -Ok $false -Detail 'runtime introuvable' -Fix 'winget install --id Microsoft.EdgeWebView2Runtime -e'
}

# Claude Code : informatif.
$claude = Get-FirstLine 'claude' @('--version')
if ($claude) {
    Add-Result -Name 'Claude Code' -Ok $true -Detail $claude -Required $false
}
else {
    Add-Result -Name 'Claude Code' -Ok $false -Detail 'introuvable' -Fix 'winget install Anthropic.ClaudeCode' -Required $false
}

# Espace disque : le dossier target de Rust dépasse vite plusieurs Go.
$location = Get-Location
if ($location.Provider.Name -eq 'FileSystem') {
    try {
        $driveInfo = New-Object System.IO.DriveInfo -ArgumentList $location.Drive.Root
        $freeGb = [math]::Round($driveInfo.AvailableFreeSpace / 1GB, 1)
        $diskDetail = '{0} Go libres sur {1}' -f $freeGb, $driveInfo.Name
        Add-Result -Name 'Espace disque' -Ok ($freeGb -ge 10) -Detail $diskDetail -Fix 'libérer au moins 10 Go' -Required $false
    }
    catch {
        # Information facultative (chemin réseau, lecteur inaccessible) : on l'ignore.
    }
}

# Rapport
Write-Host ''
Write-Host 'Prérequis de Liseuse (Tauri 2 sous Windows)' -ForegroundColor Cyan
Write-Host ''
foreach ($r in $results) {
    if ($r.Ok) {
        $tag = '[OK]'
        $color = 'Green'
    }
    elseif ($r.Required) {
        $tag = '[KO]'
        $color = 'Red'
    }
    else {
        $tag = '[--]'
        $color = 'Yellow'
    }
    Write-Host ('{0,-5} {1,-22} {2}' -f $tag, $r.Name, $r.Detail) -ForegroundColor $color
}

$toFix = @($results | Where-Object { -not $_.Ok -and $_.Fix })
if ($toFix.Count -gt 0) {
    Write-Host ''
    Write-Host 'Pour corriger :' -ForegroundColor Cyan
    foreach ($r in $toFix) {
        Write-Host ('  {0} : {1}' -f $r.Name, $r.Fix)
    }
}

$blocking = @($results | Where-Object { -not $_.Ok -and $_.Required })
Write-Host ''
if ($blocking.Count -eq 0) {
    Write-Host 'Tout est prêt.' -ForegroundColor Green
    exit 0
}
Write-Host ('{0} prérequis manquant(s). Rouvre le terminal après chaque installation pour recharger le PATH.' -f $blocking.Count) -ForegroundColor Red
exit 1
