@echo off
chcp 65001 >nul
title 记忆失星馆 · 发布上线
cd /d "%~dp0"
if exist "C:\Program Files\nodejs\node.exe" (
  "C:\Program Files\nodejs\node.exe" publish.mjs
) else (
  node publish.mjs
)
echo.
pause