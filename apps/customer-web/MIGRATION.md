# Kelly UI migration — customer-web

## Quyết định đã chốt

1. Customer và admin cùng lấy UI từ `Kelly-ui-ref` nhánh `bel/cleanup`.
2. Tokens và component dùng chung đặt trong `packages/ui`. Chỉ thêm file/export/token/class; không sửa hay xóa phần đang có. Nếu trùng tên nhưng khác giá trị thì dừng. `packages/ui` không import từ app, `next/*`, dữ liệu hay API. `theme.css` và `table.css` của admin ở admin-web.
3. Có thể thêm `@paper-design/shaders-react@0.0.84` vào customer-web khi cần dùng `Promo`; không chạy install. Đã được duyệt.
4. Admin không có prefix `/admin`: đăng nhập `/login`, Ecomdy `/ecomdy/...`.
5. Help giữ data fetching hiện có và dùng endpoint thật `/public/help/categories`, `/public/help/articles`, `/public/help/search`. Field service không có trong API thì ẩn/để trống, không tạo dữ liệu.
6. API chưa triển khai: nút disabled/màn hình empty; không giả lập thành công. Admin lấy dữ liệu có xác thực ở client theo ADR-0006.
7. Storage theo CLAUDE.md: chỉ tùy chọn UI với prefix `ecomdy.<app>.ui.`; không lưu session, token hoặc nội dung chat.
8. Chỉ được thêm code vào hai web và `packages/ui`; package khác không thuộc phạm vi. Nếu cần đổi `next.config` hoặc `tsconfig`, dừng và xin duyệt.

## GĐ0 — route

| Route Kelly | Route Next.js | Ghi chú |
|---|---|---|
| `/` | `/` → redirect `/help` | Đã có |
| `/help` | `/help` | Trang Help home |
| `/help/services/:slug` | `/help/services/[slug]` | URL giữ nguyên; nội dung lấy từ category |
| `/help/articles` | `/help/articles` | Danh sách/tìm kiếm |
| `/help/articles/:slug` | `/help/articles/[slug]` | Chi tiết bài viết |
| route không khớp trong Help | `/help/not-found` | Not-found riêng của Help |

## GĐ0 — API và ánh xạ dữ liệu

| Lời gọi Kelly | Endpoint/nguồn thật | Trạng thái |
|---|---|---|
| `api.listHelpServices()` | `GET /public/help/categories` (`getCategories`) | Có |
| `api.getHelpService(slug)` | Lọc category theo `slug` từ `/public/help/categories` | Không cần endpoint detail mới |
| `api.listArticles()` | `GET /public/help/articles` | Có |
| `api.listPopularArticles()` | `GET /public/help/articles?sort=popular` | Có |
| `api.getArticle(slug)` | `GET /public/help/articles/:slug` | Có |
| `api.searchArticles(query)` | `GET /public/help/search?q=...` | Có |
| `api.listRelatedArticles(articleId)` | Chi tiết bài viết có `related[]`; không có API tra related theo ID | Dùng `related[]` khi đã có chi tiết; không gọi endpoint giả |
| `api.listPopularSearches()` | Không có endpoint | Không hiển thị suggestions dựa trên mock |
| `api.sendArticleFeedback(...)` | `POST /public/help/articles/:slug/feedback` | Chưa triển khai; không giả lập |
| Các lời gọi chat/block/appeal trong `customer/chat/engine.ts` | Không có endpoint phù hợp đang triển khai | Chờ giai đoạn chat/backend; không mang engine/mock sang |

### Kelly service → API category

| Kelly `HelpService` | API `HelpCategory` | Cách dùng |
|---|---|---|
| `id` | `id` | Giữ nguyên |
| `slug` | `slug` | Giữ nguyên; dùng cho route `/help/services/[slug]` |
| `name` | `name` | Giữ nguyên |
| `description` | `description` | Giữ nguyên |
| `group` (`help`, `new_customer`) | `group` (`help`, `new_customer`) | Giữ nguyên |
| Không có field tương ứng | `articleCount` | Có thể dùng số bài từ API |
| `Article.serviceId` | `HelpArticleSummary.category.slug` | Lọc theo category slug; không suy ra ID |

## GĐ1 — hoàn tất

- Tokens Kelly đã khớp nguyên văn với `packages/ui/src/tokens.css`; giữ nguyên, không ghi đè.
- Nạp Inter (400/500/600/700) và Montserrat (300/400/600/700/800) bằng `next/font` tại root layout; không đổi `next.config`/`tsconfig`.
- Thêm `KellyButton`, `KellyInput`, `KellyChip`, `KellyArticleCard`, `KellyChatLog` và `KellyChatMessage` vào `packages/ui` với export/class riêng; giữ nguyên `Button` hiện có.
- Copy assets từ `Kelly-ui-ref/public` và `src/customer/assets` vào `apps/customer-web/public`; file đã có chỉ được giữ nếu SHA-256 trùng.
- Chưa chuyển trang Help/chat hoặc thay data fetching. Không chạy install/build/test/lint/typecheck theo giới hạn của prompt.

## GĐ2a — hoàn tất

- Dùng `next/font` variables `--font-body` và `--font-heading` để nối font với tokens ở customer-web; đã xác nhận `@ecomdy/ui/styles.css` được import.
- Chuyển vỏ SiteLayout/Footer và các sections Video/Why Ecomdy; tiếp tục dùng API thật `/categories`, `/articles`, `/search` và category mapping ở trên.
- Chat chỉ là điểm gắn disabled; không chuyển engine, history hay mock. Vị trí cuộn không được lưu qua lần tải lại.
- Thêm dependency shader đã duyệt vào customer-web; không chạy install. Không đổi route config, API hoặc package ngoài phạm vi.
- Kiểm tra GĐ1 cũng thấy Inter ở admin layout chưa nối qua `--font-body`; không sửa vì phạm vi GĐ2a chỉ cho phép ghi trong customer-web.

## GĐ2b — hoàn tất

- Port JSX/CSS của ServicePage, ArticleList và ArticlePage; giữ fetching/API hiện có, category từ `HelpCategory`, bài chi tiết dùng `related[]`.
- Port not-found trong Help, tái sử dụng tìm kiếm API; chat/feedback chưa có endpoint vẫn disabled hoặc không hiển thị.
- Field không có trong summary API (như body/read-time) không được dựng giả; CSS Module port giữ nguyên nội dung và tên file kebab-case.

## GĐ2c — hoàn tất

- Port vỏ HeroChat, AskBox và khung chat dùng chung cho Help home, service và bài viết.
- Input và nút gửi luôn disabled, trạng thái chat chưa sẵn sàng hiển thị rõ; không port engine, history, mock, appeal hoặc tin nhắn giả.
- Giữ nguyên HomeSearch và SearchableList đang gọi API thật. CSS Module lấy từ Kelly với tên kebab-case; selector `:global(...)` và keyframes liên quan đặt trong `globals.css`.
- Không chạy install/build/dev/test/lint/typecheck theo giới hạn của task.
