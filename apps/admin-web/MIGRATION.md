# Kelly UI migration — admin-web

## Quyết định đã chốt

1. Customer và admin cùng lấy UI từ `Kelly-ui-ref` nhánh `bel/cleanup`; quyết định này thay nhánh trong `MIGRATION_PULL.md`.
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
| `/admin` | `/login` | Đăng nhập chung; Lark auth thật theo INV-1 |
| `/admin/login`, `/admin/ecomdy-login` | Redirect `/login` | Alias cũ |
| `/admin/inbox` | `/inbox` | Partner |
| `/admin/overview` | `/overview` | Partner |
| `/admin/requests/:id` | `/requests/[id]` | Partner |
| `/admin/library` | `/library` | Partner |
| `/admin/settings` | `/settings` | Partner |
| `/admin/ecomdy` | `/ecomdy` | Inbox Ecomdy |
| `/admin/ecomdy/overview` | `/ecomdy/overview` | Ecomdy |
| `/admin/ecomdy/requests` | `/ecomdy/requests` | Inbox gộp |
| `/admin/ecomdy/requests/:id` | `/ecomdy/requests/[id]` | Ecomdy |
| `/admin/ecomdy/escalated`, `/:id` | `/ecomdy/escalated`, `/ecomdy/escalated/[id]` | Ecomdy |
| `/admin/ecomdy/appeals`, `/:id` | `/ecomdy/appeals`, `/ecomdy/appeals/[id]` | Ecomdy |
| `/admin/ecomdy/common-issues` | `/ecomdy/common-issues` | Ecomdy |
| `/admin/ecomdy/library` | `/ecomdy/library` | Ecomdy |
| `/admin/ecomdy/settings` | `/ecomdy/settings` | Ecomdy |

## GĐ0 — API

Các lời gọi `api.*` dưới đây nằm trong Kelly fake API; route cột giữa là contract dự kiến. **Hiện không có endpoint staff/admin tương ứng được triển khai trong `apps/api`.** Không port store/session giả. Các API auth Lark trong contract cũng chưa có implementation; UI không được tự tạo session.

| Lời gọi Kelly | Endpoint dự kiến | Trạng thái |
|---|---|---|
| `listConversations`, `getConversationForAdmin` | `GET /staff/conversations`, `GET /staff/conversations/:id` | GET đã triển khai; xem GĐ4c |
| `assign` | `PUT /staff/conversations/:id/assignee` | Chưa triển khai |
| `sendTeamReply` | `POST /staff/conversations/:id/replies` | Chưa triển khai |
| `askForMoreInfo` | `POST /staff/conversations/:id/info-requests` | Chưa triển khai |
| `escalateToEcomdy`, `sendBackToPartner` | `POST /staff/conversations/:id/escalations`, `/send-backs` | Chưa triển khai |
| `addInternalNote` | `POST /staff/conversations/:id/notes` | Chưa triển khai |
| `listInternalNotes` | Không có GET notes được công bố | Chưa có contract/implementation |
| `listTeam`, `listAgents` | `GET /admin/team` (agents không có route riêng) | Chưa triển khai |
| `listPartners`, `listProducts` | `GET /admin/partners`, `GET /public/products` | Chưa triển khai |
| `listReplyTimeTargets`, `updateReplyTimeTarget` | `GET/PUT /admin/reply-time-targets` | Chưa triển khai |
| `listSavedReplies`, `createSavedReply`, `updateSavedReply`, `deleteSavedReply` | CRUD `/staff/saved-replies` | GET đã triển khai; write chưa có |
| `listBotAnswers`, `createBotAnswer`, `updateBotAnswer`, `deleteBotAnswer` | CRUD `/staff/bot-answers` | GET đã triển khai; write chưa có |
| `listMostAsked` | Không có endpoint được công bố | Chưa có contract/implementation |
| `getAppeal`, `getBlockForAppeal`, `decideAppeal` | Không có route appeal tương ứng trong bề mặt API hiện tại | Chưa có contract/implementation |

## GĐ1 — hoàn tất

- Tokens Kelly đã khớp nguyên văn với `packages/ui/src/tokens.css`; giữ nguyên, không ghi đè.
- Nạp Inter (400/500/600/700) và Montserrat (300/400/600/700/800) bằng `next/font` tại root layout; không đổi `next.config`/`tsconfig`.
- Thêm `KellyButton`, `KellyInput`, `KellyChip`, `KellyArticleCard`, `KellyChatLog` và `KellyChatMessage` vào `packages/ui` với export/class riêng; giữ nguyên `Button` hiện có.
- Copy `src/admin/assets` vào `apps/admin-web/public`; không có file đích trùng khác nội dung.
- Copy nguyên trạng `theme.css` và `table.css` vào admin-web, import ở root layout; giữ scope `.admin-theme`.
- Chưa chuyển login/layout/pages hoặc nối API. Lark login phải tuân INV-1; dữ liệu xác thực chỉ fetch từ client theo ADR-0006.
- Không chạy install/build/test/lint/typecheck theo giới hạn của prompt.

## GĐ3 — shell và login admin

- Chỉ đọc và sửa code trong phạm vi công việc; không chạy install, build, dev, test, lint, typecheck hoặc seed. Chỉ ghi trong `apps/admin-web`; `packages/ui` chỉ được thêm file mới nếu thực sự cần. Không đọc dữ liệu ngoài repository.
- Chép component và CSS Kelly bằng `cp` sau khi grep kiểm tra nguồn; không in/dump mã nguồn. Chỉ sửa import, router và nguồn dữ liệu; không viết lại JSX/CSS. Không đưa dữ liệu mock hoặc logic session/me/API giả vào admin-web.
- TypeScript strict và `noUncheckedIndexedAccess`: guard mọi truy cập mảng và entry của observer; không dùng `any` hoặc `@ts-ignore`.
- Với CSS Module, không để rule chỉ chứa `:global(...)`; chuyển rule global sang `globals.css`.
- `'use client'` phải là dòng đầu tiên của client component. Không đọc `window`, `document` hoặc `matchMedia` trong lúc render.
- Tên file CSS dùng `kebab-case`; kiểm tra trước để không tạo bản trùng.
- Shell và Ecomdy dùng route group; `theme.css` và `table.css` được nạp ở root, nội dung shell giữ trong `.admin-theme`.
- Login chỉ hiển thị giao diện Kelly; nút đăng nhập disabled cho tới khi luồng auth thật được triển khai. Không tạo session hay `me` giả.
- Mỗi mục điều hướng phải có route placeholder rỗng để không trả 404. Không chép dữ liệu mock Kelly.

## GĐ4a — Inbox Ecomdy

- Phạm vi mới chỉ gồm giao diện Ecomdy cho staff đăng nhập Lark: `/ecomdy`, `/ecomdy/requests` và `/ecomdy/requests/:id`. Không làm partner, login hay quản lý tài khoản; mục này thay thế phần partner trong route map GĐ0 cho phạm vi admin hiện tại. `/` chuyển tới `/ecomdy`; `/login` giữ nguyên.
- Đã xóa route group partner trong `apps/admin-web`:
  - `src/app/(partner)/layout.tsx`
  - `src/app/(partner)/inbox/page.tsx`
  - `src/app/(partner)/library/page.tsx`
  - `src/app/(partner)/overview/page.tsx`
  - `src/app/(partner)/requests/[id]/page.tsx`
  - `src/app/(partner)/settings/page.tsx`
- Shell và điều hướng chỉ còn Ecomdy. Không thay đổi khái niệm partner ở API, database hay contracts.
- Inbox và RequestDetail dùng giao diện/CSS từ Kelly, đã chuyển sang App Router. Không chép fake API, store, session hoặc dữ liệu mock.
- Inbox và RequestDetail đã được nối client-side tới hai GET endpoint; trạng thái loading/empty/error được hiển thị. Lọc, tab và thao tác ghi vẫn disabled.
- Không chạy install, build, dev, test, lint hoặc typecheck theo yêu cầu của task.

## GĐ4b — Ecomdy work và improve pages

- Đã port các màn `/ecomdy/escalated` và `/ecomdy/escalated/:id`, `/ecomdy/appeals` và `/ecomdy/appeals/:id`, `/ecomdy/common-issues`, `/ecomdy/overview`, `/ecomdy/library`, `/ecomdy/settings`.
- Dùng CSS màn hình Kelly trong admin-web và route App Router; detail dùng giao diện RequestDetail hiện có, liên kết quay lại đúng danh sách.
- Settings chỉ giữ reply-time targets, escalation rules và notifications; không có tài khoản hoặc team.
- Các endpoint cho appeals, common issues, analytics và settings chưa sẵn sàng; các phần đó vẫn empty/disabled. Library đã nối GET bot answers và saved replies theo GĐ4c; thao tác ghi vẫn disabled.
- Không chạy install, build, dev, test, lint hoặc typecheck theo yêu cầu của task.

## GĐ4c — client-side GET integration

- `/ecomdy` và `/ecomdy/requests`: gọi `GET /staff/conversations?limit=100`; request detail gọi `GET /staff/conversations/:id`. Response được parse bằng contracts qua `src/lib/api-client.ts`.
- `/ecomdy/library`: gọi `GET /staff/bot-answers?limit=100` và `GET /staff/saved-replies?limit=100`; Answers/Saved replies là tab đọc, Chatbot settings và nút thêm vẫn disabled.
- Fetch chỉ chạy trong Client Components, gửi credentials và không cache; Inbox, Library và RequestDetail có loading, empty, error cùng retry. Danh sách hiện render trang đầu (tối đa 100 bản ghi).
- Auth staff dùng session cookie; bật luồng email OTP local bằng `LOCAL_EMAIL_OTP_AUTH_ENABLED=true` và `LOCAL_STAFF_OTP` ở API. Không tạo dữ liệu thay thế; các field API chưa có (ví dụ hạn phản hồi/tên sản phẩm) không được giả lập.
- Không chạy install, build, dev, test, lint hoặc typecheck theo yêu cầu của task.

## GĐ6 — local email OTP auth (2026-12-29)

- Đã được leader duyệt và chốt trong ADR-0007 Accepted: chỉ dùng email OTP khi `APP_ENV=local`; các môi trường khác giữ INV-1.
- Seed idempotent hai staff user Ecomdy; collection/index được khai báo qua migration mới, không sửa migration cũ.
- API có request/verify OTP, `/auth/me`, logout; challenge/session Redis có TTL và thao tác nguyên tử; dùng session principal thay principal giả `DEV_AUTH_ENABLED`.
- Login chuyển sang email → OTP theo Kelly; Ecomdy shell kiểm tra session client-side, hiển thị người dùng và logout.
- Đã thêm test tích hợp cho auth, attempt limit, challenge expiry/one-time use, CSRF, unknown email và rate limit. Không chạy test theo yêu cầu.
- Không chạy install, build, dev, test, lint, typecheck, seed hoặc migrate.

## GĐ5 — proposed email + OTP staff auth (2026-12-29)

- Mục 1 — Seed user Ecomdy: bỏ qua đến khi identity document, email/role fields, email addresses và index/migration được xác nhận. Chưa tạo user seed không có contract/schema.
- Mục 2 — OTP API/session: bỏ qua implementation. Contract auth hiện mô tả Lark và INV-1 yêu cầu Lark; ADR-0007 chỉ là Proposed, chưa được Architect phê duyệt. Không đổi principal resolver, cookie/session, endpoint hoặc môi trường.
- Mục 3 — Login/header: bỏ qua implementation vì không có OTP API được triển khai hoặc contract được chấp thuận; không giả lập OTP/session và không thay nút Lark hiện hành.
- Mục 4 — Tests: bỏ qua vì các hành vi OTP chưa được cho phép triển khai. Chưa viết test khẳng định behavior chưa có.
- Đã ghi đề xuất và câu hỏi cần quyết định ở `docs/adr/0007-email-otp-local-staff-auth.md`.
- Không chạy install, build, dev, test, lint, typecheck, seed hoặc migrate.

## GĐ7 — Inbox, request detail và Escalated dùng API thật (SUPPORT-ADMIN-MIGRATION)

- Thay lớp dữ liệu Kelly bằng các endpoint staff đã validate qua contracts; không viết lại JSX/CSS. Inbox lấy đủ các trang cursor từ MongoDB, áp dụng filter; request detail và Escalated cũng đọc từ API.
- Bổ sung ghi chú nội bộ, gán agent, đổi urgency, trả lời, hỏi thêm thông tin, escalate/send-back, resolve và undo-resolve. Server kiểm quyền/scope; cập nhật trạng thái có điều kiện; ghi message, audit và outbox cùng transaction.
- Menu Inbox/Escalated đếm từ danh sách API thật. Team và catalog hiển thị trong các màn này được lấy từ endpoint staff hoặc suy ra từ conversation thật.
- Seed thêm các field hiển thị còn thiếu và user/agent Ecomdy local. Migration mới thêm index/backfill cho dữ liệu `seedKey: kelly:*`; không sửa migration cũ.
- Chưa chạy seed hoặc migration trong task; cần chạy chúng trước khi thử luồng với MongoDB local.

## Audit màn admin Ecomdy

Trạng thái dưới đây đối chiếu code hiện có, không suy ra hoàn tất từ tên route hoặc nội dung cũ trong file này. Các route Ecomdy được phân phối qua `src/kelly/admin/routes.tsx`; những phần chưa triển khai vẫn là placeholder.

| Thao tác | Endpoint | Collection / seed | Giao diện | Trạng thái |
|---|---|---|---|---|
| Inbox: xem danh sách, lọc/tìm, phân công, đổi urgency, trả lời, hỏi thêm, ghi chú và chuyển cấp | `GET /staff/conversations` có phân trang cursor; các mutation dùng `PUT .../:id/assignee`, `PUT .../:id/urgency`, `POST .../replies`, `.../info-requests`, `.../notes`, `.../escalations` | `conversations`, `messages`, `staff_users`; seed từ `packages/database/src/seed/admin-seed.ts`, `admin.data.ts` và `staff-users.ts` | Kelly Inbox qua `src/kelly/admin/routes.tsx`; data adapter `src/kelly/admin/lib/adminApi.ts` | Hoàn tất; reads và mutations dùng API thật. Menu count lấy từ danh sách MongoDB |
| Request detail: xem hội thoại/tin nhắn, trả lời, ghi chú, yêu cầu thông tin, assign, urgency, escalate/send-back, resolve/undo | `GET /staff/conversations/:id`; mutation routes như hàng Inbox, cộng `POST .../send-backs`, `.../resolutions`, `.../resolutions/undo` | `conversations`, `messages`, `audit_logs`, `outbox_events`; cùng seed và migration mới | Kelly RequestDetail/ReplyBox/RequestActions qua `src/kelly/admin/routes.tsx`; data adapter `src/kelly/admin/lib/adminApi.ts` | Hoàn tất trong phạm vi đã nêu; server kiểm quyền và scope, cập nhật nguyên tử, audit/outbox cùng transaction |
| Escalated: xem request đã chuyển lên Ecomdy, mở chi tiết, send-back | `GET /staff/conversations?escalated=true`; `POST /staff/conversations/:id/send-backs` | `conversations`, `messages`, `audit_logs`, `outbox_events`; seed conversation | Kelly Escalated qua `src/kelly/admin/routes.tsx`; data adapter `src/kelly/admin/lib/adminApi.ts` | Hoàn tất; danh sách, chi tiết, send-back và menu count dùng dữ liệu API thật |
| Appeals: xem appeal, block và ra quyết định | Không có endpoint appeal trong controller; chưa có route list/detail/decision | `appeals`, `account_blocks` chỉ được nêu trong `ARCHITECTURE.md` §5; chưa có module document/seed tương ứng. Seed conversation có `appealId` nhưng không seed bản ghi appeal | Kelly: `src/kelly/admin/pages/Appeals.tsx`, `src/kelly/admin/components/AppealCard.tsx`; route hiện tại placeholder | Thiếu endpoint, collection/seed và UI hoạt động |
| Common issues: xem chủ đề phổ biến/thống kê và tạo technical answer | Chưa có endpoint thống kê common issues; `GET /staff/bot-answers` chỉ đọc bot answers, không cung cấp aggregate common issues | `bot_answers` có document và seed tại `packages/database/src/modules/chatbot/documents.ts`, `packages/database/src/seed/admin-seed.ts`; `most_asked_items` chỉ có trong `ARCHITECTURE.md` §5, chưa có document/seed | Kelly: `src/kelly/admin/pages/CommonIssues.tsx`; route hiện tại placeholder | Thiếu API aggregate, `most_asked_items` và UI hoạt động; GET bot answers không thay thế endpoint thống kê |
| Library: xem/thêm/sửa/xóa bot answers và saved replies | `GET /staff/bot-answers`, `GET /staff/saved-replies` có thật; create/update/delete chưa có controller | `bot_answers`, `saved_replies`; seed tại `packages/database/src/seed/admin-seed.ts` từ `packages/database/src/seed/admin.data.ts` | Kelly: `src/kelly/admin/pages/Library.tsx`; route hiện tại placeholder | Thiếu UI hoạt động và thao tác ghi. Hai GET có code tại `apps/api/src/staff/staff-read.module.ts` |
| Overview: xem số liệu tổng quan | `GET /staff/analytics/overview` chỉ có trong `API_CONTRACTS.md` §9; chưa có controller | `analytics` read-model chỉ được mô tả trong `ARCHITECTURE.md` §5; chưa có collection/seed code | Kelly: `src/kelly/admin/pages/Overview.tsx`; route hiện tại placeholder | Thiếu endpoint, read-model/seed và UI hoạt động |
| Settings: quản lý reply-time targets, escalation rules và tùy chọn thông báo | `GET/PUT /admin/reply-time-targets`, `GET/PUT /admin/escalation-rules` là contract dự kiến; chưa có controller | `reply_time_targets` được liệt kê trong `ARCHITECTURE.md` §5 nhưng chưa có module/seed; escalation rules và notification preferences chưa có document/seed | Kelly: `src/kelly/admin/pages/Settings.tsx`; route hiện tại placeholder | Thiếu API, persistence/seed và UI hoạt động |
| Notifications: xem thông báo, mở request, đánh dấu đã đọc | `GET /staff/events` SSE chỉ được mô tả trong `API_CONTRACTS.md` §7; chưa có route/controller hoặc API đánh dấu đã đọc | `notifications` chỉ được liệt kê trong `ARCHITECTURE.md` §5; chưa có document/seed code | Kelly: `src/kelly/admin/components/NotificationBell.tsx`, `src/kelly/admin/lib/notifications.ts`; shell mới `src/admin/layout/Shell.tsx` chưa nối notification UI | Thiếu API, persistence/seed và UI đang chạy |
| Search: tìm request theo từ khóa; mở kết quả | `GET /staff/conversations?q=...` có thật; API dùng text search trên conversations. Không có endpoint riêng cho tìm trong nội dung messages, appeals, pages hoặc actions | `conversations`; `messages` được seed nhưng endpoint tìm kiếm hiện không query nội dung messages | Kelly: `src/kelly/admin/components/SearchBar.tsx`, `src/kelly/admin/lib/search.ts`; shell mới chưa nối search UI | Một phần: API tìm conversations có code tại `apps/api/src/staff/staff-read.module.ts`, `packages/core/src/modules/conversations/infrastructure.ts`; UI active và tìm messages/appeals còn thiếu |
