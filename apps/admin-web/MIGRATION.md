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

## GĐ8 — Customer chat dùng API thật (SUPPORT-CUSTOMER-CHAT)

- Guest chat dùng cookie HttpOnly `__Host-ecomdy_chat`; MongoDB chỉ lưu hash token. API hỗ trợ tạo/liệt kê/mở hội thoại, gửi tin, handoff, resolve và rating; customer web poll hội thoại đang mở mỗi 5 giây.
- Bot match câu hỏi với technical bot answers đang active và public (`partnerId: null`); khi không match, chuyển hội thoại vào hàng đợi Ecomdy. Tin nhắn nội bộ bị loại khỏi projection public.
- Ghi chat, rating và article feedback qua API/core; cập nhật trạng thái có điều kiện, audit và outbox trong transaction. Thêm collection/index qua migration mới, không sửa migration cũ.
- Đã nối UI chat và feedback bài viết vào API mà không viết lại JSX/CSS đã port. Không thêm dependency.
- Giả định đã chốt: một guest cookie có thể sở hữu nhiều hội thoại; handoff mặc định đến Ecomdy.
- Chưa chạy seed/migration. API integration tests phụ thuộc test MongoDB/Redis đang bị skip nếu URL test không được cấu hình.

## GĐ9 — Library và team settings dùng API thật (SUPPORT-ADMIN-LIBRARY-SETTINGS)

- Bot answers và saved replies hỗ trợ đọc, tạo, sửa, xóa qua staff API; urgency rules cũng hỗ trợ CRUD và phân trang cursor. Response/request được validate bằng contracts.
- Reply-time targets, escalation rules và chatbot settings được đọc/cập nhật theo scope team; theo UI Kelly, đây là cấu hình singleton, không có thao tác tạo/xóa document.
- Server kiểm quyền tập trung qua `can()` và ràng buộc scope Ecomdy/partner. Mutation ghi audit và outbox trong cùng MongoDB transaction; xóa chỉ áp dụng lên bản ghi được chọn trong scope hiện tại.
- Seed local bổ sung urgency rules và team settings cho Ecomdy/Brightway/Nova. Migration mới khai báo index cần thiết và thay unique seed-key index bằng partial index để cho phép bản ghi do người dùng tạo không có `seedKey`; không sửa migration cũ.
- Không viết lại JSX/CSS đã port. `Most asked`/common-issues analytics vẫn chưa được nối API và không thuộc các CRUD đã hoàn tất trong mục này.
- Chưa chạy seed hoặc migration. Cần áp dụng migration và seed local trước khi thử với MongoDB.

## GĐ10 — Appeals, analytics, notifications và search (SUPPORT-ADMIN-CONTINUATION) — hoàn tất

- Đã nối customer appeal lookup/submission và admin list/detail/decision vào API/MongoDB. Quyền appeal theo bên tạo block và scope partner; quyết định dùng cập nhật có điều kiện, audit và outbox. Public chat vẫn chỉ trả tin nhắn PUBLIC.
- Common issues, Most asked và Overview dùng dữ liệu conversation/analytics đã lưu; Common issues chỉ trả aggregate. Search có thêm nội dung tin nhắn PUBLIC trong danh sách đã scope, không đưa internal note vào dữ liệu tìm kiếm.
- Notifications được lấy từ trạng thái conversation thật, polling ở admin và lưu mark-read theo agent/scope.
- Không viết lại JSX/CSS đã port, không thêm dependency. Đã xác nhận không còn import runtime từ `shared/mock`; những chuỗi `shared/mock` còn lại chỉ nằm trong tài liệu/seed CLI.
- Chưa chạy seed hoặc migration. Trước khi thử tay, chạy `pnpm db:migrate` rồi `pnpm db:seed` trên MongoDB local.
- Giả định: This week/This month của Common issues là rolling 7/30 ngày; reply-time target đang map từ urgency settings theo issue type như Kelly hiện tại.
- Kiểm tra: `pnpm lint`, `pnpm typecheck`, `pnpm test --concurrency=1`, `pnpm boundaries`, `pnpm build` đều qua. Test integration cần MongoDB/Redis bị skip theo guard môi trường; `pnpm test` chạy song song từng gặp OOM nên suite được chạy lại tuần tự.

## Audit màn admin Ecomdy

Trạng thái dưới đây đối chiếu code hiện có. Các route Ecomdy được phân phối qua `src/kelly/admin/routes.tsx`.

| Thao tác | Endpoint | Collection / seed | Giao diện | Trạng thái |
|---|---|---|---|---|
| Inbox: xem danh sách, lọc/tìm, phân công, đổi urgency, trả lời, hỏi thêm, ghi chú và chuyển cấp | `GET /staff/conversations` có phân trang cursor; các mutation dùng `PUT .../:id/assignee`, `PUT .../:id/urgency`, `POST .../replies`, `.../info-requests`, `.../notes`, `.../escalations` | `conversations`, `messages`, `staff_users`; seed từ `packages/database/src/seed/admin-seed.ts`, `admin.data.ts` và `staff-users.ts` | Kelly Inbox qua `src/kelly/admin/routes.tsx`; data adapter `src/kelly/admin/lib/adminApi.ts` | Hoàn tất; reads và mutations dùng API thật. Menu count lấy từ danh sách MongoDB |
| Request detail: xem hội thoại/tin nhắn, trả lời, ghi chú, yêu cầu thông tin, assign, urgency, escalate/send-back, resolve/undo | `GET /staff/conversations/:id`; mutation routes như hàng Inbox, cộng `POST .../send-backs`, `.../resolutions`, `.../resolutions/undo` | `conversations`, `messages`, `audit_logs`, `outbox_events`; cùng seed và migration mới | Kelly RequestDetail/ReplyBox/RequestActions qua `src/kelly/admin/routes.tsx`; data adapter `src/kelly/admin/lib/adminApi.ts` | Hoàn tất trong phạm vi đã nêu; server kiểm quyền và scope, cập nhật nguyên tử, audit/outbox cùng transaction |
| Escalated: xem request đã chuyển lên Ecomdy, mở chi tiết, send-back | `GET /staff/conversations?escalated=true`; `POST /staff/conversations/:id/send-backs` | `conversations`, `messages`, `audit_logs`, `outbox_events`; seed conversation | Kelly Escalated qua `src/kelly/admin/routes.tsx`; data adapter `src/kelly/admin/lib/adminApi.ts` | Hoàn tất; danh sách, chi tiết, send-back và menu count dùng dữ liệu API thật |
| Appeals: xem appeal, block và ra quyết định | Public lookup/submit; staff `GET /staff/appeals`, `GET /staff/appeals/:id`, `POST /staff/appeals/:id/decision` | `appeals`, `account_blocks`; migration mới và seed-owned documents | Kelly Appeals; adapter `src/kelly/admin/lib/adminApi.ts` | Hoàn tất; quyết định được audit/outbox và conversation được resolve qua service |
| Common issues: xem chủ đề phổ biến/thống kê và tạo technical answer | `GET /staff/common-issues`, `GET /staff/most-asked`; tạo answer qua `POST /staff/bot-answers` | Aggregate từ `conversations`; answers trong `bot_answers` | Kelly CommonIssues/Library; adapters `commonIssues.ts`, `adminApi.ts` | Hoàn tất; aggregate không trả raw customer/partner identifiers |
| Library: xem/thêm/sửa/xóa bot answers, saved replies và urgency rules | CRUD `/staff/bot-answers`, `/staff/saved-replies`, `/staff/urgency-rules`; danh sách có phân trang cursor | `bot_answers`, `saved_replies`, `urgency_rules`; seed tại `packages/database/src/seed/admin-seed.ts` | Kelly Library qua `src/kelly/admin/routes.tsx`; data adapters tại `src/kelly/admin/lib/adminApi.ts`, `library.ts`, `urgencyRules.ts` | Hoàn tất; Most asked được tải từ API thật |
| Overview: xem số liệu tổng quan | Dùng staff conversations, appeals, team, products, partners và reply-time settings có scope | Aggregation từ dữ liệu MongoDB hiện có; không thêm analytics read-model | Kelly Overview; adapter `src/kelly/admin/lib/overview.ts` | Hoàn tất; số liệu chỉ tính từ persisted records, không dùng chart extras/local overlays |
| Settings: quản lý reply-time targets, escalation rules và chatbot settings | `GET/PUT /staff/team-settings` | `team_settings`; seed tại `packages/database/src/seed/admin-settings.ts` và `admin-seed.ts` theo scope | Kelly Settings/ChatbotSettings qua `src/kelly/admin/routes.tsx`; adapters tại `src/kelly/admin/lib/adminApi.ts` | Hoàn tất đọc/cập nhật; singleton settings không có create/delete. Notification preferences chưa được lưu qua API |
| Notifications: xem thông báo, mở request, đánh dấu đã đọc | `GET /staff/notifications`, `POST /staff/notifications/read` | `notification_reads`; read-state persistence theo agent/scope | Kelly NotificationBell và `src/kelly/admin/layout/Shell.tsx` | Hoàn tất; danh sách lấy từ conversation state, polling và mark-read dùng API |
| Search: tìm request theo từ khóa; mở kết quả | `GET /staff/conversations?q=...` | Scoped conversations và nội dung message PUBLIC; internal notes bị loại khỏi search projection | Kelly SearchBar trong admin Shell; API data adapter | Hoàn tất cho requests/public messages; không tìm appeal proof, internal notes hoặc actions |
