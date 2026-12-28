/**
 * Pure synchronous SHA-256 hashing utility (salted) so default/custom teacher passwords
 * are stored as hashes in Google Sheets instead of raw plain-text.
 */

export const DEFAULT_TEACHER_PASSWORD = '123';
const HASH_SALT = 'SATKHS_AUTH_V1::';

function rightRotate(value: number, amount: number): number {
  return (value >>> amount) | (value << (32 - amount));
}

function sha256Hex(ascii: string): string {
  const utf8 = unescape(encodeURIComponent(ascii));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  const words: number[] = [];
  const bitLength = utf8.length * 8;

  const hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, number> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let padded = utf8 + '\x80';
  while ((padded.length % 64) - 56) padded += '\x00';
  for (let i = 0; i < padded.length; i++) {
    const j = padded.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (bitLength / maxWord) | 0;
  words[words.length] = bitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0, 8);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash.unshift((temp1 + temp2) | 0);
      hash[4] = (hash[4] + temp1) | 0;
      hash.length = 8;
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  let result = '';
  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result;
}

export function hashPassword(rawPassword: string): string {
  return `sha256:${sha256Hex(HASH_SALT + rawPassword)}`;
}

export const DEFAULT_TEACHER_PASSWORD_HASH = hashPassword(DEFAULT_TEACHER_PASSWORD);

/** Normalize phone number into clean digits-only login username; fallback to teacherId if phone missing */
export function normalizePhoneUsername(phone: string, fallbackTeacherId: string): string {
  const digits = String(phone ?? '').replace(/\D+/g, '');
  if (digits.length >= 6) return digits;
  return String(fallbackTeacherId ?? '').trim();
}

/** Canonical key for matching phone numbers regardless of leading 0, +855, spaces, or dashes */
export function phoneMatchKey(raw: string): string {
  let digits = String(raw ?? '').replace(/\D+/g, '');
  if (digits.startsWith('855') && digits.length >= 11) {
    digits = digits.slice(3);
  }
  digits = digits.replace(/^0+/, '');
  return digits;
}
