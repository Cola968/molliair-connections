(function(root){'use strict';
const G=typeof module!=='undefined'&&module.exports?require('./connections-geography'):root.MolliairGeography;
const {airports:MODEL,regions:REGIONS,width:W,height:H}=G;
const COUNTRY={JFK:'USA',IAD:'USA',MIA:'USA',BOS:'USA',ATL:'USA',BEL:'Brasilien',GRU:'Brasilien',FOR:'Brasilien',REC:'Brasilien',CCS:'Venezuela',TNR:'Madagaskar'};
const pos=code=>MODEL[code]||REGIONS[COUNTRY[code]]||null;
const anchor=code=>MODEL[code]?code:COUNTRY[code]||null;
const MIN='2026-11-23',MAX='2028-03-25';
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const euro=n=>new Intl.NumberFormat('de-DE',{style:'currency',currency:'EUR',maximumFractionDigits:0}).format(n);
const dateMin=asOf=>asOf>MIN?asOf:MIN;
function makeState(){return {overview:true,from:'MOL',to:'',date:'2027-07-05',scope:'all',stops:0,window:'all',focusPending:false,selected:'',all:false,region:'',calendarMonth:'',timetable:true,expanded:'',trip:'one',party:1,cabin:'economy',returnDate:'',view:[0,0,W,H]};}
function options(data,s,selected,empty=false){return (empty?'<option value="">Alle Ziele</option>':'')+data.airports.filter(a=>!empty||a.code!==s.from).map(a=>`<option value="${E(a.code)}" ${a.code===selected?'selected':''}>${E(a.name)} · ${E(a.code)}</option>`).join('');}
function query(data,core,s,asOf,reservations=[],to=s.to,date=s.date){
 const all=core.search(data,s.from,to,date,{maxStops:s.stops,airlineScope:s.scope,sort:'time',limit:Infinity,asOf,reservations});
 const windows={morning:[0,720],afternoon:[720,1080],evening:[1080,1440]},w=windows[s.window];
 return w?all.filter(i=>i.legs[0].departMinute>=w[0]&&i.legs[0].departMinute<w[1]):all;
}
function routeView(selection,raw,s){return selection.select(raw,{cabin:s.cabin||'economy',party:s.party||1,mode:'time',showAll:s.all,showSold:s.all});}
function snapshot(data,core,selection,s,asOf,reservations=[]){
 const targets=new Map();
 for(const a of data.airports){if(a.code===s.from)continue;const all=query(data,core,s,asOf,reservations,a.code);
  if(all.length)targets.set(a.code,{all,direct:all.filter(i=>i.stops===0),available:all.filter(i=>selection.eligible(i,s.cabin||'economy',s.party||1)).length});}
 const raw=targets.get(s.to)?.all||[],view=routeView(selection,raw,s);
 const selected=view.list.find(i=>i.id===s.selected)||view.list[0]||null;
 const degree={};
 if(s.overview&&!s.to){
  const flights=core.dateFlights(data,s.date,{includeOtherAirlines:true});
  for(const code of Object.keys(MODEL)){
   degree[code]=new Set(flights.filter(l=>l.from===code&&(s.scope==='all'||(s.scope==='arg')===['ML','MC'].includes(l.carrier))&&
   (s.window==='all'||s.window===(l.departMinute<720?'morning':l.departMinute<1080?'afternoon':'evening'))).map(l=>l.to)).size;
  }
 }
 return {targets,raw,view,selected,degree};
}
function path(a,b,split=false){const p=pos(a),q=pos(b);if(!p||!q)return '';const dx=q[0]-p[0],dy=q[1]-p[1],d=Math.hypot(dx,dy)||1,curve=Math.min(40,d*.12),c=[(p[0]+q[0])/2-dy/d*curve,(p[1]+q[1])/2+dx/d*curve];if(!split)return `M${p.join(',')} Q${c.join(',')} ${q.join(',')}`;const u=p.map((v,i)=>(v+c[i])/2),v=q.map((v,i)=>(v+c[i])/2),mid=u.map((x,i)=>(x+v[i])/2);return `M${p.join(',')} Q${u.join(',')} ${mid.join(',')} Q${v.join(',')} ${q.join(',')}`;}
function map(data,s,snap){
 const overview=s.overview&&!s.to,selected=snap.selected,legs=selected?.legs||[];
 const groups=new Map();
 for(const [code,v] of snap.targets){const key=anchor(code);if(!key||!v.direct.length||!pos(s.from)||key===anchor(s.from))continue;
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(code);}
 const lines=overview?'':[...groups].map(([key,codes])=>{const d=path(s.from,codes[0]),attrs=MODEL[codes[0]]?'data-action="fc-target" data-code="'+codes[0]+'"':'data-action="fc-region" data-region="'+E(key)+'"';return `<path class="fc-route" d="${d}"/><path class="fc-hit" ${attrs} d="${d}"><title>${E(codes.join(' · '))}</title></path>`;}).join('');
 const chosen=legs.filter(l=>pos(l.from)&&pos(l.to)&&anchor(l.from)!==anchor(l.to)).map(l=>`<path class="fc-chosen" d="${path(l.from,l.to,true)}" marker-mid="url(#fc-arrow)"/>`).join('');
 const pins=data.airports.filter(a=>MODEL[a.code]).map(a=>{
  const [x,y]=pos(a.code),v=snap.targets.get(a.code),active=a.code===s.from,focus=a.code===s.to,via=legs.some((l,i)=>i<legs.length-1&&l.to===a.code);
  const n=snap.degree?.[a.code]||0;const cls=overview?(n>6?'hub':n>2?'medium':n>1?'small':n?'single':'inactive'):active?'origin':focus?'destination':via?'via':v?.direct.length?'direct':v?'indirect':'inactive';
  const offset={MOL:[14,17],MBG:[-12,17],MHH:[11,-13],STC:[-12,22],MST:[11,-10]}[a.code]||[10,-10];
  return `<g class="fc-pin ${cls}" data-action="fc-target" data-code="${E(a.code)}" role="button" tabindex="0" aria-label="${E(a.name)} (${E(a.code)})"><title>${E(a.name)} · ${E(a.code)} · ${overview?n+' Direktziele':active?'Start':v?v.all.length+' Verbindungen':'Kein Ziel zum gewählten Datum'}</title><circle cx="${x}" cy="${y}" r="${active||focus?7:5}"/><text x="${x+offset[0]}" y="${y+offset[1]}" text-anchor="${offset[0]<0?'end':'start'}">${E(a.name)} <tspan class="fc-code">${a.code}</tspan></text></g>`;
 }).join('');
 const regional=Object.entries(REGIONS).map(([name,[x,y]])=>{const members=[...snap.targets].filter(([c])=>COUNTRY[c]===name),active=COUNTRY[s.from]===name,focus=COUNTRY[s.to]===name,via=legs.some((l,i)=>i<legs.length-1&&COUNTRY[l.to]===name);
 const cls=overview?'inactive':active?'origin':focus?'destination':via?'via':members.some(([,v])=>v.direct.length)?'direct':members.length?'indirect':'inactive';
 return `<g class="fc-pin fc-region-pin ${cls}" data-action="fc-region" data-region="${E(name)}" role="button" tabindex="0" aria-label="${E(name)}, ${members.length} Ziele, Flughafenlagen nicht eingezeichnet"><title>${E(name)} · regionale Zuordnung, keine Flughafenposition</title><circle cx="${x}" cy="${y}" r="7"/><text x="${x+13}" y="${y+4}">${overview?name:members.length} ${overview?'':members.length===1?'Ziel':'Ziele'}</text></g>`;}).join('');
 const offmap=[...new Set([s.from,s.to,...legs.flatMap(l=>[l.from,l.to])].filter(c=>c&&!pos(c)))];
 const offCount=[...snap.targets.keys()].filter(c=>!pos(c)).length;
 return `<div class="fc-mapframe ${s.to?'has-selection':''}"><svg id="fc-map" viewBox="${s.view.join(' ')}" aria-label="Digitalisierte Molliland-Papierkarte" xmlns="http://www.w3.org/2000/svg"><defs><marker id="fc-arrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="#174c60"/></marker></defs><rect width="${W}" height="${H}" fill="#bfe6f5"/><g class="fc-land" transform="translate(-80 0) scale(.8)">${G.geography.map(g=>`<path d="${g.d}"/>`).join('')}</g><g class="fc-geo-label">${G.geography.map(g=>{const [x,y]=G.transform(...g.label);return `<text x="${x}" y="${y}" text-anchor="middle">${E(g.name.toUpperCase())}</text>`;}).join('')}</g><g class="fc-town">${G.towns.map(t=>{const [x,y]=G.transform(...t.xy);return `<circle cx="${x}" cy="${y}" r="2.5"/><text x="${x+6}" y="${y+13}">${E(t.name)}</text>`;}).join('')}</g>${lines}${chosen}${regional}${pins}</svg><button data-action="fc-reset" class="fc-reset-map">Zurücksetzen ↺</button><div class="fc-map-tools"><button data-action="fc-zoom" data-scale="0.75" aria-label="Vergrößern">+</button><button data-action="fc-zoom" data-scale="1.333333" aria-label="Verkleinern">−</button><button data-action="fc-full" aria-label="Kartenansicht umschalten">${s.full?'↙':'⤢'}</button><button data-action="fc-local" aria-label="Molliland und Nachbarinseln" title="Molliland und Nachbarinseln">◎</button></div><div class="fc-map-legend ${s.hideLegend?'minimal':''}"><button data-action="fc-legend">Flughafenlegende ${s.hideLegend?'+':'×'}</button>${overview?`<span><i class="fc-key hub"></i>ab 7 Direktzielen</span><span><i class="fc-key medium"></i>3–6 Direktziele</span><span><i class="fc-key small"></i>2 Direktziele</span><span><i class="fc-key single"></i>1 Direktziel</span>`:`<span><i class="fc-key origin"></i>Start</span><span><i class="fc-key direct"></i>Direkt</span><span><i class="fc-key indirect"></i>Umstieg</span><span><i class="fc-key inactive"></i>Keine Verbindung</span>`}<span>Landessymbol · Lage ungenau</span></div>${offmap.length?`<div class="fc-offmap">Nicht eingezeichnet: ${E(offmap.join(' · '))}. Flugdetails links.</div>`:offCount&&!s.to&&!overview?`<div class="fc-offmap">${offCount} Ziele außerhalb der Zeichnung · in der Liste auswählbar</div>`:''}<div class="fc-map-credit">Originalkarte vom 23.11.2026 · nicht maßstabgetreu</div></div>`;
}
function mapScale(s,svg){
 if(!svg||!svg.getBoundingClientRect||!svg.style)return;
 const b=svg.getBoundingClientRect();if(!b.width||!b.height)return;
 const k=Math.max(s.view[2]/b.width,s.view[3]/b.height);
 svg.style.setProperty('--fc-unit',String(k));
 for(const pin of svg.querySelectorAll('.fc-pin')){
  const circle=pin.querySelector('circle'),label=pin.querySelector('text');if(!circle||!label)continue;
  const cx=Number(circle.getAttribute('cx')),cy=Number(circle.getAttribute('cy'));
  if(!label.hasAttribute('data-dx')){label.setAttribute('data-dx',String(Number(label.getAttribute('x'))-cx));label.setAttribute('data-dy',String(Number(label.getAttribute('y'))-cy));}
  label.setAttribute('x',String(cx+Number(label.getAttribute('data-dx'))*k));
  label.setAttribute('y',String(cy+Number(label.getAttribute('data-dy'))*k));
  if(pin.matches?.('.origin,.destination')){
   const box=label.getBBox();
   let bg=pin.querySelector('rect');
   if(!bg){bg=svg.ownerDocument.createElementNS(svg.namespaceURI,'rect');pin.insertBefore(bg,label);}
   for(const [key,value] of Object.entries({x:box.x-7*k,y:box.y-5*k,width:box.width+14*k,height:box.height+10*k,rx:4*k}))bg.setAttribute(key,value);
  }
 }
}
function attach(s,doc){
 const svg=doc.getElementById('fc-map');if(!svg||!svg.addEventListener)return;
 for(const tip of doc.querySelectorAll?.('.fc-tip')||[]){
  const day=tip.parentElement;
  function show(){
   const b=day.getBoundingClientRect();
   tip.style.display='block';
   tip.style.left=Math.max(6,Math.min(innerWidth-tip.offsetWidth-6,b.left+b.width/2-tip.offsetWidth/2))+'px';
   tip.style.top=(b.top>tip.offsetHeight+8?b.top-tip.offsetHeight-5:Math.min(innerHeight-tip.offsetHeight-6,b.bottom+5))+'px';
  }
  day.onpointerenter=day.onfocus=show;
  if(s.previewDay===day.dataset.date){
   s.previewDay='';
   requestAnimationFrame(()=>{if(day.isConnected){show();setTimeout(()=>tip.style.display='',4000);}});
  }
  day.onpointerleave=day.onblur=()=>tip.style.display='';
  day.onkeydown=e=>{if(e.key==='Escape')tip.style.display='';};
 }
 let drag=null;
 const clamp=()=>{const [x,y,w,h]=s.view;s.view=[Math.max(0,Math.min(W-w,x)),Math.max(0,Math.min(H-h,y)),w,h];};
 const apply=()=>{svg.setAttribute('viewBox',s.view.join(' '));mapScale(s,svg);};
 mapScale(s,svg);if(typeof requestAnimationFrame==='function')requestAnimationFrame(()=>mapScale(s,svg));
 svg.addEventListener('pointerdown',e=>{if(e.target.closest('[data-action]'))return;drag={x:e.clientX,y:e.clientY,view:s.view.slice()};svg.setPointerCapture(e.pointerId);});
 svg.addEventListener('pointermove',e=>{if(!drag)return;const b=svg.getBoundingClientRect(),k=Math.max(s.view[2]/b.width,s.view[3]/b.height);s.view=[drag.view[0]-(e.clientX-drag.x)*k,drag.view[1]-(e.clientY-drag.y)*k,drag.view[2],drag.view[3]];clamp();apply();});
 svg.addEventListener('wheel',e=>{e.preventDefault();zoom(s,e.deltaY<0?.82:1.22);apply();},{passive:false});
 svg.addEventListener('pointerup',()=>{drag=null});svg.addEventListener('pointercancel',()=>{drag=null});
 svg.addEventListener('keydown',e=>{if((e.key==='Enter'||e.key===' ')&&e.target.closest('[data-action]')){e.preventDefault();e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}));}});
}
function zoom(s,factor){const [x,y,w,h]=s.view,nw=Math.max(200,Math.min(W,w*factor)),nh=nw*H/W;s.view=[Math.max(0,Math.min(W-nw,x+(w-nw)/2)),Math.max(0,Math.min(H-nh,y+(h-nh)/2)),nw,nh];}
function focusRoute(s,snap){
 const itinerary=snap.selected,points=(itinerary? [s.from,...itinerary.legs.map(l=>l.to)]:[s.from,s.to]).map(pos).filter(Boolean);
 if(!s.to||points.length<2||!pos(s.from)||!pos(s.to))return;
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]),left=Math.min(...xs),right=Math.max(...xs),top=Math.min(...ys),bottom=Math.max(...ys);
 const w=Math.min(W,Math.max(500,(right-left)*1.7,(bottom-top)*1.7*W/H)),h=w*H/W;
 s.view=[Math.max(0,Math.min(W-w,(left+right-w)/2)),Math.max(0,Math.min(H-h,(top+bottom-h)/2)),w,h];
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
function renderCalendar(data,core,selection,s,asOf,reservations){
 const m=monthData(data,core,selection,s,asOf,reservations),minMonth=dateMin(asOf).slice(0,7),maxMonth=MAX.slice(0,7);
 const label=new Intl.DateTimeFormat('de-DE',{month:'long',year:'numeric',timeZone:'UTC'}).format(new Date(m.month+'-01T12:00:00Z'));
 const groups=groupFlights(m.days.flatMap(d=>d.flights));
 if(!groups.length)groups.push({key:'empty',items:[],operators:['Flugplan'],via:[]});
 const current=groups.find(g=>g.key===s.openGroup)||groups.find(g=>g.items.some(i=>i.date===s.date))||groups[0];
 const weekdays=['So','Mo','Di','Mi','Do','Fr','Sa'];
 return groups.map(g=>{
  const open=s.openGroup!=="closed"&&current===g,days=new Set(g.items.map(i=>core.parseDay(i.date).getUTCDay()));
  const title=E(g.operators.join(' · '))+(g.via.length?' über '+E(g.via.join(' / ')):'');
  const summary=g.items.length&&g.items.every(i=>i.legs.some(l=>l.serviceType==='Charter'))?'Charter · '+core.fmtDate(g.items[0].date):'';
  const cells=open?m.days.map(day=>{
   const list=g.items.filter(i=>i.date===day.date),first=list.find(i=>selection.eligible(i,s.cabin,s.party));
   const cls=first?'available':list.length?'planned':'none';
   const hint=list.map(i=>{
    const late=(Date.parse(i.arriveDate)-Date.parse(i.departDate))/86400000;
    return `<span><b>${E(i.depart)} – ${E(i.arrive)}${late?' +'+late:''}</b><small>${E(i.flightNo)}</small><small>${E(i.legs.map(l=>[l.aircraft,l.serviceType].filter(Boolean).join(' · ')).join(' / '))}${selection.eligible(i,s.cabin,s.party)?'':' · nicht verfügbar'}</small></span>`;
   }).join('');
   return `<button class="fc-calendar-day ${cls} ${day.date===s.date?'active':''}" data-action="fc-date" data-date="${day.date}" aria-pressed="${day.date===s.date}" data-flight="${E(first?.id||'')}" aria-label="${E(core.fmtDate(day.date,true))}, ${list.length} Flüge" ${day.allowed?'':'disabled'}><b>${Number(day.date.slice(8))}</b>${hint?'<span class="fc-tip" role="tooltip">'+hint+'</span>':''}</button>`;
  }).join(''):'';
  return `<section class="fc-calendar-panel"><button class="fc-airline" data-action="fc-operator" data-group="${open?'closed':E(g.key)}" aria-expanded="${open}"><strong>${title}</strong>${open?'<span>Flugplan ausblenden ⌃</span>':'<span class="fc-week">'+weekdays.map((w,i)=>'<i class="'+(days.has(i)?'on':'')+'">'+w+'</i>').join('')+' ⌄</span>'}</button>${open?`<small>${summary||(!g.items.length?'Keine Flüge in diesem Monat':days.size===7?'An allen Wochentagen':weekdays.filter((_,i)=>days.has(i)).join(' · '))}</small>
  <div class="fc-calendar-nav"><button data-action="fc-month" data-month="${monthShift(m.month,-1)}" aria-label="Vorheriger Monat" ${m.month<=minMonth?'disabled':''}>‹</button><b>${E(label)}</b><button data-action="fc-month" data-month="${monthShift(m.month,1)}" aria-label="Nächster Monat" ${m.month>=maxMonth?'disabled':''}>›</button></div>
  <div class="fc-calendar-grid">${weekdays.map(w=>'<span class="fc-weekday">'+w+'</span>').join('')}${'<span></span>'.repeat((m.offset+1)%7)}${cells}</div>`:''}</section>`;
 }).join('');
}
function renderTimetable(core,selection,s,snap,names,operators){
 const groups=groupFlights(snap.view.list),label=core.fmtDate(s.date,true);
 const rows=groups.map(g=>`<section class="fc-operator"><header class="fc-operator-head"><div><strong>${E(g.operators.join(' · '))}</strong><small>${g.stops?g.stops+' Umstieg'+(g.stops===1?'':'e')+(g.via.length?' · '+g.via.join(' / '):''):'Nonstop'} · ${g.items.length} ${g.items.length===1?'Option':'Optionen'}</small></div></header>${g.items.map(it=>{
  const selected=snap.selected?.id===it.id,expanded=s.expanded===it.id||(!s.expanded&&s.expanded!==null&&selected&&it.stops>0),eligible=selection.eligible(it,s.cabin||'economy',s.party||1),late=it.departDate!==it.arriveDate;
  return `<div class="fc-schedule-item"><button class="fc-schedule-row ${selected?'selected':''}" data-action="fc-flight" data-id="${E(it.id)}" aria-expanded="${expanded}" aria-label="${E(it.flightNo)}, ${E(it.depart)} bis ${E(it.arrive)}, Details ${expanded?'schließen':'öffnen'}"><span class="fc-schedule-clock"><b>${E(it.depart)} – ${E(it.arrive)}${late?'<sup> +'+Math.round((Date.parse(it.arriveDate)-Date.parse(it.departDate))/86400000)+'</sup>':''}</b><small>${E(core.timeDuration(it.minutes))}${!eligible?' · ausgebucht':''}</small></span><span class="fc-schedule-meta"><strong>${E(it.flightNo)} ${E(it.legs.find(l=>l.serviceType)?.serviceType||'')}</strong><small>${E(it.legs.map(l=>l.aircraft).join(' / '))}</small></span><span class="fc-schedule-chevron">${expanded?'−':'›'}</span></button>${expanded?`<div class="fc-schedule-detail">${it.legs.map((l,i)=>`<div><b>${E(l.depart)} ${l.from} → ${E(l.arrive)} ${l.to}</b><small>${E(core.fmtDate(l.departDate))} → ${E(core.fmtDate(l.arriveDate))}</small><small>${E(operators[l.carrier])} · ${E(l.flightNo)} · ${E(l.aircraft)}</small></div>${i<it.connectionMinutes.length?`<p>Umstieg in ${E(names[l.to])}: ${E(core.timeDuration(it.connectionMinutes[i]))}${it.connectionMinutes[i]>240?' · langer Aufenthalt':''}</p>`:''}`).join('')}</div>`:''}</div>`;
 }).join('')}</section>`).join('');
 // Actual interchange details remain inspectable without expanding a redundant direct card.
 return `<section class="fc-timetable-panel"><div class="fc-section-title"><div><strong>Abflüge am Reisetag</strong><small>${E(label)}</small></div><button class="fc-link" data-action="fc-timetable" aria-expanded="${s.timetable!==false}">${s.timetable!==false?'Ausblenden':'Anzeigen'} ${s.timetable!==false?'−':'+'}</button></div>${s.timetable!==false?`${rows||'<p class="fc-empty">An diesem Tag keine buchbaren Optionen. Wähle einen anderen Verkehrstag oder zeige alle Optionen.</p>'}${snap.view.fallback?'<p class="fc-small">An diesem Tag nur längere Anschlüsse verfügbar.</p>':''}<label class="fc-all"><input id="fc-all" type="checkbox" ${s.all?'checked':''}> ${s.stops?'Alle Anschlüsse und ausgebuchte Flüge':'Ausgebuchte Flüge anzeigen'}</label>`:''}</section>`;
}
function render(data,core,selection,s,asOf,reservations,geography){
 const min=dateMin(asOf);if(s.date<min)s.date=min;if(s.date>MAX)s.date=MAX;
 s.calendarMonth=s.date.slice(0,7);
 if(!s.returnDate||s.returnDate<s.date||s.returnDate>MAX)s.returnDate=[core.dateShift(s.date,7),MAX].sort()[0];
 const snap=snapshot(data,core,selection,s,asOf,reservations),names=Object.fromEntries(data.airports.map(a=>[a.code,a.name])),operators=Object.fromEntries(data.airlines.map(a=>[a.id,a.name]));
 if(s.focusPending){focusRoute(s,snap);s.focusPending=false;}
 const directCount=[...snap.targets.values()].filter(v=>v.direct.length).length;
 const overview=s.overview&&!s.to;
 const targetList=[...snap.targets].filter(([c])=>!s.region||COUNTRY[c]===s.region).sort(([a,x],[b,y])=>Number(!!y.direct.length)-Number(!!x.direct.length)||names[a].localeCompare(names[b],'de')).map(([c,v])=>`<button class="fc-dest" data-action="fc-target" data-code="${c}"><span><b>${E(names[c])}</b><small>${c} · ${v.direct.length?v.direct.length+(v.direct.length===1?' Direktflug':' Direktflüge'):Math.min(...v.all.map(i=>i.stops))+' Umstieg(e)'}${!pos(c)?' · außerhalb Karte':!MODEL[c]?' · Zielgebiet':''}</small></span><span>${v.all.length} →</span></button>`).join('');
 const routeHead=overview?'':s.to?`<header class="fc-route-head"><div class="fc-route-status ${snap.view.list.length?'found':'empty'}"><span>${snap.view.list.length?'●':'○'} ${snap.view.list.length?snap.view.list.length+' '+(snap.view.list.length===1?'Flugoption':'Flugoptionen')+' am Reisetag':'Keine Flugoption am Reisetag'}</span><button data-action="fc-clear" aria-label="Streckenauswahl schließen">×</button></div><div class="fc-route-title"><h2>${E(names[s.from])} <span>→</span> ${E(names[s.to])}</h2><button data-action="fc-swap" aria-label="Richtung tauschen">⇄</button></div><div class="fc-route-codes"><strong>${E(names[s.from])}</strong> <b>${E(s.from)}</b><span>→</span><strong>${E(names[s.to])}</strong> <b>${E(s.to)}</b><span class="fc-route-sub">${snap.selected?E(core.timeDuration(snap.selected.minutes))+" · ":""}${snap.view.list.length?snap.view.list.filter(i=>i.stops===0).length+' nonstop · '+snap.view.list.filter(i=>selection.eligible(i,s.cabin,s.party)).length+' verfügbar':'Flugplan nach Datum'}</span></div></header>`:`<div class="fc-side-head"><span class="fc-status">${E(core.fmtDate(s.date,true))}</span><h2>${E(names[s.from])}</h2><p>${directCount} Direktziele · ${snap.targets.size} erreichbare Ziele</p>${s.region?`<button class="fc-textbtn" data-action="fc-clear">← Alle Ziele</button><p class="fc-region-filter">Zielgebiet: ${E(s.region)}</p>`:''}</div>`;
 const best=snap.view.cheapest,booking=s.to?`<div class="fc-book-dock"><div class="fc-book-options"><label>Reise<select id="fc-trip"><option value="one" ${s.trip==='one'?'selected':''}>Einfach</option><option value="round" ${s.trip==='round'?'selected':''}>Hin & Rück</option></select></label><label>Reisende<select id="fc-party">${[1,2,3,4,5,6,7,8,9].map(n=>`<option value="${n}" ${n===s.party?'selected':''}>${n} Erw.</option>`).join('')}</select></label><label>Klasse<select id="fc-cabin"><option value="economy" ${s.cabin==='economy'?'selected':''}>Economy</option><option value="business" ${s.cabin==='business'?'selected':''}>Business</option></select></label></div>${s.trip==='round'?`<label class="fc-return">Rückflugdatum<input type="date" id="fc-return" value="${s.returnDate}" min="${s.date}" max="${MAX}"></label>`:''}<button class="fc-price-cta" data-action="fc-book" ${best?'':'disabled'}><span>Preise ansehen</span>${best?`<b>ab ${euro(selection.price(best,s.cabin||'economy'))} →</b>`:'<b>→</b>'}</button><small>Preis pro Person, Hinflug · Simulation</small></div>`:'';
 return `<section class="fc-page ${overview?"fc-overview":""} ${s.full?"fc-wide":""}"><header class="fc-masthead"><a class="fc-brand" href="#/home" aria-label="Molliair Startseite">molli<span>air</span></a><h1>Flight Connections</h1><nav aria-label="Streckenexplorer"><a href="#/timetable">Wochenflugplan</a><a href="#/network-planning">Netzplanung</a><a class="fc-back" href="#/home">Zur Airline ↗</a></nav></header><div class="fc-workspace"><aside class="fc-sidebar ${s.to?'fc-route-mode':''}"><div class="fc-airports" ${s.to?"hidden":""}><label>Abflugflughafen<select id="fc-from">${overview?'<option value="" selected disabled>Abflug wählen</option>':""}${options(data,s,overview?"":s.from)}</select></label><button class="fc-swap" data-action="fc-swap" ${s.to?'':'disabled'} aria-label="Flughäfen tauschen">⇄</button><label>Zielflughafen<select id="fc-to" ${overview?"disabled":""}>${options(data,s,s.to,true)}</select></label></div>${routeHead}<div class="fc-sidebar-scroll">${overview?data.airports.slice().sort((a,b)=>a.name.localeCompare(b.name,'de')).map(a=>`<button class="fc-dest" data-action="fc-target" data-code="${a.code}"><span>${E(a.name)}</span><b>${a.code}</b></button>`).join(''):s.to?renderCalendar(data,core,selection,s,asOf,reservations)+booking+renderTimetable(core,selection,s,snap,names,operators)+`<div class="fc-more"><strong>Mehr Informationen</strong><button data-action="fc-clear">Flüge ab ${E(names[s.from])} (${s.from})</button><button data-action="fc-origin" data-code="${s.to}">Flüge ab ${E(names[s.to])} (${s.to})</button><a href="#/timetable">Wochenflugplan ↗</a></div>`:targetList||'<p class="fc-empty">Keine Verbindungen unter diesen Filtern.</p>'}</div></aside><div class="fc-map-column"><div class="fc-filters"><a class="fc-home" href="#/home" title="Zur Airline">‹ molliair</a><label>Daten<input id="fc-date" type="date" value="${s.date}" min="${min}" max="${MAX}"></label><label>Fluggesellschaften<select id="fc-scope"><option value="all" ${s.scope==='all'?'selected':''}>Alle Airlines</option><option value="arg" ${s.scope==='arg'?'selected':''}>Molliair Group</option><option value="partner" ${s.scope==='partner'?'selected':''}>Mit Fremdairline</option></select></label><label>Zwischenstopps<select id="fc-stops">${[0,1,2].map(n=>`<option value="${n}" ${s.stops===n?'selected':''}>${n===0?'Nur direkt':'Bis zu '+n+' Umstieg'+(n===1?'':'e')}</option>`).join('')}</select></label><label>Abflugzeit<select id="fc-window">${[['all','Alle Zeiten'],['morning','00–12 Uhr'],['afternoon','12–18 Uhr'],['evening','18–24 Uhr']].map(([value,label])=>`<option value="${value}" ${(s.window||'all')===value?'selected':''}>${label}</option>`).join('')}</select></label><button class="fc-wide-toggle" data-action="fc-full" aria-pressed="${!!s.full}">Vollständige Karte <i></i></button></div>${map(data,s,snap,geography)}<p class="fc-footnote">Planzeiten und Buchung aus demselben Flugplan · gemeinsame Modellzeit · Fremdairlines: keine bestätigte gemeinsame Ticketierung.</p></div></div></section>`;
}
const api={MODEL,REGIONS,COUNTRY,pos,anchor,MIN,MAX,dateMin,makeState,query,snapshot,routeView,path,map,attach,mapScale,zoom,focusRoute,chooseMonth,monthShift,monthData,groupFlights,render};root.MolliairConnections=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
