@echo off
chcp 65001 >nul
set "NODE=C:\Users\Dell\AppData\Local\nodejs-hf\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" "%~dp0tests\unit_app.js"
pause
