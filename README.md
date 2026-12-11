# Firmware Release

A lightweight VS Code extension for building and packaging firmware through your own project-local scripts. No firmware sources, compiler binaries, credentials, or product-specific configuration are bundled.

在 VS Code 状态栏点击“发布 Vx.x.x”，即可调用当前工程的 `build_release.bat`。支持多文件夹工作区、源码版本显示、编译完成提示和定位发布 ZIP。

## Installation / 安装

Download `firmware-release-0.1.3.vsix` from this repository's **Releases** page. In VS Code, run **Extensions: Install from VSIX** and select the file, then reload the window. Alternatively, place the VSIX beside `install.bat` and run that script.

从本仓库 Releases 下载 VSIX，在 VS Code 扩展面板选择“从 VSIX 安装”。如果安装过其他名称的旧版插件，请先停用旧版，避免显示重复按钮。

The extension runs in trusted Windows workspaces. It does not install a compiler or publish to a marketplace.

## Project setup / 工程接入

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

## Commands / 操作

- Status bar or Explorer package button: full build and release.
- **Firmware: 增量编译并打包**: incremental release, when supported.
- **Firmware: 检查编译环境和版本**: environment check.
- **Firmware: 查看最新发布包**: reveal the newest matching versioned ZIP in the workspace root.

Native workspace tasks ending in `Build and Release`, `Incremental Release`, or `Check Build Environment`, optionally preceded by a `prefix:`, receive the same completion notifications. A release task must return a failure code if compilation or packaging fails.

Only one extension-triggered task runs at a time. Existing terminal logs remain available after failure. In multi-root workspaces, the active editor selects the project; otherwise a project picker appears.

默认在工作区根目录查找带版本号的 ZIP。目录中包含多个产品的发布包时，请设置 `archivePattern`，避免“查看最新发布包”选错文件。项目专用路径、宏和脚本留在各自工程中，无需提交到插件仓库。

## Development / 开发

Requires Node.js 22 or later:

```text
npm ci --ignore-scripts
npm test
npm run package
```

The generated VSIX stays in the repository root and is ignored by Git. Automated tests use temporary sample projects; they do not compile firmware. CI tests the extension on Windows and Linux; firmware task execution itself is Windows-only.

## License

No open-source license has been granted. Public visibility does not grant additional reuse or distribution rights. The package retains its existing `UNLICENSED` designation.
