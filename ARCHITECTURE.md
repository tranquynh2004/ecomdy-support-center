# ARCHITECTURE.md — Ecomdy Support Center

Tài liệu mô tả **cái gì được xây và vì sao**. Quy tắc bắt buộc nằm ở `CLAUDE.md`; quy ước HTTP nằm ở `API_CONTRACTS.md`.

> Trạng thái: **đã duyệt, đã dựng skeleton (Bước 3)**. Phần nào còn chờ xác nhận được đánh dấu ⏳.

## 0. Quyết định đã chốt và việc còn chờ

✅ = đã được duyệt. ⏳ = tạm chốt ở mức rule, **phải xác nhận lại với leader** trước khi dựa vào; nếu đổi, phần ghi ở cột cuối phải viết lại.

| Mã | Nội dung | Mặc định trong tài liệu | Ảnh hưởng nếu đổi |
|---|---|---|---|
| D1 ✅ | Nơi đặt nghiệp vụ dùng chung giữa `api` và `worker` | `packages/core` | — |
| D2 ✅ | Framework `apps/api` và nơi chạy container | **NestJS**. Host tạm: **Railway hoặc VPS** (chưa chọn hẳn; adapter triển khai chưa viết, xem `docs/DEPLOYMENT.md`) | Đổi host: chỉ ảnh hưởng workflow deploy |
| D5 ✅ | Lark app | **Chưa có app**. Giữ interface `LarkApprovalPort` + cơ chế anti-replay (xem §6.2); adapter thật làm khi có app | Cần app id/secret, quyền gửi tin, định nghĩa approval |
| D6 ✅ | Driver MongoDB | Driver chính thức `mongodb` + Zod (không Mongoose, không Prisma) | — |
| D7 ✅ | Lưu session admin | Redis (opaque session id, thu hồi được) | — |
| Q1 ⏳ | Ai duyệt đăng nhập Lark | **Admin/Lead nội bộ (Ecomdy) duyệt**, không tự duyệt (§6.2) | Đổi người duyệt: sửa §6.2 và test INV-1 |
| Q3 ⏳ | Ai quyết định appeal | **Bên đặt block** (partner hoặc Ecomdy) quyết định | Đổi: sửa bảng §6.1 và module `appeals` |
| Đường dẫn ✅ | Tiền tố URL admin | Bỏ `/admin`, khu vực Ecomdy dưới `/ecomdy/*` | — |

Đã chốt từ trước: MongoDB thay PostgreSQL; D3 (api/worker chỉ có `staging` và `production`, web có Preview theo PR); D4 (ba domain cùng domain cha, `SameSite=Lax`, Preview dùng rewrites `/api/*`). Đã rà soát cookie `__Host-` khi cross-origin/proxy: xem `API_CONTRACTS.md` §6.5 (có một phát hiện ảnh hưởng Q4).

## 1. Nguyên tắc

1. **Modular monolith**: một codebase, nhiều module có ranh giới cứng, hai runtime (`api`, `worker`).
2. **Web là giao diện mỏng**: không chạm hạ tầng (INV-4).
3. **An toàn là mặc định**: từ chối mặc định, scope partner bắt buộc, kiểm tra chữ ký, ghi audit.
4. **Đúng đắn do MongoDB bảo đảm, Redis chỉ tăng tốc** (INV-6).
5. **Giao nhận ít nhất một lần + consumer idempotent** thay vì hứa "đúng một lần".
6. **Contract-first**: Zod trong `packages/contracts` là nguồn sự thật cho API.

## 2. Bối cảnh hệ thống

```mermaid
flowchart LR
  C[Khách hàng] --> CW[customer-web]
  S[Staff / Partner] --> AW[admin-web]
  CW -->|REST + SSE, cookie khách| API[apps/api]
  AW -->|REST + SSE, cookie admin| API
  LARK[Lark] -->|webhook callback| API
  LARK <-->|approval, tin nhắn| API
  API --> M[(MongoDB)]
  API --> R[(Redis)]
  W[apps/worker] --> M
  W --> R
  W --> AI[Nhà cung cấp AI]
  W --> N[Email / Lark thông báo]
```

## 3. Triển khai và môi trường

| Thành phần | Chạy ở | Môi trường | Kích hoạt triển khai |
|---|---|---|---|
| `admin-web` | Vercel (project riêng) | `preview` (mỗi PR), `production` | Vercel Git integration; Ignored Build Step (`turbo-ignore admin-web`) |
| `customer-web` | Vercel (project riêng) | `preview`, `production` | như trên (`turbo-ignore customer-web`) |
| `api` | Container (Railway hoặc VPS, tạm) | `staging`, `production` | GitHub Actions: build image, deploy; `production` cần duyệt |
| `worker` | Container | `staging`, `production` | như `api` |
| MongoDB | Dịch vụ replica set (khuyến nghị Atlas) | mỗi môi trường một cluster/database riêng | Migration chạy trước khi `api`/`worker` khởi động |
| Redis | Dịch vụ quản lý, `maxmemory-policy noeviction` (BullMQ yêu cầu) | mỗi môi trường một instance | — |

- Preview của web trỏ vào API `staging`, đi qua `rewrites` `/api/*` (cookie thành first-party trên host preview, không cần CORS).
- Production: `help.example.com`, `admin.example.com`, `api.example.com` (cùng domain cha), gọi trực tiếp, CORS allowlist, `credentials: "include"`.
- Thứ tự phát hành: **API trước (tương thích ngược), web sau**. Thay đổi contract theo kiểu mở rộng/thu hẹp (expand/contract), không bao giờ đổi nghĩa field đang dùng.
- Trạng thái deploy được đồng bộ lên GitHub Deployments: Vercel tự tạo cho hai web; `api`/`worker` do workflow tạo deployment và cập nhật status. GitHub Environments: `admin-web-preview|production`, `customer-web-preview|production`, `api-staging|production`, `worker-staging|production`, mỗi cái có secret riêng. Hướng dẫn chi tiết ở `docs/DEPLOYMENT.md` (tạo ở Bước 3).

## 4. Phân lớp và package

```
apps/api, apps/worker      (vỏ: HTTP / job, composition root)
          │
     packages/core         (nghiệp vụ: modules/<tên>/{domain,application,infrastructure})
        │      │
 packages/database   packages/redis      packages/contracts   packages/config
```

- `core` chứa từng module nghiệp vụ. Một module có `domain/` (quy tắc, state machine, không phụ thuộc hạ tầng), `application/` (use case), `infrastructure/` (repository dùng collection từ `database`, adapter Redis/Lark), và `index.ts` (cổng công khai duy nhất).
- `apps/api` và `apps/worker` chỉ dựng đối tượng (`src/bootstrap/`), rồi gọi use case của `core`. Điều này bảo đảm **một quy tắc nghiệp vụ chỉ tồn tại một nơi**, dù được kích hoạt từ HTTP hay từ job.
- Giao tiếp giữa module: (1) gọi service mà module kia export, hoặc (2) event qua outbox. Không đọc collection của nhau.

## 5. Danh mục module và quyền sở hữu collection

| Module (`core/src/modules`) | Collection sở hữu | Ghi chú |
|---|---|---|
| `identity` | `agents`, `login_challenges` | Lark login, session (Redis), RBAC, `can()` |
| `partners` | `partners`, `partner_products` | white-label, `autoEscalate` |
| `catalog` | `products` | |
| `help-center` | `help_services`, `articles`, `article_feedback` | nội dung công khai |
| `conversations` | `customers`, `customer_sessions`, `conversations`, `messages`, `internal_notes` | `messages` tách collection (không nhúng, vì tăng không giới hạn) |
| `escalations` | `escalations` | lịch sử escalate/send-back |
| `sla` | `reply_time_targets` | tính hạn trả lời |
| `appeals` | `account_blocks`, `appeals` | |
| `chatbot` | `bot_answers`, `most_asked_items`, `urgency_rules` | |
| `team-settings` | `team_settings` | cấu hình scope-team: reply time, escalation, chatbot |
| `saved-replies` | `saved_replies` | |
| `webhooks` | `webhook_events` | inbox chống trùng |
| `outbox` | `outbox_events` | |
| `ai-agent` | `agent_runs` | |
| `notifications` | `notifications` | trạng thái gửi |
| `audit` | `audit_logs` | chỉ thêm, không sửa/xóa |
| `analytics` | read-model dựng từ event | không `$lookup` xuyên module |

Quy tắc dữ liệu:
- **Scope**: collection có tính partner mang `partnerId` (`null` = thuộc Ecomdy). Repository nhận `Scope` bắt buộc và luôn chèn điều kiện; không có `findById` trần cho dữ liệu partner. Đây thay thế cho Row-Level Security của SQL mà MongoDB không có, nên **test phân quyền chéo partner là bắt buộc** cho mọi repository có scope. Index của collection có scope bắt đầu bằng `partnerId`.
- **Document ≠ DTO**: schema document nằm trong `packages/database`, DTO trong `contracts`; `core` map giữa hai bên.
- **Transaction**: MongoDB chạy replica set (kể cả local: single-node replica set trong `docker-compose.yml`). Chỉ dùng transaction để ghi dữ liệu + outbox (INV-7).
- **Migration**: `packages/database/migrations/<yyyymmddhhmm>_<tên>.ts`, ghi vào collection `_migrations`, có khóa để chỉ một runner chạy, idempotent, tiến lên (forward-only). Index được tạo/sửa **chỉ** qua migration, danh sách khai báo nằm ở `modules/<module>/indexes.ts`.

Các index chính (không đầy đủ, mỗi PR thêm index cho query mới):

| Collection | Index | Mục đích |
|---|---|---|
| `agents` | unique `{email}`; unique sparse `{larkOpenId}`; `{partnerId, status}` | đăng nhập, danh sách team |
| `login_challenges` | `{agentId, status, createdAt:-1}`; TTL `{expiresAt}` (`expireAfterSeconds` = khoảng đệm) | giới hạn số challenge, dọn dẹp |
| `conversations` | `{partnerId, handledBy, status, updatedAt:-1}`; partial `{status, replyDueAt}` với `status=WAITING_FOR_TEAM`; `{customerId, createdAt:-1}` | inbox, quét SLA |
| `messages` | `{conversationId, createdAt, _id}` | đọc hội thoại, phân trang |
| `webhook_events` | **unique `{provider, eventId}`**; `{status, receivedAt}`; TTL `{receivedAt}` | chống trùng, theo dõi |
| `outbox_events` | `{status, availableAt}`; `{status, leaseExpiresAt}`; unique sparse `{dedupeKey}`; TTL `{publishedAt}` | claim, thu hồi lease, dọn dẹp |
| `agent_runs` | unique `{idempotencyKey}`; `{conversationId, startedAt:-1}` | chống chạy trùng |
| `audit_logs` | `{entity.type, entity.id, at:-1}`; `{actor.id, at:-1}` | truy vết |

## 6. Xác thực và phân quyền Admin

### 6.1 Mô hình principal và quyền

```
StaffPrincipal = { type: "STAFF", agentId, side: "ECOMDY" | "PARTNER", role: "ADMIN" | "AGENT", partnerId | null }
AiAgentPrincipal = { type: "AI_AGENT", runId, scope: { partnerId | null }, allowedTools: [...] }
```

Quyền ở mức nghiệp vụ (mặc định từ chối; chi tiết cuối cùng nằm trong `can()`):

| Hành động | Agent partner | Admin partner | Agent Ecomdy | Admin Ecomdy |
|---|---|---|---|---|
| Xem/trả lời request của partner mình | ✔ | ✔ | chỉ khi đã escalate | chỉ khi đã escalate |
| Xem/trả lời request khách trực tiếp Ecomdy | ✘ | ✘ | ✔ | ✔ |
| Escalate lên Ecomdy | ✔ | ✔ | ✘ | ✘ |
| Send-back về partner | ✘ | ✘ | ✔ | ✔ |
| Quản lý thư viện (saved replies, bot answers) trong scope | ✔ | ✔ | ✔ | ✔ |
| Quản lý team, rule, thời gian trả lời trong scope | ✘ | ✔ | ✘ | ✔ |
| Tạo partner, sản phẩm, nội dung Help Center | ✘ | ✘ | ✘ | ✔ |
| Quyết định appeal ⏳ | theo **bên đặt block**: block do partner đặt thì Admin partner đó quyết định; block do Ecomdy đặt thì Ecomdy quyết định | | | |

### 6.2 Luồng đăng nhập Lark (INV-1)

Trạng thái của `login_challenges`:

```mermaid
stateDiagram-v2
  [*] --> PENDING: POST challenges
  PENDING --> APPROVED: Lark callback (đã xác thực)
  PENDING --> REJECTED: Lark callback (từ chối)
  PENDING --> EXPIRED: quá hạn
  APPROVED --> CONSUMED: browser gọi complete
  APPROVED --> EXPIRED: không complete kịp
  CONSUMED --> [*]
  REJECTED --> [*]
  EXPIRED --> [*]
```

```mermaid
sequenceDiagram
  participant B as Trình duyệt (admin-web)
  participant A as apps/api
  participant L as Lark
  participant P as Người duyệt trong Lark
  B->>A: POST /auth/lark/challenges (email)
  A->>A: tạo challenge PENDING, sinh browserSecret, matchCode
  A-->>B: 202 challengeId, matchCode, Set-Cookie login-challenge (HttpOnly)
  A->>L: tạo approval/thẻ gửi người duyệt (kèm IP, thiết bị, matchCode)
  B->>A: GET /auth/lark/challenges/:id (poll hoặc SSE)
  A-->>B: status PENDING
  P->>L: đối chiếu matchCode rồi bấm Duyệt
  L->>A: POST /webhooks/lark (có chữ ký)
  A->>A: xác thực, chống trùng, đặt challenge APPROVED
  B->>A: GET /auth/lark/challenges/:id
  A-->>B: status APPROVED
  B->>A: POST /auth/lark/challenges/:id/complete (cookie browserSecret)
  A->>A: APPROVED sang CONSUMED (nguyên tử), tạo session
  A-->>B: 204 Set-Cookie session (HttpOnly Secure Lax)
```

Kiểm soát an ninh bắt buộc:
1. **Callback không tạo session.** Chỉ đổi trạng thái challenge (INV-1).
2. **Gắn challenge với trình duyệt đã tạo nó.** `browserSecret` ngẫu nhiên 256 bit; chỉ lưu hash trong DB; gửi cho trình duyệt qua cookie `__Host-ecomdy_login` (HttpOnly). `GET status` và `complete` đều đòi cookie này. Người khác có `challengeId` hay thậm chí đã duyệt cũng không lấy được session.
3. **`complete` dùng cập nhật nguyên tử** `findOneAndUpdate({_id, status: "APPROVED", expiresAt > now, browserSecretHash}, {status: "CONSUMED"})`; chỉ một lần dùng được.
4. **Chống "phê duyệt mệt mỏi"**: hiển thị `matchCode` (2 chữ số) cả ở trình duyệt lẫn trong thẻ Lark cùng IP/thiết bị/thời điểm; người duyệt phải đối chiếu.
5. **Chống dò email**: `POST challenges` trả cùng hình dạng dù email có tồn tại hay không (challenge của email không tồn tại không bao giờ được duyệt). Rate limit theo IP, email và challenge.
6. **Thời hạn**: challenge sống 5 phút; sau khi `APPROVED` còn 2 phút để `complete`.
7. **Callback Lark và chống phát lại (anti-replay)**: (i) xác thực chữ ký/token theo tài liệu Lark hiện hành (agent phải đọc tài liệu chính thức, không suy đoán); (ii) `occurredAt` phải nằm trong cửa sổ ±5 phút so với giờ server; (iii) `eventId` unique trong `webhook_events` (§9), trùng thì bỏ qua; (iv) `externalRef ↔ challengeId` phải khớp, và chuyển `PENDING → APPROVED` bằng cập nhật có điều kiện nên một challenge chỉ duyệt được một lần; (v) callback đến sau khi challenge `EXPIRED`/`REJECTED`/`CONSUMED` bị bỏ qua (vẫn trả 200); (vi) người duyệt phải đạt điều kiện Q1.
8. Ghi `audit_logs` cho mỗi chuyển trạng thái (kèm IP, user agent đã chuẩn hóa).

**Người duyệt (Q1 ⏳ chờ leader xác nhận):** do **Admin/Lead nội bộ của Ecomdy** duyệt, nhân viên **không tự duyệt** đăng nhập của mình. Tập người duyệt = agent `side=ECOMDY`, `role=ADMIN`, `ACTIVE`, có `larkOpenId` (tạm coi "Lead" = `ADMIN`; nếu cần vai trò riêng thì thêm cờ `canApproveLogin`, việc này cần phê duyệt). Quy tắc: (a) `approverId ≠ agentId` luôn đúng; (b) callback chỉ được nhận khi người duyệt thuộc tập trên **tại thời điểm duyệt**; (c) ghi `approverId` vào challenge và `audit_logs`; (d) không có người duyệt khả dụng thì challenge nằm ở `PENDING` đến khi hết hạn, không hạ quy tắc; (e) áp dụng cho cả nhân viên partner (do Ecomdy duyệt). **Lỗ hổng cần quyết định (Q8):** tài khoản Admin Ecomdy đầu tiên không có ai duyệt, cần quy trình bootstrap/break-glass ngoài luồng (ví dụ lệnh vận hành `create-admin` có kiểm soát, ghi audit).

**Interface cho Lark (D5):** `core/identity` định nghĩa `LarkApprovalPort { createApproval(challenge, approvers, context): Promise<{ externalRef }>; verifyCallback(rawBody, headers): VerifiedApproval | Rejected }` với `VerifiedApproval = { eventId, externalRef, approverOpenId, decision, occurredAt }`. Adapter `lark` (thật) viết khi có Lark app; adapter `local-dev` (tự duyệt giả lập) chỉ được bật khi `APP_ENV=local` và env validation phải từ chối nó ở `staging`/`production`.

### 6.3 Session

- Cookie `__Host-ecomdy_session` (opaque id 256 bit; `HttpOnly; Secure; SameSite=Lax; Path=/`, **không** đặt `Domain`, nên chỉ thuộc host `api.example.com`). Redis giữ `session:<sha256(id)>` → principal, `createdAt`, `lastSeenAt`, ngữ cảnh thiết bị.
- Hết hạn: nhàn rỗi 12 giờ, tuyệt đối 7 ngày (giá trị mặc định, Q2). Đăng xuất hoặc đổi quyền thì xóa key. Có chỉ mục `agent-sessions:<agentId>` để thu hồi toàn bộ phiên.
- Mọi request có cookie: kiểm Origin nằm trong allowlist và header `X-Requested-With: ecomdy` (xem `API_CONTRACTS.md` §6). Lý do: subdomain anh em cùng "site", `SameSite=Lax` **không** chống được CSRF từ subdomain khác.

### 6.4 Phân quyền ở API

Guard toàn cục chặn mọi route không khai báo nhóm. Trình tự: nhận diện principal → `can(principal, action, resource)` → validate → use case. Mọi truy vấn dữ liệu có scope nhận `Scope` từ principal, không từ input của client.

### 6.5 Quy tắc render của `admin-web`

Cookie phiên là host-only của `api.example.com`, nên Server Component của `admin-web` không thấy nó ở production. Quy tắc: **admin-web chỉ fetch dữ liệu có xác thực từ trình duyệt** (client-side, `credentials: "include"`, TanStack Query), kể cả ở Preview (dù rewrites cho phép SSR), để hành vi giống nhau ở mọi môi trường. Vỏ trang kiểm tra `/auth/me` trước khi hiển thị. `customer-web` vẫn SSR/ISR nội dung công khai bằng gọi server-to-server tới `/public/help/*` (không cookie).

## 7. Luồng chat Help Center (INV-2)

- Khách ẩn danh. `POST /public/conversations` tạo `customer` (theo email), `customer_session` và `conversation`; trả cookie `__Host-ecomdy_chat` (opaque, HttpOnly, Lax). Cookie này chỉ hợp lệ với nhóm `/public/*` và chỉ cho các conversation mà phiên đó tạo.
- Không có cách nào để cookie chat truy cập `/staff` hay `/admin`, và ngược lại.

```mermaid
sequenceDiagram
  participant K as Khách (customer-web)
  participant A as apps/api
  participant DB as MongoDB
  participant W as apps/worker
  participant G as Agent (admin-web)
  K->>A: POST /public/conversations (Idempotency-Key)
  A->>DB: tạo conversation + message + outbox (1 transaction)
  A-->>K: 201 + cookie chat
  K->>A: GET /public/conversations/:id/events (SSE)
  W->>DB: claim outbox conversation.message.created
  W->>W: chatbot trả lời (KB, về sau AI agent)
  alt bot trả lời được
    W->>DB: ghi message BOT + outbox, đẩy Redis pub/sub
    A-->>K: SSE message.created
  else không trả lời được
    W->>DB: status WAITING_FOR_TEAM, replyDueAt, outbox thông báo
    A-->>G: SSE inbox cập nhật
    G->>A: POST /staff/conversations/:id/replies
    A-->>K: SSE message.created
  end
```

- Trạng thái conversation: `BOT_ANSWERING → WAITING_FOR_TEAM → TEAM_REPLIED → WAITING_FOR_CUSTOMER → SOLVED/CLOSED` (khách nhắn lại đưa về `WAITING_FOR_TEAM`). Trường `handledBy: PARTNER | ECOMDY` tách biệt với trạng thái. Chuyển trạng thái theo INV-6.
- **SLA**: `replyDueAt` tính từ `reply_time_targets` theo scope (partner hoặc Ecomdy) và loại vấn đề. Job `sla-escalation` quét chỉ mục partial; conversation quá hạn của partner có `autoEscalate` được escalate bằng cập nhật có điều kiện (INV-5), nên chạy trùng cũng không gây hại.
- **SSE là gợi ý, không phải nguồn sự thật**: Redis pub/sub không lưu lại tin. Khi kết nối lại, client gọi `GET messages?after=<id>` để bù tin bị lỡ.
- Rate limit và chống lạm dụng cho `/public/*` (theo IP và phiên); có thể thêm CAPTCHA ở tạo conversation.

## 8. Outbox (INV-7)

Document `outbox_events`:

```
{ _id, type, schemaVersion, aggregate: {type, id}, payload, correlationId, dedupeKey?,
  status: "PENDING" | "CLAIMED" | "PUBLISHED" | "DEAD",
  attempts, availableAt, claimedBy?, leaseExpiresAt?, lastError?, createdAt, publishedAt? }
```

- **Ghi**: use case ghi thay đổi dữ liệu và `outbox_events` trong cùng transaction.
- **Claim nguyên tử** (worker `outbox-relay`, nhiều instance chạy song song được):

```js
findOneAndUpdate(
  { $or: [
      { status: "PENDING", availableAt: { $lte: now } },
      { status: "CLAIMED", leaseExpiresAt: { $lt: now } }   // thu hồi lease hết hạn
  ] },
  { $set: { status: "CLAIMED", claimedBy: workerId, leaseExpiresAt: now + LEASE },
    $inc: { attempts: 1 } },
  { sort: { availableAt: 1 }, returnDocument: "after" }
)
```

- **Xuất bản**: đẩy vào BullMQ với `jobId = outbox._id`; thành công thì `{status: PUBLISHED, publishedAt}` có điều kiện `claimedBy` còn khớp. Lỗi thì lùi `availableAt` theo cấp số nhân; quá `MAX_ATTEMPTS` thì `DEAD` (cảnh báo, giữ lại để xử lý tay).
- **Dọn dẹp**: TTL trên `publishedAt` (mặc định 7 ngày).
- **Đảm bảo giao**: ít nhất một lần, không bảo đảm thứ tự. Consumer phải idempotent (dựa vào `outbox._id`/`agent_runs.idempotencyKey`) và chịu được sự kiện đến không đúng thứ tự (kiểm tra trạng thái hiện tại thay vì tin vào thứ tự).
- **Change stream** chỉ được dùng như *tín hiệu đánh thức* để giảm độ trễ (không phải nguồn sự thật, vì resume token có thể mất khi vượt cửa sổ oplog). Nền tảng luôn là polling + claim. (ADR-0004)
- `correlationId` đi từ request HTTP → outbox → job → log, để lần ngược được toàn bộ chuỗi.

## 9. Ingestion webhook (INV-8)

`POST /api/v1/webhooks/<provider>`:

1. Đọc **body thô**, xác thực chữ ký/token của provider (từ chối 401 nếu sai). Không parse nghiệp vụ trước bước này.
2. Chèn vào `webhook_events` `{provider, eventId, receivedAt, status: "RECEIVED", rawBodyHash, payload}`.
   - **Unique index `{provider, eventId}`**: lỗi trùng khóa (E11000) nghĩa là đã nhận, trả `200` và dừng.
   - Redis `SET NX` chỉ làm đường tắt tăng tốc, không phải cơ chế chống trùng chính.
3. Ghi `outbox_events` (`webhook.received`) cùng transaction với bước 2, rồi trả `200` ngay.
4. Worker xử lý, cập nhật `webhook_events.status` (`PROCESSED` | `FAILED`) và audit.
5. Thời gian giữ `webhook_events` (TTL) phải **lớn hơn cửa sổ gửi lại** của provider với biên an toàn (mặc định 30 ngày); hết hạn thì mất khả năng chống trùng, nên không được ngắn hơn.
6. Ngoài `eventId`, handler nghiệp vụ vẫn phải idempotent (kiểm tra trạng thái đích).

## 10. Worker, hàng đợi và AI agent

| Job | Kích hoạt | Khóa idempotency | Khóa Redis |
|---|---|---|---|
| `outbox-relay` | vòng lặp liên tục | `outbox._id` (claim) | không cần |
| `chatbot.answer` | event `conversation.message.created` | `outbox._id` | `lock:conversation:<id>` |
| `ai-agent.run` | event hoặc quyết định của bot | `agent_runs.idempotencyKey` | `lock:conversation:<id>` |
| `notification.send` | event | `outbox._id` + kênh | không |
| `sla.scan` | lặp mỗi phút | cập nhật có điều kiện | `lock:sla-scan` |
| `webhook.process` | event `webhook.received` | `{provider, eventId}` | không |

- BullMQ dùng prefix `ecomdy:<env>:bull`; Redis `noeviction`; tắt gracefully khi nhận SIGTERM (kết thúc job đang chạy, trả lease).
- **Quy tắc AI agent (INV-9)**: một `agent_runs` mỗi lần chạy (đầu vào đã che PII, danh sách công cụ đã gọi, kết quả, token, chi phí, trạng thái); giới hạn số bước, thời gian, chi phí; đầu ra qua zod trước khi thực hiện; chỉ gọi use case của `core` bằng `AiAgentPrincipal` (không truy cập DB trực tiếp); **dừng** nếu conversation đã được gán hoặc có agent người trả lời; hành động nhạy cảm (đổi quyền, đóng/hủy, hoàn tiền, quyết định appeal) cần người duyệt. Redis lock giữ trong lúc chạy và gia hạn bằng heartbeat; nếu mất lock thì dừng.

## 11. Redis

**Định dạng key**: `ecomdy:<env>:<domain>:<kind>:<id>`; chỉ `@ecomdy/redis/keys` được dựng key. Mỗi môi trường dùng instance riêng, không dùng chung prod/staging.

| Domain:kind | Ví dụ | TTL | Chủ sở hữu | Dùng cho |
|---|---|---|---|---|
| `auth:session` | `…:auth:session:<sha256>` | idle/absolute | `identity` | Session admin |
| `auth:agent-sessions` | `…:auth:agent-sessions:<agentId>` | theo session | `identity` | Thu hồi hàng loạt |
| `auth:rl` | `…:auth:rl:login:<ipHash>` | cửa sổ | `identity` | Rate limit đăng nhập |
| `chat:rl` | `…:chat:rl:<ipHash>` | cửa sổ | `conversations` | Rate limit public |
| `idem:http` | `…:idem:http:<scope>:<key>` | 24 giờ | `api` | Idempotency-Key của POST |
| `idem:webhook` | `…:idem:webhook:<provider>:<eventId>` | 24 giờ | `webhooks` | Đường tắt chống trùng |
| `lock` | `…:lock:conversation:<id>` | 30–120 giây | `core` | Khóa phân tán (tối ưu, không phải đúng đắn) |
| `pubsub` | `…:pubsub:conversation:<id>`, `…:pubsub:inbox:<scopeKey>` | không có | `realtime` | Kênh SSE |
| `cache` | `…:cache:<module>:<key>` | bắt buộc có | module sở hữu | Cache đọc, luôn có đường lấy lại từ Mongo |
| `bull` | `ecomdy:<env>:bull:*` | quản lý bởi BullMQ | `worker` | Hàng đợi |

Quy tắc: mọi key có TTL (trừ `bull`); không dữ liệu gốc duy nhất trong Redis ngoại trừ session và rate limit; lock có `token` ngẫu nhiên và giải phóng bằng so sánh-rồi-xóa (Lua); mất Redis thì hệ thống chậm/chặn đăng nhập mới nhưng không mất dữ liệu nghiệp vụ.

## 12. Quan sát và audit

- Log JSON (pino): `requestId`, `correlationId`, `principal.type/id`, không PII. Mỗi response trả `X-Request-Id`.
- Health: `/health` (liveness, không phụ thuộc DB) và `/ready` (Mongo + Redis).
- `audit_logs` chỉ thêm. Các sự kiện bắt buộc ở INV-10. Tài khoản ứng dụng không có quyền xóa/sửa collection này.
- Lỗi: Sentry (tùy chọn), che dữ liệu nhạy cảm trước khi gửi.

## 13. Môi trường phát triển cục bộ

`docker-compose.yml`: MongoDB một node chạy replica set (kèm healthcheck tự `rs.initiate`), Redis (healthcheck `PING`). Một lệnh `pnpm dev` dựng hạ tầng, chạy migration, rồi chạy `api`, `worker`, hai web. `.devcontainer/` và `.vscode/` làm ở Bước 3.

## 14. Danh mục ADR cần viết (Bước 3)

ADR-0001 modular monolith + `packages/core` · ADR-0002 MongoDB, driver chính thức · ADR-0003 session opaque ở Redis · ADR-0004 outbox: polling + claim, change stream chỉ để đánh thức · ADR-0005 cookie host-only + Origin allowlist · ADR-0006 admin-web chỉ fetch có xác thực từ client.

## 15. Câu hỏi mở cần nghiệp vụ trả lời

- **Q1 ⏳** (tạm chốt: Admin/Lead nội bộ Ecomdy duyệt, không tự duyệt). Cần leader xác nhận, và định nghĩa "Lead".
- **Q2** Thời hạn session (idle/absolute) và có giới hạn số thiết bị không?
- **Q3 ⏳** (tạm chốt: bên đặt block quyết định). Cần leader xác nhận.
- **Q8** Bootstrap tài khoản Admin Ecomdy đầu tiên và quy trình khôi phục khi mọi người duyệt đều không khả dụng (break-glass).
- **Q4** `customer-web` xác định partner bằng domain riêng của từng partner hay bằng đường dẫn/tham số? **Ảnh hưởng cookie:** nếu partner dùng domain riêng (khác domain cha của API) thì chat bắt buộc đi qua proxy cùng origin, xem `API_CONTRACTS.md` §6.5.
- **Q5** Khách có cần xem lại hội thoại cũ trên thiết bị khác (cần xác minh email) không?
- **Q6** Thời gian lưu dữ liệu và xóa dữ liệu cá nhân (nội dung chat, email khách, audit).
- **Q7** Nhà cung cấp AI, ngân sách và danh sách hành động AI được phép làm.
