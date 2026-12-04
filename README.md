# Phòng thí nghiệm Robot ảo v2

Bản số hóa (digital twin) của trạm Yaskawa trong phòng thí nghiệm: robot 6 trục kiểu MotoMINI, tủ YRC1000micro,
tay cầm lập trình, băng tải, cảm biến, khay, 4 thùng và camera 3D. Chạy hoàn toàn offline trong trình duyệt (WebGL2),
không dùng thư viện ngoài.

## Hai cách dùng

1. **Một tệp duy nhất**: mở `dist/robot-lab-v2.html` bằng Chrome/Edge/Firefox (nhấp đúp là chạy, không cần mạng).
2. **Mã nguồn** (ES module trong `src/`): cần một máy chủ tĩnh vì trình duyệt không cho nạp module từ `file://`:
   - `python -m http.server 8000` rồi mở <http://localhost:8000/index.html>, hoặc
   - dùng tiện ích Live Server của VS Code (chuột phải `index.html` → Open with Live Server).

Bản v1 không bị thay đổi.

## Cài đặt

Không cần cài gì cho việc chạy. Để kiểm thử cần **Node.js 18 trở lên**; để đóng gói cần **Python 3** (chỉ dùng thư viện chuẩn).

## Kiểm thử

```
node tests/run.mjs
```

| Tệp | Nội dung |
|---|---|
| `tests/test_robot.mjs` | Động học thuận/ngược: 2000 điểm ngẫu nhiên, FK của nghiệm IK phải trùng đích; 8 nghiệm; giới hạn khớp; va chạm bàn; điểm kỳ dị |
| `tests/test_sim.mjs` | Mô phỏng: servo/ENABLE, chạy tay, dừng khẩn, chương trình mẫu bài 2 và 3, HOLD/START, FWD, vật lý gắp thả, camera, mã PC bài 4 (4/4), báo lỗi đúng dòng, nút Dừng |
| `tests/test_i18n.mjs` | Mọi chuỗi giao diện có đủ tiếng Việt và tiếng Anh; 20 bước, mỗi phiếu có 5 mục |
| `tests/test_lab.mjs` | "Người dùng ảo" bấm phím tay cầm làm hết 4 bài, phải ra **20/20** |

Kiểm thử trong trình duyệt thật (Chrome không đầu, đi qua sự kiện chuột lên nút trên trang):

```
python -m http.server 8000 &
node tools/shot.mjs "http://localhost:8000/index.html?auto=all" shots/auto.png --waitfor="!!window.__result" --after="JSON.stringify(window.__result)"
```

Kết quả mong đợi: `{"ok":true,"done":20,"total":20,...}`. Các tham số URL dùng cho kiểm thử: `auto=all|b1..b4`, `skipwelcome=1`, `fresh=1`, `theme=dark`, `lang=en`, `view=1..5`, `open=b1..b4`.

## Đóng gói

```
python tools/build.py          # tạo dist/robot-lab-v2.html
```

## Cấu trúc

| Tệp | Vai trò |
|---|---|
| `src/config.js` | Hằng số: DH, giới hạn, HOME, bố trí trạm, I/O, tốc độ chạy tay |
| `src/math.js` | Ma trận 4×4, quay, RPY, góc-trục |
| `src/robot.js` | FK, IK giải tích cho cổ tay cầu (tối đa 8 nghiệm), giới hạn, va bàn, điểm kỳ dị |
| `src/sim.js` | `World`: servo, chạy tay, chuyển động MOVJ/MOVL, kẹp, vật lý, băng tải, cảm biến, camera, cờ sự kiện |
| `src/lab.js` | Ngôn ngữ lệnh, bộ thông dịch (PLAY/TEACH), tệp .txt, chương trình mẫu, API script PC |
| `src/pendant.js` | Logic tay cầm (phím, màn hình JOB/ROBOT/IN-OUT/HOME, thao tác INSERT/DELETE/MODIFY + ENTER) |
| `src/manual.js` | 4 phiếu thí nghiệm song ngữ, 20 bước tự chấm |
| `src/progress.js` | Theo dõi tiến độ |
| `src/autopilot.js` | Người dùng ảo (dùng cho kiểm thử) |
| `src/engine.js`, `src/station.js` | Bộ vẽ WebGL2 và cảnh 3D của trạm |
| `src/i18n.js`, `src/ui.js`, `src/main.js` | Song ngữ, giao diện, khởi động |

## Cách dùng nhanh

- Gạt TEACH → **SERVO ON READY** → giữ **ENABLE** (phím **Space**) → bấm phím chạy tay.
- Dạy điểm: chạy tay tới chỗ → **MOTION TYPE** → gõ tốc độ → **INSERT** → **ENTER**. DELETE, MODIFY cũng cần ENTER. **INFORM LIST** chọn DOUT/WAIT/TIMER/JUMP/nhãn.
- Phím tắt: `P` thu gọn tay cầm, `L` sáng/tối, `1`–`5` góc nhìn, kéo chuột để xoay (Shift+kéo để dịch), lăn chuột để zoom.
- Mỗi bước trong thẻ **Bài thí nghiệm** có nút **Chỉ chỗ bấm** làm các phím liên quan nháy viền cam.
- Chương trình lưu/mở dạng `.txt` (`//NAME`, `//POS`, `//INST`).

## Các giả định cần đối chiếu với phòng thí nghiệm thật

- Chưa có hình H01, H03, H04, H05: bố trí trạm, tên/màu nút ở tủ và số I/O là **giả định** theo đặc tả (OT#1 kẹp, OT#2 băng tải, OT#3–4 đèn; IN#1 cảm biến, IN#2 đang giữ vật, IN#3–8 công tắc). Sửa trong `src/config.js` (`IO`, `LAYOUT`) nếu khác hình H04.
- Các số DH (d1=170, a2=165, a3=20, d4=165, d6=100 mm), giới hạn khớp và HOME theo đặc tả, **không phải số liệu của hãng**; HOME theo đặc tả là (0, 0, 0, 0, −90, 0) độ, khác với tài liệu bài thực hành.
- Nút FWD ở TEACH chạy được mọi loại dòng lệnh (đơn giản hóa); thả ENABLE thì servo về trạng thái READY.
- Thông báo của robot trong nhật ký và dòng thông báo tay cầm hiển thị bằng tiếng Việt kể cả khi chọn EN.


## Kiểm tra trong trình duyệt (Chrome cài sẵn)

| Lệnh | Nội dung |
|---|---|
| `node tools/e2e.mjs` | Tự bấm tay cầm làm hết 4 bài trên `dist/`, in số bước đạt (phải 20/20) |
| `node tools/e2e_wrong.mjs` | Thao tác sai: chạy tay khi servo tắt, dừng khẩn rồi chạy tiếp, START khi chương trình rỗng, mã PC lỗi/vòng lặp vô hạn |
| `node tools/qa_shots.mjs` | Chụp 2 cỡ × sáng/tối × Việt/Anh vào `/tmp/qa`, tự dò tràn chữ và nút bị che |
| `node tools/flicker.mjs` | So các khung liên tiếp để dò chớp hình |

Lưu ý: vòng lặp trong mã PC không có `await` bị dừng sau 2 giây (chèn `__g()` vào thân vòng lặp có ngoặc nhọn). Vòng lặp không có ngoặc nhọn (ví dụ `while(x);`) không được bảo vệ.
