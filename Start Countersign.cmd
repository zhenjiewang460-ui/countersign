@echo off
rem Opens Countersign from this folder. It needs Node.js 22 or later and no internet.
rem Always start it this way, because the trial's log belongs to this address.
where node >nul 2>nul || (echo Please install Node.js 22 or later from nodejs.org, then try again. & pause & exit /b 1)
echo Keep this window open while you use Countersign.
node "%~dp0tools\serve.mjs" "%~dp0site" 8080 --open
pause
