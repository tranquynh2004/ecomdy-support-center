# REVIEW_CHECKLIST.md — Tiêu chí duyệt PR

Dành cho Architect/reviewer khi duyệt code của các agent khác, và cho chính agent tự kiểm trước khi mở PR. Căn cứ: `CLAUDE.md` (quy tắc, INV), `ARCHITECTURE.md`, `API_CONTRACTS.md`, `MIGRATION_PULL.md`.

> Trạng thái: đã duyệt. Các lệnh `pnpm …` đã có từ Bước 3.

## 1. Mức độ nghiêm trọng

| Mức | Ý nghĩa | Hệ quả |
|---|---|---|
| **BLOCKER** | Vi phạm INV, bảo mật, mất/rò dữ liệu, phá ranh giới, CI đỏ | Không merge. Trả lại toàn bộ |
| **MAJOR** | Sai nghiệp vụ, thiếu test bắt buộc, thiếu index/migration, sai contract | Phải sửa trước khi merge |
| **MINOR** | Khó bảo trì, đặt tên, trùng lặp nhỏ | Sửa trong PR hoặc mở issue có thời hạn |
| **NIT** | Sở thích | Không chặn |

Quyết định: không có BLOCKER và MAJOR → **Approve**. Có MAJOR → **Request changes**. Có BLOCKER → **Reject**, kèm lý do và mã tham chiếu (INV-x / mục trong checklist).

## 2. Cổng tự động (phải xanh, không bàn cãi)

- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` (app bị ảnh hưởng) xanh; log được dán trong PR.
- [ ] `pnpm boundaries` xanh (ma trận import ở `CLAUDE.md` §4).
- [ ] Các lệnh `grep` ở `MIGRATION_PULL.md` §8 sạch (với PR chạm web).
- [ ] Không có file `.env*` thật, khóa, token, dữ liệu khách trong diff (`git diff --stat` và quét bí mật).
- [ ] Không có `console.log`, `debugger`, `.only`, `.skip` bị bỏ sót.

## 3. Phạm vi và quy trình

- [ ] Khớp task: đúng mã task, chỉ sửa trong đường dẫn được phép, không "tiện tay" sửa chỗ khác.
- [ ] PR nhỏ, một mục tiêu (≈ ≤ 400 dòng; vượt thì phải có lý do hoặc tách).
- [ ] Mô tả PR có: mục tiêu, cách kiểm thử, ảnh chụp (UI), ảnh hưởng contract/index/migration/env.
- [ ] Việc thuộc danh sách "cần phê duyệt" (`CLAUDE.md` §8) đã có phê duyệt bằng văn bản trước đó.
- [ ] Mẫu tự review (§12) đã điền đầy đủ, không để trống mục "không áp dụng" mà không giải thích.

## 4. Ranh giới và kiến trúc

- [ ] Web không import `database/redis/core`, không `mongodb/ioredis/bullmq`; không import chéo `admin-web` ↔ `customer-web` (**BLOCKER**).
- [ ] Controller mỏng: không truy vấn Mongo, không nghiệp vụ nằm trong controller hay trong React component.
- [ ] Module trong `core` chỉ dùng cổng `index.ts` của module khác; không đọc collection của module khác; không `$lookup` xuyên module.
- [ ] Không phụ thuộc vòng; không `forwardRef` thay cho thiết kế.
- [ ] Không thêm dependency mà chưa được duyệt; nếu có, ghi lý do/kích thước/giấy phép.
- [ ] Một quy tắc nghiệp vụ chỉ ở một nơi (`core`), không sao chép giữa `api` và `worker`.

## 5. Bảo mật và phân quyền (BLOCKER nếu sai)

- [ ] Endpoint mới thuộc đúng nhóm route; guard khai báo quyền; từ chối mặc định.
- [ ] Quyền kiểm qua `can()`; không `if (role === …)` rải rác.
- [ ] **Scope partner**: scope lấy từ principal, không từ input; repository bắt buộc `Scope`; tài nguyên ngoài scope trả `404` (INV-3).
- [ ] **Có test phân quyền chéo**: partner A không đọc/sửa được dữ liệu partner B; agent partner không gọi được `admin`/`side=ECOMDY`; cookie chat không dùng được ở `staff/admin` và ngược lại (INV-2).
- [ ] Đăng nhập Lark: không có đường nào cấp session ngoài `complete`; callback không `Set-Cookie`; `complete` dùng cập nhật nguyên tử và kiểm cookie `login` (INV-1). Có test cho: chưa duyệt, hết hạn, dùng lại lần hai, cookie sai.
- [ ] Cookie đúng thuộc tính (`HttpOnly; Secure; SameSite=Lax; Path=/`, không `Domain`, tiền tố `__Host-` ở staging/production).
- [ ] Request thay đổi dữ liệu có kiểm Origin + `X-Requested-With` + `Content-Type` (CSRF).
- [ ] Input ngoài đi qua Zod; không tin dữ liệu từ client về `partnerId`, `role`, `side`, `status`.
- [ ] Không log PII/secret; response không lộ field nội bộ (hash token, `larkOpenId`, stack trace).
- [ ] Không `dangerouslySetInnerHTML`/`eval`/`new Function` với dữ liệu không tin cậy; SVG partner không inline.
- [ ] Rate limit có ở `auth` và `public` mới thêm.
- [ ] Upload (nếu có): kiểm loại/kích thước, lưu ngoài web root, tên file không do client quyết định.

## 6. Dữ liệu MongoDB

- [ ] Collection mới thuộc đúng một module; tên `snake_case` số nhiều; field `camelCase`.
- [ ] Mọi query mới có index phù hợp (đính kèm kết quả `explain` hoặc giải thích); index của collection có scope bắt đầu bằng `partnerId`.
- [ ] Index chỉ tạo/sửa qua migration; migration đánh số, idempotent, không sửa migration đã merge, an toàn khi chạy song song với app cũ (expand/contract).
- [ ] Transaction chỉ dùng cho ghi dữ liệu + outbox (INV-7); ngắn; không gọi mạng bên trong.
- [ ] Chuyển trạng thái dùng cập nhật có điều kiện/`version` (INV-6); không đọc-rồi-ghi không bảo vệ.
- [ ] Document ≠ DTO: có bước map; không trả thẳng document.
- [ ] Danh sách có phân trang cursor và `limit` tối đa; không tải cả collection vào bộ nhớ.
- [ ] Không mảng nhúng tăng không giới hạn (tin nhắn, log) trong một document.
- [ ] TTL index có chủ đích và thời hạn hợp lý (đặc biệt `webhook_events` ≥ cửa sổ gửi lại của provider).

## 7. Contract và API

- [ ] Thay đổi `contracts` đi trước; chỉ tương thích ngược (`API_CONTRACTS.md` §8); thay đổi phá vỡ có phê duyệt.
- [ ] Hình dạng response/lỗi/phân trang đúng quy ước; mã lỗi ổn định đã khai báo trong `contracts/errors`.
- [ ] `POST` tạo mới từ khách có `Idempotency-Key`; xung đột trạng thái trả `409 INVALID_STATE_TRANSITION`.
- [ ] Web parse response bằng Zod; không `as` ép kiểu dữ liệu API.
- [ ] `API_CONTRACTS.md` §9 được cập nhật khi thêm/sửa endpoint.

## 8. Outbox, webhook, worker, AI agent

- [ ] Không publish queue trực tiếp từ HTTP handler; sự kiện đi qua `outbox_events` cùng transaction (INV-7).
- [ ] Consumer idempotent, chịu được giao trùng và sai thứ tự; có test chạy hai lần liên tiếp cho cùng một sự kiện.
- [ ] Relay dùng claim nguyên tử + lease; xử lý lỗi có backoff, `DEAD` và cảnh báo; `correlationId` được truyền.
- [ ] Webhook: xác thực chữ ký **trước** khi xử lý, unique index chống trùng, ack nhanh, xử lý bất đồng bộ (INV-8); có test cho chữ ký sai và sự kiện trùng.
- [ ] Redis: key do `@ecomdy/redis/keys` dựng, có TTL, đúng namespace theo môi trường; lock có token và giải phóng an toàn; **không** dựa vào Redis cho tính đúng (INV-6).
- [ ] Job mới đã được duyệt, khai báo khóa idempotency, concurrency, retry, tắt gracefully.
- [ ] AI agent (INV-9): principal riêng, quyền tối thiểu, giới hạn bước/thời gian/chi phí, dừng khi có người xử lý, đầu ra qua Zod, hành động nhạy cảm cần người duyệt, có `agent_runs` + `audit_logs`, PII được che trước khi gửi nhà cung cấp.
- [ ] Mọi sự kiện thuộc INV-10 đều ghi `audit_logs`.

## 9. Frontend

- [ ] Không logic nghiệp vụ trong web; không lưu token/session/chat trong storage (chỉ tùy chọn UI với khóa `ecomdy.<app>.ui.*`).
- [ ] `admin-web`: dữ liệu có xác thực chỉ lấy ở client; có trạng thái `loading`, `rỗng`, `lỗi`, `hết phiên (401)`.
- [ ] `customer-web`: nội dung công khai SSR/ISR hợp lý; chat dùng SSE và bù tin khi kết nối lại.
- [ ] `'use client'` ở mức nhỏ nhất; không đọc `window`/storage lúc import module (hydration).
- [ ] Không còn dấu vết Vite/react-router/mock (xem `MIGRATION_PULL.md` §4, §8).
- [ ] Truy cập được (bàn phím, nhãn, tương phản); không chỉ dựa vào màu.
- [ ] Hoạt động ở Preview (rewrites) lẫn production (gọi trực tiếp).

## 10. Kiểm thử

- [ ] Nghiệp vụ mới có test đơn vị ở `core` (không cần DB cho phần domain).
- [ ] Test tích hợp với MongoDB thật (replica set) và Redis cho: transaction + outbox, claim/lease, unique index webhook, state machine.
- [ ] Có test cho đường lỗi và biên (hết hạn, trùng, sai scope, sai trạng thái), không chỉ đường thuận.
- [ ] Test không phụ thuộc thứ tự/thời gian thực (dùng đồng hồ giả); không flake.
- [ ] Bug fix có test tái hiện lỗi.

## 11. Quan sát, vận hành, tài liệu

- [ ] Log có cấu trúc kèm `requestId`/`correlationId`, mức log hợp lý, không PII.
- [ ] Biến môi trường mới: có trong `.env.example`, validate bằng Zod, đã được duyệt, nêu rõ cho từng môi trường.
- [ ] Thay đổi hành vi → cập nhật `ARCHITECTURE.md`/`API_CONTRACTS.md`; quyết định mới → ADR.
- [ ] Thay đổi CI/Docker/deploy → có mô tả rollback.
- [ ] Không còn `TODO` không gắn issue.

## 12. Mẫu tự review mà agent phải dán vào PR

```markdown
### Tự review
- Task: <mã> · Phạm vi đường dẫn: <đã tuân thủ / ngoại lệ + lý do>
- Lệnh đã chạy: lint ☐ typecheck ☐ test ☐ boundaries ☐ build ☐   (dán kết quả)
- Ranh giới (§4): <không vi phạm / mô tả>
- Quyền & scope (§5): <endpoint thêm/đổi, nhóm route, quyền, test phân quyền chéo: tên file test>
- INV bị chạm: <INV-x … / không>   Cách bảo đảm: <…>
- Dữ liệu (§6): <collection/index/migration mới; explain của query chính>
- Contract (§7): <thay đổi contracts; có tương thích ngược không>
- Outbox/Webhook/Worker/AI (§8): <áp dụng / không áp dụng + lý do>
- Env/dependency mới: <không / danh sách + chỗ đã được duyệt>
- Việc chưa làm hoặc rủi ro còn lại: <…>
```

## 13. Lý do từ chối thường gặp (tra nhanh)

| Lý do | Mức | Tham chiếu |
|---|---|---|
| Web truy cập DB/Redis hoặc import chéo | BLOCKER | INV-4, CLAUDE §4 |
| Callback Lark hoặc nút bấm tự cấp session | BLOCKER | INV-1 |
| Cookie chat/admin dùng lẫn lộn | BLOCKER | INV-2 |
| Truy vấn dữ liệu partner không có Scope / thiếu test chéo partner | BLOCKER | INV-3 |
| Publish queue trực tiếp từ HTTP; ghi dữ liệu và outbox khác transaction | BLOCKER | INV-7 |
| Webhook không xác thực chữ ký / không chống trùng | BLOCKER | INV-8 |
| Lưu token/chat trong storage; log PII | BLOCKER | CLAUDE §6 |
| Chuyển trạng thái đọc-rồi-ghi không điều kiện | MAJOR | INV-6 |
| Query mới không có index; migration sửa lại sau merge | MAJOR | §6 |
| Trả document DB làm response | MAJOR | CLAUDE §6 |
| Contract đổi phá vỡ không có phê duyệt | MAJOR | API_CONTRACTS §8 |
| Còn `import.meta`, `react-router`, mock trong code web | MAJOR | MIGRATION_PULL §4 |
| Thiếu mẫu tự review / thiếu log chạy lệnh | MAJOR | §3 |
