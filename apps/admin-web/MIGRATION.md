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
| `listConversations`, `getConversationForAdmin` | `GET /staff/conversations`, `GET /staff/conversations/:id` | Chưa triển khai |
| `assign` | `PUT /staff/conversations/:id/assignee` | Chưa triển khai |
| `sendTeamReply` | `POST /staff/conversations/:id/replies` | Chưa triển khai |
| `askForMoreInfo` | `POST /staff/conversations/:id/info-requests` | Chưa triển khai |
| `escalateToEcomdy`, `sendBackToPartner` | `POST /staff/conversations/:id/escalations`, `/send-backs` | Chưa triển khai |
| `addInternalNote` | `POST /staff/conversations/:id/notes` | Chưa triển khai |
| `listInternalNotes` | Không có GET notes được công bố | Chưa có contract/implementation |
| `listTeam`, `listAgents` | `GET /admin/team` (agents không có route riêng) | Chưa triển khai |
| `listPartners`, `listProducts` | `GET /admin/partners`, `GET /public/products` | Chưa triển khai |
| `listReplyTimeTargets`, `updateReplyTimeTarget` | `GET/PUT /admin/reply-time-targets` | Chưa triển khai |
| `listSavedReplies`, `createSavedReply`, `updateSavedReply`, `deleteSavedReply` | CRUD `/staff/saved-replies` | Chưa triển khai |
| `listBotAnswers`, `createBotAnswer`, `updateBotAnswer`, `deleteBotAnswer` | CRUD `/staff/bot-answers` | Chưa triển khai |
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
