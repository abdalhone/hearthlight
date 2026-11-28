@echo off
cd /d "%~dp0"
title Hearthlight
echo Starting Hearthlight on http://localhost:5173/dist/ ...
echo Close this window to shut down the game server.
echo.
start "" /b cmd /c "timeout /t 1 /nobreak >nul & start "" http://localhost:5173/dist/"
if exist "C:\Program Files\nodejs\node.exe" (
  "C:\Program Files\nodejs\node.exe" scripts\serve.mjs
) else (
  node scripts\serve.mjs
)
