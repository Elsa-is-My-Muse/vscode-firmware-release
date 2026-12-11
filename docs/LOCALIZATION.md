# Localization / 本地化

[English README](../README.md) · [中文说明](../README.zh-CN.md)

The interface follows VS Code's display language. Supported locales are English (`en`, default), Simplified Chinese (`zh-cn`), and Traditional Chinese (`zh-tw`). Other languages use English. Build-script output and technical identifiers remain under each project's control.

扩展界面跟随 VS Code 显示语言，支持英文、简体中文和繁体中文；其他语言回退到英文。工程脚本输出、命令 ID、参数和配置字段不随翻译变化。

## Files / 文件

| Purpose / 用途 | English source / 英文源文案 | Translations / 翻译 |
| --- | --- | --- |
| Extension metadata and commands / 元数据与命令 | `package.nls.json` | `package.nls.zh-cn.json`, `package.nls.zh-tw.json` |
| Runtime interface / 运行界面 | Literal strings passed to `vscode.l10n.t` and `l10n/bundle.l10n.json` | `l10n/bundle.l10n.zh-cn.json`, `l10n/bundle.l10n.zh-tw.json` |

`package.json` uses `%key%` references for metadata and commands and declares `"l10n": "./l10n"`. VS Code loads runtime bundles through its built-in `vscode.l10n` API. No additional runtime translation dependency is needed.

`package.json` 使用 `%key%` 引用静态文案，并通过 `"l10n": "./l10n"` 声明运行时翻译目录。运行时采用 VS Code 内置的 `vscode.l10n`，不增加翻译运行时依赖。

## Add a language / 新增语言

1. Copy `package.nls.json` to `package.nls.<locale>.json` and translate its values.
2. Copy `l10n/bundle.l10n.json` to `l10n/bundle.l10n.<locale>.json` and translate its values while keeping the English keys.
3. Preserve each `{0}`, `{1}`, and other numbered placeholder, even when word order changes. Keep command IDs, filenames, and version strings unchanged.
4. Add the locale to `test/localization.test.js`, extend the runtime language fixtures in `test/extension.test.js`, and update the supported-language tables in both READMEs.
5. Run `npm test` and `npm run package`. Inspect the VSIX as a ZIP to confirm both catalogs are included.
6. Test the packaged extension in VS Code with the corresponding display-language pack and restart the application after switching languages.

新增语言时，复制静态和运行时英文目录并翻译值，保留键名与占位符；随后更新语言测试和文档，通过测试与打包后，再用对应 VS Code 语言包验证。

## Compatibility / 兼容性

- Extension and command IDs stay the same when languages change.
- Existing English workspace task names continue to be recognized in localized interfaces. Names translated into the current locale are also recognized.
- Build helpers expose stable error codes. The extension translates known restrictions before showing them. Unexpected errors retain their original diagnostic details inside a localized failure message.
- Test coverage checks catalog keys, placeholders, fallback behavior, translated actions, and task completion. Unit tests use a mocked host. Release validation also runs an isolated VS Code extension host with the corresponding display-language packs.

扩展 ID 和命令 ID 保持不变；原有英文任务仍然可用。构建辅助代码通过稳定错误码向界面提供可翻译的限制提示，未知错误保留原始诊断信息。单元测试使用模拟宿主；发布验证另外使用独立 VS Code 扩展宿主和对应显示语言包。

## References / 参考

- [Microsoft localization tooling and manifest translation](https://github.com/microsoft/vscode-l10n)
- [Official extension localization sample](https://github.com/microsoft/vscode-extension-samples/tree/main/l10n-sample)
- [VS Code localization API](https://code.visualstudio.com/api/references/vscode-api#l10n)
