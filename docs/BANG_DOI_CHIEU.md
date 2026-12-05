# Bảng đối chiếu 4 tờ PDF ↔ chương trình (v8)

Mỗi dòng là một mục "Yêu cầu x.y" / bước của tờ thí nghiệm. Cột cuối là bước tự chấm trong chương trình (id) — mỗi bước đều được người dùng ảo bấm phím / nút như sinh viên và kiểm bằng test_lab.mjs (48/48).

## Bài 1 (Vận hành robot) — 14 bước

| # | Mục trong tờ PDF | Cách làm trong chương trình (rút gọn) | Bước tự chấm |
|---|---|---|---|
| 1 | 4.1 Bước 1–4: chế độ Teach, hệ tọa độ, tốc độ, bật servo | Gạt khóa sang TEACH. Bấm COORD đổi hệ tọa độ, FAST / SLOW đổi tốc độ. Bấm SERVO ON READY (đèn SERVO ON nhấp nháy), giữ nhẹ ENABLE (Space) để… | b1s1 |
| 2 | 4.1 Bước 6: bật / tắt nam châm OUT#1 | Main menu → IN/OUT → General Purpose Output. Đưa con trỏ tới OUT#01 (nam châm), giữ INTERLOCK và nhấn SELECT để ON, làm lại để OFF.… | b1s2 |
| 3 | 4.1 Bước 7: về vị trí home (Work Home Pos) | Chạy tay robot ra khỏi HOME. Main menu → ROBOT → Work Home Pos, giữ FWD (servo bật, giữ ENABLE) tới khi mọi khớp bằng 0.… | b1s3 |
| 4 | Yêu cầu 1.1a: hệ Joint, tốc độ Trung bình, chạy từng khớp S, L, U, R, B, T | COORD tới JOINT, tốc độ MED. Giữ ENABLE và bấm từng cặp phím S±, L±, U±, R±, B±, T±. Quan sát để vẽ sơ đồ DH.… | b1s4 |
| 5 | Yêu cầu 1.1b: hệ Cartesian, trục X, Y, Z và Rx, Ry, Rz | COORD tới CARTESIAN. Chạy từng trục X, Y, Z, Rx, Ry, Rz. Nhận xét vị trí TCP khi xoay và hướng TCP khi tịnh tiến.… | b1s5 |
| 6 | Yêu cầu 1.1c: hệ Tool, so sánh với Cartesian | COORD tới TOOL. Chạy từng trục; so sánh phương và chiều chuyển động với hệ Cartesian khi cổ tay nghiêng.… | b1s6 |
| 7 | Yêu cầu 1.2a: gắp A1 thả vào B, gắp A2 thả vào C (bằng tay) | Bấm "Đặt vật 1.2a". Hệ Cartesian, gần vật giảm tốc Chậm / Rất chậm: hạ mặt nam châm chạm mặt trên vật, bật OUT#1 (INTERLOCK + SELECT), nâng … | b1s7 |
| 8 | Yêu cầu 1.2b: gắp A1, A2, A3 thả chồng ở B (bằng tay) | Bấm "Đặt vật 1.2b". Gắp lần lượt A1, A2, A3 thả chồng lên nhau ở B.… | b1s8 |
| 9 | Yêu cầu 2.1 – Teach: dạy các điểm theo Hình 13 | Main menu → VARIABLE → Position Variable. PAGE tới P000, SELECT kiểu ROBOT, đưa robot về HOME, MODIFY + ENTER. Làm tương tự P001, P002 (trên… | b1s9 |
| 10 | Yêu cầu 2.1 – Program: job MAIN, PICK-A1, PLACE-B | JOB → Create New Job: nhập tên bằng bàn phím trên màn hình, ENTER, EXECUTE. Dùng INFORM LIST, ←/→ + SELECT + số + ENTER để sửa thông số, INS… | b1s10 |
| 11 | Yêu cầu 2.1 – Test: giữ INTERLOCK + TEST START | Mở job MAIN (JOB → Select Job), con trỏ ở dòng đầu, servo bật, giữ ENABLE. Giữ INTERLOCK và TEST START tới khi chạy hết; buông TEST START là… | b1s11 |
| 12 | Yêu cầu 2.1 – Play: chạy tự động | Đặt lại vật ở A1. JOB → Select Job → MAIN. Gạt khóa sang PLAY, bấm SERVO ON READY (không cần ENABLE), START. HOLD để tạm dừng.… | b1s12 |
| 13 | Yêu cầu 2.2a: bật ngẫu nhiên I4, I5, I6 → gắp A1, A2, A3 xếp chồng ở B, xung 1 s ra Q4 | Đặt 3 vật (Đặt vật 1.2b), gạt I4…I7 về OFF. Viết thêm PICK-A2, PICK-A3 và các job thả ở P008, P009, P010; mỗi lần thả xong PULSE OT#(5) T=1.… | b1s13 |
| 14 | Yêu cầu 2.2b: thêm I7: OFF thả vào B (Q4), ON thả vào C (Q5) | Như 2.2a, thêm CALL JOB:PLACE-C IF IN#(8)=ON và PLACE-B IF IN#(8)=OFF; thả ở C xong PULSE OT#(6). Đổi I7 giữa các lần.… | b1s14 |

## Bài 2 (Robot ↔ Machine Controller) — 13 bước

| # | Mục trong tờ PDF | Cách làm trong chương trình (rút gọn) | Bước tự chấm |
|---|---|---|---|
| 1 | 3.1: thanh ghi và kiểu dữ liệu MP3300 | Thẻ MP3300 → mục Thanh ghi. Đọc bảng loại thanh ghi và kiểu dữ liệu. Nhập MW00000…MW00003 = 2C3D, 9AD4, 9DE6, C001 (hex), bấm Giải nghĩa để … | b2s1 |
| 2 | 3.2: tạo project và cấu hình Machine Controller (MPE720) | Mục MPE720: File → New Project (Series MP3000, Controller MP3300) → Create. Module Configuration: 218IFD giữ IP 192.168.1.1 / 255.255.255.0 … | b2s2 |
| 3 | 3.3: điền khung truyền bật servo, tắt servo, bắt đầu JOB | Mục Ethernet → Bảng 3.3: điền giá trị hex từng trường cho 3 cột (Little Endian), bấm Kiểm tra với khung.… | b2s3 |
| 4 | Yêu cầu 1.1: Ladder băng tải và bắt tay với robot | Viết Ladder (hoặc nạp mẫu 1.1) rồi bấm RUN: START (DI_0) chạy băng tải DO_0, STOP (DI_1) dừng; vật chắn DI_11 thì dừng và bật DO_1, hết chắn… | b2s4 |
| 5 | Yêu cầu 1.2 – Dạy điểm P000…P005 | VARIABLE → Position Variable: P000 Home; P001 trên điểm gắp vài cm; P002 điểm gắp trên băng tải; P003 điểm trung gian trên cao; P004 trên đi… | b2s5 |
| 6 | Yêu cầu 1.2 – Viết chương trình robot (5 bước) | Chờ ở P000; WAIT IN#(1)=ON và WAIT IN#(2)=OFF; P001 → P002, DOUT OT#(1) ON, P001; P003; P004 → P005, DOUT OT#(1) OFF; P003; PULSE OT#(3) T=0… | b2s6 |
| 7 | Yêu cầu 1.2 – Kiểm tra từng bước (giữ FWD, tốc độ LOW / MED) | Khóa ở TEACH, bật servo, giữ ENABLE. Trỏ tới từng dòng lệnh MOV và giữ FWD; tốc độ LOW hoặc MED.… | b2s7 |
| 8 | Yêu cầu 1.2 – Chạy chương trình (PLAY + START) | MP3300 RUN với Ladder 1.1, băng tải chạy. Gạt khóa sang PLAY, bật servo, START. Đặt vật lên băng tải; lấy vật khỏi mâm xoay rồi bật DI_24 để… | b2s8 |
| 9 | 4.2.1: cấu hình 218IFD (Easy setting) và nạp | Mục Ethernet: Node Port IP 192.168.1.1x (x = vị trí robot 1…6), Port No 10040, UDP, BIN, protocol None → File → Save (218IFD). Mục MPE720: S… | b2s9 |
| 10 | 4.2.2: tạo struct header (Import .csv, MAxxxxx) | User structure → Import → HighSpeedEthernetFunctionHeader.csv. Đặt Variable Name và Register MAxxxxx; điền giá trị khung bật servo, bấm Kiểm… | b2s10 |
| 11 | 4.2.3: thông số hàm MSG-SNDE | Dev-Type 16, Pro-Type 02, Cir-No 01, Ch-No 01; SENDER_DATA_ADR = xxxxx của MAxxxxx; DATA_SIZE 18.… | b2s11 |
| 12 | Yêu cầu 2.1a: Robot On bật / tắt servo robot qua Ethernet | Khóa tay cầm ở REMOTE. Ladder: cạnh lên DI_3 (Robot On) đảo M1; M1 = 1 thì ML(xxxxx+32) = 1, ngược lại = 2; bật MSG.EXECUTE; Complete hoặc E… | b2s12 |
| 13 | Yêu cầu 2.1b: bật DI-31 thì chạy chương trình robot | Ladder: cạnh lên DI_31 đổi Command 0x86, Instance 1, dữ liệu 1 (Start JOB) rồi Execute. Robot ở REMOTE, servo bật (2.1a). Gạt DI_31 (I7 I/O … | b2s13 |

## Bài 3 (Servo + Machine Controller) — 13 bước

| # | Mục trong tờ PDF | Cách làm trong chương trình (rút gọn) | Bước tự chấm |
|---|---|---|---|
| 1 | 3.1: cấu hình SVC, Fixed Parameter, Setting Parameter | MPE720: tạo project; Module Configuration: 218IFD, LIO-04 như Bài 2; SVC → servopack SGD7S (03H, 04H, 05H) → File → Save; Axis0101–0103 → Fi… | b3s1 |
| 2 | Yêu cầu 1.1: MP0001 về zero mâm xoay (cách 19, DI-10) | Axis Variable A1: Creep Speed 50, Speed Reference 50, Travel Distance 360, Input Signal DI-10 → Ghi. Ladder: DI_10 → A1.ZeroPointReturn.Inpu… | b3s2 |
| 3 | Yêu cầu 1.2: MP0002 quay mâm 90° mỗi khi DI-12 bật | WHILE SB1==1; IOW DI_12==1; INC; MOV[A1]900; ABS; IOW DI_12==0; WEND; → chạy, tạo xung DI-12 bằng OUT#3 của robot.… | b3s3 |
| 4 | Yêu cầu 1.3a: Servo On (DI-02) bật / tắt tất cả servo, đèn DO-16…18 | Ladder: cạnh lên DI_02 đảo M2; M2 → A1.ServoOn (OB80000), B1.ServoOn, C1.ServoOn; A1/B1/C1.Running → DO_16/17/18. Nhấn Servo On hai lần.… | b3s4 |
| 5 | Yêu cầu 1.3b: Start / Stop băng tải, cảm biến DI-11, DO-01 | Như Yêu cầu 1.1 Bài 2: Start (DI-0) chạy DO-0, Stop (DI-01) dừng; vật chắn DI-11 thì dừng và bật DO-01, hết chắn thì chạy lại, tắt DO-01.… | b3s5 |
| 6 | Yêu cầu 1.3c: Start / Stop chương trình Motion, lỗi → DO-19 nhấp nháy, Robot On reset | Start (DI-0) chạy MP0002, Stop (DI-01) dừng (SystemPause). Lỗi CPU (SB402, SB403), Motion (Status.Alarm, Status.SystemPause) hoặc servo ([A1… | b3s6 |
| 7 | Yêu cầu 2.1: giới hạn mềm B1, C1 (Fixed Parameter) | B1: Positive 1 mm, Negative −280 mm; C1: Positive 1 mm, Negative −60 mm → Ghi. Save to Project, Ctrl + S, Nạp + Save to Flash, chờ xong rồi … | b3s7 |
| 8 | Yêu cầu 2.2: MPM001 về zero C1 trước rồi B1, đèn DO-25, DO-26 | Axis Variable B1, C1: Creep 20, Reference 20, Travel 0, Input DI-08 / DI-04 (và khai báo InputSignal trong Ladder). MPM001: ZRN[C1]0; DO_26=… | b3s8 |
| 9 | Yêu cầu 2.3a: MPM002 phối hợp mâm xoay và thanh trượt (8 bước) | 1) C1→GL100 rồi B1→GL200; 2) chờ DI-12; 3) mâm xoay 90°; 4) C1→GL102, bật DO-05, C1→GL100; 5) B1→GL202; 6) C1→GL104, tắt DO-05, C1→GL100; 7)… | b3s9 |
| 10 | Yêu cầu 2.3b: bật DI-24 → MPM001 về zero | Ladder: DI_24 → MPM001.START. Bật servo, gạt DI-24 (I0 I/O Box).… | b3s10 |
| 11 | Yêu cầu 2.3c: DI-25 chạy / dừng, DI-26 tạm dừng / tiếp tục MPM002, DO-19, DI-31 reset | Ladder: DI_25 → MPM002.START, NOT DI_25 → STOP; DI_26 → PAUSE; lỗi → DO_19 nhấp nháy; cạnh lên DI_31 → AlarmReset / AlarmClear. Gạt DI-25, D… | b3s11 |
| 12 | Yêu cầu 2.4: tìm tọa độ GL bằng Test Run (Jog) | 1) Bật servo, DI-24 về zero (DO-24, 25, 26 sáng). 2) Tắt servo, tắt DI-24. 3) Tắt Ladder (Enable/Disable). 4) Test Run → Agree → chọn B1 hoặ… | b3s12 |
| 13 | Yêu cầu 3: robot chạy chương trình như Bài 2, phối hợp mâm xoay và thanh trượt | Bật lại Ladder 2.3, robot chạy job Bài 2 (PLAY, START), bật DI-25. Robot thả vật lên mâm → xung OT#3 (DI-12) → mâm xoay 90° → thanh trượt lấ… | b3s13 |

## Bài 4 (Robot ↔ máy tính) — 8 bước

| # | Mục trong tờ PDF | Cách làm trong chương trình (rút gọn) | Bước tự chấm |
|---|---|---|---|
| 1 | 2.3: ví dụ khung đọc trạng thái (0x72) và ghi thanh ghi (0x79) | Robot ở REMOTE, Connect. Bấm Đọc trạng thái; nhập Register No và giá trị, bấm Ghi rồi Đọc. Xem bảng Giải mã các trường: Attribute 0x00, Serv… | b4s0 |
| 2 | Yêu cầu 1: giao diện, kết nối UDP tới robot | Trên tay cầm gạt sang REMOTE. Ở thẻ Lập trình PC, mục Giao tiếp robot - máy tính: IP 192.168.1.13, Port 10040, File Port 10041, bấm Connect.… | b4s5 |
| 3 | Yêu cầu 2 (4.2.1): bật servo từ máy tính | Bấm Servo On (gói Command 0x83, Instance 2, dữ liệu 1). Xem khung gửi / nhận ở mục Gói UDP: Status 0 là thành công.… | b4s6 |
| 4 | Yêu cầu 2 (4.2.2): đi tới vị trí cho trước | Bấm Go Home. Rồi nhập X, Y, Z, Roll, Pitch, Yaw và Speed, chọn Link Abs hoặc Line Abs, bấm Set Position.… | b4s7 |
| 5 | Yêu cầu 2 (4.2.3): tăng tiến theo từng trục | Đặt DISTANCE và SPEED bằng thanh trượt, bấm các nút +X, −X, +Z... (Line Inc). Mỗi lần robot đi thêm đúng DISTANCE.… | b4s8 |
| 6 | Yêu cầu 2 (4.2.4): đọc toạ độ không gian | Chờ robot dừng rồi bấm Get Position.… | b4s9 |
| 7 | Yêu cầu 2 (4.2.5): đọc toạ độ khớp (xung → độ) | Bấm Get Joint. Xung đổi sang độ theo tỉ lệ: S 34816/30, L 102400/90, U 51200/90, R, B, T 10204/30 xung/độ.… | b4s10 |
| 8 | Yêu cầu 2 (4.2.6): động học thuận và kiểm chứng | Giữ robot đứng yên, bấm Get Position rồi Get Joint rồi Calculate Forward kinematic. So kết quả với Current Position.… | b4s11 |

## Bài mở rộng (không chấm) — 4 bước

| # | Mục trong tờ PDF | Cách làm trong chương trình (rút gọn) | Bước tự chấm |
|---|---|---|---|
| 1 | Đặt 4 vật và chụp bằng camera | Bấm "4 vật" (hoặc "Vật lên khay" 4 lần), rồi bấm "Chụp camera".… | bxs1 |
| 2 | Chạy chương trình PC đầu tiên | Ở thẻ Lập trình PC, gõ print(JSON.stringify(robot.joints())) và bấm Chạy.… | bxs2 |
| 3 | Điều khiển robot từ mã | Nạp mã mẫu (nút "Mã mẫu") rồi đọc kỹ cách đổi toạ độ camera sang đế; bấm Chạy.… | bxs3 |
| 4 | Phân loại đúng 4 vật | Để mã chạy hết. Có lỗi thì xem dòng báo lỗi trong trình soạn và sửa.… | bxs4 |

