/**
 * ScoreView (MVC: View) - cost summary card plus one collapsible section per
 * scoring step, each showing the official formula (KaTeX) and the same formula
 * with this layout's numbers substituted. Re-renders are batched per frame.
 */
import { P, caseWeight } from '../core/engine.js';
import { LAYOUTS } from '../core/floorplan_model.js';
import { T, fmt, pct, sigPct, tn, tp, tsig, tex, boundaryText, frameScheduler } from '../utils.js';

// ---- small HTML builders ----
const pill = (text, kind = '') => `<span class="pill ${kind}">${text}</span>`;
const gapKind = g => g > 1e-9 ? 'warn' : 'ok';
const CHEVRON = '<svg class="chev" viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2"/></svg>';
const equation = (formula, substituted, note) => `<div class="eq">${tex(formula, true)}`
  + (substituted ? `<div class="eq-sub">${tex(substituted, true)}</div>` : '')
  + (note ? `<p class="note">${note}</p>` : '') + '</div>';
const check = (ok, title, detail, formula, chips = '') => `<div class="check ${ok ? 'ok' : 'bad'}">`
  + `<div class="check-head"><span class="icon">${ok ? '✓' : '✕'}</span>${title}<span class="check-detail">${detail}</span></div>`
  + tex(formula, true) + (chips ? `<div class="chips">${chips}</div>` : '') + '</div>';
const blockChip = (i, text, cls = '') => `<button class="chip ${cls}" data-block="${i}">${text}</button>`;
const capped = (chips, n = 24) => chips.slice(0, n).join('') + (chips.length > n ? `<span class="note">…另 ${chips.length - n} 項</span>` : '');
const NO_BASELINE = '<span class="warn">未提供 baseline：依官方 evaluator 的做法，gap 以 0 計。</span>';

export class ScoreView {
  constructor(root, model, view, app, settings) {
    Object.assign(this, { root, model, view, app });
    this.invalidate = frameScheduler(() => this.render());
    model.on('change', () => this.invalidate());
    settings.on('change', patch => { if ('decimals' in patch || 'texScale' in patch) this.invalidate(); });
    view.on('change', patch => { if ('group' in patch) this.#syncGroupChips(); });
    this.#bindEvents();
  }

  render() {
    const r = this.model.result;
    if (!r) return;
    this.root.innerHTML = [
      this.#summary(r), this.#hard(r), this.#hpwl(r), this.#area(r), this.#soft(r), this.#cost(r), this.#total(r), this.#params(r),
    ].join('');
    this.root.querySelectorAll('details').forEach(d => d.addEventListener('toggle', () => {
      if (d.open) this.view.openSections.add(d.dataset.key); else this.view.openSections.delete(d.dataset.key);
    }));
    this.#syncGroupChips();
  }

  #section(key, title, badge, body) {
    const open = this.view.openSections.has(key) ? ' open' : '';
    return `<details class="acc" data-key="${key}"${open}><summary><span class="acc-title">${title}</span>${badge}${CHEVRON}</summary><div class="acc-body">${body}</div></details>`;
  }

  // ---------------------------------------------------------------- sections
  #summary(r) {
    const hardCount = r.overlaps.length + r.areaViol.length + r.dimViol.length;
    const metric = (label, value, key, kind = '') => `<button class="metric ${kind}" data-open="${key}"><span>${label}</span><b>${value}</b></button>`;
    const edited = this.model.isEdited() ? '（已編輯）' : '';
    const breakdown = r.feasible
      ? tex(T`\underbrace{${tn(r.quality)}}_{\text{品質}}\times\underbrace{${tn(r.violF)}}_{\text{軟約束}}\times\underbrace{${tn(r.rtAdj)}}_{\text{執行時間}}`)
      : tex(T`\text{違反 hard constraint}\;\Rightarrow\;\text{Cost}=M=10`);
    return `
      <section class="score-card${r.feasible ? '' : ' is-bad'}">
        <div class="score-head"><span class="eyebrow">此測資 Cost・${LAYOUTS[this.model.activeKey].label}${edited}</span>${r.feasible ? pill('可行', 'ok') : pill('不可行', 'bad')}</div>
        <div class="score-value">${fmt(r.cost)}</div>
        <div class="score-eq">${breakdown}</div>
        <div class="metrics">
          ${metric('HPWL gap', pct(r.hpwlGap, true), 'hpwl', gapKind(r.hpwlGap))}
          ${metric('Area gap', pct(r.areaGap, true), 'area', gapKind(r.areaGap))}
          ${metric('V<sub>rel</sub>', fmt(r.Vrel, 3), 'soft', r.Vrel > 0 ? 'warn' : '')}
          ${metric('Hard 違反', hardCount, 'hard', hardCount ? 'bad' : '')}
        </div>
      </section>`;
  }

  #hard(r) {
    const count = r.overlaps.length + r.areaViol.length + r.dimViol.length;
    const hasTarget = !!this.model.testcase.tpos;
    return this.#section('hard', '硬約束', count ? pill(`${count} 項違反`, 'bad') : pill('全部通過', 'ok'), `
      ${check(!r.overlaps.length, '不可重疊', `${r.overlaps.length} 對`,
        T`\operatorname{Area}(b_i\cap b_j)=0,\quad\forall\, i\neq j`,
        capped(r.overlaps.map(([i, j]) => blockChip(i, `#${i} ∩ #${j}`, 'bad'))))}
      ${check(!r.areaViol.length, '面積誤差 ≤ 1%（soft block）', `${r.areaViol.length} 個`,
        T`\frac{\lvert w_i h_i - a_i\rvert}{a_i}\le 0.01`,
        capped(r.areaViol.map(v => blockChip(v.i, `#${v.i} ${pct(v.err)}`, 'bad'))))}
      ${check(!r.dimViol.length, 'Fixed／Preplaced 不可變動', hasTarget ? `${r.dimViol.length} 個` : '略過',
        T`\begin{gathered}(w_b,h_b)=(w_b^{\text{in}},h_b^{\text{in}})\\(x_b,y_b)=(x_b^{\text{in}},y_b^{\text{in}})\quad\text{(preplaced)}\end{gathered}`,
        capped(r.dimViol.map(v => blockChip(v.i, `#${v.i} ${v.why}`, 'bad'))))}
      <p class="note">任一項違反，Cost 直接等於 M = 10。重疊判定：x、y 兩方向的交集長度都大於 10⁻⁶；只共用邊不算重疊。尺寸與位置的容差為 10⁻⁴。</p>`);
  }

  #hpwl(r) {
    return this.#section('hpwl', '線長 HPWL', pill(pct(r.hpwlGap, true), gapKind(r.hpwlGap)), `
      ${equation(T`\mathrm{HPWL}_{\text{int}}=\sum_{i<j}W^{(\text{int})}_{ij}\bigl(\lvert c^x_i-c^x_j\rvert+\lvert c^y_i-c^y_j\rvert\bigr)`,
        T`\mathrm{HPWL}_{\text{int}}=${tn(r.hpwlInt)}`)}
      ${equation(T`\mathrm{HPWL}_{\text{ext}}=\sum_{i,j}W^{(\text{ext})}_{ij}\bigl(\lvert c^x_i-x_{t_j}\rvert+\lvert c^y_i-y_{t_j}\rvert\bigr)`,
        T`\mathrm{HPWL}_{\text{ext}}=${tn(r.hpwlExt)}`,
        tex(T`c^x_i=x_i+\tfrac{w_i}{2},\ c^y_i=y_i+\tfrac{h_i}{2}`) + ' 為區塊中心；t<sub>j</sub> 為 pin。')}
      ${equation(T`\begin{gathered}\mathrm{HPWL}=\mathrm{HPWL}_{\text{int}}+\mathrm{HPWL}_{\text{ext}}\\ \mathrm{HPWL}_{\text{gap}}=\frac{\mathrm{HPWL}-\mathrm{HPWL}_{\text{base}}}{\mathrm{HPWL}_{\text{base}}}\end{gathered}`,
        T`=\frac{${tn(r.hpwl)}-${tn(r.hpwlBase)}}{${tn(r.hpwlBase)}}=${tp(r.hpwlGap)}`,
        r.hasBase.hpwl ? '' : NO_BASELINE)}`);
  }

  #area(r) {
    const bb = r.bbox;
    return this.#section('area', '面積 Bounding box', pill(pct(r.areaGap, true), gapKind(r.areaGap)), `
      ${equation(T`\mathrm{Area}_{\text{bbox}}=(x_{\max}-x_{\min})(y_{\max}-y_{\min})`,
        T`=(${tn(bb.x1)}-${tn(bb.x0)})(${tn(bb.y1)}-${tn(bb.y0)})=${tn(bb.area)}`)}
      ${equation(T`\mathrm{Area}_{\text{gap}}=\frac{\mathrm{Area}_{\text{bbox}}-\mathrm{Area}_{\text{base}}}{\mathrm{Area}_{\text{base}}}`,
        T`=\frac{${tn(bb.area)}-${tn(r.areaBase)}}{${tn(r.areaBase)}}=${tp(r.areaGap)}`,
        r.hasBase.area ? '' : NO_BASELINE)}`);
  }

  #soft(r) {
    const failed = r.bnd.filter(b => !b.ok);
    const sumG = r.cluster.reduce((s, g) => s + g.members.length - 1, 0);
    const sumM = r.mib.reduce((s, g) => s + g.members.length - 1, 0);
    const groupChip = (col, id, text) => `<button class="chip" data-group="${col}:${id}">${text}</button>`;
    return this.#section('soft', '軟約束', pill(`V = ${fmt(r.Vrel, 3)}`, r.Vrel > 0 ? 'warn' : 'ok'), `
      ${equation(T`V_{\text{boundary}}=\sum_{b\in B_{\text{boundary}}}\mathbb{1}\bigl[\,b\text{ 未貼齊指定邊角}\,\bigr]`,
        T`V_{\text{boundary}}=${failed.length}\quad(\lvert B_{\text{boundary}}\rvert=${r.bnd.length})`,
        failed.length ? `<span class="chips">${capped(failed.map(b => blockChip(b.i, `#${b.i} ${boundaryText(b.code)}`, 'bad')))}</span>`
          : '以解答本身的 bounding box 判定，容差 10⁻⁶。')}
      ${equation(T`V_{\text{grouping}}=\sum_{p}(c_p-1)`, T`V_{\text{grouping}}=${r.Vg}`,
        (r.cluster.length ? `<span class="chips">${r.cluster.map(g => groupChip(3, g.id, `G${g.id}：${g.members.length} 塊・${g.comps} 個連通塊`)).join('')}</span>` : '無 grouping 群組。')
        + '<br>c<sub>p</sub>：群組內以「共用長度非零的邊」相連的連通塊數。')}
      ${equation(T`V_{\text{mib}}=\sum_{q}(s_q-1)`, T`V_{\text{mib}}=${r.Vm}`,
        (r.mib.length ? `<span class="chips">${r.mib.map(g => groupChip(2, g.id, `M${g.id}：${g.members.length} 塊・${g.shapes} 種形狀`)).join('')}</span>` : '無 MIB 群組。')
        + '<br>s<sub>q</sub>：群組內相異 (w, h) 的數量（取到小數第 4 位）。')}
      ${equation(T`\begin{aligned}N_{\text{soft}}=\;&\lvert B_{\text{boundary}}\rvert\\&+\textstyle\sum_{p}(\lvert G_p\rvert-1)+\sum_{q}(\lvert M_q\rvert-1)\end{aligned}`,
        T`=${r.bnd.length}+${sumG}+${sumM}=${r.Nsoft}`)}
      ${equation(T`V_{\text{rel}}=\frac{V_{\text{grouping}}+V_{\text{boundary}}+V_{\text{mib}}}{N_{\text{soft}}}`,
        T`=\frac{${r.Vg}+${r.Vb}+${r.Vm}}{${Math.max(r.Nsoft, 1)}}=${tn(r.Vrel)}`)}`);
  }

  #cost(r) {
    const raw = Math.min(r.quality * r.violF * r.rtAdj, P.M - 1e-6);
    const { runtime, median } = this.model.params;
    return this.#section('cost', 'Cost 公式', pill(fmt(r.cost), r.feasible ? '' : 'bad'), `
      ${equation(T`Q=1+\alpha\bigl(\max(0,\mathrm{HPWL}_{\text{gap}})+\max(0,\mathrm{Area}_{\text{gap}})\bigr)`,
        T`Q=1+0.5\,(${tn(Math.max(0, r.hpwlGap))}+${tn(Math.max(0, r.areaGap))})=${tn(r.quality)}`,
        '品質項：比 baseline 好的 gap 會被截成 0，不會額外加分。')}
      ${equation(T`\mathrm{RF}=\frac{\text{runtime}}{\text{median runtime}}`,
        T`\mathrm{RF}=\frac{${tn(runtime)}}{${tn(median)}}=${tn(r.runtimeFactor)}`,
        'median 是所有隊伍在這一題的中位數；官方本機 evaluator 固定用 RF = 1，可在「評分參數」調整。')}
      ${equation(T`\text{Cost}=\min\bigl\{\,Q\cdot e^{\beta V_{\text{rel}}}\cdot\max(0.7,\ \mathrm{RF}^{\gamma}),\ M-10^{-6}\bigr\}`,
        T`\begin{aligned}&=${tn(r.quality)}\cdot e^{2\times ${tn(r.Vrel)}}\cdot\max(0.7,\ ${tn(r.runtimeFactor)}^{0.3})\\&=${tn(r.quality)}\times${tn(r.violF)}\times${tn(r.rtAdj)}=${tn(raw)}\end{aligned}`,
        'α = 0.5、β = 2、γ = 0.3、M = 10。' + (r.feasible ? '' : '<br><span class="warn">此解答不可行，所以 Cost = M = 10。</span>'))}`);
  }

  #total(r) {
    const n = this.model.testcase.n, w = caseWeight(n);
    const outOfRange = n < 21 || n > 120 ? '<br><span class="warn">此測資的 n 不在正式題目範圍 21–120 內，權重僅供參考。</span>' : '';
    return this.#section('total', '總分權重', pill(sigPct(w)), `
      ${equation(T`\begin{gathered}\text{Total Score}=\sum_{i=21}^{120}\omega_i\,\text{Cost}_i\\ \omega_n=\frac{e^{n/12}}{\sum_{j=21}^{120}e^{j/12}}\end{gathered}`,
        T`\begin{gathered}\omega_{${n}}=${tsig(w * 100)}\%\\ \omega_{${n}}\cdot\text{Cost}=${tsig(w * r.cost)}\end{gathered}`,
        '區塊數越多的題目權重越高：n = 116–120 的五題合計約占 34%。' + outOfRange)}`);
  }

  #params(r) {
    const { runtime, median } = this.model.params;
    const value = (has, v) => has ? +v.toFixed(6) : '';
    return this.#section('params', '評分參數', pill('可調整'), `
      <div class="params">
        <label>HPWL<sub>base</sub><input type="number" step="any" data-param="hpwl" value="${value(r.hasBase.hpwl, r.hpwlBase)}" placeholder="未提供"></label>
        <label>Area<sub>base</sub><input type="number" step="any" data-param="area" value="${value(r.hasBase.area, r.areaBase)}" placeholder="未提供"></label>
        <label>你的 runtime（秒）<input type="number" step="any" min="0" data-param="runtime" value="${runtime}"></label>
        <label>Median runtime（秒）<input type="number" step="any" min="0" data-param="median" value="${median}"></label>
      </div>`);
  }

  // ---------------------------------------------------------------- events
  #bindEvents() {
    this.root.addEventListener('click', e => {
      const metric = e.target.closest('[data-open]');
      if (metric) {
        const section = this.root.querySelector(`details[data-key="${metric.dataset.open}"]`);
        section.open = true;
        section.scrollIntoView({ behavior: 'smooth', block: 'start' });
        return;
      }
      const block = e.target.closest('[data-block]');
      if (block) return this.app.select(+block.dataset.block);
      const group = e.target.closest('[data-group]');
      if (group) this.app.toggleGroup(...group.dataset.group.split(':').map(Number));
    });
    this.root.addEventListener('change', e => {
      const key = e.target.dataset.param;
      if (!key) return;
      const v = e.target.value === '' ? null : +e.target.value;
      if (key === 'hpwl' || key === 'area') this.app.setBaseline(key, v);
      else {
        const { runtime, median } = this.model.params;
        this.app.setRuntime(key === 'runtime' ? v : runtime, key === 'median' ? v : median);
      }
    });
  }

  #syncGroupChips() {
    const g = this.view.group;
    this.root.querySelectorAll('[data-group]').forEach(chip => chip.classList.toggle('active', !!g && chip.dataset.group === `${g[0]}:${g[1]}`));
  }
}
