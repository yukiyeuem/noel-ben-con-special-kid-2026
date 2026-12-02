import React, {useCallback, useEffect, useRef, useState} from 'react';
import {
  AlertCircle,
  Download,
  ImagePlus,
  Minus,
  Move,
  Plus,
  RefreshCw,
  RotateCcw,
  RotateCw,
  ZoomIn,
} from 'lucide-react';
import {CANVAS_SIZE, PHOTO_RECT} from '../lib/campaign';
import {
  clampTransform,
  exportFramedPngBlob,
  INITIAL_TRANSFORM,
  LoadedPhoto,
  loadNormalizedImage,
  MAX_ZOOM,
  MIN_ZOOM,
  PhotoTransform,
  renderFramedPhoto,
  RotationDegrees,
} from '../lib/photoCanvas';

interface PhotoEditorSectionProps {
  debugMode: boolean;
  onExportComplete: (blob: Blob) => void;
}

interface PointerPos {
  x: number;
  y: number;
}

export function PhotoEditorSection({debugMode, onExportComplete}: PhotoEditorSectionProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  const [frameImg, setFrameImg] = useState<HTMLImageElement | null>(null);
  const [frameError, setFrameError] = useState(false);
  const [photo, setPhoto] = useState<LoadedPhoto | null>(null);
  const [transform, setTransform] = useState<PhotoTransform>(INITIAL_TRANSFORM);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoadingPhoto, setIsLoadingPhoto] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Active pointers for 1-finger drag and 2-finger pinch zoom
  const pointersRef = useRef<Map<number, PointerPos>>(new Map());
  const gestureStartRef = useRef<{
    cx: number;
    cy: number;
    zoom: number;
    midX: number;
    midY: number;
    dist: number;
  } | null>(null);

  // Load transparent Noel Hổ Max frame
  useEffect(() => {
    const img = new Image();
    img.onload = () => {
      setFrameImg(img);
      setFrameError(false);
    };
    img.onerror = () => {
      setFrameError(true);
    };
    img.src = '/frame.png?v=3';
  }, []);

  // Render preview canvas whenever frame, photo, transform, or debug mode updates
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const displayPx = Math.min(1080, Math.max(540, Math.round((containerRef.current?.clientWidth || 540) * Math.min(window.devicePixelRatio || 1, 2))));
    if (canvas.width !== displayPx || canvas.height !== displayPx) {
      canvas.width = displayPx;
      canvas.height = displayPx;
    }

    renderFramedPhoto(ctx, photo, frameImg, transform, displayPx, debugMode);
  }, [photo, frameImg, transform, debugMode]);

  const handleOpenPicker = () => {
    fileInputRef.current?.click();
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset input value so selecting the same photo again still triggers onChange
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    setIsLoadingPhoto(true);
    try {
      const loaded = await loadNormalizedImage(file);
      setPhoto(loaded);
      setTransform(clampTransform(INITIAL_TRANSFORM, loaded.width, loaded.height));
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Định dạng ảnh chưa được hỗ trợ, ba mẹ vui lòng chọn ảnh JPG hoặc PNG nhé!',
      );
    } finally {
      setIsLoadingPhoto(false);
    }
  };

  const updateZoom = useCallback(
    (nextZoom: number) => {
      if (!photo) return;
      setTransform((prev) => clampTransform({...prev, zoom: nextZoom}, photo.width, photo.height));
    },
    [photo],
  );

  const handleRotate90 = () => {
    if (!photo) return;
    setTransform((prev) => {
      const nextRot = ((prev.rotation + 90) % 360) as RotationDegrees;
      return clampTransform({...prev, rotation: nextRot, cx: 0, cy: 0}, photo.width, photo.height);
    });
  };

  const handleResetPosition = () => {
    if (!photo) return;
    setTransform(clampTransform(INITIAL_TRANSFORM, photo.width, photo.height));
  };

  const captureGestureBaseline = useCallback((currentTransform: PhotoTransform) => {
    const pts = Array.from(pointersRef.current.values());
    if (pts.length === 1) {
      gestureStartRef.current = {
        cx: currentTransform.cx,
        cy: currentTransform.cy,
        zoom: currentTransform.zoom,
        midX: pts[0].x,
        midY: pts[0].y,
        dist: 0,
      };
    } else if (pts.length >= 2) {
      const [p1, p2] = pts;
      gestureStartRef.current = {
        cx: currentTransform.cx,
        cy: currentTransform.cy,
        zoom: currentTransform.zoom,
        midX: (p1.x + p2.x) / 2,
        midY: (p1.y + p2.y) / 2,
        dist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
      };
    } else {
      gestureStartRef.current = null;
    }
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!photo) {
      handleOpenPicker();
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
    captureGestureBaseline(transform);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!photo || !pointersRef.current.has(e.pointerId) || !gestureStartRef.current) return;

    pointersRef.current.set(e.pointerId, {x: e.clientX, y: e.clientY});
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;

    const pxToCanvas = CANVAS_SIZE / rect.width;
    const pts = Array.from(pointersRef.current.values());
    const start = gestureStartRef.current;

    if (pts.length === 1) {
      const dx = (pts[0].x - start.midX) * pxToCanvas;
      const dy = (pts[0].y - start.midY) * pxToCanvas;
      setTransform((prev) =>
        clampTransform({...prev, cx: start.cx + dx, cy: start.cy + dy}, photo.width, photo.height),
      );
    } else if (pts.length >= 2 && start.dist > 10) {
      const [p1, p2] = pts;
      const curMidX = (p1.x + p2.x) / 2;
      const curMidY = (p1.y + p2.y) / 2;
      const curDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const scaleFactor = curDist / start.dist;

      const dx = (curMidX - start.midX) * pxToCanvas;
      const dy = (curMidY - start.midY) * pxToCanvas;

      setTransform((prev) =>
        clampTransform(
          {
            ...prev,
            zoom: start.zoom * scaleFactor,
            cx: start.cx + dx,
            cy: start.cy + dy,
          },
          photo.width,
          photo.height,
        ),
      );
    }
  };

  const handlePointerUpOrCancel = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.delete(e.pointerId);
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    captureGestureBaseline(transform);
  };

  const handleWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    if (!photo) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    updateZoom(transform.zoom + delta);
  };

  const handleGenerateAndDownload = async () => {
    if (!photo || !frameImg || isExporting) return;
    setErrorMsg(null);
    setIsExporting(true);
    try {
      const blob = await exportFramedPngBlob(photo, frameImg, transform);
      onExportComplete(blob);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Không thể tạo ảnh lúc này, ba mẹ vui lòng thử lại nhé!');
    } finally {
      setIsExporting(false);
    }
  };

  const zoomPercent = Math.round(transform.zoom * 100);

  return (
    <section id="tao-anh" aria-labelledby="editor-heading" className="scroll-mt-20 py-10 sm:py-14">
      <div className="mx-auto max-w-5xl px-4 sm:px-6">
        <div className="mb-6 flex flex-col gap-1 sm:mb-8">
          <p className="text-xs font-semibold tracking-wider text-[#B70E11] uppercase">Bước 01 · Ghép khung ảnh</p>
          <h2 id="editor-heading" className="font-display text-2xl font-bold text-[#1F1715] sm:text-3xl">
            Chọn &amp; căn chỉnh ảnh của bé
          </h2>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleFileChange}
          className="sr-only"
          aria-label="Chọn ảnh của bé từ thiết bị"
        />

        <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
          {/* Left column: Interactive 1:1 Framed Canvas */}
          <div className="lg:col-span-7">
            <div
              ref={containerRef}
              className="relative mx-auto aspect-square w-full max-w-[540px] overflow-hidden rounded-2xl border border-[#E8DDD8] bg-[#FFF4F0] shadow-[0_12px_36px_rgba(183,14,17,0.08)]"
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUpOrCancel}
                onPointerCancel={handlePointerUpOrCancel}
                onWheel={handleWheel}
                style={{touchAction: 'none'}}
                aria-label="Khung ảnh Giáng sinh cùng Hổ Max"
                className={`block h-full w-full select-none ${photo ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}`}
              />

              {/* Centered upload prompt inside transparent photo window before user picks a photo */}
              {!photo && !isLoadingPhoto && (
                <div
                  className="pointer-events-none absolute flex flex-col items-center justify-center px-4 text-center"
                  style={{
                    left: `${(PHOTO_RECT.x / CANVAS_SIZE) * 100}%`,
                    top: `${(PHOTO_RECT.y / CANVAS_SIZE) * 100}%`,
                    width: `${(PHOTO_RECT.w / CANVAS_SIZE) * 100}%`,
                    height: `${(PHOTO_RECT.h / CANVAS_SIZE) * 100}%`,
                  }}
                >
                  <button
                    type="button"
                    onClick={handleOpenPicker}
                    className="pointer-events-auto inline-flex min-h-[48px] items-center justify-center gap-2.5 rounded-xl bg-[#B70E11] px-6 py-3 text-sm font-semibold text-white shadow-md transition-colors hover:bg-[#920B0E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B70E11] active:scale-[0.98] sm:text-base whitespace-nowrap"
                  >
                    <ImagePlus className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>Chọn ảnh từ máy</span>
                  </button>
                  <p className="mt-2.5 max-w-[220px] text-xs font-medium text-[#635450] sm:text-sm">
                    Hỗ trợ ảnh JPG, PNG · Xử lý ngay trên máy
                  </p>
                </div>
              )}

              {isLoadingPhoto && (
                <div className="absolute inset-0 flex items-center justify-center bg-[#FFF4F0]/80 backdrop-blur-[2px]">
                  <p className="rounded-lg bg-white px-4 py-2.5 text-sm font-medium text-[#1F1715] shadow-sm">
                    Đang chuẩn bị ảnh của bé...
                  </p>
                </div>
              )}

              {frameError && (
                <div className="absolute inset-0 flex items-center justify-center bg-[#FFF4F0] p-6 text-center">
                  <p className="text-sm font-medium text-[#B70E11]">
                    Không tải được khung ảnh Noel. Vui lòng tải lại trang giúp Special Kid nhé.
                  </p>
                </div>
              )}

              {debugMode && (
                <div className="pointer-events-none absolute top-2 left-2 rounded bg-black/75 px-2.5 py-1.5 font-mono text-[11px] leading-snug text-white tabular-nums">
                  <div>
                    RECT: x={PHOTO_RECT.x} y={PHOTO_RECT.y} {PHOTO_RECT.w}x{PHOTO_RECT.h} (+{4}px)
                  </div>
                  <div>
                    zoom={transform.zoom.toFixed(2)} rot={transform.rotation}° cx={Math.round(transform.cx)} cy=
                    {Math.round(transform.cy)}
                  </div>
                </div>
              )}
            </div>

            {photo && (
              <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-sm font-medium text-[#635450]">
                <Move className="h-4 w-4 shrink-0 text-[#B70E11]" aria-hidden="true" />
                <span>Kéo và phóng to để chọn khuôn mặt bé nhé!</span>
              </p>
            )}
          </div>

          {/* Right column: Ergonomic Controls Panel */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-[#E8DDD8] bg-white p-5 sm:p-6">
              {!photo ? (
                <div className="space-y-5">
                  <div>
                    <h3 className="text-base font-semibold text-[#1F1715]">Bắt đầu thật đơn giản</h3>
                    <p className="mt-1.5 text-sm leading-relaxed text-[#635450]">
                      Chọn một bức ảnh rõ mặt bé từ thư viện ảnh. Ảnh sẽ tự động vừa khít khung Giáng sinh cùng Hổ Max
                      để ba mẹ căn chỉnh nhanh bằng một tay.
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={handleOpenPicker}
                    className="inline-flex min-h-[52px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#B70E11] px-6 py-3.5 text-base font-semibold text-white transition-colors hover:bg-[#920B0E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B70E11] active:scale-[0.99] whitespace-nowrap"
                  >
                    <ImagePlus className="h-5 w-5 shrink-0" aria-hidden="true" />
                    <span>Chọn ảnh từ máy</span>
                  </button>

                  <div className="border-t border-[#EFE7E3] pt-4 text-xs leading-relaxed text-[#635450]">
                    Kích thước xuất độ phân giải cao <span className="font-semibold text-[#1F1715] tabular-nums">2160 × 2160 px</span>{' '}
                    sắc nét, không đóng dấu mờ. Ảnh chỉ xử lý trực tiếp trên điện thoại của bạn.
                  </div>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Zoom slider for 1-handed mobile adjustment */}
                  <div>
                    <div className="mb-2.5 flex items-center justify-between text-sm">
                      <label htmlFor="zoom-range" className="flex items-center gap-1.5 font-medium text-[#1F1715]">
                        <ZoomIn className="h-4 w-4 text-[#B70E11]" aria-hidden="true" />
                        <span>Phóng to / Thu nhỏ</span>
                      </label>
                      <span className="font-semibold text-[#1F1715] tabular-nums">{zoomPercent}%</span>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => updateZoom(transform.zoom - 0.15)}
                        disabled={transform.zoom <= MIN_ZOOM}
                        aria-label="Thu nhỏ ảnh"
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E8DDD8] bg-[#FAF7F5] text-[#1F1715] transition-colors hover:bg-[#FFF4F0] disabled:opacity-40"
                      >
                        <Minus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <input
                        id="zoom-range"
                        type="range"
                        min={MIN_ZOOM}
                        max={MAX_ZOOM}
                        step={0.02}
                        value={transform.zoom}
                        onChange={(e) => updateZoom(parseFloat(e.target.value))}
                        className="zoom-slider w-full"
                      />
                      <button
                        type="button"
                        onClick={() => updateZoom(transform.zoom + 0.15)}
                        disabled={transform.zoom >= MAX_ZOOM}
                        aria-label="Phóng to ảnh"
                        className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#E8DDD8] bg-[#FAF7F5] text-[#1F1715] transition-colors hover:bg-[#FFF4F0] disabled:opacity-40"
                      >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  {/* 3 Utility buttons: Xoay 90°, Đặt lại vị trí, Đổi ảnh khác */}
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={handleRotate90}
                      className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl border border-[#E8DDD8] bg-[#FAF7F5] px-2 py-2.5 text-xs font-medium text-[#1F1715] transition-colors hover:bg-[#FFF4F0] active:scale-[0.98]"
                    >
                      <RotateCw className="h-4 w-4 text-[#B70E11]" aria-hidden="true" />
                      <span className="whitespace-nowrap">Xoay 90°</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleResetPosition}
                      className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl border border-[#E8DDD8] bg-[#FAF7F5] px-2 py-2.5 text-xs font-medium text-[#1F1715] transition-colors hover:bg-[#FFF4F0] active:scale-[0.98]"
                    >
                      <RotateCcw className="h-4 w-4 text-[#B70E11]" aria-hidden="true" />
                      <span className="whitespace-nowrap">Đặt lại vị trí</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleOpenPicker}
                      className="flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl border border-[#E8DDD8] bg-[#FAF7F5] px-2 py-2.5 text-xs font-medium text-[#1F1715] transition-colors hover:bg-[#FFF4F0] active:scale-[0.98]"
                    >
                      <RefreshCw className="h-4 w-4 text-[#B70E11]" aria-hidden="true" />
                      <span className="whitespace-nowrap">Đổi ảnh khác</span>
                    </button>
                  </div>

                  {/* Low-resolution friendly advisory */}
                  {photo.isLowResolution && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 rounded-xl border border-[#C88A1E]/35 bg-[#FFFBF2] p-3.5 text-xs leading-relaxed text-[#7A5007]"
                    >
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#C88A1E]" aria-hidden="true" />
                      <span>Ảnh hơi nhỏ, có thể bị mờ khi phóng to. Ba mẹ thử chọn ảnh khác nếu cần nhé.</span>
                    </div>
                  )}

                  {/* Primary Action Button */}
                  <div className="border-t border-[#EFE7E3] pt-5">
                    <button
                      type="button"
                      onClick={handleGenerateAndDownload}
                      disabled={isExporting || !frameImg}
                      className="inline-flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-[#B70E11] px-6 py-3.5 text-base font-bold tracking-wide text-white shadow-[0_8px_20px_rgba(183,14,17,0.22)] transition-colors hover:bg-[#920B0E] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B70E11] active:scale-[0.99] disabled:opacity-60 whitespace-nowrap"
                    >
                      <Download className="h-5 w-5 shrink-0" aria-hidden="true" />
                      <span>{isExporting ? 'Đang tạo ảnh HD sắc nét...' : 'TẠO & TẢI ẢNH NGAY'}</span>
                    </button>
                    <p className="mt-2.5 text-center text-xs text-[#635450]">
                      Ảnh xuất độ phân giải cao <span className="tabular-nums">2160 × 2160 px</span> (PNG) · Không watermark
                    </p>
                  </div>
                </div>
              )}

              {/* Friendly validation error banner */}
              {errorMsg && (
                <div
                  role="alert"
                  className="mt-4 flex items-start gap-2.5 rounded-xl border border-[#B70E11]/30 bg-[#FFF4F0] p-3.5 text-xs leading-relaxed font-medium text-[#920B0E]"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-[#B70E11]" aria-hidden="true" />
                  <span>{errorMsg}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
