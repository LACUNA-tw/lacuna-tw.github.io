/* 特休天數。純計算，不碰畫面也不碰資料庫。 */
(function (g) {
  const R = g.LacunaRules || require('./rules.js');
  /* 特休：依到職日算某天為止的天數與下一次增加（週年制） */
  function annualLeave(hire, onDate) {
    const add = m => { const t = new Date(Date.UTC(+hire.slice(0, 4), +hire.slice(5, 7) - 1 + m, +hire.slice(8, 10))); return t.toISOString().slice(0, 10); };
    let now = null, next = null; const table = R.annualLeave.concat(Array.from({ length: 14 }, (_, i) => [132 + i * 12, Math.min(30, 17 + i)]));
    for (const [m, d] of table) { const day = add(m); if (day <= onDate) now = { from: day, days: d }; else { next = { from: day, days: d }; break; } }
    return { now, next };
  }
  g.LacunaLeave = { annualLeave };
  if (typeof module !== 'undefined') module.exports = g.LacunaLeave;
})(typeof globalThis !== 'undefined' ? globalThis : this);
