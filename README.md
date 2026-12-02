# Noel Bên Con – Special Kid (2026)

Mini-website ghép khung ảnh chiến dịch **NOEL BÊN CON – Tạo ảnh Giáng sinh cùng Hổ Max** dành cho phụ huynh và các bé từ **Special Kid** (05/12/2026 – 20/12/2026).

## Tính năng chính

- **Ghép khung ảnh 100% cục bộ trên trình duyệt (HTML5 Canvas 2D):** Không tải ảnh của bé lên máy chủ. Chuẩn hóa hướng EXIF, nén tạm bộ nhớ an toàn trên iOS Safari, hỗ trợ kéo 1 ngón, phóng to/thu nhỏ 2 ngón, thanh trượt Zoom, xoay 90°, đặt lại vị trí và đổi ảnh khác.
- **Xuất ảnh PNG `1080 × 1080 px` sắc nét:** Không watermark, giữ nguyên thiết kế Hổ Max, ruy băng, nơ đỏ và kẹo gậy phủ lên ảnh bé. Hỗ trợ chế độ `?debug=1` để kiểm tra viền khung.
- **Tối ưu đa trình duyệt di động:** Tự động tải hoặc Web Share API trên Chrome/Safari, đồng thời hiển thị hướng dẫn chạm giữ lưu ảnh cho Facebook / Zalo In-App Browser.
- **Form đăng ký nhận quà & Google Sheets API:** Tự động chuẩn hóa SĐT Việt Nam (`+84` → `0`), lưu bản nháp `localStorage`, chống gửi trùng (`idempotencyKey`), chống spam (honeypot + rate limit IP), chống formula injection và tự động đóng form sau `23:59 ngày 20/12/2026` (giờ Việt Nam; hỗ trợ `?ended=1` để kiểm thử giao diện kết thúc).

## Biến môi trường (Vercel / Local)

Sao chép `.env.example` thành `.env.local` (hoặc cấu hình trong Vercel Project Settings → Environment Variables):

```bash
GOOGLE_SERVICE_ACCOUNT_EMAIL="your-service-account@project.iam.gserviceaccount.com"
GOOGLE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----\n"
GOOGLE_SHEET_ID="your-google-sheet-id"
NEXT_PUBLIC_FANPAGE_POST_URL="https://www.facebook.com/specialkid.vn"
```

## Chạy cục bộ

```bash
npm install
npm run dev
```

Mở trình duyệt tại `http://localhost:3000`.
