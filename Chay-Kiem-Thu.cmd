@echo off
chcp 65001 >nul
set "NODE=C:\Users\Dell\AppData\Local\nodejs-hf\node.exe"
if not exist "%NODE%" set "NODE=node"
rem Tệp tạm của kiểm thử để trên ổ D, không ghi vào ổ C
set "TEMP=D:\EdusoftTool\gpt-3.3\_deploy21\tmp"
set "TMP=%TEMP%"
if not exist "%TEMP%" mkdir "%TEMP%"
"%NODE%" "%~dp0tests\unit_app.js"
"%NODE%" "%~dp0tests\unit_tunnel.js"
"%NODE%" "%~dp0tests\unit_chiu_tai.js"
"%NODE%" "%~dp0tests\unit_gio.js"
"%NODE%" "%~dp0tests\unit_cart.js"
"%NODE%" "%~dp0tests\unit_ket.js"
"%NODE%" "%~dp0tests\unit_iugen.js"
"%NODE%" "%~dp0tests\unit_dieu_phoi.js"
"%NODE%" "%~dp0tests\unit_gio_api.js"
"%NODE%" "%~dp0tests\unit_bang_dieu_khien.js"
"%NODE%" "%~dp0tests\unit_ocr_ctdt.js"
pause
