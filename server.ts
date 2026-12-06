import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PinAuthManager } from './src/server/pinAuth.ts';
import { generateWithFailover } from './src/server/geminiFailover.ts';
import {
  buildExtractionLanguageInstruction,
  buildTranslationInstruction,
  normalizeScanLanguage,
  normalizeTranslateTarget,
} from './src/utils/languages.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_PAGES_PER_REQUEST = 5;
const MAX_BASE64_CHARS_PER_PAGE = 8_000_000; // ~6MB encoded image per page
const MAX_TRANSLATE_CHARS = 50_000;

type OutputFormat = 'verbatim' | 'markdown' | 'bullets';

const FORMAT_INSTRUCTIONS: Record<OutputFormat, string> = {
  verbatim: [
    'You are InkSnap, an ultra-accurate multilingual handwriting and document OCR transcription engine.',
    'Transcribe ALL handwritten and printed text from the provided page image(s) verbatim.',
    'Preserve line breaks, paragraphs, numbered lists, bullet points, indentation, dates, and math formulas faithfully.',
    'Do not summarize, rewrite, or invent text that is not visible.',
    'If a word is genuinely unreadable even with context, write [illegible] in its place.',
    'Return ONLY the extracted text with no preamble, commentary, or markdown code fences.',
  ].join(' '),
  markdown: [
    'You are InkSnap, an ultra-accurate multilingual handwriting and document OCR transcription engine.',
    'Transcribe ALL handwritten and printed content from the provided page image(s) into clean, well-structured Markdown.',
    'Convert underlined or prominent titles into headings (#, ##), convert lists into - or 1. items, convert checkboxes into - [ ] or - [x], and format tables or equations cleanly.',
    'Preserve every detail and fact from the notes without adding commentary.',
    'If a word is genuinely unreadable, mark it as [illegible].',
    'Return ONLY the Markdown text with no intro or closing remarks.',
  ].join(' '),
  bullets: [
    'You are InkSnap, a multilingual document note synthesizer.',
    'Read all handwritten and printed content from the provided page image(s) and organize it into crisp, clean study bullets with clear section headings where appropriate.',
    'Stay strictly faithful to what is written on the page—do not invent facts.',
    'Return ONLY the clean bullet notes with no preamble or commentary.',
  ].join(' '),
};

function parseDataUrl(dataUrl: string): { mimeType: string; base64Data: string } | null {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl.trim());
  if (!match) return null;
  const mimeType = match[1];
  const base64Data = match[2].replace(/\s+/g, '');
  if (!ALLOWED_MIME_TYPES.has(mimeType)) return null;
  if (!base64Data || base64Data.length > MAX_BASE64_CHARS_PER_PAGE) return null;
  return { mimeType, base64Data };
}

function getClientKey(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim()) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'local';
}

async function createServer() {
  const app = express();
  const pinAuth = new PinAuthManager();

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '25mb' }));

  // Basic health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // PIN status & configuration routes
  app.get('/api/pin/status', (req, res) => {
    res.json(pinAuth.getStatus(req.headers.authorization));
  });

  app.post('/api/pin/unlock', (req, res) => {
    const result = pinAuth.unlock(req.body?.pin, getClientKey(req));
    if (!result.ok) {
      res.status(result.status).json({
        error: result.error,
        retryAfterSec: result.retryAfterSec,
      });
      return;
    }
    res.json({
      unlocked: true,
      token: result.token,
      status: pinAuth.getStatus(`Bearer ${result.token}`),
    });
  });

  app.post('/api/pin/lock', (req, res) => {
    pinAuth.revokeToken(req.headers.authorization);
    res.json(pinAuth.getStatus(undefined));
  });

  app.post('/api/pin/configure', (req, res) => {
    const enabled = Boolean(req.body?.enabled);
    const result = pinAuth.configure({
      enabled,
      newPin: req.body?.newPin,
      currentPin: req.body?.currentPin,
      authHeader: req.headers.authorization,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      status: result.status,
      token: result.token ?? '',
    });
  });

  // Multilingual handwriting & document extraction endpoint (with automatic backup model & backup key failover)
  app.post('/api/extract', async (req, res) => {
    if (!pinAuth.verifyBearerToken(req.headers.authorization)) {
      res.status(401).json({
        error: 'PIN required to extract handwriting.',
        pinRequired: true,
      });
      return;
    }

    const rawPages = req.body?.pages;
    if (!Array.isArray(rawPages) || rawPages.length === 0 || rawPages.length > MAX_PAGES_PER_REQUEST) {
      res.status(400).json({
        error: `Provide between 1 and ${MAX_PAGES_PER_REQUEST} page images to extract.`,
      });
      return;
    }

    const formatRaw = req.body?.format;
    const format: OutputFormat =
      formatRaw === 'markdown' || formatRaw === 'bullets' ? formatRaw : 'verbatim';
    const language = normalizeScanLanguage(req.body?.language);

    const imageParts: Array<{ inlineData: { mimeType: string; data: string } }> = [];
    for (let i = 0; i < rawPages.length; i++) {
      const page = rawPages[i];
      if (!page || typeof page.dataUrl !== 'string') {
        res.status(400).json({ error: `Page ${i + 1} is missing image data.` });
        return;
      }
      const parsed = parseDataUrl(page.dataUrl);
      if (!parsed) {
        res.status(400).json({
          error: `Page ${i + 1} has an unsupported format or exceeds size limits (JPEG, PNG, or WebP only).`,
        });
        return;
      }
      imageParts.push({
        inlineData: {
          mimeType: parsed.mimeType,
          data: parsed.base64Data,
        },
      });
    }

    const multiPageHint =
      imageParts.length > 1
        ? `There are ${imageParts.length} sequential pages. Extract every page in order in its original language and script, separating pages with a blank line and "--- Page N ---" heading starting from Page 2.`
        : 'Extract all text from this page accurately in its original language and script.';

    const systemInstruction = `${FORMAT_INSTRUCTIONS[format]} ${buildExtractionLanguageInstruction(language)}`;

    const result = await generateWithFailover({
      primaryKey: process.env.GEMINI_API_KEY,
      backupKey: process.env.GEMINI_BACKUP_API_KEY,
      contents: {
        parts: [...imageParts, { text: multiPageHint }],
      },
      systemInstruction,
      contextLabel: 'Extraction',
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({
      text: result.data.text,
      pageCount: imageParts.length,
      format,
      language,
      providerTier: result.data.tier,
    });
  });

  // Translation endpoint (e.g., Hindi -> English) with automatic backup model & backup key failover
  app.post('/api/translate', async (req, res) => {
    if (!pinAuth.verifyBearerToken(req.headers.authorization)) {
      res.status(401).json({
        error: 'PIN required to translate text.',
        pinRequired: true,
      });
      return;
    }

    const rawText = req.body?.text;
    if (typeof rawText !== 'string' || !rawText.trim()) {
      res.status(400).json({ error: 'Provide non-empty text to translate.' });
      return;
    }
    if (rawText.length > MAX_TRANSLATE_CHARS) {
      res.status(400).json({
        error: `Text is too long to translate at once (max ${MAX_TRANSLATE_CHARS.toLocaleString()} characters).`,
      });
      return;
    }

    const targetLanguage = normalizeTranslateTarget(req.body?.targetLanguage);
    const formatRaw = req.body?.format;
    const format: OutputFormat =
      formatRaw === 'markdown' || formatRaw === 'bullets' ? formatRaw : 'verbatim';

    const result = await generateWithFailover({
      primaryKey: process.env.GEMINI_API_KEY,
      backupKey: process.env.GEMINI_BACKUP_API_KEY,
      contents: rawText,
      systemInstruction: buildTranslationInstruction(targetLanguage, format),
      contextLabel: 'Translation',
    });

    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }

    res.json({
      translatedText: result.data.text,
      targetLanguage,
      providerTier: result.data.tier,
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('App build not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`InkSnap server running at http://localhost:${PORT}`);
  });
}

createServer().catch((error) => {
  console.error('Failed to start InkSnap server:', error);
  process.exit(1);
});
