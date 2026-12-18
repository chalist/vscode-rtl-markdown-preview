/* global suite, test, suiteSetup, suiteTeardown */

/**
 * Unit tests for src/preview-appearance.ts and src/export-font-embedder.ts.
 *
 * Pure helpers, no vscode runtime needed — runs under plain mocha.
 */

const assert = require('assert');
const os = require('os');
const path = require('path');
const fs = require('fs');
const esbuild = require('esbuild');

let sanitizePreviewFontFamily;
let parseFontFamilyNames;
let previewFontFamilyCss;
let parsePreviewDirection;
let exportRtlCss;
let applyExportAppearanceHtml;
let fcWeightToCssWeight;
let fcSlantToCssStyle;
let selectFontFacesToEmbed;
let buildEmbeddedFontFacesCss;
let tmpAppearanceFile;
let tmpEmbedderFile;

suite('preview appearance', function () {
  this.timeout(15000);

  suiteSetup(async function () {
    const [appearanceBuild, embedderBuild] = await Promise.all([
      esbuild.build({
        entryPoints: [
          path.join(__dirname, '..', 'src', 'preview-appearance.ts'),
        ],
        bundle: true,
        platform: 'node',
        format: 'cjs',
        target: 'node18',
        write: false,
        logLevel: 'silent',
      }),
      esbuild.build({
        entryPoints: [
          path.join(__dirname, '..', 'src', 'export-font-embedder.ts'),
        ],
        bundle: true,
        platform: 'node',
        format: 'cjs',
        target: 'node18',
        external: ['vscode'],
        write: false,
        logLevel: 'silent',
      }),
    ]);

    tmpAppearanceFile = path.join(__dirname, '.preview-appearance.bundle.cjs');
    fs.writeFileSync(tmpAppearanceFile, appearanceBuild.outputFiles[0].text);
    const bundled = require(tmpAppearanceFile);
    sanitizePreviewFontFamily = bundled.sanitizePreviewFontFamily;
    parseFontFamilyNames = bundled.parseFontFamilyNames;
    previewFontFamilyCss = bundled.previewFontFamilyCss;
    parsePreviewDirection = bundled.parsePreviewDirection;
    exportRtlCss = bundled.exportRtlCss;
    applyExportAppearanceHtml = bundled.applyExportAppearanceHtml;

    tmpEmbedderFile = path.join(__dirname, '.export-font-embedder.bundle.cjs');
    fs.writeFileSync(tmpEmbedderFile, embedderBuild.outputFiles[0].text);
    const embedder = require(tmpEmbedderFile);
    fcWeightToCssWeight = embedder.fcWeightToCssWeight;
    fcSlantToCssStyle = embedder.fcSlantToCssStyle;
    selectFontFacesToEmbed = embedder.selectFontFacesToEmbed;
    buildEmbeddedFontFacesCss = embedder.buildEmbeddedFontFacesCss;
  });

  suiteTeardown(function () {
    for (const file of [tmpAppearanceFile, tmpEmbedderFile]) {
      if (file && fs.existsSync(file)) {
        fs.unlinkSync(file);
      }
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

  test('extracts non-generic font family names in order', function () {
    assert.deepStrictEqual(
      parseFontFamilyNames('"Vazirmatn", Tahoma, vazirmatn, sans-serif'),
      ['Vazirmatn', 'Tahoma'],
    );
    assert.deepStrictEqual(parseFontFamilyNames('sans-serif, monospace'), []);
    assert.deepStrictEqual(parseFontFamilyNames(''), []);
  });

  test('css applies the font to prose and keeps code monospace', function () {
    const css = previewFontFamilyCss('Vazirmatn, Tahoma, sans-serif');
    assert.ok(css.includes('font-family: Vazirmatn, Tahoma, sans-serif;'));
    assert.ok(css.includes('.crossnote.markdown-preview :is(h1, h2, h3'));
    assert.ok(
      css.includes('.preview-container.show-sidebar-toc .md-sidebar-toc *'),
    );
    assert.ok(css.includes("body[for='html-export'] .md-sidebar-toc *"));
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

  test('applies RTL attributes and styles to exported HTML while keeping code LTR', function () {
    const sample = `<!DOCTYPE html>
<html>
  <head>
    <title>Test</title>
  </head>
  <body for="html-export">
    <div class="crossnote markdown-preview  ">
      <h1>سلام دنیا</h1>
      <p>متن با <code>inline()</code></p>
      <pre class="language-js"><code>const x = 1;</code></pre>
    </div>
    <script>var s = "<pre>not touched</pre>";</script>
  </body>
</html>`;

    const rtlOut = applyExportAppearanceHtml(sample, { direction: 'rtl' });
    assert.ok(rtlOut.includes('<html dir="rtl">'));
    assert.ok(rtlOut.includes('<body for="html-export" dir="rtl">'));
    assert.ok(
      rtlOut.includes('<div class="crossnote markdown-preview  " dir="rtl">'),
    );
    assert.ok(rtlOut.includes('<code dir="ltr">inline()</code>'));
    assert.ok(
      rtlOut.includes(
        '<pre class="language-js" dir="ltr"><code dir="ltr">const x = 1;</code></pre>',
      ),
    );
    assert.ok(rtlOut.includes('var s = "<pre>not touched</pre>";'));
    assert.ok(rtlOut.includes('<style id="mpe-export-rtl">'));
    assert.ok(
      exportRtlCss(true).startsWith('html, body, .crossnote.markdown-preview'),
    );

    const ltrOut = applyExportAppearanceHtml(sample, { direction: 'ltr' });
    assert.strictEqual(ltrOut, sample);
  });

  test('embeds custom font CSS and @font-face into exported HTML', function () {
    const sample =
      '<!DOCTYPE html><html><head><title>T</title></head><body><div class="crossnote markdown-preview"><p>Hi</p></div></body></html>';
    const fakeFace =
      '@font-face { font-family: "Vazirmatn"; src: url("data:font/ttf;base64,QUFB") format("truetype"); }';
    const out = applyExportAppearanceHtml(sample, {
      direction: 'rtl',
      fontFamily: 'Vazirmatn, sans-serif',
      embeddedFontFacesCss: fakeFace,
    });
    assert.ok(out.includes('<style id="mpe-export-font">'));
    assert.ok(out.includes(fakeFace));
    assert.ok(out.includes('font-family: Vazirmatn, sans-serif;'));
    assert.ok(out.includes('<style id="mpe-export-rtl">'));
    assert.ok(
      out.indexOf('<style id="mpe-export-font">') < out.indexOf('</head>'),
    );
  });

  test('maps fontconfig weights/slants and selects optimal faces to embed', function () {
    assert.strictEqual(fcWeightToCssWeight(80), 400);
    assert.strictEqual(fcWeightToCssWeight(200), 700);
    assert.strictEqual(fcSlantToCssStyle(0), 'normal');
    assert.strictEqual(fcSlantToCssStyle(100), 'italic');
    assert.strictEqual(fcSlantToCssStyle(110), 'oblique');

    // Variable font wins over static faces
    const varPicked = selectFontFacesToEmbed([
      {
        filePath: '/f/Test-Regular.ttf',
        weight: 400,
        style: 'normal',
        variable: false,
      },
      {
        filePath: '/f/Test-VF.woff2',
        weight: 400,
        style: 'normal',
        variable: true,
      },
    ]);
    assert.strictEqual(varPicked.length, 1);
    assert.strictEqual(varPicked[0].filePath, '/f/Test-VF.woff2');

    // Static faces prefer woff2 over ttf for same slot
    const staticPicked = selectFontFacesToEmbed([
      {
        filePath: '/f/Test-Regular.ttf',
        weight: 400,
        style: 'normal',
        variable: false,
      },
      {
        filePath: '/f/Test-Regular.woff2',
        weight: 400,
        style: 'normal',
        variable: false,
      },
      {
        filePath: '/f/Test-Bold.ttf',
        weight: 700,
        style: 'normal',
        variable: false,
      },
    ]);
    assert.deepStrictEqual(
      staticPicked.map((f) => f.filePath),
      ['/f/Test-Regular.woff2', '/f/Test-Bold.ttf'],
    );
  });

  test('resolves and base64-embeds local font files from font directories', async function () {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'mpe-font-test-'));
    try {
      const regPath = path.join(tmpDir, 'MyCustomFont-Regular.ttf');
      const boldPath = path.join(tmpDir, 'MyCustomFont-Bold.woff2');
      fs.writeFileSync(regPath, Buffer.from('FAKE_TTF_BYTES'));
      fs.writeFileSync(boldPath, Buffer.from('FAKE_WOFF2_BYTES'));

      const css = await buildEmbeddedFontFacesCss(
        'MyCustomFont, MissingFont, sans-serif',
        { fontDirs: [tmpDir], disableCache: true },
      );
      assert.ok(css.includes('font-family: "MyCustomFont";'));
      assert.ok(
        css.includes(
          'data:font/ttf;base64,' +
            Buffer.from('FAKE_TTF_BYTES').toString('base64'),
        ),
      );
      assert.ok(
        css.includes(
          'data:font/woff2;base64,' +
            Buffer.from('FAKE_WOFF2_BYTES').toString('base64'),
        ),
      );
      assert.ok(css.includes('font-weight: 400;'));
      assert.ok(css.includes('font-weight: 700;'));

      const emptyCss = await buildEmbeddedFontFacesCss('NonExistentFontXYZ', {
        fontDirs: [tmpDir],
        disableCache: true,
      });
      assert.strictEqual(emptyCss, '');
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
