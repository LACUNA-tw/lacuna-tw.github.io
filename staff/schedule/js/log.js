/* 修改紀錄的文字。純計算：改之前、改之後，說出改了什麼。 */
(function (g) {
  const obj = v => v && typeof v === 'object' && !Array.isArray(v), DEL = { $del: 1 }, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const clone = o => o === undefined ? undefined : JSON.parse(JSON.stringify(o));
  /* 兩份資料差在哪：一格一筆 [路徑, 新值]，這樣兩個人同時改不同格，不會互相蓋掉 */
  function diff(a, b, path = [], out = []) {
    for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) {
      const x = (a || {})[k], y = (b || {})[k]; if (same(x, y)) continue;
      if (obj(x) && obj(y)) diff(x, y, [...path, k], out); else out.push([[...path, k], y === undefined ? DEL : clone(y)]);
    }
    return out;
  }
  function apply(o, ops) {
    for (const [path, v] of ops) { let t = o; for (const k of path.slice(0, -1)) t = obj(t[k]) ? t[k] : (t[k] = {}); const k = path[path.length - 1]; if (v && v.$del) delete t[k]; else t[k] = clone(v); }
    return o;
  }
  const days = (m, l) => l.slice().sort((a, b) => a - b).map(d => `${+m.slice(5)}/${d}`).join('、');
  function requests(m, name, a, b) {
    const out = [], x = k => (a || {})[k] || [], y = k => (b || {})[k] || [], plus = k => y(k).filter(d => !x(k).includes(d)), minus = k => x(k).filter(d => !y(k).includes(d)), T = { off: ['畫休', '取消畫休'], leave: ['畫特休', '取消特休'], on: ['填在店', '取消在店'], must: ['指定上班', '取消指定上班'] };
    for (const k in T) { if (plus(k).length) out.push(`${name} ${T[k][0]} ${days(m, plus(k))}`); if (minus(k).length) out.push(`${name} ${T[k][1]} ${days(m, minus(k))}`); }
    return out;
  }
  function month(m, a, b, nameOf, long) {
    const out = [], A = a.cells || {}, B = b.cells || {}, cells = [];
    for (const id of new Set([...Object.keys(A), ...Object.keys(B)])) for (let d = 1; d <= 31; d++) { const x = (A[id] || {})[d] || '', y = (B[id] || {})[d] || ''; if (x !== y) cells.push([id, d, x, y]); }
    if (!a.cells && b.cells) out.push('排出整個月的班表'); else if (a.cells && !b.cells) out.push('清掉整個月的班表'); else if (cells.length > 12) out.push(`改了 ${cells.length} 格`);
    else for (const [id, d, x, y] of cells) out.push(`${nameOf(id)} ${days(m, [d])}：${long(x)} → ${long(y)}`);
    if ((a.status === 'final') !== (b.status === 'final')) out.push(b.status === 'final' ? '班表定案' : '改回草稿');
    if (!same(a.mainOpener || '', b.mainOpener || '')) out.push(`主責開店：${nameOf(a.mainOpener) || '沒指定'} → ${nameOf(b.mainOpener) || '沒指定'}`);
    if (!same(a.closed || [], b.closed || [])) out.push(`店休日改為：${(b.closed || []).length ? days(m, b.closed) : '沒有'}`);
    for (const d of Object.keys(b.accept || {})) if (!same((a.accept || {})[d], b.accept[d])) out.push(`${days(m, [+d])} 缺人照樣開`);
    return out;
  }
  /* 同一個人 10 分鐘內連續改的，併成一筆顯示 */
  function group(list) {
    const out = []; for (const l of list.slice().sort((a, b) => a.at - b.at)) { const p = out[out.length - 1]; if (p && p.who === l.who && l.at - p.at < 6e5) { p.changes.push(...l.changes); p.at = l.at; } else out.push({ who: l.who, at: l.at, changes: l.changes.slice() }); }
    return out.reverse();
  }
  g.LacunaLog = { diff, apply, requests, month, group, clone, same };
  if (typeof module !== 'undefined') module.exports = g.LacunaLog;
})(typeof globalThis !== 'undefined' ? globalThis : this);
