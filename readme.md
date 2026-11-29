# Trading View

Web xem chart realtime từ Binance (Spot và USDⓈ-M Futures). Giao diện theo phong cách QuantVPS, tính năng gần với trang trade của Binance. Chỉ để xem, không cần API key và không đặt lệnh.

## Chạy

```bash
bun install
bun run dev        # http://localhost:5173
bun run test       # unit test: indicators + đồng bộ order book
bun run build      # tsc + vite build → dist/
```

Có thể chia sẻ link theo dạng `#<market>/<SYMBOL>/<interval>`, ví dụ `http://localhost:5173/#futures/BNBUSDT/1m`.

## Deploy (GitHub Pages)

Mỗi lần push lên `main`, workflow `.github/workflows/deploy.yml` sẽ chạy test, build rồi deploy `dist/`.
Sau đó trang có địa chỉ `https://<user>.github.io/<repo>/`.

### Cài đặt một lần

1. Vào **Settings → Pages** của repo.
2. Ở **Build and deployment → Source**, chọn **GitHub Actions**. Không chọn "Deploy from a branch".
3. Vào tab **Actions**, chọn **Deploy to GitHub Pages**, bấm **Run workflow** (hoặc push một commit bất kỳ).
4. Chạy xong, mở trang bằng **Cmd+Shift+R** (Windows: Ctrl+Shift+R), vì GitHub Pages cho trình duyệt cache 10 phút.

### Lỗi `index.tsx` 404 khi mở trang

Nếu console báo `Failed to load resource: 404` cho `index.tsx`, tức là Pages đang phục vụ source gốc thay vì bản build:
Source vẫn đang là **Deploy from a branch**. Khi đó, mỗi lần push, lần deploy mặc định "pages build and deployment" chạy sau workflow và ghi đè `dist/` bằng `index.html` gốc (`<script src="/src/index.tsx">`).
Cách sửa: đổi Source sang **GitHub Actions** như bước 2 ở trên, rồi chạy lại workflow.

Kiểm tra nhanh bản đang được deploy:

```bash
curl -s https://<user>.github.io/<repo>/ | grep '<script'
# Đúng:  <script type="module" crossorigin src="./assets/index-xxxx.js">
# Sai:   <script type="module" src="/src/index.tsx">
```

## Tính năng

- **Candlestick realtime**: 12 khung thời gian (1m → 1W). Kéo chart sang trái để tải thêm lịch sử. Pill giá hiện tại kèm đếm ngược đến lúc đóng nến, pill crosshair hiện `% · giá`.
- **Heatmap orderbook**: lưới ô vuông phía sau nến, asks màu xám, bids màu xanh. Mỗi nến có snapshot thanh khoản riêng, được ghi lại mỗi giây.
- **Indicators**: MA, EMA, BOLL (overlay); VOL, MACD, RSI (pane riêng). Tham số chỉnh được.
- **Công cụ vẽ**: trend line, ray, horizontal/vertical line, rectangle, Fibonacci, đo giá/thời gian. Kéo để di chuyển, `Delete` để xóa, `Esc` để hủy. Hình vẽ được lưu theo từng symbol.
- **Order book**: local book dựng từ snapshot + diff stream (`@depth@100ms`) theo đúng quy tắc đồng bộ của Binance. Có nhóm giá (×1/×10/×100/×1000 tick) và chế độ bids/asks/cả hai.
- **Depth chart**, **Recent trades** (aggTrade), **24h stats**. Riêng Futures có thêm Mark, Index, Funding + countdown, Open Interest.
- Tìm symbol (lọc theo quote, danh sách yêu thích ★). Footer hiện RTT ping tới Binance.

## Kiến trúc

| Thư mục | Nội dung |
|---|---|
| `src/api/` | REST (có host dự phòng cho Spot) + `Stream`: WS tự reconnect với backoff |
| `src/data/session.ts` | Mỗi bộ (market, symbol, interval) là một session: socket, order book, timer, `dispose()` |
| `src/data/orderbook.ts` | Local order book và gộp nhóm giá |
| `src/chart/` | `ChartController` (lightweight-charts v5), primitives: `Heatmap`, `PriceTag`, `drawings/` |
| `src/indicators/` | SMA/EMA/BOLL/MACD/RSI viết bằng TS thuần |
| `src/components/` | UI SolidJS |

Lưu ý về Futures WebSocket: Binance đã tách endpoint. Kline, aggTrade, ticker và markPrice chạy qua `wss://fstream.binance.com/market/stream`, còn depth chạy qua `/public/stream`. Endpoint `/stream` cũ giờ chỉ còn trả depth.

Hiệu năng: dữ liệu tần suất cao đi thẳng vào chart (`series.update`), không qua reactivity. Order book và trades được gom lại để cập nhật mỗi frame (`requestAnimationFrame`). Heatmap dựng `Path2D` một lần và chỉ dựng lại khi view hoặc dữ liệu thay đổi.

Import dùng alias `@/` (trỏ tới `src/`).
