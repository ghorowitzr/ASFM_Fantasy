/* ===== League History app — vanilla JS SPA ===== */
const L = window.LEAGUE;
const M = L.managers;                       // uid -> manager record
const YEARS = L.years.slice();
/* a season still being played (Sleeper era): no champion or final finishes yet */
const isLive = y => !!((L.seasons[y]||{}).inProgress);
const DONE_YEARS = YEARS.filter(y => !isLive(y));
const CUR_YEAR = YEARS[YEARS.length-1];
const LIVE_YEAR = YEARS.find(isLive);
const LB = L.leaderboard;                    // sorted
const uidName = uid => (M[uid] ? M[uid].display : (uid || "?"));
const app = document.getElementById("app");
const esc = s => (s==null?"":String(s)).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

/* order managers by titles then win% (leaderboard order) */
const ORDER = LB.map(e => e.userId);
function fin_for(uid, y){                    // final rank for a manager in a year
  const s = L.seasons[y]; if(!s) return null;
  const t = s.teams.find(t => t.userId === uid); return t ? t : null;
}

/* logo html with graceful fallback to initials box */
function logo(url, name, size=32, cls=""){
  const s = `width:${size}px;height:${size}px`;
  if(url) return `<img class="avatar ${cls}" style="${s}" src="${esc(url)}" alt="" onerror="this.replaceWith(mkInit('${esc((name||'?').slice(0,2))}',${size},'${cls}'))">`;
  return initBox(name, size, cls);
}
function initBox(name, size, cls){
  const s = `width:${size}px;height:${size}px;font-size:${Math.round(size*0.4)}px`;
  const init = (name||"?").replace(/[^A-Za-z0-9]/g,"").slice(0,2).toUpperCase() || "?";
  const hue = ([...(name||"?")].reduce((a,c)=>a+c.charCodeAt(0),0)*37)%360;
  return `<div class="avatar ${cls}" style="${s};display:flex;align-items:center;justify-content:center;font-weight:800;color:#0a0d12;background:hsl(${hue} 55% 62%)">${init}</div>`;
}
window.mkInit = (init,size,cls)=>{ const d=document.createElement("div"); d.outerHTML=initBox(init,size,cls);
  const t=document.createElement("template"); t.innerHTML=initBox(init,size,cls); return t.content.firstChild; };

const shine = inner => `<span class="shine">${inner}</span>`;   // gold shimmer sweep on hover
const rankBadge = (r, n) => `<span class="rankbadge ${r===1?'g1':r===2?'g2':r===3?'g3':(r===n?'last':'')}">${r}</span>`;
const recStr = e => `${e.wins}-${e.losses}${e.draws?('-'+e.draws):''}`;
/* playoff/final marker: ⚔️ for any playoff game, 🏆 only for the Super Bowl */
const pmark = kind => kind==='final' ? ' 🏆' : (kind==='playoff' ? ' ⚔️' : '');
const fullName = uid => (LB.find(x=>x.userId===uid)?.full) || uidName(uid);
const shortLbl = uid => (LB.find(x=>x.userId===uid)?.short) || uidName(uid).split(" ").slice(-1)[0];
const winsOf = uid => (LB.find(x=>x.userId===uid)?.wins) || 0;
const isCurrent = uid => (LB.find(x=>x.userId===uid)?.yearsList||[]).includes(CUR_YEAR);
/* H2H order: the 12 current owners first, then everyone else — each group by total wins */
const H2H_ORDER = LB.map(e=>e.userId).sort((a,b)=>{
  const ca=isCurrent(a), cb=isCurrent(b);
  if(ca!==cb) return ca? -1 : 1;
  return winsOf(b)-winsOf(a);
});

/* ============ NAV ============ */
const TABS = [
  ["#/","Hall of Fame"],...(L.liveOdds?[["#/odds","Live Odds"]]:[]),["#/leaderboard","Leaderboard"],["#/managers","Managers"],
  ["#/h2h","Head-to-Head"],["#/seasons","Seasons"],["#/records","Records"],
  ["#/drafts","Drafts"],["#/trades","Trades"],["#/mistakes","Mistakes"],["#/charts","Charts"],
];
function renderNav(active){
  const navEl=document.getElementById("nav");
  const prev=navEl.querySelector('.nav-scroll');
  const keepLeft=prev?prev.scrollLeft:0;   // preserve the tab strip's scroll position
  navEl.innerHTML =
    `<div class="nav-inner">
       <div class="brand" onclick="location.hash='#/'"><img src="logo.png" alt="ASFM" onerror="this.onerror=null;this.src='logo.svg'">${esc(L.leagueName)}</div>
       <div class="nav-spacer"></div>
       <nav class="nav-scroll">${TABS.map(([h,t])=>`<a class="tab ${active===h?'active':''}" href="${h}">${t}</a>`).join("")}</nav>
     </div>`;
  const sc=navEl.querySelector('.nav-scroll');
  if(sc) sc.scrollLeft=keepLeft;
}

/* ============ LIVE SEASON BANNER ============ */
function liveBanner(){
  if(!LIVE_YEAR) return '';
  const s = L.seasons[LIVE_YEAR], top = s.teams.slice(0,3);
  return `<div class="section-t">${LIVE_YEAR} Season · Live</div>
  <div class="panel" style="padding:18px 20px;cursor:pointer" onclick="location.hash='${L.liveOdds?'#/odds':'#/season/'+LIVE_YEAR}'">
    <p class="sub" style="margin:0 0 12px">In progress on Sleeper — standings through Week ${s.throughWeek}. ${L.liveOdds?'Click for live title odds and your bracket.':'Click for the full table, weekly results and lineups.'}</p>
    <div style="display:flex;gap:18px;flex-wrap:wrap">${top.map(t=>`<div style="display:flex;align-items:center;gap:10px">
      ${rankBadge(t.rank,s.teams.length)}${logo(t.logo,t.teamName,36)}
      <div><div style="font-weight:800">${esc(t.manager)}</div><div style="color:var(--muted);font-size:13px">${esc(t.teamName)} · ${recStr(t)}</div></div></div>`).join("")}</div>
  </div>`;
}

/* ============ LIVE ODDS (exchange / stock-ticker theme) ============ */
const pct = p => p>=0.9995?'>99.9%':(p>0&&p<0.001?'<0.1%':(p*100).toFixed(1)+'%');
const ml = (a,p) => p===0||a==null ? 'OFF' : (p<0.001 ? '+99900' : (a>0?'+':'')+a);
const dec = p => p===0 ? '—' : (p<0.001 ? '1000+' : (1/p).toFixed(2));
const TICKERS = {"9021082":"HRWZ","12474094":"VDYA","9378328":"DSTR","14491182":"MATT","9453262":"MRTZ","27058254":"HECT",
  "12455728":"DLEO","12483028":"PACH","5822782":"SCTT","10520169":"MRCS","35264419":"GRDO","9017621":"RODR"};
const sym = t => TICKERS[t.userId] || (t.manager||'?').toUpperCase().replace(/[^A-Z]/g,'').slice(0,4);
const chgOf = t => t.prevChamp==null ? 0 : (t.pChamp - t.prevChamp)*100;     // percentage points
const arrow = c => c>0.05?'▲':(c<-0.05?'▼':'■');
const dirCls = c => c>0.05?'up':(c<-0.05?'dn':'flat');
/* In-depth matchups: pick a quarterfinal, see history, lineups and odds */
let MU_SEL = 0, MU_SEL_C = 0;
const faceOf = t => { const e = LB.find(x=>x.userId===t.userId); return (e && e.photo) || t.logo; };
function muPairs(O){
  const by={}; O.teams.forEach(t=>{ if(t.seedNow<=O.playoffTeams) by[t.seedNow]=t; });
  let p=[[1,8],[4,5],[3,6],[2,7]].map(([a,b])=>[by[a],by[b]]).filter(p=>p[0]&&p[1]);
  // move past rounds already played: the games still to come are between the real winners
  const R=O.playoffResults||{};
  for(let k=0;k<3&&p.length;k++){ const r=R[O.playoffWeekStart+k]; if(!r) break;
    const w=p.map(([a,b])=>r.includes(a.teamId)?a:b); p=[]; for(let i=0;i+1<w.length;i+=2) p.push([w[i],w[i+1]]); }
  return p;
}
const conPairs = O => (O.consolation||[]).filter(g=>g.week===O.lineupWeek)
  .map(g=>[O.teams.find(t=>t.teamId===g.t1),O.teams.find(t=>t.teamId===g.t2)]).filter(p=>p[0]&&p[1]);
function odyssey(O){
  const w=O.lineupWeek, gs=(O.consolation||[]).filter(x=>x.week===w), T=id=>O.teams.find(t=>t.teamId===id);
  if(!gs.length) return '';
  const fw=gs[0].odysseyWeek;
  let odds=[];
  if(fw && fw!==w && gs.length===2){
    // lose this week, then lose the Week ${fw} decider to the other game's loser
    const G=gs.map(g=>[T(g.t1),T(g.t2)]); if(G.flat().some(t=>!t)) return '';
    const lose=(x,y)=>1-winP(x,y,w);
    G.forEach((g,k)=>g.forEach((x,s_)=>{ const y=g[1-s_], H=G[1-k];
      const pl=lose(x,y), fin=H.reduce((acc,z,m)=>acc+lose(z,H[1-m])*(1-winP(x,z,fw)),0);
      odds.push([x,pl*fin]); }));
  } else {
    const g=gs.find(x=>x.p===1)||gs[0], a=T(g.t1), b=T(g.t2); if(!a||!b) return '';
    const pa=1-winP(a,b,w); odds=[[a,pa],[b,1-pa]];
  }
  odds.sort((x,y)=>y[1]-x[1]);
  const top=odds[0][1];
  const side=([t,p])=>`<div class="ody-s ${p===top?'doom':''}">${logo(faceOf(t),t.manager,64)}
      <div class="ody-n"><b>${esc(t.manager)}</b><small>${esc(t.teamName)}</small></div>
      <div class="ody-p">${(p*100).toFixed(1)}%<small>${ml(american(p),p)}</small></div></div>`;
  return `<div class="ody"><div class="ody-scroll"><div class="ody-h"><div class="ody-art">⛵</div><div class="ody-t">The Odyssey Odds</div><div class="ody-key"></div>
      <p class="ody-d">The consolation punishment for this year is titled The Odyssey, for they will partake in a long and arduous journey through the hazardous environment of San Pedro, where they will engage with the most treacherous of foes, belligerent of comrades, and relentless of quests. ${fw&&fw!==w?`The losers of this week's two games meet in Week ${fw}, and the loser of that one sets sail.`:'The loser of this game sets sail.'}</p><div class="ody-key"></div></div>
    <div class="ody-row ${odds.length>2?'four':''}">${odds.length>2?odds.map(side).join(''):side(odds[0])+'<div class="ody-vs">VS</div>'+side(odds[1])}</div></div></div>`;
}
function pooHub(O){
  const pairs = conPairs(O); if(!pairs.length) return '';
  const wk = O.lineupWeek;
  const tabs = pairs.map(([a,b],i)=>{ const p=winP(a,b,wk);
    return `<button class="mu-tab ${i===MU_SEL_C?'on':''}" onclick="pickMu(${i},1)">
      <span class="mu-faces">${logo(faceOf(a),a.manager,44)}${logo(faceOf(b),b.manager,44)}</span>
      <span class="mu-tn"><b>${esc(a.manager)}</b> <i>vs</i> <b>${esc(b.manager)}</b></span>
      <span class="mu-tp">#${a.seedNow} ${Math.round(p*100)}% · ${Math.round((1-p)*100)}% #${b.seedNow}</span></button>`; }).join('');
  return `<div class="section-t poo-t"><span class="poo-e">💩</span>POO-POO SECTION<span class="poo-e t">🚽</span> · Week ${wk}</div>
    ${odyssey(O)}
    <div class="mu-tabs poo-tabs">${tabs}</div>
    <div id="muDetailC">${muDetail(pairs[Math.min(MU_SEL_C,pairs.length-1)],O)}</div>`;
}
function matchupHub(O){
  const pairs = muPairs(O); if(!pairs.length) return '';
  const wk = O.lineupWeek;
  const tabs = pairs.map(([a,b],i)=>{ const p=winP(a,b,wk);
    return `<button class="mu-tab ${i===MU_SEL?'on':''}" onclick="pickMu(${i})">
      <span class="mu-faces">${logo(faceOf(a),a.manager,44)}${logo(faceOf(b),b.manager,44)}</span>
      <span class="mu-tn"><b>${esc(a.manager)}</b> <i>vs</i> <b>${esc(b.manager)}</b></span>
      <span class="mu-tp">#${a.seedNow} ${Math.round(p*100)}% · ${Math.round((1-p)*100)}% #${b.seedNow}</span></button>`; }).join('');
  const rnd = ['Quarterfinals','Semifinals','The Final'][wk-O.playoffWeekStart];
  return `<div class="section-t">In-Depth Matchups · ${rnd?rnd+' · ':''}Week ${wk}</div>
    <div class="mu-tabs">${tabs}</div>
    <div id="muDetail">${muDetail(pairs[Math.min(MU_SEL,pairs.length-1)],O)}</div>`;
}
window.pickMu = (i,con) => { const O=L.liveOdds; const pairs=con?conPairs(O):muPairs(O);
  if(con) MU_SEL_C=i; else MU_SEL=i;
  document.querySelectorAll(con?'.poo-tabs .mu-tab':'.mu-tabs:not(.poo-tabs) .mu-tab').forEach((el,k)=>el.classList.toggle('on',k===i));
  const d=document.getElementById(con?'muDetailC':'muDetail'); if(d){ d.innerHTML=muDetail(pairs[i],O); d.classList.remove('mu-in'); void d.offsetWidth; d.classList.add('mu-in'); } };
function muHistory(a,b){
  const h = L.h2h[a.userId+'|'+b.userId] || {games:[]};
  const g = h.games.slice().sort((x,y)=>x.year-y.year||x.week-y.week);
  const rec = arr => { const w=arr.filter(x=>x.result==='W').length, l=arr.filter(x=>x.result==='L').length, t=arr.length-w-l; return `${w}-${l}${t?'-'+t:''}`; };
  const reg=g.filter(x=>x.kind==='reg');
  const roundName = m => { const l=m.roundLabel||''; if(/^(Championship|Fantasy Super Bowl)$/.test(l)) return 'Final';
    if(l) return l; return m.round===2?'5th Place Semifinal':'Playoffs'; };
  const titlePath = l => /^(Quarterfinal|Semifinal|Final)$/.test(l);
  const pm=[];
  Object.keys(L.brackets||{}).forEach(y=>(L.brackets[y]||[]).forEach(m=>{
    if(m.bracket!=='Championship'||!m.t1||!m.t2) return;
    const u1=m.t1.userId,u2=m.t2.userId;
    if(!((u1===a.userId&&u2===b.userId)||(u1===b.userId&&u2===a.userId))) return;
    const A=u1===a.userId?{t:m.t1,p:m.p1}:{t:m.t2,p:m.p2}, B=u1===a.userId?{t:m.t2,p:m.p2}:{t:m.t1,p:m.p1};
    const lab=roundName(m);
    pm.push({year:+y,week:m.week,lab,title:titlePath(lab),A,B,win:m.winnerUid===a.userId?'a':m.winnerUid===b.userId?'b':(A.p>B.p?'a':'b')});
  }));
  pm.sort((x,y)=>y.year-x.year||y.week-x.week);
  const po=pm.map(x=>({result:x.win==='a'?'W':'L'}));
  let streak='—'; if(g.length){ const last=g[g.length-1].result; let n=0; for(let k=g.length-1;k>=0&&g[k].result===last;k--) n++; streak = last==='T'?`${n} tie`:`${last==='W'?esc(a.manager):esc(b.manager)} ${n}`; }
  const big = side => { const arr=g.filter(x=>side==='a'?x.result==='W':x.result==='L'); if(!arr.length) return '—';
    const m=arr.reduce((p,c)=>Math.abs(c.pf-c.pa)>Math.abs(p.pf-p.pa)?c:p); return `${Math.max(m.pf,m.pa).toFixed(1)}–${Math.min(m.pf,m.pa).toFixed(1)} <small>${m.year} wk ${m.week}</small>`; };
  const avg = k => g.length ? (g.reduce((s,x)=>s+x[k],0)/g.length).toFixed(1) : '—';
  const kindLbl = k => k==='final'?'Final':k==='playoff'?'Playoffs':k==='reg'?'Reg':'Playoffs';
  const recent = g.slice(-6).reverse().map(x=>`<div class="mu-g ${x.result==='W'?'a':x.result==='L'?'b':''}"><span>${x.year} · wk ${x.week}${x.kind!=='reg'?` · <em>${kindLbl(x.kind)}</em>`:''}</span><b>${x.pf.toFixed(1)}</b><i>–</i><b>${x.pa.toFixed(1)}</b></div>`).join('');
  const poList = pm.map(x=>{ const sd=(S,cls,won)=>`<div class="mu-ps ${cls} ${won?'won':''}">${logo(S.t.logo,S.t.teamName,30)}<div class="mu-pt"><b>${esc(S.t.teamName)}</b><small>${esc(S.t.manager)}</small></div><span class="mu-psc">${(+S.p).toFixed(1)}</span></div>`;
    return `<div class="mu-pg ${x.title?'title':''}"><div class="mu-ph"><b>${x.year}</b><span>${esc(x.lab)}${x.lab==='Final'?' 🏆':''}</span><small>Week ${x.week}</small></div>${sd(x.A,'a',x.win==='a')}${sd(x.B,'b',x.win==='b')}</div>`; }).join('');
  return {g, html:`<div class="mu-hist">
      <div class="mu-stat big"><small>All-time</small><b>${rec(g)}</b><span>${g.length} games</span></div>
      <div class="mu-stat"><small>Regular season</small><b>${rec(reg)}</b></div>
      <div class="mu-stat"><small>Playoffs</small><b>${po.length?rec(po):'—'}</b><span>${po.length?po.length+' meeting'+(po.length>1?'s':''):'never met'}</span></div>
      <div class="mu-stat"><small>Avg score</small><b>${avg('pf')} – ${avg('pa')}</b></div>
      <div class="mu-stat"><small>Streak</small><b>${streak}</b></div>
      <div class="mu-stat"><small>Biggest ${esc(a.manager)} win</small><b>${big('a')}</b></div>
      <div class="mu-stat"><small>Biggest ${esc(b.manager)} win</small><b>${big('b')}</b></div>
    </div>
    ${pm.length?`<div class="mu-h">Playoff meetings</div><div class="mu-pgs">${poList}</div>`:`<div class="mu-h">Playoff meetings</div><p class="sub" style="margin:0">Never met in the playoffs.</p>`}
    ${g.length?`<div class="mu-h">Recent meetings</div><div class="mu-recent">${recent}</div>`:''}`};
}
function muDetail(pair,O){
  const [a,b]=pair, wk=O.lineupWeek, p=winP(a,b,wk);
  const ta=(a.lineup||[]).reduce((s,x)=>s+x.exp,0), tb=(b.lineup||[]).reduce((s,x)=>s+x.exp,0);
  const lu = (a.lineup||[]).map((x,k)=>({slot:x.slot,a:x,b:(b.lineup||[])[k],d:x.exp-(((b.lineup||[])[k]||{}).exp||0)}));
  const maxD = Math.max(8,...lu.map(r=>Math.abs(r.d)));
  const lbl = s => s==='FLEX'?'FLEX':s;
  const slotCount={}; lu.forEach(r=>{ slotCount[r.slot]=(slotCount[r.slot]||0)+1; r.lab = (r.slot==='RB'||r.slot==='WR')?r.slot+slotCount[r.slot]:lbl(r.slot); });
  const rk = x => x.oppRank==null?'':`<span class="mu-rk ${x.oppRank<=8?'e':x.oppRank>=25?'h':''}">${x.ha==='@'?'@':'vs'} ${esc(x.opp||'')} #${x.oppRank}</span>`;
  const inj = x => x.done ? `<span class="mu-fin">FINAL</span>` : x.live ? `<span class="mu-fin live">LIVE ${(+x.act||0).toFixed(1)}</span>` : (x.inj && x.inj!=='Out' && x.exp>0 ? `<span class="mu-inj">${esc(x.inj[0])}</span>` : '');
  const shortNm = n => { const p=n.split(' '); return p.length>1 && !/DEF/.test(n) ? p[0][0]+'. '+p.slice(1).join(' ') : n; };
  const pl = (x,side) => x?`<div class="mu-p ${side}"><div class="mu-pn"><span class="nf">${esc(x.name)}</span><span class="ns">${esc(x.pos==='DEF'?(x.nfl||x.name):shortNm(x.name))}</span>${inj(x)}</div><div class="mu-pm">${rk(x)}<b>${x.exp.toFixed(1)}</b></div></div>`:'<div></div>';
  const rows = lu.map(r=>{ const w=Math.abs(r.d)/maxD*50;
    return `<div class="mu-row"><div class="mu-sl">${r.lab}</div>${pl(r.a,'l')}
      <div class="mu-bar"><i class="${r.d>=0?'a':'b'}" style="${r.d>=0?`right:50%;width:${w}%`:`left:50%;width:${w}%`}"></i><span class="${r.d>=0?'a':'b'}" style="${r.d>=0?`right:calc(50% + ${w}% + 5px)`:`left:calc(50% + ${w}% + 5px)`}">${r.d>=0?'+':'−'}${Math.abs(r.d).toFixed(1)}</span></div>
      ${pl(r.b,'r')}</div>`; }).join('');
  const last = n => { const parts=n.split(' ').filter(x=>!/^(Jr\.?|Sr\.?|II|III|IV|V)$/.test(x)); return parts[parts.length-1]||n; };
  const sw = (side) => { const s=lu.map(r=>({lab:r.lab,d:side==='a'?r.d:-r.d,x:side==='a'?r.a:r.b})).filter(r=>r.x);
    const st=s.filter(r=>r.d>0.5).sort((x,y)=>y.d-x.d).slice(0,3), wk_=s.filter(r=>r.d<-0.5).sort((x,y)=>x.d-y.d).slice(0,3);
    return `<div class="mu-sw"><div><small>Strengths</small>${st.map(r=>`<span class="up">${r.lab} ${esc(last(r.x.name))} +${r.d.toFixed(1)}</span>`).join('')||'<span class="flat">—</span>'}</div>
      <div><small>Weaknesses</small>${wk_.map(r=>`<span class="dn">${r.lab} ${esc(last(r.x.name))} −${Math.abs(r.d).toFixed(1)}</span>`).join('')||'<span class="flat">—</span>'}</div></div>`; };
  const H = muHistory(a,b);
  const side = (t,pr,mlv,tot,cls) => `<div class="mu-side ${cls}">${logo(faceOf(t),t.manager,96)}
      <div class="mu-nm">${esc(t.manager)}</div><div class="mu-tm">${esc(t.teamName)}</div>
      <div class="mu-meta">#${t.seedNow} seed · ${recStr(t)}${t.pChamp>0?` · title ${pct(t.pChamp)}`:''}</div>
      <div class="mu-big">${Math.round(pr*100)}%</div><div class="mu-ml">${(mlv>0?'+':'')+mlv} · proj ${tot.toFixed(1)}</div></div>`;
  return `<div class="mu-card">
    <div class="mu-top">${side(a,p,american(p)||0,ta,'l')}
      <div class="mu-mid"><div class="mu-vs">VS</div><div class="mu-split"><i style="width:${(p*100).toFixed(1)}%"></i></div><small>Week ${wk} win probability</small></div>
      ${side(b,1-p,american(1-p)||0,tb,'r')}</div>
    <div class="mu-sws">${sw('a')}${sw('b')}</div>
    <div class="mu-h">Week ${wk} lineups</div>
    <div class="mu-lu">${rows}</div>
    <div class="mu-h">Head-to-head history</div>
    ${H.html}
  </div>`;
}
const american = p => p<=0?null:p>=1?-100000:(p>=0.5?-Math.round(100*p/(1-p)):Math.round(100*(1-p)/p));
function keyCell(t){
  const k=t.keyPlayer; if(!k) return '';
  const img = k.pos==='DEF' ? `https://sleepercdn.com/images/team_logos/nfl/${String(k.id).toLowerCase()}.png` : `https://sleepercdn.com/content/nfl/players/thumb/${k.id}.jpg`;
  const g=k.gain*100;
  return `<div class="nq-key" title="Without ${esc(k.name)}, ${esc(t.manager)}'s title odds would drop by ${g.toFixed(1)} points. He's worth about ${k.ptsOverRepl} pts/wk over the best free agent.">
    <img src="${img}" alt="" onerror="this.style.visibility='hidden'">
    <div><div class="nq-kn">${esc(k.pos==='DEF'?k.name:k.name.replace(/^(\S)\S*\s+/,'$1. '))} <span class="pos ${k.pos}">${esc(k.pos)}</span></div>
    <div class="nq-kg">${g<0.05?'<0.1%':'+'+g.toFixed(1)+'%'}</div></div></div>`;
}
/* playoff matchups: how soft the NFL defenses facing this team's starters are, Weeks 15-17 */
function mupCell(t){
  const m=t.matchups||[];
  const cls=e=> e>=5?'e2':e>=2?'e1':e>-2?'e0':e>-5?'h1':'h2';
  return `<div class="nq-mup">${m.map(x=>`<div class="nq-mb ${cls(x.ease)}" title="Week ${x.week}: starters' opponents allow ${Math.abs(x.ease).toFixed(1)}% ${x.ease>=0?'more':'fewer'} points than average">
    <small>WK${x.week}</small><b>${Math.round(x.ease)>0?'+':''}${Math.round(x.ease)===0?0:Math.round(x.ease)}%</b></div>`).join('')}</div>`;
}
function odds(){
  const O = L.liveOdds; if(!O) return `<p>No live season.</p>`;
  const reg = O.weeksLeft.filter(w=>w<O.playoffWeekStart), po = O.weeksLeft.filter(w=>w>=O.playoffWeekStart);
  const upd = new Date(O.generated).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
  const poAvg = t => po.reduce((a,w)=>a+t.proj[w],0)/po.length;
  const live = O.teams.filter(t=>t.pChamp>0), off = O.teams.filter(t=>t.pChamp===0);
  const movers = O.teams.filter(t=>t.prevChamp!=null).slice().sort((a,b)=>chgOf(b)-chgOf(a));
  const gain = movers[0], loss = movers[movers.length-1], fav = O.teams[0];
  const tape = O.teams.map(t=>{const c=chgOf(t);return `<span class="nq-tk ${t.pChamp===0?'off':dirCls(c)}"><b>${sym(t)}</b> ${t.pChamp===0?'OFF':pct(t.pChamp)} <i>${t.pChamp===0?'':arrow(c)+Math.abs(c).toFixed(1)}</i> <em>${ml(t.american,t.pChamp)}</em></span>`;}).join('');
  const num = (v,d,suf='') => `<span class="nq-num" data-num="${v}" data-dec="${d}" data-suf="${suf}">${(0).toFixed(d)}${suf}</span>`;
  const pc = p => p===0?'<span class="nq-dim">—</span>':(p>=0.9995?'>99.9%':p<0.001?'<0.1%':num(+(p*100).toFixed(1),1,'%'));
  const rows = O.teams.map((t,i)=>{const c=chgOf(t), d=dirCls(c), dead=t.pChamp===0;
    return `<tr class="nq-row ${dead?'dead':''} flash-${d}" style="animation-delay:${(0.08*i).toFixed(2)}s">
      <td class="nq-symc"><span class="nq-sym">${sym(t)}</span></td>
      <td class="nq-teamc"><div class="team-cell" onclick="location.hash='#/manager/${t.userId}'">${logo(t.logo,t.teamName,42)}<div class="nq-tm"><div class="tn">${esc(t.manager)}</div><div class="mn"><span class="nq-tname">${esc(t.teamName)}</span><span class="nq-rec">${recStr(t)}·#${t.seedNow}</span></div></div></div></td>
      <td class="num nq-pri nq-last">${dead?'<span class="nq-dim">HALTED</span>':t.pChamp<0.001?'<0.1%':num(+(t.pChamp*100).toFixed(1),1,'%')}</td>
      <td class="num nq-pri nq-chg ${d}">${t.prevChamp==null||dead&&!t.prevChamp?'<span class="nq-dim">—</span>':`${arrow(c)} ${c>0?'+':''}${c.toFixed(1)}`}</td>
      <td class="num nq-pri nq-ml ${dead?'':'live'}">${ml(t.american,t.pChamp)}</td>
      <td class="num nq-sec2">${pc(t.pPlayoffs)}</td><td class="num nq-sec2">${pc(t.pSemis)}</td><td class="num nq-sec2">${pc(t.pFinal)}</td>
      <td class="num nq-sec2">${num(+poAvg(t).toFixed(1),1)}</td>
      <td class="nq-fit">${dead?'':keyCell(t)}</td>
      <td class="nq-fit">${mupCell(t)}</td>
    </tr>`;}).join("");
  const games = O.games.map(g=>{
    const side=(t,p,m,pr)=>`<div class="nq-bet ${p>=0.5?'fav':'dog'}">${logo(t.logo,t.teamName,24)}
      <div class="nq-bn"><b>${esc(t.manager)}</b><small>proj ${pr.toFixed(1)}</small></div>
      <div class="nq-bp">${pct(p)}</div><div class="nq-bml">${(m>0?'+':'')+m}</div></div>`;
    return `<div class="nq-game">${side(g.t1,g.p1,g.ml1,g.proj1)}${side(g.t2,g.p2,g.ml2,g.proj2)}</div>`;}).join("");
  const tile = (lbl,big,small,cls='',t=null) => `<div class="nq-tile ${cls}">${t?`<div class="nq-tpic">${logo(t.logo,t.teamName,52)}</div>`:''}<div class="nq-tx"><div class="nq-tl">${lbl}</div><div class="nq-tb">${big}</div><div class="nq-ts">${small}</div></div></div>`;
  return `<div class="nq">
    <div class="nq-status"><span class="nq-live"><i></i>LIVE</span><span>ASFM-${String(O.year).slice(2)} · CHAMPIONSHIP EXCHANGE</span>
      <span class="nq-sp"></span><span>${O.sims.toLocaleString()} SIMS · σ ${O.weeklySD} PTS · THRU WK ${O.throughWeek}</span><span class="nq-upd">${LIVE.on&&LIVE.at?'SCORES '+LIVE.at.toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'}):''}</span><span class="nq-clock" id="nqClock"></span></div>
    <div class="nq-tape"><div class="nq-tape-in">${tape}${tape}</div></div>
    <h1 class="nq-h"><span>Live Winner Odds</span></h1>
    <p class="nq-sub">Every team's chance to win the ${O.year} championship, from ${O.sims.toLocaleString()} simulations of ${reg.length?`Week ${reg.join(', ')} and `:''}the ${O.playoffTeams}-team playoffs (Weeks ${po[0]}–${po[po.length-1]})</p>
    <div class="nq-tiles">
      ${tile('Favorite',`${sym(fav)} ${pct(fav.pChamp)}`,`${esc(fav.manager)} · ${ml(fav.american,fav.pChamp)}`,'gold',fav)}
      ${gain?tile('Top gainer',`${sym(gain)} ▲${chgOf(gain).toFixed(1)}`,`${esc(gain.manager)} · now ${pct(gain.pChamp)}`,'up',gain):''}
      ${loss?tile('Top loser',`${sym(loss)} ▼${Math.abs(chgOf(loss)).toFixed(1)}`,`${esc(loss.manager)} · now ${loss.pChamp?pct(loss.pChamp):'OFF'}`,'dn',loss):''}
      ${tile('Field',`${live.length} live · ${off.length} off`,`${O.playoffTeams} playoff spots`)}
    </div>
    <div class="nq-board"><table><thead><tr>
      <th class="nq-symc">Sym</th><th class="nq-teamc">Team</th><th class="num nq-pri-h">% Odds</th><th class="num nq-pri-h">Change</th><th class="num nq-pri-h">Odds</th>
      <th class="num">Playoffs</th><th class="num">Semis</th><th class="num">Final</th><th class="num">Proj/Wk</th><th class="nq-fit">Key Player</th><th class="nq-fit">Playoff Matchups</th></tr></thead>
      <tbody>${rows}</tbody></table></div>
  </div>
  ${matchupHub(O)}
  ${pooHub(O)}
  <div class="section-t">Your Bracket · Pick Every Game</div>
  <div id="nqBrk">${pickBracket()}</div>
  <div class="nq" style="margin-top:34px;padding-top:2px">
    ${games?`<div class="nq-sec">Week ${reg[0]} · Moneylines</div><div class="nq-games">${games}</div>`:''}
    <div class="nq-sec">Prospectus · how the odds are made</div>
    <div class="nq-method">
      <p><b>&gt; PLAYER VALUE.</b> For each remaining week, every rostered player's expected score is 75% his ${O.year} points per game (full PPR) and 25% Sleeper's projection for that week; for players with fewer than four games it flips to 25/75 toward the projection. Points per game leave out games where he played 30% or fewer of his team's offensive snaps, which usually means he got hurt early. Byes and IR players count as zero; a player listed Out (or Doubtful, at 30%) misses only the next week.</p>
      <p><b>&gt; TEAM STRENGTH.</b> Each team starts its best legal lineup (QB, 2 RB, 2 WR, TE, FLEX, K, DEF) from its current roster. Weekly scores swing around that expected total with a standard deviation of ${O.weeklySD} points, which is how much teams' real scores varied around their own averages this season.</p>
      <p><b>&gt; SIMULATION.</b> ${O.sims.toLocaleString()} Monte Carlo runs play the remaining regular-season games, seed the top ${O.playoffTeams} by record then points for, and play the bracket: the 1v8 winner meets the 4v5 winner, and the 3v6 winner meets the 2v7 winner, no reseeding. % ODDS is the share of runs each team won.</p>
      <p><b>&gt; KEY PLAYER.</b> The player whose presence adds the most to his team's title odds. Each of a team's top starters is swapped for the best free agent at his position and the season is re-simulated (20,000 runs, same random draws); the gain shown is the drop in title odds that swap causes.</p>
      <p><b>&gt; PLAYOFF MATCHUPS.</b> For Weeks 15–17, how many fantasy points the NFL defenses facing each team's projected starters have allowed to that position this season, weighted by each starter's expected points. +8% = the slate is 8% softer than average (green); −8% = tougher (red).</p>
      <p><b>&gt; ODDS.</b> American and decimal odds are the fair, no-vig conversion of each probability: +400 pays $400 on $100 and means a 20% chance. A sportsbook would shade these shorter. OFF / HALTED = eliminated.</p>
    </div>
  </div>`;
}
/* ---- interactive prediction bracket ---- */
const BRK_KEY = 'asfm-bracket-v3-'+((L.liveOdds||{}).year||'');
let BRK = (()=>{ try{ return JSON.parse(localStorage.getItem(BRK_KEY))||{}; }catch(e){ return {}; } })();
const saveBrk = ()=>{ try{ localStorage.setItem(BRK_KEY, JSON.stringify(BRK)); }catch(e){} };
function erf(x){ const t=1/(1+0.3275911*Math.abs(x)); const y=1-(((((1.061405429*t-1.453152027)*t)+1.421413741)*t-0.284496736)*t+0.254829592)*t*Math.exp(-x*x); return x>=0?y:-y; }
function winP(a,b,wk){ const O=L.liveOdds; const d=(a.proj[wk]||0)-(b.proj[wk]||0);
  const sa=(wk===O.lineupWeek&&a.sdNext!=null)?a.sdNext:O.weeklySD, sb=(wk===O.lineupWeek&&b.sdNext!=null)?b.sdNext:O.weeklySD;
  const s=Math.sqrt(sa*sa+sb*sb); if(s<1e-6) return d>0?1:d<0?0:0.5; return 0.5*(1+erf(d/(s*Math.SQRT2))); }
function brkSeeds(){
  const O=L.liveOdds; const by={}; O.teams.forEach(t=>{ if(t.seedNow<=O.playoffTeams) by[t.seedNow]=t; });
  return by;
}
const poWeeks = O => [0,1,2].map(k=>O.playoffWeekStart+k);
function pickBracket(){
  const O=L.liveOdds, S=brkSeeds(), po=poWeeks(O), R=O.playoffResults||{}, PS=O.playoffScores||{};
  // games already played are locked to the real winner
  const lock=(key,pair,wk)=>{ const r=R[wk]; if(r&&pair[0]&&pair[1]){ const w=pair.find(t=>r.includes(t.teamId)); if(w) BRK[key]=w.teamId; } };
  if(O.playoffTeams!==8 || Object.keys(S).length<8) return '<p class="sub">Bracket unavailable for this format.</p>';
  const T = id => O.teams.find(t=>t.teamId===id);
  const qf = [[1,8],[4,5],[3,6],[2,7]].map(([a,b])=>[S[a],S[b]]);
  qf.forEach((g,i)=>lock('q'+i,g,po[0]));
  const qfW = qf.map((g,i)=>BRK['q'+i] && g.some(t=>t.teamId===BRK['q'+i]) ? T(BRK['q'+i]) : null);
  const sf = [[qfW[0],qfW[1]],[qfW[2],qfW[3]]];
  sf.forEach((g,i)=>lock('s'+i,g,po[1]));
  const sfW = sf.map((g,i)=>BRK['s'+i] && g.some(t=>t&&t.teamId===BRK['s'+i]) ? T(BRK['s'+i]) : null);
  const fin = [sfW[0],sfW[1]];
  lock('f',fin,po[2]);
  const champ = BRK.f && fin.some(t=>t&&t.teamId===BRK.f) ? T(BRK.f) : null;
  const slot = (t,opp,key,picked,wk) => {
    if(!t) return `<div class="wc-slot empty"><span class="wc-tbd">TBD</span></div>`;
    const fin_ = R[wk] && opp, sc_ = fin_ ? (PS[wk]||{})[t.teamId] : null;
    const p = opp && !fin_ ? winP(t,opp,wk) : null, won = picked && picked.teamId===t.teamId, lost = picked && !won;
    const click = opp && !fin_;
    return `<div class="wc-slot ${won?'won':''} ${lost?'lost':''} ${click?'clickable':''} ${fin_?'final':''}" ${click?`onclick="pickBrk('${key}','${t.teamId}')"`:''} title="${esc(t.teamName)}${p==null?'':` · ${Math.round(p*100)}% to win`}">
      <span class="wc-seed">${t.seedNow}</span>
      <span class="wc-logo">${logo(t.logo,t.teamName,36)}</span>
      <span class="wc-nm"><b>${esc(t.manager)}</b><small>${esc(t.teamName)}</small></span>
      <span class="wc-pr">${sc_!=null?(+sc_).toFixed(1):p==null?'':Math.round(p*100)+'%'}</span></div>`;
  };
  const game = (pair,key,picked,wk,cls='') => `<div class="wc-game ${cls}">${slot(pair[0],pair[1],key,picked,wk)}${slot(pair[1],pair[0],key,picked,wk)}</div>`;
  const lbl = (big,sub,cls='') => `<div class="wc-rl ${cls}"><span>${big}</span><small>${sub}</small></div>`;
  return `<div class="wc wc2">
    <div class="wc2-head">
      ${lbl('Quarterfinals','Week '+po[0])}<i></i>${lbl('Semifinals','Week '+po[1])}<i></i>${lbl('The Final','Week '+po[2],'gold')}<i></i>${lbl('Champion',O.year,'gold')}
    </div>
    <div class="wc2-grid">
      <div class="wc2-col qf" data-label="Quarterfinals · Week ${po[0]}">${qf.map((g,i)=>game(g,'q'+i,qfW[i],po[0])).join('')}</div>
      <div class="wc2-conn"><div class="wcb q1"></div><div class="wcb q2"></div></div>
      <div class="wc2-col sf" data-label="Semifinals · Week ${po[1]}">${sf.map((g,i)=>game(g,'s'+i,sfW[i],po[1])).join('')}</div>
      <div class="wc2-conn"><div class="wcb s1"></div></div>
      <div class="wc2-col fin" data-label="The Final · Week ${po[2]}">
        ${game(fin,'f',champ,po[2],'final')}
        <div class="wc2-cup"><img src="images/asfm-trophy.png" alt="ASFM league champion trophy"></div>
      </div>
      <div class="wc2-link"></div>
      <div class="wc2-col ch" data-label="${O.year} Champion">
        <div class="wc-champ ${champ?'done':''}">
          <div class="wc-cbody">${champ?`${logo(champ.logo,champ.teamName,92)}<div class="wc-cn">${esc(champ.manager)}</div><div class="wc-ct">${esc(champ.teamName)}</div>
            <div class="wc-cl">Model: ${champ.pChamp<0.001?'<0.1%':(champ.pChamp*100).toFixed(1)+'%'} · ${ml(champ.american,champ.pChamp)}</div>`
            :`<div class="wc-q big">?</div><div class="wc-ct">Pick every game to crown your champion</div>`}</div>
          <div class="wc-cbar">${O.year} Champion</div>
        </div>
        <div class="wc-btns"><button class="btn active" onclick="autoBrk()">Auto-pick favorites</button><button class="btn" onclick="resetBrk()">Reset</button></div>
      </div>
    </div>
  </div>`;
}
const redrawBrk = ()=>{ const el=document.getElementById('nqBrk'); if(el) el.innerHTML=pickBracket(); saveBrk(); };
window.pickBrk = (key,id)=>{
  const prev=BRK[key]; BRK[key]=id;
  if(prev && prev!==id){   // the team knocked out by this change can't still be advancing later
    const down={q0:['s0','f'],q1:['s0','f'],q2:['s1','f'],q3:['s1','f'],s0:['f'],s1:['f'],f:[]}[key]||[];
    down.forEach(k=>{ if(BRK[k]===prev) delete BRK[k]; });
  }
  redrawBrk();
};
window.resetBrk = ()=>{ BRK={}; redrawBrk(); };
window.autoBrk = ()=>{
  const O=L.liveOdds, S=brkSeeds(), po=poWeeks(O), R=O.playoffResults||{};
  const fav=(a,b,wk)=> R[wk] ? (R[wk].includes(a.teamId)?a:b) : (winP(a,b,wk)>=0.5?a:b);
  const q=[[1,8],[4,5],[3,6],[2,7]].map(([a,b])=>fav(S[a],S[b],po[0]));
  q.forEach((t,i)=>BRK['q'+i]=t.teamId);
  const s=[fav(q[0],q[1],po[1]),fav(q[2],q[3],po[1])]; s.forEach((t,i)=>BRK['s'+i]=t.teamId);
  BRK.f=fav(s[0],s[1],po[2]).teamId; redrawBrk();
};

/* odds page: count-up numbers, live clock, periodic quote flashes */
/* ---- truly live odds: refresh scores from Sleeper (and game clocks from ESPN) in the browser ---- */
const LIVE = { timer:null, busy:false, at:null, on:false };
const ESPN_TO_SLEEPER = { WSH:'WAS' };
function gaussian(){ let u=0,v=0; while(!u) u=Math.random(); while(!v) v=Math.random(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v); }
async function liveFetch(){
  const O=L.liveOdds, w=O.lineupWeek;
  const [mu, sched] = await Promise.all([
    fetch(`https://api.sleeper.app/v1/league/${O.leagueId}/matchups/${w}`,{cache:'no-store'}).then(r=>r.json()),
    fetch(`https://api.sleeper.app/schedule/nfl/regular/${O.year}`,{cache:'no-store'}).then(r=>r.json()).catch(()=>[])
  ]);
  const status={}, frac={};
  (sched||[]).filter(g=>g.week===w).forEach(g=>{ status[g.home]=status[g.away]=g.status; });
  try{
    const e = await fetch(`https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?seasontype=2&week=${w}&dates=${O.year}&_=${Date.now()}`).then(r=>r.json());
    (e.events||[]).forEach(ev=>{ const c=ev.competitions[0], st=c.status||{}, ty=(st.type||{}).state;
      let f = ty==='post'?1 : ty==='in' ? (()=>{ const p=st.period||1, [m,s]=(st.displayClock||'15:00').split(':').map(Number);
        if((st.type||{}).name==='STATUS_HALFTIME') return 0.5; return Math.min(0.98,Math.max(0.02,((Math.min(p,4)-1)*15 + (15-(m+(s||0)/60)))/60)); })() : 0;
      c.competitors.forEach(t=>{ const ab=ESPN_TO_SLEEPER[t.team.abbreviation]||t.team.abbreviation;
        frac[ab]=f; status[ab] = ty==='post'?'complete':ty==='in'?'in_game':(status[ab]||'pre_game'); }); });
  }catch(e){}
  return { pts:Object.fromEntries((mu||[]).map(m=>[String(m.roster_id), m.players_points||{}])), status, frac };
}
/* share of a game already played: ESPN's clock when available, else time since kickoff (games run about 3h10m) */
function gameFrac(team,feed){
  if(feed.frac[team]!=null) return feed.frac[team];
  const k=(L.liveOdds.kickoffs||{})[team]; if(!k) return 0.5;
  return Math.min(0.97,Math.max(0.03,(Date.now()-Date.parse(k))/(190*60000)));
}
function liveRecalc(feed){
  const O=L.liveOdds, w=O.lineupWeek, po=O.weeksLeft.filter(x=>x>=O.playoffWeekStart);
  O.teams.forEach(t=>{
    const pp=feed.pts[t.teamId]||{}; let mean=0, rem=0, pre=0;
    (t.lineup||[]).forEach(x=>{
      const base = x.pre!=null ? x.pre : x.exp, st = feed.status[x.nfl]||'pre_game', act=+(pp[x.id]||0);
      let v, r;
      if(st==='complete'){ v=act; r=0; }
      else if(st==='in_game' && x.pos==='DEF'){ v=act; r=0; }   // a defense doesn't pile up points as the game goes on: its live score stands
      else if(st==='in_game'){ r=base*(1-gameFrac(x.nfl,feed)); v=act+r; }
      else { v=base; r=base; }
      x.exp=+v.toFixed(1); x.done=st==='complete'; x.live=st==='in_game'; x.act=act;
      mean+=v; rem+=r; pre+=base;
    });
    if(t.lineup && t.lineup.length){ t.proj[w]=+mean.toFixed(1); t.sdNext=O.weeklySD*Math.sqrt(Math.max(0,rem)/Math.max(1,pre)); }
  });
  // re-simulate the bracket: this week live, later weeks from projections
  const by={}; O.teams.forEach(t=>{ if(t.seedNow<=O.playoffTeams) by[t.seedNow]=t; });
  const pairs=[[1,8],[4,5],[3,6],[2,7]].map(([a,b])=>[by[a],by[b]]);
  const R=O.playoffResults||{}, wks=[0,1,2].map(k=>O.playoffWeekStart+k);
  if(pairs.some(p=>!p[0]||!p[1])) return;
  const N=20000, c={}; O.teams.forEach(t=>c[t.teamId]={s:0,f:0,w:0});
  const sc=(t,wk)=> t.proj[wk] + ((wk===w&&t.sdNext!=null)?t.sdNext:O.weeklySD)*gaussian();
  // a round already played sends its real winner through
  const play=(a,b,wk)=> R[wk] ? (R[wk].includes(a.teamId)?a:b) : (sc(a,wk)>=sc(b,wk)?a:b);
  for(let n=0;n<N;n++){
    const q=pairs.map(([a,b])=> play(a,b,wks[0]));
    q.forEach(t=>c[t.teamId].s++);
    const s=[ play(q[0],q[1],wks[1]), play(q[2],q[3],wks[1]) ];
    s.forEach(t=>c[t.teamId].f++);
    c[play(s[0],s[1],wks[2]).teamId].w++;
  }
  O.teams.forEach(t=>{ if(t.seedNow>O.playoffTeams) return; const k=c[t.teamId];
    t.pSemis=k.s/N; t.pFinal=k.f/N; t.pChamp=k.w/N; t.american=american(t.pChamp); t.decimal=t.pChamp>0?+(1/t.pChamp).toFixed(2):null; });
  O.teams.sort((a,b)=>b.pChamp-a.pChamp||b.pPlayoffs-a.pPlayoffs||a.seedNow-b.seedNow);
}
async function liveTick(){
  if(!L.liveOdds || LIVE.busy || !(location.hash||'').startsWith('#/odds')) return;
  LIVE.busy=true;
  try{
    const feed=await liveFetch(); liveRecalc(feed); LIVE.at=new Date(); LIVE.on=true;
    document.body.classList.add('nq-quiet');
    render({keepScroll:true});
  }catch(e){ console.warn('live odds update failed', e); }
  finally{ LIVE.busy=false; }
}
function startLive(){
  if(!L.liveOdds || !L.liveOdds.leagueId) return;
  if(!LIVE.timer){ LIVE.timer=setInterval(liveTick, 60000); setTimeout(liveTick, 1500); }
}
window.addEventListener('hashchange', ()=>{ if(!(location.hash||'').startsWith('#/odds')) document.body.classList.remove('nq-quiet'); });

function initOdds(){
  clearInterval(window.__nqClock); clearInterval(window.__nqFlash);
  const root=document.querySelector('.nq'); if(!root) return;
  startLive();
  const clk=document.getElementById('nqClock');
  const tick=()=>{ if(clk) clk.textContent=new Date().toLocaleTimeString(undefined,{hour:'2-digit',minute:'2-digit',second:'2-digit'}); };
  tick(); window.__nqClock=setInterval(tick,1000);
  const t0=performance.now(), dur=document.body.classList.contains('nq-quiet')?0:1300;
  root.querySelectorAll('.nq-num').forEach((el,k)=>{
    if(!dur){ el.textContent=(+el.dataset.num).toFixed(+el.dataset.dec)+(el.dataset.suf||''); return; }
    const v=+el.dataset.num, d=+el.dataset.dec, suf=el.dataset.suf||'', delay=Math.min(900,k*12);
    const step=now=>{ const x=Math.min(1,Math.max(0,(now-t0-delay)/dur)), e=1-Math.pow(1-x,3);
      el.textContent=(v*e).toFixed(d)+suf; if(x<1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
  const rows=[...root.querySelectorAll('.nq-row:not(.dead)')];
  window.__nqFlash=setInterval(()=>{
    if(!document.body.contains(root)){ clearInterval(window.__nqFlash); return; }
    const r=rows[Math.floor(Math.random()*rows.length)]; if(!r) return;
    const cell=r.querySelector('.nq-ml'); if(!cell) return;
    cell.classList.remove('blip'); void cell.offsetWidth; cell.classList.add('blip');
  },1400);
}

/* ============ HOME / HALL OF FAME ============ */
function home(){
  const champs = DONE_YEARS.map(y => ({y, ...L.seasons[y].champion}));
  const reign = champs[champs.length-1];
  const titleCount = {};
  champs.forEach(c => titleCount[c.userId]=(titleCount[c.userId]||0)+1);
  const totalGames = LB.reduce((a,e)=>a+e.wins+e.losses+e.draws,0);
  const totalPts = LB.reduce((a,e)=>a+e.pf,0);

  return `
  <div class="hof-top">
    <div class="hof-photo">
      <div class="champ-photo-wrap">
        <div class="champ-tag">The ASFM League · Est. 2014</div>
        <div class="champ-photo"><img src="champions.png" alt="The ASFM League"></div>
      </div>
    </div>
    <div class="hof-right">
      <div class="hero">
        <div class="yr">${reign.y}</div>
        ${shine(logo(reign.logo, reign.teamName, 120).replace('class="avatar','class="avatar big"').replace('width:120px;height:120px',''))}
        <div style="flex:1;min-width:180px">
          <div class="crown">🏆 Reigning Champion · ${reign.y}</div>
          <div class="champ-name">${esc(reign.manager)}</div>
          <div class="champ-team">${esc(reign.teamName)} · ${recStr(reign)} in the regular season</div>
          <div class="chips" style="margin-top:14px">
            <span class="pill gold">${titleCount[reign.userId]}× champion</span>
            <span class="pill">${YEARS.length} seasons of history</span>
          </div>
        </div>
      </div>
      <div class="stat-row">
        <div class="stat"><div class="n count" data-target="${YEARS.length}">0</div><div class="l">Seasons</div></div>
        <div class="stat"><div class="n count" data-target="${LB.length}">0</div><div class="l">Managers</div></div>
        <div class="stat"><div class="n count" data-target="${totalGames}">0</div><div class="l">Games played</div></div>
        <div class="stat"><div class="n count" data-target="${Math.round(totalPts)}">0</div><div class="l">Total points</div></div>
      </div>
    </div>
  </div>

  ${liveBanner()}
  <div class="section-t">The Trophy Case</div>
  <div class="trophy-grid">
    ${LIVE_YEAR?`<div class="trophy pending ${window.__trophyPlayed?'':'pop-stagger'}" onclick="location.hash='${L.liveOdds?'#/odds':'#/season/'+LIVE_YEAR}'">
        <span class="champ-ribbon">Champion</span>
        <span class="gloss"></span>
        <div class="ty">${LIVE_YEAR}</div>
        <div class="tro">🏆</div>
        <div class="qmark">?</div>
        <div class="tn">To be decided</div>
        <div class="tt">Season in progress</div>
        <div class="rec">${L.liveOdds?`<span class="link" onclick="event.stopPropagation();location.hash='#/odds'">Live odds ›</span>`:`Through week ${L.seasons[LIVE_YEAR].throughWeek}`}</div>
      </div>`:''}
    ${champs.slice().reverse().map((c,i)=>`
      <div class="trophy ${window.__trophyPlayed?'':'pop-stagger'}" ${window.__trophyPlayed?'':`style="animation-delay:${(i*0.14).toFixed(2)}s"`} onclick="location.hash='#/season/${c.y}'">
        <span class="champ-ribbon">Champion</span>
        <span class="gloss"></span>
        <div class="ty">${c.y}</div>
        <div class="tro">🏆</div>
        ${shine(logo(c.logo, c.teamName, 56))}
        <div class="tn">${esc(c.manager)}</div>
        <div class="tt">${esc(c.teamName)}</div>
        <div class="rec">${c.pf==null?'Champion · limited data':`${recStr(c)} · ${c.pf.toFixed(0)} PF`}</div>
      </div>`).join("")}
  </div>

  <div class="section-t">All-Time Titles</div>
  ${titlesBar()}

  <div class="section-t">Finish Trajectories</div>
  ${trajectory()}
  `;
}

function titlesBar(){
  const rows = L.charts.titlesByManager;
  return `<div class="panel" style="padding:4px 0">
    ${rows.map((r,i)=>{const e=LB.find(x=>x.name===r.name);const img=e?(e.photo||e.logo):r.logo;
      return `<div style="display:flex;align-items:center;gap:13px;padding:11px 18px;${i<rows.length-1?'border-bottom:1px solid var(--line)':''}">
       ${logo(img,r.name,40)}
       <span style="min-width:118px;font-weight:800;font-size:15px">${esc(r.name)}</span>
       <span style="font-size:26px;letter-spacing:3px;line-height:1">${'🏆'.repeat(r.titles)}</span>
       <span style="margin-left:auto;color:var(--muted);font-weight:700">${r.titles}</span>
     </div>`;}).join("")}
  </div>`;
}

/* ============ LEADERBOARD ============ */
let lbSort = {key:"rec", dir:-1};   // default: sort by W-L (wins) descending
const LB_COLS = [
  ["name","Manager",false],["rec","W-L",true],["winPct","Win%",true],["seasons","Szn",true],
  ["titles","🏆",true],["runnerUps","2nd",true],["thirds","3rd",true],["lasts","Last",true],
  ["playoffApps","Playoffs",true],["pf","PF",true],["pa","PA",true],["diff","Diff",true],
  ["bestFinish","Best",true],["avgFinish","Avg Fin",true],
];
function leaderboard(){
  const rows = LB.slice().sort((a,b)=>{
    const k=lbSort.key;
    let av,bv;
    if(k==="rec"){av=a.wins;bv=b.wins;}
    else {av=a[k];bv=b[k];}
    if(k==="name") return lbSort.dir*(a.name>b.name?1:-1);
    return lbSort.dir*((av??-1)-(bv??-1));
  });
  return `<h1 class="page">All-Time Leaderboard</h1>
    <p class="sub">Every manager across ${YEARS[0]}–${YEARS[YEARS.length-1]}. Click a header to sort, a name to open their profile.</p>
    <div class="tbl-wrap"><table><thead><tr>
      <th>#</th>
      ${LB_COLS.map(([k,l,num])=>`<th class="sortable ${num?'num':''}" onclick="setLbSort('${k}')">${l}${lbSort.key===k?` <span class="arr">${lbSort.dir<0?'▼':'▲'}</span>`:''}</th>`).join("")}
    </tr></thead><tbody>
    ${rows.map((e,i)=>`<tr>
      <td class="mono" style="color:var(--muted2)">${i+1}</td>
      <td><div class="team-cell" onclick="location.hash='#/manager/${e.userId}'">
        ${logo(e.photo||e.logo,e.name,42)}<div><div class="tn">${esc(e.name)}</div><div class="mn">${e.coOwner?('&amp; '+esc(e.coOwner)):''}</div></div></div></td>
      <td class="num">${recStr(e)}</td>
      <td class="num">${(e.winPct*100).toFixed(1)}</td>
      <td class="num">${e.seasons}</td>
      <td class="num">${e.titles||''}</td>
      <td class="num">${e.runnerUps||''}</td>
      <td class="num">${e.thirds||''}</td>
      <td class="num" style="color:${e.lasts?'var(--red)':'inherit'}">${e.lasts||''}</td>
      <td class="num">${e.playoffApps}</td>
      <td class="num">${e.pf.toFixed(0)}</td>
      <td class="num">${e.pa.toFixed(0)}</td>
      <td class="num" style="color:${e.diff>=0?'var(--green)':'var(--red)'}">${e.diff>=0?'+':''}${e.diff.toFixed(0)}</td>
      <td class="num">${e.bestFinish??''}</td>
      <td class="num">${e.avgFinish??''}</td>
    </tr>`).join("")}
    </tbody></table></div>
    ${finishHeat()}`;
}
window.setLbSort = k => { if(lbSort.key===k) lbSort.dir*=-1; else lbSort={key:k,dir:k==='name'?1:-1}; render({keepScroll:true}); };

/* ============ MANAGERS GRID ============ */
function managers(){
  const ordered = LB.slice().sort((a,b)=>(b.titles-a.titles)||(b.wins-a.wins));
  return `<h1 class="page">Managers</h1><p class="sub">${LB.length} people have played in this league, ordered by titles then total wins. Tap anyone for their full history.</p>
    <div class="grid-cards">
    ${ordered.map(e=>`<div class="mcard" onclick="location.hash='#/manager/${e.userId}'">
       ${logo(e.photo||e.logo,e.name,64)}
       <div><div class="mn">${esc(e.name)}</div>
         <div class="ms">${e.seasons} seasons · ${recStr(e)}</div>
         ${e.titles?`<div class="mt">${'🏆'.repeat(e.titles)} ${e.titles} title${e.titles>1?'s':''}</div>`:''}
       </div></div>`).join("")}
    </div>`;
}

/* ============ MANAGER PROFILE ============ */
function manager(uid){
  const e = LB.find(x=>x.userId===uid); const rec = M[uid];
  if(!e) return `<p>Unknown manager.</p>`;
  const seasons = (rec.years||[]).slice().sort();
  // opponents (h2h)
  const opps = [];
  ORDER.forEach(o=>{ if(o===uid) return; const d=L.h2h[`${uid}|${o}`]; if(d&&(d.w+d.l)>0) opps.push({o,...d}); });
  opps.sort((a,b)=>(b.w/(b.w+b.l))-(a.w/(a.w+a.l)) || (b.w+b.l)-(a.w+a.l));
  const co = (rec.coManagers||[]).filter(Boolean);
  return `
  <div class="back" onclick="location.hash='#/managers'">← All managers</div>
  <div class="prof-head">
    ${logo(e.photo||e.logo,e.name,110)}
    <div style="flex:1">
      <div class="nm">${esc(e.name)}${uid==='27058254'?' <span style="font-size:34px" title="G.O.A.T.">🐐</span>':''}</div>
      <div class="meta">${e.seasons} seasons · ${seasons[0]}–${seasons[seasons.length-1]}${co.length?` · co-managers: ${esc(co.join(", "))}`:''}</div>
      <div class="chips">
        ${e.titles?`<span class="pill gold">${'🏆'.repeat(e.titles)} ${e.titles}× champion</span>`:''}
        ${e.runnerUps?`<span class="pill">🥈 ${e.runnerUps}× runner-up</span>`:''}
        <span class="pill">${recStr(e)} (${(e.winPct*100).toFixed(1)}%)</span>
        <span class="pill">${e.playoffApps} playoff apps</span>
        <span class="pill">Best finish: ${e.bestFinish}</span>
      </div>
    </div>
  </div>

  <div class="stat-row">
    <div class="stat"><div class="n">${e.pf.toFixed(0)}</div><div class="l">Points for</div></div>
    <div class="stat"><div class="n">${e.pa.toFixed(0)}</div><div class="l">Points against</div></div>
    <div class="stat"><div class="n">${e.avgFinish}</div><div class="l">Avg finish</div></div>
    <div class="stat"><div class="n">${e.lasts}</div><div class="l">Last-place finishes</div></div>
  </div>

  <div class="section-t">Season by Season</div>
  <div class="timeline">
    ${seasons.map(y=>{ const t=fin_for(uid,y); const tm=rec.teams[y]||{};
      const col = isLive(y)?'var(--muted)':t?.rank===1?'var(--gold)':(t&&t.rank<=4?'var(--green)':(t&&t.rank===L.seasons[y].teams.length?'var(--red)':'var(--muted)'));
      return `<div class="tl-card" onclick="location.hash='#/season/${y}'" style="cursor:pointer">
        ${logo(tm.logo,tm.teamName,52)}
        <div><div class="y">${y}${t&&t.rank===1&&!isLive(y)?' 🏆':''}</div>
          <div class="t">${esc(tm.teamName||'')}</div>
          <div class="fin" style="color:${col}">${t?(isLive(y)?`${recStr(t)} · in progress`:t.wins==null?`#${t.rank}`:`#${t.rank} · ${recStr(t)}`):'—'}</div>
        </div></div>`;}).join("")}
  </div>

  <div class="section-t">Head-to-Head Rivalries</div>
  <div class="tbl-wrap"><table><thead><tr><th>Opponent</th><th class="num">Record</th><th class="num">Win%</th><th class="num">Avg PF</th><th class="num">Avg PA</th></tr></thead><tbody>
    ${opps.map(r=>{const g=r.w+r.l;return `<tr>
      <td><div class="team-cell" onclick="location.hash='#/manager/${r.o}'">${logo(LB.find(x=>x.userId===r.o)?.logo,uidName(r.o),34)}<span class="tn">${esc(uidName(r.o))}</span></div></td>
      <td class="num">${r.w}-${r.l}</td>
      <td class="num" style="color:${r.w>r.l?'var(--green)':(r.w<r.l?'var(--red)':'inherit')}">${g?(100*r.w/g).toFixed(0):0}%</td>
      <td class="num">${(r.pf/g).toFixed(1)}</td>
      <td class="num">${(r.pa/g).toFixed(1)}</td>
      <td><span class="link" onclick="showSeries('${uid}','${r.o}')">games ›</span></td>
    </tr>`;}).join("")}
  </tbody></table></div>`;
}

/* ============ HEAD-TO-HEAD MATRIX ============ */
function h2h(){
  const ids = H2H_ORDER;   // 12 current owners first, then others by wins
  const head = ids.map(o=>`<th title="${esc(uidName(o))}">${esc(shortLbl(o))}</th>`).join("");
  const rows = ids.map(a=>{
    const cells = ids.map(b=>{
      if(a===b) return `<td class="self">—</td>`;
      const d=L.h2h[`${a}|${b}`];
      if(!d||(d.w+d.l)===0) return `<td></td>`;
      const g=d.w+d.l, wp=d.w/g;
      const bg = wp>0.5?`rgba(63,174,111,${0.12+0.5*(wp-0.5)})`:wp<0.5?`rgba(200,16,46,${0.12+0.5*(0.5-wp)})`:'transparent';
      return `<td><div class="cell" style="background:${bg}" onclick="showSeries('${a}','${b}')">${d.w}-${d.l}</div></td>`;
    }).join("");
    return `<tr><th title="${esc(uidName(a))}">${esc(uidName(a))}</th>${cells}</tr>`;
  }).join("");
  return `<h1 class="page">Head-to-Head</h1>
    ${whoOwnsWho()}
    <div class="section-t" style="margin-top:34px">Head-to-Head Grid</div>
    <p class="sub" style="margin-top:-4px">All-time records, regular season + playoffs. The 12 current (${CUR_YEAR}) owners are listed first, then everyone else by total wins. Read across each row: that manager's record <b>vs</b> each opponent. Green = winning record. Click any cell for the full series.</p>
    <div class="matrix-wrap"><table class="matrix"><thead><tr><th style="left:0;z-index:4">vs →</th>${head}</tr></thead><tbody>${rows}</tbody></table></div>`;
}

/* ---- Who Owns Who? (current owners only) ---- */
let wowView = "total";
window.setWow = v => { wowView = v; render({keepScroll:true}); };
function whoOwnsWho(){
  const MIN = 5;   // minimum games for a rivalry to count
  const EXCLUDE = new Set(["10378943","5739695","9739759","11730593","12452510","12483146"]); // Bustindui, Iker, Sebastian, Xavi, Juan Carlos, Rafael (inactive)
  const ALWAYS = new Set(["35264419|9017621","27058254|12452510"]); // Guardado>Rodrigo, Hector>Juan Carlos — kept as special cases
  const current = H2H_ORDER.filter(isCurrent);
  // all qualifying (owner in current) pairings — inactive opponents excluded (unless a kept case)
  let pairs = [];
  current.forEach(a=>H2H_ORDER.forEach(b=>{
    const key = `${a}|${b}`;
    if(a===b || (EXCLUDE.has(b) && !ALWAYS.has(key))) return;
    const d=L.h2h[key]; if(!d) return;
    const g=d.w+d.l; if(g<MIN && !ALWAYS.has(key)) return;
    pairs.push({a, b, w:d.w, l:d.l, g, wp:d.w/g, pf:d.pf/g, pa:d.pa/g});
  }));
  let rows;
  const FAV = new Set(["12483028|27058254"]);   // tie-break nudge: Pachi owns Hector ranks above equal 9-4 ties
  const fav = p => FAV.has(`${p.a}|${p.b}`) ? 1 : 0;
  if(wowView==="total"){
    rows = pairs.slice().sort((x,y)=>(y.wp-x.wp)||(y.g-x.g)||(fav(y)-fav(x))||((y.pf-y.pa)-(x.pf-x.pa))).slice(0,15);
  } else {
    // best single matchup per current owner (by win%)
    const best={};
    pairs.forEach(p=>{ if(!best[p.a] || p.wp>best[p.a].wp || (p.wp===best[p.a].wp && p.g>best[p.a].g)) best[p.a]=p; });
    rows = Object.values(best).sort((x,y)=>(y.wp-x.wp)||(y.g-x.g));
  }
  const row = (p,i)=>`<tr>
    <td class="mono" style="color:var(--muted2)">${i+1}</td>
    <td><div class="team-cell" onclick="location.hash='#/manager/${p.a}'">${logo(LB.find(x=>x.userId===p.a)?.photo||LB.find(x=>x.userId===p.a)?.logo,uidName(p.a),34)}<span class="tn">${esc(uidName(p.a))}</span></div></td>
    <td style="color:var(--muted)">owns</td>
    <td><div class="team-cell" onclick="location.hash='#/manager/${p.b}'">${logo(LB.find(x=>x.userId===p.b)?.photo||LB.find(x=>x.userId===p.b)?.logo,uidName(p.b),34)}<span class="tn">${esc(uidName(p.b))}</span></div></td>
    <td class="num">${p.w}-${p.l}</td>
    <td class="num" style="color:var(--green);font-weight:800">${(p.wp*100).toFixed(0)}%</td>
    <td class="num">${p.pf.toFixed(1)}–${p.pa.toFixed(1)}</td>
    <td><span class="link" onclick="showSeries('${p.a}','${p.b}')">games ›</span></td>
  </tr>`;
  return `<div class="section-t">Who Owns Who?</div>
    <p class="sub" style="margin-top:-4px">Most dominant matchups among the 12 current owners, ranked by win% (minimum ${MIN} games). Inactive past owners excluded.</p>
    <div class="toolbar">
      <button class="btn ${wowView==='total'?'active':''}" onclick="setWow('total')">Ownership 🫃</button>
      <button class="btn ${wowView==='byManager'?'active':''}" onclick="setWow('byManager')">By Manager</button>
    </div>
    <div class="tbl-wrap"><table><thead><tr>
      <th>#</th><th>Owner</th><th></th><th>Victim</th><th class="num">Record</th><th class="num">Win %</th><th class="num">Avg PF–PA</th><th></th>
    </tr></thead><tbody>${rows.map(row).join("")}</tbody></table></div>`;
}

/* series modal */
window.showSeries = (a,b)=>{
  const d = L.h2h[`${a}|${b}`]; if(!d) return;
  const g=d.w+d.l;
  const body = `
    <div style="display:flex;align-items:center;gap:14px;margin-bottom:6px">
      ${logo(LB.find(x=>x.userId===a)?.logo,uidName(a),44)}
      <div style="flex:1"><div class="serif" style="font-weight:700;font-size:19px">${esc(fullName(a))} vs ${esc(fullName(b))}</div>
        <div style="color:var(--muted)">${d.w}-${d.l} all-time · ${g?(100*d.w/g).toFixed(0):0}% · avg ${(d.pf/g).toFixed(1)}–${(d.pa/g).toFixed(1)}</div></div>
      ${logo(LB.find(x=>x.userId===b)?.logo,uidName(b),44)}
    </div>
    <div class="tbl-wrap" style="max-height:52vh;overflow:auto"><table><thead><tr><th>Year</th><th>Wk</th><th class="num">${esc(fullName(a).split(' ').slice(-1)[0])}</th><th class="num">${esc(fullName(b).split(' ').slice(-1)[0])}</th><th>Result</th></tr></thead><tbody>
    ${d.games.map(gm=>`<tr>
      <td><span class="link" onclick="closeModal();location.hash='#/season/${gm.year}'">${gm.year}</span></td>
      <td>${gm.week||''}${pmark(gm.kind)}</td>
      <td class="num">${gm.pf.toFixed(1)}</td><td class="num">${gm.pa.toFixed(1)}</td>
      <td style="font-weight:800;color:${gm.result==='W'?'var(--green)':gm.result==='L'?'var(--red)':'var(--muted)'}">${gm.result}</td>
    </tr>`).join("")}
    </tbody></table></div>`;
  openModal(body);
};

/* ============ SEASONS ============ */
function seasons(){
  return `<h1 class="page">Seasons</h1><p class="sub">Click to see standings, playoff brackets, week-by-week results and drafts for all ${YEARS.length} seasons.</p>
    <div class="season-grid">
    ${YEARS.slice().reverse().map(y=>{const c=L.seasons[y].champion||{live:true};return `
      <div class="season-card" onclick="location.hash='#/season/${y}'">
        <div class="sc-year">${y}</div>
        <div class="sc-champ">
          ${c.live?`<div class="avatar qmark-sm" style="width:44px;height:44px">?</div>`:shine(logo(c.logo,c.teamName,44))}
          <div class="sc-info"><div class="sc-lbl">🏆 Champion</div><div class="sc-name">${c.live?'?':esc(c.manager)}</div><div class="sc-team">${c.live?'Season in progress':esc(c.teamName)}</div></div>
        </div>
      </div>`;}).join("")}
    </div>`;
}

const HEADLINES = {
  2014:"Inaugural Season Controversy!", 2015:"No One Remembers", 2016:"Saldaña the Underdog!",
  2017:"The Greatest Upset", 2018:"Aaaaaaalvin!", 2019:"De Leon Crowned",
  2020:"Vedoya Does it Again!", 2021:"January 2nd: Sunday Bloody Sunday", 2022:"Hector Repeats!",
  2023:"Matt Rules the World", 2024:"Fantasy Defenses Run Wild", 2025:"HOT-DOGS!!!",
};
function season(y){
  const s = L.seasons[y]; if(!s) return `<p>No data for ${y}.</p>`;
  const n = s.teams.length;
  const idx = YEARS.indexOf(+y);
  const prev = idx>0?YEARS[idx-1]:null, next = idx<YEARS.length-1?YEARS[idx+1]:null;
  const nav = `${prev?`<span class="btn" onclick="location.hash='#/season/${prev}'">← ${prev}</span>`:''}
    ${next?`<span class="btn" onclick="location.hash='#/season/${next}'">${next} →</span>`:''}`;
  const npHeadline = HEADLINES[y] || (s.champion ? `${s.champion.manager} Crowned ${y} Champion` : `${y} Season`);
  const npBody = esc(s.recap||'').split(/\n+/).filter(Boolean).map(p=>`<p>${p}</p>`).join('');
  const recapHtml = s.recap?`<div class="section-t">Season Recap</div>
    <div class="newspaper">
      <div class="np-masthead">
        <div class="np-rule"></div>
        <div class="np-title">The ASFM Times</div>
        <div class="np-sub"><span>Est. 2014</span><span>Monterrey · ${y} Season</span><span>Price: 72 Hot-Dogs</span></div>
        <div class="np-rule thick"></div>
      </div>
      <h2 class="np-headline">${esc(npHeadline)}</h2>
      <div class="np-byline"><img src="fabiano.png" alt="Michael Fabiano"><span>By <b>Michael Fabiano</b> · Senior Fantasy Insider</span></div>
      <div class="np-body">${npBody}</div>
    </div>`:'';
  if(s.partial){
    if(s.third){
      const ppod=(t,cls,medal)=> t?`<div class="pod ${cls}">${shine(logo(t.logo,t.teamName,50))}
          <div class="pod-name">${esc(t.manager)}</div>${t.teamName&&t.teamName!=='—'?`<div class="pod-team">${esc(t.teamName)}</div>`:'<div class="pod-team">&nbsp;</div>'}
          <div class="pod-block"><span class="pod-place">${medal}</span></div></div>`:'';
      return `<div class="back" onclick="location.hash='#/seasons'">← All seasons</div>
        <div class="season-banner">
          <div style="display:flex;flex-direction:column;gap:12px">
            <div class="yr-big serif">${y}</div>
            <div style="display:flex;gap:6px">${nav}</div>
          </div>
          <div style="flex:1;min-width:280px">
            <div class="podium">${ppod(s.runnerUp,'p2','2ND')}${ppod(s.champion,'p1','1ST')}${ppod(s.third,'p3','3RD')}</div>
          </div>
        </div>
        <div class="panel" style="padding:16px 20px">
          <p class="sub" style="margin:0">Detailed data for this season wasn't available from NFL.com — the podium was provided from league memory.</p>
        </div>
        ${recapHtml}`;
    }
    return `<div class="back" onclick="location.hash='#/seasons'">← All seasons</div>
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-bottom:14px">
        <h1 class="page" style="margin:0">${y} Season</h1><div style="flex:1"></div>${nav}</div>
      <div class="panel" style="padding:22px">
        <p class="sub" style="margin:0 0 18px">Detailed data for this season wasn't available from NFL.com. Champion and runner-up were provided from league memory.</p>
        <div style="display:flex;gap:16px;flex-wrap:wrap">
          <div class="hero" style="flex:1;min-width:260px;margin:0;padding:22px">
            <div style="text-align:center;width:100%">
              <div class="crown">🏆 Champion</div>
              <div style="display:flex;justify-content:center;margin:10px 0">${logo(s.champion.logo,s.champion.teamName,72)}</div>
              <div style="font-size:22px;font-weight:900">${esc(s.champion.manager)}</div>
              <div style="color:var(--muted)">${esc(s.champion.teamName)}</div>
            </div>
          </div>
          ${s.runnerUp?`<div class="panel" style="flex:1;min-width:260px;padding:22px;text-align:center">
              <div class="section-t" style="margin:0 0 10px;justify-content:center">🥈 Runner-up</div>
              <div style="display:flex;justify-content:center;margin:10px 0">${logo(s.runnerUp.logo,s.runnerUp.teamName,60)}</div>
              <div style="font-size:19px;font-weight:800">${esc(s.runnerUp.manager)}</div>
              <div style="color:var(--muted)">${esc(s.runnerUp.teamName)}</div>
            </div>`:''}
        </div>
      </div>
      ${recapHtml}`;
  }
  if(s.inProgress) return liveSeason(y, nav);
  if(brkYear !== String(y)){ brkView = "Championship"; brkYear = String(y); }
  if(standYear !== String(y)){ standView = "final"; standYear = String(y); }
  const pod = (t,place,cls,medal)=> t?`<div class="pod ${cls}">
      ${shine(logo(t.logo,t.teamName,46))}
      <div class="pod-name">${esc(t.manager)}</div>
      <div class="pod-team">${esc(t.teamName)}</div>
      <div class="pod-block"><span class="pod-place">${medal}</span></div>
    </div>`:'';
  return `
  <div class="back" onclick="location.hash='#/seasons'">← All seasons</div>
  <div class="season-banner">
    <div style="display:flex;flex-direction:column;gap:12px">
      <div class="yr-big serif">${y}</div>
      <div style="display:flex;gap:6px">
        ${prev?`<span class="btn" onclick="location.hash='#/season/${prev}'">← ${prev}</span>`:''}
        ${next?`<span class="btn" onclick="location.hash='#/season/${next}'">${next} →</span>`:''}
      </div>
    </div>
    <div style="flex:1;min-width:280px">
      <div class="podium">
        ${pod(s.runnerUp,'2nd','p2','2ND')}
        ${pod(s.champion,'1st','p1','1ST')}
        ${pod(s.teams[2],'3rd','p3','3RD')}
      </div>
      <div class="chips" style="justify-content:center;margin-top:14px">
        <span class="pill red">🔻 Last place: ${esc(s.lastPlace.manager)}</span>
        <span class="link" onclick="location.hash='#/draft/${y}'">Draft board ›</span>
        <span class="link" onclick="location.hash='#/drafts';setSteal('${y}')">Draft steals ›</span>
      </div>
    </div>
  </div>

  <div class="section-t">Standings</div>
  <div class="brk-toggle">
    <button class="${standView==='final'?'active':''}" onclick="setStand('final')">Final Standings</button>
    <button class="${standView==='regular'?'active':''}" onclick="setStand('regular')">Regular Season</button>
  </div>
  ${standings(y)}

  <div class="section-t">Playoffs</div>
  <div class="brk-toggle">
    <button class="${brkView==='Championship'?'active':''}" onclick="setBrk('Championship')">Championship</button>
    <button class="${brkView==='Consolation'?'active':''}" onclick="setBrk('Consolation')">Consolation</button>
  </div>
  ${bracket(y)}

  ${weekly(y)}

  ${recapHtml}
  ${+y===2022?`
  <div class="section-t" style="color:var(--red)">The Punishment</div>
  <div class="punishment">
    <div class="redframe"><img src="wings.jpg" alt="The Punishment"></div>
    <div class="redframe"><video src="wings.mp4" autoplay loop muted playsinline></video></div>
  </div>`:''}
  ${+y===2023?`
  <div class="section-t" style="color:var(--red)">The Punishment</div>
  <div class="punishment three">
    <div class="redframe"><img src="pancakes1.jpg" alt="The Punishment"></div>
    <div class="redframe"><img src="pancakes2.jpg" alt="The Punishment"></div>
    <div class="redframe full"><img src="pancakes3.jpg" alt="The Punishment"></div>
  </div>`:''}
  ${+y===2024?`
  <div class="section-t" style="color:var(--red)">The Punishment</div>
  <div class="punishment">
    <div class="redframe"><img src="miles.jpg" alt="The Punishment"></div>
    <div class="redframe"><video src="miles.mp4" autoplay loop muted playsinline></video></div>
  </div>`:''}
  ${+y===2025?`
  <div class="section-t" style="color:var(--red)">The Punishment</div>
  <div class="punishment stacked">
    <div class="redframe"><video src="hotdog.mp4" autoplay loop muted playsinline></video></div>
    <div class="redframe"><img src="hotdog.png" alt="The Punishment"></div>
  </div>`:''}
  `;
}

/* a season still in progress: current standings + weekly results, no podium/bracket yet */
function liveSeason(y, nav){
  const s = L.seasons[y];
  return `<div class="back" onclick="location.hash='#/seasons'">← All seasons</div>
  <div class="season-banner">
    <div style="display:flex;flex-direction:column;gap:12px">
      <div class="yr-big serif">${y}</div>
      <div style="display:flex;gap:6px">${nav}</div>
    </div>
    <div style="flex:1;min-width:280px">
      <div class="crown">🟢 Season in progress</div>
      <p class="sub" style="margin:6px 0 12px">Played on Sleeper. Standings and results through Week ${s.throughWeek}; playoffs, podium and final finishes are added once the season ends.</p>
      <div class="chips">
        <span class="link" onclick="location.hash='#/draft/${y}'">Draft board ›</span>
        <span class="link" onclick="location.hash='#/trades'">Trades ›</span>
      </div>
    </div>
  </div>
  <div class="section-t">Current Standings</div>
  ${standings(y)}
  ${weekly(y)}`;
}

/* Final vs Regular-Season standings toggle */
let standView = "final", standYear = null;
window.setStand = v => { standView = v; render({keepScroll:true}); };
function standings(y){
  const s = L.seasons[y]; const n = s.teams.length;
  const cell = t => `<td><div class="team-cell" title="View end-of-season roster" onclick="showRoster('${y}','${t.teamId}')">${logo(t.logo,t.teamName,30)}<div><div class="tn">${esc(t.teamName)}</div><div class="mn">${esc(t.manager)}</div></div></div></td>`;
  if(standView==='regular' || s.inProgress){
    const teams = s.teams.slice().sort((a,b)=>(a.regRank||99)-(b.regRank||99));
    return `<p class="sub" style="margin-top:-4px">${s.inProgress?`Regular-season standings through Week ${s.throughWeek}. Click a team for its current roster.`:'Where teams finished the regular season, before the playoffs.'}</p>
      <div class="tbl-wrap"><table><thead><tr><th>Seed</th><th>Team</th><th class="num">W-L</th><th class="num">PF</th><th class="num">PA</th>${s.inProgress?'':'<th class="num">Final</th>'}</tr></thead><tbody>
      ${teams.map(t=>`<tr><td>${rankBadge(t.regRank||0,n)}</td>${cell(t)}
        <td class="num">${recStr(t)}</td><td class="num">${t.pf.toFixed(1)}</td><td class="num">${t.pa.toFixed(1)}</td>
        ${s.inProgress?'':`<td class="num" style="color:var(--muted)">#${t.rank}</td>`}</tr>`).join("")}
      </tbody></table></div>`;
  }
  return `<p class="sub" style="margin-top:-4px">Final placement after the playoffs.</p>
    <div class="tbl-wrap"><table><thead><tr><th>Finish</th><th>Team</th><th class="num">Reg. W-L</th><th class="num">PF</th><th class="num">PA</th><th class="num">Reg. seed</th></tr></thead><tbody>
    ${s.teams.map(t=>`<tr><td>${rankBadge(t.rank,n)}</td>${cell(t)}
      <td class="num">${recStr(t)}</td><td class="num">${t.pf.toFixed(1)}</td><td class="num">${t.pa.toFixed(1)}</td>
      <td class="num" style="color:var(--muted)">${t.regRank??''}</td></tr>`).join("")}
    </tbody></table></div>`;
}

/* real, connected playoff bracket with championship / consolation toggle */
let brkView = "Championship", brkYear = null;
window.setBrk = v => { brkView = v; render({keepScroll:true}); };
function bracket(y){
  const all = (L.brackets[y]||[]).filter(g=>g.bracket===brkView && g.t1 && g.t2 && g.p1!=null);
  if(!all.length) return `<p class="sub">No ${brkView.toLowerCase()} bracket data recorded for ${y}.</p>`;
  const won = (g,t)=> g.winnerUid ? g.winnerUid===t.userId : false;
  const side = (t,p,seed,win)=>`<div class="side ${win?'win':''}">
     <span class="seed">${seed?('#'+seed):''}</span>${logo(t.logo,t.teamName,22)}
     <span class="gnm">${esc(t.manager)}</span><span class="gp">${p!=null?p.toFixed(1):''}</span></div>`;
  const isFinal = g => g.roundLabel==='Fantasy Super Bowl' || g.roundLabel==='Championship';
  const isLoserBowl = g => /11th Place/.test(g.roundLabel||'');
  const gameHtml = g=>`<div class="game ${isFinal(g)?'champ':''} ${isLoserBowl(g)?'loserbowl':''}" ${g.matchupId?`onclick="showMatchup('${y}','${g.matchupId}')" style="cursor:pointer"`:''}>
     ${side(g.t1,g.p1,g.s1,won(g,g.t1))}${side(g.t2,g.p2,g.s2,won(g,g.t2))}</div>`;
  const col = (label,games,i,n)=>{
    const lbl = label==='The Loser Bowl' ? 'The Loser Bowl<br><span class="flush loserbig">🚽</span>' : esc(label);
    return `<div class="round-col ${i<n-1?'has-conn':''} ${i>0?'recv':''}">
     <div class="rlbl">${lbl}</div>${games.map(gameHtml).join("")}</div>`;};

  if(brkView==='Championship'){
    // final game is labelled "Fantasy Super Bowl" (recent years) or "Championship" (older years)
    const colDefs=[
      {l:'Quarterfinal', m:g=>g.roundLabel==='Quarterfinal'},
      {l:'Semifinal',    m:g=>g.roundLabel==='Semifinal'},
      {l:'Championship', m:isFinal},
    ];
    const cols=colDefs.map(c=>({l:c.l, games:all.filter(c.m)})).filter(c=>c.games.length);
    const tree=`<div class="bracket">${cols.map((c,i)=>col(c.l,c.games,i,cols.length)).join("")}</div>`;
    const place=all.filter(g=>/Place Game/.test(g.roundLabel||"")).sort((a,b)=>parseInt(a.roundLabel)-parseInt(b.roundLabel));
    const placeHtml = place.length?`<div class="section-t" style="margin-top:22px">Placement Games</div>
      <div class="placement">${place.map(g=>`<div class="place-card"><div class="ph">${esc(g.roundLabel)}</div>${gameHtml(g)}</div>`).join("")}</div>`:'';
    return tree+placeHtml;
  }
  // consolation: feature the 11th-place game as "The Loser Bowl"
  const loserBowl = all.filter(isLoserBowl);
  if(loserBowl.length){
    const semis = all.filter(g=>!(g.roundLabel||'').trim());   // unlabeled bracket games (losers feed the Loser Bowl)
    const others = all.filter(g=>/Place Game/.test(g.roundLabel||'') && !isLoserBowl(g))
                      .sort((a,b)=>parseInt(a.roundLabel)-parseInt(b.roundLabel));
    const byR={}; semis.forEach(g=>{(byR[g.round]=byR[g.round]||[]).push(g);});
    const rs=Object.keys(byR).map(Number).sort((a,b)=>a-b);
    const cols = rs.map(r=>({l: rs.length===1?'Consolation Semifinals':('Consolation Round '+r), games:byR[r]}));
    cols.push({l:'The Loser Bowl', games:loserBowl});
    const tree = `<div class="bracket">${cols.map((c,i)=>col(c.l,c.games,i,cols.length)).join("")}</div>`;
    const placeHtml = others.length?`<div class="section-t" style="margin-top:22px">Other Placement Games</div>
      <div class="placement">${others.map(g=>`<div class="place-card"><div class="ph">${esc(g.roundLabel)}</div>${gameHtml(g)}</div>`).join("")}</div>`:'';
    return `<p class="sub" style="margin-top:-6px">The <b>Loser Bowl</b> is the 11th-place game — the losers of both consolation semifinals meet to decide who finishes dead last.</p><div class="consolation">${tree}${placeHtml}</div>`;
  }
  // fallback: columns by round number
  const byR={}; all.forEach(g=>{(byR[g.round]=byR[g.round]||[]).push(g);});
  const rs=Object.keys(byR).map(Number).sort((a,b)=>a-b);
  return `<div class="bracket">${rs.map((r,i)=>col(byR[r][0].roundLabel||('Round '+r), byR[r], i, rs.length)).join("")}</div>`;
}

/* week-by-week regular-season matchups */
let weekSel = null, weekYear = null;
window.setWeek = w => { weekSel = w; render({keepScroll:true}); };
function weekly(y){
  const wk = (L.seasons[y]||{}).weeks || {};
  const weeks = Object.keys(wk).map(Number).sort((a,b)=>a-b);
  if(!weeks.length) return "";
  if(weekYear !== String(y)){ weekSel = weeks[0]; weekYear = String(y); }
  if(!weeks.includes(weekSel)) weekSel = weeks[0];
  const games = wk[weekSel] || [];
  const side = (t,p,win)=>`<div class="wg-side ${win?'win':''}">${logo(t.logo,t.teamName,26)}
     <span class="wg-n">${esc(t.manager)} <span class="wg-t">${esc(t.teamName)}</span></span>
     <span class="wg-p">${p!=null?p.toFixed(1):''}</span></div>`;
  return `<div class="section-t" id="weekly">Week-by-Week</div>
    <div class="week-tabs">${weeks.map(w=>`<button class="${w===weekSel?'active':''}" onclick="setWeek(${w})">${w}</button>`).join("")}</div>
    <div class="week-games">
      ${games.map(g=>{const w1=g.p1>=g.p2;return `<div class="wk-game"${g.matchupId?` onclick="showMatchup('${y}','${g.matchupId}')" style="cursor:pointer"`:''}>${side(g.t1,g.p1,w1)}${side(g.t2,g.p2,!w1&&g.p2>g.p1)}</div>`;}).join("")}
    </div>`;
}

/* ============ RECORDS ============ */
function records(){
  const R = L.records;
  const gcard=(title,ic,items)=>`<div class="panel rec-card"><h3><span class="ic">${ic}</span>${title}</h3><div class="rec-list">${items}</div></div>`;
  const teamLine = (t)=>`${logo(t.logo,t.teamName,30)}<div class="ri-main"><div class="ri-t">${esc(t.teamName)}</div><div class="ri-s">${esc(t.manager)}</div></div>`;
  const wkItems = (arr)=>arr.map((r,i)=>`<div class="rec-item"><div class="idx">${i+1}</div>${teamLine(r.team)}
     <div class="ri-v">${r.pts.toFixed(1)}<br><small>${r.year} wk${r.week||'?'}${pmark(r.kind)}</small></div></div>`).join("");
  const gameItems = (arr,val)=>arr.map((g,i)=>`<div class="rec-item"><div class="idx">${i+1}</div>
     ${logo(g.winnerT.logo,g.winnerT.teamName,30)}
     <div class="ri-main"><div class="ri-t">${esc(g.winnerT.manager)} def. ${esc(g.loserT.manager)}</div>
       <div class="ri-s">${g.wScore.toFixed(1)}–${g.lScore.toFixed(1)} · ${g.year} wk${g.week||'?'}${pmark(g.kind)}</div></div>
     <div class="ri-v">${val(g)}</div></div>`).join("");
  const playerItems = (arr)=>arr.map((p,i)=>`<div class="rec-item"><div class="idx">${i+1}</div>
     ${logo(p.team.logo,p.team.teamName,30)}
     <div class="ri-main"><div class="ri-t">${esc(p.player)} <span class="pos ${p.pos}">${esc(p.pos)}</span></div>
       <div class="ri-s">${esc(p.team.manager)} · ${p.year} wk${p.week||'?'}</div></div>
     <div class="ri-v">${p.pts.toFixed(1)}</div></div>`).join("");
  const seasonItems = (arr,val)=>arr.map((s,i)=>`<div class="rec-item"><div class="idx">${i+1}</div>
     ${logo(s.logo,s.teamName,30)}
     <div class="ri-main"><div class="ri-t">${esc(s.teamName)} <span class="ri-s">(${s.year})</span></div>
       <div class="ri-s">${esc(s.manager)} · ${s.wins}-${s.losses}</div></div>
     <div class="ri-v">${val(s)}</div></div>`).join("");
  return `<h1 class="page">The Record Book</h1><p class="sub">All-time extremes across ${YEARS[0]}–${YEARS[YEARS.length-1]} (regular season + playoffs).</p>
    <div class="rec-grid">
      ${gcard("Best regular-season records","🏅",seasonItems(R.bestSeasonRec,s=>`${s.wins}-${s.losses} <span style="font-style:italic;font-weight:400;color:var(--muted);font-size:12px">${(s.winPct*100).toFixed(0)}%</span>`))}
      ${gcard("Highest single week","🔥",wkItems(R.highestWeek))}
      ${gcard("Best single-player games","⭐",playerItems(R.topPlayerGames))}
      ${gcard("Closest games","😰",gameItems(R.nailbiters,g=>`${g.margin.toFixed(2)}`))}
      ${gcard("Highest-scoring seasons","📈",seasonItems(R.bestSeasonPF,s=>`${(Math.floor(s.pf*10)/10).toFixed(1)}<br><small>PF</small>`))}
      ${gcard("Most points in a loss","💔",wkItems(R.mostInLoss))}
      ${gcard("Lowest single week","🥶",wkItems(R.lowestWeek))}
      ${gcard("Biggest blowouts","💥",gameItems(R.blowouts,g=>`+${g.margin.toFixed(1)}`))}
      ${gcard("Highest-scoring games","🎢",gameItems(R.highestScoring,g=>`${g.total.toFixed(0)}<br><small>total</small>`))}
    </div>`;
}

/* ============ DRAFT STEALS (rendered inside the Drafts page) ============ */
let stealView = "all";
function stealsSection(){
  const rows = stealView==="all" ? L.steals.allTime : (L.steals.byYear[stealView]||[]);
  const stealYears = Object.keys(L.steals.byYear).map(Number).sort((a,b)=>b-a);
  const opts = `<option value="all"${stealView==='all'?' selected':''}>All-Time</option>` +
    stealYears.map(y=>`<option value="${y}"${stealView==String(y)?' selected':''}>${y}</option>`).join("");
  return `<h2 id="steals" style="font-size:26px;font-weight:800;letter-spacing:-.3px;margin:6px 0 6px">Draft Steals — Value Over Draft Expectation</h2>
    <p class="sub" style="margin-top:-4px">The best value picks in league history, ranked by <b>VODE</b>: a player's started points minus what his draft slot is <i>expected</i> to return.
    The expectation is built from this league's own history — for any pick, we take the 40 players of the same position drafted closest to that slot across all seasons and average their started points. Bench weeks don't count toward a player's total.
    All point totals are <b>adjusted to a common 1&#8209;PPR scale</b> (2017 &amp; 2023 were half&#8209;PPR, 2016 was standard) so pass&#8209;catchers from different eras compare fairly.</p>
    <div class="toolbar"><span class="lbl">Show</span>
      <select class="sel" onchange="setSteal(this.value)">${opts}</select></div>
    <div class="tbl-wrap"><table><thead><tr>
      <th>#</th><th>Player</th><th class="num">Drafted</th><th class="num">Finished</th><th class="num">Started Pts</th><th class="num">Exp. Pts</th><th class="num">VODE</th><th>Drafted by</th>${stealView==='all'?'<th class="num">Year</th>':''}
    </tr></thead><tbody>
    ${rows.map((s,i)=>`<tr>
      <td class="mono" style="color:var(--muted2)">${i+1}</td>
      <td><b>${esc(s.playerName)}</b> <span class="pos ${s.pos}">${esc(s.pos)}</span></td>
      <td class="num">pick ${s.pick}</td>
      <td class="num">#${s.prodRank}</td>
      <td class="num">${s.pts.toFixed(0)}</td>
      <td class="num" style="color:var(--muted)">${s.exp.toFixed(0)}</td>
      <td class="num"><span class="steal-badge">+${s.vode.toFixed(0)}</span></td>
      <td><div class="team-cell" onclick="location.hash='#/manager/${team2uidFromLogo(s)}'">${logo(s.logo,s.manager,24)}<span class="tn">${esc(s.manager)}</span></div></td>
      ${stealView==='all'?`<td class="num"><span class="link" onclick="location.hash='#/season/${s.year}'">${s.year}</span></td>`:''}
    </tr>`).join("")}
    </tbody></table></div>`;
}
window.setSteal = v => { stealView = v; render({keepScroll:true}); const el=document.getElementById('steals'); if(el&&el.scrollIntoView) el.scrollIntoView({block:'start'}); };
// steals rows don't carry userId; resolve manager->uid for the profile link
function team2uidFromLogo(s){ const e=LB.find(x=>x.name===s.manager); return e?e.userId:''; }

/* ============ DRAFTS ============ */
function drafts(){
  return `<h1 class="page">Draft History</h1>
    ${stealsSection()}
    <div class="section-t">Draft Boards by Season</div>
    <div class="grid-cards">
    ${YEARS.slice().reverse().map(y=>`<div class="mcard" onclick="location.hash='#/draft/${y}'" style="justify-content:center;text-align:center">
      <div><div class="mn">${y}</div><div class="ms">${(L.draftBoards[y]||[]).length} picks</div></div></div>`).join("")}
    </div>`;
}
function draft(y){
  const board = L.draftBoards[y]||[];
  const rounds = {}; board.forEach(p=>{(rounds[p.round]=rounds[p.round]||[]).push(p);});
  const rk = Object.keys(rounds).map(Number).sort((a,b)=>a-b);
  return `<div class="back" onclick="location.hash='#/drafts'">← All drafts</div>
    <h1 class="page">${y} Draft</h1><p class="sub">${board.length} picks over ${rk.length} rounds.</p>
    ${rk.map(r=>`<div class="section-t">Round ${r}</div>
      <div class="draft-grid">
        ${rounds[r].sort((a,b)=>a.pick-b.pick).map(p=>`<div class="dp">
          <div class="pk">${p.pick}. ${p.pos?`<span class="pos ${p.pos}">${esc(p.pos)}</span>`:''}</div>
          <div class="pl">${esc(p.playerName)}</div>
          <div class="pm">${logo(p.logo,p.teamName,16)}${esc(p.manager)}</div>
        </div>`).join("")}
      </div>`).join("")}`;
}

/* ============ TRADES ============ */
const LAST_TRADE_YEAR = String(Math.max(...(L.trades||[{year:YEARS[YEARS.length-1]}]).map(t=>t.year)));
let tradeFilter = {year:LAST_TRADE_YEAR, owner:"all"};   // trades shown one season at a time
function trades(){
  const all = (L.trades||[]).slice().reverse();   // most recent first
  // owners involved in any trade (by manager display name)
  const owners = new Set();
  all.forEach(t=>t.legs.forEach(l=>{owners.add(l.to.manager); owners.add(l.from.manager);}));
  const ownerList = [...owners].filter(o=>o && o!=='?').sort();
  const filtered = all.filter(t=>{
    if(tradeFilter.year!=="all" && String(t.year)!==tradeFilter.year) return false;
    if(tradeFilter.owner!=="all"){
      const involved = t.legs.some(l=>l.to.manager===tradeFilter.owner||l.from.manager===tradeFilter.owner);
      if(!involved) return false;
    }
    return true;
  });
  const tradeYears = [...new Set(all.map(t=>t.year))].sort((a,b)=>b-a);   // seasons that actually have trades
  const yOpts = tradeYears.map(y=>`<option value="${y}"${tradeFilter.year==String(y)?' selected':''}>${y}</option>`).join("");
  const oOpts = `<option value="all">All owners</option>`+ownerList.map(o=>`<option value="${esc(o)}"${tradeFilter.owner===o?' selected':''}>${esc(o)}</option>`).join("");
  const items = filtered.map(t=>`
    <div class="trade">
      <div class="th"><span>${t.date?new Date(t.date).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):t.year}${t.week?` · Week ${t.week}`:''}</span>
        <span class="link" onclick="location.hash='#/season/${t.year}'">${t.year} season ›</span></div>
      <div class="trade-legs">
        ${t.legs.map(leg=>{const dropped = leg.to.manager==='?';return `<div class="leg${dropped?' dropped':''}">
          <div class="lto">${dropped?`<span class="drop-x">✕</span><span style="color:var(--red)">Dropped</span>`:`${logo(leg.to.logo,leg.to.teamName,24)}${esc(leg.to.manager)} receives`}</div>
          ${leg.items.map(it=>`<div class="itm"><span class="ar">${dropped?'✕':'＋'}</span>${it.type==='player'?`${esc(it.name)} ${it.pos?`<span class="pos ${it.pos}">${esc(it.pos)}</span>`:''}`:esc(it.desc||it.type)}</div>`).join("")}
        </div>`;}).join("")}
      </div>
    </div>`).join("");
  return `<h1 class="page">Trade History</h1>
    <p class="sub">Trades are shown one season at a time, most recent first.</p>
    <div class="toolbar">
      <span class="lbl">Season</span><select class="sel" onchange="setTradeFilter('year',this.value)">${yOpts}</select>
      <span class="lbl">Owner</span><select class="sel" onchange="setTradeFilter('owner',this.value)">${oOpts}</select>
      ${tradeFilter.owner!=='all'?`<span class="btn" onclick="setTradeFilter('owner','all')">Clear owner</span>`:''}
      <span style="color:var(--muted2);font-size:12px;margin-left:auto">${filtered.length} shown</span>
    </div>
    <div class="panel">${items||'<div style="padding:20px;color:var(--muted)">No trades match these filters.</div>'}</div>`;
}
window.setTradeFilter = (k,v)=>{ tradeFilter[k]=v; render({keepScroll:true}); };

/* ============ MISTAKES (most lopsided trades) ============ */
function mistakes(){
  const list = L.mistakes || [];
  const uidOf = mgr => (LB.find(x=>x.name===mgr)||{}).userId || '';
  const sideBlock = (s,kind)=>`<div class="mk-side ${kind}">
      <div class="mk-head">${logo(s.logo,s.manager,30)}<div>
        <div class="mk-mgr" onclick="location.hash='#/manager/${uidOf(s.manager)}'">${esc(s.manager)}</div>
        <div class="mk-tag">${kind==='win'?'came away with':'gave it up for'}</div></div>
        <div class="mk-pw"><span>${s.total.toFixed(0)}</span><small>pts after</small></div>
      </div>
      <div class="mk-players">${s.players.map(p=>`<div class="mk-pl"><span>${esc(p.name)} <span class="pos ${p.pos}">${esc(p.pos)}</span></span><b>${p.pts.toFixed(0)}</b></div>`).join("")}</div>
    </div>`;
  const card = m=>`<div class="panel mk-card">
      <div class="mk-top">
        <span>${m.date?new Date(m.date).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'}):m.year} · Week ${m.week}</span>
        <span class="mk-diff">+${m.diffTotal.toFixed(0)} pts</span>
      </div>
      <div class="mk-body">
        ${sideBlock(m.winner,'win')}
        <div class="mk-vs">beat</div>
        ${sideBlock(m.loser,'lose')}
      </div>
    </div>`;
  return `<h1 class="page">Mistakes</h1>
    <p class="sub">The most lopsided player-for-player trades in league history, ranked by the total points the two sides' players produced after the deal.<br>
    <b>Injury Filter</b>: If a player involved in a trade had 3 or more consecutive games with a '0', this is marked as an <b>injury flag</b> in the data and the trade was excluded from this page.</p>
    ${list.map(card).join("") || '<div class="panel" style="padding:20px;color:var(--muted)">No qualifying trades.</div>'}`;
}

/* ---- Finish-by-Season heatmap (shown on the Leaderboard page) ---- */
function finColor(r,n){
  if(r===1) return {bg:'var(--gold)',c:'#0b0e13'};                       // champion
  if(r>=2&&r<=8)  return {bg:'rgba(61,220,132,0.345)',c:'var(--text)'};  // flat green (a solid finish)
  if(r>=9&&r<=11) return {bg:'rgba(229,72,77,0.45)',c:'var(--text)'};    // flat red
  return {bg:'rgba(229,72,77,0.80)',c:'var(--text)'};                    // last place, deepest red
}
function finishHeat(){
  const cell=(uid,y)=>{const t=fin_for(uid,y); if(!t) return `<td class="self"></td>`;
    const n=L.seasons[y].teams.length,r=t.rank,{bg,c}=finColor(r,n);
    return `<td><div class="cell" style="background:${bg};color:${c}" title="${esc(uidName(uid))} ${y}: #${r}" onclick="location.hash='#/season/${y}'">${r}</div></td>`;};
  return `<div class="section-t">Finish by Season</div>
    <p class="sub" style="margin-top:-6px">Final placement each year. <span style="color:var(--gold)">Gold</span> = champion, green = a solid finish (2nd–8th), reds = the bottom. Click a cell to open that season.</p>
    <div class="matrix-wrap"><table class="matrix"><thead><tr><th style="left:0;z-index:4">Manager</th>${DONE_YEARS.map(y=>`<th>${y}</th>`).join("")}</tr></thead>
    <tbody>${ORDER.map(uid=>`<tr><th>${esc(uidName(uid))}</th>${DONE_YEARS.map(y=>cell(uid,y)).join("")}</tr>`).join("")}</tbody></table></div>`;
}

/* ============ CHARTS ============ */
const REAL_YEARS = YEARS.filter(y=>!L.seasons[y].partial && !isLive(y));
function barChart(rows, grad, fmt){
  const max = Math.max(...rows.map(r=>r.v), 1);
  return `<div class="panel chart-card">${rows.map(r=>`<div class="bar-row">
    ${r.img?logo(r.img,r.name,32):''}
    <div class="bl">${esc(r.name)}</div>
    <div class="bt"><div class="bf grow" data-w="${Math.max(2,100*r.v/max)}%" style="width:0;background:${grad};color:#0b0e13">${fmt(r.v)}</div></div>
  </div>`).join("")}</div>`;
}

/* Finish-trajectory spaghetti chart with a player selector */
let trajSel = [];   // empty = show all
window.setTraj = uid => {
  if(uid==='all'){ trajSel=[]; }
  else { const i=trajSel.indexOf(uid); if(i>=0) trajSel.splice(i,1); else trajSel.push(uid); }
  render({keepScroll:true});
};
function trajectory(){
  const yrs = REAL_YEARS;
  const mgrs = LB.filter(e=>yrs.filter(y=>fin_for(e.userId,y)).length>=5);
  const hue = i=>Math.round(i*360/mgrs.length);
  const shown = mgrs.filter(e=>trajSel.length===0 || trajSel.includes(e.userId));
  const W=800,H=390,padL=46,padR=118,padT=18,padB=30,maxR=12;
  const X=y=>padL+yrs.indexOf(y)/(yrs.length-1)*(W-padL-padR);
  const Y=r=>padT+(r-1)/(maxR-1)*(H-padT-padB);
  let grid='';
  for(let r=1;r<=12;r++){grid+=`<line x1="${padL}" y1="${Y(r).toFixed(1)}" x2="${W-padR}" y2="${Y(r).toFixed(1)}" stroke="#242424"/>`+
    `<text x="${padL-8}" y="${(Y(r)+3).toFixed(1)}" text-anchor="end" fill="#6a6a6a" font-size="9.5">${r===1?'1st':(r===12?'12th':r)}</text>`;}
  const xax=yrs.map(y=>`<text x="${X(y).toFixed(1)}" y="${H-8}" text-anchor="middle" fill="#647082" font-size="10">'${String(y).slice(2)}</text>`).join('');
  let paths='',labels='';
  mgrs.forEach((e,i)=>{
    if(!shown.includes(e)) return;
    const pts=yrs.filter(y=>fin_for(e.userId,y)).map(y=>[X(y),Y(fin_for(e.userId,y).rank)]);
    if(pts.length<2) return;
    const col=`hsl(${hue(i)} 68% 60%)`;
    paths+=`<path d="${pts.map((p,j)=>(j?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ')}" stroke="${col}"><title>${esc(e.name)}</title></path>`;
    const last=pts[pts.length-1];
    labels+=`<text class="tr-lbl" x="${(last[0]+6).toFixed(1)}" y="${(last[1]+3).toFixed(1)}" fill="${col}" font-size="10.5" font-weight="700">${esc(e.name)}</text>`;
  });
  const chips = `<div class="toolbar" style="gap:6px">
    <button class="btn ${trajSel.length===0?'active':''}" onclick="setTraj('all')">All</button>
    ${mgrs.map((e,i)=>`<button class="btn ${trajSel.includes(e.userId)?'active':''}" style="${trajSel.includes(e.userId)?`background:hsl(${hue(i)} 68% 55%);border-color:hsl(${hue(i)} 68% 55%);color:#0b0e13`:''}" onclick="setTraj('${e.userId}')">${esc(e.name)}</button>`).join("")}
  </div>`;
  return `<p class="sub" style="margin-top:-6px">Final placement each season (managers with 5+ seasons). Pick a manager to isolate them, add more to compare, or hover any line. Top = champion, bottom = last.</p>
    ${chips}
    <div class="panel chart-card"><svg class="spaghetti" viewBox="0 0 ${W} ${H}" width="100%">${grid}${paths}${labels}${xax}</svg></div>`;
}

/* Trade Master: net rest-of-season points via trades, per season (diverging) */
function tradeMaster(){
  const rows = L.tradeMaster || [];
  if(!rows.length) return '<div class="panel chart-card"><p class="sub" style="margin:0">No trade data.</p></div>';
  const maxA = Math.max(...rows.map(r=>Math.abs(r.net)),1);
  return `<p class="sub" style="margin-top:-6px">Net fantasy points a manager's trades produced — points gained from players acquired minus points lost from players sent away (rest-of-season each time). Ranked by all-time total; the per-season average is shown beneath.</p>
    <div class="panel chart-card">${rows.map(r=>{
      const pos=r.net>=0, pct=50*Math.abs(r.net)/maxA;
      return `<div class="luck-row"><div class="bl">${esc(r.name)}</div>
        <div class="luck-track"><div class="luck-mid"></div><div class="luck-fill grow ${pos?'pos':'neg'}" data-w="${pct}%" style="width:0"></div></div>
        <div class="luck-val" style="color:${pos?'var(--green)':'var(--red)'}">${pos?'+':''}${Math.round(r.net)}<small>all-time · ${r.perSeason>=0?'+':''}${r.perSeason.toFixed(0)}/season</small></div>
      </div>`;}).join("")}</div>`;
}

/* Weekly high-score crowns */
function crowns(){
  const c={};
  YEARS.forEach(y=>{const wks=L.seasons[y].weeks||{}; Object.values(wks).forEach(games=>{
    let best=null;
    games.forEach(g=>{[[g.t1,g.p1],[g.t2,g.p2]].forEach(([t,p])=>{ if(t&&t.userId&&(best===null||p>best.p)) best={uid:t.userId,name:t.manager,p}; });});
    if(best){ (c[best.uid]||(c[best.uid]={name:best.name,v:0})).v++; }
  });});
  const rows=Object.values(c).sort((a,b)=>b.v-a.v);
  return `<p class="sub" style="margin-top:-6px">How often each manager posted the single highest score of the week.</p>
    ${barChart(rows,'linear-gradient(90deg,var(--gold-dim),var(--gold))',v=>`${v} 👑`)}`;
}

/* Championship droughts (champions + those still chasing) */
const DROUGHT_OVERRIDE = {"12483028": 12};   // Pachi has played since 2014
function droughts(){
  const LAST=Math.max(...DONE_YEARS);
  const set = LB.filter(e=>e.titles>0 || e.yearsList.includes(CUR_YEAR));
  const rows = set.map(e=>{
    const img = e.photo||e.logo;
    if(e.titles>0){ const last=Math.max(...e.titleYears); return {name:e.name, img, v:LAST-last, won:true, last}; }
    const span = DROUGHT_OVERRIDE[e.userId] || (LAST - Math.min(...e.yearsList) + 1);
    return {name:e.name, img, v:span, won:false};
  }).sort((a,b)=>b.v-a.v);
  const max = Math.max(...rows.map(r=>r.v),1);
  const label = r => r.won ? (r.v===0?'reigning 🏆':`${r.v} yr${r.v===1?'':'s'} · last ${r.last}`) : `${r.v} yr${r.v===1?'':'s'} · NEVER`;
  return `<p class="sub" style="margin-top:-6px">Years since each manager's most recent title.</p>
    <div class="panel chart-card">${rows.map(r=>{
      const reigning = r.won && r.v===0;
      const bg = !r.won ? 'linear-gradient(90deg,#7a2a2d,var(--red))' : 'linear-gradient(90deg,#2c2c2c,#5a5a5a)';
      return `<div class="bar-row">
      ${logo(r.img,r.name,32)}
      <div class="bl">${esc(r.name)}</div>
      <div class="bt">${reigning?'':`<div class="bf grow" data-w="${Math.max(2,100*r.v/max)}%" style="width:0;background:${bg}"></div>`}</div>
      <div class="dr-val">${label(r)}</div>
    </div>`;}).join("")}</div>`;
}

/* Average finish — podium for the three most consistent, ranked list below */
function averageFinish(){
  const rows = LB.filter(e=>e.seasons>=3 && e.avgFinish!=null).sort((a,b)=>a.avgFinish-b.avgFinish);
  return `<p class="sub" style="margin-top:-6px">Career average finishing position — lower is better (managers with 3+ seasons).</p>
    <div class="tbl-wrap" style="max-height:none">
      <table><thead><tr><th>#</th><th>Manager</th><th class="num">Avg Finish</th><th class="num">Seasons</th><th class="num">Best</th></tr></thead><tbody>
      ${rows.map((e,i)=>`<tr><td>${rankBadge(i+1,0)}</td>
        <td><div class="team-cell" onclick="location.hash='#/manager/${e.userId}'">${logo(e.photo||e.logo,e.name,46)}<span class="tn">${esc(e.name)}</span></div></td>
        <td class="num">${e.avgFinish.toFixed(2)}</td><td class="num">${e.seasons}</td><td class="num">${e.bestFinish}</td></tr>`).join("")}
      </tbody></table></div>`;
}

function charts(){
  const tp = LB.map(e=>({name:e.name,v:e.pf})).sort((a,b)=>b.v-a.v);
  const avg = LB.map(e=>({name:e.name,v:e.pf/Math.max(1,(e.wins+e.losses+e.draws))})).sort((a,b)=>b.v-a.v);
  return `<h1 class="page">Charts & Trends</h1><p class="sub">Visual history of the league.</p>
    <div class="section-t">Total Points (all-time PF)</div>
    ${barChart(tp,'linear-gradient(90deg,var(--gold-dim),var(--gold))',v=>Math.round(v).toLocaleString())}
    <div class="section-t">Average Finish</div>
    ${averageFinish()}
    <div class="section-t">Weekly Top Scorer Crowns 👑</div>
    ${crowns()}
    <div class="section-t">Average Points per Game</div>
    ${barChart(avg,'linear-gradient(90deg,var(--blue),#7db4ff)',v=>v.toFixed(1))}
    <div class="section-t">Championship Droughts</div>
    ${droughts()}
    <div class="section-t">Best Trade Master</div>
    ${tradeMaster()}`;
}

/* ============ MODAL ============ */
function openModal(html, maxw){
  let m = document.getElementById("modal");
  if(!m){ m=document.createElement("div"); m.id="modal"; document.body.appendChild(m); }
  m.style.cssText="position:fixed;inset:0;z-index:100;background:rgba(0,0,0,.6);backdrop-filter:blur(3px);display:flex;align-items:center;justify-content:center;padding:20px";
  m.innerHTML=`<div class="panel" style="max-width:${maxw||640}px;width:100%;padding:20px;position:relative;max-height:86vh;overflow:auto">
     <div style="position:absolute;right:14px;top:12px;cursor:pointer;color:var(--muted);font-size:20px;font-weight:800" onclick="closeModal()">×</div>${html}</div>`;
  m.onclick=e=>{ if(e.target===m) closeModal(); };
}
window.closeModal = ()=>{ const m=document.getElementById("modal"); if(m) m.remove(); };

/* end-of-season roster popup */
window.showRoster = (y, tid)=>{
  const s = L.seasons[y]; if(!s) return;
  const t = s.teams.find(x=>x.teamId===tid) || {};
  const r = (L.rosters[y]||{})[tid];
  if(!r){ openModal(`<div style="padding:6px">No roster data for this team.</div>`); return; }
  const slotClass = p => ['QB','RB','WR','TE','K','DEF'].includes(p.slot) ? p.slot : 'FLEX';
  const row = p => `<div class="rl-row">
     <span class="pos ${slotClass(p)} rl-slot">${esc(p.slot)}</span>
     <span class="rl-name">${esc(p.name)}<span class="rl-team">${esc(p.nflTeam)}</span></span>
     <span class="rl-pts">${p.pts.toFixed(1)}</span></div>`;
  const startTot = r.starters.reduce((a,p)=>a+p.pts,0);
  const sec = (title, arr) => arr.length ? `<div class="rl-head">${title}</div>${arr.map(row).join("")}` : '';
  openModal(`
    <div class="rl-top">
      ${logo(t.logo,t.teamName,44)}
      <div style="flex:1;min-width:0">
        <div class="rl-team-name">${esc(t.teamName||'')}</div>
        <div class="rl-mgr"><span class="link" onclick="closeModal();location.hash='#/manager/${t.userId}'">${esc(t.manager||'')}</span> · ${y} · ${isLive(y)?'current':'final'} #${t.rank}</div>
      </div>
      <div class="rl-startpts"><span>${startTot.toFixed(1)}</span><small>starter pts</small></div>
    </div>
    ${sec('Starters', r.starters)}
    ${sec('Bench', r.bench)}
    ${sec('IR', r.ir)}`);
};

/* head-to-head matchup lineup popup */
window.showMatchup = (y, mid)=>{
  const lu = (L.matchupLineups||{})[mid]; if(!lu) return;
  const parts = String(mid).split('-');
  const ids = [parts[2], parts[3]].filter(t=>lu[t]);
  if(ids.length < 2){ openModal(`<div style="padding:6px">No lineup data for this matchup.</div>`); return; }
  const slotClass = s => ['QB','RB','WR','TE','K','DEF'].includes(s) ? s : 'FLEX';
  const prow = p => `<div class="rl-row"><span class="pos ${slotClass(p.s)} rl-slot">${esc(p.s)}</span>
     <span class="rl-name">${esc(p.n)}<span class="rl-team">${esc(p.t)}</span></span>
     <span class="rl-pts">${(p.p||0).toFixed(1)}</span></div>`;
  const totOf = tid => (lu[tid].st||[]).reduce((a,p)=>a+(p.p||0),0);
  const t0 = totOf(ids[0]), t1 = totOf(ids[1]);
  const col = (tid, tot, win) => {
    const t = (L.seasons[y].teams.find(x=>x.teamId===tid)) || {};
    const st = lu[tid].st||[], bn = lu[tid].bn||[];
    return `<div class="mu-col ${win?'win':''}">
      <div class="mu-head">${logo(t.logo,t.teamName,32)}<div style="flex:1;min-width:0">
        <div class="mu-team">${esc(t.teamName||'')}</div><div class="mu-mgr">${esc(t.manager||'')}</div></div>
        <div class="mu-tot">${tot.toFixed(1)}</div></div>
      ${st.map(prow).join('')}
      ${bn.length?`<div class="rl-head">Bench</div>${bn.map(prow).join('')}`:''}
    </div>`;
  };
  openModal(`<div class="mu-title">${y} · Week ${parts[1]} Matchup</div>
    <div class="mu-wrap">${col(ids[0],t0,t0>=t1)}${col(ids[1],t1,t1>t0)}</div>`, 820);
};

/* ============ ROUTER ============ */
function render(opts){
  const keepScroll = opts && opts.keepScroll;
  const sy = window.scrollY;
  const h = location.hash || "#/";
  const parts = h.slice(2).split("/");   // strip '#/'
  let active = "#/"+parts[0];
  if(active==="#/") active="#/";
  let html="";
  try{
    switch(parts[0]){
      case "": html=home(); active="#/"; break;
      case "odds": html=odds(); break;
      case "leaderboard": html=leaderboard(); break;
      case "managers": html=managers(); break;
      case "manager": html=manager(parts[1]); active="#/managers"; break;
      case "h2h": html=h2h(); break;
      case "seasons": html=seasons(); break;
      case "season": html=season(parts[1]); active="#/seasons"; break;
      case "records": html=records(); break;
      case "drafts": html=drafts(); break;
      case "draft": html=draft(parts[1]); active="#/drafts"; break;
      case "trades": html=trades(); break;
      case "mistakes": html=mistakes(); break;
      case "charts": html=charts(); break;
      default: html=home(); active="#/";
    }
  }catch(err){ html=`<div class="panel" style="padding:20px"><b>Something went wrong rendering this page.</b><pre style="color:var(--red);white-space:pre-wrap">${esc(err.stack||err)}</pre></div>`; }
  renderNav(active);
  app.innerHTML = html + `<div class="foot">${esc(L.leagueName)} · ${YEARS[0]}–${YEARS[YEARS.length-1]} · 2014–2025 archived from NFL.com Fantasy before shutdown; 2026 onward synced from Sleeper.<br>Manager identities merged per league owner. Built from locally-scraped data.</div>`;
  window.scrollTo(0, keepScroll ? sy : 0);
  animateCounters();
  animateBars();
  attachTilt();
  initTrophyFx();
  initOdds();
}
/* grow bars from 0 to their target width */
function animateBars(){
  const go = () => document.querySelectorAll('.grow').forEach(el => { el.style.width = el.dataset.w; });
  if (window.requestAnimationFrame) requestAnimationFrame(() => requestAnimationFrame(go)); else go();
}
/* cursor-follow 3D tilt + metallic gloss on champion cards */
function attachTilt(){
  document.querySelectorAll('.trophy, .season-card').forEach(el => {
    const move = (cx, cy) => {
      const r = el.getBoundingClientRect();
      const rx = (cx - r.left) / r.width, ry = (cy - r.top) / r.height;
      el.style.transform = `perspective(620px) rotateY(${(rx-0.5)*9}deg) rotateX(${-(ry-0.5)*9}deg) translateY(-4px)`;
      el.style.setProperty('--gx', (rx*100).toFixed(1) + '%');
      el.style.setProperty('--gy', (ry*100).toFixed(1) + '%');
    };
    el.onmousemove = e => move(e.clientX, e.clientY);
    el.onmouseleave = () => { el.style.transform = ''; };
    el.ontouchmove = e => { const t = e.touches[0]; if(t) move(t.clientX, t.clientY); };   // 3D on mobile drag
    el.ontouchend = () => { el.style.transform = ''; };
  });
}
/* gold confetti burst — fires once when the trophy case enters view */
let confettiFired = false;
function confettiBurst(host){
  const colors = ['#f5c518','#ffe58a','#b8951f','#fff4c2'];
  const box = document.createElement('div'); box.className = 'confetti';
  for(let i=0;i<56;i++){
    const p = document.createElement('i');
    p.style.left = (Math.random()*100) + '%';
    p.style.background = colors[i % colors.length];
    p.style.setProperty('--x', (Math.random()*2-1).toFixed(2));
    p.style.setProperty('--r', (Math.random()*720-360).toFixed(0) + 'deg');
    p.style.animationDelay = (Math.random()*0.25).toFixed(2) + 's';
    p.style.animationDuration = (1.2 + Math.random()*0.9).toFixed(2) + 's';
    box.appendChild(p);
  }
  host.appendChild(box);
  setTimeout(() => box.remove(), 2600);
}
function initTrophyFx(){
  const grid = document.querySelector('.trophy-grid');
  if(!grid) return;
  const play = () => {
    grid.classList.add('play');          // run the staggered pop-in
    window.__trophyPlayed = true;
    if(!confettiFired){ confettiFired = true; confettiBurst(grid); }
  };
  if(!('IntersectionObserver' in window)){ play(); return; }
  const io = new window.IntersectionObserver(ents => {
    ents.forEach(en => { if(en.isIntersecting){ play(); io.disconnect(); } });
  }, {threshold:.15});
  io.observe(grid);
}
/* count-up animation for stat numbers — starts only when the stats scroll into
   view (works on mobile) or on hover; slower, one at a time for drama */
function animateCounters(){
  const els = [...document.querySelectorAll('.count')];
  if(!els.length) return;
  const raf = window.requestAnimationFrame;
  const nowFn = (window.performance && performance.now) ? () => performance.now() : () => Date.now();
  const dur = 1100;
  let started = false;
  const run = () => {
    if(started) return; started = true;
    els.forEach((el, idx)=>{
      const target = +el.dataset.target || 0;
      const begin = () => {
        if(!raf){ el.textContent = target.toLocaleString(); return; }
        const t0 = nowFn();
        const step = () => {
          const p = Math.min(1, (nowFn() - t0) / dur);
          const eased = 1 - Math.pow(1 - p, 3);
          el.textContent = Math.round(target * eased).toLocaleString();
          if (p < 1) raf(step);
        };
        raf(step);
      };
      setTimeout(begin, idx * dur);   // each starts only after the previous finishes
    });
  };
  const host = els[0].closest('.stat-row') || els[0];
  host.addEventListener('mouseenter', run, {once:true});   // hover start (desktop)
  if('IntersectionObserver' in window){
    const io = new window.IntersectionObserver(ents=>{
      ents.forEach(en=>{ if(en.isIntersecting){ run(); io.disconnect(); } });
    }, {threshold:.5});
    io.observe(host);
  } else { run(); }
}
window.addEventListener("hashchange", ()=>{ if(window.closeModal) window.closeModal(); render(); });
render();
