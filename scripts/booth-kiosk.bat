@echo off
rem Booth mode: open the site in Chrome kiosk mode (no taskbar, no address bar, no tabs)
rem Exit: Alt+F4
set URL=https://minimode.netlify.app/?booth
set CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe
if not exist "%CHROME%" set CHROME=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe
if not exist "%CHROME%" set CHROME=%LocalAppData%\Google\Chrome\Application\chrome.exe
if exist "%CHROME%" (
  start "" "%CHROME%" --kiosk --user-data-dir="%LocalAppData%\BodyArcadeBooth" --no-first-run --disable-session-crashed-bubble --overscroll-history-navigation=0 "%URL%"
) else (
  start "" msedge --kiosk "%URL%" --edge-kiosk-type=fullscreen --no-first-run
)
