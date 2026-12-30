@echo off
REM HUB-NATIVE - control the Restaurant OS hub: hub status ^| start ^| stop ^| restart ^| update ^| logs ^| uninstall
setlocal
set "CMDNAME=%~1"
if "%CMDNAME%"=="" set "CMDNAME=status"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0hub.ps1" %CMDNAME%
