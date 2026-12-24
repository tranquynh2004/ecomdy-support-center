# MIGRATION_PULL.md — Kéo UI từ Kelly sang Next.js

Kelly là **tham chiếu UI/UX**, không phải nền code. Mục tiêu: lấy giao diện, bố cục, CSS và hành vi tương tác; **không** lấy cấu trúc Vite, router, store giả, hay API giả. Mọi thứ phải chạy trên API thật theo `API_CONTRACTS.md`.

> Trạng thái: đã duyệt (Bước 2/3). Số liệu bên dưới đã được kiểm bằng `grep` trên hai nhánh vào thời điểm viết; agent phải chạy lại lệnh kiểm tra (§8) trước khi làm, vì nhánh có thể đã thay đổi.

## 1. Nguồn và quy tắc kéo

| Phần | Lấy từ | Lý do |
|---|---|---|
| Help Center (`customer-web`) | nhánh `main` | Chỉ `main` còn `Promo`, `Footer`, `basePath` |
| Admin (`admin-web`) | nhánh `bel/overview-polish` | Admin mới hơn (Overview đã chỉnh); nhánh này đã **xóa** Promo/Footer của customer |

- Clone Kelly ra **ngoài** repo (`../kelly-ref`) ở chế độ chỉ đọc. **Cấm** merge, cherry-pick hay thêm Kelly làm remote/submodule của repo này; không mang lịch sử git sang.
- Sao chép từng file có chủ đích (allowlist trong PR), không sao chép cả thư mục `src/`.
- **Không** kéo `src/shared/mock`, `src/shared/api` (API giả), `src/admin/lib/store.ts` và các file dữ liệu giả. Kiểu dữ liệu trong `src/shared/types` được viết lại thành Zod trong `packages/contracts`, không chép nguyên.
- Giữ nguyên giao diện: CSS modules dùng được trong Next.js, không cần đổi sang công cụ khác. Mọi thay đổi giao diện phải được nêu rõ trong PR.

## 2. Bản đồ thư mục

| Kelly | Repo này |
|---|---|
| `src/shared/tokens/tokens.css` (+ `theme.css` của admin) | `packages/ui/src/tokens.css` |
| `src/shared/components/*` | `packages/ui/src/components/*` nếu cả hai web dùng; ngược lại ở `apps/<web>/src/components/ui` |
| `src/customer/pages/*` | `apps/customer-web/src/app/help/**/page.tsx` |
| `src/customer/components/*`, `chat/*`, `content/*`, `layout/*` | `apps/customer-web/src/features/{help-center,chat}` và `src/components/layout` |
| `src/admin/pages/*` | `apps/admin-web/src/app/(dashboard)/**/page.tsx` |
| `src/admin/components/*` | `apps/admin-web/src/features/<tính năng>/components` (component dùng chung nhiều trang: `src/components`) |
| `src/admin/lib/*` | Xem §5 |
| `src/main.tsx`, `routes.tsx`, `vite.config.ts`, `vercel.json` | **Bỏ**, thay bằng App Router |

## 3. Bản đồ route

**Customer (từ `main`)**

| Kelly (react-router) | Next.js (`apps/customer-web/src/app`) |
|---|---|
| `/` → `/help` | `page.tsx` với `redirect('/help')` |
| `/help` (`HelpHome`) | `help/page.tsx` |
| `/help/services/:slug` (`ServicePage`) | `help/services/[slug]/page.tsx` |
| `/help/articles` (`ServicePage all`) | `help/articles/page.tsx` |
| `/help/articles/:slug` (`ArticlePage`) | `help/articles/[slug]/page.tsx` |
| `*` trong `/help` (`NotFoundPage`) | `help/not-found.tsx` |
| `/components` (chỉ dev) | **Bỏ** (hoặc chuyển sang Storybook, ngoài phạm vi) |

**Admin (từ `bel/overview-polish`)** — Kelly đặt dưới `/admin`; vì admin có domain riêng nên bỏ tiền tố `/admin`, giữ tiền tố `/ecomdy` cho khu vực của Ecomdy (đã duyệt):

| Kelly | Next.js (`apps/admin-web/src/app`) |
|---|---|
| `/admin` → đăng nhập (`SignIn`; `login`, `ecomdy-login` chỉ chuyển hướng) | `(auth)/login/page.tsx` (luồng Lark, §6) |
| Partner: `inbox`, `overview`, `requests/:id`, `library`, `settings` | `(dashboard)/inbox`, `overview`, `requests/[id]`, `library`, `settings` |
| Ecomdy: `ecomdy/overview`, `ecomdy/requests/:id`, `ecomdy/escalated(/:id)`, `ecomdy/appeals(/:id)`, `ecomdy/common-issues`, `ecomdy/library`, `ecomdy/settings` | `(dashboard)/ecomdy/...` tương ứng, chỉ truy cập được khi `side=ECOMDY` |
| `*` (`Placeholder`) | `not-found.tsx` |

Layout/guard theo `side` đặt ở `(dashboard)/layout.tsx` và `(dashboard)/ecomdy/layout.tsx`. Đây chỉ là lớp UX; quyền thật nằm ở API.

## 4. Gỡ đặc thù Vite và router (BẮT BUỘC)

Hiện trạng đã kiểm: `import.meta.env` (nhánh `main`: `shared/api`, `admin/lib/activity`, `main.tsx` ×2…; nhánh admin: 3 chỗ), `BASE_URL` (chỉ ở `main`: `customer/lib/basePath.ts`, `main.tsx`), `?raw` (5 chỗ), `react-router` (31 import), `window.api`/`window.activity` chỉ có ở chế độ dev.

| Vite / Kelly | Việc phải làm |
|---|---|
| `import.meta.env.*` | `process.env.NEXT_PUBLIC_*` (chỉ cho giá trị công khai) qua module `env` đã validate. Không còn `import.meta` trong repo |
| `import.meta.env.DEV` + `window.api`, `window.activity` | **Xóa** toàn bộ (hook gỡ lỗi trên `window`) |
| `BASE_URL`, `customer/lib/basePath.ts` (`BASE`, `asset()`) | **Xóa**. Ảnh/asset tĩnh để trong `public/` hoặc import trực tiếp (`next/image`) |
| `BrowserRouter basename=…` | **Xóa**. Không dùng `basePath` của Next trừ khi có ADR |
| `import x from "./y.svg?raw"` (`InlineLogo`, `admin/lib/session.ts`, `SignIn.tsx`) | Illustration tĩnh: chuyển thành component React (SVGR) hoặc file trong `public/` dùng `<img>`/`next/image`. **Logo partner**: lấy URL từ API và hiển thị bằng `<img>`; **cấm** chèn SVG của partner bằng `dangerouslySetInnerHTML` (rủi ro XSS). Nếu bắt buộc inline, phải sanitize và có ADR |
| `react-router-dom` | Xem bảng dưới |
| `React.lazy`/`Suspense` cho route | `next/dynamic` hoặc để App Router tự tách |
| `sessionStorage` lưu phiên đăng nhập (`admin/lib/session.ts`: **bất kỳ mật khẩu nào cũng đăng nhập**) | **Xóa hoàn toàn**. Phiên do cookie HttpOnly của API quản lý; UI gọi `/auth/me` |
| `localStorage`/`sessionStorage` còn lại | Chỉ giữ cho tùy chọn giao diện: `SplitView` (kiểu xem), `sidebar` (thu gọn), cuộn trang `SiteLayout`; đổi khóa thành `ecomdy.<app>.ui.*`, bọc `try/catch`, chỉ đọc ở client sau khi mount (tránh lệch hydration). `customer/chat/history.ts` lưu lịch sử chat trong `localStorage` → **bỏ**, thay bằng `GET /public/conversations` |
| Biến toàn cục/module-level đọc `window`/`sessionStorage` lúc import (ví dụ `homeScrollY` trong `SiteLayout`) | Chuyển vào `useEffect`/ref; không chạy ở phía server |

**react-router → Next.js**

| react-router | Next.js |
|---|---|
| `<Link>`, `<NavLink>` | `next/link`; trạng thái active dùng `usePathname()` |
| `useNavigate()` | `useRouter().push/replace` |
| `useParams()` | `params` của page (async trong Next mới) hoặc `useParams()` ở client |
| `useSearchParams`, `useLocation` | `useSearchParams`, `usePathname` (bọc `<Suspense>`) |
| `<Navigate>` | `redirect()` (server) hoặc `router.replace` (client) |
| `<Outlet>` | `children` trong `layout.tsx` |
| `<Routes>/<Route>` | cấu trúc thư mục `app/` |

**Ranh giới Server/Client**: file dùng `useState`, `useEffect`, sự kiện, `window`, `EventSource` phải có `'use client'` ở mức nhỏ nhất có thể. Admin: mọi dữ liệu có xác thực lấy ở client (xem `ARCHITECTURE.md` §6.5).

## 5. Thay thế logic giả bằng thật

Agent phải **đọc từng file trước khi quyết định**; bảng dưới là hướng dự kiến dựa trên tên file.

| Kelly (admin/lib) | Hướng xử lý |
|---|---|
| `session.ts`, `me.ts` | Xóa; thay bằng hook `useSession()` gọi `GET /auth/me` |
| `adminApi.ts`, `store.ts` | Xóa; thay bằng `api-client` + TanStack Query, một query key theo tài nguyên |
| `requests.ts`, `overview.ts`, `stats.ts`, `commonIssues.ts`, `library.ts`, `settings.ts`, `owners.ts`, `requestInfo.ts` | Nghiệp vụ/tính toán chuyển về `core` (`conversations`, `analytics`, `chatbot`, `saved-replies`, `identity`); web chỉ giữ view-model hiển thị |
| `chatEvents.ts`, `presence.ts`, `notifications.ts` | `EventSource` tới `GET /staff/events` (xem `API_CONTRACTS.md` §7) |
| `activity.ts` | Nguồn dữ liệu từ `audit`/activity feed của API; bỏ phần gắn `window.activity` |
| `urgencyRules.ts` | Quy tắc SLA là nghiệp vụ → `core/sla`; web chỉ hiển thị nhãn/màu |
| `time.ts`, `motion.ts`, `welcome.ts`, `sidebar.ts` | Giữ nếu thuần giao diện (kiểm tra không đọc dữ liệu giả) |
| `src/shared/api/index.ts` | Mỗi hàm `api.*` ↔ một endpoint ở `API_CONTRACTS.md` §9. Hàm nào chưa có endpoint: **tạo task backend trước**, không mock trong UI |
| `customer/chat/engine.ts` | **Bỏ**: bot chạy ở server (worker). Client chỉ gửi tin và nhận SSE |
| `customer/chat/{ChatContext,ChatLog,ChatPanel,bubbleOpen}` | Giữ phần giao diện/trạng thái hiển thị; dữ liệu từ `features/chat/api` |

Sau khi bỏ mock, dữ liệu dev lấy từ `pnpm db:seed` (seed ở `packages/database`), **không** từ MSW hay dữ liệu cố định trong component. MSW chỉ được dùng trong test.

## 6. Trang đăng nhập admin

`SignIn.tsx` của Kelly là giao diện mẫu; logic phải làm lại theo INV-1:
1. Nhập email → `POST /auth/lark/challenges`, hiển thị `matchCode` và "Đang chờ duyệt trong Lark".
2. Poll (hoặc SSE) `GET …/challenges/:id` mỗi 2 giây, dừng khi `APPROVED`, `REJECTED`, `EXPIRED`, hoặc khi rời trang.
3. `APPROVED` → gọi `POST …/complete` (tự động, chỉ một lần) → chuyển vào `/inbox`.
4. **Không** có nút hay đường tắt nào đăng nhập mà không đi qua đủ ba bước. Mọi trạng thái (từ chối, hết hạn, lỗi mạng) có giao diện rõ ràng và cho thử lại.

## 7. Thứ tự kéo (mỗi dòng ≥ 1 PR, mỗi PR một trang hoặc một nhóm nhỏ)

| Giai đoạn | Nội dung | Điều kiện trước |
|---|---|---|
| 0 | `tokens.css`, font (qua `next/font`), primitives dùng chung vào `packages/ui` | Skeleton (Bước 3) |
| 1 | Customer: `HelpHome`, `ServicePage`, `ArticlePage`, `NotFound` (chỉ đọc) | Endpoint `/public/help/*` |
| 2 | Customer: chat (`HeroChat`, `ChatPanel`, `ChatLog`), SSE | `conversations`, `chatbot`, outbox, worker |
| 3 | Admin: shell, điều hướng theo `side`, đăng nhập Lark | `identity` + webhook Lark |
| 4 | Admin: `Inbox`, `RequestDetail`, `ReplyBox`, `SplitView` | `conversations`, `staff` endpoints |
| 5 | Admin: `Escalated`, `Appeals`, `CommonIssues` | `escalations`, `appeals`, `chatbot` |
| 6 | Admin: `Overview`, `Library`, `Settings` | `analytics`, `saved-replies`, `admin` endpoints |

Mỗi PR chỉ kéo phần UI của trang đó cùng việc nối API; không kéo trước các trang chưa tới lượt.

## 8. Lệnh kiểm tra bắt buộc (phải sạch trước khi merge)

```bash
# Không còn đặc thù Vite/router/mock trong code của hai web
grep -rnE "import\.meta|BASE_URL|\?raw|react-router|basePath" apps/admin-web/src apps/customer-web/src
grep -rnE "window\.(api|activity)\b" apps/admin-web/src apps/customer-web/src
grep -rnE "shared/mock|shared/api|msw" apps/admin-web/src apps/customer-web/src

# Không lưu phiên/token/chat trong storage
grep -rnE "(local|session)Storage" apps/admin-web/src apps/customer-web/src   # mọi kết quả phải là khóa ecomdy.<app>.ui.*

# Web không chạm hạ tầng
grep -rnE "from ['\"](mongodb|ioredis|redis|bullmq|@ecomdy/(database|redis|core))" apps/admin-web apps/customer-web

# Không inline HTML/SVG không tin cậy
grep -rn "dangerouslySetInnerHTML" apps/admin-web/src apps/customer-web/src          # mỗi chỗ cần lý do + sanitize
```

Kèm `pnpm lint typecheck build boundaries` xanh.

## 9. Định nghĩa "xong" cho một trang được kéo

- Giao diện khớp tham chiếu (ảnh chụp trước/sau đính kèm trong PR; chênh lệch được nêu rõ).
- Dữ liệu từ API thật qua `api-client` + Zod; không dữ liệu giả; có trạng thái loading, rỗng và lỗi.
- Không còn mục nào ở §4 và §8.
- Hoạt động ở hai chế độ: production (gọi trực tiếp `NEXT_PUBLIC_API_URL`) và Preview (rewrites `/api/*`).
- Truy cập được bằng bàn phím, nhãn cho input/nút, không phụ thuộc chỉ vào màu.
- Admin: trang bị chặn đúng khi sai `side`/`role` (UX), và API cũng từ chối (kiểm bằng test của backend).
- Đã thêm endpoint/contract còn thiếu (qua quy trình ở `API_CONTRACTS.md` §8) và test phân quyền chéo partner nếu liên quan.
