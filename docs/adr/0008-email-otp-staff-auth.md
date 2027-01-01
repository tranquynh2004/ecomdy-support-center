# ADR 0008: Đăng nhập staff bằng email OTP trên mọi môi trường

## Trạng thái

Chấp nhận. Thay thế phạm vi chỉ local của ADR 0007 và luồng đăng nhập Lark.

## Quyết định

- Admin, agent và partner đăng nhập bằng email và mã OTP 6 số, không mật khẩu.
- Khi có `RESEND_API_KEY` và `EMAIL_FROM`, mã được sinh ngẫu nhiên và gửi qua HTTPS API của Resend. Redis chỉ lưu mã đã băm.
- Mã cố định `LOCAL_STAFF_OTP` chỉ còn dùng khi `APP_ENV=local` và không cấu hình gửi email.
- Mỗi email xin mã tối đa một lần mỗi 60 giây. Email không tồn tại nhận phản hồi giống hệt.
- API gửi email trực tiếp, không chờ kết quả, để thời gian phản hồi không tiết lộ tài khoản. Lỗi gửi được ghi log.
- Admin đầu tiên được tạo bằng `seed:first-admin`.

## Hệ quả

- Production cần một tên miền đã xác minh với Resend.
- Gửi lỗi thì người dùng phải xin mã mới.
