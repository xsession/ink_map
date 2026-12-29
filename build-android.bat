@echo off
rem Builds the InkMap app for Android: android\app\build\outputs\apk\debug\app-debug.apk
rem Needs Node 22.18 or newer, a JDK 21 and the Android SDK (platform 36). Set JAVA_HOME and ANDROID_HOME first.
setlocal
cd /d "%~dp0"
if "%ANDROID_HOME%"=="" set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
if not exist "%ANDROID_HOME%\platforms" ( echo The Android SDK was not found at %ANDROID_HOME%. Set ANDROID_HOME to where it is. & exit /b 1 )
if not exist node_modules call npm install || exit /b 1
call npm run android:sync || exit /b 1
cd android
call gradlew.bat assembleDebug || exit /b 1
echo Built: %~dp0android\app\build\outputs\apk\debug\app-debug.apk
