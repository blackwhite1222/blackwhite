@echo off
chcp 65001 >nul
title 记忆星象馆 · 本地保存（关掉这个窗口就停止保存）
cd /d "%~dp0"
if exist "C:\Program Files\nodejs\node.exe" (
  "C:\Program Files\nodejs\node.exe" local-save.mjs
) else (
  node local-save.mjs
)
if errorlevel 1 pause
