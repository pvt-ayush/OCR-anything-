import type { ClientPlatform, OutputFormat } from '../types';

/**
 * Cleans and formats raw text produced by the on-device Tesseract OCR engine
 * so Verbatim, Markdown, and Bullets modes work consistently even offline.
 */
export function formatLocalOcrText(rawText: string, format: OutputFormat): string {
  const normalizedLines = rawText
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim());

  // Collapse runs of more than one empty line
  const compactLines: string[] = [];
  for (const line of normalizedLines) {
    if (line === '') {
      if (compactLines.length > 0 && compactLines[compactLines.length - 1] !== '') {
        compactLines.push('');
      }
    } else {
      compactLines.push(line);
    }
  }
  while (compactLines.length > 0 && compactLines[compactLines.length - 1] === '') {
    compactLines.pop();
  }

  if (compactLines.length === 0) return '';

  if (format === 'verbatim') {
    return compactLines.join('\n');
  }

  if (format === 'bullets') {
    return compactLines
      .filter((line) => line.length > 0)
      .map((line) => {
        const stripped = line.replace(/^[-*•·▪]+\s*/, '').trim();
        if (!stripped) return '';
        return `- ${stripped}`;
      })
      .filter(Boolean)
      .join('\n');
  }

  // Markdown mode: elevate a short opening title line and normalize bullet/number markers
  let headingApplied = false;
  return compactLines
    .map((line) => {
      if (!line) return '';
      if (/^[•·▪]\s*/.test(line)) {
        return `- ${line.replace(/^[•·▪]\s*/, '').trim()}`;
      }
      if (/^\d+[.)]\s+/.test(line)) {
        return line.replace(/^(\d+)[.)]\s+/, '$1. ');
      }
      if (!headingApplied && line.length <= 64 && !/[.!?]$/.test(line)) {
        headingApplied = true;
        return `# ${line}`;
      }
      return line;
    })
    .join('\n');
}

/**
 * Combines extracted text across multiple scanned pages into a single note,
 * using the same page divider format as server-side extraction.
 */
export function combineLocalPages(pageTexts: readonly string[]): string {
  const cleaned = pageTexts.map((t) => t.trim()).filter((t) => t.length > 0);
  if (cleaned.length === 0) return '';
  if (cleaned.length === 1) return cleaned[0];
  return cleaned
    .map((text, idx) => (idx === 0 ? text : `--- Page ${idx + 1} ---\n\n${text}`))
    .join('\n\n');
}

/**
 * Detects the client operating system / device family for highlighting the right
 * download and install instructions (Windows, Android, iOS, macOS, Linux).
 */
export function detectClientPlatform(
  userAgent: string,
  maxTouchPoints: number = 0
): ClientPlatform {
  const ua = userAgent.toLowerCase();
  if (/iphone|ipad|ipod/.test(ua) || (/macintosh/.test(ua) && maxTouchPoints > 1)) {
    return 'ios';
  }
  if (/android/.test(ua)) {
    return 'android';
  }
  if (/windows|win32|win64|wow64/.test(ua)) {
    return 'windows';
  }
  if (/macintosh|mac os x/.test(ua)) {
    return 'macos';
  }
  return 'linux';
}

/**
 * Generates the contents of a standard Windows Internet Shortcut (.url) file
 * so Windows users can save a one-click launcher to their Desktop or Start Menu.
 */
export function buildWindowsShortcutContent(appUrl: string): string {
  const safeUrl = appUrl.trim() || 'https://localhost:3000/';
  return `[InternetShortcut]\r\nURL=${safeUrl}\r\nIconIndex=0\r\n`;
}
