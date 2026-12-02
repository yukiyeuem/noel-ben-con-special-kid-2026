import crypto from 'crypto';

export interface LeadSubmissionPayload {
  fullName?: unknown;
  phone?: unknown;
  address?: unknown;
  consent?: unknown;
  idempotencyKey?: unknown;
  utm?: unknown;
  device?: unknown;
  website?: unknown; // Honeypot field (must be empty)
}

export interface LeadSubmissionResult {
  status: number;
  body: {
    ok: boolean;
    message: string;
    duplicate?: boolean;
    mode?: 'google_sheets' | 'preview';
  };
}

const DEFAULT_CAMPAIGN_END_ISO = '2026-12-20T23:59:59+07:00';
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const RATE_LIMIT_MAX_REQUESTS = 8;
const IDEMPOTENCY_TTL_MS = 60 * 60 * 1000; // 1 hour

const rateLimitStore = new Map<string, {count: number; resetAt: number}>();
const idempotencyStore = new Map<string, number>();

export function getCampaignEndDate(): Date {
  const raw = process.env.CAMPAIGN_END_ISO?.trim() || DEFAULT_CAMPAIGN_END_ISO;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? new Date(DEFAULT_CAMPAIGN_END_ISO) : parsed;
}

export function isCampaignEnded(now: Date = new Date()): boolean {
  return now.getTime() > getCampaignEndDate().getTime();
}

export function formatVietnamTimestamp(date: Date = new Date()): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Ho_Chi_Minh',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('day')}/${get('month')}/${get('year')} ${get('hour')}:${get('minute')}:${get('second')}`;
}

export function normalizeVietnamesePhone(input: string): string {
  let cleaned = input.replace(/[\s.\-()]/g, '');
  if (cleaned.startsWith('+84')) {
    cleaned = '0' + cleaned.slice(3);
  } else if (cleaned.startsWith('84') && cleaned.length === 11) {
    cleaned = '0' + cleaned.slice(2);
  }
  return cleaned;
}

export function isValidVietnamesePhone(normalized: string): boolean {
  return /^0(3|5|7|8|9)\d{8}$/.test(normalized);
}

/**
 * Neutralizes spreadsheet formula injection by prefixing values that start
 * with formula trigger characters (=, +, -, @, tab, CR) with a single quote.
 */
export function sanitizeSheetCell(value: string): string {
  const trimmed = value.replace(/\r\n?/g, '\n').trim();
  if (!trimmed) return '';
  if (/^[=+\-@\t\r]/.test(trimmed)) {
    return `'${trimmed}`;
  }
  return trimmed;
}

function checkRateLimit(clientIp: string): boolean {
  const now = Date.now();
  // Prune expired entries occasionally
  if (rateLimitStore.size > 2000) {
    for (const [k, v] of rateLimitStore.entries()) {
      if (v.resetAt <= now) rateLimitStore.delete(k);
    }
  }
  const existing = rateLimitStore.get(clientIp);
  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(clientIp, {count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS});
    return true;
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  existing.count += 1;
  return true;
}

function checkAndRecordIdempotency(key: string): boolean {
  const now = Date.now();
  if (idempotencyStore.size > 5000) {
    for (const [k, expiresAt] of idempotencyStore.entries()) {
      if (expiresAt <= now) idempotencyStore.delete(k);
    }
  }
  const existing = idempotencyStore.get(key);
  if (existing && existing > now) {
    return false; // Duplicate
  }
  idempotencyStore.set(key, now + IDEMPOTENCY_TTL_MS);
  return true;
}

function base64UrlEncode(input: Buffer | string): string {
  const buf = typeof input === 'string' ? Buffer.from(input, 'utf8') : input;
  return buf.toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function getGoogleAccessToken(serviceAccountEmail: string, privateKey: string): Promise<string> {
  const nowSeconds = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(JSON.stringify({alg: 'RS256', typ: 'JWT'}));
  const payload = base64UrlEncode(
    JSON.stringify({
      iss: serviceAccountEmail,
      scope: 'https://www.googleapis.com/auth/spreadsheets',
      aud: 'https://oauth2.googleapis.com/token',
      iat: nowSeconds,
      exp: nowSeconds + 3600,
    }),
  );

  const unsignedJwt = `${header}.${payload}`;
  const cleanedKey = privateKey
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();
  const pemMatch = cleanedKey.match(/-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/);
  const formattedKey = pemMatch
    ? `-----BEGIN ${pemMatch[1]}-----\n${pemMatch[2].replace(/\s+/g, '').match(/.{1,64}/g)?.join('\n') ?? pemMatch[2]}\n-----END ${pemMatch[1]}-----\n`
    : cleanedKey;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const signature = base64UrlEncode(signer.sign(formattedKey));
  const assertion = `${unsignedJwt}.${signature}`;

  const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`Google OAuth token exchange failed (${tokenRes.status}): ${errText.slice(0, 200)}`);
  }

  const tokenJson = (await tokenRes.json()) as {access_token?: string};
  if (!tokenJson.access_token) {
    throw new Error('Google OAuth response did not include an access token');
  }
  return tokenJson.access_token;
}

function normalizeEnvString(value?: string): string {
  return (value ?? '').trim().replace(/^["']|["']$/g, '').trim();
}

function normalizeGoogleSheetId(raw?: string): string {
  const cleaned = normalizeEnvString(raw);
  const urlMatch = cleaned.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }
  return cleaned;
}

class GoogleSheetsApiError extends Error {
  statusCode: number;
  apiStatus: string;
  apiMessage: string;

  constructor(statusCode: number, apiStatus: string, apiMessage: string) {
    super(`Google Sheets API (${statusCode} ${apiStatus}): ${apiMessage}`);
    this.name = 'GoogleSheetsApiError';
    this.statusCode = statusCode;
    this.apiStatus = apiStatus;
    this.apiMessage = apiMessage;
  }
}

async function appendRowToGoogleSheet(row: string[]): Promise<void> {
  const email = normalizeEnvString(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);
  const privateKey = process.env.GOOGLE_PRIVATE_KEY?.trim() ?? '';
  const sheetId = normalizeGoogleSheetId(process.env.GOOGLE_SHEET_ID);

  if (!email || !privateKey || !sheetId) {
    throw new Error('MISSING_SHEET_CREDENTIALS');
  }

  const accessToken = await getGoogleAccessToken(email, privateKey);
  const encodedRange = encodeURIComponent('A:H');
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodedRange}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      majorDimension: 'ROWS',
      values: [row],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    let apiStatus = 'HTTP_' + response.status;
    let apiMessage = errText.replace(/\s+/g, ' ').trim().slice(0, 240);
    try {
      const parsed = JSON.parse(errText) as {error?: {status?: string; message?: string}};
      if (parsed?.error?.status) apiStatus = parsed.error.status;
      if (parsed?.error?.message) apiMessage = parsed.error.message;
    } catch {
      // Keep flattened text fallback
    }
    throw new GoogleSheetsApiError(response.status, apiStatus, apiMessage);
  }
}

export async function handleLeadSubmission(
  payload: LeadSubmissionPayload,
  clientIp: string,
): Promise<LeadSubmissionResult> {
  // 1. Campaign end check (Asia/Ho_Chi_Minh)
  if (isCampaignEnded()) {
    return {
      status: 410,
      body: {
        ok: false,
        message: 'Chương trình Noel Bên Con 2026 đã kết thúc thời gian đăng ký nhận quà (20/12/2026).',
      },
    };
  }

  // 2. Honeypot check: silently accept to avoid tipping off bots without storing
  if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
    return {
      status: 200,
      body: {
        ok: true,
        message: 'Special Kid đã ghi nhận thông tin nhận quà của ba mẹ!',
      },
    };
  }

  // 3. Rate limit check by IP
  if (!checkRateLimit(clientIp || 'unknown')) {
    return {
      status: 429,
      body: {
        ok: false,
        message: 'Ba mẹ thao tác hơi nhanh, vui lòng thử lại sau ít phút nhé.',
      },
    };
  }

  // 4. Strict field validation
  const fullName = typeof payload.fullName === 'string' ? payload.fullName.trim() : '';
  if (fullName.length < 2 || fullName.length > 60) {
    return {
      status: 400,
      body: {
        ok: false,
        message: 'Vui lòng nhập họ và tên phụ huynh hợp lệ (từ 2 đến 60 ký tự).',
      },
    };
  }

  const rawPhone = typeof payload.phone === 'string' ? payload.phone.trim() : '';
  const normalizedPhone = normalizeVietnamesePhone(rawPhone);
  if (!isValidVietnamesePhone(normalizedPhone)) {
    return {
      status: 400,
      body: {
        ok: false,
        message: 'Số điện thoại chưa đúng định dạng 10 số Việt Nam (đầu số 03, 05, 07, 08, 09).',
      },
    };
  }

  const address = typeof payload.address === 'string' ? payload.address.trim() : '';
  if (address.length < 5 || address.length > 300) {
    return {
      status: 400,
      body: {
        ok: false,
        message: 'Vui lòng nhập đầy đủ địa chỉ nhận quà (tối thiểu 5 ký tự).',
      },
    };
  }

  if (payload.consent !== true) {
    return {
      status: 400,
      body: {
        ok: false,
        message: 'Ba mẹ vui lòng xác nhận đồng ý cung cấp thông tin để Special Kid trao quà nhé.',
      },
    };
  }

  const idempotencyKey =
    typeof payload.idempotencyKey === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(payload.idempotencyKey.trim())
      ? payload.idempotencyKey.trim()
      : crypto.randomUUID();

  // 5. Idempotency check (deduplicate accidental double-clicks)
  if (!checkAndRecordIdempotency(idempotencyKey)) {
    return {
      status: 200,
      body: {
        ok: true,
        duplicate: true,
        message: 'Thông tin của ba mẹ đã được Special Kid ghi nhận trước đó rồi nhé!',
      },
    };
  }

  const utm = typeof payload.utm === 'string' ? payload.utm.trim().slice(0, 180) : '';
  const device = typeof payload.device === 'string' ? payload.device.trim().slice(0, 120) : '';

  // 6. Build row A..H matching exact specification §5.2
  // Phone is prefixed with ' so Google Sheets preserves the leading zero as text
  const row: string[] = [
    formatVietnamTimestamp(),
    sanitizeSheetCell(fullName),
    `'${normalizedPhone}`,
    sanitizeSheetCell(address),
    sanitizeSheetCell(utm || 'direct'),
    sanitizeSheetCell(device || 'unknown'),
    sanitizeSheetCell(idempotencyKey),
    'TRUE',
  ];

  // 7. Write to Google Sheets if configured; otherwise run in clean preview mode
  const hasSheetConfig = Boolean(
    process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL?.trim() &&
      process.env.GOOGLE_PRIVATE_KEY?.trim() &&
      process.env.GOOGLE_SHEET_ID?.trim(),
  );

  if (!hasSheetConfig) {
    return {
      status: 200,
      body: {
        ok: true,
        mode: 'preview',
        message:
          'Đăng ký thành công! Thông tin đã được xác thực (chế độ xem trước — hãy cấu hình Google Sheet trên Vercel để lưu trực tiếp).',
      },
    };
  }

  try {
    await appendRowToGoogleSheet(row);
    return {
      status: 200,
      body: {
        ok: true,
        mode: 'google_sheets',
        message: 'Special Kid đã nhận được thông tin nhận quà của ba mẹ. Chúc cả nhà Giáng sinh an lành!',
      },
    };
  } catch (error) {
    // Allow retry if upstream Google Sheets write failed
    idempotencyStore.delete(idempotencyKey);

    if (error instanceof GoogleSheetsApiError) {
      console.error(`Failed to write lead to Google Sheets: ${error.message}`);
      if (error.statusCode === 403) {
        const lower = error.apiMessage.toLowerCase();
        const isApiDisabled = lower.includes('has not been used') || lower.includes('disabled');
        return {
          status: 502,
          body: {
            ok: false,
            message: isApiDisabled
              ? 'Google Sheets API chưa được bật (Enable) trong Google Cloud Project. Quản trị viên vui lòng bật Google Sheets API rồi thử lại.'
              : 'Google Sheet chưa được chia sẻ quyền Chỉnh sửa (Editor) cho email Service Account. Quản trị viên vui lòng bấm Share trên Google Sheet và cấp quyền Editor rồi thử lại.',
          },
        };
      }
      if (error.statusCode === 404) {
        return {
          status: 502,
          body: {
            ok: false,
            message: 'Không tìm thấy Google Sheet theo GOOGLE_SHEET_ID đã cấu hình. Quản trị viên vui lòng kiểm tra lại ID bảng tính.',
          },
        };
      }
    } else {
      console.error('Failed to write lead to Google Sheets:', error instanceof Error ? error.message : 'Unknown error');
    }

    return {
      status: 502,
      body: {
        ok: false,
        message: 'Hệ thống đang bận một chút, ba mẹ vui lòng bấm gửi lại sau vài giây nhé!',
      },
    };
  }
}
