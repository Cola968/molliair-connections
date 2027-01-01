(function(root){'use strict';
const G=typeof module!=='undefined'&&module.exports?require('./connections-geography'):root.MolliairGeography;
const {airports:MODEL,reference:REAL,regions:REGIONS,view:HOME}=G;
const COUNTRY={JFK:'USA',IAD:'USA',MIA:'USA',BOS:'USA',ATL:'USA',BEL:'Brasilien',GRU:'Brasilien',FOR:'Brasilien',REC:'Brasilien',CCS:'Venezuela',TNR:'Madagaskar'};
const pos=code=>MODEL[code]||REAL[code]||null;
const MIN='2026-11-23',MAX='2028-03-25';
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const euro=n=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(n);
const dateMin=asOf=>asOf>MIN?asOf:MIN;
function makeState(){return {overview:true,from:'MOL',to:'',date:'2027-07-05',dateSet:false,scope:'all',stops:0,window:'all',focusPending:false,selected:'',all:false,region:'',calendarMonth:'',timetable:true,expanded:'',trip:'round',party:1,cabin:'economy',returnDate:'',view:HOME.slice()};}
function options(data,s,selected,empty=false){return (empty?'<option value="">Alle Ziele</option>':'')+data.airports.filter(a=>!empty||a.code!==s.from).map(a=>`<option value="${E(a.code)}" ${a.code===selected?'selected':''}>${E(a.name)} · ${E(a.code)}</option>`).join('');}
function query(data,core,s,asOf,reservations=[],to=s.to,date=s.date){
 const all=core.search(data,s.from,to,date,{maxStops:s.stops,airlineScope:s.scope,sort:'time',limit:Infinity,asOf,reservations});
 const windows={morning:[0,720],afternoon:[720,1080],evening:[1080,1440]},w=windows[s.window];
 return w?all.filter(i=>i.legs[0].departMinute>=w[0]&&i.legs[0].departMinute<w[1]):all;
}
function routeView(selection,raw,s){return selection.select(raw,{cabin:s.cabin||'economy',party:s.party||1,mode:'time',showAll:s.all,showSold:s.all});}
// Direct destinations per airport in the calendar week of the travel date, same flights as the timetable.
const degreeCache=new WeakMap();
function weekDegree(data,core,s){
 const monday=core.dateShift(s.date,-((core.parseDay(s.date).getUTCDay()+6)%7)),key=[monday,s.scope,s.window].join('|');
 let cache=degreeCache.get(data);if(!cache)degreeCache.set(data,cache=new Map());
 if(cache.has(key))return cache.get(key);
 const sets={};
 for(let i=0;i<7;i++)for(const l of core.dateFlights(data,core.dateShift(monday,i),{includeOtherAirlines:true})){
  if(s.scope!=='all'&&(s.scope==='arg')!==['ML','MC'].includes(l.carrier))continue;
  if(s.window!=='all'&&s.window!==(l.departMinute<720?'morning':l.departMinute<1080?'afternoon':'evening'))continue;
  (sets[l.from]??=new Set()).add(l.to);
 }
 const out=Object.fromEntries(Object.entries(sets).map(([k,v])=>[k,v.size]));cache.set(key,out);return out;
}
const size=n=>n>10?'hub':n>3?'medium':n>1?'small':n?'single':'inactive';
// Every published nonstop market, from the same dated flights as calendar and booking.
const marketCache=new WeakMap();
function markets(data,core,s,asOf){
 let cache=marketCache.get(data);if(!cache)marketCache.set(data,cache=new Map());
 const key=[dateMin(asOf),s.scope,s.window].join('|');if(cache.has(key))return cache.get(key);
 const all={};
 for(let d=dateMin(asOf);d<=MAX;d=core.dateShift(d,1))for(const f of core.dateFlights(data,d,{includeOtherAirlines:true})){
  if(s.scope!=='all'&&(s.scope==='arg')!==['ML','MC'].includes(f.carrier))continue;
  if(s.window!=='all'&&s.window!==(f.departMinute<720?'morning':f.departMinute<1080?'afternoon':'evening'))continue;
  const m=(all[f.from]??={})[f.to]??={months:{},carriers:{},duration:f.duration,regular:false},month=d.slice(0,7);
  m.months[month]=(m.months[month]||0)+1;m.carriers[f.carrier]=(m.carriers[f.carrier]||0)+1;if(!f.serviceType)m.regular=true;
 }
 cache.set(key,all);return all;
}
// Without a chosen date the calendar opens in the nearest month with flights.
function jumpToService(data,core,selection,s,asOf,reservations){
 if(s.dateSet||!s.to)return;
 const months=Object.keys(markets(data,core,s,asOf)[s.from]?.[s.to]?.months||{}),at=m=>{const [y,n]=m.split('-').map(Number);return y*12+n;},now=at(s.date.slice(0,7));
 if(months.length)chooseMonth(data,core,selection,s,asOf,reservations,months.sort((a,b)=>Math.abs(at(a)-now)-Math.abs(at(b)-now)||b.localeCompare(a))[0]);
}
// The paper map has no scale, so distances follow from the block time (30 min taxi, climb and approach, then 780 km/h).
const distance=minutes=>{const km=Math.max(90,Math.round((minutes-30)*1.3)*10);return (Math.round(km/1.609344)).toLocaleString('de-DE')+' Meilen · '+km.toLocaleString('de-DE')+' km';};
const flightTime=m=>Math.floor(m/60)+'h '+String(m%60).padStart(2,'0');
// Regular operating periods per airline and direction; a gap of more than a month separates periods.
const periodCache=new WeakMap();
function periods(data,core){
 if(periodCache.has(data))return periodCache.get(data);
 const all={};
 for(let d=MIN;d<=MAX;d=core.dateShift(d,1))for(const f of core.dateFlights(data,d,{includeOtherAirlines:true})){
  if(f.serviceType)continue;const list=all[f.from+'-'+f.to+'-'+f.carrier]??=[],last=list.at(-1);
  if(last&&Date.parse(d)-Date.parse(last[1])<=32*86400000)last[1]=d;else list.push([d,d]);
 }
 periodCache.set(data,all);return all;
}
function seasonHint(list,month){
 if(!list)return '';
 const name=d=>new Intl.DateTimeFormat('de-DE',{month:'long',timeZone:'UTC'}).format(new Date(d+'T12:00:00Z')),far=(a,b)=>Math.abs(Date.parse(a)-Date.parse(b))>20*86400000;
 const now=list.find(p=>p[0].slice(0,7)<=month&&p[1].slice(0,7)>=month);
 if(now){if(now[0].slice(0,7)===month&&far(now[0],MIN))return 'Beginnt im '+name(now[0]);return far(now[1],MAX)?'Endet im '+name(now[1]):'';}
 const next=list.find(p=>p[0].slice(0,7)>month);return next?'Beginnt im '+name(next[0]):'Endete im '+name(list.at(-1)[1]);
}
function snapshot(data,core,selection,s,asOf,reservations=[]){
 const targets=new Map();
 for(const a of data.airports){if(a.code===s.from)continue;const all=query(data,core,s,asOf,reservations,a.code);
  if(all.length)targets.set(a.code,{all,direct:all.filter(i=>i.stops===0),available:all.filter(i=>selection.eligible(i,s.cabin||'economy',s.party||1)).length});}
 const raw=targets.get(s.to)?.all||[],view=routeView(selection,raw,s);
 const selected=view.list.find(i=>i.id===s.selected)||view.list[0]||null;
 const market=markets(data,core,s,asOf),direct=s.dateSet?null:market[s.from]||{};
 const degree=s.dateSet?weekDegree(data,core,s):Object.fromEntries(Object.entries(market).map(([k,v])=>[k,Object.keys(v).length]));
 return {targets,raw,view,selected,degree,direct,market:market[s.from]||{}};
}
function path(a,b,split=false){
 const p=pos(a),q=pos(b);if(!p||!q)return '';
 const dx=q[0]-p[0],dy=q[1]-p[1],d=Math.hypot(dx,dy)||1,bend=d*Math.min(.2,.07+d/4500),side=dx>=0?1:-1;
 const c=[(p[0]+q[0])/2+dy/d*bend*side,(p[1]+q[1])/2-dx/d*bend*side];
 if(!split)return `M${p.join(',')} Q${c.join(',')} ${q.join(',')}`;
 const u=p.map((v,i)=>(v+c[i])/2),v=q.map((v,i)=>(v+c[i])/2),mid=u.map((x,i)=>(x+v[i])/2);
 return `M${p.join(',')} Q${u.join(',')} ${mid.join(',')} Q${v.join(',')} ${q.join(',')}`;
}
function map(data,s,snap){
 const overview=s.overview&&!s.to,legs=snap.selected?.legs||[],routed=!!s.to;
 // "Alle" shows every published nonstop destination, a chosen date only those of that day.
 const nonstop=c=>snap.direct?!!snap.direct[c]:!!snap.targets.get(c)?.direct.length;
 const shown=[...new Set([...snap.targets.keys(),...Object.keys(snap.direct||{})])].filter(c=>pos(c)&&(nonstop(c)||s.stops)&&(!s.region||COUNTRY[c]===s.region));
 const lines=overview||!pos(s.from)?'':shown.filter(c=>nonstop(c)&&c!==s.to).map(c=>{const d=path(s.from,c);return `<path class="fc-route" d="${d}"/><path class="fc-hit" data-action="fc-target" data-code="${c}" d="${d}"/>`;}).join('');
 const chosen=(legs.length?legs:s.to&&snap.market[s.to]?[{from:s.from,to:s.to}]:[]).filter(l=>pos(l.from)&&pos(l.to)).map(l=>`<path class="fc-chosen" d="${path(l.from,l.to,true)}" marker-mid="url(#fc-arrow)"/>`).join('');
 const order=a=>a.code===s.from||a.code===s.to?1e3:snap.degree[a.code]||0;
 const pins=data.airports.filter(a=>pos(a.code)).sort((a,b)=>order(a)-order(b)).map(a=>{
  const [x,y]=pos(a.code),active=!overview&&a.code===s.from,focus=a.code===s.to,via=legs.some((l,i)=>i<legs.length-1&&l.to===a.code),n=snap.degree[a.code]||0;
  const target=overview||via||shown.includes(a.code);
  if(!overview&&!active&&!focus&&!target&&!MODEL[a.code])return '';
  const cls=[active?'origin':focus?'destination':via?'via':overview?'':nonstop(a.code)?'direct':shown.includes(a.code)?'indirect':'idle',target||active||focus?size(n):'',MODEL[a.code]?'':'ext'].filter(Boolean).join(' ');
  const offset=active||focus?[21,4]:{MOL:[12,12],MBG:[-10,4],MHH:[10,4],MHF:[-9,-5],STC:[-10,4],MST:[10,-4]}[a.code]||[9,4];
  const west=(active||focus)&&s.to&&pos(s.from)&&pos(s.to)&&(x<pos(active?s.to:s.from)[0]);
  const cell=active?`<text class="fc-cell" data-action="${s.to?'fc-clear':'fc-reset'}" aria-label="Auswahl aufheben">✕</text>`:focus?'<text class="fc-cell" data-action="fc-book">Preise ansehen ›</text>':'';
  return `<g class="fc-pin ${cls}" ${west?'data-west="1"':''} ${(active||focus)&&s.to&&pos(s.from)&&pos(s.to)&&pos(active?s.to:s.from)[1]>y?'data-up="1"':''} data-action="fc-target" data-code="${E(a.code)}" role="button" tabindex="0" aria-label="${E(a.name)} (${a.code})"><title>${E(a.name)} (${a.code}) · ${n} ${n===1?'direkter Zielort':'direkte Zielorte'}</title><circle class="fc-touch" cx="${x}" cy="${y}"/><circle class="fc-dot" cx="${x}" cy="${y}"/><text x="${x+offset[0]}" y="${y+offset[1]}" text-anchor="${offset[0]<0?'end':'start'}">${E(a.name)}${active||focus?` (${a.code})`:''}</text>${cell}</g>`;
 }).join('');
 const off=[...new Set([s.from,s.to,...legs.flatMap(l=>[l.from,l.to])].filter(c=>c&&!pos(c)))];
 const names=Object.fromEntries(data.airports.map(a=>[a.code,a.name]));
 const label=(g,extra='')=>{const [x,y]=G.transform(...g.label);return `<text x="${x}" y="${y}" text-anchor="middle" ${extra}>${E(g.name)}</text>`;};
 return `<div class="fc-mapframe ${routed?'has-selection':''}"><svg id="fc-map" viewBox="${s.view.join(' ')}" aria-label="Streckenkarte" xmlns="http://www.w3.org/2000/svg"><defs><marker id="fc-arrow" viewBox="0 0 24 24" markerUnits="userSpaceOnUse" markerWidth="30" markerHeight="30" refX="12" refY="12" orient="auto"><path class="fc-plane" d="M22 12c0-.9-.8-1.6-1.8-1.6h-5L10.4 2H8.2l2.6 8.4H6.2L4.3 8H2.8l1.1 4-1.1 4h1.5l1.9-2.4h4.6L8.2 22h2.2l4.8-8.4h5c1 0 1.8-.7 1.8-1.6z"/></marker></defs><rect class="fc-water" x="-3000" y="-3000" width="7000" height="7000"/><g transform="translate(-80 0) scale(.8)"><g class="fc-land">${G.context.map(g=>`<path d="${g.d}"/>`).join('')}${G.geography.map(g=>`<path d="${g.d}"/>`).join('')}</g><g class="fc-border">${G.borders.map(d=>`<path d="${d}"/>`).join('')}</g></g><g class="fc-geo-label">${G.geography.map(g=>label(g,REGIONS[g.name]?`data-action="fc-region" data-region="${E(g.name)}"`:'')).join('')}${G.context.filter(g=>g.name).map(g=>label(g)).join('')}</g><g class="fc-town">${G.towns.map(t=>{const [x,y]=G.transform(...t.xy);return `<text x="${x}" y="${y}" text-anchor="middle">${E(t.name)}</text>`;}).join('')}</g>${lines}${chosen}${pins}</svg><label class="fc-indirect"><input type="checkbox" id="fc-indirect" ${s.stops?'checked':''}> Umsteigeziele anzeigen</label><button data-action="fc-reset" class="fc-reset-map">Zurücksetzen <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2v4h4M3.4 6A5.5 5.5 0 1 1 3 10"/></svg></button><div class="fc-map-tools"><div><button data-action="fc-zoom" data-scale="0.7" aria-label="Vergrößern">+</button><button data-action="fc-zoom" data-scale="1.43" aria-label="Verkleinern">−</button></div><button data-action="fc-full" aria-label="Kartenansicht umschalten"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M9.5 2H14v4.5M14 2 9 7M6.5 14H2V9.5M2 14l5-5"/></svg></button></div>${!s.hideLegend?`<div class="fc-map-legend"><strong>Flughafenlegende</strong><button data-action="fc-legend" aria-label="Legende schließen">✕</button><span><i class="fc-key hub"></i>&gt; 10 direkte Zielorte</span><span><i class="fc-key medium"></i>&gt; 3 direkte Zielorte</span><span><i class="fc-key small"></i>&gt; 1 direkter Zielort</span><span><i class="fc-key single"></i>1 direkter Zielort</span></div>`:''}${off.length?`<div class="fc-offmap">${E(off.map(c=>names[c]+' ('+c+')').join(', '))} ist auf der Papierkarte nicht eingezeichnet</div>`:''}<div class="fc-map-credit">Originalkarte vom 23.11.2026 · nicht maßstabgetreu</div></div>`;
}
function mapScale(s,svg){
 if(!svg||!svg.getBoundingClientRect||!svg.style)return;
 const b=svg.getBoundingClientRect();if(!b.width||!b.height)return;
 const k=Math.max(s.view[2]/b.width,s.view[3]/b.height);
 svg.style.setProperty('--fc-unit',String(k));
 const plane=svg.querySelector?.('#fc-arrow');if(plane){plane.setAttribute('markerWidth',String(30*k));plane.setAttribute('markerHeight',String(30*k));}
 svg.classList?.toggle('fc-close',k<.85);svg.classList?.toggle('fc-far',k>2.2);
 const midX=s.view[0]+s.view[2]/2,left=midX-b.width*k/2,right=midX+b.width*k/2,top=s.view[1]+s.view[3]/2-b.height*k/2;
 for(const pin of svg.querySelectorAll('.fc-pin')){
  const circle=pin.querySelector('circle'),label=pin.querySelector('text');if(!circle||!label)continue;
  const cx=Number(circle.getAttribute('cx')),cy=Number(circle.getAttribute('cy'));
  if(!label.hasAttribute('data-dx')){label.setAttribute('data-dx',String(Number(label.getAttribute('x'))-cx));label.setAttribute('data-dy',String(Number(label.getAttribute('y'))-cy));}
  label.setAttribute('x',String(cx+Number(label.getAttribute('data-dx'))*k));
  label.setAttribute('y',String(cy+Number(label.getAttribute('data-dy'))*k));
  const cell=pin.matches?.('.origin,.destination')&&pin.querySelector('.fc-cell');
  if(cell){
   // Blue label box with a lighter action cell, kept inside the visible map.
   const w=label.getBBox().width,c=cell.getBBox().width,box=w+20*k,total=box+c+20*k,free=pin.dataset.west?cx-13*k-total:cx+13*k;
   const x=Math.max(left+6*k,Math.min(right-(cy-top<200*k?54:6)*k-total,free)),y=cy+(Math.abs(x-free)>1?(pin.dataset.up?-26*k:26*k):0);
   label.setAttribute('x',String(x+10*k));label.setAttribute('y',String(y+4.5*k));cell.setAttribute('x',String(x+box+10*k));cell.setAttribute('y',String(y+4.5*k));
   const rects=[...pin.querySelectorAll('rect')];
   if(!rects.length)for(const name of ['fc-box','fc-box fc-box-cell']){const r=svg.ownerDocument.createElementNS(svg.namespaceURI,'rect');r.setAttribute('class',name);if(name!=='fc-box')r.setAttribute('data-action',cell.getAttribute('data-action'));pin.insertBefore(r,label);rects.push(r);}
   for(const [r,rx,rw] of [[rects[0],x,total],[rects[1],x+box,total-box]])for(const [key,value] of Object.entries({x:rx,y:y-15*k,width:rw,height:30*k,rx:4*k}))r.setAttribute(key,String(value));
  }
 }
}
function attach(s,doc){
 const svg=doc.getElementById('fc-map');if(!svg||!svg.addEventListener)return;
 for(const tip of doc.querySelectorAll?.('.fc-tip')||[]){
  const day=tip.parentElement,hint=day.querySelector('.fc-hint');
  function show(){
   const b=day.getBoundingClientRect(),panel=day.closest('.fc-calendar-panel').getBoundingClientRect();
   const keep=(w,x)=>Math.max(6,Math.min(innerWidth-w-6,x));
   tip.style.display='block';
   tip.style.left=keep(tip.offsetWidth,Math.min(Math.max(panel.left-6,b.left-tip.offsetWidth/2),panel.right-tip.offsetWidth+10))+'px';
   const above=b.top-tip.offsetHeight-5,fits=above>6;
   tip.style.top=(fits?above:Math.min(innerHeight-tip.offsetHeight-6,b.bottom+6))+'px';
   if(hint&&fits){hint.style.display='block';hint.style.left=keep(hint.offsetWidth,b.left+b.width/2-hint.offsetWidth/2)+'px';hint.style.top=b.bottom+7+'px';hint.style.setProperty('--tip',b.left+b.width/2-parseFloat(hint.style.left)+'px');}
  }
  const hide=()=>{tip.style.display='';if(hint)hint.style.display='';};
  day.onpointerenter=day.onfocus=show;
  if(s.previewDay===day.dataset.date){
   s.previewDay='';
   requestAnimationFrame(()=>{if(day.isConnected){show();setTimeout(hide,9000);}});
  }
  day.onpointerleave=day.onblur=hide;
  day.onkeydown=e=>{if(e.key==='Escape')hide();};
 }
 const picker=doc.getElementById('fc-date');if(picker)picker.onclick=()=>{try{picker.showPicker?.();}catch{}};
 const points=new Map();
 const apply=()=>{svg.setAttribute('viewBox',s.view.join(' '));mapScale(s,svg);};
 const scale=()=>{const b=svg.getBoundingClientRect();return {b,k:Math.max(s.view[2]/b.width,s.view[3]/b.height)};};
 const at=(x,y)=>{const {b,k}=scale();return [.5+(x-b.left-b.width/2)*k/s.view[2],.5+(y-b.top-b.height/2)*k/s.view[3]];};
 mapScale(s,svg);if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>mapScale(s,svg));
 doc.fonts?.ready?.then(()=>svg.isConnected&&mapScale(s,svg));
 svg.addEventListener('pointerdown',e=>{if(e.target.closest('[data-action]')&&e.pointerType==='mouse')return;points.set(e.pointerId,[e.clientX,e.clientY]);if(!e.target.closest('[data-action]'))svg.setPointerCapture(e.pointerId);});
 svg.addEventListener('pointermove',e=>{
  const old=points.get(e.pointerId);if(!old)return;const now=[e.clientX,e.clientY];
  if(points.size===1){const {k}=scale();s.view=clampView([s.view[0]-(now[0]-old[0])*k,s.view[1]-(now[1]-old[1])*k,s.view[2],s.view[3]]);}
  else{const other=[...points].find(([id])=>id!==e.pointerId)[1],d=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])||1;zoom(s,d(old,other)/d(now,other),...at((now[0]+other[0])/2,(now[1]+other[1])/2));}
  points.set(e.pointerId,now);apply();
 });
 svg.addEventListener('wheel',e=>{e.preventDefault();zoom(s,Math.exp(Math.max(-60,Math.min(60,e.deltaY))*.004),...at(e.clientX,e.clientY));apply();},{passive:false});
 for(const end of ['pointerup','pointercancel','pointerleave'])svg.addEventListener(end,e=>points.delete(e.pointerId));
 svg.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.closest('[data-action]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});
}
function clampView([x,y,w,h]){const [X,Y,W,H]=HOME;return [Math.max(X,Math.min(X+W-w,x)),Math.max(Y,Math.min(Y+H-h,y)),w,h];}
// fx/fy: point that stays in place, as a fraction of the view (default: centre).
function zoom(s,factor,fx=.5,fy=.5){const [x,y,w,h]=s.view,nw=Math.max(150,Math.min(HOME[2],w*factor)),nh=nw*HOME[3]/HOME[2];s.view=clampView([x+(w-nw)*fx,y+(h-nh)*fy,nw,nh]);}
function focusRoute(s,snap){
 const itinerary=snap.selected,points=(itinerary? [s.from,...itinerary.legs.map(l=>l.to)]:[s.from,s.to]).map(pos).filter(Boolean);
 if(!s.to||points.length<2||!pos(s.from)||!pos(s.to))return;
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
 const ratio=HOME[2]/HOME[3],w=Math.min(HOME[2],Math.max(330,(right-left)*2.05,(bottom-top)*1.9*ratio)),h=w/ratio;
 s.view=clampView([(left+right-w)/2,(top+bottom-h)/2,w,h]);
}
function chooseMonth(data,core,selection,s,asOf,reservations,month){
 if(!/^\d{4}-\d{2}$/.test(month)||month<dateMin(asOf).slice(0,7)||month>MAX.slice(0,7))return false;
 const day=Number(s.date.slice(8)),legal=monthData(data,core,selection,{...s,calendarMonth:month},asOf,reservations).days.filter(d=>d.allowed);
 if(!legal.length)return false;
 const candidates=legal.filter(d=>d.count>0);
 const target=(candidates.length?candidates:legal).slice().sort((a,b)=>Math.abs(Number(a.date.slice(8))-day)-Math.abs(Number(b.date.slice(8))-day)||a.date.localeCompare(b.date))[0];
 s.date=target.date;s.calendarMonth=month;s.selected='';s.expanded='';return true;
}
function monthShift(month,delta){
 const d=new Date(month+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);return d.toISOString().slice(0,7);
}
function monthData(data,core,selection,s,asOf,reservations=[]){
 const min=dateMin(asOf),first=(s.calendarMonth||s.date.slice(0,7))+'-01',d=core.parseDay(first);
 if(!d)return {month:s.date.slice(0,7),offset:0,days:[]};
 const month=first.slice(0,7),next=monthShift(month,1)+'-01',days=[];
 for(let date=first;date<next;date=core.dateShift(date,1)){
  const allowed=date>=min&&date<=MAX,raw=allowed?query(data,core,s,asOf,reservations,s.to,date):[];
  const view=routeView(selection,raw,s),available=view.list.filter(i=>selection.eligible(i,s.cabin||'economy',s.party||1)).length;
  days.push({date,allowed,flights:view.list,count:view.list.length,planned:raw.length,available});
 }
 return {month,offset:(d.getUTCDay()+6)%7,days};
}
function groupFlights(list){
 const grouped=new Map();
 for(const it of list){
  const key=it.legs.map(l=>l.carrier).join('/')+'|'+it.legs.map(l=>l.to).join('/');
  if(!grouped.has(key))grouped.set(key,{key,operators:it.operators,via:it.viaAirports||[],stops:it.stops,items:[]});
  grouped.get(key).items.push(it);
 }
 return [...grouped.values()].sort((a,b)=>a.stops-b.stops||a.operators.join().localeCompare(b.operators.join(),'de')).map(g=>({...g,items:g.items.sort((a,b)=>a.legs[0].departMinute-b.legs[0].departMinute)}));
}
const logo=(data,code)=>{const a=data.airlines.find(a=>a.id===code);return `<i class="fc-logo ${code==='ML'?'own':''}" style="--air:${E(a?.color||'#9aa')}" aria-hidden="true">${code==='ML'?'molli<br>air':E(a?code:'–')}</i>`;};
const ICON={
 check:'<svg class="fc-i" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="m5 8.2 2 2 4-4.2"/></svg>',
 arrow:'<svg class="fc-i fc-arrow" viewBox="0 0 24 12" aria-hidden="true"><path d="M1 6h21M17 1.5 22 6l-5 4.5"/></svg>',
 swap:'<svg class="fc-i fc-swapicon" viewBox="0 0 20 16" aria-hidden="true"><path d="M2 4.5h15M13.5 1 17 4.5 13.5 8M18 11.5H3M6.5 8 3 11.5 6.5 15"/></svg>',
 from:'<svg class="fc-i" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6"/><circle class="solid" cx="8" cy="8" r="2"/></svg>',
 to:'<svg class="fc-i" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 14.5S3.5 9.8 3.5 6.3a4.5 4.5 0 0 1 9 0C12.5 9.8 8 14.5 8 14.5Z"/><circle class="solid" cx="8" cy="6.3" r="1.3"/></svg>',
 eye:'<svg class="fc-i" viewBox="0 0 20 16" aria-hidden="true"><path d="M1.5 8S5 2.5 10 2.5 18.5 8 18.5 8 15 13.5 10 13.5 1.5 8 1.5 8Z"/><circle cx="10" cy="8" r="2.4"/><path d="M3.5 1 16.5 15"/></svg>',
 info:'<svg class="fc-i" viewBox="0 0 16 16" aria-hidden="true"><circle class="solid" cx="8" cy="8" r="7"/><path class="cut" d="M8 7.2v4M8 4.5v.3"/></svg>',
 clock:'<svg class="fc-i" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.5"/><path d="M8 4v4.3l2.8 1.4"/></svg>',
 open:'<svg class="fc-i fc-chev" viewBox="0 0 12 20" aria-hidden="true"><path d="m2 7 4-4 4 4M2 13l4 4 4-4"/></svg>',
 shut:'<svg class="fc-i fc-chev" viewBox="0 0 12 20" aria-hidden="true"><path d="m2 3 4 4 4-4M2 17l4-4 4 4"/></svg>'
};
const aircraftName=a=>/^E\d/.test(a)?'Embraer '+a:a;
function renderCalendar(data,core,selection,s,asOf,reservations){
 const m=monthData(data,core,selection,s,asOf,reservations),minMonth=dateMin(asOf).slice(0,7),maxMonth=MAX.slice(0,7);
 const label=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m.month+'-01T12:00:00Z'));
 const groups=groupFlights(m.days.flatMap(d=>d.flights)),season=periods(data,core);
 // Airlines that serve the route in another month stay visible with their start or end month.
 for(const a of data.airlines){const own=['ML','MC'].includes(a.id);if(season[s.from+'-'+s.to+'-'+a.id]&&(s.scope==='all'||(s.scope==='arg')===own)&&!groups.some(g=>g.key===a.id+'|'+s.to))groups.push({key:a.id+'|'+s.to,items:[],operators:[a.name],via:[],stops:0});}
 if(!groups.length)groups.push({key:'empty',items:[],operators:['Keine Flüge'],via:[],stops:0});
 const current=groups.find(g=>g.key===s.openGroup)||groups.find(g=>g.items.some(i=>i.date===s.date))||groups[0];
 const weekdays=['So','Mo','Di','Mi','Do','Fr','Sa'];
 return groups.map(g=>{
  const open=s.openGroup!=="closed"&&current===g,days=new Set(g.items.map(i=>core.parseDay(i.date).getUTCDay()));
  const title=E(g.operators.join(' · '))+(g.via.length?' über '+E(g.via.join(' / ')):'');
  const code=g.key.split('|')[0].split('/')[0];
  const special=g.items.length&&g.items.every(i=>i.legs.some(l=>l.serviceType));
  const note=special?g.items[0].legs.find(l=>l.serviceType).serviceType+(g.items.length===1?' am '+core.fmtDate(g.items[0].date):' an '+g.items.length+' Tagen'):g.stops?'':seasonHint(season[s.from+'-'+s.to+'-'+code],m.month);
  const cells=open?m.days.map(day=>{
   const list=g.items.filter(i=>i.date===day.date),first=list.find(i=>selection.eligible(i,s.cabin,s.party));
   const cls=first?'available':list.length?'planned':'none';
   const hint=list.map(i=>{
    const late=(Date.parse(i.arriveDate)-Date.parse(i.departDate))/86400000;
    return `<span><b>${E(i.depart)} - ${E(i.arrive)}${late?' +'+late:''}</b><small>${E(i.flightNo.replace(/([A-Z]{2})(\d)/g,'$1 $2'))}</small><small>${E(i.legs.map(l=>[aircraftName(l.aircraft),l.serviceType].filter(Boolean).join(' · ')).join(' / '))}${selection.eligible(i,s.cabin,s.party)?'':' · nicht verfügbar'}</small></span>`;
   }).join('');
   return `<button class="fc-calendar-day ${cls} ${s.dateSet&&day.date===s.date?'active':''}" data-action="fc-date" data-date="${day.date}" aria-pressed="${day.date===s.date}" data-flight="${E(first?.id||'')}" aria-label="${E(core.fmtDate(day.date,true))}, ${list.length} Flüge" ${day.allowed?'':'disabled'}><b>${Number(day.date.slice(8))}</b>${hint?'<span class="fc-tip" role="tooltip">'+hint+'</span>':''}${first?'<span class="fc-hint">Für Preisansicht hier klicken</span>':''}</button>`;
  }).join(''):'';
  return `<section class="fc-calendar-panel"><button class="fc-airline" data-action="fc-operator" data-group="${open?'closed':E(g.key)}" aria-expanded="${open}">${logo(data,code)}<strong>${title}</strong>${open?'<span>'+ICON.eye+'Flugplan ausblenden</span>':'<span class="fc-week">'+weekdays.map((w,i)=>'<i class="'+(days.has(i)?'on':'')+'">'+w+'</i>').join('')+'</span>'}${ICON[open?'shut':'open']}</button>${note?'<small class="fc-note">'+ICON.info+E(note)+'</small>':''}${open?`
  <div class="fc-calendar-nav"><button data-action="fc-month" data-month="${monthShift(m.month,-1)}" aria-label="Vorheriger Monat" ${m.month<=minMonth?'disabled':''}>‹</button><b>${E(label)}</b><button data-action="fc-month" data-month="${monthShift(m.month,1)}" aria-label="Nächster Monat" ${m.month>=maxMonth?'disabled':''}>›</button></div>
  <div class="fc-calendar-grid">${weekdays.map(w=>'<span class="fc-weekday">'+w+'</span>').join('')}${'<span></span>'.repeat((m.offset+1)%7)}${cells}</div>`:''}</section>`;
 }).join('');
}
function renderTimetable(core,selection,s,snap,names,operators){
 const groups=groupFlights(snap.view.list),label=core.fmtDate(s.date,true);
 const rows=groups.map(g=>`<section class="fc-operator"><header class="fc-operator-head"><div><strong>${E(g.operators.join(' · '))}</strong><small>${g.stops?g.stops+' Umstieg'+(g.stops===1?'':'e')+(g.via.length?' · '+g.via.join(' / '):''):'Nonstop'} · ${g.items.length} ${g.items.length===1?'Option':'Optionen'}</small></div></header>${g.items.map(it=>{
  const selected=snap.selected?.id===it.id,expanded=s.expanded===it.id||(!s.expanded&&s.expanded!==null&&selected&&it.stops>0),eligible=selection.eligible(it,s.cabin||'economy',s.party||1),late=it.departDate!==it.arriveDate;
  return `<div class="fc-schedule-item"><button class="fc-schedule-row ${selected?'selected':''}" data-action="fc-flight" data-id="${E(it.id)}" aria-expanded="${expanded}" aria-label="${E(it.flightNo)}, ${E(it.depart)} bis ${E(it.arrive)}, Details ${expanded?'schließen':'öffnen'}"><span class="fc-schedule-clock"><b>${E(it.depart)} – ${E(it.arrive)}${late?'<sup> +'+Math.round((Date.parse(it.arriveDate)-Date.parse(it.departDate))/86400000)+'</sup>':''}</b><small>${E(core.timeDuration(it.minutes))}${!eligible?' · ausgebucht':''}</small></span><span class="fc-schedule-meta"><strong>${E(it.flightNo)} ${E(it.legs.find(l=>l.serviceType)?.serviceType||'')}</strong><small>${E(it.legs.map(l=>l.aircraft).join(' / '))}</small></span><span class="fc-schedule-chevron">${expanded?'−':'›'}</span></button>${expanded?`<div class="fc-schedule-detail">${it.legs.map((l,i)=>`<div><b>${E(l.depart)} ${l.from} → ${E(l.arrive)} ${l.to}</b><small>${E(core.fmtDate(l.departDate))} → ${E(core.fmtDate(l.arriveDate))}</small><small>${E(operators[l.carrier])} · ${E(l.flightNo)} · ${E(l.aircraft)}</small></div>${i<it.connectionMinutes.length?`<p>Umstieg in ${E(names[l.to])}: ${E(core.timeDuration(it.connectionMinutes[i]))}${it.connectionMinutes[i]>240?' · langer Aufenthalt':''} · ${E(core.transferType(it))}</p>`:''}`).join('')}</div>`:''}</div>`;
 }).join('')}</section>`).join('');
 // Actual interchange details remain inspectable without expanding a redundant direct card.
 return `<section class="fc-timetable-panel"><div class="fc-section-title"><div><strong>Abflüge am Reisetag</strong><small>${E(label)}</small></div><button class="fc-link" data-action="fc-timetable" aria-expanded="${s.timetable!==false}">${s.timetable!==false?'Ausblenden':'Anzeigen'} ${s.timetable!==false?'−':'+'}</button></div>${s.timetable!==false?`${rows||'<p class="fc-empty">An diesem Tag keine buchbaren Optionen. Wähle einen anderen Verkehrstag oder zeige alle Optionen.</p>'}${snap.view.fallback?'<p class="fc-small">An diesem Tag nur längere Anschlüsse verfügbar.</p>':''}`:''}</section>`;
}
function render(data,core,selection,s,asOf,reservations,geography){
 const min=dateMin(asOf);if(s.date<min)s.date=min;if(s.date>MAX)s.date=MAX;
 s.calendarMonth=s.date.slice(0,7);
 if(!s.returnDate||s.returnDate<s.date||s.returnDate>MAX)s.returnDate=[core.dateShift(s.date,7),MAX].sort()[0];
 const snap=snapshot(data,core,selection,s,asOf,reservations),names=Object.fromEntries(data.airports.map(a=>[a.code,a.name])),operators=Object.fromEntries(data.airlines.map(a=>[a.id,a.name]));
 if(s.focusPending){focusRoute(s,snap);s.focusPending=false;}
 const overview=s.overview&&!s.to;
 const country=Object.fromEntries(data.airports.map(a=>[a.code,a.country])),month=s.date.slice(0,7),monthName=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(s.date+'T12:00:00Z'));
 const reach=[...new Set([...snap.targets.keys(),...Object.keys(snap.direct||{})])].filter(c=>!s.region||COUNTRY[c]===s.region).map(code=>({code,direct:snap.direct?snap.direct[code]:snap.targets.get(code)?.direct.length?snap.market[code]:null,day:snap.targets.get(code)})).sort((a,b)=>names[a.code].localeCompare(names[b.code],'de'));
 const nonstopList=reach.filter(x=>x.direct),viaList=reach.filter(x=>!x.direct);
 const destination=x=>`<button class="fc-dest" data-action="fc-target" data-code="${x.code}"><b>${x.code}</b><span><strong>${E(names[x.code])}</strong><small>${E(country[x.code])}</small></span><span class="fc-dest-info">${x.direct?flightTime(x.direct.duration):flightTime(Math.min(...x.day.all.map(i=>i.minutes)))}<small>${x.direct?s.dateSet?x.day.direct.length+(x.day.direct.length===1?' Flug':' Flüge'):x.direct.months[month]?x.direct.months[month]+(x.direct.months[month]===1?' Flug':' Flüge')+' / Monat':x.direct.regular?'nicht im '+monthName.split(' ')[0]:'Charter':Math.min(...x.day.all.map(i=>i.stops))+' Umstieg'+(Math.min(...x.day.all.map(i=>i.stops))>1?'e':'')}</small></span></button>`;
 const carriers={};for(const x of nonstopList)for(const c of Object.keys(s.dateSet?Object.fromEntries(x.day.direct.map(i=>[i.legs[0].carrier,1])):x.direct.carriers))carriers[c]=(carriers[c]||0)+1;
 const airlineList=Object.entries(carriers).sort((a,b)=>b[1]-a[1]||operators[a[0]].localeCompare(operators[b[0]],'de')).map(([c,n])=>`<div class="fc-carrier">${logo(data,c)}<span>${E(operators[c])} (${c})<small>${n} ${n===1?'Zielort':'Zielorte'}</small></span></div>`).join('');
 const countries=new Set(nonstopList.map(x=>country[x.code])).size;
 const targetList=`<h3>${s.stops?'Direktflüge':'Nonstop-Flüge'} ab ${E(names[s.from])} (${s.from})</h3><p class="fc-lead">${nonstopList.length} ${nonstopList.length===1?'direkter Zielort':'direkte Zielorte'} in ${countries} ${countries===1?'Land':'Ländern'}${s.dateSet?' am '+E(core.fmtDate(s.date)):''}</p>${s.region?`<p class="fc-region-filter">Zielgebiet: ${E(s.region)} <button class="fc-link" data-action="fc-clear">Alle Ziele</button></p>`:''}${nonstopList.length?`<h4>Airlines ab ${E(names[s.from])}</h4><div class="fc-carriers">${airlineList}</div><h4>Direkte Zielorte</h4>${nonstopList.map(destination).join('')}`:'<p class="fc-empty">Keine Direktflüge unter diesen Filtern.</p>'}${viaList.length?`<h4>Mit Umstieg am ${E(core.fmtDate(s.date))}</h4>${viaList.map(destination).join('')}`:''}`;
 const nonstopAirlines=s.to?Object.keys(snap.market[s.to]?.carriers||{}).length:0,connecting=snap.view.list.filter(i=>i.stops).length;
 const found=nonstopAirlines?nonstopAirlines+(nonstopAirlines===1?' Direktverbindung gefunden':' Direktverbindungen gefunden'):connecting?connecting+(connecting===1?' Umsteigeverbindung gefunden':' Umsteigeverbindungen gefunden'):'Keine Direktverbindung gefunden';
 const minutes=snap.selected?snap.selected.minutes:snap.market[s.to]?.duration,air=snap.selected?snap.selected.legs.reduce((n,l)=>n+(l.duration-30),30):minutes;
 const routeHead=overview?'':s.to?`<header class="fc-route-head"><div class="fc-route-status ${nonstopAirlines||connecting?'found':'empty'}"><span>${ICON.check}${found}</span><button data-action="fc-clear" aria-label="Streckenauswahl schließen">✕</button></div><div class="fc-route-title"><h2>${E(names[s.from])} ${ICON.arrow} ${E(names[s.to])}</h2><button data-action="fc-swap" aria-label="Richtung tauschen">${ICON.swap}</button></div><div class="fc-route-codes"><strong>${E(names[s.from])}</strong> <b>${E(s.from)}</b>${ICON.arrow}<strong>${E(names[s.to])}</strong> <b>${E(s.to)}</b>${minutes?`<span class="fc-route-sub">${distance(air)} ${ICON.clock}${flightTime(minutes)}${snap.selected?.stops?' · '+snap.selected.stops+' Umstieg'+(snap.selected.stops>1?'e':''):''}</span>`:''}</div></header>`:`<header class="fc-side-head"><h2>Flüge ab ${E(names[s.from])} (${s.from})</h2><p>Flughafen ${E(names[s.from])} · Flughafencode: ${s.from}</p></header><div class="fc-crumbs"><button data-action="fc-reset">Flughäfen</button> › ${E(country[s.from])} › ${s.from} ${E(names[s.from])}</div>`;
 const best=snap.view.cheapest,booking=s.to?`<div class="fc-book-dock"><div class="fc-book-options"><label>Reise<select id="fc-trip"><option value="one" ${s.trip==='one'?'selected':''}>Nur Hinflug</option><option value="round" ${s.trip==='round'?'selected':''}>Hin- und Rückflug</option></select></label><label>Reisende<select id="fc-party">${[1,2,3,4,5,6,7,8,9].map(n=>`<option value="${n}" ${n===s.party?'selected':''}>${n} ${n===1?'Passagier':'Passagiere'}</option>`).join('')}</select></label><label>Klasse<select id="fc-cabin"><option value="economy" ${s.cabin==='economy'?'selected':''}>Economy</option><option value="business" ${s.cabin==='business'?'selected':''}>Business</option></select></label></div>${s.trip==='round'&&s.dateSet?`<label class="fc-return">Rückflugdatum<input type="date" id="fc-return" value="${s.returnDate}" min="${s.date}" max="${MAX}"></label>`:''}<button class="fc-price-cta" data-action="fc-book" ${best?'':'disabled'}>Preise ansehen</button></div>`:'';
 const airports=`<div class="fc-airports"><label><span>${ICON.from}Von</span><select id="fc-from">${overview?'<option value="" selected disabled>Abflughafen wählen</option>':""}${options(data,s,overview?"":s.from)}</select></label><button class="fc-swap" data-action="fc-swap" ${s.to?'':'disabled'} aria-label="Flughäfen tauschen">${ICON.swap}</button><label><span>${ICON.to}Nach</span><select id="fc-to" ${overview?"disabled":""}>${options(data,s,s.to,true)}</select></label>${s.to?'<button class="fc-to-clear" data-action="fc-clear" aria-label="Ziel entfernen">×</button>':''}</div>`;
 return `<section class="fc-page ${overview?"fc-overview":""} ${s.to?"fc-routed":""} ${s.full?"fc-wide":""}"><header class="fc-masthead"><a class="fc-brand" href="#/home" aria-label="Molliair Startseite">molli<span>air</span></a><h1>Flight Connections</h1>${airports}<nav aria-label="Streckenexplorer"><a href="#/timetable">Wochenflugplan</a><a class="fc-back" href="#/booking">Flüge buchen</a></nav></header><div class="fc-workspace"><aside class="fc-sidebar ${s.to?'fc-route-mode':''}">${routeHead}<div class="fc-sidebar-scroll">${overview?data.airports.slice().sort((a,b)=>a.name.localeCompare(b.name,'de')).map(a=>`<button class="fc-dest" data-action="fc-target" data-code="${a.code}"><span>${E(a.name)}</span><b>${a.code}</b></button>`).join(''):s.to?renderCalendar(data,core,selection,s,asOf,reservations)+booking+`<label class="fc-all"><input id="fc-all" type="checkbox" ${s.all?'checked':''}> ${s.stops?'Alle Anschlüsse und ausgebuchte Flüge':'Ausgebuchte Flüge anzeigen'}</label>`+(s.stops?renderTimetable(core,selection,s,snap,names,operators):'')+`<div class="fc-more"><strong>Mehr Informationen</strong><button data-action="fc-swap">↳Flüge von ${E(names[s.to])} nach ${E(names[s.from])} ↗</button><button class="in" data-action="fc-origin" data-code="${s.from}">↳Flüge ab ${E(names[s.from])} (${s.from}) ↗</button><button class="in" data-action="fc-origin" data-code="${s.to}">↳Flüge ab ${E(names[s.to])} (${s.to}) ↗</button><a class="in" href="#/timetable">↳Wochenflugplan ↗</a></div>`:targetList||'<p class="fc-empty">Keine Verbindungen unter diesen Filtern.</p>'}</div></aside><div class="fc-map-column"><div class="fc-filters"><div class="fc-datefilter"><label>Daten<span>${s.dateSet?E(core.fmtDate(s.date)):'Alle'}</span><input id="fc-date" type="date" value="${s.date}" min="${min}" max="${MAX}" aria-label="Reisedatum"></label>${s.dateSet?'<button data-action="fc-anydate" aria-label="Datum entfernen">✕</button>':''}</div><label>Fluggesellschaften<select id="fc-scope"><option value="all" ${s.scope==='all'?'selected':''}>Alle Airlines</option><option value="arg" ${s.scope==='arg'?'selected':''}>Molliair Group</option><option value="partner" ${s.scope==='partner'?'selected':''}>Mit Fremdairline</option></select></label><label>Zwischenstopps<select id="fc-stops">${[0,1,2].map(n=>`<option value="${n}" ${s.stops===n?'selected':''}>${n===0?'Nur direkt':'Bis zu '+n+' Umstieg'+(n===1?'':'e')}</option>`).join('')}</select></label><label>Abflugzeit<select id="fc-window">${[['all','Alle Zeiten'],['morning','00–12 Uhr'],['afternoon','12–18 Uhr'],['evening','18–24 Uhr']].map(([value,label])=>`<option value="${value}" ${(s.window||'all')===value?'selected':''}>${label}</option>`).join('')}</select></label><button class="fc-wide-toggle" data-action="fc-full" aria-pressed="${!!s.full}">Vollständige Karte <i></i></button></div>${map(data,s,snap,geography)}</div></div></section>`;
}
const api={MODEL,REAL,REGIONS,COUNTRY,pos,seasonHint,periods,weekDegree,markets,jumpToService,distance,MIN,MAX,dateMin,makeState,query,snapshot,routeView,path,map,attach,mapScale,zoom,focusRoute,chooseMonth,monthShift,monthData,groupFlights,render};root.MolliairConnections=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
