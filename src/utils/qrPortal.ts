import QRCode from 'qrcode';

export const SAFE_STUDENT_ID_RE = /^[A-Za-z0-9_-]{2,40}$/;

/** Normalize and validate a Student ID so untrusted URL/scanner input cannot inject unexpected values */
export function sanitizeStudentId(raw: string): string {
  const cleaned = String(raw ?? '').trim().toUpperCase();
  if (!cleaned || !SAFE_STUDENT_ID_RE.test(cleaned)) return '';
  return cleaned;
}

/** Build the direct QR verification & student portal link for a Student ID card (no secrets or PII) */
export function buildStudentQrUrl(studentId: string, baseOrigin?: string): string {
  const cleanId = sanitizeStudentId(studentId);
  const origin =
    baseOrigin ||
    (typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://satkhs.app/');

  if (!cleanId) return origin;

  try {
    const url = new URL(origin);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return `/?portal=student&studentId=${encodeURIComponent(cleanId)}&mode=verify`;
    }
    url.search = '';
    url.hash = '';
    url.searchParams.set('portal', 'student');
    url.searchParams.set('studentId', cleanId);
    url.searchParams.set('mode', 'verify');
    return url.toString();
  } catch {
    return `/?portal=student&studentId=${encodeURIComponent(cleanId)}&mode=verify`;
  }
}

export interface StudentQrIntent {
  studentId: string;
  mode: 'verify' | 'portal';
}

/** Parse either a scanned portal QR URL or a raw Student ID typed/scanned by a handheld QR reader */
export function parseStudentQrInput(raw: string): StudentQrIntent | null {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return null;

  // Attempt URL parse when input contains query syntax or protocol
  if (trimmed.includes('://') || trimmed.includes('studentId=') || trimmed.startsWith('?')) {
    try {
      const url = trimmed.startsWith('?')
        ? new URL(`https://local.invalid/${trimmed}`)
        : new URL(trimmed);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      const sid = sanitizeStudentId(url.searchParams.get('studentId') ?? '');
      if (!sid) return null;
      const modeParam = (url.searchParams.get('mode') ?? '').toLowerCase();
      return {
        studentId: sid,
        mode: modeParam === 'portal' ? 'portal' : 'verify',
      };
    } catch {
      return null;
    }
  }

  // Fallback: direct Student ID string
  const direct = sanitizeStudentId(trimmed);
  if (!direct) return null;
  return { studentId: direct, mode: 'verify' };
}

/** Read and validate QR deep-link parameters from the current browser URL */
export function readQrIntentFromLocation(): StudentQrIntent | null {
  if (typeof window === 'undefined' || !window.location?.search) return null;
  const params = new URLSearchParams(window.location.search);
  const rawSid = params.get('studentId');
  const portal = (params.get('portal') ?? '').toLowerCase();
  if (!rawSid && portal !== 'student') return null;
  const sid = sanitizeStudentId(rawSid ?? '');
  if (!sid) return null;
  const modeParam = (params.get('mode') ?? '').toLowerCase();
  return {
    studentId: sid,
    mode: modeParam === 'portal' ? 'portal' : 'verify',
  };
}

/** Generate and download a print-ready PNG QR code badge for a student ID card */
export async function downloadStudentQrPng(
  studentId: string,
  studentLabel: string,
  qrUrl: string
): Promise<void> {
  const cleanId = sanitizeStudentId(studentId);
  if (!cleanId) return;

  const qrSize = 320;
  const pad = 28;
  const footerHeight = 56;
  const canvas = document.createElement('canvas');
  canvas.width = qrSize + pad * 2;
  canvas.height = qrSize + pad * 2 + footerHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, qrUrl, {
    width: qrSize,
    margin: 1,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#2B1512',
      light: '#FFFFFF',
    },
  });

  ctx.drawImage(qrCanvas, pad, pad);

  ctx.fillStyle = '#59131A';
  ctx.font = 'bold 18px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText(cleanId, canvas.width / 2, qrSize + pad + 24);

  if (studentLabel) {
    ctx.fillStyle = '#5A423A';
    ctx.font = '14px sans-serif';
    ctx.fillText(studentLabel.slice(0, 36), canvas.width / 2, qrSize + pad + 46);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = `QR_${cleanId}.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
