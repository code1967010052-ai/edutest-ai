import React, { useEffect } from 'react';

export function getLegalPageKind(pathname = '') {
  const clean = String(pathname || '').replace(/\/+$/, '').toLowerCase();
  if (clean === '/privacy') return 'privacy';
  if (clean === '/terms') return 'terms';
  return null;
}

export const LEGAL_EFFECTIVE_DATE = '23/12/2026';

export function PrivacyContent() {
  return (
    <div className="space-y-6 text-[15px] leading-relaxed text-slate-700">
      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-[#0F1E3D]">1. Giới thiệu chung</h2>
        <p>
          <strong>EduTest AI</strong> (truy cập tại <code>https://edutest-ai-one.vercel.app</code>) là nền tảng web hỗ trợ
          giáo viên và cơ sở giáo dục biên tập đề kiểm tra, quản lý lớp học, giao bài và chấm điểm trực tuyến cho học sinh.
          Chính sách bảo mật này giải thích trung thực cách hệ thống thu thập, sử dụng, lưu trữ, bảo vệ và cho phép xóa dữ liệu
          theo đúng kiến trúc kỹ thuật thực tế đang vận hành.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-[#0F1E3D]">2. Các loại dữ liệu hệ thống xử lý</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Dữ liệu tài khoản Giáo viên &amp; Quản trị viên:</strong> Tên đăng nhập, mã băm mật khẩu một chiều
            (<code>SHA-256</code> — hệ thống không lưu mật khẩu dạng văn bản thuần), họ tên hiển thị, ngày sinh (nếu khai báo),
            vai trò và mã đơn vị công tác (trường học, trung tâm hoặc dạy tự do).
          </li>
          <li>
            <strong>Dữ liệu tài khoản Học sinh:</strong> Mã học sinh do giáo viên/đơn vị cấp (học sinh <strong>không bắt buộc</strong>{' '}
            cung cấp địa chỉ Gmail hay email cá nhân), họ tên, lớp học, trạng thái kích hoạt và mã băm mật khẩu (<code>SHA-256</code>).
          </li>
          <li>
            <strong>Dữ liệu Đề thi &amp; Học liệu:</strong> Tiêu đề đề thi, môn học, khối lớp, câu hỏi, phương án trả lời, đáp án,
            thang điểm, lời giải, kịch bản nghe (Audio Script), tệp văn bản/PDF/DOCX giáo viên tải lên để tách đề, hình ảnh minh họa
            (trích xuất từ đề gốc, cắt vùng hoặc tải lên) và tệp âm thanh bài nghe (MP3, M4A, WAV, OGG).
          </li>
          <li>
            <strong>Dữ liệu Bài làm &amp; Nhật ký phòng thi:</strong> Câu trả lời của học sinh, hình ảnh chụp bài làm tự luận (nếu học sinh
            tải lên), điểm số, nhận xét của giáo viên, thời điểm bắt đầu/nộp bài, số lượt phát tệp nghe. Khi giáo viên bật chế độ
            giám sát phòng thi, trình duyệt ghi nhận sự kiện chuyển tab, rời cửa sổ làm bài hoặc thoát toàn màn hình kèm mốc thời gian
            để giáo viên tham khảo (hệ thống <strong>không</strong> tự động quay camera hay thu âm lén thiết bị của học sinh).
          </li>
          <li>
            <strong>Dữ liệu lưu cục bộ trên trình duyệt:</strong> <code>localStorage</code> dùng để duy trì phiên đăng nhập hiện tại và
            lưu tạm tiến độ làm bài phòng khi mất kết nối mạng (tự xóa tiến độ tạm sau khi nộp bài); <code>IndexedDB</code> dùng để lưu
            bản nháp biên tập đề thi cục bộ trên thiết bị của giáo viên; cookie bảo mật <code>HttpOnly; Secure; SameSite=Strict</code>{' '}
            dùng để xác thực phiên làm việc của giáo viên với các API máy chủ.
          </li>
        </ul>
      </section>

      <section className="space-y-2 rounded-2xl border border-blue-200 bg-blue-50/60 p-4 sm:p-5">
        <h2 className="text-lg font-extrabold text-[#0B4FBE]">
          3. Sử dụng Google Drive API &amp; Tuân thủ Chính sách Dữ liệu Người dùng của Google (Limited Use)
        </h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Mục đích sử dụng:</strong> EduTest AI sử dụng Google Drive API trên tài khoản Google Drive do chủ hệ thống quản trị
            kết nối để lưu trữ và truyền phát các tệp âm thanh bài nghe (Listening), đồng thời hỗ trợ hạ tầng lưu trữ tệp học liệu của
            hệ thống khi được quản trị viên kích hoạt. Giáo viên và học sinh sử dụng EduTest AI thông thường <strong>không cần</strong>{' '}
            cấp quyền truy cập vào tài khoản Google Drive cá nhân của mình.
          </li>
          <li>
            <strong>Phạm vi quyền truy cập tối thiểu (OAuth Scope):</strong> Hệ thống chỉ yêu cầu phạm vi{' '}
            <code style={{ overflowWrap: "anywhere" }}>https://www.googleapis.com/auth/drive.file</code>. Với phạm vi này, EduTest AI <strong>chỉ truy cập và thao tác trên
            các thư mục, tệp tin do chính ứng dụng EduTest AI tạo ra</strong>; ứng dụng không yêu cầu quyền xem, đọc, sửa đổi hay xóa
            các tệp tin cá nhân khác có sẵn trên Google Drive.
          </li>
          <li>
            <strong>Lưu trữ &amp; Truyền phát tệp:</strong> Các tệp do ứng dụng tạo ra trên Google Drive không được mở liên kết công khai
            tự do trên Internet mà được đọc và truyền phát qua API máy chủ của EduTest AI trên kết nối HTTPS/TLS. Thông tin xác thực OAuth
            của máy chủ được lưu trong biến môi trường phía server, không đưa vào mã nguồn giao diện trình duyệt.
          </li>
          <li>
            <strong>Nguyên tắc Giới hạn Sử dụng dữ liệu từ Google API (Limited Use):</strong> Đối với dữ liệu và tệp tin xử lý qua phạm vi{' '}
            <code>drive.file</code> của Google Drive API, EduTest AI áp dụng nguyên tắc <strong>Giới hạn sử dụng (Limited Use)</strong>{' '}
            theo định hướng của{' '}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-blue-700 underline"
            >
              Chính sách dữ liệu người dùng của Dịch vụ API Google (Google API Services User Data Policy)
            </a>
            : dữ liệu chỉ được dùng trong phạm vi vận hành chức năng lưu trữ và phát học liệu phục vụ dạy học, kiểm tra trên EduTest AI;
            hệ thống <strong>không</strong> bán dữ liệu này cho bên thứ ba, <strong>không</strong> sử dụng cho mục đích quảng cáo/tiếp thị
            và <strong>không</strong> dùng để huấn luyện các mô hình AI tổng quát bên ngoài.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-[#0F1E3D]">4. Dịch vụ hạ tầng &amp; Xử lý AI tùy chọn</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Google Firebase (Authentication &amp; Cloud Firestore):</strong> Lưu trữ cấu trúc tài khoản, đơn vị, lớp học, đề thi,
            bài giao và kết quả làm bài, đồng bộ dữ liệu thời gian thực qua kết nối HTTPS.
          </li>
          <li>
            <strong>Vercel:</strong> Hạ tầng lưu trữ giao diện web tĩnh và vận hành các hàm API máy chủ (Serverless Functions).
          </li>
          <li>
            <strong>Google Gemini API (Tùy chọn theo thao tác giáo viên):</strong> Chỉ khi giáo viên chủ động bấm sử dụng tính năng AI hỗ trợ
            nhận diện cấu trúc hoặc gợi ý câu hỏi từ văn bản/hình ảnh đề thi, nội dung tài liệu đó mới được gửi qua kết nối mã hóa tới
            Gemini API để phân tích.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-[#0F1E3D]">5. Chia sẻ dữ liệu &amp; Lưu ý minh bạch về bảo mật</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            EduTest AI <strong>không bán, cho thuê hoặc trao đổi</strong> dữ liệu cá nhân của giáo viên và học sinh cho bất kỳ bên thứ ba
            thương mại hay mạng quảng cáo nào.
          </li>
          <li>
            <strong>Phạm vi hiển thị trong ứng dụng:</strong> Đề thi riêng chỉ hiển thị trong phạm vi quản lý của giáo viên/đơn vị tạo đề
            và các học sinh được giao bài; khi giáo viên chủ động chọn chia sẻ đề vào <em>Kho đề chung</em>, nội dung đề thi đó sẽ hiển thị
            cho các giáo viên khác trên hệ thống để tham khảo dạy học.
          </li>
          <li>
            <strong>Lưu ý trung thực về mức độ bảo vệ &amp; giới hạn kỹ thuật hiện tại:</strong> Hệ thống áp dụng các biện pháp bảo vệ kỹ
            thuật ở mức hiện có (truyền tải HTTPS/TLS, băm mật khẩu một chiều <code>SHA-256</code>, xác thực cookie phiên{' '}
            <code>HttpOnly</code> và giới hạn tần suất cho các API tải tệp), nhưng <strong>không tuyên bố hoặc cam kết hệ thống bảo mật
            hoàn toàn</strong> trước mọi rủi ro kỹ thuật. Hiện tại tầng đồng bộ cơ sở dữ liệu thời gian thực đang sử dụng phiên kết nối
            trình duyệt của Firebase kết hợp kiểm soát phân tách theo đơn vị ở tầng ứng dụng (chưa áp dụng mã hóa đầu-cuối nội dung đề thi
            và đang trong lộ trình nâng cấp quy tắc phân quyền cơ sở dữ liệu chi tiết). Vì vậy, người dùng <strong>không tải lên hệ thống
            các thông tin bí mật nhà nước, số CCCD, hồ sơ y tế, tài chính hoặc dữ liệu nhạy cảm ngoài phạm vi học tập</strong>.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-[#0F1E3D]">6. Lưu trữ, Thu hồi quyền &amp; Xóa dữ liệu</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            <strong>Trên giao diện EduTest AI:</strong> Giáo viên có quyền trực tiếp chỉnh sửa hoặc xóa các đề thi, bản nháp, thư mục,
            lớp học và tài khoản học sinh thuộc phạm vi quản lý của mình. Giáo viên cũng có thể xóa bản nháp lưu cục bộ trên trình duyệt.
          </li>
          <li>
            <strong>Thu hồi quyền Google OAuth:</strong> Chủ hệ thống kết nối Google Drive có thể kiểm tra hoặc thu hồi quyền truy cập của
            ứng dụng bất kỳ lúc nào tại trang{' '}
            <a
              href="https://myaccount.google.com/permissions"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-blue-700 underline"
            >
              Quản lý quyền truy cập Tài khoản Google
            </a>
            . Ngay khi thu hồi, máy chủ EduTest AI sẽ ngừng toàn bộ quyền tạo và đọc tệp trên Google Drive đó.
          </li>
          <li>
            <strong>Yêu cầu hỗ trợ xóa tài khoản / dữ liệu:</strong> Giáo viên hoặc phụ huynh/học sinh cần xóa tài khoản và dữ liệu
            liên quan trong hệ thống có thể gửi yêu cầu tới quản trị viên đơn vị trường học/trung tâm nơi cấp mã hoặc quản trị viên vận hành EduTest AI.
          </li>
        </ul>
      </section>
    </div>
  );
}

export function TermsContent() {
  return (
    <div className="space-y-6 text-[15px] leading-relaxed text-slate-700">
      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-[#0F1E3D]">1. Chấp nhận Điều khoản sử dụng</h2>
        <p>
          Khi đăng ký tài khoản, đăng nhập hoặc sử dụng nền tảng <strong>EduTest AI</strong> (
          <code>https://edutest-ai-one.vercel.app</code>), giáo viên, quản trị viên và học sinh xác nhận đã đọc, hiểu và đồng ý tuân thủ
          các Điều khoản sử dụng này cùng với <a href="/privacy" className="font-semibold text-blue-700 underline">Chính sách bảo mật</a> của hệ thống.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-[#0F1E3D]">2. Mục đích &amp; Đối tượng sử dụng</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            EduTest AI được cung cấp cho mục đích hỗ trợ dạy học, biên tập đề kiểm tra, tổ chức làm bài trực tuyến, luyện tập và đánh giá
            kết quả học tập tại trường học, trung tâm ngoại ngữ/bồi dưỡng và lớp học cá nhân.
          </li>
          <li>
            Tài khoản học sinh do giáo viên hoặc đơn vị quản lý khởi tạo và cấp mã; đối với học sinh tiểu học và trung học cơ sở, việc sử dụng
            nền tảng được thực hiện dưới sự hướng dẫn và giám sát của giáo viên và phụ huynh.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-[#0F1E3D]">3. Trách nhiệm về Tài khoản &amp; Bảo mật thông tin đăng nhập</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            Giáo viên và học sinh có trách nhiệm giữ bí mật mật khẩu, mã kích hoạt lần đầu và mã xác nhận đặt lại mật khẩu một lần; không
            chia sẻ tài khoản cá nhân cho người khác sử dụng chung.
          </li>
          <li>
            Khi sử dụng máy tính chung tại phòng máy nhà trường, người dùng cần bấm <strong>Đăng xuất</strong> và đóng trình duyệt sau khi
            hoàn thành ca thi hoặc phiên biên tập đề.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-[#0F1E3D]">4. Quyền sở hữu học liệu &amp; Trách nhiệm kiểm duyệt nội dung</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            Giáo viên và đơn vị tạo đề giữ quyền sở hữu đối với các đề thi, hình ảnh, tệp âm thanh và tài liệu gốc do mình biên soạn và tải lên,
            đồng thời chịu trách nhiệm bảo đảm tài liệu tải lên không vi phạm bản quyền hoặc quy định pháp luật hiện hành.
          </li>
          <li>
            Các công cụ nhận diện cấu trúc tài liệu tự động (PDF/DOCX) và gợi ý từ AI chỉ đóng vai trò hỗ trợ kỹ thuật. Giáo viên có trách nhiệm
            kiểm tra lại nội dung câu hỏi, hình ảnh, tệp nghe, đáp án và thang điểm trước khi xuất bản hoặc giao bài kiểm tra chính thức.
          </li>
          <li>
            Khi giáo viên chủ động chọn chia sẻ đề thi lên <em>Kho đề chung</em>, giáo viên đồng ý cho phép các giáo viên khác trên hệ thống
            xem và tham khảo phục vụ công tác giảng dạy phi thương mại.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-[#0F1E3D]">5. Quy định trung thực trong kiểm tra &amp; Hành vi bị nghiêm cấm</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            Học sinh phải tự lực, trung thực khi làm bài kiểm tra. Đối với bài thi bật giám sát, các thao tác rời màn hình, chuyển tab hoặc
            thoát toàn màn hình đều được ghi nhận vào biên bản bài nộp để giáo viên xem xét xử lý theo quy chế lớp học.
          </li>
          <li>
            <strong>Nghiêm cấm:</strong> Tải lên mã độc, tệp tin trái pháp luật hoặc nội dung không phù hợp với môi trường giáo dục; cố tình
            vượt hạn mức tải tệp, dò quét mật khẩu đề thi, can thiệp trái phép vào dữ liệu của giáo viên/học sinh hoặc đơn vị khác.
          </li>
          <li>
            Quản trị viên có quyền tạm khóa hoặc thu hồi quyền tải tệp đối với các tài khoản vi phạm quy định sử dụng hoặc gây quá tải bất thường cho hệ thống.
          </li>
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="text-lg font-extrabold text-[#0F1E3D]">6. Giới hạn dịch vụ &amp; Thay đổi điều khoản</h2>
        <ul className="list-disc pl-5 space-y-1.5">
          <li>
            EduTest AI phụ thuộc vào kết nối Internet của người dùng và hoạt động của các hạ tầng đám mây bên thứ ba (Vercel, Google Firebase,
            Google Drive API, Google Gemini API). Hệ thống nỗ lực duy trì tính ổn định và cơ chế lưu tạm tiến độ trên trình duyệt, nhưng không
            cam kết dịch vụ không bao giờ bị gián đoạn do bảo trì hoặc sự cố hạ tầng ngoài tầm kiểm soát.
          </li>
          <li>
            Giáo viên được khuyến nghị lưu giữ bản gốc các tệp đề thi (Word/PDF/MP3) trên máy tính cá nhân bên cạnh bản lưu trên nền tảng.
          </li>
          <li>
            Điều khoản sử dụng và Chính sách bảo mật có thể được cập nhật khi hệ thống bổ sung tính năng hoặc nâng cấp kiến trúc bảo mật;
            phiên bản mới nhất luôn được công bố công khai tại <code>/terms</code> và <code>/privacy</code>.
          </li>
        </ul>
      </section>
    </div>
  );
}

export default function LegalPage({ kind = 'privacy' }) {
  const isPrivacy = kind !== 'terms';
  const title = isPrivacy ? 'Chính sách bảo mật' : 'Điều khoản sử dụng';

  useEffect(() => {
    document.title = `${title} – EduTest AI`;
  }, [title]);

  return (
    <div className="min-h-screen bg-[#EEF4FE] text-[#0F1E3D] py-6 sm:py-10 px-4 sm:px-6">
      <div className="max-w-4xl mx-auto space-y-5">
        <header className="bg-white rounded-3xl border border-[#DCE7FA] shadow-sm p-5 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <a
              href="/"
              className="inline-flex items-center gap-2 text-sm font-bold text-[#0D6EFD] hover:text-[#084298] transition"
            >
              <span>← Trang chủ / Đăng nhập EduTest AI</span>
            </a>
            <nav aria-label="Liên kết pháp lý" className="flex items-center gap-2 text-xs sm:text-sm font-bold">
              <a
                href="/privacy"
                aria-current={isPrivacy ? 'page' : undefined}
                className={`px-3 py-1.5 rounded-full transition ${
                  isPrivacy ? 'bg-[#0D6EFD] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Chính sách bảo mật
              </a>
              <a
                href="/terms"
                aria-current={!isPrivacy ? 'page' : undefined}
                className={`px-3 py-1.5 rounded-full transition ${
                  !isPrivacy ? 'bg-[#0D6EFD] text-white' : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Điều khoản sử dụng
              </a>
            </nav>
          </div>

          <div className="pt-4 space-y-1.5">
            <div className="text-xs font-extrabold uppercase tracking-wider text-[#0D6EFD]">
              EduTest AI • Nền tảng Kiểm tra &amp; Đánh giá Trực tuyến
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#0F1E3D]">{title}</h1>
            <p className="text-xs sm:text-sm text-slate-500">
              Cập nhật lần cuối: {LEGAL_EFFECTIVE_DATE} • Áp dụng cho hệ thống EduTest AI
            </p>
          </div>
        </header>

        <main className="bg-white rounded-3xl border border-[#DCE7FA] shadow-sm p-5 sm:p-8">
          {isPrivacy ? <PrivacyContent /> : <TermsContent />}
        </main>

        <footer className="text-center text-xs text-slate-500 py-3 space-x-3">
          <span>© EduTest AI</span>
          <span>•</span>
          <a href="/" className="font-semibold text-blue-700 hover:underline">Trang chủ</a>
          <span>•</span>
          <a href="/privacy" className="font-semibold text-blue-700 hover:underline">Chính sách bảo mật</a>
          <span>•</span>
          <a href="/terms" className="font-semibold text-blue-700 hover:underline">Điều khoản sử dụng</a>
        </footer>
      </div>
    </div>
  );
}
