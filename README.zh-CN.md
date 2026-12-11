# Firmware Release · 固件发布

**在 VS Code 中编译、打包并定位固件发布包。**

[English](README.md) · **简体中文**

Firmware Release 是一个轻量级 VS Code 扩展，可通过状态栏、资源管理器工具栏或命令面板调用当前工程的 `build_release.bat`。扩展读取源码版本号，跟踪任务完成状态，并定位匹配的最新发布 ZIP。

- 全量编译、可选增量编译与环境检查。
- 多文件夹工作区选择与版本号自动刷新。
- **英文、简体中文、繁体中文**界面，自动跟随 VS Code 显示语言。
- 编译脚本与配置保留在各固件工程内；扩展不捆绑固件源码、编译器或凭据。

## 安装

**发布状态（2026 年 12 月 11 日）：通过 GitHub Releases 提供 VSIX，目前尚未上架 Visual Studio Marketplace。** 扩展 ID 为 `elsa-tools.firmware-release`；在 `package.json` 中填写 publisher 不等于已经发布到商店。

1. 打开 [GitHub Releases](https://github.com/Elsa-is-My-Muse/vscode-firmware-release/releases/latest)，下载 `firmware-release-0.2.0.vsix`。
2. 在 VS Code 命令面板运行 **Extensions: Install from VSIX...（扩展：从 VSIX 安装…）**，选择该文件。
3. 根据提示重新加载窗口，打开已信任的 Windows 固件工作区，并按下文配置编译入口和版本头文件。

也可以使用 VS Code 命令行：

```powershell
code --install-extension .\firmware-release-0.2.0.vsix --force
```

或者下载 Release 附带的 `install.bat`，与 VSIX 放在同一目录后运行。如果安装过其他 ID 的旧扩展并出现重复按钮，请停用旧扩展。

需要 **VS Code 1.85 或以上版本**。实际执行编译任务需要 **Windows** 和工程原有的编译工具链。Node.js 22 仅用于扩展开发，普通用户无需为此单独安装 Node.js。

## 界面语言

| VS Code 显示语言 | 扩展界面 | 状态栏示例 |
| --- | --- | --- |
| English（`en`） | 英文 | `Release V1.2.3` |
| 简体中文（`zh-cn`） | 简体中文 | `发布 V1.2.3` |
| 繁體中文（`zh-tw`） | 繁体中文 | `發行 V1.2.3` |
| 其他语言 | 回退到英文 | `Release V1.2.3` |

在命令面板运行 **Configure Display Language（配置显示语言）**，选择目标语言；按提示安装对应语言包并重启 VS Code。命令标题、状态栏、悬浮提示、工程选择、任务名称、通知和 ZIP 操作都会跟随显示语言。编译脚本自身输出的日志继续使用脚本原有的语言。

翻译文件与新增语言的方法见[本地化说明](docs/LOCALIZATION.md)。

## 工程接入

工作区根目录需要有 `build_release.bat`。工程脚本负责实际编译、打包、日志和退出码：

- 无参数：全量编译并打包发布。
- `--check`：检查环境，不执行编译。
- `--incremental`：可选的增量编译和打包。
- 仅成功时返回 `0`，失败时返回非零退出码。

扩展从 `include`、`src`、`applications`、工作区根目录或 `bsp` 下板级目录中的 `version_user.h` 读取版本号，并自动推断唯一的宏前缀：

```c
#define APP_VERSION_MAJOR 1
#define APP_VERSION_MINOR 2
#define APP_VERSION_PATCH 3
```

对应版本号为 `V1.2.3`。各版本分量必须是 0–255 范围内的十进制整数。存在多个可用版本头文件时，需要显式选择。

对于自定义目录结构，可在工程根目录添加**本地** `firmware-release.json`：

```json
{
  "versionHeader": "include/version_user.h",
  "versionPrefix": "APP_VERSION",
  "supportsIncremental": true,
  "archivePattern": "device_*.zip"
}
```

各字段均可选。头文件路径必须位于工作区内。增量支持根据入口批处理及其直接引用的本地脚本中是否包含 `--incremental` 推断；需要覆盖自动判断时，显式设置 `supportsIncremental`。

扩展向脚本传入 `FIRMWARE_BUILD_NO_PAUSE=1`，还会自动发现批处理包装脚本使用的其他 `%...BUILD_NO_PAUSE%` 变量，无需在扩展中维护产品名单。

## 操作

| 命令 ID | 简体中文 | English | 繁體中文 |
| --- | --- | --- | --- |
| `firmwareRelease.build` | 固件：编译并打包发布 | Firmware: Build and Release | 韌體：建置並封裝發行版本 |
| `firmwareRelease.incremental` | 固件：增量编译并打包 | Firmware: Incremental Release | 韌體：增量建置並封裝 |
| `firmwareRelease.check` | 固件：检查编译环境和版本 | Firmware: Check Build Environment and Version | 韌體：檢查建置環境與版本 |
| `firmwareRelease.reveal` | 固件：查看最新发布包 | Firmware: Show Latest Release Package | 韌體：顯示最新發行套件 |

状态栏和资源管理器中的打包按钮执行全量编译。仅在工程支持增量编译时启用增量命令。命令 ID 与脚本参数不随界面语言变化。

工作区原有任务的名称若以 `Build and Release`、`Incremental Release` 或 `Check Build Environment` 结尾，可带 `prefix:` 前缀，也会获得完成提示。当前显示语言对应的任务名称同样受支持；原有英文任务名称在所有界面语言下继续有效。编译或打包失败时，工程任务必须返回非零退出码。

扩展同时只启动一个任务，失败后终端日志保留。多文件夹工作区优先使用当前编辑器所在工程，否则显示工程选择列表。

默认在工作区根目录查找带版本号的 ZIP。同一目录包含多个产品的发布包时，请设置 `archivePattern`。工程专用路径、宏和脚本保留在各自工程中。

## 开发

需要 Node.js 22 或以上版本：

```text
npm ci --ignore-scripts
npm test
npm run package
```

生成的 `firmware-release-0.2.0.vsix` 位于仓库根目录，已由 Git 忽略。打包通过 `vscode:prepublish` 自动执行测试。测试使用临时示例工程和模拟 VS Code 宿主，不编译实际固件。CI 覆盖 Windows 和 Linux；固件编译任务本身仍仅支持 Windows。

- [本地化与新增语言](docs/LOCALIZATION.md)
- [打包与扩展商店发布](docs/PUBLISHING.md)
- [更新日志](CHANGELOG.md)

## 许可

当前未授予开源许可证。仓库公开可见不代表额外授予复用或再分发权利；扩展继续使用原有的 `UNLICENSED` 标识。
