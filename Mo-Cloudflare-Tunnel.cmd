@echo off
chcp 65001 >nul
title Cloudflare Tunnel - web khach (cong 48300)
where cloudflared >nul 2>nul
if errorlevel 1 (
  echo Chua cai cloudflared. Mo PowerShell va chay:  winget install Cloudflare.cloudflared
  echo Cai xong mo lai file nay.
  pause
  exit /b 1
)
echo Dang tao link HTTPS cong khai cho web khach (http://127.0.0.1:48300)...
echo Link dang https://....trycloudflare.com se hien ben duoi. KHONG BAO GIO tro tunnel vao cong 48200.
cloudflared tunnel --no-autoupdate --url http://127.0.0.1:48300
pause
