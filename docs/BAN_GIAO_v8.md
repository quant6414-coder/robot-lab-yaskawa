# Bàn giao robot-lab v8

## 1. Việc đã làm (A → C)
| Phần | Nội dung | Kiểm thử |
|---|---|---|
| A | Đối chiếu 4 PDF (docs/BANG_DOI_CHIEU.md): 48 bước chấm + 4 bước bài mở rộng; sửa 2 chương trình mẫu bị va chạm; sửa 3 lỗi chỉ lộ ra trên trình duyệt | test_lab 48/48; trình duyệt b1–bx đạt |
| B1 | Tab "Biểu đồ I/O": IN#, OT#, DI/DO, servo, JOB, ALARM; cửa sổ 2–60 s, con trỏ A/B, đo độ rộng xung (OT#3 = 100 ms, Q4 = 1.000 s); sửa lỗi xung lệch 1 bước | test_iochart 3 |
| B2 | Nút KIỂM TRA cạnh START: lỗi theo dòng + gợi ý sửa (21 loại) | test_checker 16 |
| B3 | Tab "Chế độ lỗi": 6 lỗi, gợi ý 3 mức, bật / tắt được | test_faults 9 |
| B4 | Xuất báo cáo Word (.docx) theo mục 5 của từng bài, không cần thư viện | test_report 6 (+ mở bằng LibreOffice) |
| B5 | Phiếu thao tác trên trạm thật (in được), tick + ghi chú + bảng khác biệt | test_stationsheet 10 |
| C | tools/fuzz.mjs: 300–500 lượt có seed mỗi bài, ~10% thao tác sai / lỗi gài | bảng bên dưới |

## 2. Kết quả kiểm thử
| Bộ | Kết quả |
|---|---|
| test_robot / test_sim / test_b1 / test_mc / test_i18n / test_static | 11 / 18 / 28 / 38 / 352 khóa + 52 bước / đạt |
| test_iochart / test_checker / test_faults / test_report / test_stationsheet | 3 / 16 / 9 / 6 / 10, tất cả đạt |
| test_lab (người dùng ảo bấm phím) | b1 14, b2 13, b3 13, b4 8, bx 4 = 48/48 |
| Trình duyệt (autopilot) | b1, b2, b3, b4, bx đạt, không lỗi console |

Fuzz (seed gốc 1000, giữ nguyên điều kiện kiểm tra):
| Bài | Số lượt (có sai / lỗi gài) | Đạt | Dừng |
|---|---|---|---|
| b1 | 346 (40) | 338 | 200 lượt liên tiếp không có loại lỗi mới |
| b2 | 300 (34) | 298 | như trên |
| b3 | 300 (34) | 293 | như trên |
| b4 | 300 (34) | 300 | như trên |

Các loại lỗi còn lại (bài – yêu cầu – mong đợi – thực tế – seed):
| Bài – yêu cầu | Mong đợi | Thực tế | Seed |
|---|---|---|---|
| b1 – 2.1 | Checker báo lỗi khi điểm gắp dạy quá cao (mô phỏng không gắp được) | Checker báo MAGNET_MISS (nay là lỗi) nhưng điều kiện kiểm tra chỉ đếm danh sách loại lỗi cố định | 1139 |
| b1 – 2.1 (lỗi gài vật lệch) | Không hút được và vật còn ở ô A1 | Không hút được; vật lệch quá lớn nên rời khỏi ô A1 | 1145 |
| b2 – 2.1a | Struct sai thì không bật được servo | Servo vẫn bật (struct chỉ là bảng kiểm, lệnh thật do Ladder MOV ghi) | 1015 |
| b3 – 1.2 | Xung DI-12 ngắn hơn chu kỳ quét bị bỏ sót | Có lượt vẫn đếm đủ (bắt được xung hay không tùy pha quét) | 1019 |

Bốn dòng này chưa sửa vì sai khác nằm ở điều kiện kiểm tra, không nới điều kiện khi chưa có ý kiến. Đã sửa trong chương trình và thêm test hồi quy: độ lệch vật của lỗi gài lớn hơn tầm hút (24–31 mm), hút trượt là LỖI.

## 3. Danh sách giả định
Mã alarm 4315 (va chạm), 5600 (servo), 0xA9 (không thấy zero input), PULSE LIMIT là mã giả định · hệ USER song song hệ BASE · PL chỉ lưu · MPE720 / Ladder / Motion / Ethernet rút gọn, I/O chỉ hoạt động sau khi cài project · ML(x+32) và DATA_SIZE lệch nhau trong PDF · Request ID và ACK giả định · bố cục thanh trượt (beam y 300, x0 235, điểm thả (190, 105), khay (−5, 150)) · MPM002 tự xóa DO_02 · zero input DI-08 / DI-04 theo mục 2.2 · OB80000 / IB80001 chỉ cho A1 · thanh ghi 0x79 · tên hàm thư viện chỉ để hiển thị · đơn vị Motion 0.1 · cảm biến băng tải và công tắc là "người vận hành ảo" khi chạy KIỂM TRA · khóa REMOTE bị gài ở PLAY trong chế độ lỗi.

## 4. Sự cố trong lúc làm
src/station.js (vẽ 3D) bị ghi đè nhầm bởi phiếu trạm thật; đã khôi phục từ bản v7 và so ảnh chụp trước / sau giống nhau; file phiếu đổi tên stationsheet.js. Cảnh 3D chưa vẽ riêng khay thanh trượt như config.slideTray có thể khác bản trước ở chi tiết nhỏ.
