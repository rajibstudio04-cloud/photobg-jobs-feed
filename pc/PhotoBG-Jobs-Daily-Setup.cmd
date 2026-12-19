@echo off
setlocal EnableExtensions
title PhotoBG Job Updates - PC setup
rem One-time setup on an owner PC (can be done on two PCs). Windows then checks the official job websites
rem every 3 hours, 6 am to 9 pm (or as soon as the PC is on after that), signs the list and sends it to GitHub.
rem Free: no Railway, no server. The signing key stays only on this PC.
set "HOME_DIR=%LOCALAPPDATA%\PhotoBG\JobsFeed"
set "REPO=https://github.com/rajibstudio04-cloud/photobg-jobs-feed.git"
set "EXITCODE=2"
echo.
echo  PhotoBG Job Updates - daily check on this PC
echo  ============================================
echo.
where git.exe >nul 2>nul || (echo  BLOCKED: Git is not installed. & goto :END)
where node.exe >nul 2>nul || (echo  BLOCKED: Node.js is not installed. & goto :END)
if not exist "%HOME_DIR%" mkdir "%HOME_DIR%"

echo  [1/4] Signing key...
if exist "%HOME_DIR%\key.pem" (echo     already saved on this PC.) else (
  set "KEYSRC="
  for %%D in ("%~dp0." "%USERPROFILE%\Downloads" "%USERPROFILE%\Desktop" "%USERPROFILE%\Documents") do for %%F in ("%%~D\JOBS_SIGNING_KEY*.txt") do if not defined KEYSRC set "KEYSRC=%%~fF"
  call :SAVEKEY || goto :END
)

echo  [2/4] Job list folder from GitHub...
if exist "%HOME_DIR%\repo\.git" (git -C "%HOME_DIR%\repo" fetch -q origin main && git -C "%HOME_DIR%\repo" reset -q --hard origin/main || (echo  BLOCKED: Could not update from GitHub. & goto :END)) else (
  git -c core.autocrlf=false clone -q "%REPO%" "%HOME_DIR%\repo" || (echo  BLOCKED: Could not download from GitHub. & goto :END)
)
git -C "%HOME_DIR%\repo" config core.autocrlf false

echo  [3/4] Task every 3 hours (6 am, 9 am, 12 noon, 3 pm, 6 pm, 9 pm)...
copy /y "%HOME_DIR%\repo\pc\PhotoBG-Jobs-Daily-Run.cmd" "%HOME_DIR%\run.cmd" >nul || (echo  BLOCKED: run file missing. & goto :END)
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "$a=New-ScheduledTaskAction -Execute 'cmd.exe' -Argument ('/c start \"\" /min \"' + $env:LOCALAPPDATA + '\PhotoBG\JobsFeed\run.cmd\"');$t=@('06:00','09:00','12:00','15:00','18:00','21:00'|ForEach-Object{New-ScheduledTaskTrigger -Daily -At $_});$s=New-ScheduledTaskSettingsSet -StartWhenAvailable -ExecutionTimeLimit (New-TimeSpan -Minutes 20) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries;Register-ScheduledTask -TaskName 'PhotoBG Job Updates' -Action $a -Trigger $t -Settings $s -Force | Out-Null" || (echo  BLOCKED: Could not create the daily task. & goto :END)

echo  [4/4] First check now (about 2 minutes)...
call "%HOME_DIR%\run.cmd" nopause
findstr /b /c:"live " "%HOME_DIR%\last-run.txt" >nul || (echo. & type "%HOME_DIR%\last-run.txt" & echo. & echo  BLOCKED: the first check did not finish. Send this screen to Claude. & goto :END)
echo.
type "%HOME_DIR%\last-run.txt" 2>nul
echo.
echo  DONE. Every 3 hours (6 am to 9 pm) this PC checks the official job websites by itself.
echo  If the PC is off at that time, it runs as soon as the PC is on.
set "EXITCODE=0"
goto :END

:SAVEKEY
if not defined KEYSRC (echo  BLOCKED: JOBS_SIGNING_KEY.txt not found. Put it in Downloads or next to this CMD and run again. & exit /b 1)
findstr /c:"BEGIN PRIVATE KEY" "%KEYSRC%" >nul || (echo  BLOCKED: %KEYSRC% is not the signing key. & exit /b 1)
copy /y "%KEYSRC%" "%HOME_DIR%\key.pem" >nul || exit /b 1
icacls "%HOME_DIR%\key.pem" /inheritance:r /grant:r "%USERNAME%:R" >nul
del /q "%KEYSRC%" >nul 2>nul
echo     saved for this Windows user only; the downloaded copy was deleted.
exit /b 0

:END
echo.
pause
endlocal & exit /b %EXITCODE%
