import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export const PRIMARY_MODEL = 'gemini-4-hydrogen';
export const BACKUP_MODEL = 'gemini-3.1-flash-lite';

export type FailoverTier = 'primary' | 'backup-model' | 'backup-key' | 'backup-key-model';

export interface FailoverTarget {
  tier: FailoverTier;
  apiKey: string;
  model: string;
}

export interface FailoverResult {
  text: string;
  tier: FailoverTier;
  model: string;
  attempts: number;
}

export interface ClassifiedApiError {
  status: 403 | 429 | 502;
  isKeyFailure: boolean;
  isRetryable: boolean;
  userMessage: string;
  rawMessage: string;
}

function isUsableApiKey(raw: string | undefined): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  return Boolean(trimmed) && trimmed !== 'MY_GEMINI_API_KEY';
}

/**
 * Builds an ordered list of real Gemini API execution targets:
 * 1. Primary key + primary model (gemini-4-hydrogen)
 * 2. Primary key + backup model (gemini-3.1-flash-lite)
 * 3. Backup key (GEMINI_BACKUP_API_KEY, if distinct) + primary model
 * 4. Backup key + backup model
 */
export function buildFailoverChain(
  primaryKeyRaw: string | undefined,
  backupKeyRaw: string | undefined
): FailoverTarget[] {
  const targets: FailoverTarget[] = [];
  const primaryKey = isUsableApiKey(primaryKeyRaw) ? primaryKeyRaw.trim() : null;
  const backupKey = isUsableApiKey(backupKeyRaw) ? backupKeyRaw.trim() : null;

  if (primaryKey) {
    targets.push({ tier: 'primary', apiKey: primaryKey, model: PRIMARY_MODEL });
    targets.push({ tier: 'backup-model', apiKey: primaryKey, model: BACKUP_MODEL });
  }

  if (backupKey && backupKey !== primaryKey) {
    targets.push({ tier: 'backup-key', apiKey: backupKey, model: PRIMARY_MODEL });
    targets.push({ tier: 'backup-key-model', apiKey: backupKey, model: BACKUP_MODEL });
  }

  return targets;
}

export function classifyGeminiError(err: unknown, contextLabel: string): ClassifiedApiError {
  const rawMessage = err instanceof Error ? err.message : `${contextLabel} failed.`;
  const upper = rawMessage.toUpperCase();

  if (
    upper.includes('429') ||
    upper.includes('RESOURCE_EXHAUSTED') ||
    upper.includes('RATE_LIMIT') ||
    upper.includes('QUOTA')
  ) {
    return {
      status: 429,
      isKeyFailure: false,
      isRetryable: true,
      userMessage: 'API rate limit reached across primary and backup endpoints. Wait a moment and try again.',
      rawMessage,
    };
  }

  if (
    upper.includes('403') ||
    upper.includes('PERMISSION_DENIED') ||
    upper.includes('API_KEY_INVALID') ||
    upper.includes('UNAUTHENTICATED')
  ) {
    return {
      status: 403,
      isKeyFailure: true,
      isRetryable: false,
      userMessage: 'API key was rejected. Check GEMINI_API_KEY in Settings > Secrets.',
      rawMessage,
    };
  }

  return {
    status: 502,
    isKeyFailure: false,
    isRetryable: true,
    userMessage: `${contextLabel} failed: ${rawMessage}`,
    rawMessage,
  };
}

export interface GenerateWithFailoverOptions {
  primaryKey?: string;
  backupKey?: string;
  contents: unknown;
  systemInstruction: string;
  contextLabel: string;
  backoffMs?: number;
  // Optional dependency injection for deterministic unit testing
  invoke?: (target: FailoverTarget) => Promise<string>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Executes a Gemini generateContent call with automatic failover across backup model
 * and optional backup API key (GEMINI_BACKUP_API_KEY). Never fabricates outputs.
 */
export async function generateWithFailover(
  options: GenerateWithFailoverOptions
): Promise<
  | { ok: true; data: FailoverResult }
  | { ok: false; status: 403 | 422 | 429 | 502 | 503; error: string }
> {
  const chain = buildFailoverChain(options.primaryKey, options.backupKey);
  if (chain.length === 0) {
    return {
      ok: false,
      status: 503,
      error:
        'Gemini API key is not configured on the server. Add GEMINI_API_KEY in Settings > Secrets.',
    };
  }

  const baseBackoff = options.backoffMs ?? 250;
  let lastError: ClassifiedApiError | null = null;
  let emptyResponseSeen = false;
  const failedKeys = new Set<string>();
  let attempts = 0;

  for (let i = 0; i < chain.length; i++) {
    const target = chain[i];

    // If an API key itself was rejected (403/invalid), skip remaining models on that same key
    if (failedKeys.has(target.apiKey)) {
      continue;
    }

    if (attempts > 0 && baseBackoff > 0) {
      await sleep(Math.min(1000, baseBackoff * attempts));
    }

    attempts += 1;
    try {
      const rawText = options.invoke
        ? await options.invoke(target)
        : await invokeGeminiSdk(target, options.contents, options.systemInstruction);

      const trimmed = (rawText ?? '').trim();
      if (trimmed) {
        return {
          ok: true,
          data: {
            text: trimmed,
            tier: target.tier,
            model: target.model,
            attempts,
          },
        };
      }
      emptyResponseSeen = true;
    } catch (err: unknown) {
      const classified = classifyGeminiError(err, options.contextLabel);
      lastError = classified;
      if (classified.isKeyFailure) {
        failedKeys.add(target.apiKey);
      }
    }
  }

  if (lastError) {
    return {
      ok: false,
      status: lastError.status,
      error: lastError.userMessage,
    };
  }

  if (emptyResponseSeen) {
    return {
      ok: false,
      status: 422,
      error: `${options.contextLabel} returned empty text. Try better lighting or enabling Ink Enhance.`,
    };
  }

  return {
    ok: false,
    status: 502,
    error: `${options.contextLabel} failed. Please try again.`,
  };
}

async function invokeGeminiSdk(
  target: FailoverTarget,
  contents: unknown,
  systemInstruction: string
): Promise<string> {
  const ai = new GoogleGenAI({
    apiKey: target.apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const response = await ai.models.generateContent({
    model: target.model,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    contents: contents as any,
    config: {
      systemInstruction,
      thinkingConfig: {
        thinkingLevel: ThinkingLevel.LOW,
      },
    },
  });

  return response.text ?? '';
}
