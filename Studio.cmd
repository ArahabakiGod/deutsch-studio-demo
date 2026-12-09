@echo off
chcp 65001 >nul
title Deutsch Studio
cd /d "%~dp0"
python studio\server.py %*
if errorlevel 1 pause
