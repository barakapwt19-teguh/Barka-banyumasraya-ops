import crypto from 'crypto';
import { getAuthSecretString } from '@/lib/auth';

export const CAPTCHA_COOKIE = 'baraka_captcha';
const CAPTCHA_TTL_MS = 5 * 60 * 1000; // 5 menit
const usedNonces = new Map<string, number>();

function getCaptchaSecret(): string {
  return process.env.CAPTCHA_SECRET || getAuthSecretString();
}

function cleanupExpiredNonces(now: number) {
  if (usedNonces.size < 200) return;
  for (const [nonce, exp] of usedNonces.entries()) {
    if (exp <= now) usedNonces.delete(nonce);
  }
}

function signCaptcha(nonce: string, expiresAt: number, answer: string): string {
  return crypto
    .createHmac('sha256', getCaptchaSecret())
    .update(`${nonce}.${expiresAt}.${answer}`)
    .digest('hex');
}

export function createCaptchaChallenge(): { question: string; cookieValue: string } {
  const a = crypto.randomInt(1, 10); // 1–9
  const b = crypto.randomInt(1, 10); // 1–9
  const answer = String(a + b);
  const nonce = crypto.randomBytes(12).toString('hex');
  const expiresAt = Date.now() + CAPTCHA_TTL_MS;
  const sig = signCaptcha(nonce, expiresAt, answer);

  return {
    question: `${a} + ${b} = ?`,
    cookieValue: `${nonce}.${expiresAt}.${sig}`,
  };
}

export function verifyCaptchaToken(
  cookieValue: string | undefined,
  userAnswer: string
): boolean {
  if (!cookieValue || !userAnswer) return false;
  const cleanAnswer = userAnswer.trim();
  if (!/^\d{1,3}$/.test(cleanAnswer)) return false;

  const parts = cookieValue.split('.');
  if (parts.length !== 3) return false;
  const [nonce, expStr, sigHex] = parts;
  const expiresAt = Number(expStr);
  if (!nonce || !Number.isFinite(expiresAt) || !/^[0-9a-f]{64}$/i.test(sigHex)) {
    return false;
  }

  const now = Date.now();
  cleanupExpiredNonces(now);
  if (now > expiresAt) return false;
  if (usedNonces.has(nonce)) return false;

  const expectedHex = signCaptcha(nonce, expiresAt, cleanAnswer);
  const aBuf = Buffer.from(sigHex, 'hex');
  const bBuf = Buffer.from(expectedHex, 'hex');
  if (aBuf.length !== bBuf.length) return false;

  const ok = crypto.timingSafeEqual(aBuf, bBuf);
  // Tandai nonce terpakai agar tidak bisa dipakai ulang untuk brute-force
  usedNonces.set(nonce, expiresAt);
  return ok;
}
