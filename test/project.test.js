'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { readVersion, detectProject, buildCommand, latestArchive } = require('../project');

function workspace(t) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'firmware-project-'));
    t.after(() => fs.rmSync(root, { recursive: true, force: true }));
    const write = (relative, text) => {
        const target = path.join(root, relative);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, text);
    };
    write('build_release.bat', '@echo off\r\nexit /b 0\r\n');
    write('include/version_user.h', '#define DEVICE_VERSION_MAJOR 2\n#define DEVICE_VERSION_MINOR 3\n#define DEVICE_VERSION_PATCH 4\n');
    return { root, write };
}

test('version macro prefix is inferred without a product registry', () => {
    assert.equal(readVersion('#define CUSTOM_BOARD_VERSION_MAJOR 2\n#define CUSTOM_BOARD_VERSION_MINOR 0\n#define CUSTOM_BOARD_VERSION_PATCH 8\n'), 'V2.0.8');
    assert.equal(readVersion('#define A_VERSION_MAJOR 1\n#define B_VERSION_MAJOR 2\n'), null);
});

test('nested batch wrappers supply capability flags and pause variables locally', t => {
    const { root, write } = workspace(t);
    write('build_release.bat', 'call "%~dp0scripts\\entry.bat" %*\r\n');
    write('scripts/entry.bat', 'python "%~dp0build.py" %*\r\nif not "%DEVICE_BUILD_NO_PAUSE%"=="1" pause\r\n');
    write('scripts/build.py', 'parser.add_argument("--incremental")\n');
    const project = detectProject(root);
    assert.equal(project.supportsIncremental, true);
    assert.equal(project.environment.DEVICE_BUILD_NO_PAUSE, '1');
    assert.equal(buildCommand(project, 'check', 'win32').args.at(-1), '--check');
});

test('wrapper cycles terminate and references outside the workspace are not followed', t => {
    const { root, write } = workspace(t);
    write('build_release.bat', 'call "%~dp0build_release.bat"\ncall "%~dp0..\\external.bat"\n');
    assert.equal(detectProject(root).supportsIncremental, false);
});

test('custom configuration selects the header and disables incremental releases', t => {
    const { root, write } = workspace(t);
    write('config/app.h', '#define APP_VERSION_MAJOR 7\n#define APP_VERSION_MINOR 8\n#define APP_VERSION_PATCH 9\n');
    write('firmware-release.json', JSON.stringify({ versionHeader: 'config/app.h', versionPrefix: 'APP_VERSION',
        supportsIncremental: false, archivePattern: 'device_*.zip' }));
    const project = detectProject(root);
    assert.equal(project.version, 'V7.8.9');
    assert.equal(project.archivePattern, 'device_*.zip');
    assert.throws(() => buildCommand(project, 'incremental', 'win32'), /full rebuild/);
});

test('ambiguous version headers require explicit selection', t => {
    const { root, write } = workspace(t);
    write('src/version_user.h', fs.readFileSync(path.join(root, 'include/version_user.h'), 'utf8'));
    assert.equal(detectProject(root), null);
    write('firmware-release.json', JSON.stringify({ versionHeader: 'src/version_user.h' }));
    assert.equal(detectProject(root).version, 'V2.3.4');
});

test('invalid configurations cannot escape the project directory', t => {
    const { root, write } = workspace(t);
    write('firmware-release.json', JSON.stringify({ versionHeader: '../private.h' }));
    assert.equal(detectProject(root), null);
    write('firmware-release.json', JSON.stringify({ archivePattern: '../*.zip' }));
    assert.throws(() => detectProject(root), /archivePattern/);
    write('firmware-release.json', JSON.stringify({ supportsIncremental: 'yes' }));
    assert.throws(() => detectProject(root), /supportsIncremental/);
});

test('default archive discovery ignores unversioned ZIP files', t => {
    const { root, write } = workspace(t);
    write('backup.zip', 'unrelated');
    assert.equal(latestArchive(detectProject(root)), null);
    write('device_v2.3.4_20261211.zip', 'release');
    assert.equal(path.basename(latestArchive(detectProject(root))), 'device_v2.3.4_20261211.zip');
});
