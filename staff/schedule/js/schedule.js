/* 自動排班。純計算：進來是資料，出去是資料，不碰畫面也不碰資料庫。
   代碼：X 休假、T 特休、VO 開店、W 上班、K 廚房、F 外場（廚房人員支援外場）、V9／V10 晚班、V 老闆在店、'' 沒排 */
(function (g) {
  const R = g.LacunaRules || require('./rules.js');
  const pad = n => String(n).padStart(2, '0');
  const daysIn = m => new Date(+m.slice(0, 4), +m.slice(5), 0).getDate();
  const dow = (m, d) => new Date(+m.slice(0, 4), +m.slice(5) - 1, d).getDay();
  const key = (m, d) => m + '-' + pad(d);
  const num = s => Math.round(Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5);
  const iso = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const shiftMonth = (m, k) => { const t = new Date(+m.slice(0, 4), +m.slice(5) - 1 + k, 1); return t.getFullYear() + '-' + pad(t.getMonth() + 1); };
  const isOff = c => c === 'X' || c === '' || c == null;      // 例假、休息日、沒排班
  const isRest = c => isOff(c) || c === 'T' || c === '病';                  // 沒上班（含特休）
  const isWork = c => !isRest(c);
  // 酒吧的假日＝隔天放假的晚上：週五、週六、國定假日和補假的前一晚
  const dayOff = k => { const w = new Date(k + 'T00:00:00Z').getUTCDay(); return w === 0 || w === 6 || !!R.holidays[k] || R.makeup.includes(k); };
  const isBusy = (m, d) => dayOff(iso(num(key(m, d)) + 1));
  const lateCode = (m, d) => dow(m, d) === 6 ? 'V10' : 'V9';   // 晚班 PT：平常 21:00，週六 22:00
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

  const DEFAULTS = {
    flex: '4w', cycleStart: '2027-01-01',
    maxDraw: 5,         // 每人每月最多自己畫幾天（正職畫休、時薪不能來都算；特休和店休不算）
    maxRun: 5,          // 正職最多連上幾天
    minFloor: 2,        // 外場正職最少幾人（其餘可由晚班 PT 補）
    floorNeed: 3,       // 平日外場共幾人（含備料班；3 正職，或 2 正職＋晚班 PT）
    busyFloor: 4,       // 假日外場共幾人（含晚班 PT）
    busyMaxOff: 1,      // 假日最多幾位正職休
    kitchenPtDays: 20   // 廚房 PT 一個月目標幾天
  };

  /* 前後月的實際班表攤平成 {日期: 代碼}，給跨月的連上天數和週期檢查用 */
  function flat(cellsByMonth, sid) {
    const o = {};
    for (const m in cellsByMonth) { const n = daysIn(m), c = cellsByMonth[m][sid]; if (!c) continue; for (let d = 1; d <= n; d++) o[key(m, d)] = c[d] || ''; }
    return o;
  }

  /* 試幾種排法，挑問題最少的一份 */
  function generate(inp) {
    let best = null; const T = inp.tries || 8;
    for (let i = 0; i < T; i++) {
      const g1 = generateOnce(Object.assign({}, inp, { seed: (inp.seed || 7) + i * 101 })), c = check(Object.assign({}, inp, { cells: g1.cells }));
      const score = c.issues.reduce((a, x) => a + (x.level === 'bad' ? 100 : 1), 0);
      if (!best || score < best.score) best = { score, g1 }; if (!score) break;
    }
    return best.g1;
  }

  function generateOnce(inp) {
    const { month, staff } = inp, S = Object.assign({}, DEFAULTS, inp.settings), n = daysIn(month), rand = rng(inp.seed || 7);
    const D = Array.from({ length: n }, (_, i) => i + 1), busy = D.map(d => isBusy(month, d)), need = D.map((d, i) => (busy[i] ? S.busyFloor : S.floorNeed) - ((inp.cover || []).includes(d) ? 1 : 0));
    const act = staff.filter(s => s.active !== false && s.kind !== 'other' && (!s.from || s.from <= key(month, n)) && (!s.to || s.to >= key(month, 1)));
    const ft = act.filter(s => s.kind === 'ft'), kpt = act.filter(s => s.kind === 'pt' && s.kitchen), fpt = act.filter(s => s.kind === 'pt' && !s.kitchen);
    const kft = ft.filter(s => s.kitchen), notes = [], req = inp.requests || {}, closed = new Set(inp.closed || []);
    const has = (sid, k, d) => ((req[sid] || {})[k] || []).includes(d);
    const prev = {}; act.forEach(s => prev[s.id] = flat(inp.around || {}, s.id));

    // 1. 正職休假：先放畫休與特休，不夠的天數由程式補
    const st = ft.map(s => {
      const fixed = new Array(n + 1).fill(''), quota = (inp.quotas || {})[s.id] ?? 10;
      D.forEach(d => { if (has(s.id, 'leave', d)) fixed[d] = 'T'; else if (has(s.id, 'off', d) || closed.has(d)) fixed[d] = 'X'; });
      const given = fixed.filter(c => c === 'X').length, free = D.filter(d => !fixed[d] && !has(s.id, 'must', d)), add = Math.max(0, Math.min(quota - given, free.length));
      if (given > quota) notes.push({ level: 'warn', sid: s.id, text: `${s.name}畫休 ${given} 天，比這個月的 ${quota} 天多 ${given - quota} 天` });
      let tail = 0; for (let k = num(key(month, 1)) - 1; tail < 14 && prev[s.id][iso(k)] !== undefined && isWork(prev[s.id][iso(k)] || (prev[s.id][iso(k)] === '' ? 'W' : '')); k--) tail++;
      return { s, quota, fixed, free, add, given, tail };
    });
    const kOk = D.map(d => kpt.some(p => !has(p.id, 'off', d) && !closed.has(d)));
    const fOk = D.map(d => fpt.some(p => !has(p.id, 'off', d)) ? 1 : 0), hasMgr = st.some(p => p.s.mgr);
    const flex = R.flex[S.flex] || R.flex['4w'];
    // 上個月的休假也算進來，這樣跨月的週期也守得住。past[k]：k=0 是上月最後一天；undefined 表示沒有資料
    const pastOf = sid => Array.from({ length: flex.win - 1 }, (_, k) => { const v = prev[sid][iso(num(key(month, 1)) - 1 - k)]; return v === undefined ? undefined : v === 'X' || v === ''; });
    function restCost(past, offFn) {
      const a = []; for (let k = past.length - 1; k >= 0; k--) if (past[k] !== undefined) a.push(past[k] ? 1 : 0); for (let d = 1; d <= n; d++) a.push(offFn(d) ? 1 : 0);
      let c = 0; for (const [w, need] of [[flex.win, flex.rest], [flex.sub, flex.subOff]]) { let x = 0; for (let k = 0; k < a.length; k++) { x += a[k]; if (k >= w) x -= a[k - w]; if (k >= w - 1 && x < need) c += 120 * (need - x); } }
      return c;
    }
    st.forEach(p => p.past = pastOf(p.s.id).map((v, k) => v && prev[p.s.id][iso(num(key(month, 1)) - 1 - k)] === '' ? false : v));
    const pick = st.map(p => { // 平均撒開當起點
      const f = p.free.slice(), out = new Set(); for (let i = 0; i < p.add; i++) { const j = Math.min(f.length - 1, Math.floor((i + rand()) * f.length / p.add)); let t = j; while (out.has(f[t])) t = (t + 1) % f.length; out.add(f[t]); } return out;
    });
    const offAt = (i, d) => st[i].fixed[d] !== '' || pick[i].has(d);
    const xAt = (i, d) => st[i].fixed[d] === 'X' || pick[i].has(d);
    function personCost(i) {
      let c = 0, run = st[i].tail, b = 0;
      for (let d = 1; d <= n; d++) {
        if (offAt(i, d)) { run = 0; if (busy[d - 1] && xAt(i, d)) b++; }
        else { run++; if (run > S.maxRun) c += 400; if (d > 1 && d < n && offAt(i, d - 1) && offAt(i, d + 1)) c += 6; }
        if (pick[i].has(d) && !(d > 1 && offAt(i, d - 1)) && !(d < n && offAt(i, d + 1))) c += 3;
      }
      // 不管週期從哪天起算，都盡量讓每段都夠休
      // 月底不要大家都剛好連上滿，下個月一號才排得開
      const end = run >= S.maxRun - 1 ? 12 : run >= S.maxRun - 2 ? 5 : 0;
      return c + end + b * b * 3 + restCost(st[i].past, d => xAt(i, d));
    }
    function dayCost(d) {
      if (closed.has(d)) return 0;
      let off = 0, open = 0, floor = 0, mgr = 0, k = kOk[d - 1];
      for (let i = 0; i < st.length; i++) { if (offAt(i, d)) { off++; continue; } if (st[i].s.open && !st[i].s.kitchen) open++; if (st[i].s.mgr) mgr++; if (st[i].s.kitchen) { if (!k) k = true; else floor++; } else floor++; }
      let c = 0; if (hasMgr && !mgr) c += 2000; if (!open) c += 900; if (!k) c += 900; if (floor < S.minFloor) c += 350 * (S.minFloor - floor); const short = need[d - 1] - floor - fOk[d - 1]; if (short > 0) c += (busy[d - 1] ? 150 : 200) * short;
      if (busy[d - 1] && off > S.busyMaxOff) c += 45 * (off - S.busyMaxOff); return c + off * off * 4 + (busy[d - 1] ? off * 14 : 0);
    }
    const movable = st.map((p, i) => i).filter(i => st[i].add && st[i].free.length > st[i].add);
    if (movable.length) {
      let pc = st.map((_, i) => personCost(i)), dc = [0, ...D.map(dayCost)], cost = pc.reduce((a, b) => a + b, 0) + dc.reduce((a, b) => a + b, 0), best = cost, keep = pick.map(s => new Set(s));
      const N = 45000;
      for (let t = 0; t < N; t++) {
        const T = 60 * Math.pow(0.004, t / N), i = movable[Math.floor(rand() * movable.length)], cur = [...pick[i]], a = cur[Math.floor(rand() * cur.length)], b = st[i].free[Math.floor(rand() * st[i].free.length)];
        if (pick[i].has(b)) continue;
        pick[i].delete(a); pick[i].add(b);
        const np = personCost(i), na = dayCost(a), nb = dayCost(b), df = np - pc[i] + na - dc[a] + nb - dc[b];
        if (df <= 0 || rand() < Math.exp(-df / T)) { pc[i] = np; dc[a] = na; dc[b] = nb; cost += df; if (cost < best - 1e-9) { best = cost; keep = pick.map(s => new Set(s)); } }
        else { pick[i].delete(b); pick[i].add(a); }
      }
      keep.forEach((s, i) => pick[i] = s);
    }

    const cells = {}; act.forEach(s => cells[s.id] = {});
    const auto = {}; // 哪些休假是程式補的
    st.forEach((p, i) => { auto[p.s.id] = [...pick[i]].sort((a, b) => a - b); D.forEach(d => { cells[p.s.id][d] = st[i].fixed[d] || (pick[i].has(d) ? 'X' : 'W'); }); });
    act.filter(s => s.kind === 'pt').forEach(s => D.forEach(d => cells[s.id][d] = has(s.id, 'off', d) ? 'X' : ''));
    act.filter(s => s.kind === 'owner').forEach(s => D.forEach(d => cells[s.id][d] = has(s.id, 'off', d) ? 'X' : has(s.id, 'on', d) ? 'V' : ''));
    const works = (s, d) => isWork(cells[s.id][d]);

    // 2. 廚房：一天一位。正職廚房休的那天一定是 PT；兩個都能來時，看外場缺不缺人和 PT 連上幾天
    const kc = kft[0], kp = kpt[0], choice = {}, flexDays = [];
    D.forEach(d => {
      if (closed.has(d)) { choice[d] = ''; return; }
      const a = kc && works(kc, d), b = kp && !has(kp.id, 'off', d);
      if (a && b) flexDays.push(d); else choice[d] = a ? 'ft' : b ? 'pt' : '';
    });
    const floorN = (d, c) => ft.filter(s => works(s, d) && !(s === kc && c === 'ft')).length;
    let tailP = 0; if (kp) for (let k = num(key(month, 1)) - 1; tailP < 14 && isWork(prev[kp.id][iso(k)]) && prev[kp.id][iso(k)]; k--) tailP++;
    const kPast = kp ? pastOf(kp.id) : [], kTarget = Math.round(S.kitchenPtDays * n / 31);
    const kCost = () => {
      let c = 0, run = tailP, tot = 0;
      for (let d = 1; d <= n; d++) { if (choice[d] === 'pt') { run++; tot++; if (run > S.maxRun) c += 25 * (run - S.maxRun); if (d > 1 && d < n && choice[d - 1] !== 'pt' && choice[d + 1] !== 'pt') c += 4; } else run = 0;
        if (choice[d] === 'ft') { const f = floorN(d, 'ft'); if (f < S.minFloor) c += 500; else if (f < need[d - 1]) { const short = need[d - 1] - f - fOk[d - 1]; c += short > 0 ? 120 * short : 6; } if (busy[d - 1]) c += 5; } }
      return c + 4 * Math.abs(tot - kTarget) + (kp ? 2 * restCost(kPast, d => choice[d] !== 'pt') : 0);
    };
    flexDays.forEach(d => choice[d] = rand() < .5 ? 'pt' : 'ft');
    if (flexDays.length) { let c = kCost(), b = c, keep = { ...choice }; for (let t = 0; t < 6000; t++) { const T = 20 * Math.pow(.01, t / 6000), d = flexDays[Math.floor(rand() * flexDays.length)], o = choice[d]; choice[d] = o === 'pt' ? 'ft' : 'pt'; const x = kCost(); if (x <= c || rand() < Math.exp((c - x) / T)) { c = x; if (c < b) { b = c; keep = { ...choice }; } } else choice[d] = o; } Object.assign(choice, keep); }
    D.forEach(d => { if (choice[d] === 'pt') { cells[kp.id][d] = 'K'; if (kc && works(kc, d)) cells[kc.id][d] = 'F'; } else if (choice[d] === 'ft') cells[kc.id][d] = 'K'; });

    // 3. 開店：主責上班就由主責開，主責休的日子由其他能開店的人平均分
    const openers = ft.filter(s => s.open), main = openers.find(s => s.id === inp.mainOpener) || null, cnt = {}; openers.forEach(s => cnt[s.id] = 0);
    const left = []; D.forEach(d => { if (closed.has(d)) return; if (main && works(main, d) && cells[main.id][d] !== 'K') { cells[main.id][d] = 'VO'; return; } left.push(d); });
    left.map(d => ({ d, c: openers.filter(s => works(s, d) && cells[s.id][d] !== 'K') })) // 顧廚房的人不能同時開店
      .sort((a, b) => a.c.length - b.c.length || a.d - b.d).forEach(({ d, c }) => {
      if (!c.length) return; c.sort((a, b) => cnt[a.id] - cnt[b.id] || (cells[a.id][d - 1] === 'VO') - (cells[b.id][d - 1] === 'VO')); cells[c[0].id][d] = 'VO'; cnt[c[0].id]++;
    });

    // 4. 晚班 PT：外場正職不到需要的人數就來；平常 21:00，週六 22:00
    fpt.forEach(p => D.forEach(d => {
      if (closed.has(d) || cells[p.id][d] === 'X') return; const f = floorN(d, choice[d]);
      if (f < need[d - 1]) cells[p.id][d] = lateCode(month, d);
    }));

    return { month, cells, auto, notes, mainOpener: main ? main.id : '' };
  }

  /* 其他都不動，只把沒人開店的日子補上 */
  function fillOpeners(inp) {
    const { month, staff } = inp, cells = JSON.parse(JSON.stringify(inp.cells)), n = daysIn(month), closed = new Set(inp.closed || []), added = [];
    const op = staff.filter(s => s.kind === 'ft' && s.open && cells[s.id]), cnt = Object.fromEntries(op.map(s => [s.id, 0])), left = [];
    for (let d = 1; d <= n; d++) { if (closed.has(d)) continue; const o = op.find(s => cells[s.id][d] === 'VO'); if (o) { if (o.id !== inp.mainOpener) cnt[o.id]++; } else left.push(d); }
    left.map(d => ({ d, c: op.filter(s => ['W', 'F', ''].includes(cells[s.id][d])) })).sort((a, b) => a.c.length - b.c.length || a.d - b.d).forEach(({ d, c }) => {
      const m = c.find(s => s.id === inp.mainOpener), p = m || c.sort((a, b) => cnt[a.id] - cnt[b.id] || (cells[a.id][d - 1] === 'VO') - (cells[b.id][d - 1] === 'VO'))[0]; if (!p) return; cells[p.id][d] = 'VO'; if (!m) cnt[p.id]++; added.push([d, p.id]);
    });
    return { cells, added: added.sort((a, b) => a[0] - b[0]) };
  }

  /* 檢查一份班表（自動排的或手動改過的都用同一套） */
  function check(inp) {
    const { month, staff, cells } = inp, S = Object.assign({}, DEFAULTS, inp.settings), n = daysIn(month), out = [], closed = new Set(inp.closed || []), req = inp.requests || {};
    const act = staff.filter(s => cells[s.id]), ft = act.filter(s => s.kind === 'ft'), add = (level, text, day, sid, kind) => { const ok = kind && ((inp.accept || {})[day] || []).includes(text); out.push({ level: ok ? 'warn' : level, text: ok ? text + '（你決定照這樣）' : text, day, sid, kind: ok ? '' : kind, raw: text }); };
    const flex = R.flex[S.flex] || R.flex['4w'], all = Object.assign({}, inp.around, { [month]: cells });
    for (let d = 1; d <= n; d++) {
      if (closed.has(d)) continue;
      const at = c => act.filter(s => cells[s.id][d] === c), vo = at('VO').length, k = at('K').length, w = ft.filter(s => isWork(cells[s.id][d]) && cells[s.id][d] !== 'K').length;
      if (!vo) add('bad', `${d} 日沒有人開店`, d, '', 'open'); if (vo > 1) add('warn', `${d} 日排了 ${vo} 位開店`, d);
      if (!k) add('bad', `${d} 日廚房沒有人`, d, '', 'kitchen'); if (k > 1) add('warn', `${d} 日廚房排了 ${k} 位`, d);
      const late = act.filter(s => s.kind === 'pt' && !s.kitchen && isWork(cells[s.id][d])).length + ((inp.cover || []).includes(d) ? 1 : 0), busy = isBusy(month, d), want = busy ? S.busyFloor : S.floorNeed, mgrs = ft.filter(s => s.mgr);
      if (mgrs.length && !mgrs.some(s => isWork(cells[s.id][d]))) add('bad', `${d} 日 ${mgrs.map(s => s.name).join('、')}都休，沒有經理在場`, d, '', 'mgr');
      if (w < S.minFloor) add('bad', `${d} 日外場正職只有 ${w} 位`, d, '', 'floor');
      else if (w + late < want) add('bad', `${d} 日${busy ? '是假日，' : ''}外場只有 ${w + late} 位，需要 ${want} 位`, d, '', 'floor');
      if (at('V9').length && lateCode(month, d) === 'V10') add('warn', `${d} 日是週六，晚班應該是 22:00`, d); if (at('V10').length && lateCode(month, d) === 'V9') add('warn', `${d} 日不是週六，晚班應該是 21:00`, d);
    }
    const cyc = {};
    for (const s of act) {
      if (s.kind === 'owner') continue; const c = cells[s.id], f = flat(all, s.id), q = (inp.quotas || {})[s.id];
      const codeOf = day => f[day] === undefined ? undefined : s.kind === 'ft' && f[day] === '' ? 'W' : f[day];
      if (s.kind === 'ft') {
        let x = 0; for (let d = 1; d <= n; d++) if (c[d] === 'X') x++;
        if (q != null && x !== q) add('warn', `${s.name}休 ${x} 天，這個月應該休 ${q} 天`, null, s.id);
      }
      const r = req[s.id] || {}; const miss = (r.off || []).filter(d => isWork(c[d])); if (miss.length) add('bad', `${s.name}畫休的 ${miss.join('、')} 日被排了班`, miss[0], s.id);
      let run = 0, from = num(key(month, 1)) - 14, worst = 0, end = 0;
      for (let k = from; k <= num(key(month, n)); k++) { const v = codeOf(iso(k)); if (v !== undefined && isWork(v)) { run++; if (run > worst && k >= num(key(month, 1))) { worst = run; end = k; } } else run = 0; }
      const lim = s.kind === 'ft' ? S.maxRun : S.maxRun + 1; if (worst > lim) add('warn', `${s.name}連續上班 ${worst} 天，到 ${+iso(end).slice(8)} 日`, +iso(end).slice(8), s.id);
      // 週期
      const c0 = num(S.cycleStart), m0 = num(key(month, 1)), m1 = num(key(month, n)); const win = (len, need, label) => {
        let state = 'ok'; for (let a = c0 + Math.floor((m0 - c0) / len) * len; a <= m1; a += len) {
          if (a < c0) continue; // 起算日以前不檢查
          let x = 0, unk = 0; for (let k = a; k < a + len; k++) { const v = codeOf(iso(k)); if (v === undefined) unk++; else if (isOff(v)) x++; }
          if (x + unk < need) { state = 'bad'; add('bad', `${s.name} ${+iso(a).slice(5, 7)}/${+iso(a).slice(8)} 起的 ${len / 7} 週只休 ${x} 天，${flex.name}至少要 ${need} 天${label}`, null, s.id); } else if (unk && x < need && state === 'ok') state = 'open';
        } return state;
      };
      const a = win(flex.sub, flex.subOff, '例假'), b = win(flex.win, flex.rest, '例假加休息日'); cyc[s.id] = a === 'bad' || b === 'bad' ? 'bad' : a === 'open' || b === 'open' ? 'open' : 'ok';
    }
    return { issues: out, cycle: cyc, stats: stats(inp) };
  }

  /* 排不出人力時：列出這一天可以怎麼處理，讓老闆選。resolve 只動必要的格子，不整月重排 */
  const clone = o => JSON.parse(JSON.stringify(o));
  const lackOf = inp => check(inp).issues.filter(i => i.level === 'bad' && i.kind).sort((a, b) => a.day - b.day);
  function resolve(inp, issue, choice) {
    const d = issue.day, m = inp.month, n = daysIn(m), S = Object.assign({}, DEFAULTS, inp.settings), x = clone({ cells: inp.cells, requests: inp.requests || {}, closed: inp.closed || [], accept: inp.accept || {}, cover: inp.cover || [] });
    const now = () => Object.assign({}, inp, x), any = (c, day) => inp.staff.some(s => (x.cells[s.id] || {})[day] === c); let back = 0;
    if (choice === 'accept') x.accept[d] = [...(x.accept[d] || []), issue.raw];
    else if (choice === 'close') { x.closed = [...new Set([...x.closed, d])].sort((a, b) => a - b); inp.staff.forEach(s => { const c = x.cells[s.id]; if (c && isWork(c[d])) c[d] = s.kind === 'ft' ? 'X' : ''; }); }
    else {
      const s = inp.staff.find(p => p.id === choice), c = x.cells[s.id], was = c[d], r = x.requests[s.id] = Object.assign({ off: [], leave: [], on: [] }, x.requests[s.id]);
      r.off = r.off.filter(k => k !== d); r.leave = r.leave.filter(k => k !== d);
      if (s.kind === 'owner') { c[d] = 'V'; r.on = [...new Set([...r.on, d])].sort((a, b) => a - b); x.cover = [...new Set([...x.cover, d])].sort((a, b) => a - b); }
      else if (s.kind === 'pt') c[d] = s.kitchen ? 'K' : lateCode(m, d);
      else {
        r.must = [...new Set([...(r.must || []), d])]; c[d] = s.kitchen && !any('K', d) ? 'K' : s.open && !any('VO', d) ? 'VO' : s.kitchen ? 'F' : 'W';
        if (was === 'X') { // 少休的那天，找影響最小的一天補回去
          const score = () => check(now()).issues.reduce((a, i) => a + (i.level === 'bad' ? 100 : 3), 0), base = score(); let best = null;
          for (let k = 1; k <= n; k++) {
            if (k === d || (c[k] !== 'W' && c[k] !== 'F') || x.closed.includes(k) || r.must.includes(k)) continue; const old = c[k]; c[k] = 'X'; const pt = support(k);
            const v = score() + (isBusy(m, k) ? 2 : 0) - (c[k - 1] === 'X' || c[k + 1] === 'X' ? 1 : 0); if (!best || v < best.v) best = { v, k }; c[k] = old; if (pt) x.cells[pt][k] = '';
          }
          if (best && best.v <= base) { back = best.k; c[back] = 'X'; support(back); }
        }
      }
    }
    function support(k) { // 補休後外場不夠，晚班時薪能來就叫
      const f = inp.staff.filter(s => s.kind === 'ft' && x.cells[s.id] && isWork(x.cells[s.id][k]) && x.cells[s.id][k] !== 'K').length, want = (isBusy(m, k) ? S.busyFloor : S.floorNeed) - (x.cover.includes(k) ? 1 : 0), p = inp.staff.find(s => s.kind === 'pt' && !s.kitchen && (x.cells[s.id] || { [k]: 'X' })[k] === '');
      if (f >= want || !p || inp.staff.some(s => s.kind === 'pt' && !s.kitchen && isWork((x.cells[s.id] || {})[k]))) return ''; x.cells[p.id][k] = lateCode(m, k); return p.id;
    }
    return Object.assign(x, { back });
  }
  function options(inp, issue) {
    const d = issue.day, k = issue.kind, before = new Set(check(inp).issues.map(i => i.text)), o = [];
    const who = inp.staff.filter(s => inp.cells[s.id] && isRest(inp.cells[s.id][d]) && s.kind !== 'owner' && (k === 'mgr' ? s.mgr && s.kind === 'ft' : k === 'open' ? s.open && s.kind === 'ft' : k === 'kitchen' ? s.kitchen : /外場正職只有/.test(issue.raw) ? s.kind === 'ft' : s.kind === 'ft' || !s.kitchen));
    for (const s of who) {
      const r = resolve(inp, issue, s.id), was = inp.cells[s.id][d], c = check(Object.assign({}, inp, r)), solved = !c.issues.some(i => i.level === 'bad' && i.kind === k && i.day === d), extra = c.issues.filter(i => !before.has(i.text) && i.day !== d).map(i => i.text);
      const drew = ((inp.requests || {})[s.id] || {}).off || [];
      const a = []; if (s.kind === 'ft') a.push(was === 'T' ? '原本請特休' : drew.includes(d) ? '原本畫休' : '原本排休'); else if (s.kind === 'pt' && was === 'X') a.push('原本說不能來');
      if (was === 'X' && s.kind === 'ft') a.push(r.back ? `改在 ${r.back} 日補休` : '這個月找不到日子補休'); if (!solved) a.push('加上這位還是不夠'); if (extra.length) a.push('會變成：' + extra[0]);
      o.push({ id: s.id, label: `請${s.name}來上班`, note: a.join('，'), rank: (solved ? 0 : 50) + extra.length * 10 + (was === 'T' ? 5 : was === 'X' && drew.includes(d) ? 3 : 0) });
    }
    o.sort((a, b) => a.rank - b.rank);
    o.push({ id: 'accept', label: '就照這樣開', note: '之後不再列為問題' }, { id: 'close', label: '這天店休', note: '' }); return o;
  }

  function stats({ month, staff, cells, closed }) {
    const n = daysIn(month), o = {};
    for (const s of staff) { const c = cells[s.id]; if (!c) continue; const t = { off: 0, leave: 0, open: 0, kitchen: 0, floor: 0, late: 0, work: 0, busyOff: 0 }; for (let d = 1; d <= n; d++) { const v = c[d] || ''; if (v === 'X') { t.off++; if (isBusy(month, d) && !(closed || []).includes(d)) t.busyOff++; } if (v === 'T') t.leave++; if (/^VO/i.test(v)) t.open++; if (v === 'K') t.kitchen++; if (v === 'F') t.floor++; if (/^V\d/.test(v)) t.late++; if (isWork(v)) t.work++; } o[s.id] = t; }
    return o;
  }

  g.LacunaSchedule = { generate, fillOpeners, check, stats, daysIn, dow, key, num, iso, shiftMonth, isWork, isRest, isOff, isBusy, lateCode, lackOf, options, resolve, DEFAULTS };
  if (typeof module !== 'undefined') module.exports = g.LacunaSchedule;
})(typeof globalThis !== 'undefined' ? globalThis : this);
