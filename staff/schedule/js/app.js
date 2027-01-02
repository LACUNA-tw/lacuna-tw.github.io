{
  const S = LacunaSchedule, V = LacunaLeave, R = LacunaRules, F = LacunaFire, H = LacunaLog, DB = LacunaStore, D = DB.data;
  const $ = s => document.querySelector(s), main = $('#main'), sheet = $('#sheet');
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';'), nt = v => (v < 0 ? '−' : '') + Math.abs(Math.round(v)).toLocaleString('en-US');
  const WD = '日一二三四五六', pad = n => String(n).padStart(2, '0');
  const today = () => { const t = new Date(); return t.getFullYear() + '-' + pad(t.getMonth() + 1) + '-' + pad(t.getDate()); };
  const NAME = { X: '休', T: '特', VO: '開', W: '', K: '廚', F: '外', V9: '9', V10: '10', V: 'V', '': '' };
  const LONG = { X: '休假', T: '特休', VO: '開店', W: '上班', K: '廚房', F: '支援外場', V9: '21:00 班', V10: '22:00 班', V: '老闆在店', '': '沒排班' };
  const SHEET = { X: 'X', T: 'T', VO: 'Vo', W: '', K: 'K', F: '外', V9: 'V9', V10: 'V10', V: 'V', '': '' };
  // 過去假表裡的代號（V6、V10.5、Vo4、病…）照原樣顯示
  const nameOf = v => NAME[v] ?? (/^V\d/.test(v) ? v.slice(1) : v), sheetOf = v => SHEET[v] ?? v;
  const longOf = v => { const t = /^V(\d+)(\.5)?$/.exec(v); return LONG[v] ?? (t ? `${+t[1] + 12}:${t[2] ? '30' : '00'} 班` : v === '病' ? '病假' : v); };
  const clsOf = v => NAME[v] !== undefined ? v : /^VO/i.test(v) ? 'VO' : /^V\d/.test(v) ? 'V9' : v === '病' ? 'X' : '';
  const ui = { tab: 'plan', month: '', mode: 'plan', ready: false, err: '', owner: false, edit: false, person: '', me: null }; // owner 老闆；edit 可以改班表（經理）；person 這個帳號是誰
  let undo = null, working = false, dirty = false;

  /* ---------- 讀資料的小工具 ---------- */
  const staff = () => Object.values(D.staff).filter(s => s && s.id).sort((a, b) => (a.order || 99) - (b.order || 99));
  const onMonth = m => { // 過去的月份只列當時在班表上的人；轉正職以前算時薪
    const doc = monthDoc(m), end = S.key(m, S.daysIn(m)), had = id => (doc.cells || {})[id];
    return staff().filter(s => s.kind !== 'other' && ((!doc.old && s.active !== false && (!s.hire || s.hire <= end)) || had(s.id))).map(s => s.kind === 'ft' && s.hire && s.hire > end ? Object.assign({}, s, { kind: 'pt' }) : s);
  };
  const setting = () => Object.assign({}, S.DEFAULTS, D.settings.schedule);
  const yearlyClosed = m => Object.keys(R.holidays).filter(k => k.startsWith(m + '-') && R.closedOn.includes(R.holidays[k])).map(k => +k.slice(8));
  const monthDoc = m => D.months[m] || { month: m, requests: {}, cells: null, closed: yearlyClosed(m), mainOpener: '' };
  const yearOf = m => +m.slice(0, 4), moOf = m => +m.slice(5);
  const quotaOf = m => { const q = (D.settings['year' + yearOf(m)] || {}).quota || {}; return +(q[moOf(m)] ?? 10); };
  const quotas = m => Object.fromEntries(onMonth(m).filter(s => s.kind === 'ft').map(s => [s.id, quotaOf(m)]));
  const around = m => Object.fromEntries([-1, 1].map(k => S.shiftMonth(m, k)).filter(x => D.months[x] && D.months[x].cells).map(x => [x, D.months[x].cells]));
  const pack = (m, doc) => ({ month: m, staff: onMonth(m), requests: doc.requests || {}, closed: doc.closed || [], quotas: quotas(m), mainOpener: doc.mainOpener || suggest(m), around: around(m), settings: setting(), cells: doc.cells, accept: doc.accept || {}, cover: doc.cover || [] });
  const saveMonth = (m, doc, note) => { doc.month = m; DB.save('months', m, doc, note); };
  const mayDraw = (sid, doc) => ui.edit || (sid === ui.person && !doc.cells); // 大家畫自己的；班表排出來以後只有經理能動
  const copyDoc = m => JSON.parse(JSON.stringify(monthDoc(m)));
  const title = m => `${yearOf(m)} 年 ${moOf(m)} 月`;
  function suggest(m) { // 主責開店：找最久沒輪到的人
    const o = staff().filter(s => s.open && !s.kitchen && s.active !== false && s.kind === 'ft'); // 廚房的人可以代開店，不當主責 if (!o.length) return '';
    const last = id => Object.keys(D.months).filter(k => k < m && D.months[k].mainOpener === id).sort().pop() || '';
    return o.slice().sort((a, b) => last(a.id).localeCompare(last(b.id)))[0].id;
  }
  const drawn = (doc, id) => ((doc.requests[id] || {}).off || []).filter(d => !(doc.closed || []).includes(d)).length; // 自己畫的天數，店休不算
  const mgrClash = (doc, d) => { const g = staff().filter(s => s.mgr && s.kind === 'ft' && s.active !== false), r = id => doc.requests[id] || {}; return g.length > 1 && !(doc.closed || []).includes(d) && g.every(s => [...(r(s.id).off || []), ...(r(s.id).leave || [])].includes(d)) ? g.map(s => s.name).join('和') : ''; };
  const toast = t => { const e = $('#toast'); e.textContent = t; e.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => e.classList.remove('on'), 2600); };
  const copy = (text, ok) => navigator.clipboard.writeText(text).then(() => toast(ok), () => { sheet.innerHTML = `<h2>複製這段</h2><p class="mute">瀏覽器不讓網頁直接複製，請全選後複製。</p><textarea id="cp" rows="12" style="width:100%;margin:12px 0;font-size:16px;background:var(--well);color:inherit;border-radius:12px;padding:12px"></textarea><button class="go" data-a="close">關閉</button>`; $('#cp').value = text; sheet.showModal(); $('#cp').select(); });

  /* ---------- 主面板 ---------- */
  function hero() {
    const h = $('#heroBody');
    if (!ui.ready) { h.innerHTML = `<div class="big"><b>…</b></div><p class="lead">${esc(ui.err || '正在讀取班表')}</p>`; return; }
    const m = ui.month, doc = monthDoc(m);
    if (!doc.cells) {
      const n = onMonth(m).filter(s => s.kind === 'ft'), got = n.filter(s => ((doc.requests[s.id] || {}).off || []).length).length;
      h.innerHTML = `<div class="big"><span>${yearOf(m)} 年</span><b>${moOf(m)}</b><span>月還沒排班</span><span class="tag no">尚未定案</span></div><p class="lead">${got ? `${got}／${n.length} 位正職有填畫休。` : '先把大家的畫休點進下面的格子。'}沒填滿的休假，排班時會自動補到每人 ${quotaOf(m)} 天${(doc.closed || []).length ? `，其中 ${doc.closed.length} 天是店休（${doc.closed.join('、')} 日）` : ''}。</p><p class="go-row"></p>${ui.edit ? '<div class="bar" style="margin-top:16px"><button class="go" data-a="auto">自動排班</button></div>' : ''}`; return;
    }
    if (doc.old) {
      const op = (D.staff[doc.mainOpener] || {}).name || '沒指定', t = S.stats(pack(m, doc)), ft = onMonth(m).filter(s => s.kind === 'ft'), T = ft.reduce((a, s) => a + (t[s.id] || {}).leave, 0);
      h.innerHTML = `<div class="big"><span>${yearOf(m)} 年</span><b>${moOf(m)}</b><span>月班表</span><span class="tag yes">過去紀錄</span></div><p class="lead">從原本的假表補進來的，不檢查現在的排班規則。</p>
        <div class="stats"><div><small>正職</small><b>${ft.length}</b></div><div><small>特休天數</small><b>${T}</b></div><div><small>最常開店</small><b style="font-family:inherit;font-size:20px">${esc(op)}</b></div></div>
        <div class="bar" style="margin-top:16px">${ui.edit ? `<button class="alt" data-a="final">${doc.status === 'final' ? '修改這個月' : '改好了'}</button>` : ''}<button class="alt" data-a="copy-sheet">複製到試算表</button><button class="alt" data-a="copy-text">複製文字版</button></div>`; return;
    }
    const c = S.check(pack(m, doc)), bad = c.issues.filter(i => i.level === 'bad').length, warn = c.issues.length - bad, done = doc.status === 'final';
    h.innerHTML = `<div class="big"><span>${yearOf(m)} 年</span><b>${moOf(m)}</b><span>月${done ? '班表' : bad ? `還有 ${bad} 個問題要處理` : '班表排好了'}</span><span class="tag ${done ? 'yes' : 'no'}">${done ? '已定案' : '尚未定案'}</span></div>
      <p class="lead">${bad ? '紅底的日子缺人或違反休假規定，點下面的項目可以直接跳過去。' : `每位正職休 ${quotaOf(m)} 天，每天都有人開店和顧廚房。`}</p>
      <div class="stats"><div><small>要處理</small><b>${bad}</b></div><div><small>提醒</small><b>${warn}</b></div><div><small>主責開店</small><b style="font-family:inherit;font-size:20px">${esc((D.staff[doc.mainOpener] || {}).name || '沒指定')}</b></div></div>
      <div class="bar" style="margin-top:16px">${ui.edit ? `<button class="${done ? 'alt' : 'go'}" data-a="final">${done ? '改回草稿' : '定案'}</button>` : ''}<button class="alt" data-a="copy-sheet">複製到試算表</button><button class="alt" data-a="copy-text">複製文字版</button></div>`;
  }
  const monthNav = () => `<div class="mon"><button data-a="prev" aria-label="上個月">‹</button><b>${title(ui.month)}</b><button data-a="next" aria-label="下個月">›</button></div>`;

  /* ---------- 班表 ---------- */
  function planView() {
    const m = ui.month, doc = monthDoc(m), n = S.daysIn(m), people = onMonth(m), old = !!doc.old, req = !old && (ui.mode === 'req' || !doc.cells), days = Array.from({ length: n }, (_, i) => i + 1), td = today();
    const chk = old ? { issues: [], cycle: {}, stats: S.stats(pack(m, doc)) } : doc.cells ? S.check(pack(m, doc)) : null, hot = new Set(chk && !req ? chk.issues.filter(i => i.level === 'bad' && i.day).map(i => i.day) : []);
    const inReq = (id, k, d) => ((doc.requests[id] || {})[k] || []).includes(d), closed = new Set(doc.closed || []);
    const cell = (s, d) => {
      const fix = inReq(s.id, 'off', d), v = req ? (fix || (closed.has(d) && s.kind === 'ft') ? 'X' : inReq(s.id, 'leave', d) ? 'T' : inReq(s.id, 'on', d) ? 'V' : '') : (doc.cells[s.id] || {})[d] || '';
      return `<td><button class="c ${clsOf(v)} ${fix && v === 'X' ? 'fix' : ''}" id="c-${esc(s.id)}-${d}" data-s="${esc(s.id)}" data-d="${d}" aria-label="${esc(s.name)} ${d} 日 ${v || !req ? esc(longOf(v)) : '沒填'}">${esc(nameOf(v))}</button></td>`;
    };
    const cnt = s => { if (s.kind === 'owner') return ''; const r = doc.requests[s.id] || {}; if (req) { const c = drawn(doc, s.id), t = `${s.kind === 'ft' ? '畫' : '不能來'} ${c}／${setting().maxDraw}`; return c > setting().maxDraw ? `<b style="color:var(--bad)">${t}</b>` : t; } const t = chk.stats[s.id] || {}; return s.kind === 'ft' ? `休 ${t.off}` : `${t.work} 班`; };
    const holName = k => R.holidays[k] || (R.makeup.includes(k) ? '補假' : '');
    const head = days.map(d => {
      const w = S.dow(m, d), k = S.key(m, d), h = holName(k), next = holName(S.iso(S.num(k) + 1)), busy = S.isBusy(m, d), tip = h || (busy && w !== 5 && w !== 6 && next ? `隔天${next}，算假日` : ''), txt = `<b>${d}</b>${WD[w]}`;
      return `<th class="${busy ? 'fri' : ''} ${h ? 'hol' : ''} ${hot.has(d) ? 'is' : ''} ${k === td ? 'now' : ''}" id="d-${d}">${tip ? `<button data-hol="${moOf(m)}/${d}（${WD[w]}）${esc(tip)}" title="${esc(tip)}">${txt}</button>` : txt}</th>`;
    }).join('');
    const floor = days.map(d => { const v = people.filter(s => s.kind === 'ft' && (req ? !inReq(s.id, 'off', d) && !inReq(s.id, 'leave', d) : S.isWork((doc.cells[s.id] || {})[d]) && doc.cells[s.id][d] !== 'K')).length; const late = req ? 0 : people.filter(s => s.kind === 'pt' && !s.kitchen && S.isWork((doc.cells[s.id] || {})[d])).length, want = req ? setting().minFloor : S.isBusy(m, d) ? setting().busyFloor : setting().floorNeed;
      return `<td class="${(v < setting().minFloor || v + late < want || (req && mgrClash(doc, d))) && !closed.has(d) && !old ? 'low' : ''}">${v + late}</td>`; }).join('');
    const openers = people.filter(s => s.open), mo = doc.mainOpener || suggest(m);
    return `<section class="card"><div class="hd">${monthNav()}<div class="seg" role="group" ${old ? 'hidden' : ''} aria-label="格子內容"><button data-a="mode-req" aria-pressed="${req}">填畫休</button><button data-a="mode-plan" aria-pressed="${!req}" ${doc.cells ? '' : 'disabled'}>看班表</button></div></div>
      <p class="mute" style="margin-top:10px">${old ? `代號照原本的假表：數字是晚上幾點上班。${closed.size ? `${[...closed].join('、')} 日過年店休。` : ''}` : req ? `每人每月最多自己畫 ${setting().maxDraw} 天，特休另外算，其他休假由自動排班補。點格子切換：休、特休、清空。時薪夥伴點「不能來」的日子，老闆點「在店」的日子。` + (closed.size ? `${[...closed].join('、')} 日店休，已經算進每位正職的休假。` : '') : ui.edit ? '點格子可以手動改。淡紅底是夥伴自己畫的休假。' : '淡紅底是夥伴自己畫的休假。班表只有經理能改。'}紅色日期是假日，有紅點的是國定假日或補假，點日期看名稱。兩指開合可以縮放表格。</p>
      <div class="scroll ${zoomCls()}" id="grid" style="--z:${zoom.toFixed(3)}"><table class="sch"><thead><tr><th class="name"><button class="one" data-a="zoom1" aria-label="表格回到原本大小">還原</button></th>${head}</tr></thead><tbody>${people.map(s => `<tr class="${s.id === ui.person ? 'mine' : ''}"><th class="name" scope="row"><span>${esc(s.name)}</span><small>${cnt(s)}</small></th>${days.map(d => cell(s, d)).join('')}</tr>`).join('')}</tbody><tfoot><tr><th class="name">${req ? '可上班正職' : '外場人數'}</th>${floor}</tr></tfoot></table></div>
      ${req ? '' : `<div class="leg">${['VO', 'W', 'K', 'F', 'V9', 'X', 'T'].map(k => `<span><i class="c ${k}">${NAME[k]}</i>${LONG[k]}</span>`).join('')}</div>`}
      ${old || !ui.edit ? '</section>' : `<div class="form" style="align-items:end"><label for="main-op">主責開店<select id="main-op">${openers.map(s => `<option value="${esc(s.id)}" ${s.id === mo ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label><label for="closed">店休日（用逗號分開，例：5,6）<input id="closed" inputmode="numeric" value="${esc((doc.closed || []).join(','))}" autocomplete="off"></label></div>
      <div class="bar" style="margin-top:14px"><button class="go ${working ? 'busy' : ''}" data-a="auto" ${working ? 'disabled' : ''}>${working ? '排班中' : doc.cells ? '重新自動排班' : '自動排班'}</button>${chk && chk.issues.some(i => /沒有人開店/.test(i.text)) ? '<button class="alt" data-a="fill">只補開店，其他不動</button>' : ''}${undo && undo.m === m ? '<button class="alt" data-a="undo">復原</button>' : ''}${!req && doc.cells ? '' : '<button class="txt" data-a="clear-req">清掉這個月的畫休</button>'}</div></section>`}
      ${old ? statCard(people, chk) : chk ? `<div class="two">${issueCard(chk)}${statCard(people, chk)}</div>` : ''}`;
  }
  function issueCard(c) {
    const l = c.issues.slice().sort((a, b) => (a.level === 'bad' ? 0 : 1) - (b.level === 'bad' ? 0 : 1) || (a.day || 99) - (b.day || 99));
    return `<section class="card"><h2>${l.length ? '要看的地方' : '沒有要處理的地方'}</h2>${c.issues.some(i => i.level === 'bad' && i.kind) && monthDoc(ui.month).status !== 'final' && ui.edit ? '<div class="bar" style="margin:10px 0"><button class="go" data-a="ask">決定缺人的日子怎麼處理</button></div>' : ''}${l.length ? `<ul class="iss">${l.map(i => `<li class="${i.level}">${i.day ? `<button data-go="${i.day}" ${i.sid ? `data-gs="${esc(i.sid)}"` : ''}><i>${i.day} 日</i><span>${esc(i.text)}</span></button>` : `<p><i>${i.level === 'bad' ? '規定' : '提醒'}</i><span>${esc(i.text)}</span></p>`}</li>`).join('')}</ul>` : '<p class="mute">開店、廚房、外場人數、連上天數和週期休假都檢查過了。</p>'}</section>`;
  }
  function statCard(people, c) {
    const p = people.filter(s => s.kind !== 'owner'), lab = { ok: '<span class="good">合格</span>', open: '<span class="mute">未滿一期</span>', bad: '<span class="bad">不足</span>' };
    return `<section class="card"><h2>這個月怎麼分</h2><table class="tb"><thead><tr><th>夥伴</th><th>上班</th><th>休</th><th>特休</th><th>開店</th><th>廚房</th><th>假日休</th><th>週期</th></tr></thead><tbody>${p.map(s => { const t = c.stats[s.id]; return t ? `<tr><td>${esc(s.name)}</td><td>${t.work}</td><td>${s.kind === 'ft' ? t.off : ''}</td><td>${t.leave || ''}</td><td>${t.open || ''}</td><td>${t.kitchen || ''}</td><td>${s.kind === 'ft' ? t.busyOff : ''}</td><td style="font-family:inherit;font-size:14px">${lab[c.cycle[s.id]] || ''}</td></tr>` : ''; }).join('')}</tbody></table></section>`;
  }
  function auto() {
    const m = ui.month, doc = copyDoc(m); if (doc.old) return; if (doc.status === 'final') { toast('這個月已定案，先按「改回草稿」'); return; }
    working = true; render();
    setTimeout(() => {
      try {
        const x = pack(m, doc), g = S.generate(Object.assign(x, { seed: 1 + Math.floor(Math.random() * 1e6) }));
        undo = { m, doc: JSON.parse(JSON.stringify(monthDoc(m))) }; doc.cells = g.cells; doc.mainOpener = g.mainOpener; doc.status = 'draft'; saveMonth(m, doc, '自動排班'); ui.mode = 'plan';
        const b = S.check(pack(m, doc)).issues.filter(i => i.level === 'bad').length; toast(b ? `排好了，有 ${b} 個地方要你看` : '排好了，畫休全部保留');
      } catch (e) { console.error(e); toast('排不出來，畫休還在，請再按一次'); }
      working = false; skip = new Set(); render(); if (monthDoc(m).cells && !ui.err) ask();
    }, 60);
  }
  /* 排不出人力：一天一題，問老闆怎麼處理 */
  let skip = new Set();
  function ask() {
    const m = ui.month, doc = monthDoc(m); if (!doc.cells || doc.status === 'final') return;
    const x = pack(m, doc), all = S.lackOf(x), i = all.find(k => !skip.has(k.raw)); if (!i) { if (sheet.open) sheet.close(); return; }
    ask.cur = { m, i }; const left = all.filter(k => !skip.has(k.raw)).length;
    sheet.innerHTML = `<h2>${moOf(m)}/${i.day}（${WD[S.dow(m, i.day)]}）排不出人力</h2><p style="margin-top:6px">${esc(i.raw)}。要怎麼處理？</p><p class="mute">還有 ${left} 個要決定</p><div class="ask">${S.options(x, i).map(o => `<button data-pick="${esc(o.id)}"><b>${esc(o.label)}</b>${o.note ? `<small>${esc(o.note)}</small>` : ''}</button>`).join('')}</div><div class="bar" style="margin-top:12px"><button class="txt" data-a="skip">這天先跳過</button><button class="txt" data-a="close">晚點再決定</button></div>`;
    if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0;
  }
  function pick(id) {
    const { m, i } = ask.cur, doc = copyDoc(m); if (doc.status === 'final' || !doc.cells) { sheet.close(); return; } undo = { m, doc: copyDoc(m) };
    const r = S.resolve(pack(m, doc), i, id); for (const k of ['cells', 'requests', 'closed', 'accept', 'cover']) doc[k] = r[k];
    saveMonth(m, doc); render(); toast(r.back ? `改好了，${r.back} 日補休` : '改好了'); ask();
  }
  function tap(sid, d) {
    const m = ui.month, doc = copyDoc(m), s = onMonth(m).find(x => x.id === sid) || D.staff[sid]; if (doc.status === 'final') { toast(doc.old ? '過去的紀錄，要改先按「修改這個月」' : '這個月已定案，先按「改回草稿」'); return; }
    if (ui.mode === 'req' || !doc.cells) {
      if (!mayDraw(sid, doc)) { toast(sid === ui.person ? '這個月班表已經排了，要改請找經理' : ui.person ? '只能畫自己的休假' : '你的帳號還沒對應到班表上的名字，請找老闆設定'); return; }
      if ((doc.closed || []).includes(d)) { toast(`${d} 日店休，不用畫`); return; }
      const r = doc.requests[sid] = Object.assign({ off: [], leave: [], on: [] }, doc.requests[sid]), seq = s.kind === 'ft' ? ['', 'off', 'leave'] : s.kind === 'owner' ? ['', 'on', 'off'] : ['', 'off'];
      const now = seq.find(k => k && r[k].includes(d)) || '', max = setting().maxDraw; let nx = seq[(seq.indexOf(now) + 1) % seq.length], full = '';
      if (nx === 'off' && s.kind !== 'owner' && drawn(doc, sid) >= max) { // 畫滿了：正職這格只能改特休，時薪不能再加
        if (s.kind !== 'ft') { toast(`${s.name}這個月已經畫滿 ${max} 天`); return; }
        nx = 'leave'; full = `${s.name}畫休已滿 ${max} 天，這格改記特休，再點一下清空`;
      }
      for (const k of ['off', 'leave', 'on']) r[k] = r[k].filter(x => x !== d); if (nx) r[nx] = [...r[nx], d].sort((a, b) => a - b);
      saveMonth(m, doc); render(); const mc = s.mgr && mgrClash(doc, d); if (mc) toast(`${d} 日${mc}都畫休，經理不能同一天休`); else if (full) toast(full); return;
    }
    if (!ui.edit) { toast('班表只有經理能改'); return; }
    const opt = s.kind === 'owner' ? ['', 'V', 'X'] : s.kind === 'pt' ? (s.kitchen ? ['', 'K', 'X'] : ['', S.lateCode(m, d), 'X']) : ['W', ...(s.open ? ['VO'] : []), ...(s.kitchen ? ['K', 'F'] : []), 'X', 'T'], v = (doc.cells[sid] || {})[d] || '';
    sheet.innerHTML = `<h2>${esc(s.name)}，${moOf(m)}/${d}（${WD[S.dow(m, d)]}）</h2><div class="opt">${opt.map(o => `<button data-set="${o}" data-s="${esc(sid)}" data-d="${d}" aria-pressed="${o === v}">${LONG[o]}</button>`).join('')}</div><div class="bar" style="margin-top:12px"><button class="txt" data-a="close">不改</button></div>`;
    sheet.showModal();
  }
  function setCell(sid, d, v) {
    const m = ui.month, doc = copyDoc(m); undo = { m, doc: JSON.parse(JSON.stringify(doc)) }; (doc.cells[sid] = doc.cells[sid] || {})[d] = v;
    if (v === 'VO') for (const s of staff()) if (s.id !== sid && (doc.cells[s.id] || {})[d] === 'VO') doc.cells[s.id][d] = 'W'; // 一天一位開店
    if (v === 'K') for (const s of staff()) if (s.id !== sid && (doc.cells[s.id] || {})[d] === 'K') doc.cells[s.id][d] = s.kind === 'ft' ? 'F' : '';
    saveMonth(m, doc); sheet.close(); render();
  }
  const sheetText = m => { const doc = monthDoc(m), n = S.daysIn(m); return onMonth(m).map(s => Array.from({ length: n }, (_, i) => sheetOf((doc.cells[s.id] || {})[i + 1] || '')).join('\t')).join('\n'); };
  const plainText = m => {
    const doc = monthDoc(m), n = S.daysIn(m), days = (s, f) => Array.from({ length: n }, (_, i) => i + 1).filter(d => f((doc.cells[s.id] || {})[d])).join('、');
    return `${title(m)}班表\n` + onMonth(m).filter(s => s.kind !== 'owner').map(s => { const a = [], put = (l, f) => { const t = days(s, f); if (t) a.push(l + ' ' + t); }; if (s.kind === 'ft') put('休', c => c === 'X'); put('特休', c => c === 'T'); put('開店', c => /^VO/i.test(c)); put('病假', c => c === '病'); put('廚房', c => c === 'K'); put('21:00 班', c => c === 'V9'); put('22:00 班', c => c === 'V10'); return `\n${s.name}\n${a.join('\n')}`; }).join('\n');
  };

  /* ---------- 兩指縮放班表 ---------- */
  let zoom = 1, pinch = null, pinched = 0;
  const zoomCls = () => (zoom < .7 ? 'tiny ' : '') + (Math.abs(zoom - 1) > .02 ? 'zoomed' : '');
  const box = () => { const g = $('#grid'), t = g.firstElementChild.getBoundingClientRect(), w = g.querySelector('.name').offsetWidth; return { g, left: g.getBoundingClientRect().left, top: t.top, h: t.height, w, days: t.width - w }; };
  const anchor = (x, y) => { const b = box(); return { u: (b.g.scrollLeft + x - b.left - b.w) / b.days, v: (y - b.top) / b.h }; }; // 手指下面是表格的哪裡
  function zoomTo(z, a, x, y) { // 縮放後，同一格還在手指下面
    const g = $('#grid'); if (!g) return; const min = Math.min(1, Math.max(.4, (g.clientWidth - 100) / (S.daysIn(ui.month) * 40)));
    zoom = Math.min(2, Math.max(min, z)); g.style.setProperty('--z', zoom.toFixed(3)); g.className = 'scroll ' + zoomCls();
    const b = box(); g.scrollLeft = b.w + a.u * b.days - (x - b.left); window.scrollBy(0, b.top + a.v * b.h - y);
  }
  const two = e => { const [p, q] = e.touches; return { d: Math.hypot(p.clientX - q.clientX, p.clientY - q.clientY) || 1, x: (p.clientX + q.clientX) / 2, y: (p.clientY + q.clientY) / 2 }; };
  const inGrid = t => !!(t && t.closest && t.closest('#grid'));
  main.addEventListener('touchstart', e => { if (e.touches.length !== 2 || ![...e.touches].every(t => inGrid(t.target))) return; const t = two(e); pinch = Object.assign({ d: t.d, z: zoom }, anchor(t.x, t.y)); }, { passive: true });
  main.addEventListener('touchmove', e => {
    if (!pinch || e.touches.length !== 2) return; if (e.cancelable) e.preventDefault(); const t = two(e), first = !pinch.t; pinch.t = t;
    if (first) requestAnimationFrame(() => { const p = pinch; if (!p || !p.t) return; const n = p.t; p.t = null; zoomTo(p.z * n.d / p.d, p, n.x, n.y); });
  }, { passive: false });
  const pinchOff = e => { if (!pinch || e.touches.length > 1) return; if (pinch.t) zoomTo(pinch.z * pinch.t.d / pinch.d, pinch, pinch.t.x, pinch.t.y); pinch = null; pinched = Date.now(); if (dirty && !typing() && !sheet.open && !working) render(); };
  main.addEventListener('touchend', pinchOff); main.addEventListener('touchcancel', pinchOff);
  document.addEventListener('gesturestart', e => { if (inGrid(e.target)) e.preventDefault(); });
  main.addEventListener('wheel', e => { if (!e.ctrlKey || !inGrid(e.target)) return; e.preventDefault(); zoomTo(zoom * Math.exp(-Math.max(-20, Math.min(20, e.deltaY)) * .012), anchor(e.clientX, e.clientY), e.clientX, e.clientY); }, { passive: false }); // 觸控板

  /* ---------- 休假 ---------- */
  function leaveOf(s) { // 特休：每次給假一筆，用掉的從班表的特休數
    const td = today(), used = []; for (const m of Object.keys(D.months).sort()) { const c = (D.months[m].cells || {})[s.id] || {}, r = (D.months[m].requests || {})[s.id] || {}; for (let d = 1; d <= S.daysIn(m); d++) if (D.months[m].cells ? c[d] === 'T' : (r.leave || []).includes(d)) used.push(S.key(m, d)); }
    const gs = ((D.leave[s.id] || {}).grants || []).slice(); const next = s.hire ? V.annualLeave(s.hire, gs.length ? gs[gs.length - 1].from : td).next : null;
    const list = gs.map(g => { const u = used.filter(k => k >= (g.since || g.from) && k <= g.to); return Object.assign({}, g, { dates: u, left: g.days - (g.usedBefore || 0) - u.length - (g.paidOut || 0) }); });
    return { cur: list.filter(g => g.from <= td).pop() || list[0], list, next };
  }
  function offView() {
    const y = yearOf(ui.month), total = (D.settings['year' + y] || {}).total || R.yearOff[y] || 0, q = Array.from({ length: 12 }, (_, i) => quotaOf(y + '-' + pad(i + 1))), sum = q.reduce((a, b) => a + b, 0), td = today();
    const cards = staff().filter(s => s.kind === 'ft' && s.active !== false).map(s => {
      const mo = q.map((v, i) => { const m = y + '-' + pad(i + 1), c = (D.months[m] || {}).cells; if (s.hire && s.hire > S.key(m, S.daysIn(m))) return { n: 0, pre: v }; if (!c || !c[s.id]) return { n: v }; return { n: Object.values(c[s.id]).filter(x => x === 'X').length, on: 1 }; });
      const got = mo.filter(x => x.on).reduce((a, x) => a + x.n, 0), all = mo.reduce((a, x) => a + x.n, 0), mine = Math.max(0, total - mo.reduce((a, x) => a + (x.pre || 0), 0)), L = leaveOf(s), g = L.cur, dl = g ? S.num(g.to) - S.num(td) : 0;
      return `<section class="card"><div class="pn"><h3>${esc(s.name)}</h3><b>${all}<small>／${mine} 天</small></b></div><div class="yr">${mo.map(x => `<i class="${x.on ? 'on' : ''}" style="height:${Math.max(24, x.n / 12 * 58)}px">${x.pre ? '' : x.n}</i>`).join('')}</div><div class="yl">${mo.map((_, i) => `<span>${i + 1}</span>`).join('')}</div>
        <p style="margin-top:8px">${y} 年已排進班表 ${got} 天${all < mine ? `，<span class="am warn">照現在的分配還差 ${mine - all} 天</span>` : all > mine ? `，比應休多 ${all - mine} 天` : '，全年剛好休滿'}${mine < total ? '（到職後的月份）' : ''}。</p>
        ${ui.edit ? `<div class="lv">${g ? `特休剩 <b class="num" style="font-size:24px;font-weight:500">${g.left}</b> 天（這一期 ${g.days} 天，到 ${esc(g.to.replace(/-/g, '/'))}）${g.left > 0 && dl <= 45 ? `<br><span class="am">剩 ${dl} 天到期，沒休完要折現或雙方同意延到下一期。</span>` : ''}${g.left < 0 ? '<br><span class="bad">用超過了。</span>' : ''}${g.dates.length ? `<br><small>班表上的特休：${g.dates.map(k => +k.slice(5, 7) + '/' + +k.slice(8)).join('、')}</small>` : ''}` : '還沒有特休。'}${L.next ? `<br><small>${esc(L.next.from.replace(/-/g, '/'))} 起新的一期 ${L.next.days} 天</small>` : ''}
        ${ui.owner && L.next && S.num(L.next.from) - S.num(td) <= 60 && !(L.list.some(x => x.from === L.next.from)) ? `<div class="bar" style="margin-top:8px"><button class="alt" data-grant="${esc(s.id)}">加上新的一期</button></div>` : ''}</div>` : ''}</section>`;
    }).join('');
    return `<section class="card"><div class="hd"><div class="mon"><button data-a="yprev" aria-label="前一年">‹</button><b>${y} 年</b><button data-a="ynext" aria-label="後一年">›</button></div><p>政府行事曆 <b class="num" style="font-size:22px">${total || '？'}</b> 天，目前分配 <b class="num" style="font-size:22px">${sum}</b> 天</p></div>
      ${total && sum !== total ? `<p class="warn" style="margin-top:8px">${sum < total ? `還有 ${total - sum} 天沒放進任何一個月。` : `比全年多 ${sum - total} 天。`}</p>` : ''}
      <div class="q12">${q.map((v, i) => `<label for="q-${i + 1}">${i + 1} 月<input id="q-${i + 1}" data-q="${i + 1}" inputmode="numeric" value="${v}" autocomplete="off" ${ui.owner ? '' : 'disabled'}></label>`).join('')}</div></section><div class="pl">${cards}</div>`;
  }

  /* ---------- 修改紀錄 ---------- */
  let logs = null, logOf = '', logOff = () => { };
  const when = t => new Date(t).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
  function logView() {
    const m = ui.month; if (logOf !== m) { logOff(); logOf = m; logs = null; logOff = F.watchLog(m, l => { logs = l; if (ui.tab === 'log') render(); }, () => { logs = []; }); }
    const g = logs && H.group(logs);
    return `<section class="card"><div class="hd">${monthNav()}</div><p class="mute" style="margin-top:10px">這個月的畫休和班表，誰在什麼時候改了什麼。紀錄沒有人能改或刪。</p>${!g ? '<p style="margin-top:14px">讀取中</p>' : g.length ? `<ul class="hist">${g.map(l => `<li>${l.changes.map(c => `<p>${esc(c)}</p>`).join('')}<small>${esc(l.who)}，${when(l.at)}</small></li>`).join('')}</ul>` : '<p style="margin-top:14px">這個月還沒有人改過。</p>'}</section>`;
  }

  /* ---------- 帳號 ---------- */
  let cards = [], access = {}, accOff = [];
  const watchAcc = () => { accOff.forEach(f => f()); accOff = ui.owner ? [F.watch('staff', l => { cards = l; soft(); }, () => { }), F.watch('sched_access', l => { access = Object.fromEntries(l.map(x => [x.id, x])); soft(); }, () => { })] : []; };
  const soft = () => { if (ui.tab !== 'set' || typing() || sheet.open) { dirty = true; return; } render(); };
  const personOpt = v => `<option value="">沒有對應</option>` + staff().filter(p => p.active !== false && p.kind !== 'other').map(p => `<option value="${esc(p.id)}" ${p.id === v ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
  const roleOpt = v => [['edit', '可以改班表'], ['draw', '只能畫自己的休'], ['stop', '停用']].map(([k, l]) => `<option value="${k}" ${k === v ? 'selected' : ''}>${l}</option>`).join('');
  function accCard() {
    const l = cards.slice().sort((a, b) => (b.owner === true) - (a.owner === true) || (b.active === true) - (a.active === true));
    return `<section class="card"><h2>誰能登入、誰能改</h2><p class="mute">只有這裡的 Gmail 進得來。這份名單和備料頁共用，停用會兩邊都進不去。</p>
      <div style="margin-top:10px">${l.map((a, i) => { const x = access[a.id] || {}; return `<div class="acc"><div>${esc(a.name)}<br><small>${esc(a.id)}</small></div>${a.owner ? `<div class="form"><label for="ap-${i}">班表上的名字<select id="ap-${i}" data-acc="${esc(a.id)}" data-k="person">${personOpt(x.person)}</select></label><p class="mute" style="align-self:end;min-height:46px;display:flex;align-items:center">老闆：全部都能改</p></div>` : `<div class="form"><label for="ap-${i}">班表上的名字<select id="ap-${i}" data-acc="${esc(a.id)}" data-k="person">${personOpt(x.person)}</select></label><label for="ar-${i}">權限<select id="ar-${i}" data-acc="${esc(a.id)}" data-k="role">${roleOpt(a.active !== true ? 'stop' : x.edit ? 'edit' : 'draw')}</select></label></div>`}</div>`; }).join('')}</div>
      <h3 style="margin-top:18px;font-size:17px;font-weight:500">加一個人</h3><div class="form"><label class="w" for="na-mail">Gmail<input id="na-mail" type="email" inputmode="email" autocomplete="off" autocapitalize="none"></label><label for="na-person">班表上的名字<select id="na-person">${personOpt('')}</select></label><label for="na-role">權限<select id="na-role">${roleOpt('draw').replace(/<option value="stop".*?<\/option>/, '')}</select></label></div><p id="na-err" role="alert" style="color:var(--bad);margin-top:8px"></p><div class="bar" style="margin-top:8px"><button class="go" data-a="add-acc">加入</button></div></section>`;
  }
  async function saveAcc(mail, name, role, person) { const c = cards.find(x => x.id === mail); await F.account(mail, name, role !== 'stop', role === 'edit', person, c && (c.owner || (c.active === (role !== 'stop') && c.name === name))); }
  async function addAcc() {
    const mail = $('#na-mail').value.trim().toLowerCase(), person = $('#na-person').value, err = $('#na-err');
    if (!/^[^\s@\/]+@[^\s@\/]+\.[^\s@\/]+$/.test(mail)) { err.textContent = '請填完整的 Gmail。'; return; } if (!person) { err.textContent = '請選班表上的名字。'; return; } if (cards.some(c => c.id === mail)) { err.textContent = '這個 Gmail 已經在名單上了。'; return; }
    const two = cards.find(c => (access[c.id] || {}).person === person && c.active); if (two) { err.textContent = `${D.staff[person].name}已經對應到 ${two.id}。`; return; }
    try { await saveAcc(mail, D.staff[person].name, $('#na-role').value, person); $('#na-mail').value = ''; document.activeElement.blur(); render(); toast('已加入'); } catch (e) { err.textContent = '沒有加入成功，請再試一次。'; }
  }

  /* ---------- 匯入與備份 ---------- */
  const dataCard = () => `<section class="card"><h2>匯入與備份</h2><p class="mute">匯入只會補上還沒有的月份和夥伴，不會蓋掉已經在這裡改過的。</p><div class="bar" style="margin-top:12px"><label class="alt" for="seed" style="display:inline-flex;align-items:center;font-size:16px;color:var(--ink);cursor:pointer">匯入班表檔</label><input type="file" id="seed" accept="application/json,.json" style="position:absolute;width:1px;height:1px;min-height:0;opacity:0"><button class="alt" data-a="backup">下載備份</button></div></section>`;
  async function importFile(f) {
    let j; try { j = JSON.parse(await f.text()); if (j.kind !== 'lacuna-schedule') throw 0; } catch (e) { toast('這不是班表的匯入檔'); return; }
    const l = []; for (const [k, c] of [['staff', 'sched_people'], ['settings', 'sched_settings'], ['leave', 'sched_leave']]) for (const id in j[k]) if (!D[k][id]) l.push([c, id, j[k][id]]);
    let n = 0; for (const m in j.months) { if (D.months[m]) continue; n++; const o = H.clone(j.months[m]), q = o.requests || {}; delete o.requests; l.push(['sched_months', m, o]); for (const p in q) if (['off', 'leave', 'on'].some(k => (q[p][k] || []).length)) l.push(['sched_requests', m + '_' + p, Object.assign({ month: m, person: p, off: [], leave: [], on: [] }, q[p])]); }
    if (!l.length) { toast('這些資料都已經在這裡了'); return; } try { await F.seed(l); toast(`匯入好了，${n} 個月的班表`); } catch (e) { toast('匯入沒有成功，請再試一次'); }
  }
  function backup() { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: 'lacuna-schedule', at: today(), staff: D.staff, settings: D.settings, months: D.months, leave: D.leave })], { type: 'application/json' })); a.download = `LACUNA_班表備份_${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }

  /* ---------- 設定 ---------- */
  const SRC = [['四週變形工時：餐飲業是指定行業（勞動部）', 'https://www.mol.gov.tw/1607/28690/2282/2284/2292/7231/'], ['例假與休息日天數：勞基法第 36 條', 'https://law.moj.gov.tw/LawClass/LawSingle.aspx?amp=&flno=36&pcode=N0030001'], ['國定假日調移要個別同意（勞動部）', 'https://www.mol.gov.tw/1607/28690/2282/2284/2292/7239/'], ['2027 年放假 121 天（新聞，人事總處網站無法直接讀取）', 'https://www.ettoday.net/news/20260521/3169805.htm']];
  function setView() {
    const s = setting(), num = (k, label) => `<label for="r-${k}">${label}<input id="r-${k}" data-r="${k}" inputmode="numeric" value="${esc(s[k])}" autocomplete="off"></label>`, KIND = { ft: '正職', pt: '時薪', owner: '老闆', other: '其他' };
    const here = staff().filter(p => p.active !== false), gone = staff().filter(p => p.active === false);
    const roster = (list, col, val) => `<table class="tb"><thead><tr><th>名字</th><th>類型</th><th>${col}</th><th></th></tr></thead><tbody>${list.map(p => `<tr><td>${esc(p.name)}<br><small>${[p.mgr && '經理', p.open && '可開店', p.kitchen && '廚房', p.shiftHours && `一班 ${esc(p.shiftHours)} 小時`].filter(Boolean).join('、')}</small></td><td style="font-family:inherit;font-size:15px">${KIND[p.kind] || ''}</td><td>${esc(val(p))}</td><td><button class="txt" data-edit="${esc(p.id)}">修改</button></td></tr>`).join('')}</tbody></table>`;
    return accCard() + `<div class="two"><section class="card"><h2>休假規定</h2><p class="mute">每次排班都會照這個檢查。種類和起算日請先跟會計確認。</p><div class="form"><label for="r-flex" class="w">變形工時種類<select id="r-flex" data-r="flex">${Object.entries(R.flex).map(([k, v]) => `<option value="${k}" ${s.flex === k ? 'selected' : ''}>${v.name}：每 ${v.win / 7} 週至少休 ${v.rest} 天</option>`).join('')}</select></label><label for="r-cycleStart" class="w">週期從哪一天起算<input type="date" id="r-cycleStart" data-r="cycleStart" value="${esc(s.cycleStart)}"></label></div></section>
      <section class="card"><h2>排班習慣</h2><p class="mute">假日是隔天放假的晚上：週五、週六、國定假日和補假的前一晚。晚班時薪平常 21:00，週六 22:00。經理不能同一天休。</p><div class="form">${num('maxDraw', '每人每月最多自己畫幾天')}${num('maxRun', '正職最多連上幾天')}${num('floorNeed', '平日外場共幾人（含晚班時薪）')}${num('busyFloor', '假日外場共幾人（含晚班時薪）')}${num('minFloor', '外場正職最少幾人')}${num('busyMaxOff', '假日最多幾位正職休')}${num('kitchenPtDays', '廚房時薪夥伴一個月幾班')}</div></section></div>
      <section class="card"><div class="hd"><h2>夥伴名單</h2><button class="alt" data-a="add-staff">新增夥伴</button></div>${roster(here, '到職日', p => (p.hire || '').replace(/-/g, '/'))}</section>
      ${gone.length ? `<details class="card gone" id="gone" ${ui.gone ? 'open' : ''}><summary><h2>已離職</h2><span class="mute">${gone.length} 位</span></summary>${roster(gone, '最後排班', p => (Object.keys(D.months).filter(m => Object.values((D.months[m].cells || {})[p.id] || {}).some(S.isWork)).sort().pop() || '').replace('-', '/'))}<p class="mute" style="margin-top:10px">過去的班表還是會顯示他們。回來上班的話，按「修改」勾回「在職」。</p></details>` : ''}
      ${dataCard()}<section class="card"><h2>規定的出處</h2><p class="mute">2026 年 12 月 30 日查的。</p><ul class="src">${SRC.map(([t, u]) => `<li><a href="${u}" target="_blank" rel="noopener">${t}</a></li>`).join('')}</ul></section>`;
  }
  function staffForm(id) {
    const p = D.staff[id] || { id: '', kind: 'pt', active: true }, f = (k, l, t) => `<label for="s-${k}">${l}<input id="s-${k}" type="${t || 'text'}" value="${esc(p[k] ?? '')}" autocomplete="off"></label>`, c = (k, l, on) => `<label class="ck" for="s-${k}"><input type="checkbox" id="s-${k}" ${on ? 'checked' : ''}>${l}</label>`;
    sheet.innerHTML = `<h2>${id ? '修改夥伴' : '新增夥伴'}</h2><div class="form">${f('name', '班表上的名字')}${f('legal', '本名')}<label for="s-kind">類型<select id="s-kind">${[['ft', '正職'], ['pt', '時薪'], ['owner', '老闆'], ['other', '其他（不排班）']].map(([k, l]) => `<option value="${k}" ${p.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${f('hire', '到職日', 'date')}${f('shiftHours', '一班幾小時（時薪）')}${c('mgr', '經理（不能同一天休）', p.mgr)}${c('open', '可以開店', p.open)}${c('kitchen', '會顧廚房', p.kitchen)}${c('active', '在職', p.active !== false)}</div><p id="s-err" class="bad" role="alert" style="margin-top:10px"></p><div class="bar" style="margin-top:12px"><button class="go" data-save-staff="${esc(id || '')}">儲存</button><button class="txt" data-a="close">取消</button></div>`; sheet.showModal();
  }
  function saveStaff(id) {
    const v = k => $('#s-' + k).value.trim(); if (!v('name')) { $('#s-err').textContent = '請填班表上的名字。'; return; }
    const nid = id || 's' + pad(Math.max(0, ...Object.keys(D.staff).map(k => +k.slice(1) || 0)) + 1), o = Object.assign({}, D.staff[id], { id: nid, name: v('name'), legal: v('legal'), kind: v('kind'), hire: v('hire'), shiftHours: +v('shiftHours') || 0, mgr: $('#s-mgr').checked, open: $('#s-open').checked, kitchen: $('#s-kitchen').checked, active: $('#s-active').checked });
    if (!o.order) o.order = +nid.slice(1); DB.save('staff', nid, o); sheet.close(); render(); toast('已儲存');
  }

  /* ---------- 畫面更新 ---------- */
  function render() {
    $('#t-set').hidden = !ui.owner; if (ui.tab === 'set' && !ui.owner) ui.tab = 'plan';
    dirty = false; const a = document.activeElement, id = a && a.id, sel = a && a.selectionStart, gx = $('#grid') ? $('#grid').scrollLeft : null;
    document.querySelectorAll('.tabs button').forEach(b => { b.setAttribute('aria-selected', b.dataset.tab === ui.tab); });
    hero(); if (!ui.ready) { main.innerHTML = ui.err ? '<section class="card"><div class="bar"><button class="go" data-a="retry">再試一次</button></div></section>' : ''; return; }
    main.innerHTML = { plan: planView, off: offView, log: logView, set: setView }[ui.tab]() + `<div class="who"><span>${esc(ui.me.name)}，${ui.owner ? '老闆' : ui.edit ? '經理，可以改班表' : ui.person ? '可以畫自己的休假' : '只能看'}</span><span><a href="../">備料</a><button class="txt" data-a="logout">登出</button></span></div>`;
    if (gx != null && $('#grid')) $('#grid').scrollLeft = gx;
    if (id && main.contains(document.getElementById(id)) && document.activeElement !== document.getElementById(id)) { const e = document.getElementById(id); e.focus({ preventScroll: true }); try { if (sel != null) e.setSelectionRange(sel, sel); } catch (_) { } }
  }
  const typing = () => { const a = document.activeElement; return a && main.contains(a) && /INPUT|SELECT/.test(a.tagName) && a.type !== 'checkbox'; };
  const go = t => { ui.tab = t; ui.err = ''; render(); };
  const move = k => { ui.month = S.shiftMonth(ui.month, k); if (!monthDoc(ui.month).cells) ui.mode = 'req'; else ui.mode = 'plan'; render(); };
  const ACT = {
    prev: () => move(-1), next: () => move(1), yprev: () => move(-12), ynext: () => move(12), auto, login, logout: () => { DB.flushAll(); F.logout(); }, 'add-acc': addAcc, backup, close: () => sheet.close(), ask: () => { skip = new Set(); ask(); }, skip: () => { skip.add(ask.cur.i.raw); ask(); }, retry: () => start(),
    'mode-req': () => { ui.mode = 'req'; render(); }, 'mode-plan': () => { ui.mode = 'plan'; render(); },
    undo: () => { if (!undo) return; const u = undo; undo = null; saveMonth(u.m, u.doc, '復原'); render(); toast('已復原'); },
    'clear-req': () => { const m = ui.month, doc = copyDoc(m); if (doc.status === 'final') { toast('這個月已定案，先按「改回草稿」'); return; } undo = { m, doc: copyDoc(m) }; doc.requests = {}; doc.accept = {}; doc.cover = []; saveMonth(m, doc, '清掉這個月的畫休'); render(); toast('清掉了，可以按「復原」'); },
    fill: () => { const m = ui.month, doc = copyDoc(m); if (doc.status === 'final') { toast('這個月已定案，先按「改回草稿」'); return; } undo = { m, doc: copyDoc(m) }; const r = S.fillOpeners(pack(m, doc)); doc.cells = r.cells; saveMonth(m, doc, '只補開店'); render(); toast(`補了 ${r.added.length} 天開店`); },
    final: () => { const m = ui.month, doc = copyDoc(m); doc.status = doc.status === 'final' ? 'draft' : 'final'; undo = null; saveMonth(m, doc); render(); },
    'copy-sheet': () => copy(sheetText(ui.month), `複製好了，貼在假表 1 日那格，順序是${onMonth(ui.month).map(s => s.name).join('、')}`), 'copy-text': () => copy(plainText(ui.month), '複製好了，可以貼到群組'),
    'add-staff': () => staffForm(''),
    zoom1: () => { const r = $('#grid').getBoundingClientRect(), x = r.left + r.width * .6, y = r.top + 60; zoomTo(1, anchor(x, y), x, y); }
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (inGrid(b) && Date.now() - pinched < 350) return; // 剛縮放完的手指不算點格子
    if (inGrid(b) && d.s && zoom < .65) { const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; zoomTo(1, anchor(x, y), x, y); toast('放大了，再點一次就可以改'); return; } // 太小容易點錯，先放大
    if (d.hol) toast(d.hol); else if (d.pick) pick(d.pick); else if (d.tab) go(d.tab); else if (d.a) ACT[d.a](); else if (d.set !== undefined) setCell(d.s, +d.d, d.set); else if (d.s && d.d) tap(d.s, +d.d); else if (d.edit) staffForm(d.edit); else if (d.saveStaff !== undefined) saveStaff(d.saveStaff);
    else if (d.go) { if (ui.mode !== 'plan') { ui.mode = 'plan'; render(); } const h = $('#d-' + d.go), g = $('#grid'), c = d.gs ? document.getElementById(`c-${d.gs}-${d.go}`) : null; g.scrollTo({ left: Math.max(0, h.offsetLeft - g.clientWidth / 2), behavior: 'smooth' }); g.scrollIntoView({ block: 'center', behavior: 'smooth' }); (c ? [c] : document.querySelectorAll(`.c[data-d="${d.go}"]`)).forEach(x => { x.classList.remove('hit'); void x.offsetWidth; x.classList.add('hit'); }); }
    else if (d.grant) { const s = D.staff[d.grant], L = leaveOf(s), doc = JSON.parse(JSON.stringify(D.leave[s.id] || { staff: s.id, grants: [] })), nx = V.annualLeave(s.hire, L.next.from).next; doc.grants.push({ from: L.next.from, to: nx ? S.iso(S.num(nx.from) - 1) : L.next.from, days: L.next.days, usedBefore: 0 }); DB.save('leave', s.id, doc); render(); }
  });
  const toNum = (t, lo, hi) => { const v = +String(t).replace(/[,，\s]/g, ''); return Number.isFinite(v) && v >= lo && v <= hi ? v : null; };
  document.addEventListener('change', e => {
    const t = e.target, d = t.dataset, m = ui.month; if (sheet.contains(t)) return;
    if (t.id === 'seed') { if (t.files[0]) importFile(t.files[0]); return; }
    if (d.acc) { const c = cards.find(x => x.id === d.acc), x = access[d.acc] || {}, role = d.k === 'role' ? t.value : c.active !== true ? 'stop' : x.edit ? 'edit' : 'draw', p = d.k === 'person' ? t.value : x.person || ''; t.blur(); saveAcc(c.id, c.name, role, p).then(() => toast('已儲存'), () => { toast('沒有存到，請再試一次'); render(); }); return; } if ((d.q || d.r) && !ui.owner) { render(); return; }
    if (t.id === 'main-op') { const doc = copyDoc(m); doc.mainOpener = t.value; saveMonth(m, doc); render(); if (doc.cells) toast('主責改了，按「重新自動排班」會套用'); }
    else if (t.id === 'closed') { const doc = copyDoc(m); doc.closed = [...new Set(t.value.split(/[^\d]+/).map(Number).filter(x => x >= 1 && x <= S.daysIn(m)))].sort((a, b) => a - b); saveMonth(m, doc); render(); }
    else if (d.q) { const v = toNum(t.value, 0, 31), y = yearOf(m); if (v == null || v % 1) { toast('請填 0 到 31 的整數'); render(); return; } const o = Object.assign({ total: R.yearOff[y] || 0 }, D.settings['year' + y]); o.quota = Object.assign({}, o.quota, { [d.q]: v }); DB.save('settings', 'year' + y, o); render(); }
    else if (d.r) { let v = t.value; if (d.r !== 'flex' && d.r !== 'cycleStart') { v = toNum(v, 0, 31); if (v == null) { toast('請填數字'); render(); return; } } if (d.r === 'cycleStart' && !v) return; DB.save('settings', 'schedule', Object.assign(setting(), { [d.r]: v })); render(); toast('已儲存'); }
  });
  document.addEventListener('toggle', e => { if (e.target.id === 'gone') ui.gone = e.target.open; }, true);
  document.addEventListener('focusout', () => setTimeout(() => { if (dirty && !typing()) render(); }, 60));
  DB.label(longOf);
  DB.on(() => { if (!ui.ready) return; if (typing() || sheet.open || working || pinch) { dirty = true; return; } render(); }, st => { $('#sync').textContent = { saving: '儲存中', saved: '已儲存', failed: '沒存到，正在重試', denied: '沒有存' }[st]; if (st === 'denied') { toast('沒有權限改這裡，已經還原'); if (ui.ready) render(); } });
  addEventListener('beforeunload', e => { if (DB.busy()) { DB.flushAll(); e.preventDefault(); } });
  document.addEventListener('visibilitychange', () => { if (document.hidden) DB.flushAll(); });

  /* ---------- 登入 ---------- */
  const inApp = /Line\/|FBAN|FBAV|Instagram/i.test(navigator.userAgent), ls = { get: () => { try { return localStorage.getItem('lacuna-prep-shared') === 'true'; } catch (e) { return false; } }, set: v => { try { localStorage.setItem('lacuna-prep-shared', v); } catch (e) { } } };
  const gate = (h, s) => { document.body.classList.add('gate'); ui.ready = false; $('#sync').textContent = s || ''; $('#heroBody').innerHTML = h; };
  const gateBig = (t, p) => `<div class="big"><span>${t}</span></div><p class="lead">${p}</p>`;
  const again = '<div class="bar" style="margin-top:16px"><button class="alt" data-a="logout">換一個帳號</button></div>';
  async function login() {
    const sh = $('#shared').checked; ls.set(sh); try { await F.login(sh); } catch (e) { const c = (e && e.code) || ''; if (/closed-by-user|cancelled/.test(c)) return; $('#loginErr').textContent = c.includes('popup-blocked') ? '瀏覽器擋住了登入視窗，請允許彈出視窗再按一次。' : c.includes('network') ? '連不上網路，請再試一次。' : '登入沒有成功，請再按一次。'; }
  }
  let idle; const poke = () => { clearTimeout(idle); if (ui.me && ls.get()) idle = setTimeout(() => F.logout(), 6e5); }; for (const k of ['click', 'keydown', 'scroll']) addEventListener(k, poke, { passive: true });
  function enter(me) {
    const same = ui.me && ui.me.mail === me.mail && ui.edit === me.edit && ui.owner === me.owner; Object.assign(ui, { me, owner: me.owner, edit: me.edit, person: me.person }); if (same && ui.ready) { render(); return; }
    $('#sync').textContent = '讀取中'; $('#heroBody').innerHTML = gateBig('…', '正在讀取班表');
    DB.open(me).then(() => {
      document.body.classList.remove('gate'); ui.ready = true; $('#sync').textContent = ''; watchAcc(); poke();
      if (!ui.month) { const now = today().slice(0, 7), nx = S.shiftMonth(now, 1); ui.month = +today().slice(8) >= 15 ? nx : now; }
      if (!monthDoc(ui.month).cells) ui.mode = 'req'; if (ui.owner && !staff().length) ui.tab = 'set'; render();
      const g = $('#grid'), n = $('.now'); if (g && n) g.scrollLeft = Math.max(0, n.offsetLeft - 140);
    }, e => gate(gateBig('讀不到班表', /permission/.test(e.code || '') ? '資料庫還沒有開放班表，請通知老闆。' : '網路可能不穩，請重新整理。') + again));
  }
  function start() { location.reload(); }
  gate(gateBig('…', '正在確認登入'), '讀取中');
  F.start(a => {
    if (a.state === 'in') { enter(a.me); return; }
    DB.close(); accOff.forEach(f => f()); logOff(); logOf = ''; ui.me = null; if (sheet.open) sheet.close();
    if (a.state === 'out') gate(gateBig('班表與畫休', inApp ? 'Google 不允許在 LINE、IG、FB 裡面登入。請從選單改用 Safari 或 Chrome 開啟這個網頁。' : '用你給店裡的那個 Gmail 登入') + (inApp ? '' : `<div class="bar" style="margin-top:20px"><button class="go" data-a="login">用 Google 登入</button></div><label class="shared"><input type="checkbox" id="shared" ${ls.get() ? 'checked' : ''}>這是店裡共用的裝置，10 分鐘沒動就登出</label><p id="loginErr" role="alert"></p>`));
    else if (a.state === 'no') gate(gateBig('這個帳號還進不來', `${esc(a.mail)} 不在名單上，請老闆把這個 Gmail 加進去。`) + again);
    else gate(gateBig('還不能用', a.state === 'setup' ? '資料庫還沒有開放班表，請通知老闆。' : '網路可能不穩，請重新整理。') + again);
  });
}
