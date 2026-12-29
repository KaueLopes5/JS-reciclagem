@echo off
title Instalar JS Reciclagem
if not exist "%~dp0instalador\instalar.ps1" (
  echo.
  echo  Abra a pasta extraida antes de instalar:
  echo  clique com o botao direito no arquivo ZIP e escolha "Extrair tudo".
  echo.
  pause
  exit /b 1
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0instalador\instalar.ps1"
echo.
pause
