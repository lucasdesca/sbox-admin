@echo off
rem sboxAdmin for Windows. Double-click: the panel starts in its own window and opens in your browser.
rem From a terminal: sboxAdmin.cmd new-code (lost password), stop-panel (clean stop), version.
if not "%~1"=="" goto command
start "sboxAdmin" "%~dp0node\node.exe" "%~dp0app\src\main.js" serve --open
exit /b

:command
"%~dp0node\node.exe" "%~dp0app\src\main.js" %*
