@echo off
chcp 65001 >nul
title Luu token Cloudflare Tunnel (iuhelper.id.vn)
echo ============================================================
echo   LUU TOKEN DUONG HAM CLOUDFLARE (lam 1 lan)
echo   1. Mo trang Cloudflare: Networking ^> Tunnels ^> iuhelper-web
echo   2. Bam nut COPY canh dong "cloudflared.exe service install ..."
echo   3. Quay lai cua so nay, bam phim bat ky.
echo   Token chi luu tren may nay, trong data\ (khong len GitHub).
echo ============================================================
pause
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0app\luu-token-tunnel.ps1" -Out "%~dp0data\cloudflare-tunnel.token"
echo.
pause
