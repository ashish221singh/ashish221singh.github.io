let REP_BASE={lat:26.9124,lng:75.7873};      // overwritten by real GPS
let CITY_LABEL='your area';
let scoutCenter=null, scoutCenterLabel='';    // where we're scouting (me or a city)
let radiusKm=10, useCity=false;
let prospects=[], saved=[], ignored=new Set();
/* ===== MAPS ===== */
let homeMap=null,scoutMap=null,routeMap=null,meMarker=null,prospMarkers=[],cardEls={},rtLayers=null;
function meIcon(){return L.divIcon({className:'',html:'<div class="pin pin-me"></div>',iconSize:[20,20],iconAnchor:[10,10]});}
function prospIcon(r,b){return L.divIcon({className:'',html:`<div class="pin pin-p ${b?'big':''}"><b>${r}</b></div>`,iconSize:[30,39],iconAnchor:[15,39]});}
function initHomeMap(){if(homeMap)return;homeMap=L.map('homeMap',{zoomControl:false,attributionControl:true,dragging:false,scrollWheelZoom:false,doubleClickZoom:false}).setView([REP_BASE.lat,REP_BASE.lng],13);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(homeMap);meMarker=L.marker([REP_BASE.lat,REP_BASE.lng],{icon:meIcon()}).addTo(homeMap);}
function refreshHomeMap(){if(!homeMap)return;homeMap.setView([REP_BASE.lat,REP_BASE.lng],13);meMarker.setLatLng([REP_BASE.lat,REP_BASE.lng]);setTimeout(()=>homeMap.invalidateSize(),150);}

/* ===== HELPERS ===== */
function haversine(a,b){const R=6371,dLat=(b.lat-a.lat)*Math.PI/180,dLng=(b.lng-a.lng)*Math.PI/180;const s=Math.sin(dLat/2)**2+Math.cos(a.lat*Math.PI/180)*Math.cos(b.lat*Math.PI/180)*Math.sin(dLng/2)**2;return R*2*Math.atan2(Math.sqrt(s),Math.sqrt(1-s));}
function awayKm(o){const p={lat:o.lat||o.coords?.lat,lng:o.lng||o.coords?.lng};const d=haversine(REP_BASE,p);return d>=100?Math.round(d):Math.round(d*10)/10;}
function distLabel(km){return km<1?Math.round(km*1000)+" m":km+" km";}
function catLabel(c){return c.catRank<=0?'Core category':c.catRank<c.catN?'Related category':'Adjacent fit';}
function actLabel(c){if(c.realRating)return `${c.rating}★ · ${c.reviews} reviews`;return c.activity>=3?'Well-established':c.activity>=1?'Active business':'Sparse listing';}
function densityLabel(n){return n>=4?'Busy retail hub':n>=1?'Active market':'Standalone spot';}
function densityText(n){return n>=1?`${n} similar within 1 km`:'Standalone — none nearby';}
function flag(t){return `<span class="needflag"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h16.9a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z"/><path d="M12 9v4M12 17h.01"/></svg>${t}</span>`;}
function needFlags(p){const f=[];if(!p.website)f.push(flag('No website'));if(p.realRating&&p.rating<3.8)f.push(flag(`Low rating ${p.rating}★`));if(p.realRating&&(p.reviews||0)<10)f.push(flag(`Only ${p.reviews||0} review${(p.reviews||0)===1?'':'s'}`));return f.join('');}
function needsRow(p){const nf=needFlags(p);return nf?`<div class="needs">${nf}</div>`:'';}

function rankLocal(candidates,scoutFor,product,goal){return candidates.map(c=>{
  const catScore=Math.round((c.catN-c.catRank)/c.catN*26);      // category fit
  const actScore=Math.round(Math.min(c.activity,4)/4*20);        // activity / establishment
  const d=c.away_km;let prox=Math.max(0,22-d*1.5);               // proximity to you
  const nd=c.nearest_existing_customer?.distance_km??999;
  let cov=nd<=6?(13-nd*1.3):0;                                   // coverage: near your dealers
  let den=Math.round(Math.min(c.density||0,6)/6*15);             // market density
  // GOAL re-weighting — same signals, different strategy
  if(goal==='expand'){ cov=(nd>4)?18:0; prox=prox*0.7; }        // reward NEW areas away from dealers
  else if(goal==='quick'){ den=Math.round(den*1.6); prox=prox*1.35; } // reward busy hubs, close by
  // 'grow' keeps coverage-near-dealer weighting as-is
  const score=Math.max(52,Math.min(97,18+catScore+actScore+Math.round(prox)+Math.round(cov)+den));
  const near=nd<=25?`${distLabel(nd)} from your dealer ${c.nearest_existing_customer.name}`:`a new pocket with no dealer of yours yet`;
  const reason=`${catLabel(c)}, ${densityLabel(c.density).toLowerCase()}, ${actLabel(c).toLowerCase()} — ${distLabel(d)} away, ${near}.`;
  const pitch=c.catRank===0
    ? "Which purifier models do customers ask for most often? I can show you how our RO + UV range compares."
    : "Do your customers ask about water filtration when buying appliances? I can walk you through our purifier range.";
  return{...c,score,reason,pitch};
}).sort((a,b)=>b.score-a.score);}
function emptyState(h,p){return `<div class="empty"><div class="ico"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/></svg></div><h3>${h}</h3><p>${p}</p></div>`;}

/* ===== SCOUT MAP + RENDER ===== */
const scoutlist=document.getElementById('scoutlist');
let scoutLayer=null;
function initScoutMap(){if(scoutMap){scoutMap.setView([scoutCenter.lat,scoutCenter.lng],13);setTimeout(()=>scoutMap.invalidateSize(),200);return;}scoutMap=L.map('map',{zoomControl:false,attributionControl:true}).setView([scoutCenter.lat,scoutCenter.lng],13);L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(scoutMap);scoutLayer=L.layerGroup().addTo(scoutMap);}
function scoreClass(s){return s>=85?'hi':s>=75?'mid':'lo';}
function groundTxt(p){const n=p.nearest_existing_customer;if(n&&n.distance_km<=25)return `Not yet your customer · <b>${distLabel(n.distance_km)}</b> from your dealer ${n.name}`;return `Not yet your customer · new area for you`;}
function clearProsp(){if(scoutLayer)scoutLayer.clearLayers();prospMarkers=[];cardEls={};activeIdx=-1;}

function moreBtnHtml(){return ''}
function renderProspects(){
  clearProsp();
  // me marker
  L.marker([scoutCenter.lat,scoutCenter.lng],{icon:meIcon()}).addTo(scoutLayer);
  if(!prospects.length){scoutlist.innerHTML=emptyState('Nothing new here','Widen the radius or reload to start over.');return;}
  scoutlist.innerHTML=`<div class="shead"><h2>${prospects.length} customers to pitch</h2><span class="count">ranked by fit</span></div><div class="list">${prospects.map((p,i)=>{const sc=scoreClass(p.score);const on=saved.some(s=>s.name===p.name);return `<div class="card ${on?'saved':''}" data-i="${i}" style="animation-delay:${i*45}ms"><div class="top"><div class="cthumb">${p.photo?`<img loading="lazy" src="${photoUrl(p.photo,140)}" alt=""/>`:`<span>${(p.name[0]||'?').toUpperCase()}</span>`}</div><div class="tinfo"><h3>${p.name}</h3><div class="ctype">${p.type}</div></div><div class="score ${sc}"><b>${p.score}</b><span>fit</span></div></div><div class="facts"><div class="fact fsolo"><div class="fk">Distance from you</div><div class="fv"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-5.4-7-11a7 7 0 0 1 14 0c0 5.6-7 11-7 11Z"/><circle cx="12" cy="10" r="2.4"/></svg>${distLabel(p.away_km)}</div></div></div><div class="tags"><span class="tag ${p.catRank<=0?'on':''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="3.5"/></svg>${catLabel(p)}</span><span class="tag ${p.activity>=2?'on':''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h7l-1 8 10-12h-7l1-8Z"/></svg>${actLabel(p)}</span><span class="tag ${(p.density||0)>=4?'on':''}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 21V8l6-4 6 4v13"/><path d="M15 21V11l6 4v6"/><path d="M3 21h18"/></svg>${densityText(p.density||0)}</span>${p.brand?`<span class="tag brand"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 13.4 12 22l-9-9V3h10l7.6 7.6a2 2 0 0 1 0 2.8Z"/><circle cx="7.5" cy="7.5" r="1.2"/></svg>Stocks ${p.brand}</span>`:''}${p.openNow===true?'<span class="tag on"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2"/></svg>Open now</span>':p.openNow===false?'<span class="tag"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v4l3 2"/></svg>Closed now</span>':''}</div>${needsRow(p)}<div class="pitch"><div class="pl"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/></svg> How to pitch</div><p>${p.pitch}</p></div><div class="acts">${on?`<button class="save on" disabled><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>Saved</button><button class="ign" data-rem="${i}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14"/></svg>Remove</button>`:`<button class="save" data-save="${i}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21l-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2Z"/></svg>Save to list</button><button class="ign" data-ign="${i}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/></svg>Ignore</button>`}</div></div>`;}).join('')}</div>${moreBtnHtml()}`;
  const mb=scoutlist.querySelector('#moreBtn');if(mb)mb.addEventListener('click',()=>runScout(true));
  const group=[[scoutCenter.lat,scoutCenter.lng]];
  prospects.forEach((p,i)=>{const m=L.marker([p.coords.lat,p.coords.lng],{icon:prospIcon(i+1,false)}).addTo(scoutLayer).bindPopup(`<div class="pop"><b>${p.name}</b><span>Fit ${p.score} · ${distLabel(p.away_km)} away</span></div>`);m.on('click',()=>focusCard(i));prospMarkers.push(m);group.push([p.coords.lat,p.coords.lng]);cardEls[i]=scoutlist.querySelector(`.card[data-i="${i}"]`);cardEls[i].addEventListener('click',e=>{if(!e.target.closest('button,a'))focusCard(i);});});
  scoutlist.querySelectorAll('[data-save]').forEach(b=>b.addEventListener('click',()=>saveProspect(+b.dataset.save)));
  scoutlist.querySelectorAll('[data-rem]').forEach(b=>b.addEventListener('click',()=>unsaveProspect(+b.dataset.rem)));
  scoutlist.querySelectorAll('[data-ign]').forEach(b=>b.addEventListener('click',()=>askIgnore(+b.dataset.ign)));
  scoutMap.invalidateSize();if(group.length>1)scoutMap.fitBounds(L.latLngBounds(group),{paddingTopLeft:[30,46],paddingBottomRight:[30,28],animate:false});
}
let activeIdx=-1;
function focusCard(i){if(activeIdx>=0){cardEls[activeIdx]?.classList.remove('active');prospMarkers[activeIdx]?.setIcon(prospIcon(activeIdx+1,false));}activeIdx=i;cardEls[i].classList.add('active');setSheet('collapsed');scoutMap.flyTo([prospects[i].coords.lat,prospects[i].coords.lng],15,{duration:.6});prospMarkers[i].setIcon(prospIcon(i+1,true));prospMarkers[i].openPopup();setTimeout(()=>cardEls[i]&&cardEls[i].scrollIntoView({behavior:'smooth',block:'nearest'}),120);}
function saveProspect(i){const p=prospects[i];if(saved.some(s=>s.name===p.name))return;saved.push(Object.assign({},p,{status:'pending'}));renderProspects();updateBadge();toast('Saved to list');}
function unsaveProspect(i){const p=prospects[i];saved=saved.filter(s=>s.name!==p.name);renderProspects();updateBadge();toast('Removed');}
function ignoreProspect(i){const p=prospects[i];ignored.add(p.name);prospects.splice(i,1);renderProspects();toast('Ignored');}

/* ===== SAVED LIST ===== */
let slQuery='', slFilter='pending';
function savedSub(){const conv=saved.filter(s=>s.status==='converted').length;const pend=saved.length-conv;return `${pend} pending · ${conv} converted`;}
function renderSaved(){
  const box=document.getElementById('savedList');
  const wrap=document.getElementById('slSearchWrap');
  const fbar=document.getElementById('slFilters');
  document.getElementById('listSub').textContent=saved.length?savedSub():'Customers saved to visit';
  if(!saved.length){wrap.style.display='none';fbar.style.display='none';box.innerHTML=emptyState('No saved customers yet','Scout your area and tap “Save to list” on the customers you want to visit. They’ll appear here with directions and a pitch.');return;}
  wrap.style.display='';fbar.style.display='flex';
  const conv=saved.filter(s=>s.status==='converted').length;const pend=saved.length-conv;
  fbar.querySelector('[data-f="pending"] .fc').textContent=pend;
  fbar.querySelector('[data-f="converted"] .fc').textContent=conv;
  fbar.querySelectorAll('.slchip').forEach(c=>c.classList.toggle('active',c.dataset.f===slFilter));
  const q=slQuery.trim().toLowerCase();
  let rows=saved.map((p,i)=>({p,i})).filter(({p})=>slFilter==='converted'?p.status==='converted':p.status!=='converted').filter(({p})=>!q||p.name.toLowerCase().includes(q));
  if(!rows.length){box.innerHTML=emptyState(q?'No matches':(slFilter==='converted'?'Nothing converted yet':'Nothing pending'),q?`Nothing in ${slFilter} matches your search.`:(slFilter==='converted'?'Mark a customer converted from its detail page and it’ll move here.':'All caught up — no pending customers.'));return;}
  box.innerHTML=rows.map(({p,i})=>{const done=p.status==='converted';return `<div class="scard" role="button" tabindex="0" data-i="${i}"><div class="sav">${p.photo?`<img loading="lazy" src="${photoUrl(p.photo,140)}" alt=""/>`:(p.name[0]||'?').toUpperCase()}</div><div class="sinfo"><h4>${p.name}</h4><div class="saddr">${p.address||''}</div>${done?`<span class="sbadge conv"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>Converted</span>`:`<div class="saway"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-7-5.4-7-11a7 7 0 0 1 14 0c0 5.6-7 11-7 11Z"/><circle cx="12" cy="10" r="2.4"/></svg>${distLabel(awayKm(p))} away</div>`}</div><svg class="schev" viewBox="0 0 24 24" fill="none" stroke="#C9C2B6" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></div>`;}).join('');
  box.querySelectorAll('.scard').forEach(el=>el.addEventListener('click',()=>openRoute(saved[+el.dataset.i])));
}
function updateBadge(){const n=saved.filter(s=>s.status!=='converted').length;const b=document.getElementById('navBadge');if(n){b.style.display='grid';b.textContent=n;}else b.style.display='none';}
document.getElementById('slSearch').addEventListener('input',e=>{slQuery=e.target.value;renderSaved();});
document.querySelectorAll('#slFilters .slchip').forEach(c=>c.addEventListener('click',()=>{slFilter=c.dataset.f;renderSaved();}));

/* ===== ROUTE ===== */
let routeCtx=null;
function openRoute(p){routeCtx=p;showView('Route');
  document.getElementById('rtName').textContent=p.name;
  document.getElementById('rtAddr').textContent=p.address||'';
  document.getElementById('rtAway').textContent=distLabel(awayKm(p))+' away';
  document.getElementById('rtAvatar').innerHTML=p.photo?`<img src="${photoUrl(p.photo,180)}" alt=""/>`:p.name[0];
  document.getElementById('rtTalk').innerHTML=`<div class="tl"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2Z"/></svg> Best way to pitch</div><p>${p.pitch||'Introduce your product, lead with the margin and demand story, and leave a sample or quote.'}</p>`;
  renderRtStatus();
  setTimeout(drawRoute,260);
}
function inSaved(p){return saved.indexOf(p)>=0?saved.indexOf(p):saved.findIndex(s=>s.name===p.name);}
function renderRtStatus(){
  const el=document.getElementById('rtStatus');const p=routeCtx;const idx=inSaved(p);
  if(idx<0){el.innerHTML='';return;}
  const done=saved[idx].status==='converted';
  el.innerHTML=`<button class="rtconv ${done?'on':''}" id="rtConvBtn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6 9 17l-5-5"/></svg>${done?'Converted · mark as pending':'Mark as converted'}</button><button class="rtremove" id="rtRemoveBtn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>Remove from list</button>`;
  document.getElementById('rtConvBtn').onclick=()=>{const s=saved[inSaved(p)];s.status=(s.status==='converted')?'pending':'converted';renderRtStatus();updateBadge();toast(s.status==='converted'?'Marked converted 🎉':'Moved to pending');};
  document.getElementById('rtRemoveBtn').onclick=()=>askRemove(p);
}
let pendingRemove=null;
function askRemove(p){pendingRemove=p;document.getElementById('removeCfmMsg').innerHTML=`<b>${p.name}</b> will be removed from your scout list.`;document.getElementById('removeCfm').classList.add('show');}
function closeRemoveCfm(){document.getElementById('removeCfm').classList.remove('show');}
function drawRoute(){const p=routeCtx,dest=[p.coords.lat,p.coords.lng];if(!routeMap){routeMap=L.map('rtMap',{zoomControl:false,attributionControl:true});L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© OpenStreetMap'}).addTo(routeMap);}routeMap.invalidateSize();if(rtLayers)rtLayers.forEach(l=>routeMap.removeLayer(l));const me=L.marker([REP_BASE.lat,REP_BASE.lng],{icon:meIcon()});const dm=L.marker(dest,{icon:prospIcon('★',false)});const line=L.polyline([[REP_BASE.lat,REP_BASE.lng],dest],{color:'#EE4B22',weight:4,opacity:.85,dashArray:'2,9',lineCap:'round'});me.addTo(routeMap);dm.addTo(routeMap);line.addTo(routeMap);rtLayers=[me,dm,line];routeMap.fitBounds(L.latLngBounds([[REP_BASE.lat,REP_BASE.lng],dest]).pad(.3));}

/* ===== SHEET DRAG ===== */
/* Uber-style bottom sheet: two snap points, driven by nested scroll */
const mapEl=document.getElementById('map');const MAP_MIN=175,MAP_MAX=330;let sheetState='collapsed';
function setSheet(s,instant){sheetState=s;const mh=(document.querySelector('.screen').clientHeight*(s==='expanded'?.62:.34))+'px';scoutlist.style.transition=instant?'none':'max-height .42s cubic-bezier(.22,.61,.36,1)';scoutlist.style.maxHeight=mh;clearTimeout(setSheet._t);setSheet._t=setTimeout(()=>{if(scoutMap)scoutMap.invalidateSize();},instant?40:440);}
function setMap(){/* legacy no-op */}
document.getElementById('grabber').addEventListener('click',()=>setSheet(sheetState==='collapsed'?'expanded':'collapsed'));
// expand/collapse driven only by real user gestures (drag/wheel) — NOT programmatic scroll (keyboard/resize)
let _ty=0,_lock=false;
scoutlist.addEventListener('touchstart',e=>{_ty=e.touches[0].clientY;_lock=false;},{passive:true});
scoutlist.addEventListener('touchmove',e=>{if(_lock)return;const dy=e.touches[0].clientY-_ty;if(sheetState==='collapsed'&&dy<-22){setSheet('expanded');_lock=true;}else if(sheetState==='expanded'&&scoutlist.scrollTop<=0&&dy>30){setSheet('collapsed');_lock=true;}},{passive:true});
scoutlist.addEventListener('wheel',e=>{if(e.deltaY>0&&sheetState==='collapsed')setSheet('expanded');else if(e.deltaY<0&&scoutlist.scrollTop<=0&&sheetState==='expanded')setSheet('collapsed');},{passive:true});
// keyboard open/close resizes the viewport — re-assert the sheet so it never drifts
function reassertSheet(){if(document.getElementById('viewScout').classList.contains('active'))setSheet(sheetState,true);}
if(window.visualViewport){window.visualViewport.addEventListener('resize',reassertSheet);}
window.addEventListener('resize',reassertSheet);
document.querySelectorAll('#inWhat,#inProduct,#inCity').forEach(el=>el.addEventListener('blur',()=>setTimeout(reassertSheet,60)));

/* ===== VIEW SWITCH ===== */
function showView(name){document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));document.getElementById('view'+name).classList.add('active');const noTab=(name==='Scout'||name==='Route'||name==='Auth'||name==='Setup');document.getElementById('tabbar').style.display=noTab?'none':'flex';if(name==='Home'){initHomeMap();refreshHomeMap();}if(name==='List')renderSaved();if(name==='Profile')renderProfile();}
function toTab(view,idx){showView(view);document.querySelectorAll('.navitem').forEach((x,i)=>x.classList.toggle('active',i===idx));}
document.querySelectorAll('[data-view]').forEach(n=>n.addEventListener('click',()=>{document.querySelectorAll('.navitem').forEach(x=>x.classList.remove('active'));n.classList.add('active');showView(n.dataset.view);}));
document.getElementById('scoutBack').addEventListener('click',()=>toTab('Home',0));
/* ===== TOAST ===== */
let tt;function toast(m){const t=document.getElementById('toast');document.getElementById('toastMsg').textContent=m;t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),2600);}
const removeCfm=document.getElementById('removeCfm');
document.getElementById('removeNo').addEventListener('click',closeRemoveCfm);
removeCfm.addEventListener('click',e=>{if(e.target===removeCfm)closeRemoveCfm();});
document.getElementById('removeYes').addEventListener('click',()=>{
  const p=pendingRemove;if(p){const idx=inSaved(p);if(idx>=0)saved.splice(idx,1);}
  pendingRemove=null;closeRemoveCfm();updateBadge();toast('Removed');toTab('List',1);
});
let pendingIgnore=null;
function askIgnore(i){pendingIgnore=prospects[i];document.getElementById('ignoreCfmMsg').innerHTML=`<b>${prospects[i].name}</b> won't show in future scouts.`;document.getElementById('ignoreCfm').classList.add('show');}
const ignoreCfm=document.getElementById('ignoreCfm');
function closeIgnoreCfm(){ignoreCfm.classList.remove('show');}
document.getElementById('ignoreNo').addEventListener('click',closeIgnoreCfm);
ignoreCfm.addEventListener('click',e=>{if(e.target===ignoreCfm)closeIgnoreCfm();});
document.getElementById('ignoreYes').addEventListener('click',()=>{const idx=prospects.indexOf(pendingIgnore);pendingIgnore=null;closeIgnoreCfm();if(idx>=0)ignoreProspect(idx);});
const shops = [['Apex Water',.016,.015,1,3,1.1],['City Filters',-.009,-.047,2,3,6.2],['Lake Appliances',.004,-.008,4,3,2.8],['Sunrise Traders',-.019,.004,1,2,1.1],['Metro Retail',.018,-.027,2,2,3.1],['Verma & Sons',-.01,.028,1,1,3.5]].map(([name,a,b,density,activity,near],i)=>({name,coords:{lat:REP_BASE.lat+a,lng:REP_BASE.lng+b},type:'Water purifier dealer',address:'Jaipur, Rajasthan',away_km:awayKm({lat:REP_BASE.lat+a,lng:REP_BASE.lng+b}),density,activity,nearest_existing_customer:{name:'Metro Appliances',distance_km:near},catRank:i<2?0:1,catN:3,realRating:true,reviews:[82,47,68,12,21,6][i],rating:[4.3,4.1,4.2,4,3.9,4.2][i],website:'https://example.com',sig:{}}));
const $ = id => document.getElementById(id);
function scout() {
  const goal = document.querySelector('.gchip.active').dataset.goal;
  scoutCenter = REP_BASE;
  const pool = shops.filter(shop => shop.away_km <= radiusKm && !ignored.has(shop.name) && inSaved(shop)<0);
  prospects = rankLocal(pool, 'Water purifier dealers', 'RO + UV purifiers', goal);
  showView('Scout');
  setSheet('expanded',true);
  initScoutMap();
  renderProspects();
  setSheet('expanded', true);
  scoutlist.scrollTop=0;
}
for(const selector of ['.gchip','#radios .rchip']){
  const choices=document.querySelectorAll(selector);
  for(const chip of choices){
    chip.setAttribute('aria-pressed',chip.classList.contains('active'));
    chip.onclick=()=>{
      for(const other of choices){
        other.classList.toggle('active',other===chip);
        other.setAttribute('aria-pressed',other===chip);
      }
      if(chip.dataset.r) radiusKm=Number(chip.dataset.r);
    };
  }
}
$('scoutGo').onclick=scout;
for(const control of document.querySelectorAll('[data-view],.back,.grabber')){
  control.setAttribute('role','button');
  control.tabIndex=0;
  control.onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();control.click()}};
}
$('scoutBack').setAttribute('aria-label','Change search');
$('rtBack').setAttribute('aria-label','Back to list');
$('grabber').setAttribute('aria-label','Expand or collapse results');
toTab('Home',0);

$('savedList').addEventListener('keydown',e=>{if(e.target.matches('.scard') && ['Enter',' '].includes(e.key)){e.preventDefault();e.target.click()}});
document.getElementById('rtBack').onclick=()=>toTab('List',1);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!document.querySelector('.cfm.show')) document.querySelector('.prototype-close').click()});
