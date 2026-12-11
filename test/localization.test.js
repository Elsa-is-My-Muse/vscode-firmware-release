'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');

const root = path.join(__dirname, '..');
const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');
const json = relative => JSON.parse(read(relative));
const placeholders = value => [...value.matchAll(/\{\d+\}/g)].map(match => match[0]).sort();
const locales = ['zh-cn', 'zh-tw'];

function validateCatalog(base, translated) {
    assert.deepEqual(Object.keys(translated).sort(), Object.keys(base).sort());
    for (const [key, source] of Object.entries(base)) {
        assert.equal(typeof translated[key], 'string', key);
        assert.ok(translated[key].trim(), key);
        assert.ok(!translated[key].includes('\uFFFD'), key);
        assert.deepEqual(placeholders(translated[key]), placeholders(source), key);
    }
}

test('manifest contributions resolve through matching translation catalogs', () => {
    const manifest = json('package.json');
    const english = json('package.nls.json');
    const tokens = [...JSON.stringify(manifest).matchAll(/%([\w.]+)%/g)].map(match => match[1]);
    assert.deepEqual([...new Set(tokens)].sort(), Object.keys(english).sort());
    assert.equal(manifest.l10n, './l10n');
    assert.equal(manifest.name, 'firmware-release');
    assert.equal(manifest.publisher, 'elsa-tools');
    assert.deepEqual(manifest.contributes.commands.map(command => command.command), [
        'firmwareRelease.build', 'firmwareRelease.incremental', 'firmwareRelease.check', 'firmwareRelease.reveal'
    ]);
    for (const command of manifest.contributes.commands) {
        assert.match(command.title, /^%[\w.]+%$/);
    }
    for (const locale of locales) {
        validateCatalog(english, json(`package.nls.${locale}.json`));
    }
});

test('runtime catalogs cover every static VS Code localization call', () => {
    const source = read('extension.js');
    const calls = [...source.matchAll(/vscode\.l10n\.t\('([^'\n]+)'/g)].map(match => match[1]);
    assert.equal(calls.length, [...source.matchAll(/vscode\.l10n\.t\(/g)].length,
        'All runtime messages must use extractable string literals.');
    const english = json('l10n/bundle.l10n.json');
    assert.deepEqual([...new Set(calls)].sort(), Object.keys(english).sort());
    for (const [key, value] of Object.entries(english)) {
        assert.equal(value, key);
    }
    for (const locale of locales) {
        validateCatalog(english, json(`l10n/bundle.l10n.${locale}.json`));
    }
});

test('source UI is language-neutral and notifications always pass through localization', () => {
    const source = read('extension.js');
    assert.doesNotMatch(source, /[\u3400-\u9fff]/);
    for (const kind of ['Warning', 'Error']) {
        const all = [...source.matchAll(new RegExp(`show${kind}Message\\(`, 'g'))].length;
        const translated = [...source.matchAll(new RegExp(`show${kind}Message\\(vscode\\.l10n\\.t\\(`, 'g'))].length;
        assert.equal(translated, all, kind);
    }
    assert.doesNotMatch(source, /showInformationMessage\(\s*['"`]/);
});

test('installer and lockfile use the current VSIX version', () => {
    const manifest = json('package.json');
    const lock = json('package-lock.json');
    assert.equal(lock.version, manifest.version);
    assert.equal(lock.packages[''].version, manifest.version);
    assert.ok(read('install.bat').includes(`firmware-release-${manifest.version}.vsix`));
});
