/* LACUNA 備料：畫面。換算在 core.js，存資料在 store.js。 */
{
const C=window.PrepCore,F=window.PrepFire,fmt=C.fmt,$=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const clone=o=>JSON.parse(JSON.stringify(o));
const ls={get(k){try{return JSON.parse(localStorage.getItem('lacuna-prep-'+k))}catch{return null}},set(k,v){try{localStorage.setItem('lacuna-prep-'+k,JSON.stringify(v))}catch{}}};
const UNITS=['g','ml','drop','滴','撮','包','瓶','個','片','顆','份'],PACKS=[[3,'三包'],[5,'五包'],[7,'七包']];
const SECS=['蒸餾液','舒肥風味酒','點茶','基底','澄清與奶洗','酸','糖漿','酊劑','Foam／裝飾泡泡','Garnish','出杯'],GROUPS=['調酒','期間限定','無酒精','半成品'];
let base={drinks:[],preps:[]},over={prep_drinks:[],prep_items:[]},log=[],ready=false;
let S={tab:'mix',id:null,q:'',f:'all',x:1,edit:null,trail:[]},drinks=[],preps=[],ses=ls.get('ses')||{};
for(const k in ses)if(Date.now()-ses[k].at>12*36e5)delete ses[k]; /* 勾選留 12 小時，隔天自動清空 */
let who='',me=null,staff=[],tm;
const toast=t=>{const e=$('#toast');e.textContent=t;e.classList.add('on');clearTimeout(tm);tm=setTimeout(()=>e.classList.remove('on'),3400)};
const sync=t=>{$('#sync').textContent=t};
const keyed=(o,k)=>{(o[k]||[]).forEach((r,i)=>{r.k=r.k||'r'+i});return o};
const merge=()=>{const f=(b,o,k)=>{const m=new Map(b.map(x=>[x.id,x]));o.forEach(x=>m.set(x.id,keyed(x,k)));return [...m.values()]};drinks=f(base.drinks,over.prep_drinks,'rows').map(C.pour);preps=f(base.preps,over.prep_items,'items')};
/* 半成品是備料，列在「備料做法」，不跟酒款排在一起 */
const semi=d=>d.group==='半成品',tabOf=x=>isD(x.id)&&!semi(x)?'mix':'prep';
const isD=id=>/^[da]/.test(id||''),cur=()=>S.id?(isD(S.id)?drinks:preps).find(x=>x.id===S.id):null;
const prepOf=n=>preps.find(p=>!p.archived&&p.section!=='出杯'&&(p.name===n||(p.aka||[]).includes(n)));
/* 半成品（例如時滯優格洗）也是材料，優先連到它的配方 */
const linkOf=n=>drinks.find(d=>!d.archived&&d.group==='半成品'&&(d.name===n||(d.aka||[]).includes(n)))||prepOf(n)||drinks.find(d=>d.archived&&semi(d)&&(d.name===n||(d.aka||[]).includes(n)));
const usedBy=p=>{const n=[p.name,...(p.aka||[])];return drinks.filter(d=>!d.archived||p.archived).flatMap(d=>d.rows.filter(r=>n.includes(r.n)).map(r=>({d,r})))};
/* Garnish 一欄可寫多項，用＋或、隔開；名稱對得上備料做法就能點 */
const garn=d=>{const t=String(d.garnish||'').trim();return !t?[]:prepOf(t)?[t]:t.split(/\s*[＋+、]\s*/).filter(Boolean)};
const garnH=d=>{const g=garn(d);if(!g.length)return '';
 return `<section class="card"><h2>Garnish</h2>${/^(無|不用)$/.test(d.garnish.trim())?'<p class="mute" style="margin-top:6px">這支酒不用 garnish。</p>':`<div style="margin-top:8px">${g.map(n=>{const p=prepOf(n);return `<div class="row" style="grid-template-columns:minmax(0,1fr)"><div>${p?`<button class="nm" data-open="${p.id}">${esc(n)}</button><div class="per">${esc(p.items.map(r=>r.n).join('、'))}</div>`:`<div class="nm">${esc(n)}</div>`}</div></div>`}).join('')}</div>`}</section>`};
const garnFor=p=>isD(p.id)?[]:drinks.filter(d=>!d.archived&&garn(d).some(n=>prepOf(n)?.id===p.id));
const sess=d=>ses[d.id]||(ses[d.id]={...C.start(d),ticks:{},at:Date.now()});
const keepSes=d=>{ses[d.id].at=Date.now();ls.set('ses',ses)};
const when=t=>new Date(t).toLocaleString('zh-TW',{year:new Date(t).getFullYear()===new Date().getFullYear()?undefined:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const main=r=>r.filter(x=>!x.after);

/* 返回：記得從哪裡點進來，回到原本那一頁、那個分類和捲動位置 */
const spot=()=>({tab:S.tab,id:S.id,f:S.f,q:S.q,y:scrollY});
const listOf=o=>({tab:tabOf(o),id:null,f:o.archived?'old':'all',q:''});
const backTo=o=>{const t=S.trail.at(-1)||listOf(o),p=t.id&&[...drinks,...preps].find(x=>x.id===t.id);
 return '回'+(p?p.name:t.tab==='log'?'修改紀錄':t.q.trim()?'搜尋結果':t.tab==='mix'?(t.f==='old'?'酒款封存':'酒款列表'):t.f==='old'?'備料封存':'備料列表')};

/* 主面板 */
function facts(){const d=cur(),e=$('#facts');if(!e||!d)return;const s=sess(d),n=C.count(d,s),m=main(d.rows);
 e.innerHTML=`<div><dt>已加入</dt><dd>${m.filter(r=>s.ticks[r.k]).length} / ${m.length}</dd></div><div><dt>總量</dt><dd>${fmt(Math.round(C.raw(d)*n))} g</dd></div><div><dt>${d.yield?'一份成品':'一份'}</dt><dd>${fmt(C.portion(d))} ${d.yield?'ml':'g'}</dd></div>`;
 document.querySelectorAll('[data-pack]').forEach(b=>b.setAttribute('aria-pressed',s.by==='pack'&&s.v===+b.dataset.pack));
 for(const [i,v] of [['#cups',C.serves(d,s)],['#por',n]]){const x=$(i);if(x&&x!==document.activeElement)x.value=v}}
function head(){
 const o=cur(),h=$('#hero');h.classList.toggle('home',!o);
 if(!o){const t={mix:'Premix 比例',prep:'備料做法',log:'修改紀錄',admin:'管理'}[S.tab];$('#head').innerHTML=`<h1>${t}</h1>${S.tab==='log'?'<p class="sub">誰在何時把什麼改成什麼，都能還原</p>':S.tab==='admin'?'<p class="sub">同仁名單、備份和匯入，只有管理者看得到</p>':`<input class="seek" id="q" type="search" value="${esc(S.q)}" placeholder="找酒款、備料或材料，例如 蔓越莓酸" aria-label="搜尋酒款、備料或材料" autocomplete="off">`}`;return}
 const back=`<button class="crumb" data-home>${esc(backTo(o))}</button>`;
 if(S.edit){$('#head').innerHTML=back+`<h1 style="font-size:34px">${o.name?'編輯 '+esc(o.name):'新增'}</h1>`;return}
 if(isD(o.id)){const pk=o.mode==='pack';
  $('#head').innerHTML=back+`<h1>${esc(o.name)}</h1>${o.en?`<p class="sub" lang="en">${esc(o.en)}</p>`:''}<p class="sub note">${esc([o.archived?'已封存':'',o.note].filter(Boolean).join('。')||(pk?`每杯${o.rows.some(r=>r.after)?'酒液':'出'} 90 ml，一包 700 ml`:o.group))}</p><div class="batch">${pk?`<div class="cups"><button data-step="-1" aria-label="少出一杯">−</button><input id="cups" type="number" inputmode="numeric" min="1" max="999" aria-label="要出的杯數"><button data-step="1" aria-label="多出一杯">+</button><label for="cups">杯</label></div><div class="preset" role="group" aria-label="包數">${PACKS.map(p=>`<button data-pack="${p[0]}">${p[1]}</button>`).join('')}</div>`:''}<div class="por"><label for="por">備料</label><input id="por" type="number" inputmode="numeric" min="1" max="999"><span>份</span>${pk?'':`<button class="alt" style="background:rgba(255,255,255,.1);box-shadow:inset 0 0 0 1px rgba(255,255,255,.3)" data-batch>${esc(o.batchName||'預設')}</button>`}</div></div><dl class="facts" id="facts"></dl>`;facts()}
 else{const big=o.items.filter(r=>r.q!=null);
  $('#head').innerHTML=back+`<h1 style="font-size:clamp(30px,8vw,46px)">${esc(o.name)}</h1><p class="sub note">${esc(o.archived?'已封存':o.note||o.section)}</p>${o.ratio?`<div class="batch"><div class="por"><label for="liq">總液體</label><input id="liq" style="width:130px" type="number" inputmode="decimal" min="1" value="${S.liq||o.ratio}"><span>g</span></div></div>`:big.length?`<div class="batch"><div class="preset" role="group" aria-label="製作倍數">${[1,2,3,4].map(n=>`<button data-x="${n}" aria-pressed="${S.x===n}">${n} 倍</button>`).join('')}</div></div>`:''}`}
}

/* 內容 */
/* 滴數換算：備註裡寫過「100滴≈幾 g」的材料才換算，沒秤過的不猜 */
const isDrop=u=>u==='drop'||u==='滴';
const dropG=r=>{for(const x of [r,...[...drinks].sort((a,b)=>!!a.archived-!!b.archived).flatMap(d=>d.rows).filter(x=>x.n===r.n)]){const m=String(x.note||'').match(/100\s*(?:滴|drop)\s*[≈約=＝]\s*(\d+(?:\.\d+)?)\s*g/i);if(m&&+m[1]>0)return m[1]/100}return 0};
const qty=(v,u,r)=>{const g=r&&isDrop(u)?v*dropG(r):0;return `<div class="qt${isDrop(u)?' dr':''}"><b>${fmt(v)}</b><span>${esc(u)}</span>${g?`<small>約 ${g>=1?g.toFixed(1):g.toFixed(2)} g</small>`:''}</div>`};
const rowH=(d,s,n)=>r=>{const on=!!s.ticks[r.k];return `<div class="row ${on?'done':''}"><button class="tick" role="checkbox" aria-checked="${on}" aria-label="${esc(r.n)} 已加入" data-tick="${esc(r.k)}"></button><div>${linkOf(r.n)?`<button class="nm" data-open="${linkOf(r.n).id}">${esc(r.n)}</button>`:`<div class="nm">${esc(r.n)}</div>`}<div class="per">${r.q==null?esc(r.note||''):`一份 ${fmt(+r.q||0)} ${esc(r.u)}${r.note?'，'+esc(r.note):''}`}</div></div>${r.q==null?'<div class="qt"><small>另外算</small></div>':qty((+r.q||0)*n,r.u,r)}</div>`};
const rowsH=d=>{const s=sess(d);return main(d.rows).map(rowH(d,s,C.count(d,s))).join('')};
const liqRows=p=>p.items.map(r=>`<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div><div class="nm">${esc(r.n)}</div><div class="per">總液體 × ${fmt(r.q)}${r.note?'，'+esc(r.note):''}</div></div>${qty(r.q*(S.liq||p.ratio),'g')}</div>`).join('');
/* 酒款卡片只放中英文名稱，份量和材料點進去看；英文名可在編輯頁填，或直接寫在中文名後面 */
const names=d=>{const m=String(d.name).match(/^(.*[\u4e00-\u9fff])\s+([A-Za-z].*)$/);return d.en?[d.name,d.en]:m?[m[1],m[2]]:[d.name,'']};
const card=d=>semi(d)?scard(d):`<button class="it" data-open="${d.id}"><b>${esc(names(d)[0])}</b>${names(d)[1]?`<small lang="en">${esc(names(d)[1])}</small>`:''}</button>`;
const scard=d=>`<button class="it" data-open="${d.id}"><b>${esc(d.name)}</b><small>${d.archived?'已封存，':''}${d.group==='調酒'?'':esc(d.group)+'，'}一份 ${fmt(C.portion(d))} ${d.yield?'ml':'g'}，${d.rows.length} 項材料</small><span class="r"><strong>${d.mode==='pack'?C.count(d,{by:'pack',v:5}):d.batch}</strong>${d.mode==='pack'?'份／五包':'份／'+esc((d.batchName||'一批'))}</span></button>`;
const pcard=p=>`<button class="it" data-open="${p.id}"><b>${esc(p.name)}</b><small>${esc(p.items.map(r=>r.n).join('、'))}</small></button>`;
const logH=l=>`<div class="log"><div><button class="nm" data-open="${esc(l.ref)}">${esc(l.name)}</button>${(l.changes||[]).map(t=>`<p>${esc(t)}</p>`).join('')}<small>${esc(l.who)}，${when(l.at)}</small></div>${l.before?`<button class="alt" data-back="${esc(l.id)}">還原</button>`:''}</div>`;
const logBox=(ls,t)=>`<section class="card"><h2>${t}</h2>${ls.length?`<div style="margin-top:8px">${ls.map(logH).join('')}</div>`:'<p class="mute" style="margin-top:6px">還沒有人改過。</p>'}</section>`;
function found(){const q=S.q.trim().toLowerCase(),hit=s=>String(s).toLowerCase().includes(q);
 const a=drinks.filter(d=>!d.archived),n=a.filter(d=>hit(d.name)||hit(d.en||'')||(d.aka||[]).some(hit)),p=preps.filter(x=>!x.archived&&(hit(x.name)||(x.aka||[]).some(hit)||hit(x.section)||x.items.some(r=>hit(r.n)))),r=a.filter(d=>!n.includes(d)).flatMap(d=>d.rows.filter(x=>hit(x.n)).map(x=>({d,x}))),old=drinks.filter(d=>d.archived&&(hit(d.name)||hit(d.en||'')||d.rows.some(x=>hit(x.n))));
 if(!n.length&&!p.length&&!r.length&&!old.length)return `<p class="empty">找不到「${esc(S.q)}」。換個寫法，或只打其中兩個字試試。</p>`;
 return (n.length?`<h2 class="sec">酒款</h2><div class="list">${n.map(card).join('')}</div>`:'')+(r.length?`<h2 class="sec">用到這個材料的酒款</h2><div class="list">${r.map(({d,x})=>`<button class="it" data-open="${d.id}"><b>${esc(d.name)}</b><small>${esc(x.n)}</small><span class="r"><strong>${fmt(+x.q||0)}</strong>${esc(x.u)}／份</span></button>`).join('')}</div>`:'')+(p.length?`<h2 class="sec">備料做法</h2><div class="list">${p.map(pcard).join('')}</div>`:'')+(old.length?`<h2 class="sec">封存</h2><div class="list">${old.map(card).join('')}</div>`:'')}
function homeH(){
 if(S.tab==='log')return logBox(log,'全部修改');if(S.tab==='admin')return me.owner?adminH():'';
 if(S.q.trim())return found();
 const chip=(v,t)=>`<button data-f="${esc(v)}" aria-pressed="${S.f===v}">${esc(t)}</button>`;
 if(S.tab==='mix'){const l=drinks.filter(d=>semi(d)?false:S.f==='old'?d.archived:!d.archived&&(S.f==='all'||d.group===S.f));
  return `<div class="chips">${chip('all','第二季')}${GROUPS.filter(g=>g!=='調酒'&&g!=='半成品').map(g=>chip(g,g)).join('')}${chip('old','封存')}<button class="end" data-new="d">新增酒款</button></div>${l.length?`<div class="list duo">${l.map(card).join('')}</div>`:'<p class="empty">這裡沒有酒款。</p>'}`}
 const half=S.f==='old'?drinks.filter(d=>d.archived&&semi(d)):S.f==='all'||S.f==='半成品'?drinks.filter(d=>!d.archived&&semi(d)):[],l=preps.filter(p=>S.f==='old'?p.archived:!p.archived),ss=[...new Set([...SECS,...l.map(p=>p.section)])].filter(x=>l.some(p=>p.section===x));
 return `<div class="chips">${chip('all','全部')}${chip('半成品','半成品')}${ss.map(x=>chip(x,x)).join('')}${chip('old','封存')}<button class="end" data-new="p">新增備料</button></div>${half.length?`<h2 class="sec">半成品</h2><div class="list">${half.map(card).join('')}</div>`:''}${ss.filter(x=>S.f==='all'||S.f==='old'||S.f===x).map(x=>`<h2 class="sec">${esc(x)}</h2><div class="list">${l.filter(p=>p.section===x).map(pcard).join('')}</div>`).join('')||(half.length?'':'<p class="empty">這裡沒有備料。</p>')}`}
const usedH=o=>{const u=usedBy(o),g=garnFor(o);return u.length||g.length?`<section class="card"><h2>用在這些酒款</h2><div style="margin-top:8px">${u.map(({d,r})=>`<div class="row" style="grid-template-columns:minmax(0,1fr) auto;min-height:56px"><button class="nm" data-open="${d.id}">${esc(d.name)}${r.n!==o.name?`<span class="per">　${esc(r.n)}</span>`:''}</button><div class="qt"><small>一份</small> <b style="font-size:28px">${fmt(+r.q||0)}</b><span>${esc(r.u)}</span></div></div>`).join('')}${g.map(d=>`<div class="row" style="grid-template-columns:minmax(0,1fr) auto;min-height:56px"><button class="nm" data-open="${d.id}">${esc(d.name)}</button><div class="qt"><small>Garnish</small></div></div>`).join('')}</div></section>`:''};
function viewH(o){const hist=log.filter(l=>l.ref===o.id);
 if(isD(o.id)){const af=o.rows.filter(r=>r.after),sv=preps.find(p=>p.section==='出杯'&&!p.archived&&p.name.trim().toLowerCase()===o.name.trim().toLowerCase());
  return `<section class="card"><div class="hd"><h2>材料</h2><div class="bar"><button class="txt" data-clear>清除勾選</button><button class="alt" data-edit>編輯配方</button></div></div><div id="rows">${rowsH(o)}</div>${af.map(r=>`<p class="after"><strong>出單後加</strong> ${esc(r.n)}，一杯 ${fmt(r.q)} ${esc(r.u)}</p>`).join('')}${sv?`<p class="after"><strong>出杯</strong> ${esc(sv.items.map(r=>r.n+(r.q==null?'':' '+C.fmt(r.q)+' '+r.u)).join('、'))}。${esc(sv.method)}</p>`:''}</section>${garnH(o)}${usedH(o)}${logBox(hist,'這份配方的修改紀錄')}`}
 const m=o.method||'',t=m.match(/(\d+)°C\s*\/\s*(\d+)\s*(?:min|分鐘)/),b=(o.note||'').match(/水浴鍋\s*(\d+)°C/),rest=m.replace(/^舒肥\s*\d+°C\s*\/\s*\d+\s*(?:min|分鐘)[，。]?/,'');
 return `<section class="card"><div class="hd"><h2>材料</h2><button class="alt" data-edit>編輯做法</button></div><div id="rows">${o.ratio?liqRows(o):o.items.map(r=>`<div class="row" style="grid-template-columns:minmax(0,1fr) auto"><div>${linkOf(r.n)&&linkOf(r.n).id!==o.id?`<button class="nm" data-open="${linkOf(r.n).id}">${esc(r.n)}</button>`:`<div class="nm">${esc(r.n)}</div>`}${r.note?`<div class="per">${esc(r.note)}</div>`:''}</div>${r.q==null?`<div class="qt"><small>${S.x>1?'× '+S.x:'適量'}</small></div>`:qty(r.q*S.x,r.u,r)}</div>`).join('')}</div></section>
 ${m?`<section class="card"><h2>做法</h2>${t?`<ol class="steps"><li><h3>舒肥溫度</h3><b>${t[1]}°C</b></li><li><h3>舒肥時間</h3><b>${t[2]} 分</b></li>${b?`<li><h3>蒸餾水浴鍋</h3><b>${b[1]}°C</b></li>`:''}</ol>`:''}${rest?`<p class="method">${esc(rest)}</p>`:''}</section>`:''}
 ${usedH(o)}${logBox(hist,'這項備料的修改紀錄')}`}
function editH(){const e=S.edit,d=isD(e.id),k=d?'rows':'items',opt=(l,v)=>[...new Set([...l,v||''])].map(u=>`<option value="${esc(u)}" ${u===(v||'')?'selected':''}>${esc(u||'無')}</option>`).join('');
 return `<section class="card"><div class="form"><label>名稱<input class="field" id="e-name" data-h="name" value="${esc(e.name)}"></label><label>分類<select class="field" id="e-cat" data-h="${d?'group':'section'}">${opt(d?GROUPS:SECS,d?e.group:e.section)}</select></label>${d?`<label class="w">英文名稱<input class="field" id="e-en" data-h="en" value="${esc(e.en)}" autocomplete="off"></label><label class="w">Garnish（多項用＋隔開，沒有就填 無）<input class="field" id="e-garnish" data-h="garnish" value="${esc(e.garnish)}" autocomplete="off"></label>`:''}</div>
 <h2>${d?'一份的材料':e.ratio?'比例（乘總液體）':'材料'}</h2><div style="margin-top:8px">${e[k].map((r,i)=>`<div class="er"><input class="field" id="n${i}" data-i="${i}" data-k="n" value="${esc(r.n)}" aria-label="材料名稱"><input class="field n" id="q${i}" data-i="${i}" data-k="q" inputmode="decimal" value="${esc(r.q??'')}" aria-label="${esc(r.n)} 用量"><select class="field" id="u${i}" data-i="${i}" data-k="u" aria-label="${esc(r.n)} 單位">${opt(UNITS,r.u)}</select><button data-del="${i}" aria-label="刪除 ${esc(r.n)}">刪除</button></div>`).join('')}<button class="txt" data-add>新增材料</button></div>
 <div class="form">${d?'':`<label class="w">做法<textarea class="field" id="e-method" data-h="method">${esc(e.method)}</textarea></label>`}<label class="w">備註<input class="field" id="e-note" data-h="note" value="${esc(e.note)}"></label>${d&&e.mode==='pack'?`<label class="w">一份的成品量（ml，奶洗會變少時才填）<input class="field" id="e-yield" data-h="yield" inputmode="decimal" value="${esc(e.yield??'')}" placeholder="空白就照材料合計"></label>`:''}</div>
 <div class="who"><p class="mute" style="align-self:center">會記錄為 ${esc(who)}</p><button class="alt" data-cancel>取消</button><button class="go" data-save>儲存</button></div>${e.fresh?'':`<button class="txt" style="margin-top:10px;padding:0" data-arch>${e.archived?'從封存拿出來':'收進封存'}</button>`}</section>`}
function body(){document.querySelectorAll('[data-tab]').forEach(b=>b.setAttribute('aria-selected',b.dataset.tab===S.tab));
 const o=cur();$('#main').innerHTML=!drinks.length&&S.tab!=='admin'?(!ready?'<p class="empty">讀取中</p>':me.owner?'<p class="empty">還沒有配方。到「管理」匯入一次就好。</p>':'<p class="empty">還沒有配方，請管理者先匯入。</p>'):S.edit?editH():o?viewH(o):homeH()}
const keep=()=>window.claude?.hot?.snapshot?.(()=>S);
const draw=()=>{head();body();keep()};
const hash=()=>S.id||S.tab;
const mark=()=>{try{history.replaceState({...spot(),trail:S.trail},'')}catch{}};
const go=(p,push=true)=>{const y=p.y||0;p={...p};delete p.y;if(push)mark();Object.assign(S,{edit:null},p);if(push&&location.hash.slice(1)!==hash())try{history.pushState({...spot(),y,trail:S.trail},'','#'+hash())}catch{}draw();scrollTo(0,y)};
const fromHash=()=>{const h=location.hash.slice(1);if((['mix','prep','log'].includes(h)||h==='admin'&&me?.owner))return{tab:h,id:null};const o=[...drinks,...preps].find(x=>x.id===h);return o?{id:h,tab:tabOf(o)}:null};

/* 換算 */
const setBy=(by,v)=>{const d=cur();if(!d)return;v=Math.min(999,Math.max(1,Math.round(v)||1));const s=sess(d),a=C.count(d,s),had=Object.values(s.ticks).some(Boolean);s.by=by;s.v=v;const ch=C.count(d,s)!==a;if(ch)s.ticks={};$('#rows').innerHTML=rowsH(d);facts();keepSes(d);if(ch&&had)toast('份量變了，勾選已清除')};

/* 儲存：配方和紀錄同一筆交易寫入，缺一個就整筆不存 */
async function commit(next,before,pre){
 const d=isD(next.id),coll=d?'prep_drinks':'prep_items',ch=before?C.diff(before,next):['新增這'+(d?'支酒':'項備料')];
 if(!ch.length){toast('沒有變更');return true}
 const lid='l'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),n={...next,by:who};for(const k of ['fresh','at','lid','rev'])delete n[k];
 try{await F.commit(coll,next.id,n,before?before.rev||0:-1,lid,{who,ref:next.id,name:next.name,changes:pre?[pre,...ch]:ch,before:before||null})}
 catch(e){if(!('clash' in Object(e)))throw e;if(e.clash)S.clash=keyed(e.clash,d?'rows':'items');toast(`${e.clash?.by||'有人'}剛改過這份，請先看修改紀錄；再按一次儲存會蓋過去`);return false}
 return true}
const fail=e=>{const c=e&&e.code;toast(c==='permission-denied'?'沒有存到：這個帳號沒有權限，請找管理者':c==='resource-exhausted'?'沒有存到：今天的免費額度用完了，明天會恢復':'沒有存到，請看一下網路再試一次')};
let busy=false;const once=async f=>{if(busy)return;busy=true;try{await f()}catch(e){fail(e)}finally{busy=false}};
async function save(arch){const e=S.edit,k=isD(e.id)?'rows':'items',l=e[k];
 if(!String(e.name).trim()){toast('請填名稱');$('#e-name').focus();return}
 const num=v=>String(v??'').trim()===''?null:+v;
 const bad=l.findIndex(r=>!String(r.n).trim()||(isD(e.id)||e.ratio?!(num(r.q)>0):num(r.q)!==null&&!(num(r.q)>=0)));
 if(bad>=0){toast('材料要有名稱，用量要是大於 0 的數字');$((String(l[bad].n).trim()?'#q':'#n')+bad).focus();return}
 if(!l.length){toast('至少要有一項材料');return}
 if(String(e.yield??'').trim()!==''&&!(+e.yield>0)){toast('成品量要是大於 0 的數字');$('#e-yield').focus();return}
 const n={...clone(e),name:e.name.trim()};n[k]=l.map(r=>{const o={...r,n:r.n.trim(),q:num(r.q)};if(o.q===null)delete o.q;return o});
 if(String(e.yield??'').trim()==='')delete n.yield;else n.yield=+e.yield;if(arch)n.archived=!e.archived;
 const old=e.fresh?null:S.clash||S.base||cur();
 if(await commit(n,old)){S.clash=null;if(ses[n.id]){ses[n.id].ticks={};keepSes(n)}go({id:n.id,edit:null},false);toast('已儲存')}}

document.addEventListener('click',ev=>{const b=ev.target.closest('button');if(!b)return;const d=b.dataset,o=cur();
 if(d.tab)go({tab:d.tab,id:null,f:'all',q:'',trail:[]});
 else if('home' in d){if(S.edit?.fresh||!o)go({id:null});else{const t=S.trail.at(-1)||listOf(o);go({...t,x:1,liq:null,trail:S.trail.slice(0,-1)})}}
 else if(d.open){const t=[...drinks,...preps].find(x=>x.id===d.open);if(t){const up=S.trail.at(-1);if(o&&up?.id===t.id)go({...up,x:1,liq:null,trail:S.trail.slice(0,-1)});else go({id:t.id,tab:o&&S.tab!=='log'?S.tab:tabOf(t),x:1,liq:null,trail:[...S.trail,spot()].slice(-12)})}}
 else if(d.f){S.f=d.f;body();keep()}
 else if(d.tick){const s=sess(o),on=s.ticks[d.tick]=!s.ticks[d.tick];b.setAttribute('aria-checked',on);b.parentNode.classList.toggle('done',on);facts();keepSes(o)}
 else if(d.step){setBy('out',C.serves(o,sess(o))+ +d.step)}
 else if(d.pack)setBy('pack',+d.pack);
 else if('batch' in d)setBy('n',o.batch);
 else if(d.x){S.x=+d.x;draw()}
 else if('clear' in d){sess(o).ticks={};keepSes(o);draw()}
 else if('edit' in d){S.edit=clone(o);S.base=clone(o);S.clash=null;draw()}
 else if('cancel' in d){S.clash=null;if(S.edit.fresh)go({id:null});else{S.edit=null;draw()}}
 else if(d.new){const id=d.new+Date.now().toString(36),e=d.new==='d'?{id,name:'',group:'調酒',note:'',mode:'pack',rows:[{k:'n1',n:'',q:'',u:'g'}],archived:false,fresh:true}:{id,name:'',section:SECS.includes(S.f)?S.f:'基底',aka:[],items:[{k:'n1',n:'',q:'',u:'g'}],method:'',note:'',fresh:true};S.id=null;S.edit=e;draw();$('#head').innerHTML=`<button class="crumb" data-home>回列表</button><h1 style="font-size:34px">${d.new==='d'?'新增酒款':'新增備料'}</h1>`;$('#e-name').focus()}
 else if('add' in d){const l=S.edit[isD(S.edit.id)?'rows':'items'];l.push({k:'n'+Date.now().toString(36),n:'',q:'',u:'g'});body();$('#n'+(l.length-1)).focus();keep()}
 else if(d.del){S.edit[isD(S.edit.id)?'rows':'items'].splice(+d.del,1);body();keep()}
 else if('save' in d)once(()=>save(false));
 else if('arch' in d)once(()=>save(true));
 else if(d.back)once(async()=>{const l=log.find(x=>x.id===d.back),now=[...drinks,...preps].find(x=>x.id===l.ref);
  if(!C.diff(now,l.before).length){toast('內容相同，不需還原');return}
  if(await commit({...clone(l.before),id:l.ref},now,`還原到 ${when(l.at)} 修改之前`)){draw();toast('已還原')}});
});
document.addEventListener('input',ev=>{const t=ev.target,d=t.dataset;
 if(t.id==='q'){S.q=t.value;body();keep()}
 else if(t.id==='cups'||t.id==='por'){if(+t.value>=1)setBy(t.id==='por'?'n':'out',+t.value)}
 else if(t.id==='liq'){if(+t.value>0){S.liq=+t.value;$('#rows').innerHTML=liqRows(cur())}}
 else if(d.k){S.edit[isD(S.edit.id)?'rows':'items'][d.i][d.k]=t.value;keep()}
 else if(d.h){S.edit[d.h]=t.value;keep()}});
document.addEventListener('change',ev=>{if(['cups','por'].includes(ev.target.id)){ev.target.blur();facts()}});
addEventListener('popstate',ev=>{const h=fromHash()||{tab:'mix',id:null},t=ev.state;go(t?{...h,tab:t.tab||h.tab,f:t.f||'all',q:t.q||'',y:t.y,trail:t.trail||[]}:{...h,trail:[]},false)});

/* 管理 */
function adminH(){return `<section class="card"><h2>同仁名單</h2><p class="mute" style="margin-top:4px">名單上的 Gmail 才進得來。停用後就看不到配方，過去的修改紀錄會保留。</p><div style="margin-top:8px">${staff.map(p=>`<div class="log"><div><p>${esc(p.name)}${p.owner?'（管理者）':p.active?'':'（已停用）'}</p><small>${esc(p.id)}</small></div>${p.owner?'':`<button class="alt" data-toggle="${esc(p.id)}">${p.active?'停用':'恢復'}</button>`}</div>`).join('')}</div>
 <div class="form"><label>名字<input class="field" id="s-name" autocomplete="off"></label><label>Gmail<input class="field" id="s-mail" type="email" autocomplete="off" autocapitalize="none"></label></div><button class="go" data-addstaff>加入名單</button></section>
 <section class="card"><h2>備份</h2><p class="mute" style="margin:4px 0 12px">Excel 檔用來看和列印，完整備份檔可以在下面匯入。</p><div class="bar"><button class="alt" data-csv>下載 Excel 可開的表</button><button class="alt" data-json>下載完整備份</button></div></section>
 <section class="card"><h2>匯入配方</h2><p class="mute" style="margin:4px 0 12px">補上還沒有的配方，並更新從沒人改過的。有人改過的不會動。</p><input class="field" id="seed" type="file" aria-label="選擇備份檔" style="padding:9px 12px"></section>`}
const dl=(name,text,type)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)};
const day=()=>{const d=new Date();return `${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`};
const strip=o=>{const n=clone(o);for(const k of ['rev','lid','at','by'])delete n[k];return n};
const sorted=v=>Array.isArray(v)?v.map(sorted):v&&typeof v==='object'?Object.fromEntries(Object.keys(v).sort().map(k=>[k,sorted(v[k])])):v;
const canon=o=>JSON.stringify(sorted(strip(o)));
const cell=v=>{let t=String(v??'');if(typeof v!=='number'&&/^[=+\-@\t]/.test(t))t="'"+t;return '"'+t.replace(/"/g,'""')+'"'};
document.addEventListener('click',ev=>{const d=ev.target.closest('button')?.dataset;if(!d)return;
 if('addstaff' in d)once(async()=>{const n=$('#s-name').value.trim(),m=$('#s-mail').value.trim().toLowerCase();
  if(!n){toast('請填名字');$('#s-name').focus();return}if(!/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(m)){toast('Gmail 格式不對');$('#s-mail').focus();return}
  if(staff.some(p=>p.id!==m&&p.name===n)){toast('已經有同名的人，請加上區別，紀錄才分得清楚');return}
  await F.setStaff(m,n,true);body();toast('已加入 '+n)});
 else if(d.toggle)once(async()=>{const p=staff.find(x=>x.id===d.toggle);await F.setStaff(p.id,p.name,!p.active);body();toast(p.active?'已停用 '+p.name:'已恢復 '+p.name)});
 else if('json' in d)dl(`LACUNA_備料備份_${day()}.json`,JSON.stringify({drinks:drinks.map(strip),preps:preps.map(strip)},null,1),'application/json');
 else if('csv' in d){const L=[['類別','分類','名稱','狀態','材料','用量','單位','材料備註','做法','備註','Garnish']];drinks.forEach(o=>o.rows.forEach(r=>L.push(['Premix',o.group,o.name,o.archived?'封存':'使用中',r.n,r.q??'',r.u,r.note||(r.after?'出單後加':''),'',o.note,o.garnish||''])));preps.forEach(o=>o.items.forEach(r=>L.push(['備料',o.section,o.name,o.archived?'封存':'使用中',r.n,r.q??'',r.u,r.note,o.method,o.note])));dl(`LACUNA_備料_${day()}.csv`,'\ufeff'+L.map(x=>x.map(cell).join(',')).join('\r\n'),'text/csv')}
 else if('logout' in d)F.logout();
 else if('login' in d)once(async()=>{const sh=$('#shared').checked;ls.set('shared',sh);try{await F.login(sh)}catch(e){const c=e?.code||'';if(!/closed-by-user|cancelled/.test(c))$('#loginErr').textContent=c.includes('popup-blocked')?'瀏覽器擋住了登入視窗，請允許彈出視窗再按一次。':c.includes('unauthorized-domain')?'這個網址還沒加進 Firebase 的授權網域，請通知管理者。':c.includes('network')?'連不上網路，請再試一次。':'登入沒有成功，請再按一次。'}});
});
document.addEventListener('change',ev=>{if(ev.target.id!=='seed'||!ev.target.files[0])return;const f=ev.target.files[0];setTimeout(()=>{ev.target.value=''},0);once(async()=>{let j;try{j=JSON.parse(await f.text());if(!Array.isArray(j.drinks)||!Array.isArray(j.preps)||![...j.drinks,...j.preps].every(x=>/^[a-z0-9]+$/.test(x.id)&&x.name&&Array.isArray(x.rows||x.items)))throw 0}catch{toast(/\.xlsx?$/i.test(f.name)?'這是 Excel，不能直接匯入。請選「LACUNA_備料配方_匯入用」':`「${f.name}」不是備料的匯入檔，請選「LACUNA_備料配方_匯入用」`);return}toast('匯入中');const now=new Map([...drinks,...preps].map(o=>[o.id,o])),n=await F.seed(j);let up=0;const kept=[];
 for(const x of [...j.drinks,...j.preps]){const o=now.get(x.id);if(!o||canon(o)===canon(x))continue;const ls=log.filter(l=>l.ref===x.id);if(o.rev&&!(ls.length===o.rev&&ls.every(l=>l.changes?.[0]==='匯入新版'))){kept.push(x.name);continue}
  const ch=C.diff(o,x),d=isD(x.id);await F.commit(d?'prep_drinks':'prep_items',x.id,{...strip(x),by:who},o.rev||0,'l'+Date.now().toString(36)+Math.random().toString(36).slice(2,8),{who,ref:x.id,name:x.name,changes:['匯入新版',...ch],before:strip(o)});up++}
 toast([n&&`新增 ${n} 項`,up&&`更新 ${up} 項`,kept.length&&`有人改過、沒有動：${kept.join('、')}`].filter(Boolean).join('，')||'內容都一樣，不用更新')})});

/* 登入 */
function gate(h){document.body.classList.add('gate');$('#main').innerHTML='';$('#head').innerHTML=h}
const ua=navigator.userAgent,inLine=/\bLine\//i.test(ua),inApp=/FBAN|FBAV|Instagram/i.test(ua);
function loginH(){gate(`<h1 style="font-size:34px">備料與 Premix</h1><p class="sub">用你給店裡的那個 Gmail 登入</p>${inApp||inLine?'<p class="sub" style="margin-top:16px">Google 不允許在 LINE、IG、FB 裡面登入。請從選單改用 Safari 或 Chrome 開啟這個網頁。</p>':`<div style="margin-top:20px"><button class="go" data-login style="background:#eef3f5;color:#1a2327;min-height:54px;padding:0 24px;font-size:17px">用 Google 登入</button></div><label style="display:flex;gap:10px;align-items:center;min-height:48px;margin-top:8px;color:#dfe8ec;font-size:15px"><input type="checkbox" id="shared" style="width:22px;height:22px" ${ls.get('shared')?'checked':''}>這是店裡共用的裝置，10 分鐘沒動就登出</label><p id="loginErr" role="alert" style="color:#eebf6c"></p>`}`)}
let idle;const poke=()=>{clearTimeout(idle);if(me&&ls.get('shared'))idle=setTimeout(()=>F.logout(),6e5)};
for(const e of ['pointerdown','keydown','scroll'])addEventListener(e,poke,{passive:true});
function enter(user){me=user;who=user.name;document.body.classList.remove('gate');
 $('#sync').innerHTML=`<span id="net">讀取中</span> <b>${esc(user.name)}</b> <button class="swap" data-logout>${ls.get('shared')?'換人':'登出'}</button>`;$('#t-admin').hidden=!user.owner;poke();
 const seen={},busyEl=()=>['cups','por','liq','q','s-name','s-mail'].includes(document.activeElement?.id),net=t=>{const e=$('#net');if(e)e.textContent=t};
 const slow=setTimeout(()=>{if(!ready)net('連不上，重試中')},10000);draw();
 for(const n of ['prep_drinks','prep_items','prep_log'].concat(user.owner?['staff']:[]))F.watch(n,(docs,live)=>{
  if(n==='prep_log')log=docs;else if(n==='staff')staff=docs;else over[n]=docs;merge();
  if(live&&!ready){seen[n]=1;if(seen.prep_drinks&&seen.prep_items){ready=true;clearTimeout(slow);net('已同步');const h=fromHash();if(h&&!S.edit)Object.assign(S,h)}}
  if(S.edit)return;if(!busyEl())draw();else if(S.tab!=='admin')body()},()=>{clearTimeout(slow);net('連線中斷，請重新整理')})}
if(inLine&&!/openExternalBrowser/.test(location.search))location.replace(location.pathname+'?openExternalBrowser=1'+location.hash);
F.start(a=>{if(a.state==='in'){enter(a.user);return}
 if(me){location.reload();return} /* 登出後清掉畫面和記憶體裡的配方 */
 $('#sync').textContent='';
 if(a.state==='out')loginH();
 else gate(a.state==='denied'?`<h1 style="font-size:30px">這個帳號還沒開通</h1><p class="sub" style="font-size:18px">${esc(a.id)}</p><p class="sub">把這個畫面截圖給管理者，加入名單後再重新整理。</p><button class="alt" style="margin-top:16px;color:#1a2327;background:#eef3f5" data-logout>換一個帳號</button>`:`<h1 style="font-size:30px">連不上</h1><p class="sub">請確認網路後重新整理。</p>`)});
}
