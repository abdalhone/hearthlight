@echo off
setlocal
cd /d "%~dp0"
title Not Myself
rem Not Myself (working title), the apartment floor game (games/floor/BRIEF.md): install the
rem build tools if three.js is missing, build the game, then serve it to this computer only,
rem on its own port (41767), and open it in the browser. Close this window to stop the game.
set "PORT=41767"
set "NODE=node"
set "NPM=npm"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE=%ProgramFiles%\nodejs\node.exe"
if exist "%ProgramFiles%\nodejs\npm.cmd" set "NPM=%ProgramFiles%\nodejs\npm.cmd"
"%NODE%" --version >nul 2>nul
if errorlevel 1 goto nonode
if not exist "node_modules\three\package.json" goto install
if not exist "node_modules\esbuild\package.json" goto install

:build
echo Building Not Myself...
"%NODE%" games\floor\scripts\build.mjs
if errorlevel 1 goto buildfailed
echo.
echo Starting Not Myself at http://127.0.0.1:%PORT%/
echo Close this window to stop the game.
echo.
"%NODE%" games\floor\scripts\serve.mjs %PORT% --open
if errorlevel 2 goto busy
if errorlevel 1 goto servefailed
goto end

:install
echo First time here (or three.js is new): installing the build tools with npm install...
call "%NPM%" install --no-audit --no-fund
if errorlevel 1 goto installfailed
goto build

:nonode
echo.
echo Node.js was not found on this computer.
echo Install it from https://nodejs.org/ - the LTS version - then run play-floor.bat again.
goto stop

:installfailed
echo.
echo npm install failed, so the game cannot be built. Read the lines above,
echo check your internet connection, and run play-floor.bat again.
goto stop

:buildfailed
echo.
echo The game could not be built - see the error above. Nothing was started,
echo so you never play an old copy by mistake.
goto stop

:busy
echo.
echo Not Myself could not start: port %PORT% is busy - see the line above.
goto stop

:servefailed
echo.
echo The game server stopped with an error - see the lines above.
goto stop

:stop
echo.
pause
:end
endlocal
