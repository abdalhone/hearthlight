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
rem Update Hearthlight: download the newest version of the game from GitHub (branch main).
rem It never throws away your own edits: if files were changed here, it stops and says so.
rem Your saved games live in the browser, not in this folder, so updating never touches them.
set "BRANCH=main"
set "NPM=npm"
if exist "%ProgramFiles%\nodejs\npm.cmd" set "NPM=%ProgramFiles%\nodejs\npm.cmd"

git --version >nul 2>nul
if errorlevel 1 goto nogit

echo Checking for changes made in this folder...
git diff --quiet HEAD
if errorlevel 1 goto localchanges

for /f %%i in ('git rev-parse HEAD') do set "OLD=%%i"
set "OLDLOCK="
for /f %%i in ('git rev-parse HEAD:package-lock.json 2^>nul') do set "OLDLOCK=%%i"

echo Downloading the newest version from GitHub...
git fetch origin
if errorlevel 1 goto fetchfailed

git switch %BRANCH% >nul 2>nul
if errorlevel 1 git switch -c %BRANCH% --track origin/%BRANCH% >nul 2>nul
if errorlevel 1 goto switchfailed

git merge --ff-only -q origin/%BRANCH%
if errorlevel 1 goto mergefailed

for /f %%i in ('git rev-parse HEAD') do set "NEW=%%i"
set "NEWLOCK="
for /f %%i in ('git rev-parse HEAD:package-lock.json 2^>nul') do set "NEWLOCK=%%i"

echo.
if "%OLD%"=="%NEW%" (
  echo You already have the newest version.
) else (
  echo Updated. What is new:
  git log --oneline --no-decorate -10 %OLD%..%NEW%
)

rem New build tools only when the project's list of them changed.
if not "%OLDLOCK%"=="%NEWLOCK%" goto install
if not exist "node_modules\esbuild\package.json" goto install
goto done

:install
echo.
echo The build tools changed: running npm install...
call "%NPM%" install --no-audit --no-fund
if errorlevel 1 goto installfailed
goto done

:done
echo.
echo Done. Run play.bat to play the new version.
goto stop

:nogit
echo.
echo Git was not found on this computer. Install it from https://git-scm.com/ and try again.
goto stop

:localchanges
echo.
echo Files in this folder were changed by hand or by another tool, and updating could
echo overwrite them, so nothing was downloaded. Changed files:
git status --short --untracked-files=no
echo Ask Claude to save (commit) or discard these changes, then run update.bat again.
goto stop

:fetchfailed
echo.
echo Could not reach GitHub. Check your internet connection and try again.
goto stop

:switchfailed
echo.
echo Could not switch to the %BRANCH% branch - see the lines above.
goto stop

:mergefailed
echo.
echo This folder has its own commits that are not on GitHub, so it cannot simply be
echo updated. Nothing was changed. Ask Claude to push or merge them first.
goto stop

:installfailed
echo.
echo npm install failed - see the lines above. The code was updated; run update.bat
echo again once your connection is back.
goto stop

:stop
echo.
pause
endlocal
