# Packaging and publication / 打包与发布

[English README](../README.md) · [中文说明](../README.zh-CN.md)

## Current distribution / 当前发布方式

As checked on **December 11, 2026**, `elsa-tools.firmware-release` is distributed through [GitHub Releases](https://github.com/Elsa-is-My-Muse/vscode-firmware-release/releases), not Visual Studio Marketplace. A GitHub repository, a VSIX, and a `publisher` field do not create a Marketplace listing.

截至 **2026 年 12 月 11 日**，本扩展通过 GitHub Releases 分发 VSIX，尚未上架 Visual Studio Marketplace。GitHub 发布和扩展商店发布是两个独立步骤。

## Build a VSIX / 生成安装包

Use Node.js 22 or later:

```text
npm ci --ignore-scripts
npm test
npm run package
```

The package script runs the test suite again through `vscode:prepublish` and creates `firmware-release-0.2.0.vsix`. The VSIX includes the English, Simplified Chinese, and Traditional Chinese catalogs. Firmware sources, test fixtures, `node_modules`, and the installer script are excluded.

打包会通过 `vscode:prepublish` 再次执行测试，生成包含三种界面语言的 `firmware-release-0.2.0.vsix`。安装包不包含固件源码、测试样例、开发依赖或安装脚本。

## Publish to GitHub Releases / 发布到 GitHub Releases

Create a release for the matching version tag and attach the generated VSIX and `install.bat`. Keep the manifest, lockfile, changelog, installer, and documented filenames in sync. This distribution supports **Extensions: Install from VSIX...** and `code --install-extension <file.vsix>`.

按对应版本标签创建 GitHub Release，附上 VSIX 和 `install.bat`；发布前同步版本号、锁文件、更新日志与安装文档。

## Publish to Marketplace / 上架扩展商店

The repository owner must have a Visual Studio Marketplace publisher and permission to publish under `elsa-tools`, or choose another publisher and update the extension identity deliberately. The existing publisher string does not establish ownership of that publisher account.

仓库所有者需要创建或确认 Visual Studio Marketplace 发布者，并拥有 `elsa-tools` 的发布权限。若更换 publisher，扩展 ID 也会改变，需要单独处理已有用户迁移。

Once publisher access and the distribution terms are confirmed, follow Microsoft's publishing guide and authenticate locally. With the repository's existing development dependencies installed, the CLI commands are:

```text
npx --no-install vsce login elsa-tools
npx --no-install vsce publish
```

These commands are maintainer actions; packaging and CI do not invoke them. Keep publisher credentials outside source control and never paste them into an issue or README. After publishing, verify the exact `elsa-tools.firmware-release` listing and update the installation instructions with its real Marketplace URL.

确认发布者权限与分发条款后，按官方指南完成本地认证和发布；打包命令与 CI 不会自动执行上架。发布后再核对真实商店页面并更新安装入口。

The project keeps its existing `UNLICENSED` designation. This localization update does not select or grant a new license.

本次多语言更新保留 `UNLICENSED`，未替项目选择或授予新许可证。

- [Microsoft: Publishing extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
