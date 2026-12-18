@echo off
chcp 65001 >nul
setlocal
title IU Helper - App dang ky ho hoc phan (5 Chrome)
set "NODE=C:\Users\Dell\AppData\Local\nodejs-hf\node.exe"
if not exist "%NODE%" set "NODE=node"
echo ============================================================
echo   IU HELPER - APP DANG KY HO HOC PHAN (5 CHROME)
echo   Bang dieu khien : http://127.0.0.1:48200  (chi may nay)
echo   Web cho khach   : http://127.0.0.1:48300  -^> https://iuhelper.id.vn
echo   Duong ham Cloudflare tu chay cung app (can data\cloudflare-tunnel.token)
echo   Dong cua so nay = tat app (mat khau trong RAM bi xoa)
echo ============================================================
"%NODE%" "%~dp0app\start-chrome-app.js" --open-ui
if errorlevel 1 pause
