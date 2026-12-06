import crypto from 'node:crypto';

export type PinSource = 'none' | 'env' | 'settings';

export interface PinStatus {
  enabled: boolean;
  source: PinSource;
  unlocked: boolean;
}

interface StoredHash {
  salt: string;
  hash: string;
}

interface FailureState {
  count: number;
  lockedUntil: number;
}

export const PIN_REGEX = /^\d{4}$/;
export const MAX_FAILED_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 30_000;
const TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export function isValidFourDigitPin(pin: unknown): pin is string {
  return typeof pin === 'string' && PIN_REGEX.test(pin);
}

function hashPin(pin: string, salt?: string): StoredHash {
  const actualSalt = salt ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(pin, actualSalt, 32).toString('hex');
  return { salt: actualSalt, hash: derived };
}

function verifyPinHash(pin: string, stored: StoredHash): boolean {
  const candidate = crypto.scryptSync(pin, stored.salt, 32);
  const expected = Buffer.from(stored.hash, 'hex');
  if (candidate.length !== expected.length) return false;
  return crypto.timingSafeEqual(candidate, expected);
}

export class PinAuthManager {
  private readonly sessionSecret: Buffer;
  private readonly envPinHash: StoredHash | null;
  private settingsPinHash: StoredHash | null = null;
  private readonly activeTokens = new Map<string, number>();
  private readonly failures = new Map<string, FailureState>();
  private readonly nowFn: () => number;

  constructor(options?: { envPin?: string; sessionSecret?: string; now?: () => number }) {
    this.nowFn = options?.now ?? (() => Date.now());
    const secretSource = options?.sessionSecret ?? process.env.SESSION_SECRET;
    this.sessionSecret = secretSource
      ? crypto.createHash('sha256').update(secretSource).digest()
      : crypto.randomBytes(32);

    const rawEnvPin = (options?.envPin ?? process.env.INKSNAP_PIN ?? '').trim();
    this.envPinHash = isValidFourDigitPin(rawEnvPin) ? hashPin(rawEnvPin) : null;
  }

  getSource(): PinSource {
    if (this.envPinHash) return 'env';
    if (this.settingsPinHash) return 'settings';
    return 'none';
  }

  isEnabled(): boolean {
    return this.getSource() !== 'none';
  }

  private getActiveHash(): StoredHash | null {
    return this.envPinHash ?? this.settingsPinHash;
  }

  private pruneExpiredTokens(): void {
    const now = this.nowFn();
    for (const [token, expiresAt] of this.activeTokens.entries()) {
      if (expiresAt <= now) {
        this.activeTokens.delete(token);
      }
    }
  }

  private issueToken(): string {
    this.pruneExpiredTokens();
    const nonce = crypto.randomBytes(24).toString('hex');
    const sig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(nonce)
      .digest('hex');
    const token = `${nonce}.${sig}`;
    this.activeTokens.set(token, this.nowFn() + TOKEN_TTL_MS);
    return token;
  }

  verifyBearerToken(authHeader: string | undefined): boolean {
    if (!this.isEnabled()) return true;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return false;
    const token = authHeader.slice('Bearer '.length).trim();
    if (!token) return false;
    this.pruneExpiredTokens();
    const expiresAt = this.activeTokens.get(token);
    if (!expiresAt || expiresAt <= this.nowFn()) {
      this.activeTokens.delete(token);
      return false;
    }
    const [nonce, sig] = token.split('.');
    if (!nonce || !sig) return false;
    const expectedSig = crypto
      .createHmac('sha256', this.sessionSecret)
      .update(nonce)
      .digest('hex');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expectedBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(sigBuf, expectedBuf);
  }

  getStatus(authHeader: string | undefined): PinStatus {
    const source = this.getSource();
    const enabled = source !== 'none';
    const unlocked = !enabled || this.verifyBearerToken(authHeader);
    return { enabled, source, unlocked };
  }

  unlock(
    pin: unknown,
    clientKey: string
  ): { ok: true; token: string } | { ok: false; status: number; error: string; retryAfterSec?: number } {
    const activeHash = this.getActiveHash();
    if (!activeHash) {
      return { ok: true, token: '' };
    }

    const now = this.nowFn();
    const state = this.failures.get(clientKey);
    if (state && state.lockedUntil > now) {
      const retryAfterSec = Math.ceil((state.lockedUntil - now) / 1000);
      return {
        ok: false,
        status: 429,
        error: `Too many incorrect attempts. Try again in ${retryAfterSec}s.`,
        retryAfterSec,
      };
    }

    if (!isValidFourDigitPin(pin)) {
      return { ok: false, status: 400, error: 'PIN must be exactly 4 digits.' };
    }

    if (!verifyPinHash(pin, activeHash)) {
      const prevCount = state && state.lockedUntil <= now ? (state.lockedUntil > 0 ? 0 : state.count) : (state?.count ?? 0);
      const nextCount = prevCount + 1;
      if (nextCount >= MAX_FAILED_ATTEMPTS) {
        this.failures.set(clientKey, {
          count: nextCount,
          lockedUntil: now + LOCKOUT_DURATION_MS,
        });
        return {
          ok: false,
          status: 429,
          error: `Too many incorrect attempts. Try again in ${Math.ceil(LOCKOUT_DURATION_MS / 1000)}s.`,
          retryAfterSec: Math.ceil(LOCKOUT_DURATION_MS / 1000),
        };
      }
      this.failures.set(clientKey, { count: nextCount, lockedUntil: 0 });
      const remaining = MAX_FAILED_ATTEMPTS - nextCount;
      return {
        ok: false,
        status: 401,
        error: `Incorrect PIN (${remaining} ${remaining === 1 ? 'attempt' : 'attempts'} left).`,
      };
    }

    this.failures.delete(clientKey);
    return { ok: true, token: this.issueToken() };
  }

  revokeToken(authHeader: string | undefined): void {
    if (!authHeader || !authHeader.startsWith('Bearer ')) return;
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      this.activeTokens.delete(token);
    }
  }

  configure(params: {
    enabled: boolean;
    newPin?: unknown;
    currentPin?: unknown;
    authHeader?: string;
  }):
    | { ok: true; status: PinStatus; token?: string }
    | { ok: false; status: number; error: string } {
    if (this.envPinHash) {
      return {
        ok: false,
        status: 403,
        error: 'PIN lock is managed by the server INKSNAP_PIN environment variable.',
      };
    }

    // If PIN is already enabled, require valid session token or matching current PIN
    if (this.settingsPinHash) {
      const hasValidSession = this.verifyBearerToken(params.authHeader);
      const hasValidCurrentPin =
        isValidFourDigitPin(params.currentPin) &&
        verifyPinHash(params.currentPin, this.settingsPinHash);
      if (!hasValidSession && !hasValidCurrentPin) {
        return { ok: false, status: 401, error: 'Unlock with your current PIN before changing PIN settings.' };
      }
    }

    if (!params.enabled) {
      this.settingsPinHash = null;
      this.activeTokens.clear();
      this.failures.clear();
      return {
        ok: true,
        status: { enabled: false, source: 'none', unlocked: true },
        token: '',
      };
    }

    if (!isValidFourDigitPin(params.newPin)) {
      return { ok: false, status: 400, error: 'Choose a 4-digit numeric PIN (0000-9999).' };
    }

    this.settingsPinHash = hashPin(params.newPin);
    this.activeTokens.clear();
    this.failures.clear();
    const token = this.issueToken();
    return {
      ok: true,
      status: { enabled: true, source: 'settings', unlocked: true },
      token,
    };
  }
}
