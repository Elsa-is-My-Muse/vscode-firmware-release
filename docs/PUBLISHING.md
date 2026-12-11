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

The repository owner must create or confirm a Visual Studio Marketplace publisher with the ID **`elsa-tools`**, and have permission to publish under it. Sign in at the [publisher management page](https://marketplace.visualstudio.com/manage) with your Microsoft account. A GitHub login or the publisher string in `package.json` does not establish Marketplace publisher ownership. If this ID belongs to somebody else, select your own publisher ID and deliberately update the extension identity before publishing.

仓库所有者先用 Microsoft 账号登录[发布者管理页面](https://marketplace.visualstudio.com/manage)，创建或确认 ID 为 **`elsa-tools`** 的发布者，并拥有发布权限。GitHub 的登录状态不能替代 Marketplace 发布者身份。如果该 ID 已被他人占用，需要选择自己的 ID 并同步修改扩展身份。

### Recommended: GitHub Actions Trusted Publishing / 推荐：可信发布

The repository includes [a manual publishing workflow](../.github/workflows/publish-marketplace.yml). It uses OpenID Connect (OIDC), so no Marketplace PAT or repository publishing secret is required. Microsoft's current guidance recommends federated publishing; global Azure DevOps PATs were retired on December 1, 2026.

仓库已配置手动触发的 OIDC 发布流程，无需保存 Marketplace PAT 或向仓库添加发布密钥。微软当前推荐联合身份发布；Azure DevOps 的全局 PAT 已于 2026 年 12 月 1 日停用。

Under your publisher, open **Trusted Publishing**, choose **Create**, and enter:

| Marketplace field | Value |
| --- | --- |
| Policy name | `firmware-release-github` |
| Repository owner | `Elsa-is-My-Muse` |
| Repository | `vscode-firmware-release` |
| Workflow | `publish-marketplace.yml` |
| Environment | Leave empty; this workflow does not use a GitHub environment. |

在发布者的 **Trusted Publishing** 页面按上表创建策略。`Workflow` 只填写文件名；`Environment` 留空，必须与流程的实际配置一致。

Then open the repository's **Actions → Publish to VS Code Marketplace → Run workflow** on the default branch:

1. Enter an existing stable release tag, such as `v0.2.0`.
2. For validation only, enable `dry_run`. It installs locked development dependencies, runs the tests, and builds the VSIX without submitting it.
3. To publish, leave `dry_run` disabled. The workflow checks out the requested tag, verifies `elsa-tools.firmware-release` and the matching version, runs tests during packaging, and submits the resulting VSIX with `vsce publish --oidc`.

创建策略后，在仓库的 **Actions → Publish to VS Code Marketplace → Run workflow** 中填写现有版本标签。勾选 `dry_run` 只验证和打包；取消勾选才会提交商店。流程仅能手动启动，现有 CI 不会自动上架。

A successful upload can still be followed by Marketplace validation. Confirm that the exact extension listing is public and installable before announcing store availability or changing the README installation status. Each subsequent upload needs a new version; do not reuse an already published version.

上传成功后仍可能需要等待 Marketplace 验证。确认真实页面公开且可安装后，再更新 README 的商店安装说明。后续更新需要递增版本号。

### Alternative: upload the existing VSIX / 也可直接上传 VSIX

Sign in to the publisher management page, select your publisher, choose **New extension → Visual Studio Code**, and upload `firmware-release-0.2.0.vsix` from the GitHub Release. This is an alternative when you prefer not to configure Trusted Publishing.

也可以登录发布者管理页面，在自己的发布者下选择 **New extension → Visual Studio Code**，上传 GitHub Release 提供的 `firmware-release-0.2.0.vsix`。

The project keeps its existing `UNLICENSED` designation. This publishing setup does not select or grant a new source license.

当前继续保留 `UNLICENSED` 标识；本次发布配置不替项目选择新的源码许可证。

- [Microsoft: Publishing extensions](https://code.visualstudio.com/api/working-with-extensions/publishing-extension)
- [Microsoft: Marketplace Trusted Publishing](https://aka.ms/vsm/trustedpublishing)
- [Microsoft: Retirement of global Personal Access Tokens](https://devblogs.microsoft.com/devops/retirement-of-global-personal-access-tokens-in-azure-devops/)
