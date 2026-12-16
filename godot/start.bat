@echo off
rem KILLING FLOOR 2 - GODOT EDITION / launch the game window directly
setlocal
set "GODOT=C:\Users\sinwang\WorkBuddy\2026-11-05-11-31-23\tools\godot\Godot_v4.7.2-stable_win64.exe"
if not exist "%GODOT%" (
  echo [ERROR] Godot 4.7.2 not found:
  echo   %GODOT%
  echo Edit the GODOT variable in this file if you moved the engine.
  pause
  exit /b 1
)
cd /d "%~dp0"
echo Starting KILLING FLOOR 2 - GODOT EDITION ...
echo WASD move  /  Mouse aim + LMB fire  /  RMB ADS  /  R reload
echo 1-3 or wheel switch weapon  /  Shift sprint  /  Space jump
echo F flashlight  /  E ZED-TIME  /  ESC pause
start "" "%GODOT%" --path . --rendering-method forward_plus --rendering-driver vulkan
