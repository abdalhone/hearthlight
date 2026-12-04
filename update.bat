@echo off
rem An update can replace this very file, and Windows reads a running .bat line by line from
rem disk, so it runs from a copy in the temp folder. (The whole block below is read at once.)
if /i not "%~1"=="--from-temp" (
  copy /y "%~f0" "%TEMP%\hearthlight-update.bat" >nul
  call "%TEMP%\hearthlight-update.bat" --from-temp "%~dp0."
  exit /b
)
setlocal
cd /d "%~2"
title Update Hearthlight
rem Update Hearthlight: download the newest version of the game from GitHub (branch main),
rem while the hero walks around in this window (scripts\update.mjs does the work).
rem Afterwards this folder matches GitHub: missing or changed game files are put back.
rem Your saved games live in the browser, not here, so they are never touched.
set "NODE=node"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
"%NODE%" --version >nul 2>nul
if errorlevel 1 goto nonode
if not exist "scripts\update.mjs" goto noscript

"%NODE%" scripts\update.mjs
goto stop

:noscript
rem The first version of update.bat did the work itself; this folder is older than that.
echo Downloading the newest version from GitHub...
git fetch origin && git switch -f -C main origin/main
echo.
echo Run update.bat once more to finish.
goto stop

:nonode
echo.
echo Node.js was not found on this computer.
echo Install it from https://nodejs.org/ - the LTS version - then run update.bat again.
goto stop

:stop
echo.
pause
endlocal
