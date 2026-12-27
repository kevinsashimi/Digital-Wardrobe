# Connects the wardrobe app to the Hermes image agent on this PC. Safe to run again.
#
#   powershell -ExecutionPolicy Bypass -File pc-helper\setup.ps1            set up, or update after a download
#   powershell -ExecutionPolicy Bypass -File pc-helper\setup.ps1 -Remove    undo it
#
# It asks before changing Hermes. It does not touch the finance app or its Tailscale Funnel on port 443.
#
#   -Public   use Tailscale Funnel, so the phone needs no Tailscale app. The connection code is then the
#             only protection. Remembered the next time this runs.
#   -Private  go back to letting in only devices signed in to your own Tailscale.

param([switch]$Remove, [switch]$Public, [switch]$Private)
$ErrorActionPreference = 'Stop'

$helper    = Join-Path $PSScriptRoot 'helper.py'
$data      = Join-Path $env:LOCALAPPDATA 'Wardrobe-Helper'
$shortcut  = Join-Path ([Environment]::GetFolderPath('Startup')) 'Wardrobe Helper.lnk'
$tailscale = 'C:\Program Files\Tailscale\tailscale.exe'
$hermesDir = if ($env:HERMES_HOME) { $env:HERMES_HOME } else { Join-Path $env:LOCALAPPDATA 'hermes' }
$utf8      = New-Object System.Text.UTF8Encoding $false

function Stop-Helper {
    Get-CimInstance Win32_Process -Filter "Name = 'pythonw.exe'" |
        Where-Object { $_.CommandLine -like '*pc-helper*helper.py*' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
}

if ($Remove) {
    Stop-Helper
    if (Test-Path $shortcut) { Remove-Item $shortcut }
    # Only port 8443 is closed. "tailscale funnel reset" would close the finance app too.
    & $tailscale funnel --https=8443 off
    Write-Host 'The helper has been stopped and no longer starts with Windows.'
    Write-Host "Its settings are still in $data. Hermes was not changed."
    exit 0
}

if (-not (Test-Path $tailscale)) { throw 'Tailscale was not found. Install it and sign in first.' }
$pythonw = python -c "import os, sys; print(os.path.join(os.path.dirname(sys.executable), 'pythonw.exe'))"
if (-not (Test-Path $pythonw)) { throw 'Python was not found.' }

# --- 1. Hermes: let programs on this PC ask it for pictures -------------------------------------------

Write-Host ''
Write-Host '1. Hermes'
$agentsDir = Join-Path $hermesDir 'profiles'
$agents = @('default')
if (Test-Path $agentsDir) { $agents += @(Get-ChildItem $agentsDir -Directory | ForEach-Object { $_.Name }) }
Write-Host ('   Agents on this PC: ' + ($agents -join ', '))
do { $agent = Read-Host '   Which one makes the pictures?' } until ($agents -contains $agent)
$agentDir = if ($agent -eq 'default') { $hermesDir } else { Join-Path $agentsDir $agent }
$envFile  = Join-Path $agentDir '.env'

function Read-Setting($name) {
    if (-not (Test-Path $envFile)) { return $null }
    $line = Get-Content $envFile -Encoding UTF8 | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -Last 1
    if ($line) { return ($line -replace '^[^=]*=', '').Trim().Trim('"', "'") }
}

$key  = Read-Setting 'API_SERVER_KEY'
$port = Read-Setting 'API_SERVER_PORT'
$add  = @()
if (-not $key) {
    $key = python -c "import secrets; print(secrets.token_urlsafe(32))"
    $add += "API_SERVER_KEY=$key"
}
if ((Read-Setting 'API_SERVER_ENABLED') -ne 'true') { $add += 'API_SERVER_ENABLED=true' }
if (-not $port) {
    $port = '8643'        # 8642 is Hermes's own default, which another agent may be using
    $add += "API_SERVER_PORT=$port"
}

Write-Host ''
Write-Host "   To let the helper use '$agent', this will:"
if ($add) { Write-Host "   - turn on its local connection, in $envFile (a copy is kept)" }
Write-Host '   - allow only the image tool over that connection, so no commands and no files'
Write-Host '   - restart its gateway, which briefly interrupts its other chats'
if ((Read-Host '   Go ahead? (y/n)') -ne 'y') { Write-Host 'Nothing was changed.'; exit 0 }

if ($add) {
    if (Test-Path $envFile) { Copy-Item $envFile "$envFile.before-wardrobe" -Force }
    $old = if (Test-Path $envFile) { [IO.File]::ReadAllText($envFile).TrimEnd() + "`r`n" } else { '' }
    [IO.File]::WriteAllText($envFile, $old + "# Added by the wardrobe helper`r`n" + ($add -join "`r`n") + "`r`n", $utf8)
}
& hermes -p $agent config set platform_toolsets.api_server '[image_gen, no_mcp]'
if ($LASTEXITCODE -ne 0) { throw 'Hermes did not accept the setting that limits its tools, so setup stopped here.' }
& hermes -p $agent gateway restart
if ($LASTEXITCODE -ne 0) {
    Write-Warning "The gateway did not restart. Try: hermes -p $agent gateway install"
}

# --- 2. The helper --------------------------------------------------------------------------------------

Write-Host ''
Write-Host '2. Helper'
New-Item -ItemType Directory -Force $data | Out-Null
$configFile = Join-Path $data 'config.json'
$config = if (Test-Path $configFile) { [IO.File]::ReadAllText($configFile) | ConvertFrom-Json } else { New-Object psobject }
$config | Add-Member -Force hermes_url "http://127.0.0.1:$port/v1"
$config | Add-Member -Force hermes_key $key
[IO.File]::WriteAllText($configFile, ($config | ConvertTo-Json), $utf8)

$link = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut)
$link.TargetPath       = $pythonw
$link.Arguments        = '"' + $helper + '" run'
$link.WorkingDirectory = $PSScriptRoot
$link.Description      = 'Wardrobe helper: passes garment photos to Hermes'
$link.Save()
Stop-Helper
Start-Process -FilePath $pythonw -ArgumentList ('"' + $helper + '"'), 'run' -WorkingDirectory $PSScriptRoot
Write-Host '   Started, and it will start each time you sign in to Windows.'

# --- 3. Tailscale ---------------------------------------------------------------------------------------

Write-Host ''
Write-Host '3. Tailscale'
if (-not $Public -and -not $Private) {
    # Keep it public if it already is, so that updating the helper does not cut the phone off.
    $now = (& $tailscale serve status --json 2>$null | Out-String | ConvertFrom-Json).AllowFunnel
    if ($now) { $Public = [bool]($now.PSObject.Properties | Where-Object { $_.Name -like '*:8443' -and $_.Value }) }
}
$how = if ($Public) { 'funnel' } else { 'serve' }
& $tailscale $how --bg --https=8443 http://127.0.0.1:8770
if ($LASTEXITCODE -ne 0) { throw 'Tailscale did not open the connection. Follow what it says above, then run this again.' }

# --- 4. Check, and connect the phone ----------------------------------------------------------------------

python -m pip install --quiet --disable-pip-version-check segno
Start-Sleep -Seconds 8
Write-Host ''
Write-Host '4. Check'
python $helper check
python $helper pair
if (-not $Public) { Write-Host 'The phone needs the Tailscale app, signed in to the same account and switched on.' }
