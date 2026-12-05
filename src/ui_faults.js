// Tab "Lỗi": giao diện chế độ lỗi (B3).
import { tr } from './i18n.js';
import { FAULTS } from './faults.js';
import { getLang } from './i18n.js';

export class FaultPanel {
  constructor(app, root) { this.app = app; this.fm = app.ctl.faults; this.root = root; this.hints = {}; this.render(); }
  render() {
    const L = (o) => o[getLang()] || o.vi, fm = this.fm;
    const h = (tag, attrs = {}, ...kids) => { const e = document.createElement(tag); for (const [k, v] of Object.entries(attrs)) { if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v != null && v !== false) e.setAttribute(k, v === true ? '' : v); } for (const c of kids.flat()) if (c != null) e.append(c); return e; };
    this.root.innerHTML = '';
    const master = h('label', {}, h('input', { type: 'checkbox', 'data-key': 'FLT_MASTER', ...(fm.enabled ? { checked: '' } : {}), onchange: (e) => { fm.setEnabled(e.target.checked); this.render(); } }), ' ' + tr('flt.master'));
    const list = h('div', { class: 'fltlist' });
    for (const id of Object.keys(FAULTS)) {
      const f = FAULTS[id], on = fm.active.has(id), hid = fm.hidden && fm.hidden.has(id) && on;
      const hintBox = h('div', { class: 'fltmsg' }, ...(this.hints[id] || []).map((x) => h('div', {}, '💡 ' + L(x))));
      list.append(h('div', { class: 'fltitem' + (on ? ' on' : '') },
        h('label', {}, h('input', { type: 'checkbox', 'data-key': 'FLT_' + id, ...(on ? { checked: '' } : {}), ...(fm.enabled ? {} : { disabled: '' }), onchange: (e) => { fm.set(id, e.target.checked); if (fm.hidden) fm.hidden.delete(id); this.hints[id] = []; this.render(); } }), ' ', h('b', {}, hid ? tr('flt.hidden') + '???' : L(f.name)), fm.resolved.has(id) ? h('span', { class: 'chip on' }, tr('flt.resolved')) : null),
        on ? h('div', { class: 'fltsym' }, L(f.symptom)) : null,
        on ? h('button', { 'data-key': 'FLT_HINT_' + id, onclick: () => { const r = fm.nextHint(id); (this.hints[id] = this.hints[id] || []); if (!this.hints[id].includes(r.text)) this.hints[id].push(r.text); this.render(); } }, tr('flt.hint')) : null, on ? hintBox : null));
    }
    this.root.append(h('h4', {}, tr('flt.title')), master,
      h('div', { class: 'btnrow' }, h('button', { 'data-key': 'FLT_RANDOM', ...(fm.enabled ? {} : { disabled: '' }), onclick: () => { fm.random(); this.render(); } }, tr('flt.random')), h('button', { 'data-key': 'FLT_CLEAR', onclick: () => { fm.clearAll(); this.hints = {}; this.render(); } }, tr('flt.clear'))),
      list, h('div', { class: 'mchint' }, tr('flt.note')));
  }
  refresh() { const s = [...this.fm.active].join() + '|' + [...this.fm.resolved].join(); if (s !== this._s) { this._s = s; this.render(); } }
}
