/**
 * Preview font-family setting. The value is written into a `<style>` block
 * in the preview page, so it is accepted only when it is a font list.
 */

const PREVIEW_FONT_FAMILY_PATTERN = /^[\p{L}\p{N}\s,'"._-]+$/u;
const MAX_PREVIEW_FONT_FAMILY_LENGTH = 300;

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
.preview-container.show-sidebar-toc .md-sidebar-toc * {
  font-family: ${safe};
}
.crossnote.markdown-preview :is(pre, code, kbd, samp),
.crossnote.markdown-preview pre * {
  font-family: ${PREVIEW_CODE_FONT_FAMILY};
}
`;
}
