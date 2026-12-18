@echo off
chcp 65001 >nul
title Cloudflare Tunnel - web khach (cong 48300)
rem Thuong KHONG can file nay: Mo-App-5-Chrome.cmd da tu chay duong ham co dinh cung app.
rem File nay chi de chay duong ham rieng (khi app dang chay) hoac tao link tam trycloudflare de thu.
set "CF=%~dp0tools\cloudflared.exe"
if not exist "%CF%" set "CF=%~dp0..\tools\cloudflared.exe"
if not exist "%CF%" (
  where cloudflared >nul 2>nul
  if errorlevel 1 (
    echo Khong thay cloudflared.exe. Dat file vao D:\EdusoftTool\tools\cloudflared.exe roi mo lai.
    pause
    exit /b 1
  )
  set "CF=cloudflared"
)
if exist "%~dp0data\cloudflare-tunnel.token" (
  echo Chay duong ham co dinh ^(ten mien rieng^) tro vao http://127.0.0.1:48300 ...
  "%CF%" tunnel --no-autoupdate run --token-file "%~dp0data\cloudflare-tunnel.token"
) else (
  echo Chua co token duong ham co dinh ^(chay Luu-Token-Tunnel.cmd^). Tao link tam trycloudflare de thu...
  echo Link https://....trycloudflare.com se hien ben duoi. KHONG BAO GIO tro tunnel vao cong 48200.
  "%CF%" tunnel --no-autoupdate --url http://127.0.0.1:48300
)
pause
