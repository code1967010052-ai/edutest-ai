# EduTest AI - Hướng dẫn đưa trang web lên mạng

## Bước 1: Kiểm tra 2 dịch vụ trên Firebase Console (`edutest-ai-ca2d3`)
1. **Cloud Firestore**: Vào *Databases & Storage -> Firestore* -> nhấn **Create database** -> chọn **Start in test mode** -> **Create**.
2. **Authentication**: Vào *Security -> Authentication* -> nhấn **Get started** -> tab **Sign-in method** -> bật **Anonymous** -> **Save**.

## Bước 2: Đưa lên mạng miễn phí bằng Vercel (Khuyên dùng)
1. Giải nén thư mục `edutest-ai` này.
2. Tải thư mục lên một kho **GitHub** (có thể để chế độ Private).
3. Truy cập **https://vercel.com**, đăng nhập bằng GitHub -> chọn **Add New Project** -> chọn kho `edutest-ai` -> nhấn **Deploy**.
4. Sau khoảng 1 phút, Vercel sẽ cấp cho bạn đường dẫn online chính thức (`https://edutest-ai-xxx.vercel.app`).

## Bước 3: Đăng nhập Quản trị viên lần đầu
- Truy cập trang web của bạn.
- Chọn tab **Giáo viên / Quản trị**:
  - Tên đăng nhập: `Admin`
  - Mật khẩu: `CodeHarry10@`
- Sau khi vào trong, mở mục **Quản trị hệ thống** ở menu bên trái để đổi Tên đăng nhập và Mật khẩu mới theo ý muốn.
