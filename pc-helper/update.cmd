@echo off
rem Updates the wardrobe helper: downloads the newest version, then sets it up again. Double-click to run.
cd /d "%~dp0.."
rem In brackets, so that Windows has read all of it before the download may replace this file.
(
  git pull --ff-only
  if errorlevel 1 (
    echo.
    echo The download did not work, so nothing was changed. The reason is above.
  ) else (
    powershell -NoProfile -ExecutionPolicy Bypass -File pc-helper\setup.ps1 %*
  )
  echo.
  pause
  exit /b
)
