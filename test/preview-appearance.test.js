/* global suite, test, suiteSetup, suiteTeardown */

/**
 * Unit tests for src/preview-appearance.ts.
 *
 * Pure helper, no vscode runtime needed — runs under plain mocha.
 */

const assert = require('assert');
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');

let sanitizePreviewFontFamily;
let previewFontFamilyCss;
let parsePreviewDirection;
let tmpFile;

suite('preview appearance', function () {
  this.timeout(15000);

  suiteSetup(async function () {
    const result = await esbuild.build({
      entryPoints: [path.join(__dirname, '..', 'src', 'preview-appearance.ts')],
      bundle: true,
      platform: 'node',
      format: 'cjs',
      target: 'node18',
      write: false,
      logLevel: 'silent',
    });
    tmpFile = path.join(__dirname, '.preview-appearance.bundle.cjs');
    fs.writeFileSync(tmpFile, result.outputFiles[0].text);
    const bundled = require(tmpFile);
    sanitizePreviewFontFamily = bundled.sanitizePreviewFontFamily;
    previewFontFamilyCss = bundled.previewFontFamilyCss;
    parsePreviewDirection = bundled.parsePreviewDirection;
  });

  suiteTeardown(function () {
    if (tmpFile && fs.existsSync(tmpFile)) {
      fs.unlinkSync(tmpFile);
    }
  });

  test('accepts a font-family list', function () {
    assert.strictEqual(
      sanitizePreviewFontFamily('Vazirmatn, Tahoma, sans-serif'),
      'Vazirmatn, Tahoma, sans-serif',
    );
    assert.strictEqual(
      sanitizePreviewFontFamily('  "Vazirmatn", Tahoma, sans-serif  '),
      '"Vazirmatn", Tahoma, sans-serif',
    );
  });

  test('rejects an empty setting and values that are not a font list', function () {
    assert.strictEqual(sanitizePreviewFontFamily(''), '');
    assert.strictEqual(sanitizePreviewFontFamily('   '), '');
    assert.strictEqual(sanitizePreviewFontFamily(undefined), '');
    assert.strictEqual(
      sanitizePreviewFontFamily('Vazirmatn; } body { color: red'),
      '',
    );
    assert.strictEqual(
      sanitizePreviewFontFamily('</style><script>alert(1)</script>'),
      '',
    );
    assert.strictEqual(
      sanitizePreviewFontFamily('Vazirmatn, url(https://evil)'),
      '',
    );
  });

  test('css applies the font to prose and keeps code monospace', function () {
    const css = previewFontFamilyCss('Vazirmatn, Tahoma, sans-serif');
    assert.ok(css.includes('font-family: Vazirmatn, Tahoma, sans-serif;'));
    assert.ok(css.includes('.crossnote.markdown-preview :is(h1, h2, h3'));
    assert.ok(
      css.includes('.preview-container.show-sidebar-toc .md-sidebar-toc *'),
    );
    assert.ok(
      css.includes('.crossnote.markdown-preview :is(pre, code, kbd, samp)'),
    );
    assert.ok(css.includes('ui-monospace'));
    assert.strictEqual(previewFontFamilyCss(''), '');
    assert.strictEqual(previewFontFamilyCss('Vazirmatn; color: red'), '');
  });

  test('parses only rtl and ltr', function () {
    assert.strictEqual(parsePreviewDirection('rtl'), 'rtl');
    assert.strictEqual(parsePreviewDirection('ltr'), 'ltr');
    assert.strictEqual(parsePreviewDirection('RTL'), undefined);
    assert.strictEqual(parsePreviewDirection(''), undefined);
  });
});
