@echo off
rem Double-click to start SupportFlow AI. Closing this window stops it.
title SupportFlow AI - keep this window open
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0start.ps1" -Open
if errorlevel 1 pause
