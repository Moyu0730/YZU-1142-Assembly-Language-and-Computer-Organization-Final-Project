/**
 * FloorSet testcase visualizer - UI layer.
 *
 * Loads testcase / solution JSON, renders the floorplan on a canvas and the
 * scoring breakdown (formulas with substituted values) in the side panel.
 * All scoring is delegated to FloorSetEngine (assets/js/engine.js).
 */
(function () {
  'use strict';

  const { P, parseCase, parseSolution, isFixed, isPre, cx, cy, groups, evaluate, caseWeight, previewLayout, sampleCase } = window.FloorSetEngine;

  const $ = id => document.getElementById(id);
  const cv = $('cv'), ctx = cv.getContext('2d');
  const S = { tc: null, sol: null, layouts: {}, pos: null, res: null, view: { cx: 0, cy: 0, s: 1 }, hover: -1, sel: -1, rt: 1, med: 1, baseEdit: null };
  const css = k => getComputedStyle(document.documentElement).getPropertyValue(k).trim();
  const CAT = ['#2563eb','#e11d48','#059669','#d97706','#7c3aed','#0891b2','#db2777','#65a30d','#ea580c','#4f46e5','#0d9488','#b45309'];
  const fmt = (v, d = 4) => Number.isFinite(v) ? (+v.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d }) : String(v);
  const pct = v => fmt(v * 100, 2) + '%';
  const BND = { 1: '左', 2: '右', 4: '上', 8: '下' };
  const bndText = c => c ? [1, 2, 4, 8].filter(b => c & b).map(b => BND[b]).join('') + `(${c})` : '';

  function status(msg, err) { $('status').textContent = msg; $('status').className = err ? 'err' : ''; }

  function loadCase(obj, label) {
    const tc = parseCase(obj);
    S.tc = tc; S.sel = S.hover = -1; S.baseEdit = null;
    S.layouts = {};
    S.sol = null;
    if (Array.isArray(obj.positions)) { S.sol = parseSolution(obj, tc.n); S.layouts.sol = S.sol; }
    if (tc.gt) S.layouts.gt = tc.gt;
    S.layouts.preview = previewLayout(tc);
    buildLayoutSelect(S.sol ? 'sol' : tc.gt ? 'gt' : 'preview');
    renderStats(); renderTable(); fit(); update();
    status(`已載入測資 ${label || tc.name || ''}（${tc.n} blocks）`);
  }

  function loadSolution(obj, label) {
    if (!S.tc) throw new Error('請先上傳測資');
    S.sol = parseSolution(obj, S.tc.n); S.layouts.sol = S.sol;
    buildLayoutSelect('sol'); fit(); update();
    status(`已載入解答 ${label || ''}`);
  }

  function buildLayoutSelect(pick) {
    const names = { sol: '上傳的解答', gt: '參考解（ground_truth）', preview: '示意排列（非解答）' };
    $('selLayout').innerHTML = Object.keys(names).filter(k => S.layouts[k]).map(k => `<option value="${k}">${names[k]}</option>`).join('');
    $('selLayout').value = pick;
  }

  function update() {
    if (!S.tc) return;
    S.pos = S.layouts[$('selLayout').value];
    S.res = evaluate(S.tc, S.pos, S.rt / Math.max(S.med, 0.01), S.baseEdit);
    renderScore(); renderTableStatus(); draw();
  }

  // ---- left panel ----
  function renderStats() {
    const tc = S.tc, cnt = f => tc.cons.filter(f).length;
    const mib = groups(2, tc), cl = groups(3, tc);
    const rows = [
      ['測資', tc.name || '—'], ['區塊數 n', tc.n], ['Pins', tc.pins.filter(p => !(p[0] === -1 && p[1] === -1)).length],
      ['b2b nets', tc.b2b.length], ['p2b nets', tc.p2b.length], ['Σ 目標面積', fmt(tc.area.reduce((s, a) => s + Math.max(a, 0), 0), 2)],
      ['Preplaced', cnt(c => c[1] !== 0)], ['Fixed-shape', cnt(c => c[0] !== 0 && c[1] === 0)],
      ['MIB 群組', `${mib.length}（${mib.reduce((s, g) => s + g.members.length, 0)} blocks）`],
      ['Grouping 群組', `${cl.length}（${cl.reduce((s, g) => s + g.members.length, 0)} blocks）`],
      ['Boundary 區塊', cnt(c => c[4] !== 0)],
      ['target_positions', tc.tpos ? '有' : '無（無法檢查 fixed/preplaced）'],
      ['Total Score 權重 ω<sub>n</sub>', pct(caseWeight(tc.n))],
    ];
    $('stats').innerHTML = rows.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('');
  }

  function typeOf(i) { return isPre(S.tc, i) ? 'P' : isFixed(S.tc, i) ? 'F' : 'S'; }

  function renderTable() {
    const tc = S.tc;
    $('tbody').innerHTML = tc.area.map((a, i) => {
      const c = tc.cons[i], t = tc.tpos && tc.tpos[i][2] !== -1 ? `${fmt(tc.tpos[i][2], 2)}×${fmt(tc.tpos[i][3], 2)}` : '';
      return `<tr data-i="${i}"><td>${i}</td><td>${fmt(a, 2)}</td><td>${t}</td><td>${typeOf(i)}</td><td>${c[2] || ''}</td><td>${c[3] || ''}</td><td>${bndText(c[4])}</td><td class="st"></td></tr>`;
    }).join('');
  }

  function badBlocks(r) {
    const bad = new Map();
    const add = (i, m) => bad.set(i, [...(bad.get(i) || []), m]);
    r.overlaps.forEach(([i, j]) => { add(i, `與 #${j} 重疊`); add(j, `與 #${i} 重疊`); });
    r.areaViol.forEach(v => add(v.i, `面積誤差 ${pct(v.err)}`));
    r.dimViol.forEach(v => add(v.i, `${v.why} 與輸入不符`));
    return bad;
  }

  function renderTableStatus() {
    const bad = badBlocks(S.res), soft = new Set(S.res.bnd.filter(b => !b.ok).map(b => b.i));
    document.querySelectorAll('#tbody tr').forEach(tr => {
      const i = +tr.dataset.i;
      tr.classList.toggle('sel', i === S.sel);
      tr.querySelector('.st').innerHTML = bad.has(i) ? '<span class="bad">✗</span>' : soft.has(i) ? '<span class="warn">!</span>' : '';
    });
  }

  // ---- right panel: formulas with substituted values ----
  function chips(list) { return list.slice(0, 40).map(i => `<span class="chip" data-i="${i}">#${i}</span>`).join('') + (list.length > 40 ? ` …+${list.length - 40}` : ''); }

  function renderScore() {
    const r = S.res, tc = S.tc;
    const ok = b => b ? '<span class="ok">✓</span>' : '<span class="bad">✗</span>';
    const noBase = !r.hasBase.hpwl || !r.hasBase.area;
    $('score').innerHTML = `
    <h2>此測資的 Cost</h2>
    <div class="big"><b class="${r.feasible ? '' : 'bad'}">${fmt(r.cost, 4)}</b>
      <span class="badge ${r.feasible ? 'ok' : 'bad'}">${r.feasible ? 'Feasible' : 'Infeasible → M = 10'}</span></div>
    <div class="sub">評估對象：${$('selLayout').selectedOptions[0].text}</div>

    <h2>1. Hard constraints（違反任一項 ⇒ Cost = M = 10）</h2>
    <div class="f">Area(b<sub>i</sub> ∩ b<sub>j</sub>) = 0 &nbsp;∀ i≠j &nbsp; ${ok(!r.overlaps.length)} <span class="n">${r.overlaps.length} 對重疊</span>
      <div class="sub">重疊判定：x、y 方向交集長度皆 &gt; 10⁻⁶；只共用邊不算重疊</div>
      ${r.overlaps.length ? `<div>${r.overlaps.slice(0, 20).map(([i, j]) => `<span class="chip" data-i="${i}">#${i}∩#${j}</span>`).join('')}</div>` : ''}</div>
    <div class="f">|w<sub>i</sub>h<sub>i</sub> − a<sub>i</sub>| / a<sub>i</sub> ≤ 0.01 &nbsp;（soft blocks）${ok(!r.areaViol.length)} <span class="n">${r.areaViol.length} 個違反</span>
      ${r.areaViol.length ? `<div>${r.areaViol.slice(0, 20).map(v => `<span class="chip" data-i="${v.i}">#${v.i}: ${pct(v.err)}</span>`).join('')}</div>` : ''}</div>
    <div class="f">Fixed：(w<sub>b</sub>, h<sub>b</sub>) = (w<sub>b</sub><sup>in</sup>, h<sub>b</sub><sup>in</sup>)；Preplaced 另需 (x<sub>b</sub>, y<sub>b</sub>) = (x<sub>b</sub><sup>in</sup>, y<sub>b</sub><sup>in</sup>) ${ok(!r.dimViol.length)}
      <span class="n">${tc.tpos ? `${r.dimViol.length} 個違反（容差 10⁻⁴）` : '無 target_positions，略過'}</span>
      ${r.dimViol.length ? `<div>${r.dimViol.map(v => `<span class="chip" data-i="${v.i}">#${v.i}: ${v.why}</span>`).join('')}</div>` : ''}</div>

    <h2>2. HPWL（centroid Manhattan，加權）</h2>
    <div class="f">HPWL<sub>int</sub> = Σ<sub>i</sub>Σ<sub>j&gt;i</sub> W<sub>ij</sub><sup>(int)</sup>(|c<sub>i</sub><sup>x</sup> − c<sub>j</sub><sup>x</sup>| + |c<sub>i</sub><sup>y</sup> − c<sub>j</sub><sup>y</sup>|) = <span class="n">${fmt(r.hpwlInt)}</span>
      <div class="sub">c<sub>i</sub><sup>x</sup> = x<sub>i</sub> + w<sub>i</sub>/2，c<sub>i</sub><sup>y</sup> = y<sub>i</sub> + h<sub>i</sub>/2</div></div>
    <div class="f">HPWL<sub>ext</sub> = Σ<sub>i</sub>Σ<sub>j</sub> W<sub>ij</sub><sup>(ext)</sup>(|c<sub>i</sub><sup>x</sup> − x<sub>t<sub>j</sub></sub>| + |c<sub>i</sub><sup>y</sup> − y<sub>t<sub>j</sub></sub>|) = <span class="n">${fmt(r.hpwlExt)}</span></div>
    <div class="f">HPWL<sub>gap</sub> = (HPWL<sub>int</sub> + HPWL<sub>ext</sub> − HPWL<sub>base</sub>) / HPWL<sub>base</sub><br>
      = (<span class="n">${fmt(r.hpwl)}</span> − <span class="n">${fmt(r.hpwlBase)}</span>) / <span class="n">${fmt(r.hpwlBase)}</span> = <span class="n">${pct(r.hpwlGap)}</span></div>

    <h2>3. Bounding-box area</h2>
    <div class="f">Area<sub>bbox</sub> = (x<sub>max</sub> − x<sub>min</sub>)(y<sub>max</sub> − y<sub>min</sub>)<br>
      = (<span class="n">${fmt(r.bbox.x1)}</span> − <span class="n">${fmt(r.bbox.x0)}</span>)(<span class="n">${fmt(r.bbox.y1)}</span> − <span class="n">${fmt(r.bbox.y0)}</span>) = <span class="n">${fmt(r.bbox.area)}</span></div>
    <div class="f">Area<sub>gap</sub> = (Area<sub>bbox</sub> − Area<sub>base</sub>) / Area<sub>base</sub> = (<span class="n">${fmt(r.bbox.area)}</span> − <span class="n">${fmt(r.areaBase)}</span>) / <span class="n">${fmt(r.areaBase)}</span> = <span class="n">${pct(r.areaGap)}</span></div>
    <div class="row"><span class="sub">HPWL<sub>base</sub></span><input type="number" id="inHb" step="any" value="${r.hasBase.hpwl ? +r.hpwlBase.toFixed(6) : ''}" placeholder="未提供">
      <span class="sub">Area<sub>base</sub></span><input type="number" id="inAb" step="any" value="${r.hasBase.area ? +r.areaBase.toFixed(6) : ''}" placeholder="未提供"></div>
    ${noBase ? '<div class="sub warn">未提供 baseline：與官方 evaluator 相同，缺少的 gap 以 0 計。</div>' : ''}

    <h2>4. Soft constraints</h2>
    <div class="f">V<sub>boundary</sub> = Σ<sub>b∈B<sub>boundary</sub></sub> 𝟙[b 未貼齊指定邊/角] = <span class="n">${r.Vb}</span> / ${r.bnd.length}
      ${r.bnd.some(b => !b.ok) ? `<div>${r.bnd.filter(b => !b.ok).map(b => `<span class="chip" data-i="${b.i}">#${b.i} ${bndText(b.code)}</span>`).join('')}</div>` : ''}
      <div class="sub">bitmask：1=左 2=右 4=上 8=下（相對於解答自身的 bbox，容差 10⁻⁶）</div></div>
    <div class="f">V<sub>grouping</sub> = Σ<sub>p</sub> (c<sub>p</sub> − 1) = <span class="n">${r.Vg}</span>
      <div>${r.cluster.map(g => `<span class="chip" data-g="3:${g.id}">G${g.id}: |G|=${g.members.length}, c=${g.comps}</span>`).join('') || '<span class="sub">無</span>'}</div>
      <div class="sub">c<sub>p</sub>：群組內以「共用非零長度邊」相連的連通元件數</div></div>
    <div class="f">V<sub>mib</sub> = Σ<sub>q</sub> (s<sub>q</sub> − 1) = <span class="n">${r.Vm}</span>
      <div>${r.mib.map(g => `<span class="chip" data-g="2:${g.id}">M${g.id}: |M|=${g.members.length}, s=${g.shapes}</span>`).join('') || '<span class="sub">無</span>'}</div>
      <div class="sub">s<sub>q</sub>：群組內相異 (w, h) 數（四捨五入到小數 4 位）</div></div>
    <div class="f">N<sub>soft</sub> = |B<sub>boundary</sub>| + Σ<sub>p</sub>(|G<sub>p</sub>| − 1) + Σ<sub>q</sub>(|M<sub>q</sub>| − 1)
      = ${r.bnd.length} + ${r.cluster.reduce((s, g) => s + g.members.length - 1, 0)} + ${r.mib.reduce((s, g) => s + g.members.length - 1, 0)} = <span class="n">${r.Nsoft}</span></div>
    <div class="f">V<sub>rel</sub> = (V<sub>grouping</sub> + V<sub>boundary</sub> + V<sub>mib</sub>) / N<sub>soft</sub> = (${r.Vg} + ${r.Vb} + ${r.Vm}) / ${Math.max(r.Nsoft, 1)} = <span class="n">${fmt(r.Vrel)}</span></div>

    <h2>5. Cost（α = 0.5, β = 2, γ = 0.3, M = 10）</h2>
    <div class="row"><span class="sub">你的 runtime</span><input type="number" id="inRt" step="any" min="0" value="${S.rt}">
      <span class="sub">median runtime</span><input type="number" id="inMed" step="any" min="0" value="${S.med}"></div>
    <div class="f">RuntimeFactor = 你的 runtime / median = <span class="n">${fmt(r.runtimeFactor)}</span>
      <div class="sub">本機官方 evaluator 固定使用 1.0；正式排名用每題所有隊伍的 median</div></div>
    <div class="f">Cost = min{ (1 + α(max(0, HPWL<sub>gap</sub>) + max(0, Area<sub>gap</sub>))) · e<sup>β·V<sub>rel</sub></sup> · max(0.7, RuntimeFactor<sup>γ</sup>), M − 10<sup>−6</sup> }<br>
      = (1 + 0.5 × (<span class="n">${fmt(Math.max(0, r.hpwlGap))}</span> + <span class="n">${fmt(Math.max(0, r.areaGap))}</span>)) × e<sup>2 × ${fmt(r.Vrel)}</sup> × max(0.7, ${fmt(r.runtimeFactor)}<sup>0.3</sup>)<br>
      = <span class="n">${fmt(r.quality)}</span> × <span class="n">${fmt(r.violF)}</span> × <span class="n">${fmt(r.rtAdj)}</span> = <span class="n">${fmt(Math.min(r.quality * r.violF * r.rtAdj, P.M - 1e-6))}</span>
      ${r.feasible ? '' : '<br><span class="bad">但解答不可行 ⇒ Cost = M = 10</span>'}</div>

    <h2>6. Total Score（100 題加權平均）</h2>
    <div class="f">Total = Σ<sub>i=21</sub><sup>120</sup> ω<sub>i</sub> · Cost[i]，&nbsp; ω<sub>n</sub> = e<sup>n/12</sup> / Σ<sub>j=21</sub><sup>120</sup> e<sup>j/12</sup><br>
      ω<sub>${tc.n}</sub> = <span class="n">${pct(caseWeight(tc.n))}</span> &nbsp;⇒ 本題對總分貢獻 <span class="n">${fmt(caseWeight(tc.n) * r.cost)}</span></div>`;
    const onNum = (id, fn) => $(id).addEventListener('change', e => { fn(e.target.value === '' ? null : +e.target.value); update(); });
    onNum('inRt', v => S.rt = v ?? 1); onNum('inMed', v => S.med = v ?? 1);
    const setBase = (k, v) => { S.baseEdit = { ...(S.baseEdit || S.tc.base || {}) }; if (v == null) delete S.baseEdit[k]; else S.baseEdit[k] = v; };
    onNum('inHb', v => setBase('hpwl', v)); onNum('inAb', v => setBase('area', v));
  }

  // ---- canvas ----
  let groupHi = null; // [col, id] highlighted from a chip
  const W2S = (x, y) => [(x - S.view.cx) * S.view.s + cv.clientWidth / 2, cv.clientHeight / 2 - (y - S.view.cy) * S.view.s];
  const S2W = (sx, sy) => [(sx - cv.clientWidth / 2) / S.view.s + S.view.cx, (cv.clientHeight / 2 - sy) / S.view.s + S.view.cy];

  function fit() {
    if (!S.tc) return;
    const pts = [];
    S.layouts[$('selLayout').value].forEach(r => pts.push([r[0], r[1]], [r[0] + r[2], r[1] + r[3]]));
    S.tc.pins.forEach(p => { if (!(p[0] === -1 && p[1] === -1)) pts.push(p); });
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    S.view.cx = (x0 + x1) / 2; S.view.cy = (y0 + y1) / 2;
    S.view.s = 0.88 * Math.min(cv.clientWidth / Math.max(x1 - x0, 1e-9), cv.clientHeight / Math.max(y1 - y0, 1e-9));
    draw();
  }

  function colorOf(i) {
    const c = S.tc.cons[i], mode = $('selColor').value;
    if (mode === 'type') return isPre(S.tc, i) ? css('--pre') : isFixed(S.tc, i) ? css('--fixed') : css('--soft');
    const id = mode === 'cluster' ? c[3] : mode === 'mib' ? c[2] : c[4];
    return id ? CAT[(id - 1) % CAT.length] : null;
  }

  function relatedNets(i) {
    return { b2b: S.tc.b2b.filter(e => e[0] === i || e[1] === i), p2b: S.tc.p2b.filter(e => e[1] === i) };
  }

  function draw() {
    const dpr = window.devicePixelRatio || 1, Wc = cv.clientWidth, Hc = cv.clientHeight;
    if (cv.width !== Math.round(Wc * dpr) || cv.height !== Math.round(Hc * dpr)) { cv.width = Math.round(Wc * dpr); cv.height = Math.round(Hc * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, Wc, Hc);
    if (!S.tc || !S.pos) return;
    const pos = S.pos, s = S.view.s, focus = S.sel >= 0 ? S.sel : S.hover;
    const R = r => { const [a, b] = W2S(r[0], r[1] + r[3]); return [a, b, r[2] * s, r[3] * s]; };

    // origin axes
    ctx.strokeStyle = css('--grid'); ctx.lineWidth = 1;
    const [ox, oy] = W2S(0, 0);
    ctx.beginPath(); ctx.moveTo(ox, 0); ctx.lineTo(ox, Hc); ctx.moveTo(0, oy); ctx.lineTo(Wc, oy); ctx.stroke();

    const bad = badBlocks(S.res);
    const inGroup = i => !groupHi || S.tc.cons[i][groupHi[0]] === groupHi[1];
    // blocks
    pos.forEach((r, i) => {
      const [x, y, w, h] = R(r), col = colorOf(i);
      const dim = (focus >= 0 && focus !== i) || !inGroup(i);
      ctx.globalAlpha = dim ? 0.35 : 1;
      ctx.fillStyle = col ? col + '33' : css('--surface');
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = col || css('--muted'); ctx.lineWidth = 1;
      ctx.strokeRect(x + .5, y + .5, w - 1, h - 1);
      if (bad.has(i)) { ctx.strokeStyle = css('--bad'); ctx.lineWidth = 2.5; ctx.setLineDash([5, 3]); ctx.strokeRect(x, y, w, h); ctx.setLineDash([]); }
      ctx.globalAlpha = 1;
    });
    // overlap areas
    ctx.fillStyle = css('--bad') + '88';
    S.res.overlaps.forEach(([i, j]) => {
      const a = pos[i], b = pos[j], x0 = Math.max(a[0], b[0]), y0 = Math.max(a[1], b[1]);
      const x1 = Math.min(a[0] + a[2], b[0] + b[2]), y1 = Math.min(a[1] + a[3], b[1] + b[3]);
      const [sx, sy] = W2S(x0, y1); ctx.fillRect(sx, sy, (x1 - x0) * s, (y1 - y0) * s);
    });
    // boundary markers: thick segment on each required side (green ok / red missing)
    if ($('lyBnd').checked) S.res.bnd.forEach(b => {
      const [x, y, w, h] = R(pos[b.i]);
      const seg = { 1: [x, y, x, y + h], 2: [x + w, y, x + w, y + h], 4: [x, y, x + w, y], 8: [x, y + h, x + w, y + h] };
      ctx.lineWidth = 4;
      [1, 2, 4, 8].forEach(bit => { if (!(b.code & bit)) return;
        ctx.strokeStyle = b.touch[bit] ? css('--ok') : css('--bad');
        const [a1, a2, a3, a4] = seg[bit]; ctx.beginPath(); ctx.moveTo(a1, a2); ctx.lineTo(a3, a4); ctx.stroke(); });
    });
    // bbox
    if ($('lyBox').checked) {
      const bb = S.res.bbox, [x, y] = W2S(bb.x0, bb.y1);
      ctx.strokeStyle = css('--text'); ctx.lineWidth = 1; ctx.setLineDash([6, 4]);
      ctx.strokeRect(x, y, (bb.x1 - bb.x0) * s, (bb.y1 - bb.y0) * s); ctx.setLineDash([]);
    }
    // nets
    const nets = focus >= 0 ? relatedNets(focus) : S.tc;
    const maxW = Math.max(1, ...S.tc.b2b.map(e => e[2]), ...S.tc.p2b.map(e => e[2]));
    const lw = w => (focus >= 0 ? 1.5 : 0.8) + 2.5 * w / maxW;
    if ($('lyB2b').checked) { ctx.strokeStyle = focus >= 0 ? css('--accent') : css('--net');
      nets.b2b.forEach(([i, j, w]) => { if (i >= pos.length || j >= pos.length) return;
        const a = W2S(cx(pos[i]), cy(pos[i])), b = W2S(cx(pos[j]), cy(pos[j]));
        ctx.lineWidth = lw(w); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); }); }
    if ($('lyP2b').checked) { ctx.strokeStyle = focus >= 0 ? css('--pin') : css('--pnet'); ctx.setLineDash([4, 3]);
      nets.p2b.forEach(([p, b, w]) => { if (b >= pos.length || !S.tc.pins[p]) return;
        const a = W2S(...S.tc.pins[p]), c = W2S(cx(pos[b]), cy(pos[b]));
        ctx.lineWidth = lw(w); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...c); ctx.stroke(); });
      ctx.setLineDash([]); }
    // pins
    if ($('lyPins').checked) { ctx.fillStyle = css('--pin');
      S.tc.pins.forEach(p => { if (p[0] === -1 && p[1] === -1) return; const [x, y] = W2S(...p);
        ctx.beginPath(); ctx.moveTo(x, y - 5); ctx.lineTo(x + 5, y); ctx.lineTo(x, y + 5); ctx.lineTo(x - 5, y); ctx.fill(); }); }
    // labels
    if ($('lyLbl').checked) { ctx.fillStyle = css('--text'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      pos.forEach((r, i) => { const [x, y, w, h] = R(r); if (w < 14 || h < 12) return;
        ctx.font = `${Math.min(13, Math.max(9, Math.min(w, h) / 3))}px system-ui`; ctx.fillText(i, x + w / 2, y + h / 2); }); }
    // focus outline
    if (focus >= 0) { const [x, y, w, h] = R(pos[focus]); ctx.strokeStyle = css('--accent'); ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h); }
    renderLegend();
  }

  function renderLegend() {
    const mode = $('selColor').value, sw = (c, t) => `<span><i class="sw" style="background:${c}"></i>${t}</span>`;
    let h = '';
    if (mode === 'type') h = sw(css('--soft'), 'Soft') + sw(css('--fixed'), 'Fixed-shape') + sw(css('--pre'), 'Preplaced');
    else {
      const col = mode === 'cluster' ? 3 : mode === 'mib' ? 2 : 4;
      const ids = [...new Set(S.tc.cons.map(c => c[col]).filter(Boolean))].sort((a, b) => a - b);
      h = ids.map(id => sw(CAT[(id - 1) % CAT.length], mode === 'boundary' ? bndText(id) : (mode === 'cluster' ? 'G' : 'M') + id)).join('') || '<span class="sub">此測資沒有這類約束</span>';
    }
    h += sw(css('--pin'), 'Pin') + `<span><i class="sw" style="border:2px dashed ${css('--bad')}"></i>Hard 違反</span>`;
    if ($('lyBnd').checked && S.res.bnd.length) h += sw(css('--ok'), '邊界貼齊') + sw(css('--bad'), '邊界未貼齊');
    $('legend').innerHTML = h;
  }

  function hit(sx, sy) {
    if (!S.pos) return -1;
    const [x, y] = S2W(sx, sy);
    for (let i = S.pos.length - 1; i >= 0; i--) { const r = S.pos[i]; if (x >= r[0] && x <= r[0] + r[2] && y >= r[1] && y <= r[1] + r[3]) return i; }
    return -1;
  }

  function showTip(i, sx, sy) {
    const tip = $('tip');
    if (i < 0) { tip.style.display = 'none'; return; }
    const tc = S.tc, r = S.pos[i], c = tc.cons[i], nets = relatedNets(i), bad = badBlocks(S.res).get(i);
    const type = isPre(tc, i) ? 'Preplaced' : isFixed(tc, i) ? 'Fixed-shape' : 'Soft';
    const err = tc.area[i] > 0 ? (r[2] * r[3] - tc.area[i]) / tc.area[i] : 0;
    const b = S.res.bnd.find(b => b.i === i);
    tip.innerHTML = `<b>Block #${i}</b> · ${type}<br>
      (x, y) = (${fmt(r[0], 3)}, ${fmt(r[1], 3)})<br>w × h = ${fmt(r[2], 3)} × ${fmt(r[3], 3)} = ${fmt(r[2] * r[3], 2)}<br>
      a<sub>i</sub> = ${fmt(tc.area[i], 2)}（誤差 ${pct(err)}）<br>
      ${c[2] ? `MIB 群組 ${c[2]}<br>` : ''}${c[3] ? `Grouping 群組 ${c[3]}<br>` : ''}
      ${b ? `Boundary ${bndText(b.code)} ${b.ok ? '<span class="ok">✓</span>' : '<span class="bad">✗</span>'}<br>` : ''}
      b2b ${nets.b2b.length} 條 · p2b ${nets.p2b.length} 條
      ${bad ? `<div class="bad">${bad.join('<br>')}</div>` : ''}`;
    tip.style.display = 'block';
    const st = $('stage').getBoundingClientRect();
    tip.style.left = Math.min(sx + 14, st.width - tip.offsetWidth - 6) + 'px';
    tip.style.top = Math.min(sy + 14, st.height - tip.offsetHeight - 6) + 'px';
  }

  function select(i) { S.sel = S.sel === i ? -1 : i; groupHi = null; renderTableStatus(); draw();
    if (S.sel >= 0) document.querySelector(`#tbody tr[data-i="${S.sel}"]`)?.scrollIntoView({ block: 'nearest' }); }

  // ---- events ----
  let drag = null;
  cv.addEventListener('pointerdown', e => { drag = { x: e.offsetX, y: e.offsetY, cx: S.view.cx, cy: S.view.cy, moved: false }; cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; });
  cv.addEventListener('pointermove', e => {
    if (drag) {
      const dx = e.offsetX - drag.x, dy = e.offsetY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
      S.view.cx = drag.cx - dx / S.view.s; S.view.cy = drag.cy + dy / S.view.s; draw(); return;
    }
    const i = hit(e.offsetX, e.offsetY);
    if (i !== S.hover) { S.hover = i; draw(); }
    showTip(i, e.offsetX, e.offsetY);
  });
  cv.addEventListener('pointerup', e => { if (drag && !drag.moved) select(hit(e.offsetX, e.offsetY)); drag = null; cv.style.cursor = 'grab'; });
  cv.addEventListener('pointerleave', () => { S.hover = -1; showTip(-1); draw(); });
  cv.addEventListener('wheel', e => {
    e.preventDefault();
    const [wx, wy] = S2W(e.offsetX, e.offsetY), k = Math.exp(-e.deltaY * 0.0015);
    S.view.s *= k; const [nx, ny] = S2W(e.offsetX, e.offsetY);
    S.view.cx += wx - nx; S.view.cy += wy - ny; draw();
  }, { passive: false });
  cv.addEventListener('dblclick', fit);
  window.addEventListener('resize', draw);
  ['lyB2b', 'lyP2b', 'lyPins', 'lyLbl', 'lyBnd', 'lyBox', 'selColor'].forEach(id => $(id).addEventListener('change', draw));
  $('selLayout').addEventListener('change', () => { update(); });
  $('tbody').addEventListener('click', e => { const tr = e.target.closest('tr'); if (tr) select(+tr.dataset.i); });
  $('score').addEventListener('click', e => {
    const c = e.target.closest('.chip'); if (!c) return;
    if (c.dataset.g) { const [col, id] = c.dataset.g.split(':').map(Number); groupHi = groupHi && groupHi[0] === col && groupHi[1] === id ? null : [col, id]; S.sel = -1; draw(); }
    else select(+c.dataset.i);
  });

  function readFile(file, as) {
    file.text().then(t => {
      const o = JSON.parse(t);
      const isCase = !Array.isArray(o) && Array.isArray(o.area_targets);
      if (as === 'case' || (as == null && isCase)) loadCase(o, file.name); else loadSolution(o, file.name);
    }).catch(err => status(`${file.name}：${err.message}`, true));
  }
  $('fCase').addEventListener('change', e => { if (e.target.files[0]) readFile(e.target.files[0], 'case'); e.target.value = ''; });
  $('fSol').addEventListener('change', e => { if (e.target.files[0]) readFile(e.target.files[0], 'sol'); e.target.value = ''; });
  document.addEventListener('dragover', e => { e.preventDefault(); $('stage').classList.add('drop'); });
  document.addEventListener('dragleave', e => { if (!e.relatedTarget) $('stage').classList.remove('drop'); });
  document.addEventListener('drop', async e => {
    e.preventDefault(); $('stage').classList.remove('drop');
    // Parse everything first so a testcase is always loaded before a solution dropped with it.
    const files = await Promise.all([...e.dataTransfer.files].map(async f => {
      try { return { f, o: JSON.parse(await f.text()) }; } catch (err) { status(`${f.name}：${err.message}`, true); return null; }
    }));
    const ok = files.filter(Boolean), isCase = o => !Array.isArray(o) && Array.isArray(o.area_targets);
    try {
      ok.filter(x => isCase(x.o)).forEach(x => loadCase(x.o, x.f.name));
      ok.filter(x => !isCase(x.o)).forEach(x => loadSolution(x.o, x.f.name));
    } catch (err) { status(err.message, true); }
  });

  function download(name, obj) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 1)], { type: 'application/json' }));
    a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  $('bSample').addEventListener('click', () => loadCase(sampleCase(), 'sample'));
  $('bDlCase').addEventListener('click', () => download('sample_testcase.json', sampleCase()));
  $('bDlSol').addEventListener('click', () => download('sample_solution.json', { positions: sampleCase().ground_truth }));

  loadCase(sampleCase(), 'sample');
})();
