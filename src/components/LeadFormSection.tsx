import React, {useEffect, useRef, useState} from 'react';
import {AlertCircle, CheckCircle2, Clock, Lock, Send} from 'lucide-react';
import {
  CAMPAIGN_END_DISPLAY,
  CAMPAIGN_START_DISPLAY,
  ClientEnvironment,
  DATA_DELETION_DATE_DISPLAY,
  extractUtmSummary,
  generateIdempotencyKey,
  isValidVietnamesePhone,
  normalizeVietnamesePhone,
} from '../lib/campaign';

interface LeadFormSectionProps {
  env: ClientEnvironment;
  campaignEnded: boolean;
}

interface DraftFields {
  fullName: string;
  phone: string;
  address: string;
}

const STORAGE_KEY = 'specialkid_noel2026_lead_draft_v1';

function loadDraft(): DraftFields {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {fullName: '', phone: '', address: ''};
    const parsed = JSON.parse(raw) as Partial<DraftFields>;
    return {
      fullName: typeof parsed.fullName === 'string' ? parsed.fullName : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
      address: typeof parsed.address === 'string' ? parsed.address : '',
    };
  } catch {
    return {fullName: '', phone: '', address: ''};
  }
}

export function LeadFormSection({env, campaignEnded}: LeadFormSectionProps) {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  // Mandatory unchecked by default per specification
  const [consent, setConsent] = useState(false);
  // Hidden honeypot field for basic bot protection
  const [website, setWebsite] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedMessage, setSubmittedMessage] = useState<string | null>(null);
  const [submittedPreviewMode, setSubmittedPreviewMode] = useState(false);

  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());
  const hydratedRef = useRef(false);

  // Restore saved draft from localStorage
  useEffect(() => {
    const draft = loadDraft();
    setFullName(draft.fullName);
    setPhone(draft.phone);
    setAddress(draft.address);
    hydratedRef.current = true;
  }, []);

  // Persist draft fields to localStorage so parents don't have to retype on return
  useEffect(() => {
    if (!hydratedRef.current) return;
    try {
      const data: DraftFields = {fullName, phone, address};
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // Ignore storage quota / private mode errors
    }
  }, [fullName, phone, address]);

  // Reset idempotency key if user explicitly modifies fields after a previous error or new entry
  const markFormEdited = () => {
    if (errorMsg) setErrorMsg(null);
  };

  const handlePhoneBlur = () => {
    if (!phone.trim()) return;
    const normalized = normalizeVietnamesePhone(phone);
    if (normalized !== phone) {
      setPhone(normalized);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || campaignEnded) return;
    setErrorMsg(null);

    const trimmedName = fullName.trim();
    if (trimmedName.length < 2 || trimmedName.length > 60) {
      setErrorMsg('Ba mẹ vui lòng nhập họ và tên từ 2 đến 60 ký tự nhé.');
      return;
    }

    const normalizedPhone = normalizeVietnamesePhone(phone);
    setPhone(normalizedPhone);
    if (!isValidVietnamesePhone(normalizedPhone)) {
      setErrorMsg('Số điện thoại cần đủ 10 số Việt Nam (đầu số 03, 05, 07, 08, 09).');
      return;
    }

    const trimmedAddress = address.trim();
    if (trimmedAddress.length < 5) {
      setErrorMsg('Ba mẹ vui lòng nhập đầy đủ địa chỉ nhận quà nhé.');
      return;
    }

    if (!consent) {
      setErrorMsg('Ba mẹ vui lòng tích chọn đồng ý cung cấp thông tin để Special Kid liên hệ trao quà nhé.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/submit-lead', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          fullName: trimmedName,
          phone: normalizedPhone,
          address: trimmedAddress,
          consent: true,
          idempotencyKey: idempotencyKeyRef.current,
          utm: extractUtmSummary(),
          device: env.label,
          website,
        }),
      });

      const rawText = await response.text();
      let data: {
        ok?: boolean;
        message?: string;
        mode?: 'google_sheets' | 'preview';
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        setErrorMsg(
          `Máy chủ phản hồi không đúng định dạng (HTTP ${response.status}). Quản trị viên vui lòng kiểm tra lại cấu hình triển khai.`,
        );
        return;
      }

      if (!response.ok || !data.ok) {
        setErrorMsg(data.message || 'Không thể gửi thông tin lúc này, ba mẹ vui lòng thử lại nhé.');
        return;
      }

      setSubmittedMessage(
        data.message || 'Special Kid đã nhận được thông tin nhận quà của ba mẹ. Chúc cả nhà Giáng sinh an lành!',
      );
      setSubmittedPreviewMode(data.mode === 'preview');
    } catch {
      setErrorMsg('Kết nối mạng không ổn định, ba mẹ vui lòng bấm gửi lại nhé!');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="dang-ky-nhan-qua"
      aria-labelledby="lead-form-heading"
      className="scroll-mt-20 border-t border-[#EAE0DA] py-12 sm:py-16"
    >
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-12">
          {/* Left column: Context & Data Privacy Assurance */}
          <div className="lg:col-span-5">
            <p className="text-xs font-semibold tracking-wider text-[#B70E11] uppercase">Bước 03 · Nhận quà Noel</p>
            <h2 id="lead-form-heading" className="mt-1 font-display text-2xl font-bold text-[#1F1715] sm:text-3xl">
              Đăng ký thông tin nhận quà từ Special Kid
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-[#635450]">
              Sau khi tải ảnh và bình luận tại bài viết Fanpage, ba mẹ điền thông tin bên dưới để Special Kid liên hệ
              gửi quà chương trình <strong className="font-semibold text-[#1F1715]">Noel Bên Con</strong>.
            </p>

            <dl className="mt-6 space-y-3 border-t border-[#EAE0DA] pt-5 text-sm">
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#635450]">Thời gian diễn ra</dt>
                <dd className="font-semibold text-[#1F1715] tabular-nums">
                  {CAMPAIGN_START_DISPLAY} – {CAMPAIGN_END_DISPLAY}
                </dd>
              </div>
              <div className="flex items-baseline justify-between gap-4">
                <dt className="text-[#635450]">Lưu trữ &amp; xóa dữ liệu</dt>
                <dd className="font-semibold text-[#1F1715] tabular-nums">Xóa sau {DATA_DELETION_DATE_DISPLAY}</dd>
              </div>
            </dl>

            <div className="mt-6 flex items-start gap-2.5 rounded-xl border border-[#EAE0DA] bg-[#FFF4F0]/80 p-4 text-xs leading-relaxed text-[#4A3D39]">
              <Lock className="mt-0.5 h-4 w-4 shrink-0 text-[#2E7D32]" aria-hidden="true" />
              <p>Ảnh của bé chỉ được xử lý trực tiếp trên điện thoại của bạn, không lưu trữ trên máy chủ.</p>
            </div>
          </div>

          {/* Right column: Registration Form or Campaign Ended Notice */}
          <div className="lg:col-span-7">
            {campaignEnded ? (
              <div className="rounded-2xl border border-[#E8DDD8] bg-white p-6 sm:p-8">
                <div className="flex items-start gap-3.5">
                  <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFF4F0] text-[#B70E11]">
                    <Clock className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-[#1F1715]">Chiến dịch Noel Bên Con 2026 đã kết thúc</h3>
                    <p className="mt-2 text-sm leading-relaxed text-[#635450]">
                      Thời gian đăng ký nhận quà ({CAMPAIGN_START_DISPLAY} – {CAMPAIGN_END_DISPLAY}) đã khép lại. Cảm ơn
                      ba mẹ và các bé đã đồng hành cùng Special Kid và Hổ Max! Ba mẹ vẫn có thể tạo ảnh kỷ niệm Giáng
                      sinh ở phần trên trang.
                    </p>
                    <p className="mt-3 text-xs text-[#635450]">
                      Dữ liệu khách hàng tham gia chương trình sẽ được lưu để phục vụ trao quà và xóa hoàn toàn sau ngày{' '}
                      <span className="font-semibold text-[#1F1715] tabular-nums">{DATA_DELETION_DATE_DISPLAY}</span>.
                    </p>
                  </div>
                </div>
              </div>
            ) : submittedMessage ? (
              <div
                role="status"
                className="rounded-2xl border border-[#2E7D32]/30 bg-white p-6 shadow-[0_10px_30px_rgba(46,125,50,0.06)] sm:p-8"
              >
                <div className="flex items-start gap-3.5">
                  <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-[#2E7D32]" aria-hidden="true" />
                  <div>
                    <h3 className="text-lg font-bold text-[#1F1715]">Đã gửi thông tin thành công!</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#4A3D39]">{submittedMessage}</p>
                    {submittedPreviewMode && (
                      <p className="mt-3 rounded-lg bg-[#FAF7F5] px-3 py-2 text-xs text-[#635450]">
                        Ghi chú quản trị: Thêm biến môi trường <code>GOOGLE_SERVICE_ACCOUNT_EMAIL</code>,{' '}
                        <code>GOOGLE_PRIVATE_KEY</code> và <code>GOOGLE_SHEET_ID</code> để tự động ghi vào Google
                        Sheet.
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setSubmittedMessage(null);
                        setConsent(false);
                        idempotencyKeyRef.current = generateIdempotencyKey();
                      }}
                      className="mt-5 inline-flex min-h-[44px] items-center rounded-xl border border-[#D8CAC3] bg-[#FAF7F5] px-4 py-2 text-sm font-semibold text-[#1F1715] transition-colors hover:bg-[#FFF4F0]"
                    >
                      Đăng ký thêm cho bé khác
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                noValidate
                className="rounded-2xl border border-[#E8DDD8] bg-white p-5 sm:p-8"
              >
                {/* Hidden Honeypot against automated bots */}
                <div className="sr-only" aria-hidden="true">
                  <label htmlFor="hp-website">Website</label>
                  <input
                    id="hp-website"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                <div className="space-y-5">
                  {/* Field 1: Full Name */}
                  <div>
                    <label htmlFor="parent-fullname" className="block text-sm font-semibold text-[#1F1715]">
                      Họ và tên phụ huynh <span className="text-[#B70E11]">*</span>
                    </label>
                    <input
                      id="parent-fullname"
                      name="fullName"
                      type="text"
                      required
                      minLength={2}
                      maxLength={60}
                      autoComplete="name"
                      placeholder="Ví dụ: Nguyễn Minh Anh"
                      value={fullName}
                      onChange={(e) => {
                        setFullName(e.target.value);
                        markFormEdited();
                      }}
                      className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-[#DDD0C9] bg-[#FAF7F5]/60 px-4 py-3 text-base text-[#1F1715] placeholder:text-[#9A8B85] focus:border-[#B70E11] focus:bg-white focus:ring-2 focus:ring-[#B70E11]/15 focus:outline-none"
                    />
                  </div>

                  {/* Field 2: Phone Number */}
                  <div>
                    <label htmlFor="parent-phone" className="block text-sm font-semibold text-[#1F1715]">
                      Số điện thoại liên hệ <span className="text-[#B70E11]">*</span>
                    </label>
                    <input
                      id="parent-phone"
                      name="phone"
                      type="tel"
                      inputMode="tel"
                      required
                      autoComplete="tel"
                      placeholder="Ví dụ: 0912345678"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        markFormEdited();
                      }}
                      onBlur={handlePhoneBlur}
                      className="mt-1.5 block min-h-[48px] w-full rounded-xl border border-[#DDD0C9] bg-[#FAF7F5]/60 px-4 py-3 text-base text-[#1F1715] tabular-nums placeholder:text-[#9A8B85] focus:border-[#B70E11] focus:bg-white focus:ring-2 focus:ring-[#B70E11]/15 focus:outline-none"
                    />
                    <p className="mt-1.5 text-xs text-[#635450]">
                      Hỗ trợ 10 số Việt Nam (03, 05, 07, 08, 09) · Tự động chuẩn hóa định dạng +84.
                    </p>
                  </div>

                  {/* Field 3: Free-text Address */}
                  <div>
                    <label htmlFor="parent-address" className="block text-sm font-semibold text-[#1F1715]">
                      Địa chỉ nhận quà <span className="text-[#B70E11]">*</span>
                    </label>
                    <textarea
                      id="parent-address"
                      name="address"
                      rows={3}
                      required
                      maxLength={300}
                      autoComplete="street-address"
                      placeholder="Số nhà, tên đường, Phường/Xã, Quận/Huyện, Tỉnh/Thành phố"
                      value={address}
                      onChange={(e) => {
                        setAddress(e.target.value);
                        markFormEdited();
                      }}
                      className="mt-1.5 block w-full rounded-xl border border-[#DDD0C9] bg-[#FAF7F5]/60 px-4 py-3 text-base text-[#1F1715] placeholder:text-[#9A8B85] focus:border-[#B70E11] focus:bg-white focus:ring-2 focus:ring-[#B70E11]/15 focus:outline-none"
                    />
                  </div>

                  {/* Field 4: Mandatory Consent Checkbox (Never pre-checked) */}
                  <div className="pt-1">
                    <label
                      htmlFor="policy-consent"
                      className="flex cursor-pointer items-start gap-3 rounded-xl border border-[#EAE0DA] bg-[#FAF7F5]/70 p-3.5 text-xs leading-relaxed text-[#4A3D39] sm:text-sm"
                    >
                      <input
                        id="policy-consent"
                        name="consent"
                        type="checkbox"
                        checked={consent}
                        onChange={(e) => {
                          setConsent(e.target.checked);
                          markFormEdited();
                        }}
                        className="mt-0.5 h-5 w-5 shrink-0 rounded border-[#CBBDB6] accent-[#B70E11]"
                      />
                      <span>
                        Tôi đồng ý cung cấp thông tin để Special Kid liên hệ trao quà chương trình Noel Bên Con. Thông
                        tin chỉ dùng để trao quà và sẽ được xóa sau ngày {DATA_DELETION_DATE_DISPLAY}.
                      </span>
                    </label>
                  </div>

                  {errorMsg && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 rounded-xl border border-[#B70E11]/30 bg-[#FFF4F0] p-3.5 text-sm font-medium text-[#920B0E]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B70E11]" aria-hidden="true" />
                      <span>{errorMsg}</span>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#B70E11] px-6 py-3.5 text-base font-bold tracking-wide text-white shadow-[0_8px_20px_rgba(183,14,17,0.2)] transition-colors hover:bg-[#920B0E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B70E11] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-65 whitespace-nowrap"
                  >
                    <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span>{submitting ? 'Đang gửi...' : 'GỬI THÔNG TIN NHẬN QUÀ'}</span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
