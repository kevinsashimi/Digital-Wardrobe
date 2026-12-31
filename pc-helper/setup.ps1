# Connects the wardrobe app to the Hermes image agent on this PC. Safe to run again.
#
#   powershell -ExecutionPolicy Bypass -File pc-helper\setup.ps1            set up, or update after a download
#   powershell -ExecutionPolicy Bypass -File pc-helper\setup.ps1 -Remove    undo it
#
# pc-helper\update.cmd downloads the newest version and then runs this.
#
# It asks before changing Hermes, and remembers which agent makes the pictures. It does not touch the finance app or its Tailscale Funnel on port 443.
#
#   -Public   use Tailscale Funnel, so the phone needs no Tailscale app. The connection code is then the
#             only protection. Remembered the next time this runs.
#   -Private  go back to letting in only devices signed in to your own Tailscale.
#   -Agent    use another Hermes agent from now on, such as -Agent image-studio

param([switch]$Remove, [switch]$Public, [switch]$Private, [string]$Agent)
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
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
    # Also one that was started another way. Whatever Python program listens on the helper's port is a helper.
    Get-NetTCPConnection -LocalPort 8770 -State Listen -ErrorAction SilentlyContinue |
        ForEach-Object { Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue } |
        Where-Object { $_.ProcessName -like 'python*' } |
        ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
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
# The agent of last time. Before it was stored by name, it was only part of the address.
$settings = Join-Path $data 'config.json'
$before = $null
if (Test-Path $settings) {
    $saved = Get-Content $settings -Raw -Encoding UTF8 | ConvertFrom-Json
    if ($saved.agent) { $before = $saved.agent }
    elseif ($saved.hermes_url -match '/p/([^/]+)/v1') { $before = $Matches[1] }
}
if ($Agent -and $agents -notcontains $Agent) { throw "There is no agent called '$Agent' on this PC." }
if (-not $Agent -and $agents -contains $before) { $Agent = $before }
while ($agents -notcontains $Agent) { $Agent = Read-Host '   Which one makes the pictures?' }
$agentDir   = if ($agent -eq 'default') { $hermesDir } else { Join-Path $agentsDir $agent }
$agentEnv   = Join-Path $agentDir '.env'
$defaultEnv = Join-Path $hermesDir '.env'

function Read-Setting($file, $name) {
    if (-not (Test-Path $file)) { return $null }
    $line = Get-Content $file -Encoding UTF8 | Where-Object { $_ -match "^\s*$name\s*=" } | Select-Object -Last 1
    if ($line) { return ($line -replace '^[^=]*=', '').Trim().Trim('"', "'") }
}
function New-Key { python -c "import secrets; print(secrets.token_urlsafe(32))" }
function Add-Settings($file, $lines) {
    if (-not $lines) { return }
    if (Test-Path $file) { Copy-Item $file "$file.before-wardrobe" -Force }
    $old = if (Test-Path $file) { [IO.File]::ReadAllText($file).TrimEnd() + "`r`n" } else { '' }
    [IO.File]::WriteAllText($file, $old + "# Added by the wardrobe helper`r`n" + ($lines -join "`r`n") + "`r`n", $utf8)
}

# One Hermes gateway serves every agent. The default agent opens the local connection, and each other
# agent is reached through it, at /p/<agent>/, with a key of its own.
$forDefault = @()
if ((Read-Setting $defaultEnv 'API_SERVER_ENABLED') -ne 'true') { $forDefault += 'API_SERVER_ENABLED=true' }
if (-not (Read-Setting $defaultEnv 'API_SERVER_KEY')) { $forDefault += "API_SERVER_KEY=$(New-Key)" }
$forAgent = @()
if ($agent -ne 'default' -and -not (Read-Setting $agentEnv 'API_SERVER_KEY')) { $forAgent += "API_SERVER_KEY=$(New-Key)" }

Write-Host ''
# With the same agent as before and nothing to add, there is nothing to ask and no need to interrupt Hermes.
$known = $agent -eq $before -and -not $forDefault -and -not $forAgent
if ($known) { Write-Host "   Using '$agent', as before. For another one, add -Agent and its name." }
else {
    Write-Host "   To let the helper use '$agent', this will:"
    if ($forDefault) { Write-Host "   - open Hermes's connection for programs on this PC, in $defaultEnv" }
    if ($forAgent)   { Write-Host "   - give '$agent' a key of its own, in $agentEnv" }
    Write-Host "   - allow only the image tool for '$agent' over that connection, so no commands and no files"
    Write-Host '   - restart the Hermes gateway, which briefly interrupts its chats, and start it with Windows if it is not yet'
    Write-Host '   A copy of each changed .env file is kept next to it.'
    if ((Read-Host '   Go ahead? (y/n)') -ne 'y') { Write-Host 'Nothing was changed.'; exit 0 }
}

Add-Settings $defaultEnv $forDefault
Add-Settings $agentEnv $forAgent
& hermes -p $agent config set platform_toolsets.api_server '[image_gen, no_mcp]'
if ($LASTEXITCODE -ne 0) { throw 'Hermes did not accept the setting that limits its tools, so setup stopped here.' }

$key      = Read-Setting $agentEnv 'API_SERVER_KEY'
$ports    = @((Read-Setting $defaultEnv 'API_SERVER_PORT'), '8642', (Read-Setting $agentEnv 'API_SERVER_PORT')) | Where-Object { $_ }
$env:WARDROBE_HERMES_KEY = $key      # passed this way so that it shows in no list of running programs

$answers = $false
if ($known) {
    $env:WARDROBE_FIND_SECONDS = '5'
    python $helper find $agent @ports
    $answers = $LASTEXITCODE -eq 0
    Remove-Item Env:\WARDROBE_FIND_SECONDS
}
if (-not $answers) {
    Write-Host '   Restarting Hermes. This can take a minute.'
    & hermes -p default gateway restart
    python $helper find $agent @ports
    $answers = $LASTEXITCODE -eq 0
}
if (-not $answers) {
    Write-Host '   It is not running yet, so installing it to start with Windows.'
    & hermes -p default gateway install --start-now --start-on-login
    python $helper find $agent @ports
    if ($LASTEXITCODE -ne 0) { throw "Hermes does not answer. Send what this prints: hermes -p default gateway status" }
}
# Hermes switches on tools that its plugins add, unless they are listed as known.
$extra = python $helper extras
if ($extra) {
    & hermes -p $agent config set known_plugin_toolsets.api_server "[$($extra -join ', ')]"
    Start-Sleep -Seconds 5
}
Remove-Item Env:\WARDROBE_HERMES_KEY

# --- 2. The helper --------------------------------------------------------------------------------------

Write-Host ''
Write-Host '2. Helper'
$link = (New-Object -ComObject WScript.Shell).CreateShortcut($shortcut)
$link.TargetPath       = $pythonw
$link.Arguments        = '"' + $helper + '" run'
$link.WorkingDirectory = $PSScriptRoot
$link.Description      = 'Wardrobe helper: passes garment photos to Hermes'
$link.Save()
Stop-Helper
# As Windows does when signing in, so that the helper does not end together with whatever ran this.
explorer.exe $shortcut
Start-Sleep -Seconds 3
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

if (-not $known) { python -m pip install --quiet --disable-pip-version-check segno }
Start-Sleep -Seconds 8
Write-Host ''
Write-Host '4. Check'
python $helper check
$current = $LASTEXITCODE -eq 0
if (-not $current) {
    Write-Host ''
    Write-Host 'Not finished: the new helper is not the one that answers. Restart this PC. It starts by itself, and nothing else is needed.'
    exit 1
}
if ($known) {
    Write-Host ''
    Write-Host 'Done. Devices that were connected still are. To connect another: python pc-helper\helper.py pair'
    exit 0
}
python $helper pair
if (-not $Public) { Write-Host 'The phone needs the Tailscale app, signed in to the same account and switched on.' }
