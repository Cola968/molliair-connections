const test=require('node:test'),assert=require('node:assert/strict'),D=require('../data'),C=require('../airline-core'),F=require('../selection'),M=require('../connections'),G=require('../connections-geography');
const asOf='2026-11-23';
test('paper map has exactly the traced countries and marked places; unknown positions are not invented',()=>{
 assert.deepEqual(G.geography.map(g=>g.name).sort(),['Brasilien','Madagaskar','Mialand','Molliland','Stachelland','USA','Venezuela']);
 assert.deepEqual(Object.keys(M.MODEL).sort(),['MBG','MHF','MHH','MOL','MST','STC']);
 assert.deepEqual(M.pos('MOL'),G.transform(888,316));
 // Real airports have their own schematic position.
 for(const c of ['MIA','JFK','BOS','IAD','ATL','CCS','BEL','FOR','REC','GRU','TNR','YYZ','PTY','BGI','POS','KIN','GEO'])assert.ok(M.REAL[c]&&!M.MODEL[c],c);
 assert.equal(new Set(Object.values(M.REAL).map(String)).size,17);
 for(const a of D.airports)assert.ok(M.pos(a.code),a.code);
 assert.ok(['MOL','MBG','MHH'].every(c=>M.pos('MHF')[1]<M.pos(c)[1]));const at=Object.fromEntries(D.airports.map(a=>[a.code,a]));assert.ok(['MOL','MBG','MHH'].every(c=>at.MHF.y<at[c].y));
 assert.ok(M.pos('MBG')[0]<M.pos('MOL')[0]);assert.ok(M.pos('STC')[0]>M.pos('MOL')[0]);assert.ok(M.pos('MST')[1]>M.pos('STC')[1]);
 const s=M.makeState(),snap=M.snapshot(D,C,F,s,asOf),html=M.map(D,s,snap);
 assert.match(html,/Originalkarte vom 23.11.2026/);assert.doesNotMatch(html,/Natural Earth|EUROPA|ATLANTIK|MODELLREGION/);assert.match(html,/data-region="USA"/);
});
test('direct destinations exactly match dated flight board across all seasons and every airport',()=>{
 for(const date of ['2026-11-27','2027-03-27','2027-03-28','2027-05-31','2027-06-01','2027-07-05','2027-09-30','2027-10-01','2027-10-30','2027-10-31','2028-01-10','2028-03-25']){
  const board=C.dateFlights(D,date,{includeOtherAirlines:true});
  for(const {code:from} of D.airports)for(const scope of ['all','arg','partner']){
   const s={...M.makeState(),from,date,scope},snap=M.snapshot(D,C,F,s,asOf);
   const expected=board.filter(l=>l.from===from&&(scope==='all'||(scope==='arg')===['ML','MC'].includes(l.carrier)));
   assert.equal([...snap.targets.values()].reduce((n,v)=>n+v.direct.length,0),expected.length,date+' '+from+' '+scope);
   for(const [to,v] of snap.targets){for(const i of v.direct){const f=expected.find(f=>f.id===i.legs[0].id.split('@')[0]);assert.ok(f);assert.equal(i.to,to);assert.equal(i.depart,f.depart);assert.equal(i.arrive,f.arrive);assert.equal(i.arriveDate,f.arriveDate);}}
  }
 }
});
test('connecting map cards and booking result selection match precisely',()=>{
 for(const date of ['2026-11-27','2027-03-28','2027-07-05','2027-10-31','2028-01-10','2028-03-25'])for(const from of ['MIA','MBG','MOL','STC'])for(const scope of ['all','arg','partner']){
  const s={...M.makeState(),from,date,scope,stops:2};
  const snap=M.snapshot(D,C,F,s,asOf);
  for(const [to,v] of snap.targets){
   const q=C.search(D,from,to,date,{asOf,airlineScope:scope,maxStops:2,limit:Infinity,sort:'time'});
   assert.deepEqual(v.all,q);
   for(const i of v.all){assert.equal(i.minutes,i.legs.at(-1).arriveMinute-i.legs[0].departMinute);for(const [k,l] of i.legs.entries()){
    const f=C.dateFlights(D,l.departDate,{includeOtherAirlines:true}).find(x=>x.id===l.id.split('@')[0]);assert.ok(f);assert.equal(l.depart,f.depart);assert.equal(l.arrive,f.arrive);assert.equal(l.arriveDate,f.arriveDate);
    if(k)assert.equal(i.connectionMinutes[k-1],l.departMinute-i.legs[k-1].arriveMinute);
   }}
  }
 }
 const s={...M.makeState(),from:'MIA',to:'MBG',date:'2026-11-27',stops:2};
 const v=M.snapshot(D,C,F,s,asOf),expected=F.select(C.search(D,s.from,s.to,s.date,{asOf,airlineScope:s.scope,maxStops:s.stops,limit:Infinity}),{party:1,mode:'time'});
 assert.deepEqual(v.view.list,expected.list);
 const html=M.render(D,C,F,s,asOf,[],G);assert.ok(html.includes('03:45'));assert.ok(html.includes('10:50'));assert.ok(html.includes('Umstieg in Mollicity'));assert.ok(html.includes('Originalkarte vom 23.11.2026'));
});
test('inactive and out-of-range services cannot create phantom paths',()=>{
 for(const date of ['2027-05-01','2027-10-04','2028-01-10']){const s={...M.makeState(),date,to:'ATL'};const snap=M.snapshot(D,C,F,s,asOf);assert.equal(snap.raw.length,0);assert.equal(snap.selected,null)}
 assert.equal(M.query(D,C,{...M.makeState(),to:'MIA',date:'2028-03-26'},asOf).length,0);
});
test('network UI preserves exact date, direction, stops, airline scope, and displayed itinerary on booking handoff',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path'),els={},handlers={},loc={hash:'#/network'},errors=[];
 const e=id=>els[id]??={id,innerHTML:'',textContent:'',value:'',hidden:false,open:false,addEventListener(){},classList:{add(){},remove(){},toggle(){}},setAttribute(){},showModal(){this.open=true},close(){this.open=false}};
 const doc={getElementById:e,body:e('body'),addEventListener:(k,f)=>handlers[k]=f,querySelector:()=>null};
 const win={FLIGHT_DATA:D,AirlineCore:C,MolliairInventory:require('../inventory'),RouteLogic:require('../logic'),MolliairNews:require('../newsroom'),MolliairTimetable:require('../timetable'),MolliairSelection:F,MolliairPhotos:require('../destination-photos'),MolliairConnections:M,MolliairGeography:G,addEventListener(){},scrollTo(){},print(){}};
 const ctx={window:win,document:doc,location:loc,console:{...console,error:(...x)=>errors.push(x.map(String).join(' '))},setTimeout:()=>0,clearTimeout(){},localStorage:{getItem:()=>null,setItem(){}}};
 vm.runInNewContext(fs.readFileSync(path.join(__dirname,'../airline.js'),'utf8'),ctx);
 const app=win.MolliairApp;
 assert.match(e('app').innerHTML,/Flight Connections/);
 handlers.click({target:{closest:()=>({dataset:{action:'fc-region',region:'USA'}})}});assert.equal(app.STATE.connections.region,'USA');assert.match(e('app').innerHTML,/Zielgebiet: USA/);
 handlers.click({target:{closest:()=>({dataset:{action:'fc-clear'}})}});assert.equal(app.STATE.connections.region,'');
 for(const [id,value] of [['fc-from','MIA'],['fc-to','MBG'],['fc-date','2026-11-27'],['fc-stops','2'],['fc-scope','arg'],['fc-trip','one']])handlers.change({target:{id,value}});
 assert.match(e('app').innerHTML,/03:45/);assert.match(e('app').innerHTML,/10:50/);
 handlers.click({target:{closest:()=>({dataset:{action:'fc-month',month:'2026-12'}})}});assert.ok(app.STATE.connections.date.startsWith('2026-12-'));assert.equal(app.STATE.connections.calendarMonth,'2026-12');assert.ok(M.snapshot(D,C,F,app.STATE.connections,asOf).view.list.length>0);
 handlers.click({target:{closest:()=>({dataset:{action:'fc-date',date:'2026-11-27'}})}});assert.equal(app.STATE.connections.calendarMonth,'2026-11');
 handlers.click({target:{closest:()=>({dataset:{action:'fc-timetable'}})}});assert.equal(app.STATE.connections.timetable,false);
 handlers.click({target:{closest:()=>({dataset:{action:'fc-timetable'}})}});assert.equal(app.STATE.connections.timetable,true);
 handlers.click({target:{closest:()=>({dataset:{action:'fc-book'}})}});
 assert.equal(loc.hash,'#/results');assert.equal(app.STATE.form.from,'MIA');assert.equal(app.STATE.form.to,'MBG');assert.equal(app.STATE.form.dateOut,'2026-11-27');assert.equal(app.STATE.form.trip,'one');assert.equal(app.STATE.airlineScope,'arg');assert.equal(app.STATE.connectionFilter,'all');
 app.render();assert.match(e('app').innerHTML,/03:45/);assert.match(e('app').innerHTML,/10:50/);assert.deepEqual(errors,[]);
 loc.hash='#/network';app.render();
 for(const [id,value] of [['fc-from','MOL'],['fc-to','MBG'],['fc-date','2027-07-05'],['fc-stops','0'],['fc-window','afternoon'],['fc-trip','round'],['fc-party','2'],['fc-cabin','business'],['fc-return','2027-07-12']])handlers.change({target:{id,value}});
 handlers.click({target:{closest:()=>({dataset:{action:'fc-book'}})}});
 assert.equal(app.STATE.form.trip,'round');assert.equal(app.STATE.form.adults,2);assert.equal(app.STATE.form.dateIn,'2027-07-12');assert.equal(app.STATE.resultCabin,'business');assert.equal(app.STATE.resultWindow,'afternoon');assert.equal(app.STATE.booking.fare,'BUSINESS');
 loc.hash='#/network-planning';app.render();assert.match(e('app').innerHTML,/Unser Streckennetz/);
});
test('monthly calendar counts exact searched flights, including date boundaries and leap days',()=>{
 const s={...M.makeState(),to:'MBG',calendarMonth:'2027-07',party:2,cabin:'business'};
 const month=M.monthData(D,C,F,s,asOf);
 assert.equal(month.days.length,31);assert.equal(month.offset,3);
 for(const day of month.days){const raw=M.query(D,C,s,asOf,[],s.to,day.date);const view=M.routeView(F,raw,s);assert.equal(day.planned,raw.length);assert.equal(day.count,view.list.length);assert.equal(day.available,view.list.filter(i=>F.eligible(i,s.cabin,s.party)).length)}
 const feb=M.monthData(D,C,F,{...s,calendarMonth:'2028-02'},asOf);assert.equal(feb.days.length,29);
 const end=M.monthData(D,C,F,{...s,calendarMonth:'2028-03'},asOf);assert.equal(end.days[24].allowed,true);assert.equal(end.days[25].allowed,false);
 const start=M.monthData(D,C,F,{...s,calendarMonth:'2026-11'},asOf);assert.equal(start.days[21].allowed,false);assert.equal(start.days[22].allowed,true);
 const snap=M.snapshot(D,C,F,s,asOf),groups=M.groupFlights(snap.view.list);
 assert.equal(groups.flatMap(g=>g.items).length,snap.view.list.length);
 for(const g of groups)assert.deepEqual(g.items.map(F.dep),g.items.map(F.dep).sort((a,b)=>a-b));
});
test('scheduled duration and arrival are fixed to the canonical rotation, with no duplicate physical departures',()=>{
 const logic=require('../logic');let checked=0;
 for(let date=M.MIN;date<=M.MAX;date=C.dateShift(date,1)){
  const rows=C.dateFlights(D,date,{includeOtherAirlines:true}),seen=new Set();
  for(const f of rows){const r=D.routes.find(r=>r.id===f.routeId);assert.equal(f.duration,r.duration,date+' '+f.id);assert.equal(f.arrive,logic.fmtTime(f.departMinute+r.duration));
   const key=[f.carrier,f.flightNo,f.from,f.to,f.depart].join('|');assert.ok(!seen.has(key),date+' '+key);seen.add(key);checked++;
  }
 }
 assert.ok(checked>10000);
 const m={...M.makeState(),from:'MIA',to:'MBG',date:'2026-11-27',stops:2};
 for(const all of [false,true]){
  const s={...m,all},snap=M.snapshot(D,C,F,s,asOf),day=M.monthData(D,C,F,s,asOf).days.find(d=>d.date===s.date);
  assert.equal(day.count,snap.view.list.length);assert.equal(day.planned,snap.raw.length);
  assert.equal(M.groupFlights(snap.view.list).flatMap(g=>g.items).length,day.count);
  assert.equal((M.render(D,C,F,s,asOf,[],G).match(/class="fc-schedule-row /g)||[]).length,day.count);
  assert.equal(new Set(snap.view.list.map(i=>i.id)).size,day.count);
 }
});

test('month changes synchronize calendar, selected service day and route options; focus preserves original map coordinates',()=>{
 const s={...M.makeState(),to:'MST',date:'2027-07-05',calendarMonth:'2027-07'};
 assert.equal(M.chooseMonth(D,C,F,s,asOf,[],'2028-03'),true);
 assert.ok(s.date.startsWith('2028-03-'));assert.ok(s.date<=M.MAX);
 const snap=M.snapshot(D,C,F,s,asOf);assert.ok(snap.view.list.length>0);
 const days=M.monthData(D,C,F,s,asOf).days;assert.equal(days.find(d=>d.date===s.date).count,snap.view.list.length);
 const html=M.render(D,C,F,s,asOf,[],G);assert.match(html,new RegExp('id="fc-date" type="date" value="'+s.date+'"'));assert.ok(html.includes(C.fmtDate(s.date,true)));assert.match(html,new RegExp('data-date="'+s.date+'" aria-pressed="true"'));
 M.focusRoute(s,snap);const [x,y,w,h]=s.view;assert.ok(w< G.width);for(const code of [s.from,s.to]){const [px,py]=M.pos(code);assert.ok(px>=x&&px<=x+w&&py>=y&&py<=y+h);}
 const fixed=s.date;assert.equal(M.chooseMonth(D,C,F,s,asOf,[],'2028-04'),false);assert.equal(s.date,fixed);
});
test('departure window applies equally to map, calendar, timetable and booking selection',()=>{
 const s={...M.makeState(),to:'MBG',date:'2027-07-05',window:'afternoon'};
 const snap=M.snapshot(D,C,F,s,asOf);const raw=C.search(D,s.from,s.to,s.date,{maxStops:0,airlineScope:'all',asOf,limit:Infinity});const expected=F.select(raw,{party:1,mode:'time',departWindow:'afternoon'});
 assert.deepEqual(snap.view.list,expected.list);assert.ok(snap.view.list.length>0);assert.ok(snap.view.list.every(i=>i.legs[0].departMinute>=720&&i.legs[0].departMinute<1080));
 assert.equal(M.monthData(D,C,F,s,asOf).days.find(d=>d.date===s.date).count,expected.list.length);
});

test('zoom changes label size without altering geographic anchors, and selected path has a directional midpoint',()=>{
 const s={...M.makeState(),to:'MST',focusPending:true};const snap=M.snapshot(D,C,F,s,asOf);M.focusRoute(s,snap);
 const attrs=new Map([['x','114'],['y','217']]),cattrs=new Map([['cx','100'],['cy','200']]);
 const label={getAttribute:k=>attrs.get(k),setAttribute:(k,v)=>attrs.set(k,v),hasAttribute:k=>attrs.has(k)},circle={getAttribute:k=>cattrs.get(k)};
 const props=new Map(),svg={getBoundingClientRect:()=>({width:1200,height:800}),style:{setProperty:(k,v)=>props.set(k,v)},querySelectorAll:()=>[{querySelector:k=>k==='circle'?circle:label}]};
 M.mapScale(s,svg);const k=Number(props.get('--fc-unit'));assert.ok(k<1);assert.equal(Number(attrs.get('x')),100+14*k);assert.equal(cattrs.get('cx'),'100');
 const html=M.map(D,s,snap);assert.match(html,/marker-mid="url\(#fc-arrow\)"/);assert.match(M.path('MOL','MST',true),/Q.*Q/);
});
test('dated supplements have paired returns and match the booking calendar',()=>{
 for(const [date,to,no] of [['2027-04-18','ATL','ML9800'],['2027-07-06','MST','ML9400'],['2027-07-16','MST','ML9402'],['2027-08-12','MST','ML9404'],['2027-08-28','MST','ML9406']]){
  const pair=C.dateFlights(D,date).filter(l=>l.serviceType&&[l.from,l.to].includes(to));
  assert.equal(pair.length,2);
  assert.equal(pair[1].from,to);assert.equal(pair[1].to,'MOL');
  assert.ok(pair[1].departMinute>=pair[0].arriveMinute+45);
  const s={...M.makeState(),to,date};
  const days=M.monthData(D,C,F,s,asOf).days;
  const flights=days.flatMap(day=>day.flights).filter(i=>i.flightNo===no);
  assert.deepEqual(flights.map(i=>[i.date,i.depart,i.arrive]),[[date,pair[0].depart,pair[0].arrive]]);
  if(to==='ATL')assert.equal(days.filter(d=>d.count).length,1);
  if(no==='ML9402')assert.equal(days[15].count,2);
 }
});
test('all charter and extra flights fit the existing fleet, turn times and paper map',()=>{
 const O=require('../ops-core'),a=O.events(D,C,'2026-11-23',489);
 for(let d='2026-11-23';d<'2028-03-20';d=C.dateShift(d,7)){const t=O.fleet(O.events(D,C,d,7,1));assert.ok(t.filter(x=>x.type==='E190-E2').length<=3&&t.filter(x=>x.type==='E195-E2').length<=5,d);assert.ok(t.every(x=>x.legs.every((f,i)=>!i||(f.ground>=O.turn(x.type)&&x.legs[i-1].to===f.from))),d);}
 const extra=a.filter(f=>f.serviceType);assert.ok(extra.length>=60);assert.equal(new Set(extra.map(f=>f.date+f.flightNo)).size,extra.length);
 for(const f of extra)assert.ok(M.pos(f.from)&&M.pos(f.to),f.flightNo);
 assert.equal(O.spacingConflicts(a).filter(x=>x.b.date<='2028-03-25').length,0);
});
test('seasonal pauses withdraw whole rotations only inside their window',()=>{
 const count=(date,from,to)=>C.dateFlights(D,date).filter(f=>f.from===from&&f.to===to&&!f.serviceType).length;
 assert.equal(count('2027-09-14','MOL','MIA'),count('2027-09-07','MOL','MIA')-1);
 assert.equal(count('2027-09-15','MIA','MOL'),count('2027-09-08','MIA','MOL')-1);
});
