import {useState} from 'react';
import {ArrowDown, Check, Copy, Download, ExternalLink, Share2, Smartphone} from 'lucide-react';
import {ClientEnvironment, CONTEST_HASHTAGS, getSafeFanpageUrl, OUTPUT_FILENAME} from '../lib/campaign';

interface ResultSectionProps {
  resultUrl: string | null;
  resultBlob: Blob | null;
  env: ClientEnvironment;
  campaignEnded: boolean;
}

export function ResultSection({resultUrl, resultBlob, env, campaignEnded}: ResultSectionProps) {
  const [copied, setCopied] = useState(false);
  const [shareNote, setShareNote] = useState<string | null>(null);

  if (!resultUrl || !resultBlob) {
    return null;
  }

  const fanpageUrl = getSafeFanpageUrl();

  const handleCopyHashtags = async () => {
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(CONTEST_HASHTAGS);
      } else {
        fallbackCopy(CONTEST_HASHTAGS);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 2600);
    } catch {
      fallbackCopy(CONTEST_HASHTAGS);
      setCopied(true);
      setTimeout(() => setCopied(false), 2600);
    }
  };

  const handleDownloadOrShare = async () => {
    setShareNote(null);

    // On iOS, invoking navigator.share synchronously from a tap opens the native sheet with "Lưu hình ảnh" -> Photos app
    if (env.os === 'iOS') {
      try {
        const file = new File([resultBlob], OUTPUT_FILENAME, {type: 'image/png'});
        if (
          typeof navigator !== 'undefined' &&
          typeof navigator.canShare === 'function' &&
          navigator.canShare({files: [file]}) &&
          typeof navigator.share === 'function'
        ) {
          await navigator.share({
            files: [file],
            title: 'Noel Bên Con – Special Kid',
          });
          return;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
      setShareNote('Trên iPhone, ba mẹ chạm giữ vào ảnh 2 giây → chọn "Lưu vào Ảnh" để lưu thẳng vào Thư viện ảnh nhé!');
      return;
    }

    // On Android & Desktop, direct PNG download saves straight into Gallery / Downloads folder
    if (!env.isInAppBrowser) {
      const link = document.createElement('a');
      link.href = resultUrl;
      link.download = OUTPUT_FILENAME;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (env.os === 'Android') {
        setShareNote('Đã tải ảnh vào thư mục Ảnh / Tải xuống (Downloads) trên điện thoại!');
      }
      return;
    }

    // In-App Browser (Facebook / Zalo) fallback: try Web Share first, else guide long-press
    try {
      const file = new File([resultBlob], OUTPUT_FILENAME, {type: 'image/png'});
      if (
        typeof navigator !== 'undefined' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare({files: [file]}) &&
        typeof navigator.share === 'function'
      ) {
        await navigator.share({
          files: [file],
          title: 'Noel Bên Con – Special Kid',
        });
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
    }

    setShareNote('Trình duyệt trong ứng dụng chặn tải tự động. Ba mẹ chạm giữ vào ảnh 2 giây → Chọn Lưu vào ảnh nhé!');
  };

  const scrollToForm = () => {
    const el = document.getElementById('dang-ky-nhan-qua');
    el?.scrollIntoView({behavior: 'smooth', block: 'start'});
  };

  return (
    <section
      id="ket-qua-anh"
      aria-labelledby="result-heading"
      className="scroll-mt-20 border-t border-[#EAE0DA] bg-[#FFF4F0]/65 py-10 sm:py-14"
    >
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="mb-6 flex flex-col gap-1 sm:mb-8">
          <p className="text-xs font-semibold tracking-wider text-[#2E7D32] uppercase">Bước 02 · Lưu ảnh &amp; Dự thi</p>
          <h2 id="result-heading" className="font-display text-2xl font-bold text-[#1F1715] sm:text-3xl">
            Ảnh Giáng sinh cùng Hổ Max đã sẵn sàng
          </h2>
        </div>

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Output 1080x1080 PNG (long-press ready for iOS / Facebook / Zalo IAB) */}
          <div className="lg:col-span-6">
            <div className="mx-auto max-w-[480px] overflow-hidden rounded-2xl border border-[#E8DDD8] bg-white shadow-[0_12px_36px_rgba(31,23,21,0.08)]">
              <img
                src={resultUrl}
                alt="Ảnh Giáng sinh cùng Hổ Max – Special Kid 2160×2160px HD"
                referrerPolicy="no-referrer"
                className="block aspect-square w-full object-contain"
              />
            </div>

            {/* Prominent save-to-photos instruction tailored per mobile OS / In-App Browser */}
            {env.isInAppBrowser ? (
              <div className="mx-auto mt-4 flex max-w-[480px] items-start gap-3 rounded-xl border border-[#B70E11]/25 bg-white p-4 text-sm font-medium text-[#1F1715]">
                <Smartphone className="mt-0.5 h-5 w-5 shrink-0 text-[#B70E11]" aria-hidden="true" />
                <div>
                  <p className="font-semibold text-[#B70E11]">Hướng dẫn lưu ảnh vào thư viện trên {env.browser}:</p>
                  <p className="mt-0.5 text-[#1F1715]">Chạm giữ vào ảnh 2 giây → Chọn Lưu vào ảnh</p>
                </div>
              </div>
            ) : env.os === 'iOS' ? (
              <p className="mt-3 text-center text-xs leading-relaxed text-[#635450]">
                Trên iPhone: bấm <span className="font-semibold text-[#1F1715]">Lưu vào Thư viện ảnh</span> → chọn{' '}
                <span className="font-semibold text-[#1F1715]">Lưu hình ảnh</span> (hoặc chạm giữ vào ảnh 2 giây → Lưu
                vào Ảnh).
              </p>
            ) : env.os === 'Android' ? (
              <p className="mt-3 text-center text-xs leading-relaxed text-[#635450]">
                Ảnh đã tự động tải về <span className="font-semibold text-[#1F1715]">Thư viện ảnh (Downloads)</span>{' '}
                trên điện thoại của bạn.
              </p>
            ) : (
              <p className="mt-3 text-center text-xs text-[#635450]">
                Ảnh đã được tải về máy. Ba mẹ có thể bấm nút bên dưới để tải lại bất cứ lúc nào.
              </p>
            )}
          </div>

          {/* Right column: Contest Action Steps */}
          <div className="space-y-5 lg:col-span-6">
            <div className="rounded-2xl border border-[#E8DDD8] bg-white p-5 sm:p-6">
              <h3 className="text-base font-semibold text-[#1F1715]">Tham gia bình luận ảnh nhận quà</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-[#635450]">
                Sao chép hashtag và bình luận ảnh vừa tạo dưới bài viết chương trình trên Fanpage Special Kid để hợp lệ
                dự thi nhé.
              </p>

              {/* Hashtag preview box */}
              <div className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-[#EAE0DA] bg-[#FAF7F5] px-4 py-3">
                <span className="truncate text-sm font-semibold text-[#1F1715]">{CONTEST_HASHTAGS}</span>
                <button
                  type="button"
                  onClick={handleCopyHashtags}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-lg bg-[#2E7D32] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#236327] active:scale-[0.98] whitespace-nowrap"
                >
                  {copied ? (
                    <>
                      <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Đã sao chép</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 shrink-0" aria-hidden="true" />
                      <span>Sao chép Hashtag</span>
                    </>
                  )}
                </button>
              </div>

              <div className="mt-4 flex flex-col gap-3">
                <a
                  href={fanpageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[#B70E11] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#920B0E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B70E11] whitespace-nowrap sm:text-base"
                >
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Bình luận ảnh dự thi ngay</span>
                </a>

                <button
                  type="button"
                  onClick={handleDownloadOrShare}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-[#D8CAC3] bg-white px-5 py-3 text-sm font-semibold text-[#1F1715] transition-colors hover:bg-[#FAF7F5] active:scale-[0.99] whitespace-nowrap"
                >
                  {env.os === 'iOS' ? (
                    <Share2 className="h-4 w-4 shrink-0 text-[#B70E11]" aria-hidden="true" />
                  ) : (
                    <Download className="h-4 w-4 shrink-0 text-[#B70E11]" aria-hidden="true" />
                  )}
                  <span>
                    {env.os === 'Desktop' ? 'Tải lại ảnh PNG HD (2160×2160)' : 'Lưu vào Thư viện ảnh'}
                  </span>
                </button>
              </div>

              {shareNote && <p className="mt-3 text-xs leading-relaxed text-[#920B0E]">{shareNote}</p>}
            </div>

            {/* Transition Banner smoothly guiding parents to Section 4 */}
            {!campaignEnded && (
              <div className="rounded-2xl border border-[#2E7D32]/25 bg-white p-5">
                <p className="text-sm font-semibold text-[#1F1715] sm:text-base">
                  Bước cuối để nhận quà: Lướt xuống điền thông tin nhận quà nhé!
                </p>
                <p className="mt-1 text-xs leading-relaxed text-[#635450]">
                  Special Kid cần họ tên, số điện thoại và địa chỉ để liên hệ gửi quà Giáng sinh tận tay gia đình bé.
                </p>
                <button
                  type="button"
                  onClick={scrollToForm}
                  className="mt-3.5 inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#2E7D32] px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#236327] whitespace-nowrap"
                >
                  <span>Điền thông tin nhận quà</span>
                  <ArrowDown className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function fallbackCopy(text: string) {
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  document.body.removeChild(textarea);
}
