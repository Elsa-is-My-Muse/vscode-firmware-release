# Firmware Release

**Build, package, and locate firmware releases from VS Code.**

**English** · [简体中文](README.zh-CN.md)

Firmware Release is a lightweight VS Code extension that calls your project's own `build_release.bat` from the status bar, Explorer toolbar, or Command Palette. It discovers the source version, tracks task completion, and reveals the latest matching release ZIP.

- Full builds, optional incremental builds, and environment checks.
- Multi-root project selection and automatic version refresh.
- **English, Simplified Chinese, and Traditional Chinese** interfaces, following VS Code's display language.
- Project-local build scripts and configuration; no firmware sources, compilers, or credentials are bundled.

## Installation

**Distribution status (December 11, 2026): GitHub Releases / VSIX. This extension is not currently listed on Visual Studio Marketplace.** The extension ID is `elsa-tools.firmware-release`; setting a publisher in `package.json` does not publish it.

1. Open [GitHub Releases](https://github.com/Elsa-is-My-Muse/vscode-firmware-release/releases/latest) and download `firmware-release-0.2.0.vsix`.
2. In VS Code, run **Extensions: Install from VSIX...** and select the downloaded file.
3. Reload the window if prompted. Open a trusted Windows firmware workspace with the build entry and version header described below.

Alternatively, use the VS Code CLI:

```powershell
code --install-extension .\firmware-release-0.2.0.vsix --force
```

You can also download the release's `install.bat`, place it beside the VSIX, and run it. Disable any older extension installed under a different ID if it creates a duplicate release button.

VS Code **1.85 or later** is required. Firmware task execution requires **Windows** and your existing compiler/toolchain. Node.js 22 is a development requirement, not a separate installation requirement for extension users.

## Display language

| VS Code display language | Extension interface | Status bar example |
| --- | --- | --- |
| English (`en`) | English | `Release V1.2.3` |
| 简体中文 (`zh-cn`) | Simplified Chinese | `发布 V1.2.3` |
| 繁體中文 (`zh-tw`) | Traditional Chinese | `發行 V1.2.3` |
| Other languages | English fallback | `Release V1.2.3` |

Use **Configure Display Language** in the Command Palette, select a language (install its language pack if prompted), and restart VS Code. Command titles, status text, tooltips, project selection, task names, notifications, and ZIP actions follow that setting. Output written by your build scripts remains in the language used by those scripts.

For translation files and contribution instructions, see [Localization](docs/LOCALIZATION.md).

## Project setup

Your workspace needs a `build_release.bat` entry point. The script owns compilation, packaging, logging, and exit codes:

- No arguments: build and package a complete release.
- `--check`: check the build environment without compiling.
- `--incremental`: optional incremental build and packaging.
- Return `0` only on success; return a nonzero exit code on failure.

Version macros are read from `version_user.h` in `include`, `src`, `applications`, the workspace root, or a board directory below `bsp`. A unique macro prefix is inferred automatically:

```c
#define APP_VERSION_MAJOR 1
#define APP_VERSION_MINOR 2
#define APP_VERSION_PATCH 3
```

The status bar displays `V1.2.3`. Version components must be decimal integers from 0 to 255. A project with multiple version headers needs an explicit selection.

For custom layouts, add a **local** `firmware-release.json` at your workspace root:

```json
{
  "versionHeader": "include/version_user.h",
  "versionPrefix": "APP_VERSION",
  "supportsIncremental": true,
  "archivePattern": "device_*.zip"
}
```

All fields are optional. Header paths stay inside the workspace. Incremental support is inferred from `--incremental` in the batch entry or its directly referenced local scripts; use the explicit setting when a project needs different behavior.

`FIRMWARE_BUILD_NO_PAUSE=1` is supplied to scripts. Other `%...BUILD_NO_PAUSE%` variables used in local batch wrappers are discovered automatically, without a built-in list of project names.

## Commands

| Command ID | English title | 简体中文 | 繁體中文 |
| --- | --- | --- | --- |
| `firmwareRelease.build` | Firmware: Build and Release | 固件：编译并打包发布 | 韌體：建置並封裝發行版本 |
| `firmwareRelease.incremental` | Firmware: Incremental Release | 固件：增量编译并打包 | 韌體：增量建置並封裝 |
| `firmwareRelease.check` | Firmware: Check Build Environment and Version | 固件：检查编译环境和版本 | 韌體：檢查建置環境與版本 |
| `firmwareRelease.reveal` | Firmware: Show Latest Release Package | 固件：查看最新发布包 | 韌體：顯示最新發行套件 |

The status bar and Explorer package button trigger a full build. The incremental command is enabled only when the project supports it. Command IDs and script flags are independent of the display language.

Native workspace tasks ending in `Build and Release`, `Incremental Release`, or `Check Build Environment`, optionally preceded by a `prefix:`, receive the same completion notifications. Their translated equivalents in the current display language are also recognized. Existing English task names remain supported in every language. A release task must return a failure code if compilation or packaging fails.

Only one extension-triggered task runs at a time. Existing terminal logs remain available after failure. In multi-root workspaces, the active editor selects the project; otherwise a project picker appears.

ZIP discovery searches the workspace root for versioned filenames. Set `archivePattern` when releases for multiple products share a directory. Project-specific paths, macros, and scripts belong in each firmware project.

## Development

Requires Node.js 22 or later:

```text
npm ci --ignore-scripts
npm test
npm run package
```

The generated `firmware-release-0.2.0.vsix` stays in the repository root and is ignored by Git. Packaging runs the tests through `vscode:prepublish`. Tests use temporary sample projects and a mocked VS Code host; they do not compile firmware. CI runs on Windows and Linux; firmware task execution itself remains Windows-only.

- [Localization and adding a language](docs/LOCALIZATION.md)
- [Packaging and Marketplace publication](docs/PUBLISHING.md)
- [Changelog](CHANGELOG.md)

## License

No open-source license has been granted. Public visibility does not grant additional reuse or distribution rights. The package retains its existing `UNLICENSED` designation.
