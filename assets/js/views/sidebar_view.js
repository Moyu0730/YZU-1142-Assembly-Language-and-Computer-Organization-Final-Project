/**
 * SidebarView (MVC: View) - testcase summary, view controls, edit toolbar and block table.
 * Renders from FloorplanModel / ViewState / CommandHistory and forwards user intent to AppController.
 */
import { groups, caseWeight, isFixed, isPre } from '../core/engine.js';
import { LAYOUTS } from '../core/floorplan_model.js';
import { COLOR_STRATEGIES } from './color_strategies.js';
import { hardIssues } from './floorplan_renderer.js';
import { $, esc, fmt, sigPct, boundaryText } from '../utils.js';

export class SidebarView {
  constructor(model, view, history, app) {
    Object.assign(this, { model, view, history, app });
    this.#bindControls();

    model.on('change', ({ type }) => {
      if (type === 'case') this.#renderCase();
      if (type !== 'params') { this.#renderTabs(); this.#renderStatus(); this.#renderEditButtons(); }
    });
    history.on('change', () => this.#renderEditButtons());
    view.on('change', patch => { if ('selected' in patch) this.#renderSelection(); });
  }

  #bindControls() {
    const { view, app } = this;
    $('selColor').innerHTML = Object.entries(COLOR_STRATEGIES).map(([key, s]) => `<option value="${key}">${s.label}</option>`).join('');
    $('selColor').value = view.colorMode;
    $('selColor').addEventListener('change', e => view.set({ colorMode: e.target.value }));

    document.querySelectorAll('[data-layer]').forEach(input => {
      input.checked = view.layers[input.dataset.layer];
      input.addEventListener('change', () => view.set({ layers: { ...view.layers, [input.dataset.layer]: input.checked } }));
    });

    $('segLayout').addEventListener('click', e => {
      const tab = e.target.closest('[data-layout]');
      if (tab) app.setLayout(tab.dataset.layout);
    });
    $('tbody').addEventListener('click', e => {
      const row = e.target.closest('tr');
      if (row) app.select(+row.dataset.i);
    });
    $('bUndo').addEventListener('click', () => app.undo());
    $('bReset').addEventListener('click', () => app.resetLayout());
    $('bExport').addEventListener('click', () => app.exportSolution());
  }

  #renderCase() {
    const tc = this.model.testcase, count = f => tc.cons.filter(f).length;
    const pins = tc.pins.filter(p => !(p[0] === -1 && p[1] === -1)).length;
    const stat = (value, label) => `<div class="stat"><b>${value}</b><span>${label}</span></div>`;
    $('caseTitle').innerHTML = `<div class="eyebrow">目前測資</div><div class="case-name">${esc(tc.name || '未命名測資')}</div>`;
    $('stats').innerHTML = [
      stat(tc.n, '區塊'), stat(pins, 'Pins'), stat(tc.b2b.length + tc.p2b.length, 'Nets'),
      stat(count(c => c[1] !== 0), 'Preplaced'), stat(count(c => c[0] !== 0 && c[1] === 0), 'Fixed'), stat(count(c => c[4] !== 0), 'Boundary'),
      stat(groups(2, tc).length, 'MIB 群組'), stat(groups(3, tc).length, 'Grouping'), stat(sigPct(caseWeight(tc.n)), '總分權重'),
    ].join('');
    $('tposNote').hidden = !!tc.tpos;

    const typeTag = i => isPre(tc, i) ? '<span class="tag tag-pre" title="Preplaced">P</span>'
      : isFixed(tc, i) ? '<span class="tag tag-fixed" title="Fixed-shape">F</span>'
        : '<span class="tag tag-soft" title="Soft">S</span>';
    const constraintTags = c => (c[2] ? `<span class="tag" title="MIB 群組 ${c[2]}">M${c[2]}</span>` : '')
      + (c[3] ? `<span class="tag" title="Grouping 群組 ${c[3]}">G${c[3]}</span>` : '')
      + (c[4] ? `<span class="tag" title="Boundary bitmask ${c[4]}">${boundaryText(c[4])}</span>` : '');
    $('tbody').innerHTML = tc.area.map((a, i) =>
      `<tr data-i="${i}"><td>${i}</td><td class="num">${fmt(a, 2)}</td><td>${typeTag(i)}</td><td>${constraintTags(tc.cons[i])}</td><td class="st"></td></tr>`).join('');
  }

  #renderTabs() {
    const { model } = this;
    $('segLayout').innerHTML = model.availableLayouts.map(key =>
      `<button role="tab" data-layout="${key}" aria-selected="${key === model.activeKey}" title="${LAYOUTS[key].description}">`
      + `${LAYOUTS[key].label}${model.isEdited(key) ? '<span class="edited" title="已編輯">•</span>' : ''}</button>`).join('');
  }

  #renderEditButtons() {
    $('bUndo').disabled = !this.history.canUndo;
    $('bReset').disabled = !this.model.isEdited();
  }

  #renderStatus() {
    const res = this.model.result, issues = hardIssues(res);
    const softMiss = new Set(res.bnd.filter(b => !b.ok).map(b => b.i));
    document.querySelectorAll('#tbody tr').forEach(row => {
      const i = +row.dataset.i;
      row.querySelector('.st').innerHTML = issues.has(i) ? '<span class="dot bad" title="違反 hard constraint"></span>'
        : softMiss.has(i) ? '<span class="dot warn" title="未滿足 boundary"></span>' : '';
    });
    this.#renderSelection(false);
  }

  #renderSelection(scroll = true) {
    const selected = this.view.selected;
    document.querySelectorAll('#tbody tr').forEach(row => row.classList.toggle('sel', +row.dataset.i === selected));
    if (scroll && selected >= 0) document.querySelector(`#tbody tr[data-i="${selected}"]`)?.scrollIntoView({ block: 'nearest' });
  }
}
