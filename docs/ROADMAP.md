# ROADMAP

Kế hoạch triển khai sau baseline. Quy tắc nằm ở `CLAUDE.md`, thiết kế ở `ARCHITECTURE.md`, hợp đồng API ở `API_CONTRACTS.md`, cách kéo UI ở `MIGRATION_PULL.md`. File này chỉ nói **làm gì, theo thứ tự nào, kiểm chứng ra sao**.

Cập nhật lần cuối: 2026-12-25. Mục ⏳ là rule tạm, chưa được leader xác nhận.

## 0. Điều kiện nền (P0) và khoảng trống cần đóng

| Mã | Việc | Chặn |
|---|---|---|
| P0-1 | Tạo 2 project Vercel: Root Directory `apps/<app>`, bật "Include source files outside of the Root Directory". Env Preview: `NEXT_PUBLIC_API_BASE_URL=/api/v1`, `API_PROXY_TARGET`; env Production: URL tuyệt đối | Preview URL của U1 |
| P0-2 | Tạo Environment `api-production`, `worker-production` **kèm required reviewers trước lần chạy production đầu tiên** (GitHub tự tạo Environment chưa có và không gắn reviewer). Xác nhận `ci-ok` là required check; thay `@OWNER/architects` trong `CODEOWNERS` | Mọi lần deploy production |
| P0-3 | Mở log job `packages` của CI: phải thấy `db:migrate` chạy 2 lần trên Mongo replica set (job bị skip vẫn tính là xanh). Đây là lần đầu migration baseline (có index partial) chạy trên MongoDB thật | Tin cậy của DB |
| P0-4 | Chưa có staging API chạy thật (`DEPLOY_TARGET` trống). Cần host + MongoDB replica set + Redis `noeviction` | Preview có dữ liệu (B0) |

## 1. Gate chuẩn cho mọi PR

```bash
pnpm lint && pnpm typecheck && pnpm test && pnpm boundaries && pnpm format:check && pnpm build
```

PR chạm web thêm các lệnh `grep` bên dưới. Dùng pattern đã sửa, vì `BASE_URL` trong `MIGRATION_PULL.md` §8 khớp nhầm `NEXT_PUBLIC_API_BASE_URL`:

```bash
grep -rnE "import\.meta|(^|[^A-Z_])BASE_URL|\?raw|react-router|basePath" apps/<web>/src
grep -rnE "window\.(api|activity)\b|shared/mock|shared/api|msw" apps/<web>/src
grep -rnE "(local|session)Storage" apps/<web>/src     # chỉ được là khóa ecomdy.<app>.ui.*
grep -rn "dangerouslySetInnerHTML" apps/<web>/src
```

Kèm mẫu tự review (`REVIEW_CHECKLIST.md` §12). File CSS sao chép nguyên văn từ Kelly được liệt kê trong PR nhưng không tính vào giới hạn ~400 dòng.

## 2. Track U: UI Slice 1, Help Center (nguồn Kelly `main`)

Điều quan trọng đã kiểm trong Kelly: `HelpHome`, `ServicePage`, `ArticlePage`, `SiteLayout` đều gọi `useChat` nên chat tách sang Slice 2; `SiteLayout` đọc `sessionStorage` ở mức module (lỗi khi SSR); dữ liệu qua 7 hàm API nên Slice 1 gồm cả việc viết lại tầng dữ liệu; `Promo` kéo theo `public/video` 7,2 MB.

| PR | Nội dung | Chặn bởi | Cỡ |
|---|---|---|---|
| **U1** | Khung: layout, header/footer, 404, khung HelpHome (**đã làm, chờ áp**) | P0-1 | M |
| **U2** | Tầng dữ liệu help-center ở customer-web (`api-client`, Zod, ISR) + `ErrorState`/`EmptyState` | B1 | S |
| **U3** | HelpHome đầy đủ: FAQ, "New to Ecomdy", tìm kiếm, `Reveal`, hiệu ứng mở đầu viết lại cho SSR | U2 | M |
| **U4** | `ServicePage`, `ArticlePage` (Markdown, figures, feedback), link "All articles" | U2 | M |
| **U5** | Promo (WhyEcomdy, video): chốt cách lưu video (CDN, không commit vào git) | quyết định | S |

### U1 (nhánh `feat/ui-migration-help-center`)

- **Chạm:** `apps/customer-web/**` (20 file: 3 sửa, 17 thêm). Không chạm `packages/*`, `apps/api|worker|admin-web`, `.github`. Không đổi `package.json` hay lockfile.
- **Lấy từ Kelly:** `brand.ts`; `SiteLayout` (viết lại thành `SiteShell` + `SiteHeader`); `Footer` (+css); `States` (chỉ `Skeleton`); `HidyMascot` (+css, thuần SVG); `HelpHome` (chỉ khung); `NotFoundPage` (rút gọn); logo SVG; favicon (`app/icon.svg`).
- **Không lấy ở U1:** `Reveal`, `Icons`, `format`, `useMediaQuery`, `intro`, `ErrorState`/`EmptyState` (chưa dùng; vào U2/U3). **Cấm:** `useChat`, `HeroChat`, `AskBox`, `Promo`, `public/video`, `engine.ts`, `history.ts`, `sessionStorage`, `BASE_URL`/`basePath`, `react-router`.
- **Viết lại, không copy:** layout thành `app/help/layout.tsx`; font qua `next/font`; logo qua `next/image`; `Link to` thành `href`; component có state hoặc animation gắn `'use client'`; bỏ khôi phục vị trí cuộn và `BACK_TO_HOME`.
- **Dữ liệu:** khối FAQ và "New to Ecomdy" hiển thị `Skeleton` + chú thích `DataPending`, **không có dữ liệu giả**. U2 xóa `DataPending`.
- **Kiểm chứng:** gate chuẩn + các `grep` ở mục 1 phải rỗng; `pnpm --filter customer-web dev` rồi mở `/help`; `/help` 200 đúng 1 `<h1>`; đường dẫn lạ trả 404 trong khung site.
- **Nghiệm thu:**
  - CI xanh.
  - Vercel Preview URL dán vào PR.
  - Ảnh chụp desktop và mobile so với Kelly, ghi rõ chỗ khác.
  - Tên/brand chỉ nằm ở `src/brand.ts`.
- **Chưa kiểm chứng ở bản giao:** so sánh giao diện bằng mắt, tương tác menu mobile (không có trình duyệt trong môi trường tạo patch); font thật (build offline dùng phản hồi giả lập); build Vercel.

## 3. Track Q: câu hỏi cần chốt với leader

| Mã | Hỏi | Đề xuất / mặc định nếu chưa trả lời | Chặn |
|---|---|---|---|
| **Q1** ⏳ | Ai duyệt đăng nhập; "Lead" là ai; không có người duyệt online thì sao; nhân viên partner do ai duyệt? | A: Ecomdy `ADMIN` duyệt tất cả (Lead = `ADMIN`). Phương án khác: cờ `canApproveLogin`; hoặc Admin partner duyệt nhân viên partner | merge B5 |
| **Q3** ⏳ | Bên đặt block quyết định appeal: Ecomdy có xem/ghi đè không? Được kháng cáo mấy lần? | Bên đặt block quyết định; Ecomdy chỉ xem; một appeal mỗi block | B8 |
| **Q4** | Mô hình partner của `customer-web` | (a) đường dẫn/tham số một domain; (b) subdomain mỗi partner dưới domain cha (production phải lấy allowlist origin từ danh sách partner, wildcard bị cấm); (c) domain riêng của partner cần proxy cùng origin, cookie cross-site không dùng được (`API_CONTRACTS.md` §6.5). Mặc định: (a) hoặc (b) | B6, branding |
| **Q8** | Bootstrap Admin Ecomdy đầu tiên và break-glass | Lệnh vận hành `create-admin` có audit, luôn giữ ≥ 2 Admin Ecomdy; không có chế độ bỏ qua Lark | go-live B5 |
| **Q9** | Tên site/trợ lý "HiDY" hay "Ecomdy"; khách của partner có được thấy brand Ecomdy không | Giữ giá trị Kelly trong `brand.ts` | chỉ chữ ở U1 |

Q2 (thời hạn session) cần trước B5. Q5 (xem lại chat trên thiết bị khác) và Q6 (lưu trữ, xóa dữ liệu cá nhân) cần trước khi bật chat thật (B6). Q7 (nhà cung cấp AI) cần ở B10.

## 4. Track B: Core/API và Worker/DB thật

Thứ tự: **B0** song song với U1; **B1 → U2..U4**; B2 → B3 → B4 → B5 → B6 → B7 → B8..B10.

| PR | Phạm vi chính | Kiểm chứng riêng | Nghiệm thu |
|---|---|---|---|
| **B0** Staging thật | Adapter host trong `deploy-backend.yml`; lệnh migrate trước khi deploy; `docs/DEPLOYMENT.md` | `/ready` = ok sau deploy | Preview của web gọi được staging qua rewrite |
| **B1** Help Center đọc | `contracts` (DTO help-center); `database` (collection, text index, migration, seed từ nội dung Kelly); `core/help-center`; `api` `public/help/*`; `Cache-Control` | Test core không cần DB; test tích hợp Mongo trong CI; `curl .../public/help/articles?q=` | Đúng `API_CONTRACTS.md` §9 và envelope; có rate limit cho `public` |
| **B2** Nền API | Guard từ chối mặc định + decorator nhóm route, pipe Zod, guard CSRF (Origin + `X-Requested-With`), idempotency interceptor, rate limit, `audit` | Test từng guard; route chưa khai báo nhóm bị chặn | Không route nào lọt khi thiếu khai báo |
| **B3** Outbox + relay | `core/outbox` (ghi cùng transaction); `worker` `outbox-relay` (claim + lease); dependency `bullmq` | Test replica set: 2 worker cùng claim, kill giữa chừng thì lease hết hạn và được nhặt lại | Ít nhất một lần; lỗi thì lùi lịch rồi `DEAD` |
| **B4** Webhook ingestion | `core/webhooks` (body thô, `SignatureVerifier`, unique `{provider,eventId}`), `webhooks/lark` | Chữ ký sai, sự kiện trùng, ack nhanh | INV-8: trùng thì 200 và không xử lý lại |
| **B5** Auth Lark | `identity`: state machine challenge, `LarkApprovalPort`, adapter `local-dev` (chỉ `APP_ENV=local`), session Redis, `can()`; `/auth/*`; trang login admin; dependency `cookie-parser`, TanStack Query | Ma trận: chưa duyệt, hết hạn, dùng lại, sai cookie, tự duyệt, replay | INV-1 có test cho từng đường; callback không `Set-Cookie`; cần Q1, Q2 |
| **B6** Chat `/help` | `conversations`: cookie `__Host-ecomdy_chat`, `Idempotency-Key`, SSE qua Redis pub/sub, job `chatbot.answer`; UI chat từ Kelly | Khách A không đọc được hội thoại của B; bù tin khi SSE rớt; Redis lock theo conversation | INV-2; cần Q4, Q5, Q6 |
| **B7** Requests và escalation | Inbox, reply, assign, ghi chú, escalate/send-back; job `sla.scan` (Redis lock + cập nhật có điều kiện); UI inbox | Test chéo partner (404); 2 worker quét cùng lúc chỉ escalate một lần | INV-3, INV-5, INV-6 |
| **B8** Appeals | `account_blocks`, `appeals`, quyết định theo bên đặt block | Test quyền theo Q3 | cần Q3 |
| **B9** Library, overview, settings | Saved replies, bot answers, analytics, team, reply-time targets | | |
| **B10** AI agent | `agent_runs`, principal `AI_AGENT`, lock, audit | Dừng khi đã có người xử lý | cần Q7 |

Mỗi PR nêu rõ dependency mới để xin duyệt theo `CLAUDE.md` §8.

## 5. Bước tiếp theo

1. P0-1 và P0-2 (không cần code); gửi leader bảng Q ở mục 3.
2. Áp U1 lên `feat/ui-migration-help-center`, mở PR, lấy Preview URL.
3. B0 song song nếu đã chọn host (Railway hoặc VPS) và có MongoDB/Redis managed.
