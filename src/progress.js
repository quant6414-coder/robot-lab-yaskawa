// ============================================================================
// progress.js - Theo dõi tiến độ 4 bài thí nghiệm (mọi bước). Không dùng DOM.
// update(world) được gọi mỗi khung hình: bước nào đạt điều kiện thì đánh dấu
// xong (không bao giờ bị bỏ đánh dấu khi trạm bị đặt lại). Lưu/nạp bằng JSON.
// ============================================================================
import { SHEETS } from './manual.js';

export class Progress {
  constructor() { this.done = {}; this.onDone = null; }
  isDone(id) { return !!this.done[id]; }
  /** Bước đầu tiên chưa xong của một bài (hoặc null nếu xong hết). */
  current(sheetId) {
    const s = SHEETS.find((x) => x.id === sheetId);
    return s.steps.find((st) => !this.done[st.id]) || null;
  }
  update(world) {
    for (const s of SHEETS) {
      for (const st of s.steps) {
        if (this.done[st.id]) continue;
        // chỉ chấm bước đang mở (các bước trước đã xong) để đúng thứ tự thực hành
        if (this.current(s.id) !== st) break;
        let ok = false;
        try { ok = !!st.check(world); } catch (e) { ok = false; }
        if (ok) {
          this.done[st.id] = Date.now();
          if (this.onDone) this.onDone(st, s);
        }
      }
    }
  }
  count(sheetId) {
    const list = sheetId ? SHEETS.filter((s) => s.id === sheetId) : SHEETS.filter((s) => s.graded !== false);
    let n = 0, total = 0;
    for (const s of list) for (const st of s.steps) { total++; if (this.done[st.id]) n++; }
    return { done: n, total };
  }
  reset() { this.done = {}; }
  toJSON() { return this.done; }
  load(obj) { this.done = obj && typeof obj === 'object' ? { ...obj } : {}; }
}
