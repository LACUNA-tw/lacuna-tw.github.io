/* 存取資料。畫面只認得 Store。畫休一人一份、班表一月一份，分開存，權限才分得開。 */
(function (g) {
  const L = g.LacunaLog, R = g.LacunaRules, COLL = { staff: 'sched_people', settings: 'sched_settings', leave: 'sched_leave' }, KEYS = ['off', 'leave', 'on', 'must'];
  const data = { staff: {}, settings: {}, months: {}, leave: {} }, raw = { sched_months: {}, sched_requests: {} }, pend = new Map(), fly = new Map(), timers = {};
  let F = null, offs = [], me = null, onChange = () => { }, onStatus = () => { }, long = v => v;
  const yearly = m => Object.keys(R.holidays).filter(k => k.startsWith(m + '-') && R.closedOn.includes(R.holidays[k])).map(k => +k.slice(8));
  const blank = { sched_months: m => ({ month: m, cells: null, closed: yearly(m), mainOpener: '' }), sched_requests: id => ({ month: id.slice(0, 7), person: id.slice(8), off: [], leave: [], on: [] }) };
  const strip = o => { const x = L.clone(o); for (const k of ['rev', 'lid', 'by', 'at', 'id']) delete x[k]; return x; };
  const view = (coll, id) => { const o = raw[coll][id] ? strip(raw[coll][id]) : blank[coll](id); for (const q of [fly, pend]) { const p = q.get(coll + '/' + id); if (p) L.apply(o, p.ops); } return o; };
  const ids = coll => [...new Set([...Object.keys(raw[coll]), ...[...pend.keys(), ...fly.keys()].filter(k => k.startsWith(coll + '/')).map(k => k.split('/')[1])])];
  function build() {
    const o = {}; for (const m of ids('sched_months')) o[m] = Object.assign(view('sched_months', m), { requests: {} });
    for (const id of ids('sched_requests')) { const r = view('sched_requests', id), m = r.month; o[m] = o[m] || Object.assign(blank.sched_months(m), { requests: {} }); o[m].requests[r.person] = Object.fromEntries(KEYS.filter(k => r[k]).map(k => [k, r[k]])); }
    data.months = o;
  }
  const name = id => (data.staff[id] || {}).name || '';
  function queue(coll, id, ops, note) { if (!ops.length) return; const k = coll + '/' + id, p = pend.get(k) || { coll, id, ops: [] }; p.ops.push(...ops); if (note) p.note = note; pend.set(k, p); clearTimeout(timers[k]); timers[k] = setTimeout(() => flush(k), 1000); onStatus('saving'); }
  async function flush(k) {
    clearTimeout(timers[k]); if (fly.has(k) || !pend.has(k)) return; const p = pend.get(k); pend.delete(k); fly.set(k, p); const m = p.id.slice(0, 7);
    try {
      const r = await F.commit(p.coll, p.id, m, live => {
        const a = live || blank[p.coll](p.id), b = L.apply(L.clone(a), p.ops), ch = p.coll === 'sched_months' ? L.month(m, a, b, name, long) : L.requests(m, name(b.person), a, b);
        if (L.same(a, b)) return null; return { next: b, changes: p.note ? [p.note, ...ch] : ch.length ? ch : ['更新內部設定'] };
      });
      fly.delete(k); if (r && !((raw[p.coll][p.id] || {}).rev > r.rev)) raw[p.coll][p.id] = r; build();
      if (pend.has(k)) flush(k); else if (!pend.size && !fly.size) onStatus('saved');
    } catch (e) {
      fly.delete(k);
      if (/permission|unauthenticated|invalid-argument/.test(e.code || '')) { pend.delete(k); build(); onStatus('denied'); onChange('months'); return; }
      const q = pend.get(k); pend.set(k, { ...p, ops: [...p.ops, ...(q ? q.ops : [])], note: (q && q.note) || p.note }); onStatus('failed'); timers[k] = setTimeout(() => flush(k), 4000);
    }
  }
  g.LacunaStore = {
    data, on(change, status) { onChange = change; onStatus = status; }, label(f) { long = f; },
    open(user) {
      F = g.LacunaFire; me = user; offs.forEach(f => f()); offs = []; const list = ['sched_people', 'sched_settings', 'sched_months', 'sched_requests', ...(me.edit ? ['sched_leave'] : [])], back = Object.fromEntries(Object.entries(COLL).map(([a, b]) => [b, a]));
      return Promise.race([new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 20000)), Promise.all(list.map(c => new Promise((yes, no) => offs.push(F.watch(c, docs => {
        if (raw[c]) { const o = {}; docs.forEach(d => { const was = raw[c][d.id]; o[d.id] = was && was.rev > d.rev ? was : d; }); raw[c] = o; build(); } else data[back[c]] = Object.fromEntries(docs.map(d => [d.id, d]));
        yes(); onChange(c);
      }, no)))))]);
    },
    close() { offs.forEach(f => f()); offs = []; pend.clear(); for (const k in data) data[k] = {}; for (const k in raw) raw[k] = {}; },
    save(col, id, doc, note) {
      if (col !== 'months') { data[col][id] = L.clone(doc); onStatus('saving'); F.put(COLL[col], id, doc).then(() => onStatus('saved'), e => onStatus(/permission/.test(e.code || '') ? 'denied' : 'failed')); return; }
      const req = (doc.requests || {}), b = L.clone(doc); delete b.requests; const a = view('sched_months', id);
      const before = data.months[id] ? data.months[id].requests : {}; queue('sched_months', id, L.diff(a, b), note);
      for (const p of new Set([...Object.keys(before), ...Object.keys(req)])) { const rid = id + '_' + p, x = view('sched_requests', rid), y = Object.assign(blank.sched_requests(rid), req[p] || {}); queue('sched_requests', rid, L.diff(x, y), ''); }
      build();
    },
    flushAll() { for (const k of [...pend.keys()]) flush(k); }, busy: () => pend.size + fly.size > 0
  };
})(typeof globalThis !== 'undefined' ? globalThis : this);
