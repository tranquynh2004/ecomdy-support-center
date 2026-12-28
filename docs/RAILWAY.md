# Railway: staging (B0)

Hướng dẫn dựng staging cho `api` và `worker` trên Railway, nối vào Vercel Preview, và nghiệm thu. Mọi thao tác trên Railway **chưa được chạy thử** bởi người viết (xem mục 8); nghiệm thu ở mục 6 là cách xác nhận.

```
GitHub Actions: deploy-backend.yml
  gate: chờ check ci-ok xanh ─▶ railway up (api trước, worker sau)
Railway project · environment "staging"
  ├─ api      Dockerfile apps/api · pre-deploy: migrate · healthcheck /ready · có domain public
  ├─ worker   Dockerfile apps/worker · không domain
  ├─ redis    template Redis
  └─ mongo    PHẢI là replica set (mục 1)
Vercel Preview ── rewrite /api/* ──▶ domain public của api
```

## 1. Đọc trước: MongoDB trên Railway

Outbox (INV-7) cần transaction nhiều document, mà MongoDB chỉ có tính năng này trên **replica set**. Theo hiểu biết của người viết, template MongoDB một-click của Railway là một `mongod` đơn lẻ (không phải replica set). Hãy tự xác nhận trong Template Marketplace trước khi dựa vào nó.

Bạn không cần tin vào phỏng đoán: **preflight là trọng tài.** Lệnh pre-deploy của `api` (và `api`/`worker` khi khởi động) ở staging/production từ chối chạy nếu Mongo không phải replica set, hoặc node đang nối không phải primary, hoặc một transaction thử không commit được. Deploy sẽ dừng ngay với thông báo rõ, trước khi ghi bất kỳ dữ liệu nào.

| Phương án | Ưu | Nhược |
|---|---|---|
| **A. MongoDB Atlas** (khuyến nghị) | Replica set, backup, giám sát có sẵn; chỉ cần connection string | Cần cho phép IP của Railway (kiểm tra tùy chọn IP outbound cố định của Railway; nếu không có thì phải mở rộng allowlist, bù bằng mật khẩu mạnh); kiểm tra giới hạn của tier (staging dùng tier nhỏ được, production dùng tier có backup) |
| **B. Mongo chạy trên Railway** (template cộng đồng hoặc tự dựng) | Một nhà cung cấp, mạng nội bộ | Bạn tự chịu failover, backup, nâng cấp. Phải đáp ứng đủ: replica set đã `initiate`, bật xác thực, có volume, **không** mở TCP proxy công khai. Người viết không cung cấp Dockerfile Mongo vì không thể chạy thử |

URI mẫu (`directConnection=true` tránh lỗi khám phá thành viên khi host nội bộ khác tên đã đăng ký):
`mongodb://USER:PASS@mongo.railway.internal:27017/?directConnection=true&authSource=admin` (phương án B) hoặc chuỗi `mongodb+srv://...` của Atlas.

Trước ngày launch (30–31/12): dù chọn gì, production cần backup định kỳ đã được thử khôi phục.

## 2. Tạo trên Railway

1. Tạo project. Tạo environment `staging` (sau này thêm `production`); tên phải khớp với tên workflow truyền vào.
2. **Redis:** thêm template Redis, đặt tên service `redis`. Kiểm tra `CONFIG GET maxmemory-policy` là `noeviction` (BullMQ yêu cầu) hoặc chưa đặt `maxmemory`.
3. **MongoDB:** theo mục 1; lấy ra `MONGODB_URI`.
4. **Service `api`:** *Empty Service*, **không** nối GitHub. Nếu nối GitHub, Railway sẽ tự deploy mỗi lần push và bỏ qua cổng CI cùng phê duyệt của GitHub Environments. Trong Settings:
   - Config-as-code: đường dẫn file `/apps/api/railway.json` (đã chứa builder, Dockerfile, pre-deploy, healthcheck). Nếu không dùng file, đặt tay: Builder = Dockerfile, Dockerfile Path = `apps/api/Dockerfile`, Pre-deploy Command = `node node_modules/@ecomdy/database/dist/migrate/cli.js`, Healthcheck Path = `/ready`, timeout 120.
   - Networking: tạo domain (generated hoặc `api-staging.<domain>`). Ghi lại để dùng ở mục 4 và 5.
5. **Service `worker`:** *Empty Service*; config-as-code `/apps/worker/railway.json`; **không** tạo domain.
6. **Token:** Project Settings → Tokens → tạo *project token* cho environment `staging`. Giá trị này là `RAILWAY_TOKEN` ở mục 4.

## 3. Biến môi trường (staging)

| Biến | api | worker | Ghi chú |
|---|---|---|---|
| `APP_ENV` | `staging` | `staging` | |
| `MONGODB_URI` | ✔ | ✔ | Bí mật |
| `MONGODB_DB` | `ecomdy_staging` | `ecomdy_staging` | |
| `REDIS_URL` | `${{redis.REDIS_URL}}` | cùng | Cú pháp tham chiếu của Railway; tên service là `redis`. Xác nhận tên biến mà template Redis cung cấp |
| `CORS_ORIGINS` | ✔ | | Ví dụ `https://customer-web-*-<team>.vercel.app,https://admin-web-*-<team>.vercel.app`. Wildcard chỉ khớp một nhãn host và **bị cấm ở production** |
| `COOKIE_PREFIX` | `__Host-` | | Bắt buộc ở staging: validate sẽ từ chối giá trị khác |
| `COOKIE_SECURE` | `true` | | Như trên |
| `TRUST_PROXY_HOPS` | `1` | | Số proxy phía trước API (Railway edge). Đặt sai thì IP khách (rate limit) sai; kiểm tra lại khi đã có endpoint công khai |
| `LOG_LEVEL` | `info` | `info` | |

Không đặt `API_PORT`: API dùng `PORT` do Railway cấp (thứ tự: `API_PORT`, `PORT`, 4000). Nếu bước domain yêu cầu chọn *target port*, chọn đúng cổng này.

## 4. GitHub

Với mỗi Environment `api-staging` và `worker-staging`:
- Secret `RAILWAY_TOKEN` (project token của environment `staging`).
- Variable `DEPLOY_TARGET` = `railway`.
- Riêng `api-staging`: variable `API_PUBLIC_URL` = domain public ở mục 2 (không có dấu `/` ở cuối).

Repository variable `RAILWAY_CLI_VERSION`: để trống ở lần chạy đầu (workflow cảnh báo và dùng bản mới nhất), ghim phiên bản sau khi một lần deploy chạy được.

Với production: tạo `api-production`, `worker-production` **kèm required reviewers trước lần chạy đầu tiên**, cùng bộ secret/variable (token của environment `production` bên Railway).

## 5. Nối Vercel Preview

Ở cả hai project (`customer-web`, `admin-web`), chỉ cho môi trường **Preview**:
- `NEXT_PUBLIC_API_BASE_URL` = `/api/v1`
- `API_PROXY_TARGET` = `https://<domain-api-staging>` (không có `/` ở cuối)

Redeploy Preview (giá trị `NEXT_PUBLIC_*` nhúng lúc build). Kiểm tra rewrite:

```bash
curl -s https://<preview-url>/api/v1/nope
# mong đợi: {"error":{"code":"NOT_FOUND","message":"...","requestId":"..."}}  (từ API, không phải trang 404 của Next)
```

Lưu ý: `/health` và `/ready` nằm ngoài `/api/v1` nên không đi qua rewrite. Nếu Vercel Deployment Protection đang bật cho Preview, `curl` sẽ nhận trang đăng nhập/401; dùng trình duyệt hoặc secret bypass của Vercel.

## 6. Chạy lần đầu và nghiệm thu B0

Actions → *Deploy backend (api, worker)* → Run workflow → environment `staging`, app `both`. Thứ tự: `gate` (chờ CI) → `api` → `worker`.

- [ ] Log pre-deploy của `api` có `[preflight] replica set "..." is primary and a transaction committed`, rồi `[migrate] applying 202612221200_baseline_infrastructure_indexes ...`, rồi `[migrate] done (1 applied, 0 already up to date)`.
- [ ] `curl https://<domain-api-staging>/ready` trả `{"status":"ok","checks":{"mongo":true,"redis":true}}`.
- [ ] Collection `_migrations` có bản ghi `_id: "202612221200_baseline_infrastructure_indexes"`. Xem bằng Atlas Data Explorer, hoặc (Mongo trên Railway) bật TCP proxy tạm thời, truy vấn bằng `mongosh`, rồi **tắt ngay**.
- [ ] Chạy workflow lần hai: log ghi `0 applied, 1 already up to date`.
- [ ] Log `worker` có `worker started`.
- [ ] Lệnh `curl` ở mục 5 trả envelope từ API.
- [ ] Tab Deployments của GitHub hiển thị `api-staging` và `worker-staging` thành công.

## 7. Sự cố thường gặp

| Triệu chứng | Nguyên nhân | Cách xử lý |
|---|---|---|
| Pre-deploy fail: `not running as a replica set` | Mongo đơn lẻ | Dùng replica set (mục 1) |
| `not the primary of replica set` | URI trỏ vào node phụ | Trỏ vào primary với `directConnection=true`, hoặc dùng URI replica set đầy đủ |
| Process thoát ngay, log `Invalid environment configuration` | Thiếu/sai biến; thông báo liệt kê **tất cả** biến sai | Sửa biến, deploy lại |
| Healthcheck thất bại | `/ready` trả `mongo` hoặc `redis` là `false`; hoặc sai cổng | Xem body của `/ready`; kiểm tra mạng nội bộ và `PORT` |
| Job `gate` thất bại hoặc hết giờ | `ci-ok` chưa xanh cho commit này | Sửa CI; chạy lại workflow |
| `railway up` báo chưa xác thực | Token không phải project token của đúng environment | Tạo lại token; kiểm tra `RAILWAY_TOKEN` trong GitHub Environment |
| Trình duyệt báo CORS | `CORS_ORIGINS` không khớp origin của Preview | Chỉnh mẫu wildcard theo đúng tên project Vercel |

## 8. Chưa kiểm chứng

- **Mọi thao tác phía Railway:** cú pháp và cờ của `railway up`, tên trường trong `railway.json`, đường dẫn file config, tên biến của template Redis, số hop proxy. Nếu CLI khác đi, chỉ cần sửa `.github/actions/deploy-railway/action.yml`.
- **Đường thành công của preflight trên replica set thật:** đã có unit test với đối tượng giả; lần chạy thật đầu tiên là job `packages` của CI (Mongo replica set), kiểm tra log của nó.
- **Phát hiện bản mới:** poll `/ready` chỉ xác nhận dịch vụ đang khỏe, không chứng minh đó là bản vừa deploy (Railway giữ bản cũ chạy cho tới khi bản mới qua healthcheck). Xem trạng thái deployment trên Railway.
- **Phương án dự phòng** nếu adapter CLI khó dùng: tích hợp GitHub gốc của Railway (có *Wait for CI* và *Watch Paths*). Đổi lại mất cổng phê duyệt production của GitHub Environments.
