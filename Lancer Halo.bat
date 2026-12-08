@echo off
rem Lance Halo avec le node.exe officiel fourni dans le dossier "node" :
rem aucune installation, aucune signature numerique necessaire.
rem La fenetre reste ouverte, reduite, tant que l'outil tourne : la fermer arrete l'outil.
if not "%~1"=="reduit" (
  start "Halo" /min "%~f0" reduit
  exit /b
)
title Halo - fermer cette fenetre arrete l'outil
set "NODE=%~dp0node\node.exe"
if not exist "%NODE%" set "NODE=node"
if "%NODE%"=="node" (
  where node >nul 2>&1 || (
    echo Node.js est introuvable. Telechargez le paquet Halo.zip dans les Releases GitHub du projet,
    echo ou installez Node.js 22.15 ou plus recent.
    pause
    exit /b 1
  )
)
"%NODE%" --use-system-ca "%~dp0server\main.js"
if errorlevel 1 (
  echo.
  echo Le lancement a echoue. Consultez meteo-equipe-donnees\journal.log
  pause
)
