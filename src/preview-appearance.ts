/**
 * Preview and export font-family + RTL helpers.
 * Pure TypeScript (no Node built-ins) so it runs identically in native and web
 * extension bundles as well as unit tests.
 */

const PREVIEW_FONT_FAMILY_PATTERN = /^[\p{L}\p{N}\s,'"._-]+$/u;
const MAX_PREVIEW_FONT_FAMILY_LENGTH = 300;

const GENERIC_FONT_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
  'emoji',
  'math',
  'fangsong',
  'inherit',
  'initial',
  'unset',
  'revert',
  'revert-layer',
]);

/** Monospace stack kept on `pre` / `code` when a custom preview font is set. */
export const PREVIEW_CODE_FONT_FAMILY =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace';

export type PreviewDirection = 'rtl' | 'ltr';

export function parsePreviewDirection(
  value: unknown,
): PreviewDirection | undefined {
  return value === 'rtl' || value === 'ltr' ? value : undefined;
}

/**
 * A CSS `font-family` list, or `''` when the setting is empty or not a font
 * list (so it cannot close the style block).
 */
export function sanitizePreviewFontFamily(
  value: string | undefined | null,
): string {
  const trimmed = (value ?? '').trim();
  if (
    !trimmed ||
    trimmed.length > MAX_PREVIEW_FONT_FAMILY_LENGTH ||
    !PREVIEW_FONT_FAMILY_PATTERN.test(trimmed)
  ) {
    return '';
  }
  return trimmed;
}

/**
 * Extract concrete (non-generic) font family names from a CSS `font-family`
 * list in declaration order, deduplicated case-insensitively.
 */
export function parseFontFamilyNames(
  fontFamily: string | undefined | null,
): string[] {
  const safe = sanitizePreviewFontFamily(fontFamily);
  if (!safe) {
    return [];
  }
  const seen = new Set<string>();
  const names: string[] = [];
  for (const rawPart of safe.split(',')) {
    let name = rawPart.trim();
    if (
      (name.startsWith('"') && name.endsWith('"')) ||
      (name.startsWith("'") && name.endsWith("'"))
    ) {
      name = name.slice(1, -1).trim();
    }
    if (!name) {
      continue;
    }
    const lower = name.toLowerCase();
    if (GENERIC_FONT_FAMILIES.has(lower) || seen.has(lower)) {
      continue;
    }
    seen.add(lower);
    names.push(name);
  }
  return names;
}

/**
 * CSS that applies `fontFamily` to preview prose and keeps code monospace.
 * Empty when the setting is empty or rejected.
 */
export function previewFontFamilyCss(
  fontFamily: string | undefined | null,
): string {
  const safe = sanitizePreviewFontFamily(fontFamily);
  if (!safe) {
    return '';
  }
  return `.crossnote.markdown-preview,
.crossnote.markdown-preview :is(h1, h2, h3, h4, h5, h6, p, li, td, th, blockquote, figcaption, dd, dt, summary),
.preview-container.show-sidebar-toc .md-sidebar-toc,
.preview-container.show-sidebar-toc .md-sidebar-toc *,
body[for='html-export'] .md-sidebar-toc,
body[for='html-export'] .md-sidebar-toc * {
  font-family: ${safe};
}
.crossnote.markdown-preview :is(pre, code, kbd, samp),
.crossnote.markdown-preview pre * {
  font-family: ${PREVIEW_CODE_FONT_FAMILY};
}
`;
}

/**
 * CSS for RTL exports (HTML, Chrome PDF/image, Prince PDF, eBook, Browser).
 * When `forceRootRtl` is true, rules apply directly without requiring
 * `html[dir='rtl']` (useful for pipelines like ebook-convert where only
 * `<head>` styles are injected).
 */
export function exportRtlCss(forceRootRtl = false): string {
  const root = forceRootRtl ? '' : "html[dir='rtl'] ";
  const rootSelf = forceRootRtl
    ? 'html, body, .crossnote.markdown-preview'
    : "html[dir='rtl'], html[dir='rtl'] body, html[dir='rtl'] .crossnote.markdown-preview";
  return `${rootSelf} {
  direction: rtl;
}

${root}.crossnote.markdown-preview :is(h1, h2, h3, h4, h5, h6, p, li, blockquote, figcaption) {
  text-align: start;
}

${root}.crossnote.markdown-preview :is(ul, ol) {
  padding-left: 0;
  padding-right: 2em;
}

${root}.crossnote.markdown-preview blockquote {
  border-left-width: 0;
  border-right: 0.25em solid rgba(127, 127, 127, 0.45);
  padding-left: 0;
  padding-right: 1em;
}

${root}.crossnote.markdown-preview table {
  direction: rtl;
}

${root}.crossnote.markdown-preview :is(th, td) {
  text-align: start;
}

${root}.crossnote.markdown-preview li.task-list-item {
  padding-left: 0;
  padding-right: 1.5em;
}

${root}.crossnote.markdown-preview li.task-list-item > input[type='checkbox'] {
  margin-left: 0.35em;
  margin-right: -1.4em;
}

${root}.crossnote.markdown-preview pre,
${root}.crossnote.markdown-preview code {
  direction: ltr;
  unicode-bidi: isolate;
}

${root}.crossnote.markdown-preview pre {
  text-align: left;
}

${root}body[for='html-export']:not([data-presentation-mode]) #sidebar-toc-btn {
  left: auto;
  right: 8px;
}

${root}body[for='html-export']:not([data-presentation-mode])[html-show-sidebar-toc] .md-sidebar-toc {
  left: auto;
  right: 0;
  direction: rtl;
}

${root}body[for='html-export']:not([data-presentation-mode])[html-show-sidebar-toc] .md-sidebar-toc .md-toc ol.md-toc-ol {
  padding-left: 0;
  padding-right: 1.6em;
}

${root}body[for='html-export']:not([data-presentation-mode])[html-show-sidebar-toc] .md-sidebar-toc .md-toc .md-toc-link-wrapper[data-level] {
  margin-left: 0;
}

${root}body[for='html-export']:not([data-presentation-mode])[html-show-sidebar-toc] .md-sidebar-toc .md-toc .md-toc-link-wrapper[data-level='0'] {
  margin-right: 12px;
}

${root}body[for='html-export']:not([data-presentation-mode])[html-show-sidebar-toc] .md-sidebar-toc .md-toc .md-toc-link-wrapper[data-level='1'] {
  margin-right: 28px;
}

${root}body[for='html-export']:not([data-presentation-mode])[html-show-sidebar-toc] .md-sidebar-toc .md-toc .md-toc-link-wrapper[data-level='2'] {
  margin-right: 44px;
}

${root}body[for='html-export']:not([data-presentation-mode])[html-show-sidebar-toc] .md-sidebar-toc .md-toc .md-toc-link-wrapper[data-level='3'] {
  margin-right: 60px;
}

${root}body[for='html-export']:not([data-presentation-mode])[html-show-sidebar-toc] .md-sidebar-toc .md-toc .md-toc-link-wrapper[data-level='4'] {
  margin-right: 76px;
}

${root}body[for='html-export']:not([data-presentation-mode])[html-show-sidebar-toc] .md-sidebar-toc .md-toc .md-toc-link-wrapper[data-level='5'] {
  margin-right: 80px;
}
`;
}

export interface ExportAppearanceOptions {
  direction?: PreviewDirection;
  fontFamily?: string | null;
  embeddedFontFacesCss?: string;
  forceRootRtl?: boolean;
}

/**
 * Build `<style>` tag(s) for exported documents: embedded `@font-face` +
 * custom `font-family` rules, and RTL layout CSS when RTL is active.
 */
export function buildExportAppearanceStyles(
  options: ExportAppearanceOptions,
): string {
  const parts: string[] = [];
  const fontCss = previewFontFamilyCss(options.fontFamily);
  if (fontCss) {
    const embedded = (options.embeddedFontFacesCss ?? '').trim();
    const combined = embedded ? `${embedded}\n${fontCss}` : fontCss;
    parts.push(`<style id="mpe-export-font">\n${combined}\n</style>`);
  }
  if (options.direction === 'rtl') {
    parts.push(
      `<style id="mpe-export-rtl">\n${exportRtlCss(options.forceRootRtl ?? false)}\n</style>`,
    );
  }
  return parts.join('\n');
}

function setTagDirAttribute(tag: string, dir: 'rtl' | 'ltr'): string {
  if (/\bdir\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i.test(tag)) {
    return tag.replace(
      /\bdir\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/i,
      `dir="${dir}"`,
    );
  }
  return tag.replace(/>$/, ` dir="${dir}">`);
}

function addLtrToCodeTags(segment: string): string {
  // Skip <script> and <style> contents so we never rewrite JS/CSS strings.
  const parts = segment.split(
    /(<(?:script|style)\b[^>]*>[\s\S]*?<\/(?:script|style)>)/gi,
  );
  for (let i = 0; i < parts.length; i += 2) {
    parts[i] = parts[i].replace(
      /<(pre|code)\b([^>]*)>/gi,
      (match, tag, attrs) => {
        if (/\bdir\s*=/i.test(attrs)) {
          return match;
        }
        return `<${tag}${attrs} dir="ltr">`;
      },
    );
  }
  return parts.join('');
}

/**
 * Add `dir="rtl"` to root/body/preview containers and `dir="ltr"` to
 * `<pre>` / `<code>` elements when RTL is active.
 */
export function applyExportDirectionAttributes(
  html: string,
  direction: PreviewDirection | undefined,
): string {
  if (direction !== 'rtl') {
    return html;
  }
  let out = html;
  out = out.replace(/<html\b[^>]*>/i, (tag) => setTagDirAttribute(tag, 'rtl'));
  out = out.replace(/<body\b[^>]*>/i, (tag) => setTagDirAttribute(tag, 'rtl'));
  out = out.replace(
    /<div\b[^>]*\bclass\s*=\s*(?:"[^"]*\bcrossnote\b[^"]*\bmarkdown-preview\b[^"]*"|'[^']*\bcrossnote\b[^']*\bmarkdown-preview\b[^']*')[^>]*>/i,
    (tag) => setTagDirAttribute(tag, 'rtl'),
  );
  const bodyMatch = /<body\b[^>]*>/i.exec(out);
  if (bodyMatch) {
    const bodyStart = bodyMatch.index + bodyMatch[0].length;
    out = out.slice(0, bodyStart) + addLtrToCodeTags(out.slice(bodyStart));
  } else {
    out = addLtrToCodeTags(out);
  }
  return out;
}

/**
 * Apply RTL attributes + RTL stylesheet + embedded custom font stylesheet to
 * an exported HTML document. Returns `html` unchanged when neither RTL nor a
 * valid custom font is active.
 */
export function applyExportAppearanceHtml(
  html: string,
  options: ExportAppearanceOptions,
): string {
  const styles = buildExportAppearanceStyles(options);
  if (!styles && options.direction !== 'rtl') {
    return html;
  }
  let out = applyExportDirectionAttributes(html, options.direction);
  if (styles) {
    if (/<\/head>/i.test(out)) {
      out = out.replace(/<\/head>/i, `${styles}\n</head>`);
    } else {
      out = `${styles}\n${out}`;
    }
  }
  return out;
}
