@echo off
setlocal
pushd "%~dp0"
chcp 65001 >nul
if not exist "launch-local.mjs" (
  echo Extract the entire pku-volunteer ZIP before running this file.
  pause
  exit /b 1
)
where.exe node.exe >nul 2>nul
if errorlevel 1 (
  echo Node.js is missing from PATH. Install Node.js 22.16 or later, then reopen this file.
  pause
  exit /b 1
)
node -e "const [major,minor]=process.versions.node.split('.').map(Number); process.exit(major>22||major===22&&minor>=16?0:1)"
if errorlevel 1 (
  echo This platform requires Node.js 22.16 or later.
  pause
  exit /b 1
)
node "launch-local.mjs"
set "PLATFORM_EXIT=%errorlevel%"
if not "%PLATFORM_EXIT%"=="0" pause
popd
exit /b %PLATFORM_EXIT%
