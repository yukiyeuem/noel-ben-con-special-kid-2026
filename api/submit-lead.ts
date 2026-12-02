import crypto from 'crypto';
import type {IncomingMessage, ServerResponse} from 'http';

interface VercelRequest extends IncomingMessage {
  body?: unknown;
}

interface VercelResponse extends ServerResponse {
  status?: (code: number) => VercelResponse;
  json?: (data: unknown) => void;
}

const DEFAULT_CAMPAIGN_END_ISO = '2026-12-20T23:59:59+07:00';
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 8;
const IDEMPOTENCY_TTL_MS = 60 * 60 * 1000;

const rateLimitStore = new Map<string, {count: number; resetAt: number}>();
const idempotencyStore = new Map<string, number>();

function sendJson(res: VercelResponse, statusCode: number, data: unknown) {
  if (typeof res.status === 'function' && typeof res.json === 'function') {
    res.status(statusCode).json(data);
    return;
  }
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

async function readJsonBody(req: VercelRequest): Promise<Record<string, unknown>> {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'string') {
      return req.body.trim() ? (JSON.parse(req.body) as Record<string, unknown>) : {};
    }
    if (Buffer.isBuffer(req.body)) {
      const txt = req.body.toString('utf8').trim();
      return txt ? (JSON.parse(txt) as Record<string, unknown>) : {};
    }
    if (typeof req.body === 'object') {
      return req.body as Record<string, unknown>;
    }
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

function normalizeEnvString(value?: string): string {
  return (value ?? '').trim().replace(/^["']|["']$/g, '').trim();
}

function normalizeGoogleSheetId(raw?: string): string {
  const cleaned = normalizeEnvString(raw);
  const match = cleaned.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  return match?.[1] || cleaned;
}

/**
 * Normalizes any PEM private key representation (multiline, literal \n, or stripped newlines)
 * into a valid PKCS#8 PEM string for Node.js crypto.
 */
function normalizePemPrivateKey(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^["']|["']$/g, '')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();

  const pemMatch = cleaned.match(/-----BEGIN ([A-Z ]+)-----([\s\S]*?)-----END \1-----/);
  if (pemMatch) {
    const label = pemMatch[1];
    const base64Body = pemMatch[2].replace(/\s+/g, '');
    const wrapped = base64Body.match(/.{1,64}/g)?.join('\n') ?? base64Body;
    return `-----BEGIN ${label}-----\n${wrapped}\n-----END ${label}-----\n`;
  }
  return cleaned;
}

function isCampaignEnded(): boolean {
  const raw = process.env.CAMPAIGN_END_ISO?.trim() || DEFAULT_CAMPAIGN_END_ISO;
  const parsed = new Date(raw);
  const endDate = Number.isNaN(parsed.getTime()) ? new Date(DEFAULT_CAMPAIGN_END_ISO) : parsed;
  return Date.now() > endDate.getTime();
}

function formatVietnamTimestamp(date: Date = new Date()): string {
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

function normalizeVietnamesePhone(input: string): string {
  let cleaned = input.replace(/[\s.\-()]/g, '');
  if (cleaned.startsWith('+84')) {
    cleaned = '0' + cleaned.slice(3);
  } else if (cleaned.startsWith('84') && cleaned.length === 11) {
    cleaned = '0' + cleaned.slice(2);
  }
  return cleaned;
}

function sanitizeSheetCell(value: string): string {
  const trimmed = value.replace(/\r\n?/g, '\n').trim();
  if (!trimmed) return '';
  return /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
}

function checkRateLimit(clientIp: string): boolean {
  const now = Date.now();
  const existing = rateLimitStore.get(clientIp);
  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(clientIp, {count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS});
    return true;
  }
  if (existing.count >= RATE_LIMIT_MAX_REQUESTS) return false;
  existing.count += 1;
  return true;
}

function checkAndRecordIdempotency(key: string): boolean {
  const now = Date.now();
  const existing = idempotencyStore.get(key);
  if (existing && existing > now) return false;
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
  const formattedKey = normalizePemPrivateKey(privateKey);
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsignedJwt);
  signer.end();
  const assertion = `${unsignedJwt}.${base64UrlEncode(signer.sign(formattedKey))}`;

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
    throw new Error(`OAUTH_${tokenRes.status}: ${errText.replace(/\s+/g, ' ').slice(0, 200)}`);
  }

  const tokenJson = (await tokenRes.json()) as {access_token?: string};
  if (!tokenJson.access_token) {
    throw new Error('OAUTH_NO_TOKEN');
  }
  return tokenJson.access_token;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    sendJson(res, 405, {ok: false, message: 'Method not allowed'});
    return;
  }

  try {
    if (isCampaignEnded()) {
      sendJson(res, 410, {
        ok: false,
        message: 'Chương trình Noel Bên Con 2026 đã kết thúc thời gian đăng ký nhận quà (20/12/2026).',
      });
      return;
    }

    const payload = await readJsonBody(req);

    if (typeof payload.website === 'string' && payload.website.trim().length > 0) {
      sendJson(res, 200, {ok: true, message: 'Special Kid đã ghi nhận thông tin nhận quà của ba mẹ!'});
      return;
    }

    const forwarded = req.headers['x-forwarded-for'];
    const clientIp =
      typeof forwarded === 'string'
        ? forwarded.split(',')[0].trim()
        : Array.isArray(forwarded)
          ? forwarded[0]
          : req.socket?.remoteAddress || 'unknown';

    if (!checkRateLimit(clientIp)) {
      sendJson(res, 429, {ok: false, message: 'Ba mẹ thao tác hơi nhanh, vui lòng thử lại sau ít phút nhé.'});
      return;
    }

    const fullName = typeof payload.fullName === 'string' ? payload.fullName.trim() : '';
    if (fullName.length < 2 || fullName.length > 60) {
      sendJson(res, 400, {ok: false, message: 'Vui lòng nhập họ và tên phụ huynh hợp lệ (từ 2 đến 60 ký tự).'});
      return;
    }

    const rawPhone = typeof payload.phone === 'string' ? payload.phone.trim() : '';
    const normalizedPhone = normalizeVietnamesePhone(rawPhone);
    if (!/^0(3|5|7|8|9)\d{8}$/.test(normalizedPhone)) {
      sendJson(res, 400, {
        ok: false,
        message: 'Số điện thoại chưa đúng định dạng 10 số Việt Nam (đầu số 03, 05, 07, 08, 09).',
      });
      return;
    }

    const address = typeof payload.address === 'string' ? payload.address.trim() : '';
    if (address.length < 5 || address.length > 300) {
      sendJson(res, 400, {ok: false, message: 'Vui lòng nhập đầy đủ địa chỉ nhận quà (tối thiểu 5 ký tự).'});
      return;
    }

    if (payload.consent !== true) {
      sendJson(res, 400, {
        ok: false,
        message: 'Ba mẹ vui lòng xác nhận đồng ý cung cấp thông tin để Special Kid trao quà nhé.',
      });
      return;
    }

    const idempotencyKey =
      typeof payload.idempotencyKey === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(payload.idempotencyKey.trim())
        ? payload.idempotencyKey.trim()
        : crypto.randomUUID();

    if (!checkAndRecordIdempotency(idempotencyKey)) {
      sendJson(res, 200, {
        ok: true,
        duplicate: true,
        message: 'Thông tin của ba mẹ đã được Special Kid ghi nhận trước đó rồi nhé!',
      });
      return;
    }

    const utm = typeof payload.utm === 'string' ? payload.utm.trim().slice(0, 180) : '';
    const device = typeof payload.device === 'string' ? payload.device.trim().slice(0, 120) : '';

    const email = normalizeEnvString(process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL);
    const privateKey = process.env.GOOGLE_PRIVATE_KEY?.trim() ?? '';
    const sheetId = normalizeGoogleSheetId(process.env.GOOGLE_SHEET_ID);

    if (!email || !privateKey || !sheetId) {
      sendJson(res, 200, {
        ok: true,
        mode: 'preview',
        message:
          'Đăng ký thành công! Thông tin đã được xác thực (chế độ xem trước — hãy cấu hình Google Sheet trên Vercel để lưu trực tiếp).',
      });
      return;
    }

    const row = [
      formatVietnamTimestamp(),
      sanitizeSheetCell(fullName),
      `'${normalizedPhone}`,
      sanitizeSheetCell(address),
      sanitizeSheetCell(utm || 'direct'),
      sanitizeSheetCell(device || 'unknown'),
      sanitizeSheetCell(idempotencyKey),
      'TRUE',
    ];

    try {
      const accessToken = await getGoogleAccessToken(email, privateKey);
      const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${encodeURIComponent('A:H')}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`;

      const sheetsRes = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({majorDimension: 'ROWS', values: [row]}),
      });

      if (!sheetsRes.ok) {
        idempotencyStore.delete(idempotencyKey);
        const errText = await sheetsRes.text();
        let apiMsg = errText.replace(/\s+/g, ' ').slice(0, 220);
        try {
          const parsed = JSON.parse(errText) as {error?: {message?: string}};
          if (parsed?.error?.message) apiMsg = parsed.error.message;
        } catch {
          // keep fallback
        }
        console.error(`Google Sheets API (${sheetsRes.status}): ${apiMsg}`);

        if (sheetsRes.status === 403) {
          const isDisabled = apiMsg.toLowerCase().includes('disabled') || apiMsg.toLowerCase().includes('has not been used');
          sendJson(res, 502, {
            ok: false,
            message: isDisabled
              ? 'Google Sheets API chưa được bật (Enable) trong Google Cloud Project. Quản trị viên vui lòng bật Google Sheets API rồi thử lại.'
              : 'Google Sheet chưa được chia sẻ quyền Chỉnh sửa (Editor) cho email Service Account. Quản trị viên vui lòng bấm Share trên Google Sheet và cấp quyền Editor rồi thử lại.',
          });
          return;
        }
        if (sheetsRes.status === 404) {
          sendJson(res, 502, {
            ok: false,
            message: 'Không tìm thấy Google Sheet theo GOOGLE_SHEET_ID đã cấu hình. Quản trị viên vui lòng kiểm tra lại ID bảng tính.',
          });
          return;
        }

        sendJson(res, 502, {ok: false, message: 'Hệ thống đang bận một chút, ba mẹ vui lòng bấm gửi lại sau vài giây nhé!'});
        return;
      }

      sendJson(res, 200, {
        ok: true,
        mode: 'google_sheets',
        message: 'Special Kid đã nhận được thông tin nhận quà của ba mẹ. Chúc cả nhà Giáng sinh an lành!',
      });
    } catch (err) {
      idempotencyStore.delete(idempotencyKey);
      const errMsg = err instanceof Error ? err.message : 'Unknown error';
      console.error('Google Sheets submission error:', errMsg);
      const isKeyError = /DECODER|PEM|unsupported|OAUTH_/i.test(errMsg);
      sendJson(res, 502, {
        ok: false,
        message: isKeyError
          ? 'Lỗi xác thực GOOGLE_PRIVATE_KEY hoặc GOOGLE_SERVICE_ACCOUNT_EMAIL. Quản trị viên vui lòng kiểm tra lại biến môi trường trên Vercel.'
          : 'Hệ thống đang bận một chút, ba mẹ vui lòng bấm gửi lại sau vài giây nhé!',
      });
    }
  } catch (err) {
    console.error('Unhandled /api/submit-lead error:', err instanceof Error ? err.message : 'Unknown error');
    sendJson(res, 500, {
      ok: false,
      message: 'Có lỗi xử lý từ máy chủ, ba mẹ vui lòng thử lại sau giây lát nhé!',
    });
  }
}
