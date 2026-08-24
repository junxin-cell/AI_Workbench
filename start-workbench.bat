@echo off
chcp 65001 >nul
cd /d "%~dp0"
if exist "D:\ubuntu\node.js\node.exe" (
  set NODE_EXE="D:\ubuntu\node.js\node.exe"
) else (
  set NODE_EXE=node
)

echo ============================================
echo   个人工作台启动中...
echo ============================================

REM 清理旧实例：杀掉占用 3456 端口的进程和旧隧道（防止重复启动导致文件锁定 EPERM）
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3456 ^| findstr LISTENING') do taskkill /f /pid %%a >nul 2>&1
taskkill /f /im cloudflared.exe >nul 2>&1
timeout /t 1 /nobreak >nul

REM 启动本地服务（后台）
start /b "" %NODE_EXE% server.js

REM 等待服务就绪
timeout /t 2 /nobreak >nul

REM 启动公网隧道（后台，日志写入 tunnel-log.txt）
if exist "bin\cloudflared.exe" (
  echo 正在建立公网隧道（约需 10 秒）...
  start /b "" bin\cloudflared.exe tunnel --url http://localhost:3456 --no-autoupdate > tunnel-log.txt 2>&1
  timeout /t 10 /nobreak >nul
  echo 公网地址已写入 tunnel-log.txt（搜 trycloudflare.com）
) else (
  echo [提示] 未找到 bin\cloudflared.exe，跳过公网隧道
)

echo.
echo ============================================
echo   本机访问:  http://localhost:3456
echo   手机访问:  打开 tunnel-log.txt 查找 trycloudflare.com 地址
echo              或访问 http://localhost:3456/qr-tunnel.svg 扫码
echo ============================================
echo.
start "" "http://localhost:3456"
echo 按任意键关闭工作台（本地服务+隧道将一起退出）...
pause >nul
REM 结束本脚本启动的进程
taskkill /f /im cloudflared.exe >nul 2>&1
for /f "tokens=5" %%a in ('netstat -ano ^| findstr :3456 ^| findstr LISTENING') do taskkill /f /pid %%a >nul 2>&1
