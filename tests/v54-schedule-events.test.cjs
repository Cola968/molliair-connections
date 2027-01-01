const test=require('node:test'),assert=require('node:assert/strict'),D=require('../data'),C=require('../airline-core'),O=require('../ops-core'),S=require('../schedule-events'),I=require('../inventory');
const days=(a,b)=>{const o=[];for(let d=a;d<=b;d=C.dateShift(d,1))o.push(d);return o;};
const n=(d,a,b)=>C.dateFlights(D,d).filter(f=>f.from===a&&f.to===b).length;
// Weekly frequencies per direction from the network brief: [carrier, from, to, summer, winter]
const NET=[['ML','MOL','MBG',28,21],['ML','MOL','MHH',2,2],['ML','MOL','STC',6,6],['ML','MOL','MST',4,4],['ML','MOL','MIA',14,10],['ML','MOL','JFK',4,4],['ML','MOL','BOS',3,3],['ML','MOL','IAD',3,3],['ML','MOL','ATL',3,0],['ML','MOL','BEL',4,4],['ML','MOL','TNR',3,3],['ML','MBG','MIA',1,0],
 ['AA','MOL','MIA',7,7],['AA','MOL','BOS',3,0],['SA','MOL','STC',6,6],['SR','MBG','STC',2,2],['SR','MHH','STC',1,1],['LA','MOL','GRU',7,7],['LA','MOL','FOR',3,0],['AD','MOL','BEL',4,4],['AD','MOL','REC',3,3],['CM','MOL','PTY',7,7],['BW','MOL','BGI',3,3],['BW','MOL','POS',3,3],['BW','MBG','BGI',3,0],['AC','MOL','YYZ',4,0],['MD','MOL','TNR',2,2],['SC','MHH','BGI',1,0],['SC','MHF','BGI',2,0],['CL','MHF','STC',2,2]];
test('weekly pattern equals the network brief in both directions and seasons, without further routes',()=>{
 for(const [season,i] of [['summer',3],['winter',4]]){
  const got={};for(const f of C.networkFlights(D,2027,season)){const k=f.carrier+' '+f.from+'-'+f.to;got[k]=(got[k]||0)+1;}
  const want={};for(const r of NET)if(r[i]){want[r[0]+' '+r[1]+'-'+r[2]]=r[i];want[r[0]+' '+r[2]+'-'+r[1]]=r[i];}
  assert.deepEqual(got,want,season);
 }
});
test('Molliburg has three or four daily rotations in S27 and W27/28, never fewer, and both levels occur',()=>{
 for(const [a,b] of [['2027-03-28','2027-10-30'],['2027-11-01','2028-03-25']]){
  const c=days(a,b).map(d=>n(d,'MOL','MBG'));assert.ok(c.every(x=>x===3||x===4),a);assert.ok(c.filter(x=>x===3).length>=10);assert.ok(c.filter(x=>x===4).length>=10);
 }
});
test('a few charters start at Molliburg and use an aircraft that is brought in and taken home the same day',()=>{
 const own=days('2027-03-28','2028-03-25').flatMap(d=>C.dateFlights(D,d)).filter(f=>f.from==='MBG'&&f.serviceType==='Charter');
 assert.ok(own.length>=5&&own.length<=15);assert.ok(own.every(f=>['KIN','CCS','TNR'].includes(f.to)));
 for(const f of own){const x=C.dateFlights(D,f.departDate),back=x.find(g=>g.from===f.to&&g.to==='MBG');assert.ok(back.departMinute>=f.arriveMinute+35);
  assert.ok(x.some(g=>g.from==='MOL'&&g.to==='MBG'&&g.serviceType&&g.arriveMinute+35<=f.departMinute));assert.ok(x.some(g=>g.from==='MBG'&&g.to==='MOL'&&g.serviceType&&g.departMinute>=back.arriveMinute+35));}
});
test('the whole horizon is flown by 3 E190-E2 and 5 E195-E2 with turn times and aircraft in the right place',()=>{
 const own=O.events(D,C,'2026-11-23',489).filter(O.isOwn).sort((a,b)=>a.dep-b.dep||a.key.localeCompare(b.key)),tails=[];
 for(const f of own){let t=tails.filter(t=>t.type===f.aircraft&&t.at===f.from&&t.ready<=f.dep).sort((a,b)=>b.ready-a.ready)[0];if(!t){t={type:f.aircraft};tails.push(t);}t.at=f.to;t.ready=f.arr+O.turn(f.aircraft);}
 assert.equal(tails.filter(t=>t.type==='E190-E2').length,3);assert.equal(tails.filter(t=>t.type==='E195-E2').length,5);
});
test('dated changes are deterministic, all take effect, and aircraft changes carry the seat count',()=>{
 for(const [d,rows] of Object.entries(S.specials))for(const [id,out,back,no] of rows){const x=C.dateFlights(D,d);for(const [k,m] of [[no,out],[no+1,back]])assert.ok(x.some(f=>f.flightNo==='ML'+k&&f.routeId===id&&f.departMinute===m),d+' '+no);}
 for(const [d,rows] of Object.entries(S.swaps))for(const [id,dep,type] of rows){const f=C.dateFlights(D,d).filter(f=>f.routeId===id&&f.outDepart===dep&&!f.serviceOffset);assert.equal(f.length,2,d);for(const g of f){assert.equal(g.aircraft,type);assert.equal(g.seats,132);assert.equal(I.inventory(g,d,'2026-11-27').capacity,g.business?120:132);}}
 for(const [a,b,id,dep,wd] of S.pauses){let hit=0;for(const d of days(a,b)){if(!wd.includes(C.dateDay(d)))continue;hit++;assert.ok(!C.dateFlights(D,d,{includeOtherAirlines:true}).some(f=>f.routeId===id&&f.outDepart===dep&&!f.serviceOffset),d+id);}assert.ok(hit>0);}
 assert.deepEqual(C.dateFlights(D,'2027-09-14',{includeOtherAirlines:true}),C.dateFlights(D,'2027-09-14',{includeOtherAirlines:true}));
});
test('planning pages and dated flights agree: the reference weeks carry the unchanged weekly pattern',()=>{
 for(const [start,season] of [['2027-06-07','summer'],['2028-01-10','winter']]){
  const key=f=>[f.day,f.flightNo,f.from,f.to,f.depart,f.aircraft].join('|'),dated=days(start,C.dateShift(start,6)).flatMap(d=>C.dateFlights(D,d,{includeOtherAirlines:true}).map(f=>key({...f,day:C.dateDay(d)}))).sort();
  assert.deepEqual(dated,C.networkFlights(D,2027,season).map(key).sort());
 }
});
test('connections are labelled protected only when one airline carries the whole trip',()=>{
 const all=C.search(D,'MBG','MIA','2027-06-07',{airlineScope:'all',limit:Infinity});
 const kinds=new Set(all.map(i=>C.transferType(i)));assert.ok(kinds.has('Geschützter Umstieg')&&kinds.has('Selbstständiger Transfer'));
 for(const i of all)if(i.stops)assert.equal(C.transferType(i)==='Geschützter Umstieg',new Set(i.legs.map(l=>l.carrier)).size===1);
});
test('"Alle" lists exactly the published nonstop markets and opens a month with flights',()=>{
 const M=require('../connections'),F=require('../selection'),asOf='2026-11-27',s={...M.makeState(),overview:false},snap=M.snapshot(D,C,F,s,asOf),want=new Map();
 for(const d of days(asOf,'2028-03-25'))for(const f of C.dateFlights(D,d,{includeOtherAirlines:true}))if(f.from==='MOL')want.set(f.to,(want.get(f.to)||0)+1);
 assert.deepEqual(Object.keys(snap.direct).sort(),[...want.keys()].sort());
 for(const [to,n] of want)assert.equal(Object.values(snap.direct[to].months).reduce((a,b)=>a+b,0),n,to);
 const k={...s,from:'MBG',to:'KIN'};M.jumpToService(D,C,F,k,asOf,[]);assert.ok(M.snapshot(D,C,F,k,asOf).view.list.length>0);
 const t={...k,date:'2027-07-05',dateSet:true};M.jumpToService(D,C,F,t,asOf,[]);assert.equal(t.date,'2027-07-05');
});
