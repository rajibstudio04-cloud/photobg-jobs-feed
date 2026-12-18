@echo off
setlocal EnableExtensions
rem PhotoBG Job Updates - daily check (started by the Windows task "PhotoBG Job Updates").
set "HOME_DIR=%LOCALAPPDATA%\PhotoBG\JobsFeed"
set "R=%HOME_DIR%\repo"
set "LOG=%HOME_DIR%\run-log.txt"
echo ===== %DATE% %TIME% >> "%LOG%"
git -C "%R%" pull -q --ff-only >> "%LOG%" 2>&1
set "JOBS_SIGNING_KEY_FILE=%HOME_DIR%\key.pem"
set "JOBS_DEBUG=0"
if exist "%R%\send-pages.flag" set "JOBS_DEBUG=1"
pushd "%R%"
node.exe scripts\job-updates\scan.mjs . overrides.json > "%HOME_DIR%\last-run.txt" 2>&1
set "SCAN=%ERRORLEVEL%"
type "%HOME_DIR%\last-run.txt" >> "%LOG%"
if not "%SCAN%"=="0" (echo Scan failed: %SCAN% >> "%LOG%" & popd & goto :DONE)
git add jobs.json review.json >> "%LOG%" 2>&1
if exist card-layouts.json git add card-layouts.json >> "%LOG%" 2>&1
if "%JOBS_DEBUG%"=="1" git add -f debug >> "%LOG%" 2>&1
git diff --cached --quiet || (
  git -c user.name="PhotoBG Jobs (owner PC)" -c user.email="rajibstudio04@gmail.com" commit -q -m "Daily job list (owner PC)" >> "%LOG%" 2>&1
  git push -q origin HEAD:main >> "%LOG%" 2>&1 || echo Push failed >> "%LOG%"
  curl.exe -fsS -o nul "https://purge.jsdelivr.net/gh/rajibstudio04-cloud/photobg-jobs-feed@main/jobs.json" >> "%LOG%" 2>&1
  curl.exe -fsS -o nul "https://purge.jsdelivr.net/gh/rajibstudio04-cloud/photobg-jobs-feed@main/review.json" >> "%LOG%" 2>&1
  curl.exe -fsS -o nul "https://purge.jsdelivr.net/gh/rajibstudio04-cloud/photobg-jobs-feed@main/card-layouts.json" >> "%LOG%" 2>&1
)
popd
:DONE
rem Keep this daily file up to date from GitHub (one line, so Windows has already read it).
endlocal & copy /y "%LOCALAPPDATA%\PhotoBG\JobsFeed\repo\pc\PhotoBG-Jobs-Daily-Run.cmd" "%~f0" >nul 2>nul & if /i not "%~1"=="nopause" (exit) else (goto :eof)
