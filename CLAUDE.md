# CLAUDE.md — Hiến pháp dự án Ecomdy Support Center

Tài liệu này ràng buộc **mọi AI agent và mọi người** viết code trong repo. Khi mâu thuẫn với yêu cầu trong một task, tài liệu này thắng. Muốn đổi quy tắc: mở ADR trong `docs/adr/`, không tự ý làm trái.

Đọc theo thứ tự trước khi làm bất kỳ việc gì: `CLAUDE.md` → `ARCHITECTURE.md` → `API_CONTRACTS.md` → ADR liên quan. Khi migration UI, đọc thêm `MIGRATION_PULL.md`. PR của bạn sẽ bị duyệt theo `REVIEW_CHECKLIST.md`.

> Trạng thái: **đã duyệt; skeleton baseline đã dựng (Bước 3)**. Các lệnh ở §10 đã tồn tại và đã được chạy kiểm tra.

---

## 1. Dự án trong một đoạn

Ecomdy Support Center gồm hai giao diện (Portal quản trị cho Ecomdy Staff và Partner, Help Center cho khách) và một backend dùng chung. Khách hỏi qua chat; bot trả lời trước, không được thì chuyển cho agent của partner; partner có thể escalate lên Ecomdy; quá hạn SLA thì có thể tự escalate. Về sau có webhook từ bên thứ ba và AI agent chạy nền.

Dự án dùng lâu dài, **khởi tạo sạch**. Repo Kelly chỉ là tham chiếu UI/UX (xem `MIGRATION_PULL.md`), không phải nền code.

## 2. Công nghệ

pnpm workspaces + Turborepo · TypeScript strict · Next.js (App Router) + React · MongoDB (replica set, driver `mongodb`) · Redis (`ioredis`) · BullMQ (chưa thêm dependency, thêm khi có job đầu tiên) · Zod · NestJS cho `apps/api`.

Các mục ⏳ (Q1, Q3) trong bảng đầu `ARCHITECTURE.md` mới là rule tạm, **chưa được leader xác nhận**: không xây thêm thứ phụ thuộc vào chúng ngoài phạm vi tối thiểu.

## 3. Bản đồ repo

```
apps/admin-web      Next.js. Portal Ecomdy Staff + Partner. Chỉ gọi apps/api.
apps/customer-web   Next.js. Help Center + chat khách. Chỉ gọi apps/api.
apps/api            HTTP API (NestJS). Lớp vỏ mỏng: auth, validate, gọi @ecomdy/core.
apps/worker         Process nền (BullMQ): outbox relay, AI agent, thông báo, SLA. Không mở HTTP public.
packages/core       Nghiệp vụ theo module (domain, application, repository). Dùng chung cho api và worker.
packages/contracts  Zod schema, DTO, enum, error code, payload job. Không phụ thuộc gì ngoài zod.
packages/database   Kết nối MongoDB, kiểu document, định nghĩa index theo module, migrations, seed.
packages/redis      Client, bộ dựng key (namespace), lock, idempotency, pub/sub, rate limit.
packages/ui         Design tokens và component dùng chung cho hai web.
packages/config     ESLint, tsconfig, validate biến môi trường.
```

## 4. Ma trận import (BẮT BUỘC)

`✔` được phép khai báo dependency và import. `✘` cấm tuyệt đối. `boot` chỉ trong thư mục `src/bootstrap/**` (composition root: tạo client Mongo/Redis và nối vào core).

| Từ \ Đến | contracts | config | ui | redis | database | core | app khác |
|---|---|---|---|---|---|---|---|
| `admin-web` | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| `customer-web` | ✔ | ✔ | ✔ | ✘ | ✘ | ✘ | ✘ |
| `api` | ✔ | ✔ | ✘ | boot | boot | ✔ | ✘ |
| `worker` | ✔ | ✔ | ✘ | boot | boot | ✔ | ✘ |
| `core` | ✔ | ✔ | ✘ | ✔ | ✔ | — | ✘ |
| `database` | ✔ (enum) | ✔ | ✘ | ✘ | — | ✘ | ✘ |
| `redis` | ✘ | ✔ | ✘ | — | ✘ | ✘ | ✘ |
| `ui` | ✘ | ✘ | — | ✘ | ✘ | ✘ | ✘ |
| `contracts` | — | ✘ | ✘ | ✘ | ✘ | ✘ | ✘ |

Quy tắc kèm theo:
- Hai web **không có** `@ecomdy/database`, `@ecomdy/redis`, `@ecomdy/core`, `mongodb`, `ioredis`, `bullmq` trong `package.json`. Không import chéo `admin-web` ↔ `customer-web`; thứ dùng chung phải đi qua `packages/ui` hoặc `packages/contracts`.
- Mọi app chỉ import package qua entry point công khai (`@ecomdy/core`, không phải `@ecomdy/core/src/...`).
- Trong `core`, module chỉ lộ ra qua `modules/<tên>/index.ts`. Module A không import `repository` hay collection của module B. Cần dữ liệu của B thì gọi service được B export, hoặc nghe event.
- Không có phụ thuộc vòng. Không dùng `forwardRef` làm giải pháp mặc định.
- CI chạy `pnpm boundaries` (`dependency-cruiser`, cấu hình ở `.dependency-cruiser.cjs`) và ESLint `no-restricted-imports` cho hai web. Vi phạm là lỗi chặn merge. Khi đổi ma trận này phải sửa đồng thời bảng trên, `.dependency-cruiser.cjs` và preset `packages/config/eslint/next.mjs`.

## 5. Bất biến nghiệp vụ (INV) — không được phá

Review sẽ trích dẫn theo mã.

- **INV-1 Đăng nhập Lark.** Admin chỉ được cấp session qua đúng chuỗi: `challenge` → `PENDING` (chờ duyệt trong Lark) → `APPROVED` → trình duyệt đã tạo challenge gọi `complete` → mới `Set-Cookie`. Bấm nút "Đăng nhập Lark" **không bao giờ** tự đăng nhập. Callback của Lark **không bao giờ** tạo session. Chi tiết ở `ARCHITECTURE.md` §6.
- **INV-2 Chat tách khỏi auth admin.** Luồng `/help` dùng cookie khách riêng (`__Host-ecomdy_chat`), middleware riêng, nhóm route `/api/v1/public/*`. Cookie admin không được chấp nhận ở route public và ngược lại.
- **INV-3 Phạm vi partner.** Dữ liệu thuộc partner chỉ hiển thị cho agent của partner đó và (khi đã escalate) cho Ecomdy. Mọi truy vấn collection có `partnerId` bắt buộc nhận `Scope`. Partner A không bao giờ đọc được dữ liệu partner B, kể cả khi biết `id`.
- **INV-4 Web không chạm hạ tầng.** Web không truy cập MongoDB, Redis hay queue. Mọi thay đổi dữ liệu đi qua `apps/api`.
- **INV-5 Escalation.** Chỉ agent bên partner được escalate lên Ecomdy; chỉ Ecomdy được send-back. Tự escalate khi quá hạn chỉ khi `partner.autoEscalate = true`. Mọi chuyển trạng thái đi qua state machine trong `core` bằng cập nhật có điều kiện (xem INV-6).
- **INV-6 Cập nhật nguyên tử.** Chuyển trạng thái dùng `updateOne({ _id, status: { $in: [...] } }, ...)` hoặc cột `version`. Redis lock chỉ để giảm tranh chấp; **tính đúng đắn do MongoDB bảo đảm**, không do Redis.
- **INV-7 Outbox.** Thay đổi dữ liệu và `outbox_events` tương ứng được ghi trong **cùng một transaction MongoDB**. Cấm publish queue trực tiếp từ handler HTTP. Consumer phải idempotent (giao ít nhất một lần, không đảm bảo thứ tự).
- **INV-8 Webhook.** Kiểm tra chữ ký trước khi parse nghiệp vụ; chống trùng bằng unique index `{provider, eventId}`; trả 2xx nhanh, xử lý qua outbox. Trùng thì trả 200 và bỏ qua.
- **INV-9 AI agent.** Chạy trong worker dưới một principal riêng (`AI_AGENT`) với quyền tối thiểu, có giới hạn bước, thời gian và chi phí; giữ Redis lock theo conversation; dừng khi đã có người xử lý; mọi hành động ghi `audit_logs` và `agent_runs`; không thực hiện hành động phá hủy hoặc đổi quyền.
- **INV-10 Audit.** Đăng nhập, đổi quyền, escalate, send-back, quyết định appeal, thao tác của AI agent và xử lý webhook đều ghi `audit_logs` (ai, làm gì, lên cái gì, `requestId`/`correlationId`).

## 6. Quy tắc bắt buộc khi viết code

**Chung**
- TypeScript `strict`. Cấm `any` (dùng `unknown` + zod), cấm `@ts-ignore` (dùng `@ts-expect-error` kèm lý do và issue).
- Mọi dữ liệu vào từ ngoài (HTTP body/query, webhook, job payload, biến môi trường, response từ API ở phía web) phải qua zod.
- Không đọc `process.env` rải rác. Mỗi app có một module `env` validate bằng `@ecomdy/config`, lỗi thì dừng khi khởi động.
- Thời gian: lưu `Date` (UTC), API trả ISO 8601. Id: `ObjectId` trong DB, `string` (hex) ở contracts và API.
- Log có cấu trúc (pino), luôn kèm `requestId`/`correlationId`. Không log mật khẩu, token, cookie, nội dung tin nhắn đầy đủ, email dạng rõ (che dạng `a***@x.com`).
- Lỗi nghiệp vụ dùng class lỗi có `code` ổn định trong `contracts`; không ném `Error` chuỗi tự do ra HTTP.
- Không thêm dependency mới mà không có ghi chú trong PR giải thích lý do và kích thước.

**API và nghiệp vụ**
- Controller mỏng: xác thực → kiểm quyền → validate → gọi service trong `core` → map ra DTO. Không viết truy vấn Mongo trong controller.
- Mặc định từ chối: mọi endpoint phải khai báo rõ nhóm (`public`, `staff`, `admin`, `webhooks`), yêu cầu quyền và scope. Endpoint thiếu khai báo bị guard toàn cục chặn.
- Phân quyền qua một hàm duy nhất `can(principal, action, resource)` trong `core/identity`. Cấm rải `if (role === ...)`.
- Không dùng schema document DB làm response. Luôn map sang DTO trong `contracts` (tránh lộ `accessTokenHash`, `larkOpenId`...).
- Danh sách phải phân trang cursor, có `limit` tối đa.

**MongoDB**
- Mỗi collection thuộc đúng một module (xem `ARCHITECTURE.md` §5). Không `$lookup` xuyên module.
- Index khai báo trong `packages/database/src/modules/<module>/indexes.ts` và áp bằng migration. Query mới thêm cùng index phù hợp; không `collScan` cho đường nóng.
- Thay đổi hình dạng document hoặc index = migration có số phiên bản, chạy lại được (idempotent), không sửa migration đã merge.
- Transaction ngắn, chỉ dùng khi cần (INV-7). Không gọi mạng bên trong transaction.

**Redis**
- Mọi key do `@ecomdy/redis` dựng (`keys.*`). Cấm chuỗi key viết tay ở nơi khác. Mọi key phải có TTL, trừ key của queue.
- Không lưu dữ liệu gốc duy nhất trong Redis ngoại trừ session và rate limit.

**Frontend**
- Web không có logic nghiệp vụ: chỉ hiển thị, tương tác, gọi API qua `src/lib/api-client.ts` (`credentials: "include"`, parse bằng zod).
- **Admin-web không fetch dữ liệu có xác thực trong Server Component** (xem `ARCHITECTURE.md` §6.5). Customer-web được SSR/ISR cho nội dung Help Center công khai.
- Không lưu token, session hay nội dung chat trong `localStorage`/`sessionStorage`. Chỉ lưu tùy chọn giao diện, khóa có tiền tố `ecomdy.<app>.ui.`.
- Không dùng `import.meta.env`, `BASE_URL`, `?raw`, `react-router`, `window.__*` dev hooks (xem `MIGRATION_PULL.md`).
- Không `dangerouslySetInnerHTML` với nội dung không tin cậy; SVG hay HTML từ người dùng/partner phải được sanitize hoặc dùng `<img>`.

## 7. Quy ước đặt tên

- Thư mục và file: `kebab-case`. File component React: `PascalCase.tsx`. Hook: `useXxx.ts`.
- Class, type, interface, enum, component: `PascalCase`. Biến, hàm, field: `camelCase`. Boolean bắt đầu bằng `is`/`has`/`can`/`should`.
- Hằng số, giá trị enum, error code, tên event: `UPPER_SNAKE_CASE` (ví dụ `WAITING_FOR_TEAM`, `CONVERSATION_NOT_FOUND`); tên event dạng `conversation.message.created` (chữ thường, phân cấp bằng dấu chấm).
- Collection MongoDB: `snake_case` số nhiều (`login_challenges`). Field: `camelCase`.
- Zod schema: `xxxSchema`; type suy ra: `Xxx = z.infer<typeof xxxSchema>`.
- Package: `@ecomdy/<tên>`. Biến môi trường: `UPPER_SNAKE_CASE`, biến lộ ra trình duyệt bắt buộc tiền tố `NEXT_PUBLIC_` và không chứa bí mật.

## 8. Quy trình làm việc của agent

1. **Nhận task** theo mẫu: mã task, mục tiêu, đường dẫn được phép sửa, tiêu chí chấp nhận, contract/collection liên quan. Task thiếu những mục này thì hỏi lại, không đoán.
2. **Lập kế hoạch trước khi code** (ngắn, trong mô tả PR hoặc comment) nếu task chạm quá một module/package hoặc thuộc danh sách cần duyệt bên dưới.
3. **Làm trong đường dẫn được phép.** Phát hiện cần sửa ngoài phạm vi thì dừng và báo, không tự mở rộng.
4. **Tự kiểm tra** trước khi mở PR: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm boundaries`, và `pnpm build` cho app bị ảnh hưởng. Dán kết quả vào PR. Không tuyên bố "đã chạy" nếu chưa chạy.
5. **Mở PR nhỏ**: một mục tiêu, một module chính, tối đa khoảng 400 dòng thay đổi (không tính file sinh tự động và migration dữ liệu). Nhánh `agent/<mã-task>-<slug>`, commit theo Conventional Commits. Không push thẳng `main`.
6. **Điền mẫu tự review** trong PR (xem `REVIEW_CHECKLIST.md` §12). PR thiếu mẫu bị trả lại.

**Việc BẮT BUỘC có phê duyệt của Architect trước khi làm:**
package/dependency mới · thay đổi phá vỡ trong `contracts` · collection hoặc index mới · biến môi trường mới · thay đổi cookie/session/CORS/CSRF · nhóm endpoint mới · loại job/queue mới · cấu trúc key Redis mới · sửa CI/CD/Docker/deploy · bất cứ thứ gì chạm Lark, webhook, hoặc quyền của AI agent · đổi một INV.

**Phải dừng và báo ngay khi:**
yêu cầu nghiệp vụ mơ hồ hoặc mâu thuẫn · phát hiện lỗ hổng bảo mật hoặc rò rỉ dữ liệu · test hỏng không do bạn gây ra · cần quyền/bí mật mà bạn chưa có. Không "làm tạm" bằng cách nới quy tắc.

## 9. Định nghĩa "xong" (DoD)

Tính năng chạy được với API và DB thật (không mock trong code phát hành); có test cho phần nghiệp vụ và **test phân quyền chéo partner** nếu chạm dữ liệu partner; contract cập nhật ở `packages/contracts` trước; index và migration đi kèm; không còn `TODO` không có issue; tài liệu liên quan (`ARCHITECTURE.md`, `API_CONTRACTS.md`) được cập nhật nếu hành vi thay đổi; CI xanh.

## 10. Lệnh

```bash
pnpm install
pnpm dev               # chạy toàn bộ (tạo .env, docker compose lên Mongo + Redis, migrate, rồi dev các app)
pnpm lint | typecheck | test | build | boundaries | format:check
pnpm db:migrate | db:seed
pnpm infra:up | infra:down
```

## 11. Danh sách cấm (tóm tắt)

Query DB/Redis từ web · import chéo app · `any`/`@ts-ignore` · key Redis viết tay · `$lookup` xuyên module · publish queue trực tiếp từ HTTP handler · tạo session từ callback Lark · lưu token/chat trong storage trình duyệt · dùng schema DB làm response · log PII/secret · migration sửa lại sau khi merge · mock/fake API trong code phát hành · `import.meta.env`, `react-router` trong code Next.js · tự ý đổi INV hoặc ma trận import.
