@echo off
setlocal
set "EXTENSION_PACKAGE=%~dp0firmware-release-0.1.3.vsix"
if not exist "%EXTENSION_PACKAGE%" (
    echo [ERROR] Download firmware-release-0.1.3.vsix from the repository Releases page first.
    exit /b 1
)
where code >nul 2>&1
if errorlevel 1 (
    echo [ERROR] VS Code CLI was not found. Use Extensions: Install from VSIX.
    exit /b 1
)
call code --install-extension "%EXTENSION_PACKAGE%" --force
exit /b %ERRORLEVEL%
