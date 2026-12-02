import {useEffect, useMemo, useRef, useState} from 'react';
import {LeadFormSection} from './components/LeadFormSection';
import {PhotoEditorSection} from './components/PhotoEditorSection';
import {ResultSection} from './components/ResultSection';
import {
  CAMPAIGN_END_DISPLAY,
  CAMPAIGN_START_DISPLAY,
  DATA_DELETION_DATE_DISPLAY,
  detectEnvironment,
  isCampaignEndedClient,
  isDebugModeEnabled,
  OUTPUT_FILENAME,
} from './lib/campaign';

export default function App() {
  const env = useMemo(() => detectEnvironment(), []);
  const debugMode = useMemo(() => isDebugModeEnabled(), []);
  const [campaignEnded, setCampaignEnded] = useState<boolean>(() => isCampaignEndedClient());

  const [resultBlob, setResultBlob] = useState<Blob | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const previousUrlRef = useRef<string | null>(null);

  // Sync authoritative campaign end status from server
  useEffect(() => {
    if (isCampaignEndedClient()) {
      setCampaignEnded(true);
      return;
    }
    let active = true;
    fetch('/api/campaign-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: {ended?: boolean} | null) => {
        if (active && data && typeof data.ended === 'boolean') {
          setCampaignEnded(data.ended);
        }
      })
      .catch(() => {
        // Keep client fallback check
      });
    return () => {
      active = false;
    };
  }, []);

  // Revoke object URL on unmount to prevent mobile memory leaks
  useEffect(() => {
    return () => {
      if (previousUrlRef.current) {
        URL.revokeObjectURL(previousUrlRef.current);
      }
    };
  }, []);

  const handleExportComplete = async (blob: Blob) => {
    if (previousUrlRef.current) {
      URL.revokeObjectURL(previousUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(blob);
    previousUrlRef.current = nextUrl;
    setResultBlob(blob);
    setResultUrl(nextUrl);

    // Smoothly scroll to inline Result & Facebook Contest section
    requestAnimationFrame(() => {
      const el = document.getElementById('ket-qua-anh');
      el?.scrollIntoView({behavior: 'smooth', block: 'start'});
    });

    // Save directly to phone Photo Library / Gallery where supported:
    // - iOS: Web Share API opens native Share Sheet with "Lưu hình ảnh" directly to Photos app
    // - Android / Desktop: direct download saves PNG straight to Gallery/Downloads
    if (env.os === 'iOS' && !env.isInAppBrowser) {
      try {
        const file = new File([blob], OUTPUT_FILENAME, {type: 'image/png'});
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
        // If iOS blocks async share after toBlob, user can tap the synchronous "Lưu vào Thư viện ảnh" button in ResultSection
        return;
      }
    }

    if (!env.isInAppBrowser) {
      const link = document.createElement('a');
      link.href = nextUrl;
      link.download = OUTPUT_FILENAME;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F5] text-[#1F1715]">
      {/* Compact Top Bar (<= 60px to preserve mobile viewport) */}
      <header className="sticky top-0 z-30 border-b border-[#EAE0DA] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-8 px-4 sm:h-16 sm:px-6">
          <a href="#top" className="flex shrink-0 items-center whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#B70E11]">
            <img
              src="/logo.png?v=3"
              alt="Special Kid"
              referrerPolicy="no-referrer"
              className="h-8 w-auto object-contain sm:h-9"
            />
          </a>

          <nav aria-label="Điều hướng chính" className="hidden items-center gap-6 text-sm font-medium text-[#635450] md:flex">
            <a href="#huong-dan" className="transition-colors hover:text-[#B70E11] whitespace-nowrap shrink-0">
              Hướng dẫn
            </a>
            <a href="#tao-anh" className="transition-colors hover:text-[#B70E11] whitespace-nowrap shrink-0">
              Tạo ảnh
            </a>
            <a href="#dang-ky-nhan-qua" className="transition-colors hover:text-[#B70E11] whitespace-nowrap shrink-0">
              Nhận quà
            </a>
          </nav>

          <a
            href="#tao-anh"
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center rounded-xl bg-[#B70E11] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#920B0E] whitespace-nowrap sm:text-sm"
          >
            Tạo ảnh ngay
          </a>
        </div>
      </header>

      <main id="top">
        {/* Section 1: Hero & Concise 3-Step Guide */}
        <section id="huong-dan" className="border-b border-[#EAE0DA] bg-white pt-8 pb-10 sm:pt-12 sm:pb-12">
          <div className="mx-auto max-w-5xl px-4 sm:px-6">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-[#635450] sm:text-sm">
                <span className="font-semibold text-[#B70E11]">Special Kid</span>
                <span aria-hidden="true">·</span>
                <span className="tabular-nums">
                  {CAMPAIGN_START_DISPLAY} – {CAMPAIGN_END_DISPLAY}
                </span>
                <span aria-hidden="true">·</span>
                <span>Chiến dịch Giáng sinh 2026</span>
              </div>

              <h1 className="mt-3 font-display text-4xl leading-[1.12] font-bold tracking-tight text-[#B70E11] sm:text-5xl">
                NOEL BÊN CON
              </h1>
              <p className="mt-2 text-lg font-semibold text-[#1F1715] sm:text-xl">
                Tạo ảnh Giáng sinh cùng Hổ Max
              </p>
              <p className="mt-2.5 text-sm leading-relaxed text-[#635450] sm:text-base">
                Lưu giữ khoảnh khắc ấm áp mùa lễ hội của bé chỉ trong vài giây, tải ảnh sắc nét và tham gia nhận quà
                Giáng sinh từ Special Kid.
              </p>
            </div>

            {/* 3-Step Editorial Strip */}
            <ol className="mt-7 grid grid-cols-1 gap-3 border-t border-[#EFE7E3] pt-6 sm:grid-cols-3 sm:gap-6">
              <li className="flex items-baseline gap-3">
                <span className="font-display text-xl font-bold text-[#B70E11] tabular-nums">01.</span>
                <span className="text-sm font-medium text-[#1F1715]">Chọn &amp; chỉnh ảnh bé</span>
              </li>
              <li className="flex items-baseline gap-3">
                <span className="font-display text-xl font-bold text-[#B70E11] tabular-nums">02.</span>
                <span className="text-sm font-medium text-[#1F1715]">Tải ảnh &amp; bình luận tại bài viết Fanpage</span>
              </li>
              <li className="flex items-baseline gap-3">
                <span className="font-display text-xl font-bold text-[#B70E11] tabular-nums">03.</span>
                <span className="text-sm font-medium text-[#1F1715]">Lướt xuống điền thông tin nhận quà</span>
              </li>
            </ol>
          </div>
        </section>

        {/* Section 2: Interactive Photo Editor */}
        <PhotoEditorSection debugMode={debugMode} onExportComplete={handleExportComplete} />

        {/* Section 3: Generated Result & Facebook Contest Instructions */}
        <ResultSection
          resultUrl={resultUrl}
          resultBlob={resultBlob}
          env={env}
          campaignEnded={campaignEnded}
        />

        {/* Section 4: Gift Registration Form */}
        <LeadFormSection env={env} campaignEnded={campaignEnded} />
      </main>

      {/* Quiet Footer */}
      <footer className="border-t border-[#EAE0DA] bg-white py-8">
        <div className="mx-auto flex max-w-5xl flex-col items-start justify-between gap-4 px-4 text-xs text-[#635450] sm:flex-row sm:items-center sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="/logo.png?v=3"
              alt="Special Kid"
              referrerPolicy="no-referrer"
              className="h-6 w-auto object-contain"
            />
            <span>© 2026 Special Kid · Chiến dịch Noel Bên Con</span>
          </div>
          <p className="tabular-nums">
            Thời gian: {CAMPAIGN_START_DISPLAY} – {CAMPAIGN_END_DISPLAY} · Dữ liệu khách hàng được xóa sau{' '}
            {DATA_DELETION_DATE_DISPLAY}
          </p>
        </div>
      </footer>
    </div>
  );
}
