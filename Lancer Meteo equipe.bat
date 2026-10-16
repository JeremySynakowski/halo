@echo off
rem Lance Meteo equipe via WSL : aucune signature numerique necessaire.
rem La fenetre reste ouverte, reduite, tant que l'outil tourne : la fermer arrete l'outil.
if not "%~1"=="reduit" (
  start "Meteo equipe" /min "%~f0" reduit
  exit /b
)
title Meteo equipe - fermer cette fenetre arrete l'outil
wsl.exe --cd "%~dp0." -- ./lancer.sh
if errorlevel 1 (
  echo.
  echo Le lancement a echoue. WSL est-il installe ?
  pause
)
