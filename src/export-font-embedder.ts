/**
 * Resolves locally installed font files for the configured `previewFontFamily`
 * and encodes them as base64 `@font-face` rules so exported HTML and PDF files
 * render with the configured font even offline or on another machine.
 */

import { execFile } from 'child_process';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  applyExportDirectionAttributes,
  parseFontFamilyNames,
  PreviewDirection,
} from './preview-appearance';
function isWebRuntime(): boolean {
  return process.env.IS_VSCODE_WEB_EXTENSION === 'true';
}

export interface FontFaceCandidate {
  filePath: string;
  weight: number;
  style: 'normal' | 'italic' | 'oblique';
  variable: boolean;
}

interface FontFormatInfo {
  mime: string;
  format: string;
  priority: number;
}

const FONT_FORMATS = new Map<string, FontFormatInfo>([
  ['.woff2', { mime: 'font/woff2', format: 'woff2', priority: 4 }],
  ['.woff', { mime: 'font/woff', format: 'woff', priority: 3 }],
  ['.ttf', { mime: 'font/ttf', format: 'truetype', priority: 2 }],
  ['.otf', { mime: 'font/otf', format: 'opentype', priority: 1 }],
]);

const MAX_FAMILIES_TO_EMBED = 2;
const MAX_SINGLE_FACE_BYTES = 4 * 1024 * 1024;
const MAX_TOTAL_EMBED_BYTES = 8 * 1024 * 1024;

// Preferred static (weight, style) slots in priority order.
const PREFERRED_SLOTS: Array<{ weight: number; style: 'normal' | 'italic' }> = [
  { weight: 400, style: 'normal' },
  { weight: 700, style: 'normal' },
  { weight: 400, style: 'italic' },
  { weight: 700, style: 'italic' },
  { weight: 500, style: 'normal' },
  { weight: 600, style: 'normal' },
];

const familyCssCache = new Map<
  string,
  Promise<{ css: string; bytes: number }>
>();

export function clearEmbeddedFontCache(): void {
  familyCssCache.clear();
}

export function fontFormatForPath(filePath: string): FontFormatInfo | null {
  const ext = path.extname(filePath).toLowerCase();
  return FONT_FORMATS.get(ext) ?? null;
}

/**
 * Map a Fontconfig numeric weight (0..210) to a CSS `font-weight` (100..900).
 */
export function fcWeightToCssWeight(fcWeight: number): number {
  if (!Number.isFinite(fcWeight)) {
    return 400;
  }
  if (fcWeight <= 20) {
    return 100;
  }
  if (fcWeight <= 45) {
    return 200;
  }
  if (fcWeight <= 65) {
    return 300;
  }
  if (fcWeight <= 90) {
    return 400;
  }
  if (fcWeight <= 140) {
    return 500;
  }
  if (fcWeight <= 190) {
    return 600;
  }
  if (fcWeight <= 202) {
    return 700;
  }
  if (fcWeight <= 207) {
    return 800;
  }
  return 900;
}

export function fcSlantToCssStyle(
  fcSlant: number,
): 'normal' | 'italic' | 'oblique' {
  if (!Number.isFinite(fcSlant)) {
    return 'normal';
  }
  if (fcSlant >= 105) {
    return 'oblique';
  }
  if (fcSlant >= 50) {
    return 'italic';
  }
  return 'normal';
}

function runFcList(familyName: string): Promise<FontFaceCandidate[] | null> {
  return new Promise((resolve) => {
    execFile(
      'fc-list',
      [
        `:family=${familyName}`,
        '--format=%{file}\t%{weight}\t%{slant}\t%{variable}\n',
      ],
      { timeout: 5000, maxBuffer: 2 * 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          resolve(null);
          return;
        }
        const candidates: FontFaceCandidate[] = [];
        for (const line of stdout.split(/\r?\n/)) {
          if (!line.trim()) {
            continue;
          }
          const [filePath, weightStr, slantStr, variableStr] = line.split('\t');
          if (!filePath || !fontFormatForPath(filePath)) {
            continue;
          }
          candidates.push({
            filePath,
            weight: fcWeightToCssWeight(Number(weightStr)),
            style: fcSlantToCssStyle(Number(slantStr)),
            variable: (variableStr ?? '').trim().toLowerCase() === 'true',
          });
        }
        resolve(candidates);
      },
    );
  });
}

function normalizeFontToken(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
}

function inferStyleFromFilename(baseName: string): {
  weight: number;
  style: 'normal' | 'italic' | 'oblique';
  variable: boolean;
} {
  const lower = baseName.toLowerCase();
  const variable = /variable|vf\b|\[wght\]/i.test(baseName);
  const style: 'normal' | 'italic' | 'oblique' = lower.includes('oblique')
    ? 'oblique'
    : lower.includes('italic') || /(?:^|[-_])it$/.test(lower)
      ? 'italic'
      : 'normal';
  let weight = 400;
  if (/thin|hairline/.test(lower)) {
    weight = 100;
  } else if (/extralight|ultralight/.test(lower)) {
    weight = 200;
  } else if (/light/.test(lower)) {
    weight = 300;
  } else if (/medium/.test(lower)) {
    weight = 500;
  } else if (/semibold|demibold/.test(lower)) {
    weight = 600;
  } else if (/extrabold|ultrabold/.test(lower)) {
    weight = 800;
  } else if (/black|heavy/.test(lower)) {
    weight = 900;
  } else if (/bold/.test(lower)) {
    weight = 700;
  }
  return { weight, style, variable };
}

function defaultSystemFontDirs(): string[] {
  const home = os.homedir();
  const platform = process.platform;
  if (platform === 'darwin') {
    return [
      path.join(home, 'Library', 'Fonts'),
      '/Library/Fonts',
      '/System/Library/Fonts',
    ];
  }
  if (platform === 'win32') {
    const dirs: string[] = [];
    if (process.env.LOCALAPPDATA) {
      dirs.push(
        path.join(process.env.LOCALAPPDATA, 'Microsoft', 'Windows', 'Fonts'),
      );
    }
    const windir = process.env.WINDIR || 'C:\\Windows';
    dirs.push(path.join(windir, 'Fonts'));
    return dirs;
  }
  return [
    path.join(home, '.local', 'share', 'fonts'),
    path.join(home, '.fonts'),
    '/usr/local/share/fonts',
    '/usr/share/fonts',
  ];
}

async function scanDirsForFontFamily(
  familyName: string,
  dirs: string[],
): Promise<FontFaceCandidate[]> {
  const target = normalizeFontToken(familyName);
  if (!target) {
    return [];
  }
  const candidates: FontFaceCandidate[] = [];

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 4) {
      return;
    }
    let entries: fs.Dirent[];
    try {
      entries = await fs.promises.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile() && fontFormatForPath(fullPath)) {
        const stem = path.basename(entry.name, path.extname(entry.name));
        const normStem = normalizeFontToken(stem);
        if (normStem === target || normStem.startsWith(target)) {
          const inferred = inferStyleFromFilename(stem);
          candidates.push({ filePath: fullPath, ...inferred });
        }
      }
    }
  }

  for (const dir of dirs) {
    await walk(dir, 0);
  }
  return candidates;
}

/**
 * Pick a compact, high-coverage set of faces from discovered candidates:
 * variable fonts if available, otherwise Regular / Bold / Italic / Bold Italic
 * / Medium / SemiBold, preferring woff2 > woff > ttf > otf.
 */
export function selectFontFacesToEmbed(
  candidates: FontFaceCandidate[],
): FontFaceCandidate[] {
  const byFile = new Map<string, FontFaceCandidate>();
  for (const c of candidates) {
    if (!fontFormatForPath(c.filePath)) {
      continue;
    }
    if (!byFile.has(c.filePath)) {
      byFile.set(c.filePath, c);
    }
  }
  const unique = Array.from(byFile.values());
  if (unique.length === 0) {
    return [];
  }

  const preferBetterFormat = (
    a: FontFaceCandidate,
    b: FontFaceCandidate,
  ): FontFaceCandidate => {
    const pa = fontFormatForPath(a.filePath)?.priority ?? 0;
    const pb = fontFormatForPath(b.filePath)?.priority ?? 0;
    return pb > pa ? b : a;
  };

  // Variable fonts cover all weights in a single file per style.
  const variableByStyle = new Map<string, FontFaceCandidate>();
  for (const c of unique) {
    if (!c.variable) {
      continue;
    }
    const existing = variableByStyle.get(c.style);
    variableByStyle.set(
      c.style,
      existing ? preferBetterFormat(existing, c) : c,
    );
  }
  if (variableByStyle.size > 0) {
    return Array.from(variableByStyle.values());
  }

  const bySlot = new Map<string, FontFaceCandidate>();
  for (const c of unique) {
    const key = `${c.weight}:${c.style}`;
    const existing = bySlot.get(key);
    bySlot.set(key, existing ? preferBetterFormat(existing, c) : c);
  }

  const selected: FontFaceCandidate[] = [];
  for (const slot of PREFERRED_SLOTS) {
    const match = bySlot.get(`${slot.weight}:${slot.style}`);
    if (match) {
      selected.push(match);
    }
  }
  if (selected.length === 0) {
    selected.push(unique[0]);
  }
  return selected;
}

export async function resolveFontFacesForFamily(
  familyName: string,
  fontDirs?: string[],
): Promise<FontFaceCandidate[]> {
  if (!fontDirs) {
    const fcCandidates = await runFcList(familyName);
    if (fcCandidates !== null) {
      return selectFontFacesToEmbed(fcCandidates);
    }
  }
  const scanned = await scanDirsForFontFamily(
    familyName,
    fontDirs ?? defaultSystemFontDirs(),
  );
  return selectFontFacesToEmbed(scanned);
}

async function encodeFamilyFontFaces(
  familyName: string,
  fontDirs?: string[],
): Promise<{ css: string; bytes: number }> {
  const faces = await resolveFontFacesForFamily(familyName, fontDirs);
  if (faces.length === 0) {
    return { css: '', bytes: 0 };
  }
  const escapedFamily = familyName.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  const rules: string[] = [];
  let totalBytes = 0;

  for (const face of faces) {
    const fmt = fontFormatForPath(face.filePath);
    if (!fmt) {
      continue;
    }
    let buf: Buffer;
    try {
      buf = await fs.promises.readFile(face.filePath);
    } catch {
      continue;
    }
    if (buf.length === 0 || buf.length > MAX_SINGLE_FACE_BYTES) {
      continue;
    }
    if (totalBytes + buf.length > MAX_TOTAL_EMBED_BYTES) {
      continue;
    }
    totalBytes += buf.length;
    const weightSpec = face.variable ? '100 900' : String(face.weight);
    rules.push(
      `@font-face {
  font-family: "${escapedFamily}";
  src: url("data:${fmt.mime};base64,${buf.toString('base64')}") format("${fmt.format}");
  font-weight: ${weightSpec};
  font-style: ${face.style};
  font-display: swap;
}`,
    );
  }
  return { css: rules.join('\n'), bytes: totalBytes };
}

/**
 * Build base64 `@font-face` CSS rules for the concrete font families listed in
 * `fontFamily`. Returns `''` in VS Code Web or when no local font files match.
 */
export async function buildEmbeddedFontFacesCss(
  fontFamily: string | undefined | null,
  options?: { fontDirs?: string[]; disableCache?: boolean },
): Promise<string> {
  if (isWebRuntime()) {
    return '';
  }
  const familyNames = parseFontFamilyNames(fontFamily);
  if (familyNames.length === 0) {
    return '';
  }

  const cssBlocks: string[] = [];
  let embeddedFamilies = 0;
  let totalBytes = 0;

  for (const familyName of familyNames) {
    if (embeddedFamilies >= MAX_FAMILIES_TO_EMBED) {
      break;
    }
    const cacheKey = familyName.toLowerCase();
    let entryPromise: Promise<{ css: string; bytes: number }>;
    if (options?.disableCache || options?.fontDirs) {
      entryPromise = encodeFamilyFontFaces(familyName, options?.fontDirs);
    } else {
      let cached = familyCssCache.get(cacheKey);
      if (!cached) {
        cached = encodeFamilyFontFaces(familyName);
        familyCssCache.set(cacheKey, cached);
      }
      entryPromise = cached;
    }

    const { css, bytes } = await entryPromise;
    if (!css) {
      continue;
    }
    if (totalBytes + bytes > MAX_TOTAL_EMBED_BYTES && cssBlocks.length > 0) {
      continue;
    }
    totalBytes += bytes;
    embeddedFamilies += 1;
    cssBlocks.push(css);
  }

  return cssBlocks.join('\n');
}

/**
 * Post-process an exported HTML file on disk (used for eBook HTML export) to
 * add `dir="rtl"` and `<pre>` / `<code>` `dir="ltr"` attributes.
 */
export async function applyDirectionAttributesToHtmlFile(
  filePath: string,
  direction: PreviewDirection | undefined,
): Promise<void> {
  if (direction !== 'rtl' || isWebRuntime()) {
    return;
  }
  const raw = await fs.promises.readFile(filePath, 'utf8');
  const updated = applyExportDirectionAttributes(raw, direction);
  if (updated !== raw) {
    await fs.promises.writeFile(filePath, updated, 'utf8');
  }
}
