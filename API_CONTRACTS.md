# API_CONTRACTS.md — Quy ước API

Áp dụng cho `apps/api` và mọi client (`admin-web`, `customer-web`). Nguồn sự thật về hình dạng dữ liệu là **Zod schema trong `packages/contracts`**; tài liệu này quy định cách dùng. Quy tắc nghiệp vụ ở `ARCHITECTURE.md`, quy tắc code ở `CLAUDE.md`.

> Trạng thái: đã duyệt cùng Bước 2; skeleton đã có `/health`, `/ready`, CORS, envelope lỗi. Danh sách endpoint ở §9 là bề mặt *dự kiến* để thống nhất tên gọi, chưa phải bản cuối.

## 1. Cơ sở

- Base path: `/api/v1`. JSON UTF-8, `Content-Type: application/json` cho mọi request có body (trừ webhook đọc body thô).
- Tên field JSON: `camelCase`. Id: chuỗi hex (ObjectId). Thời gian: ISO 8601 UTC (`2026-12-22T09:30:00.000Z`). Enum: `UPPER_SNAKE_CASE`.
- Tên đường dẫn: `kebab-case`, danh từ số nhiều. Hành động không thuộc CRUD là *tài nguyên con* tạo bằng `POST` (ví dụ `POST /staff/conversations/:id/escalations`), không dùng động từ trong URL.
- Mỗi response có `X-Request-Id`. Client có thể gửi `X-Request-Id` (chỉ chấp nhận chuỗi 8–64 ký tự `[A-Za-z0-9-]`); nếu không, server sinh mới.

## 2. Nhóm route và xác thực

| Nhóm | Tiền tố | Xác thực | Ghi chú |
|---|---|---|---|
| auth | `/auth/*` | Tùy endpoint | Đăng nhập Lark, `me`, đăng xuất |
| public | `/public/*` | Không, hoặc cookie chat `__Host-ecomdy_chat` | Help Center và chat khách (INV-2) |
| staff | `/staff/*` | Cookie phiên admin | Công việc hằng ngày của agent (scope theo principal) |
| admin | `/admin/*` | Cookie phiên admin + `role=ADMIN` (và `side` nếu cần) | Cấu hình, team, partner |
| webhooks | `/webhooks/<provider>` | Chữ ký của provider | Không cookie, không CORS |
| ops | `/health`, `/ready` | Không | Không bọc envelope |

Mọi route phải thuộc đúng một nhóm. Cookie của nhóm này **không được chấp nhận** ở nhóm kia.

## 3. Response

**Thành công** — bọc trong `data`:

```json
{ "data": { "id": "665f...", "status": "WAITING_FOR_TEAM" } }
```

Danh sách thêm `meta`:

```json
{ "data": [ ... ], "meta": { "nextCursor": "eyJ...", "hasMore": true } }
```

Mã trạng thái: `200` đọc/cập nhật; `201` tạo (kèm `Location`); `202` chấp nhận xử lý bất đồng bộ; `204` không có nội dung (không có body, không bọc envelope).

**Phân trang**: chỉ dùng cursor. Query `?limit=` (mặc định 25, tối đa 100) và `?cursor=`. Cursor là chuỗi không trong suốt; client không được phân tích. Sắp xếp ổn định theo `(sortKey, _id)`.

**Lọc và sắp xếp**: tham số tường minh (`?status=WAITING_FOR_TEAM&assignee=me`), không cho phép truyền biểu thức Mongo. Giá trị lạ bị từ chối `VALIDATION_FAILED`.

## 4. Lỗi

```json
{
  "error": {
    "code": "CONVERSATION_NOT_FOUND",
    "message": "Conversation not found.",
    "requestId": "7c1f2e0a-…",
    "details": [ { "path": ["text"], "code": "too_small", "message": "…" } ]
  }
}
```

- `code`: `UPPER_SNAKE_CASE`, **ổn định** (client được phép rẽ nhánh theo nó), khai báo trong `contracts/errors`. `message` dành cho người đọc/log, **có thể đổi** và không được dùng để rẽ nhánh. `details` chỉ có ở lỗi validate.
- Không đưa stack trace, tên collection, truy vấn hay thông tin nội bộ vào response.

| HTTP | Khi nào | Mã lỗi tiêu biểu |
|---|---|---|
| 400 | Body không phải JSON hợp lệ, header sai | `BAD_REQUEST` |
| 401 | Chưa/không còn xác thực | `UNAUTHENTICATED`, `SESSION_EXPIRED` |
| 403 | Đã xác thực nhưng không được phép (kể cả sai scope partner) | `FORBIDDEN`, `CSRF_REJECTED` |
| 404 | Không tồn tại **hoặc không thuộc scope của bạn** | `<RESOURCE>_NOT_FOUND` |
| 409 | Xung đột trạng thái | `INVALID_STATE_TRANSITION`, `CONFLICT` |
| 410 | Đã hết hạn dùng một lần | `CHALLENGE_EXPIRED` |
| 413 | Body quá lớn | `PAYLOAD_TOO_LARGE` |
| 415 | Sai `Content-Type` | `UNSUPPORTED_MEDIA_TYPE` |
| 422 | Dữ liệu không hợp lệ | `VALIDATION_FAILED` |
| 429 | Vượt giới hạn tốc độ | `RATE_LIMITED` (kèm `Retry-After`) |
| 5xx | Lỗi hệ thống | `INTERNAL_ERROR`, `UPSTREAM_UNAVAILABLE` |

Quy tắc 404 và 403: với tài nguyên thuộc partner khác, trả `404` (không để lộ sự tồn tại). `403` dùng khi người gọi biết tài nguyên là của mình nhưng thiếu quyền hành động.

## 5. Idempotency và đồng thời

- `POST` tạo tài nguyên từ phía khách (`/public/conversations`, `/public/conversations/:id/messages`) **bắt buộc** header `Idempotency-Key` (UUID). Server lưu `(scope, key) → vân tay request + kết quả` 24 giờ trong Redis. Cùng key và cùng nội dung: trả lại kết quả đã lưu. Cùng key khác nội dung: `409 IDEMPOTENCY_KEY_REUSED`.
- Các `POST` khác chấp nhận `Idempotency-Key` tùy chọn.
- Cập nhật có thể xung đột dùng `If-Match: "<version>"`/trường `version`; sai phiên bản thì `409 CONFLICT`. Chuyển trạng thái nghiệp vụ không cần `If-Match` mà dựa vào kiểm tra trạng thái nguồn (INV-6): trạng thái không hợp lệ thì `409 INVALID_STATE_TRANSITION`.
- Webhook dùng cơ chế riêng (INV-8), không dùng `Idempotency-Key`.

## 6. Cookie, CORS, CSRF

### 6.1 Cookie

| Cookie | Dùng cho | Thuộc tính | Hạn |
|---|---|---|---|
| `__Host-ecomdy_session` | Phiên admin | `HttpOnly; Secure; SameSite=Lax; Path=/`, không `Domain` | idle 12h / tuyệt đối 7 ngày |
| `__Host-ecomdy_login` | Gắn challenge Lark với trình duyệt | như trên | 5 phút |
| `__Host-ecomdy_chat` | Phiên khách (chat) | như trên | 30 ngày, gia hạn khi dùng |

- Cookie được đặt bởi host `api.example.com` và là *host-only*, nên chỉ trình duyệt gửi lại cho đúng host đó. Hai web (cùng domain cha, "same-site") gọi cross-origin với `credentials: "include"`; `SameSite=Lax` cho phép vì cùng site.
- Giá trị cookie là chuỗi ngẫu nhiên 256 bit (opaque). Không đưa JWT hay dữ liệu người dùng vào cookie.
- Đăng xuất: xóa key phiên ở Redis rồi `Set-Cookie` hết hạn. Đổi quyền hay vô hiệu hóa agent thì thu hồi toàn bộ phiên của agent đó.
- Phát triển cục bộ: tiền tố `__Host-` yêu cầu `Secure`. Chrome/Firefox chấp nhận `Secure` trên `http://localhost`; Safari thì không. Cấu hình `COOKIE_PREFIX` (mặc định `__Host-`) cho phép bỏ tiền tố ở dev; **không** được bỏ ở `staging`/`production`.
- Preview của web dùng `rewrites` `/api/*` → API staging; cookie khi đó thuộc host của preview. Client luôn dùng đường dẫn tương đối `/api/v1/...` trong Preview và URL tuyệt đối từ `NEXT_PUBLIC_API_URL` ở production.

### 6.5 Rà soát cookie `__Host-` khi cross-origin và qua proxy

Kết quả rà soát theo từng kịch bản (theo yêu cầu duyệt Bước 3):

| Kịch bản | Kết luận | Điều kiện / hành động |
|---|---|---|
| Production: `admin.example.com` → `api.example.com`, `fetch` có `credentials: "include"` | **Dùng được.** Hai host cùng *site* (`example.com`), nên `Set-Cookie` từ API được chấp nhận và cookie `SameSite=Lax` vẫn được gửi kèm. `__Host-` hợp lệ vì cookie host-only (không `Domain`), `Secure`, `Path=/`, do host HTTPS đặt | API trả `Access-Control-Allow-Credentials: true` với **origin cụ thể** (không `*`) và `Vary: Origin`. Cả ba domain phải cùng domain đăng ký (eTLD+1) |
| Domain khác site (ví dụ `*.vercel.app`, nằm trong Public Suffix List nên mỗi project là một site riêng) gọi thẳng API | **Không dùng được** với `Lax`: cookie không được gửi trong request cross-site | Không dùng `SameSite=None` (cookie bên thứ ba bị trình duyệt chặn dần). Dùng rewrites cùng origin (dòng dưới) |
| Vercel **Preview** qua `rewrites` `/api/*` → API staging | **Dùng được.** Với trình duyệt đây là request cùng origin; cookie do API đặt trở thành host-only của host preview, hợp lệ với `__Host-` | (1) `Origin` lúc này là URL preview, nên allowlist của API **staging** phải chứa mẫu preview có wildcard một nhãn, ví dụ `https://admin-web-git-*-<team>.vercel.app`; wildcard **bị cấm ở production** (`compileOriginAllowlist`). (2) Đặt `TRUST_PROXY_HOPS` đúng số proxy để lấy IP khách cho rate limit. (3) **SSE qua rewrite không đáng tin** (giới hạn thời gian/bộ đệm): ở Preview client phải chuyển sang polling `GET …/messages?after=` khi `EventSource` lỗi |
| Reverse proxy/CDN dừng TLS trước API (Railway, Cloudflare…) | **Dùng được** nếu cấu hình đúng | `Secure` đặt tường minh nên không phụ thuộc `req.secure`; vẫn đặt `TRUST_PROXY_HOPS` cho IP. Không cache response có `Set-Cookie`; `Cache-Control: no-store` cho `/auth/*` và SSE; tắt đệm SSE |
| Phát triển cục bộ (`http://localhost:*`) | `localhost` là cùng site bất kể cổng nên chạy được. Cookie `Secure`/`__Host-` bị Safari từ chối trên HTTP | `COOKIE_PREFIX=` (rỗng) và `COOKIE_SECURE=false` **chỉ ở `local`**; env validation bắt buộc `__Host-` + `Secure` ở staging/production (`assertCookiePolicy`) |
| **Partner dùng domain riêng cho `customer-web` (Q4)**, ví dụ `help.partner.com` gọi `api.ecomdy.com` | **Không dùng được trực tiếp** (cross-site) | Bắt buộc proxy cùng origin: `help.partner.com/api/*` → API (rewrites hoặc reverse proxy), tuyệt đối không dùng `SameSite=None`. Cần chốt Q4 trước khi làm white-label theo domain |

Hệ quả thiết kế: `admin-web` không SSR dữ liệu có xác thực (cookie không tới server của web); `customer-web` chỉ SSR nội dung công khai, không cookie.

### 6.2 CORS (chỉ áp dụng cho nhóm auth/public/staff/admin)

- Allowlist nguồn gốc theo môi trường (cấu hình, không `*`): `https://admin.example.com`, `https://help.example.com` (và `https://*.<partner-domain>` nếu Q4 chốt dùng domain riêng, khai báo tường minh).
- `Access-Control-Allow-Credentials: true`, `Access-Control-Allow-Headers: Content-Type, Idempotency-Key, X-Requested-With, X-Request-Id`, `Access-Control-Expose-Headers: X-Request-Id, Retry-After`. `Vary: Origin`.
- Không bật CORS cho `/webhooks/*`.

### 6.3 CSRF

`SameSite=Lax` **không đủ** vì các subdomain cùng site. Mọi request thay đổi dữ liệu (`POST/PUT/PATCH/DELETE`) dùng cookie phải thỏa **cả ba**:
1. Header `Origin` nằm trong allowlist (thiếu `Origin` thì xét `Referer`; vẫn thiếu thì từ chối).
2. Header `X-Requested-With: ecomdy` (buộc trình duyệt gửi preflight cho request khác origin).
3. `Content-Type: application/json`.

Không thỏa thì `403 CSRF_REJECTED`. `GET` không được có tác dụng phụ.

### 6.4 Rate limit

Có ở `/auth/*` (theo IP, email, challenge), `/public/*` (theo IP và phiên) và `/webhooks/*` (theo provider, ngưỡng cao). Phản hồi `429` kèm `Retry-After`; có thể kèm `RateLimit-Limit/Remaining/Reset`.

## 7. Thời gian thực (SSE)

- Endpoint: `GET /public/conversations/:id/events` (khách) và `GET /staff/events` (inbox). `Content-Type: text/event-stream`; client dùng `EventSource(url, { withCredentials: true })`.
- Định dạng: `event: <tên>`, `id: <eventId>`, `data: <JSON>`. Tên sự kiện: `message.created`, `conversation.updated`, `ping` (mỗi 25 giây để giữ kết nối qua proxy). Payload tối thiểu (id, loại, trạng thái); client lấy chi tiết bằng GET nếu cần.
- **Không bảo đảm giao đủ**: khi kết nối lại client phải gọi `GET …/messages?after=<id>` để bù. Server đóng kết nối khi phiên hết hạn.
- Proxy/CDN phía trước API không được đệm response SSE (`X-Accel-Buffering: no`, `Cache-Control: no-store`).

## 8. Đặt phiên bản và thay đổi contract

- Chỉ thay đổi **tương thích ngược** trong `v1`: thêm field tùy chọn, thêm endpoint, thêm giá trị enum (client phải chịu được giá trị lạ). Đổi nghĩa, xóa, đổi kiểu = `v2` hoặc migration expand/contract có thời gian chuyển tiếp ghi trong ADR.
- Quy trình một thay đổi: (1) sửa Zod trong `contracts` → (2) cập nhật API và test → (3) cập nhật web → (4) cập nhật tài liệu này. PR contract tách riêng hoặc là commit đầu của PR. Thay đổi phá vỡ cần phê duyệt (xem `CLAUDE.md` §8).
- Phát hành theo thứ tự API trước, web sau.
- API validate request bằng Zod; ở môi trường dev/test validate cả response. Client parse mọi response bằng Zod trong `src/lib/api-client.ts` và coi lỗi parse là lỗi hợp đồng (báo cáo, không nuốt).
- Không có OpenAPI viết tay riêng. Nếu cần tài liệu tương tác, sinh từ Zod (quyết định ở ADR sau).

## 9. Bề mặt endpoint dự kiến

`P` = public · `S` = staff · `A` = admin. Chỉ liệt kê để thống nhất tên; tham số chi tiết do contract quy định.

**auth**
- `POST /auth/lark/challenges` → `202` `{ challengeId, matchCode, expiresAt, status: "PENDING" }` + cookie `__Host-ecomdy_login`. Cùng hình dạng dù email có tồn tại hay không.
- `GET /auth/lark/challenges/:id` → `{ status }` (cần cookie `login`). Trạng thái: `PENDING | APPROVED | REJECTED | EXPIRED | CONSUMED`.
- `POST /auth/lark/challenges/:id/complete` → `204` + cookie phiên. Chỉ thành công khi `APPROVED` và đúng cookie `login`; còn lại `409 INVALID_STATE_TRANSITION` hoặc `410 CHALLENGE_EXPIRED`.
- `GET /auth/me` → principal đã xác thực. `POST /auth/logout` → `204`.

**webhooks**
- `POST /webhooks/lark` → `200` nhanh (body thô, chữ ký). Không bao giờ tạo session.

**public (Help Center)**
- `GET /public/help/services`, `GET /public/help/services/:slug`
- `GET /public/help/articles?serviceSlug=&q=&cursor=`, `GET /public/help/articles/:slug`
- `POST /public/help/articles/:slug/feedback` → `204`
- `GET /public/partners/:slug` (branding) · `GET /public/products`

**public (chat, INV-2)**
- `POST /public/conversations` (bắt buộc `Idempotency-Key`) → `201` + cookie chat
- `GET /public/conversations` (của phiên hiện tại) · `GET /public/conversations/:id`
- `GET /public/conversations/:id/messages?after=` · `POST /public/conversations/:id/messages` (bắt buộc `Idempotency-Key`)
- `POST /public/conversations/:id/solved` · `POST /public/conversations/:id/rating`
- `GET /public/conversations/:id/events` (SSE)
- `POST /public/chatbot/ask`
- Chi tiết hội thoại `/public/chat/conversations*`: `waitingForTeam` (boolean) ở summary và detail; mỗi message có thể có `articles[]` (`id`, `slug`, `title`), lưu cùng tin nhắn.

**staff**
- `GET /staff/conversations?status=&assignee=&handledBy=&q=` · `GET /staff/conversations/:id`
- `POST /staff/conversations/:id/replies` · `POST …/info-requests` · `POST …/notes`
- `PUT /staff/conversations/:id/assignee`
- `POST /staff/conversations/:id/escalations` (partner → Ecomdy) · `POST /staff/conversations/:id/send-backs` (Ecomdy → partner)
- `GET/POST /staff/saved-replies` · `PUT/DELETE /staff/saved-replies/:id` · `GET/POST /staff/bot-answers` · `PUT/DELETE /staff/bot-answers/:id`
- `GET/POST /staff/urgency-rules` · `PUT/DELETE /staff/urgency-rules/:id` · `GET/PUT /staff/team-settings`
- `GET /staff/analytics/overview`
- `GET /staff/events` (SSE inbox)

**admin**
- `GET /admin/team` · `POST /admin/team/invitations` · `PATCH /admin/team/:id`
- `GET /admin/partners` · `POST /admin/partners` (chỉ `side=ECOMDY`)
- `PUT /admin/help/articles/:slug` (chỉ `side=ECOMDY`)

## 10. Checklist cho người thêm endpoint

Nhóm route đúng · Zod request/response trong `contracts` · quyền khai báo qua `can()` · scope lấy từ principal · `404` cho tài nguyên ngoài scope · mã lỗi mới đã thêm vào `contracts/errors` · idempotency nếu là `POST` tạo mới từ khách · rate limit nếu là `public` · test phân quyền chéo partner · cập nhật mục §9.
