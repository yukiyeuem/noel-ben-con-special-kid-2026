export const CANVAS_SIZE = 1080;
export const EXPORT_SIZE = 2160;

export const PHOTO_RECT = {
  x: 193,
  y: 133,
  w: 695,
  h: 587,
} as const;

export const PHOTO_BLEED = 4;
export const PHOTO_TOP_RADIUS = 20;

export const CAMPAIGN_START_DISPLAY = '05/12/2026';
export const CAMPAIGN_END_DISPLAY = '20/12/2026';
export const CAMPAIGN_END_ISO = '2026-12-20T23:59:59+07:00';
export const DATA_DELETION_DATE_DISPLAY = '01/01/2027';

export const CONTEST_HASHTAGS = '#NoelBenCon #SpecialKid #HoMax';
export const OUTPUT_FILENAME = 'NoelBenCon_SpecialKid.png';
export const DEFAULT_FANPAGE_URL = 'https://www.facebook.com/specialkid.vn';

export interface ClientEnvironment {
  os: 'iOS' | 'Android' | 'Desktop';
  browser: 'Facebook IAB' | 'Zalo IAB' | 'Safari' | 'Chrome' | 'Other';
  isInAppBrowser: boolean;
  label: string;
}

export function isCampaignEndedClient(search: string = typeof window !== 'undefined' ? window.location.search : ''): boolean {
  const params = new URLSearchParams(search);
  if (params.get('ended') === '1') {
    return true;
  }
  const endMs = new Date(CAMPAIGN_END_ISO).getTime();
  return Date.now() > endMs;
}

export function isDebugModeEnabled(search: string = typeof window !== 'undefined' ? window.location.search : ''): boolean {
  const params = new URLSearchParams(search);
  return params.get('debug') === '1';
}

export function getSafeFanpageUrl(): string {
  const env = import.meta.env as Record<string, string | undefined>;
  const raw = (env.NEXT_PUBLIC_FANPAGE_POST_URL || env.VITE_FANPAGE_POST_URL || DEFAULT_FANPAGE_URL).trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_FANPAGE_URL;
}

export function detectEnvironment(): ClientEnvironment {
  if (typeof navigator === 'undefined') {
    return {os: 'Desktop', browser: 'Other', isInAppBrowser: false, label: 'Desktop / Other'};
  }
  const ua = navigator.userAgent || '';

  const isIOS =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && typeof navigator.maxTouchPoints === 'number' && navigator.maxTouchPoints > 1);
  const isAndroid = /Android/i.test(ua);
  const os: ClientEnvironment['os'] = isIOS ? 'iOS' : isAndroid ? 'Android' : 'Desktop';

  const isFacebookIAB = /FBAN|FBAV|FB_IAB|FBIOS|Messenger/i.test(ua);
  const isZaloIAB = /Zalo/i.test(ua);
  const isChrome = /CriOS|Chrome/i.test(ua) && !/Edg|OPR/i.test(ua);
  const isSafari = /Safari/i.test(ua) && !/CriOS|Chrome|FxiOS|Edg/i.test(ua);

  let browser: ClientEnvironment['browser'] = 'Other';
  if (isFacebookIAB) browser = 'Facebook IAB';
  else if (isZaloIAB) browser = 'Zalo IAB';
  else if (isChrome) browser = 'Chrome';
  else if (isSafari) browser = 'Safari';

  const isInAppBrowser = isFacebookIAB || isZaloIAB;
  return {
    os,
    browser,
    isInAppBrowser,
    label: `${os} / ${browser}`,
  };
}

export function extractUtmSummary(): string {
  if (typeof window === 'undefined') return 'direct';
  const params = new URLSearchParams(window.location.search);
  const keys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'fbclid'];
  const collected: string[] = [];
  for (const key of keys) {
    const val = params.get(key)?.trim();
    if (val) {
      collected.push(`${key}=${val.slice(0, 40)}`);
    }
  }
  return collected.length > 0 ? collected.join('&') : 'direct';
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

export function isValidVietnamesePhone(input: string): boolean {
  const normalized = normalizeVietnamesePhone(input);
  return /^0(3|5|7|8|9)\d{8}$/.test(normalized);
}

export function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `sk-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}
