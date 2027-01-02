/* LACUNA 備料：換算規則。一包 700 ml、一杯出 90 ml，以 1 g 約 1 ml 估算，酊劑滴數不計。 */
(function (root) {
  const PACK = 700, SERVE = 90;
  const wet = (r) => !r.after && (r.u === "g" || r.u === "ml");
  const raw = (d) => d.rows.filter(wet).reduce((a, r) => a + (+r.q || 0), 0);
  const portion = (d) => +d.yield || raw(d) || 1;
  /* 差不到 0.15 份就不多備一份，跟原本表上的進位一致 */
  /* 青壤照店裡的表固定份數，不用總量換算（老闆 2027-01-01 決定；三包由五包、七包等比推） */
  const FIXED = { d06: { 3: 24, 5: 40, 7: 55 } };
  const forPacks = (d, p) => FIXED[d.id]?.[p] || Math.max(1, Math.ceil((p * PACK) / portion(d) - 0.15));
  /* LACUNA Mary 的番茄汁出杯時才倒，包裝裡只有 90 ml 酒液（老闆 2027-01-02 決定） */
  const pour = (d) => (d.id === "d15" ? { ...d, rows: d.rows.map((r) => (r.n === "番茄汁" ? { ...r, after: true } : r)) } : d);
  const forServes = (d, c) => Math.max(1, Math.ceil((c * SERVE) / portion(d) - 1e-9));
  const count = (d, s) => (s.by === "pack" ? forPacks(d, s.v) : s.by === "out" ? forServes(d, s.v) : Math.max(1, s.v));
  const serves = (d, s) => (s.by === "out" ? s.v : Math.floor((count(d, s) * portion(d)) / SERVE + 0.02));
  const start = (d) => (d.mode === "pack" ? { by: "pack", v: 5 } : { by: "n", v: d.batch || 1 });
  const fmt = (n) => (Math.round(n * 1000) / 1000).toLocaleString("en-US", { maximumFractionDigits: Math.abs(n) >= 10 ? 2 : 3 });
  const same = (a, b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "");
  const amt = (r) => (r.q == null ? "" : fmt(r.q) + (r.u ? " " + r.u : ""));
  function diff(a, b) {
    const out = [], key = b.rows ? "rows" : "items", old = new Map((a[key] || []).map((r) => [r.k, r]));
    const T = { name: "名稱", en: "英文名稱", garnish: "Garnish", note: "備註", method: "做法", section: "分類", group: "分類" };
    for (const f in T) if (!same(a[f], b[f])) out.push(f === "name" || f === "en" || f.length === 7 || f === "group" ? `${T[f]}：${a[f] || "空白"} → ${b[f] || "空白"}` : `${T[f]}改為：${b[f] || "空白"}`);
    for (const r of b[key] || []) {
      const p = old.get(r.k); old.delete(r.k);
      if (!p) { out.push(`新增 ${r.n} ${amt(r)}`.trim()); continue; }
      if (p.n !== r.n) out.push(`${p.n} 改名為 ${r.n}`);
      if (!same(p.q, r.q) || !same(p.u, r.u)) out.push(`${r.n}：${amt(p) || "未填"} → ${amt(r) || "未填"}`);
    }
    for (const p of old.values()) out.push(`刪除 ${p.n} ${amt(p)}`.trim());
    if (!same(a.yield, b.yield)) out.push(`一份成品量：${a.yield ? a.yield + " ml" : "照材料合計"} → ${b.yield ? b.yield + " ml" : "照材料合計"}`);
    if (!!a.archived !== !!b.archived) out.push(b.archived ? "收進封存" : "從封存拿出來");
    return out;
  }
  root.PrepCore = { PACK, SERVE, raw, portion, pour, count, serves, start, fmt, diff };
})(typeof window !== "undefined" ? window : globalThis);
