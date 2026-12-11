'use strict';

const vscode = require('vscode');
const { detectProject, buildCommand, latestArchive } = require('./project');

function activate(context) {
    let projects = [];
    let watchers = [];
    let running = null;
    const executions = new Map();
    const completedExecutions = new WeakSet();
    const button = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 95);
    button.name = 'Firmware Release';
    button.command = 'firmwareRelease.build';
    context.subscriptions.push(button);

    function activeProject() {
        const editor = vscode.window.activeTextEditor;
        const folder = editor && vscode.workspace.getWorkspaceFolder(editor.document.uri);
        return projects.find(project => project.folder === folder) || (projects.length === 1 ? projects[0] : null);
    }

    function refresh() {
        projects = (vscode.workspace.workspaceFolders || [])
            .filter(folder => folder.uri.scheme === 'file')
            .map(folder => {
                try {
                    const project = detectProject(folder.uri.fsPath);
                    return project && { ...project, folder };
                } catch {
                    return null;
                }
            }).filter(Boolean);
        const available = projects.length > 0 && vscode.workspace.isTrusted;
        const project = activeProject();
        vscode.commands.executeCommand('setContext', 'firmwareRelease.hasProject', available);
        vscode.commands.executeCommand('setContext', 'firmwareRelease.incrementalSupported', available
            && (project ? project.supportsIncremental : projects.some(item => item.supportsIncremental)));
        if (!available) {
            button.hide();
            return;
        }
        button.text = running ? '$(sync~spin) 编译中' : `$(package) 发布${project?.version ? ` ${project.version}` : ''}`;
        button.tooltip = running ? `${running.project.label}: ${running.mode}`
            : project ? `Build and release ${project.label} (${project.version || 'version unavailable'})`
                : 'Build and release a firmware project';
        button.show();
    }

    function watchProjects() {
        watchers.forEach(watcher => watcher.dispose());
        watchers = [];
        for (const folder of vscode.workspace.workspaceFolders || []) {
            const pattern = new vscode.RelativePattern(folder,
                '{build_release.bat,firmware-release.json,**/*.h,**/*.bat,**/build*.py}');
            const watcher = vscode.workspace.createFileSystemWatcher(pattern);
            watchers.push(watcher, watcher.onDidChange(refresh), watcher.onDidCreate(refresh), watcher.onDidDelete(refresh));
        }
        refresh();
    }

    async function chooseProject() {
        refresh();
        const active = activeProject();
        if (active) {
            return active;
        }
        if (!projects.length) {
            vscode.window.showWarningMessage('Open a firmware project containing build_release.bat.');
            return null;
        }
        const chosen = await vscode.window.showQuickPick(projects.map(project => ({
            label: project.label, description: project.version || 'version unavailable',
            detail: project.root, project
        })), { placeHolder: 'Select the firmware project to build' });
        return chosen?.project || null;
    }

    function reveal(project) {
        const archive = latestArchive(project);
        if (archive) {
            return vscode.commands.executeCommand('revealFileInOS', vscode.Uri.file(archive));
        }
        vscode.window.showInformationMessage('No release ZIP exists yet. Build a release first.');
    }

    async function run(mode) {
        if (!vscode.workspace.isTrusted) {
            vscode.window.showWarningMessage('Trust this workspace before building firmware.');
            return;
        }
        if (running) {
            vscode.window.showInformationMessage('A firmware task is already running. See the task terminal.');
            return;
        }
        const project = await chooseProject();
        if (!project || running) {
            return;
        }
        try {
            const command = buildCommand(project, mode);
            const names = { release: 'Build and Release', incremental: 'Incremental Release', check: 'Check Build Environment' };
            const task = new vscode.Task({ type: 'firmware-release', project: project.root, mode }, project.folder,
                names[mode], 'Firmware', new vscode.ProcessExecution(command.executable, command.args, command.options), []);
            task.group = vscode.TaskGroup.Build;
            task.presentationOptions = { reveal: vscode.TaskRevealKind.Always, panel: vscode.TaskPanelKind.Dedicated, clear: true };
            running = { project, mode, task };
            refresh();
            const pending = running;
            const execution = await vscode.tasks.executeTask(task);
            if (running === pending) {
                running.execution = execution;
            }
        } catch (error) {
            running = null;
            refresh();
            vscode.window.showErrorMessage(`Firmware release failed: ${error.message}`);
        }
    }

    function describeTask(execution) {
        if (!vscode.workspace.isTrusted) {
            return null;
        }
        const { definition, scope, name } = execution.task;
        if (definition.type === 'firmware-release') {
            const project = projects.find(item => item.root === definition.project);
            return project && ['release', 'incremental', 'check'].includes(definition.mode)
                ? { project, mode: definition.mode, task: execution.task } : null;
        }
        if (!['shell', 'process'].includes(definition.type)) {
            return null;
        }
        const modes = new Map([
            ['Build and Release', 'release'],
            ['Incremental Release', 'incremental'],
            ['Check Build Environment', 'check']
        ]);
        const mode = modes.get(name.replace(/^[^:]*:\s*/, ''));
        const project = projects.find(item => item.folder.uri.fsPath === scope?.uri?.fsPath);
        return mode && project ? { project, mode, task: execution.task } : null;
    }

    function matches(execution) {
        if (!running) {
            return false;
        }
        if (running.execution) {
            return running.execution === execution;
        }
        const details = describeTask(execution);
        return details && details.project.root === running.project.root && details.mode === running.mode;
    }

    function finishTracking(execution) {
        executions.delete(execution);
        if (matches(execution)) {
            const next = executions.entries().next().value;
            running = next ? { ...next[1], execution: next[0] } : null;
            refresh();
        }
    }

    context.subscriptions.push(
        vscode.commands.registerCommand('firmwareRelease.build', () => run('release')),
        vscode.commands.registerCommand('firmwareRelease.incremental', () => run('incremental')),
        vscode.commands.registerCommand('firmwareRelease.check', () => run('check')),
        vscode.commands.registerCommand('firmwareRelease.reveal', async () => {
            const project = await chooseProject();
            if (project) {
                return reveal(project);
            }
        }),
        vscode.tasks.onDidStartTask(event => {
            const started = describeTask(event.execution);
            if (started) {
                executions.set(event.execution, started);
                if (!running || matches(event.execution)) {
                    running = { ...started, execution: event.execution };
                }
                refresh();
            }
        }),
        vscode.tasks.onDidEndTaskProcess(async event => {
            const completed = executions.get(event.execution) || describeTask(event.execution);
            if (!completed || completedExecutions.has(event.execution)) {
                return;
            }
            completedExecutions.add(event.execution);
            finishTracking(event.execution);
            if (event.exitCode !== 0) {
                vscode.window.showErrorMessage('Firmware task failed or was stopped. See the task terminal for details.');
            } else if (completed.mode === 'check') {
                vscode.window.showInformationMessage(`Environment check passed: ${completed.project.label}.`);
            } else {
                const choice = await vscode.window.showInformationMessage(`Firmware release created: ${completed.project.label}.`, 'Show ZIP');
                if (choice === 'Show ZIP') {
                    reveal(completed.project);
                }
            }
        }),
        vscode.tasks.onDidEndTask(event => finishTracking(event.execution)),
        vscode.window.onDidChangeActiveTextEditor(refresh),
        vscode.workspace.onDidChangeWorkspaceFolders(watchProjects),
        { dispose: () => watchers.forEach(watcher => watcher.dispose()) }
    );
    watchProjects();
}

module.exports = { activate };
