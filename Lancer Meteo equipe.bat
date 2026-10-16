@echo off
rem Lance Meteo equipe avec le node.exe officiel fourni dans le dossier "node" :
rem aucune installation, aucune signature numerique necessaire.
rem La fenetre reste ouverte, reduite, tant que l'outil tourne : la fermer arrete l'outil.
if not "%~1"=="reduit" (
  start "Meteo equipe" /min "%~f0" reduit
  exit /b
)
title Meteo equipe - fermer cette fenetre arrete l'outil
set "NODE=%~dp0node\node.exe"
if not exist "%NODE%" set "NODE=node"
"%NODE%" --use-system-ca "%~dp0server\main.js"
if errorlevel 1 (
  echo.
  echo Le lancement a echoue. Consultez meteo-equipe-donnees\journal.log
  pause
)
