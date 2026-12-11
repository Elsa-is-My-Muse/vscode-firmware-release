'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Module = require('node:module');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const projectHelpers = require('../project');
const { readVersion, detectProject, buildCommand, latestArchive } = projectHelpers;

function header(prefix, major = 1, minor = 10, patch = 32) {
    return `#define ${prefix}_MAJOR ${major}\r\n#define ${prefix}_MINOR ${minor}\r\n`
        + `#define ${prefix}_PATCH ${patch} // source version\r\n#define ${prefix}_RESER 99\r\n`;
}

function fixture(t, relative = 'include/version_user.h', prefix = 'APP_VERSION') {
    const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'firmware release test '));
    t.after(() => fs.rmSync(temporary, { recursive: true, force: true }));
    const root = path.join(temporary, 'project with spaces & symbols');
    fs.mkdirSync(path.dirname(path.join(root, relative)), { recursive: true });
    fs.writeFileSync(path.join(root, 'build_release.bat'), '@echo off\r\n'
        + (prefix === 'CONTROLLER_VERSION' ? '' : 'rem --incremental\r\n')
        + 'if not "%APP_BUILD_NO_PAUSE%"=="1" pause\r\nexit /b 0\r\n');
    fs.writeFileSync(path.join(root, relative), header(prefix));
    fs.writeFileSync(path.join(root, 'firmware-release.json'), JSON.stringify({
        archivePattern: prefix === 'CONTROLLER_VERSION' ? 'controller_v*.zip' : '*demo_firmware*.zip'
    }));
    return { root, project: detectProject(root) };
}

function mockHost(root, language = 'en', platform = 'win32') {
    const bundlePath = path.join(__dirname, '..', 'l10n', `bundle.l10n.${language}.json`);
    const bundle = fs.existsSync(bundlePath) ? JSON.parse(fs.readFileSync(bundlePath, 'utf8')) : {};
    const localize = (message, ...args) => (bundle[message] || message)
        .replace(/\{(\d+)\}/g, (placeholder, index) => String(args[Number(index)] ?? placeholder));
    const callbacks = new Map();
    const executions = [];
    const notices = [];
    const contexts = new Map();
    const patterns = [];
    const messages = [];
    const commandCalls = [];
    const responses = {};
    const picks = [];
    const events = {};
    const folder = { uri: { scheme: 'file', fsPath: root } };
    const disposable = () => ({ dispose() {} });
    const on = name => callback => { events[name] = callback; return disposable(); };
    const folders = [folder];
    const workspaceFolderForUri = uri => folders.find(item => uri.fsPath.startsWith(item.uri.fsPath + path.sep));
    const button = { ...disposable(), visible: false, show() { this.visible = true; }, hide() { this.visible = false; } };
    const vscode = {
        env: { language },
        l10n: { t: localize },
        StatusBarAlignment: { Left: 1 },
        TaskGroup: { Build: {} },
        TaskRevealKind: { Always: 1 },
        TaskPanelKind: { Dedicated: 2 },
        Uri: { file: fsPath => ({ fsPath }) },
        RelativePattern: class { constructor(folder, pattern) { Object.assign(this, { folder, pattern }); } },
        ProcessExecution: class { constructor(executable, args, options) { Object.assign(this, { executable, args, options }); } },
        Task: class { constructor(definition, scope, name, source, execution) { Object.assign(this, { definition, scope, name, source, execution }); } },
        window: {
            createStatusBarItem: () => button,
            onDidChangeActiveTextEditor: on('editor'),
            showWarningMessage: message => notices.push(message),
            showErrorMessage: message => notices.push(message),
            showInformationMessage: async (message, ...actions) => {
                notices.push(message);
                messages.push({ message, actions });
                return responses.information;
            },
            showQuickPick: async (items, options) => { picks.push({ items, options }); return items[0]; }
        },
        workspace: {
            isTrusted: true,
            workspaceFolders: folders,
            getWorkspaceFolder: workspaceFolderForUri,
            onDidChangeWorkspaceFolders: on('folders'),
            createFileSystemWatcher: pattern => {
                patterns.push(pattern.pattern);
                return { ...disposable(), onDidChange: disposable, onDidCreate: disposable, onDidDelete: disposable };
            }
        },
        tasks: {
            executeTask: async task => { const execution = { task }; executions.push(execution); return execution; },
            onDidStartTask: on('taskStart'),
            onDidEndTaskProcess: on('processEnd'),
            onDidEndTask: on('taskEnd')
        },
        commands: {
            registerCommand: (name, callback) => { callbacks.set(name, callback); return disposable(); },
            executeCommand: async (command, key, value) => {
                commandCalls.push({ command, key, value });
                if (command === 'setContext') {
                    contexts.set(key, value);
                }
            }
        }
    };
    const original = Module._load;
    Module._load = function (request, ...args) {
        if (request === './project') {
            // Use an explicit host platform so localization tests also run on Linux CI.
            return { ...projectHelpers, buildCommand: (project, mode) => buildCommand(project, mode, platform) };
        }
        return request === 'vscode' ? vscode : original.call(this, request, ...args);
    };
    let extension;
    try {
        delete require.cache[require.resolve('../extension')];
        extension = require('../extension');
    } finally {
        Module._load = original;
    }
    const context = { subscriptions: [] };
    extension.activate(context);
    return { vscode, callbacks, executions, notices, contexts, patterns, messages,
        commandCalls, responses, picks, events, button, context };
}

test('version parsing follows the three source macros and ignores comments and reserved bytes', () => {
    const prefix = 'APP_VERSION';
    assert.equal(readVersion(`/* ${header(prefix, 9)} */\n${header(prefix)}`, prefix), 'V1.10.32');
    for (const text of [header(prefix, 1, 10, 256), header(prefix, 1, 10, '32 + 1'),
        header(prefix) + `#define ${prefix}_PATCH 33\n`, '']) {
        assert.equal(readVersion(text, prefix), null);
    }
});

test('all five workspace layouts detect their source version and build capabilities', t => {
    for (const [relative, prefix, product] of [
        ['include/version_user.h', 'APP_VERSION', 'demo_firmware'],
        ['include/version_user.h', 'BOARD_VERSION', 'other_firmware'],
        ['applications/version_user.h', 'BOARD_VERSION', 'board_firmware'],
        ['bsp/vendor/board/applications/version_user.h', 'BOARD_VERSION', 'board_firmware'],
        ['src/version_user.h', 'CONTROLLER_VERSION', 'controller']
    ]) {
        const { project } = fixture(t, relative, prefix);
        assert.equal(project.version, 'V1.10.32');
        assert.equal(project.label, 'project with spaces & symbols');
        assert.equal(project.supportsIncremental, prefix !== 'CONTROLLER_VERSION');
    }
});

test('folders without a matching firmware header or build entry are ignored', t => {
    const { root } = fixture(t);
    fs.unlinkSync(path.join(root, 'build_release.bat'));
    assert.equal(detectProject(root), null);
    fs.writeFileSync(path.join(root, 'build_release.bat'), '');
    fs.writeFileSync(path.join(root, 'include/version_user.h'), '#define OTHER_VERSION 1');
    assert.equal(detectProject(root), null);
});

test('commands use the selected entry, propagate arguments and suppress interactive pauses', t => {
    const { project } = fixture(t);
    for (const [mode, flags] of [['release', []], ['incremental', ['--incremental']], ['check', ['--check']]]) {
        const command = buildCommand(project, mode, 'win32');
        assert.deepEqual(command.args, ['/d', '/c', 'call', project.script, ...flags]);
        assert.equal(command.options.cwd, project.root);
        assert.equal(command.options.env.FIRMWARE_BUILD_NO_PAUSE, '1');
        assert.equal(command.options.env.APP_BUILD_NO_PAUSE, '1');
    }
    assert.throws(() => buildCommand(project, 'invalid', 'win32'));
    assert.throws(() => buildCommand(project, 'release', 'linux'));
});

test('Windows execution handles spaces and shell symbols and preserves failure exit codes', { skip: process.platform !== 'win32' }, t => {
    const { project } = fixture(t);
    fs.writeFileSync(project.script, '@echo off\r\necho %1:%APP_BUILD_NO_PAUSE%:%FIRMWARE_BUILD_NO_PAUSE%\r\nexit /b 7\r\n');
    const command = buildCommand(project, 'check');
    const result = spawnSync(command.executable, command.args, {
        cwd: command.options.cwd, env: { ...process.env, ...command.options.env }, windowsHide: true, encoding: 'utf8'
    });
    assert.equal(result.status, 7, `${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /--check:1:1/);
});

test('latest package selection filters other products and chooses the newest timestamp', t => {
    const { root, project } = fixture(t);
    const older = path.join(root, '2026-12-11_V1.10.32_demo_firmware_120000_000000.zip');
    const newer = path.join(root, '2026-12-11_V1.10.32_demo_firmware_120001_000000.zip');
    fs.writeFileSync(older, 'old');
    fs.writeFileSync(newer, 'new');
    fs.writeFileSync(path.join(root, '2026-12-11_V9.40.41_other_firmware_120002_000000.zip'), 'other project');
    fs.utimesSync(older, new Date(1000), new Date(1000));
    fs.utimesSync(newer, new Date(2000), new Date(2000));
    assert.equal(latestArchive(project), newer);
});

test('adapter releases are found using their existing archive names', t => {
    const { root, project } = fixture(t, 'src/version_user.h', 'CONTROLLER_VERSION');
    assert.equal(latestArchive(project), null);
    const older = path.join(root, 'controller_v1.0.21_20261211_120000.zip');
    const newer = path.join(root, 'controller_v1.0.22_20261211_120001_123456.zip');
    fs.writeFileSync(older, 'old');
    fs.writeFileSync(newer, 'new');
    fs.writeFileSync(path.join(root, 'tools_fault-records-release.zip'), 'tool');
    fs.utimesSync(older, new Date(1000), new Date(1000));
    fs.utimesSync(newer, new Date(2000), new Date(2000));
    assert.equal(latestArchive(project), newer);
});

test('adapter button shows the version, refreshes on save and runs without interactive pauses', async t => {
    const { root, project } = fixture(t, 'src/version_user.h', 'CONTROLLER_VERSION');
    const host = mockHost(root);
    t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
    assert.equal(host.button.visible, true);
    assert.equal(host.button.command, 'firmwareRelease.build');
    assert.equal(host.contexts.get('firmwareRelease.hasProject'), true);
    assert.equal(host.contexts.get('firmwareRelease.incrementalSupported'), false);
    assert.ok(host.patterns.some(pattern => pattern.includes('**/*.h')));
    assert.match(host.button.text, /V1\.10\.32/);
    await host.callbacks.get('firmwareRelease.incremental')();
    assert.equal(host.executions.length, 0);
    assert.ok(host.notices.some(message => message.includes('full rebuild')));
    await host.callbacks.get('firmwareRelease.build')();
    assert.equal(host.executions.length, 1);
    assert.equal(host.executions[0].task.execution.options.env.APP_BUILD_NO_PAUSE, '1');
    assert.equal(host.executions[0].task.execution.args.includes('--incremental'), false);
    await host.events.processEnd({ execution: host.executions[0], exitCode: 1 });
    fs.writeFileSync(project.header, header('CONTROLLER_VERSION', 1, 0, 22));
    host.events.editor();
    assert.match(host.button.text, /V1\.0\.22/);
});

test('status bar dispatches a single release, displays failures and permits retry', async t => {
    const { root } = fixture(t);
    const host = mockHost(root);
    t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
    assert.equal(host.button.visible, true);
    assert.match(host.button.text, /V1\.10\.32/);
    await host.callbacks.get('firmwareRelease.build')();
    await host.callbacks.get('firmwareRelease.build')();
    assert.equal(host.executions.length, 1);
    assert.equal(host.executions[0].task.execution.options.env.APP_BUILD_NO_PAUSE, '1');
    await host.events.processEnd({ execution: host.executions[0], exitCode: 1 });
    assert.ok(host.notices.some(message => message.includes('failed')));
    await host.callbacks.get('firmwareRelease.check')();
    assert.equal(host.executions.length, 2);
    assert.equal(host.executions[1].task.execution.args.at(-1), '--check');
    await host.events.processEnd({ execution: host.executions[1], exitCode: 0 });
    assert.ok(host.notices.some(message => message.includes('check passed')));
    assert.match(host.button.text, /V1\.10\.32/);
});

test('adapter native release task shows a success notification and reveals its ZIP', async t => {
    const { root } = fixture(t, 'src/version_user.h', 'CONTROLLER_VERSION');
    const archive = path.join(root, 'controller_v1.10.32_20261211_140000.zip');
    fs.writeFileSync(archive, 'release fixture');
    const host = mockHost(root);
    t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
    host.responses.information = 'Show ZIP';
    const execution = { task: { definition: { type: 'shell' }, name: 'Firmware: Build and Release',
        scope: host.vscode.workspace.workspaceFolders[0] } };
    await host.events.processEnd({ execution, exitCode: 0 });
    const notification = host.messages.find(item => item.message.startsWith('Firmware release created:'));
    assert.ok(notification, 'Native release completion must show the same notification as the status bar');
    assert.deepEqual(notification.actions, ['Show ZIP']);
    assert.ok(host.commandCalls.some(call => call.command === 'revealFileInOS' && call.key.fsPath === archive));
});

test('release notification survives task-end arriving before process-end', async t => {
    const { root } = fixture(t, 'src/version_user.h', 'CONTROLLER_VERSION');
    const host = mockHost(root);
    t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
    await host.callbacks.get('firmwareRelease.build')();
    const execution = host.executions[0];
    await host.events.taskEnd({ execution });
    await host.events.processEnd({ execution, exitCode: 0 });
    assert.equal(host.messages.filter(item => item.message.startsWith('Firmware release created:')).length, 1);
});

test('native release tracks progress, blocks duplicate clicks and notifies only once', async t => {
    const { root } = fixture(t);
    const host = mockHost(root);
    t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
    const execution = { task: { definition: { type: 'shell' }, name: 'Firmware: Build and Release',
        scope: host.vscode.workspace.workspaceFolders[0] } };
    host.events.taskStart({ execution });
    assert.match(host.button.text, /sync~spin/);
    await host.callbacks.get('firmwareRelease.build')();
    assert.equal(host.executions.length, 0);
    await host.events.processEnd({ execution, exitCode: 0 });
    host.events.taskEnd({ execution });
    await host.events.processEnd({ execution, exitCode: 0 });
    assert.equal(host.messages.filter(item => item.message.startsWith('Firmware release created:')).length, 1);
    assert.doesNotMatch(host.button.text, /sync~spin/);
    await host.callbacks.get('firmwareRelease.check')();
    assert.equal(host.executions.length, 1);
});

test('native failed and stopped releases never show a success notification', async t => {
    const { root } = fixture(t);
    const host = mockHost(root);
    t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
    for (const exitCode of [7, undefined]) {
        const execution = { task: { definition: { type: 'shell' }, name: 'Firmware: Build and Release',
            scope: host.vscode.workspace.workspaceFolders[0] } };
        host.events.taskStart({ execution });
        await host.events.processEnd({ execution, exitCode });
        host.events.taskEnd({ execution });
    }
    assert.equal(host.notices.filter(message => message.includes('failed or was stopped')).length, 2);
    assert.equal(host.messages.length, 0);
    assert.doesNotMatch(host.button.text, /sync~spin/);
});

test('unrelated native tasks and other workspace scopes do not trigger release notifications', async t => {
    const { root } = fixture(t);
    const host = mockHost(root);
    t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
    for (const task of [
        { definition: { type: 'shell' }, name: 'Build', scope: host.vscode.workspace.workspaceFolders[0] },
        { definition: { type: 'shell' }, name: 'Firmware: Build and Release', scope: { uri: { fsPath: root + '-other' } } },
        { definition: { type: 'npm' }, name: 'Firmware: Build and Release', scope: host.vscode.workspace.workspaceFolders[0] }
    ]) {
        const execution = { task };
        host.events.taskStart({ execution });
        await host.events.processEnd({ execution, exitCode: 0 });
        host.events.taskEnd({ execution });
    }
    assert.equal(host.notices.length, 0);
});

test('late task-end from the previous release does not clear a new task', async t => {
    const { root } = fixture(t);
    const host = mockHost(root);
    t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
    await host.callbacks.get('firmwareRelease.build')();
    const previous = host.executions[0];
    host.events.taskEnd({ execution: previous });
    await host.callbacks.get('firmwareRelease.build')();
    const current = host.executions[1];
    await host.events.processEnd({ execution: previous, exitCode: 0 });
    host.events.taskEnd({ execution: previous });
    assert.match(host.button.text, /sync~spin/);
    await host.callbacks.get('firmwareRelease.build')();
    assert.equal(host.executions.length, 2);
    await host.events.processEnd({ execution: current, exitCode: 0 });
    assert.equal(host.messages.filter(item => item.message.startsWith('Firmware release created:')).length, 2);
});

test('untrusted workspaces do not execute firmware scripts', async t => {
    const { root } = fixture(t);
    const host = mockHost(root);
    t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
    host.vscode.workspace.isTrusted = false;
    await host.callbacks.get('firmwareRelease.build')();
    assert.equal(host.executions.length, 0);
});


const localizedInterfaces = [
    {
        language: 'en', release: 'Release', building: 'Building', source: 'Firmware',
        build: 'Build and Release', incremental: 'Incremental Release', check: 'Check Build Environment',
        created: 'Firmware release created:', showZip: 'Show ZIP', passed: 'Environment check passed:',
        failed: 'Firmware task failed or was stopped.', fullRebuild: 'This project requires a full rebuild.',
        windows: 'Firmware releases require Windows.', trust: 'Trust this workspace',
        noProject: 'Open a firmware project', noZip: 'No release ZIP exists yet.',
        select: 'Select the firmware project to build', unavailable: 'version unavailable'
    },
    {
        language: 'zh-cn', release: '发布', building: '编译中', source: '固件',
        build: '编译并打包发布', incremental: '增量编译并打包', check: '检查编译环境',
        created: '固件发布包已生成：', showZip: '查看 ZIP', passed: '环境检查通过：',
        failed: '固件任务失败或已停止', fullRebuild: '此工程需要全量重新编译',
        windows: '固件发布需要 Windows。', trust: '请先信任此工作区',
        noProject: '请打开包含 build_release.bat 的固件工程。', noZip: '尚无发布 ZIP',
        select: '选择要编译的固件工程', unavailable: '版本不可用'
    },
    {
        language: 'zh-tw', release: '發行', building: '建置中', source: '韌體',
        build: '建置並封裝發行版本', incremental: '增量建置並封裝', check: '檢查建置環境',
        created: '已產生韌體發行套件：', showZip: '顯示 ZIP', passed: '環境檢查通過：',
        failed: '韌體工作失敗或已停止', fullRebuild: '此專案需要完整重新建置',
        windows: '韌體發行需要 Windows。', trust: '請先信任此工作區',
        noProject: '請開啟包含 build_release.bat 的韌體專案。', noZip: '尚無發行 ZIP',
        select: '選取要建置的韌體專案', unavailable: '無法取得版本'
    }
];

for (const ui of localizedInterfaces) {
    test(`${ui.language}: status, tasks, notifications and ZIP actions are localized`, async t => {
        const { root, project } = fixture(t);
        const archive = path.join(root, 'device_v1.10.32_demo_firmware.zip');
        fs.writeFileSync(archive, 'release fixture');
        const host = mockHost(root, ui.language);
        t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
        assert.equal(host.button.text, `$(package) ${ui.release} V1.10.32`);
        assert.ok(host.button.tooltip.includes(project.label));
        host.responses.information = ui.showZip;
        await host.callbacks.get('firmwareRelease.build')();
        const execution = host.executions[0];
        assert.equal(execution.task.name, ui.build);
        assert.equal(execution.task.source, ui.source);
        assert.equal(execution.task.definition.mode, 'release');
        assert.equal(host.button.text, `$(sync~spin) ${ui.building}`);
        assert.ok(host.button.tooltip.includes(ui.build));
        await host.events.processEnd({ execution, exitCode: 0 });
        const notification = host.messages.find(item => item.message.startsWith(ui.created));
        assert.ok(notification);
        assert.ok(notification.message.includes(project.label));
        assert.deepEqual(notification.actions, [ui.showZip]);
        assert.ok(host.commandCalls.some(call => call.command === 'revealFileInOS' && call.key.fsPath === archive));
        await host.callbacks.get('firmwareRelease.check')();
        assert.equal(host.executions[1].task.name, ui.check);
        await host.events.processEnd({ execution: host.executions[1], exitCode: 0 });
        assert.ok(host.notices.some(message => message.startsWith(ui.passed)));
        await host.callbacks.get('firmwareRelease.incremental')();
        assert.equal(host.executions[2].task.name, ui.incremental);
        await host.events.processEnd({ execution: host.executions[2], exitCode: 2 });
        assert.ok(host.notices.some(message => message.startsWith(ui.failed)));
    });

    test(`${ui.language}: trust, missing project and missing ZIP messages are localized`, async t => {
        const { root } = fixture(t);
        const host = mockHost(root, ui.language);
        t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
        await host.callbacks.get('firmwareRelease.reveal')();
        assert.ok(host.notices.some(message => message.startsWith(ui.noZip)));
        host.vscode.workspace.isTrusted = false;
        await host.callbacks.get('firmwareRelease.build')();
        assert.ok(host.notices.some(message => message.startsWith(ui.trust)));
        assert.equal(host.executions.length, 0);
        host.vscode.workspace.isTrusted = true;
        fs.unlinkSync(path.join(root, 'build_release.bat'));
        await host.callbacks.get('firmwareRelease.build')();
        assert.ok(host.notices.some(message => message.startsWith(ui.noProject)));
    });

    test(`${ui.language}: project picker and unavailable version use translations`, async t => {
        const { root, project } = fixture(t);
        const second = fixture(t);
        fs.writeFileSync(project.header, header('APP_VERSION', 1, 0, 256));
        const host = mockHost(root, ui.language);
        t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
        host.vscode.workspace.workspaceFolders.push({ uri: { scheme: 'file', fsPath: second.root } });
        await host.callbacks.get('firmwareRelease.build')();
        assert.equal(host.picks.length, 1);
        assert.equal(host.picks[0].options.placeHolder, ui.select);
        assert.equal(host.picks[0].items[0].description, ui.unavailable);
        assert.equal(host.executions[0].task.execution.options.cwd, root);
    });

    test(`${ui.language}: build restrictions are localized without changing error codes`, async t => {
        const { root } = fixture(t, 'src/version_user.h', 'CONTROLLER_VERSION');
        const host = mockHost(root, ui.language);
        t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
        await host.callbacks.get('firmwareRelease.incremental')();
        assert.equal(host.executions.length, 0);
        assert.ok(host.notices.some(message => message.includes(ui.fullRebuild)));
        const unsupported = mockHost(root, ui.language, 'linux');
        t.after(() => unsupported.context.subscriptions.forEach(item => item.dispose()));
        await unsupported.callbacks.get('firmwareRelease.build')();
        assert.equal(unsupported.executions.length, 0);
        assert.ok(unsupported.notices.some(message => message.includes(ui.windows)));
    });

    test(`${ui.language}: localized and legacy English native task names are both recognized`, async t => {
        const { root } = fixture(t);
        const host = mockHost(root, ui.language);
        t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
        for (const name of new Set([ui.build, 'Build and Release'])) {
            const execution = { task: { definition: { type: 'shell' }, name: `Local: ${name}`,
                scope: host.vscode.workspace.workspaceFolders[0] } };
            host.events.taskStart({ execution });
            assert.equal(host.button.text, `$(sync~spin) ${ui.building}`);
            await host.events.processEnd({ execution, exitCode: 0 });
            host.events.taskEnd({ execution });
        }
        assert.equal(host.messages.filter(item => item.message.startsWith(ui.created)).length,
            new Set([ui.build, 'Build and Release']).size);
        assert.equal(host.button.text, `$(package) ${ui.release} V1.10.32`);
    });
}

test('unsupported display languages fall back to English', async t => {
    const { root } = fixture(t);
    const host = mockHost(root, 'fr');
    t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
    assert.equal(host.button.text, '$(package) Release V1.10.32');
    await host.callbacks.get('firmwareRelease.build')();
    assert.equal(host.executions[0].task.name, 'Build and Release');
    await host.events.processEnd({ execution: host.executions[0], exitCode: 0 });
    assert.ok(host.notices.some(message => message.startsWith('Firmware release created:')));
});


test('an active editor selects its project without showing a multi-root picker', async t => {
    const first = fixture(t);
    const second = fixture(t, 'src/version_user.h', 'CONTROLLER_VERSION');
    const host = mockHost(first.root, 'zh-cn');
    t.after(() => host.context.subscriptions.forEach(item => item.dispose()));
    const secondFolder = { uri: { scheme: 'file', fsPath: second.root } };
    host.vscode.workspace.workspaceFolders.push(secondFolder);
    host.vscode.window.activeTextEditor = { document: { uri: { fsPath: second.project.header } } };
    await host.callbacks.get('firmwareRelease.build')();
    assert.equal(host.picks.length, 0);
    assert.equal(host.executions[0].task.execution.options.cwd, second.root);
    assert.equal(host.contexts.get('firmwareRelease.incrementalSupported'), false);
});
