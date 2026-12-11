'use strict';

const fs = require('node:fs');
const path = require('node:path');

class BuildError extends Error {
    constructor(code, message, mode) {
        super(message);
        this.name = 'BuildError';
        this.code = code;
        this.mode = mode;
    }
}

function escapePattern(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function readVersion(text, requestedPrefix) {
    const source = text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\r\n]*/g, '');
    const prefixes = [...new Set([...source.matchAll(/^[ \t]*#[ \t]*define[ \t]+([A-Za-z_]\w*VERSION)_MAJOR\b/gm)]
        .map(match => match[1]))];
    const prefix = requestedPrefix || (prefixes.length === 1 ? prefixes[0] : null);
    if (!prefix || !/^[A-Za-z_]\w*$/.test(prefix)) {
        return null;
    }
    const parts = [];
    for (const part of ['MAJOR', 'MINOR', 'PATCH']) {
        const expression = new RegExp(`^[ \\t]*#[ \\t]*define[ \\t]+${escapePattern(prefix)}_${part}[ \\t]+([^\\r\\n]+)`, 'gm');
        const values = [...source.matchAll(expression)].map(match => match[1].trim());
        if (values.length !== 1 || !/^(0|[1-9][0-9]*)$/.test(values[0]) || Number(values[0]) > 255) {
            return null;
        }
        parts.push(values[0]);
    }
    return `V${parts.join('.')}`;
}

function localFile(root, relative) {
    if (typeof relative !== 'string' || path.isAbsolute(relative)) {
        return null;
    }
    const file = path.resolve(root, relative);
    const within = path.relative(root, file);
    if (within.startsWith('..') || path.isAbsolute(within) || !fs.existsSync(file)) {
        return null;
    }
    const stat = fs.lstatSync(file);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024 * 1024) {
        return null;
    }
    const realRelative = path.relative(fs.realpathSync(root), fs.realpathSync(file));
    return realRelative.startsWith('..') || path.isAbsolute(realRelative) ? null : file;
}

function findHeaders(root) {
    const candidates = ['include/version_user.h', 'src/version_user.h', 'applications/version_user.h', 'version_user.h'];
    const pending = [{ directory: path.join(root, 'bsp'), depth: 0 }];
    let visited = 0;
    while (pending.length && visited++ < 256) {
        const { directory, depth } = pending.shift();
        if (!fs.existsSync(directory) || fs.lstatSync(directory).isSymbolicLink()) {
            continue;
        }
        for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
            const file = path.join(directory, entry.name);
            if (entry.isFile() && entry.name === 'version_user.h') {
                candidates.push(path.relative(root, file));
            } else if (entry.isDirectory() && depth < 5 && !/^(?:build|node_modules|\.git|Objects|Listings)$/i.test(entry.name)) {
                pending.push({ directory: file, depth: depth + 1 });
            }
        }
    }
    return candidates.map(relative => localFile(root, relative)).filter(Boolean);
}

function buildCapabilities(root, script) {
    const pending = [script];
    const visited = new Set();
    const environment = { FIRMWARE_BUILD_NO_PAUSE: '1' };
    let supportsIncremental = false;
    while (pending.length && visited.size < 32) {
        const current = pending.shift();
        if (visited.has(current)) {
            continue;
        }
        visited.add(current);
        const source = fs.readFileSync(current, 'utf8');
        supportsIncremental ||= source.includes('--incremental');
        for (const match of source.matchAll(/%([A-Za-z_]\w*BUILD_NO_PAUSE)%/g)) {
            environment[match[1]] = '1';
        }
        if (path.extname(current).toLowerCase() === '.bat') {
            for (const match of source.matchAll(/%~dp0([^"\r\n]*?\.(?:bat|py))/gi)) {
                const relative = match[1].replace(/\\/g, path.sep);
                const file = localFile(root, path.relative(root, path.resolve(path.dirname(current), relative)));
                if (file && !visited.has(file)) {
                    pending.push(file);
                }
            }
        }
    }
    return { environment, supportsIncremental };
}

function detectProject(root) {
    const script = localFile(root, 'build_release.bat');
    if (!script) {
        return null;
    }
    const configFile = localFile(root, 'firmware-release.json');
    const config = configFile ? JSON.parse(fs.readFileSync(configFile, 'utf8')) : {};
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
        throw new Error('firmware-release.json must contain an object.');
    }
    const headers = config.versionHeader ? [localFile(root, config.versionHeader)].filter(Boolean) : findHeaders(root);
    const matches = headers.filter(header => /\b\w*VERSION_MAJOR\b/.test(fs.readFileSync(header, 'latin1')))
        .map(header => ({ header, version: readVersion(fs.readFileSync(header, 'latin1'), config.versionPrefix) }));
    if (!matches.length || (!config.versionHeader && matches.filter(item => item.version).length > 1)) {
        return null;
    }
    const selected = matches.find(item => item.version) || matches[0];
    const capabilities = buildCapabilities(root, script);
    if (config.supportsIncremental !== undefined && typeof config.supportsIncremental !== 'boolean') {
        throw new Error('supportsIncremental must be true or false.');
    }
    if (config.archivePattern !== undefined && (typeof config.archivePattern !== 'string' || /[\\/]/.test(config.archivePattern))) {
        throw new Error('archivePattern must match filenames in the project directory.');
    }
    return { root, script, ...selected, label: path.basename(root),
        supportsIncremental: config.supportsIncremental ?? capabilities.supportsIncremental,
        environment: capabilities.environment, archivePattern: config.archivePattern || '*.zip' };
}

function buildCommand(project, mode, platform = process.platform) {
    if (platform !== 'win32') {
        throw new BuildError('WINDOWS_REQUIRED', 'Firmware releases require Windows.');
    }
    const modes = { release: [], incremental: ['--incremental'], check: ['--check'] };
    if (!Object.prototype.hasOwnProperty.call(modes, mode)) {
        throw new BuildError('UNKNOWN_MODE', `Unknown release mode: ${mode}`, mode);
    }
    if (mode === 'incremental' && project.supportsIncremental === false) {
        throw new BuildError('FULL_REBUILD_REQUIRED',
            'This project requires a full rebuild. Use Firmware: Build and Release.');
    }
    return {
        executable: process.env.ComSpec || 'cmd.exe',
        args: ['/d', '/c', 'call', project.script, ...modes[mode]],
        options: { cwd: project.root, env: project.environment }
    };
}

function latestArchive(project) {
    const pattern = new RegExp('^' + project.archivePattern.split('*').map(escapePattern).join('.*') + '$', 'i');
    const versioned = /(?:^|_)v?\d+\.\d+\.\d+(?:_|\.)/i;
    return fs.readdirSync(project.root)
        .filter(name => name.toLowerCase().endsWith('.zip') && pattern.test(name) && versioned.test(name))
        .map(name => path.join(project.root, name))
        .filter(file => fs.statSync(file).isFile())
        .sort((left, right) => fs.statSync(right).mtimeMs - fs.statSync(left).mtimeMs)[0] || null;
}

module.exports = { readVersion, detectProject, buildCommand, latestArchive };
