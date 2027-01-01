(function(root){
'use strict';
const logic=(typeof require==='function'&&typeof module!=='undefined'&&module.exports)?require('./logic.js'):root.RouteLogic;
const inventory=(typeof require==='function'&&typeof module!=='undefined'&&module.exports)?require('./inventory.js'):root.MolliairInventory;
const events=(typeof require==='function'&&typeof module!=='undefined'&&module.exports)?require('./schedule-events.js'):root.MolliairScheduleEvents;
const DAYS=['So','Mo','Di','Mi','Do','Fr','Sa'];
const PRICES={'mol-mbg':54,'mol-mhh':49,'mol-stc':85,'mol-mst':77,'mol-mia':239,'mol-jfk':269,'mol-bos':249,'mol-iad':259,'mol-atl':279,'mbg-mia':249,'mol-bel':189,'mol-tnr':162,'mol-ccs':149,'mol-geo':179,'mol-pty':179,'ml-mbg-ccs':192,'ml-mbg-kin':199,'ml-mbg-tnr':165};
const FARES={LIGHT:{label:'LIGHT',extra:0,cabin:8,checked:0,change:'Gegen Gebühr',seat:false},CLASSIC:{label:'CLASSIC',extra:39,cabin:8,checked:23,change:'Gegen Gebühr',seat:false},FLEX:{label:'FLEX',extra:89,cabin:12,checked:23,change:'Kostenlos',seat:true},BUSINESS:{label:'BUSINESS',extra:199,cabin:12,checked:32,change:'Kostenlos',seat:true}};
const ISO=/^\d{4}-\d{2}-\d{2}$/;
function parseDay(s){if(typeof s!=='string'||!ISO.test(s))return null;const d=new Date(s+'T12:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==s)return null;return d;}
const dateDay=s=>{const d=parseDay(s);return d?DAYS[d.getUTCDay()]:null};
function networkFlights(data,year,season='summer'){return logic.flightsFor(data,{year,season});}
function seasonForDate(s){
 if(s>='2027-03-28'&&s<='2027-10-30')return 'summer';
 if(s>='2027-10-31'&&s<='2028-03-25')return 'winter';
 return null;
}
// A return after midnight belongs to the rotation of the previous day.
const serviceDate=(f,day)=>dateShift(day,-(f.serviceOffset||0));
const matches=(f,date,[a,b,route,dep,days])=>date>=a&&date<=b&&f.routeId===route&&f.outDepart===dep&&days.includes(DAYS[parseDay(date).getUTCDay()]);
const paused=(f,day)=>{const date=serviceDate(f,day);return events.pauses.some(r=>matches(f,date,r));};
function adjust(f,day,route){
 const date=serviceDate(f,day),r=events.retimes.find(r=>matches(f,date,r)),s=events.swaps[date]?.find(([id,dep])=>f.routeId===id&&f.outDepart===dep);
 if(r){const depart=f.from===route.from?r[5]:r[6],[h,m]=depart.split(':').map(Number);f={...f,depart,departMinute:h*60+m};}
 return s?{...f,aircraft:s[2],seats:s[2]==='E195-E2'?132:106}:f;
}
// One airline (or the Molliair group) carries the whole trip: protected connection. Otherwise a self-transfer.
function transferType(it){if(it.legs.length<2)return 'Direktflug';const c=new Set(it.legs.map(l=>l.carrier==='MC'?'ML':l.carrier));return c.size===1?'Geschützter Umstieg':'Selbstständiger Transfer';}
function dateFlights(data,s,{includeOtherAirlines=false}={}){
 const d=parseDay(s);if(!d||d.getUTCFullYear()>2030||d.getUTCFullYear()<2026)return[];
 const opts=includeOtherAirlines?{}:{airlines:['ML','MC']};
 const select=(date)=>{const t=parseDay(date),season=seasonForDate(date);return logic.flightsFor(data,{year:t.getUTCFullYear()===2026||(t.getUTCFullYear()===2027&&date<'2027-03-28')?2026:t.getUTCFullYear()>=2030?2030:2027,day:DAYS[d.getUTCDay()],month:t.getUTCMonth()+1,...(season?{season}:{}),...opts});};
 // Return legs belong to the originating outbound service date across seasonal boundaries.
 let flights=select(s);
 if(data.seasonSchedules&&(seasonForDate(s)||data.legacySchedules&&s>='2026-11-23'&&s<'2027-03-28')){
   flights=flights.filter(f=>!f.serviceOffset).concat(select(dateShift(s,-1)).filter(f=>f.serviceOffset===1));
 }
 flights=flights.filter(f=>!paused(f,s)).map(f=>adjust(f,s,data.routes.find(r=>r.id===f.routeId)));
 for(const [routeId,out,back,number,serviceType] of events.specials[s]||[]){
  const route=data.routes.find(r=>r.id===routeId);if(!route)continue;
  for(const [i,departMinute] of [out,back].entries()){
   const flightNo='ML'+(number+i);
   flights.push({routeId,id:routeId+'-'+flightNo,carrier:'ML',flightNo,serviceType,
    from:i?route.to:route.from,to:i?route.from:route.to,day:dateDay(s),duration:route.duration,
    departMinute,depart:logic.fmtTime(departMinute),aircraft:route.aircraft,
    seats:route.seats,business:!!route.business,seasonal:true,serviceOffset:0,partner:null});
  }
 }
 return flights.map(f=>{
  const duration=f.duration,arriveMinute=f.departMinute+duration;
  return {...f,duration,arriveMinute,arrive:logic.fmtTime(arriveMinute),departDate:s,arriveDate:dateShift(s,Math.floor(arriveMinute/1440))};
 });
}
function numericPrice(legs,date){const d=parseDay(date);if(!d)return 0;const day=d.getUTCDate(),month=d.getUTCMonth();const fluct=1+(((day*7+month*11)%13)-6)*0.017;return Math.round(legs.reduce((s,l)=>s+(PRICES[l.routeId]||129),0)*fluct);}
function toItinerary(legs,date,airlineNames){
 const operators=[...new Set(legs.map(l=>airlineNames.get(l.carrier)||l.carrier))];
 const hasOtherAirlines=legs.some(l=>!['ML','MC'].includes(l.carrier));
 const first=legs[0],last=legs[legs.length-1];
 const connectionMinutes=legs.slice(1).map((f,i)=>f.departMinute-legs[i].arriveMinute);
 const viaAirports=legs.slice(0,-1).map(l=>l.to);
 return {id:legs.map(l=>l.id).join(':'),date,from:first.from,to:last.to,
  via:viaAirports[0]||null,viaAirports,stops:legs.length-1,legs,operators,hasOtherAirlines,
  depart:first.depart,arrive:last.arrive,departDate:first.departDate,arriveDate:last.arriveDate,
  minutes:last.arriveMinute-first.departMinute,connectionMinutes,
  overnight:legs.some(l=>l.departDate!==l.arriveDate)||legs.slice(1).some((l,i)=>l.departDate!==legs[i].arriveDate),
  longConnection:connectionMinutes.some(m=>m>=360),
  price:numericPrice(legs,date),flightNo:legs.map(l=>l.flightNo).join(' · '),
  carrier:legs.map(l=>l.carrier).join(' · '),business:legs.every(l=>l.business)};
}
/* Convert the repeating weekly model into dated, chronological flight instances.
   A connecting journey may require the next day. Time values are comparable
   absolute minutes relative to the searched departure date. */
function scheduledFlights(data,date,offset,includeOtherAirlines=false){
 const serviceDate=dateShift(date,offset),flights=dateFlights(data,serviceDate,{includeOtherAirlines});
 return flights.map(f=>{
  const departMinute=f.departMinute+offset*1440,arriveMinute=f.arriveMinute+offset*1440;
  return {...f,id:f.id+'@'+serviceDate,departDate:serviceDate,
   arriveDate:dateShift(date,Math.floor(arriveMinute/1440)),departMinute,arriveMinute};
 });
}
function search(data,from,to,date,{maxStops=2,sort='time',maxLayoverMinutes=1440,airlineScope='arg',asOf=null,reservations=[],limit=100,minDepartureMinute=0}={}){
 if(!parseDay(date)||(asOf&&(!parseDay(asOf)||date<asOf||date<'2026-11-23'||date>'2028-03-25'))||!data.airports.some(a=>a.code===from)||!data.airports.some(a=>a.code===to)||from===to)return [];
 const maxLegs=Math.min(3,Math.max(1,Number(maxStops)+1));
 const includeOtherAirlines=airlineScope==='all'||airlineScope==='partner';
 const airlineNames=new Map(data.airlines.map(a=>[a.id,a.name]));
 const departures=[scheduledFlights(data,date,0,includeOtherAirlines),scheduledFlights(data,date,1,includeOtherAirlines),scheduledFlights(data,date,2,includeOtherAirlines)].flat().filter(f=>!asOf||f.departDate<='2028-03-25');
 const byFrom=new Map();for(const f of departures){if(!byFrom.has(f.from))byFrom.set(f.from,[]);byFrom.get(f.from).push(f)}
 const out=[],seen=new Set(),connectionMin=data.routes.some(r=>data.seasonSchedules?.summer?.[r.id])?60:45,connectionMax=Math.max(connectionMin,Math.min(1440,Number(maxLayoverMinutes)||1440));
 const firstFlights=departures.filter(f=>f.from===from&&f.departDate===date&&f.departMinute>=minDepartureMinute);
 function explore(legs,visited){
  const last=legs[legs.length-1];
  if(last.to===to){
   const it=toItinerary(legs,date,airlineNames);if(asOf&&inventory){it.inventory=inventory.itinerary(it,asOf,reservations);it.businessInventory=inventory.itinerary(it,asOf,reservations,'business');it.price=Math.round(it.price*inventory.priceFactor({...it.inventory,lead:it.inventory.legs[0]?.lead??365}));}
   if(airlineScope==='partner'&&!it.hasOtherAirlines)return;
   if(!seen.has(it.id)){seen.add(it.id);out.push(it)}
   return;
  }
  if(legs.length>=maxLegs)return;
  for(const next of byFrom.get(last.to)||[]){
   if(visited.has(next.to))continue;
   const layover=next.departMinute-last.arriveMinute;
   if(layover<connectionMin||layover>connectionMax)continue;
   if(next.arriveMinute-legs[0].departMinute>36*60)continue;
   explore([...legs,next],new Set([...visited,next.to]));
  }
 }
 for(const first of firstFlights)explore([first],new Set([from,first.to]));
 const comparators={
  price:(a,b)=>a.price-b.price||a.minutes-b.minutes,
  arrival:(a,b)=>a.legs.at(-1).arriveMinute-b.legs.at(-1).arriveMinute||a.minutes-b.minutes,
  time:(a,b)=>a.legs[0].departMinute-b.legs[0].departMinute||a.minutes-b.minutes||a.price-b.price,
  latest:(a,b)=>b.legs[0].departMinute-a.legs[0].departMinute||a.minutes-b.minutes||a.price-b.price,
  duration:(a,b)=>a.minutes-b.minutes||a.price-b.price,
  recommended:(a,b)=>a.stops-b.stops||a.minutes-b.minutes||a.price-b.price
 };
 return out.sort(comparators[sort]||comparators.recommended).slice(0,Number.isFinite(limit)?Math.max(0,limit):undefined);
}
// The earliest return departure is at least 60 minutes after actual outbound arrival.
function returnThreshold(out,date,min=60){
 if(!out||!parseDay(date)||!parseDay(out.arriveDate))return 0;
 const last=out.legs.at(-1),clock=((last.arriveMinute%1440)+1440)%1440;
 return Math.max(0,Math.round((parseDay(out.arriveDate)-parseDay(date))/86400000)*1440+clock+min);
}
function validReturn(out,back,min=60){return !!(out&&back&&back.from===out.to&&back.to===out.from&&back.legs[0].departMinute>=returnThreshold(out,back.departDate,min));}
function nextAvailableDates(data,from,to,fromDate,{days=21,maxStops=2,airlineScope='arg'}={}){
 if(!parseDay(fromDate))return[];
 const found=[];
 for(let n=1;n<=days;n++){
  const date=dateShift(fromDate,n);
  const itineraries=search(data,from,to,date,{maxStops,airlineScope});
  if(itineraries.length)found.push({date,itinerary:itineraries.reduce((a,b)=>a.price<=b.price?a:b)});
  if(found.length>=4)break;
 }
 return found;
}
function passengersCount(p){const adults=Math.max(1,Number(p.adults)||1),children=Math.max(0,Number(p.children)||0),infants=Math.max(0,Number(p.infants)||0);return {adults,children,infants,count:adults+children,heads:adults+children+infants};}
function quote(itineraries,passengers,fare='LIGHT',extras={}){
 const p=passengersCount(passengers), f=FARES[fare]||FARES.LIGHT, dirs=itineraries.filter(Boolean);
 const legs=dirs.reduce((s,i)=>s+i.legs.length,0),base=Math.round(dirs.reduce((s,it)=>s+it.price,0)*(p.adults+p.children*.75))+p.infants*15*dirs.length;
 const tariff=legs*p.count*f.extra;
 const bags=(Number(extras.bags)||0)*29*dirs.length;
 const seats=f.seat?0:(Number(extras.seats)||0)*14;
 const meals=(Number(extras.meals)||0)*13;
 const priority=extras.priority?19*dirs.length:0;
 const total=base+tariff+bags+seats+meals+priority;
 return {base,tariff,bags,seats,meals,priority,total,legs,passengers:p,details:dirs.length+' Strecke(n) · '+legs+' Flugabschnitt(e)'};
}
function dateShift(s,delta){const d=parseDay(s);if(!d)return null;d.setUTCDate(d.getUTCDate()+delta);return d.toISOString().slice(0,10);}
function fmtDate(s,long=false){const d=parseDay(s);return d?new Intl.DateTimeFormat('de-DE',{day:'2-digit',month:long?'long':'short',year:'numeric',timeZone:'UTC',...(long?{weekday:'long'}:{})}).format(d):'–'};
function timeDuration(minutes){const m=Math.max(0,Number(minutes)||0);return `${Math.floor(m/60)} Std. ${String(m%60).padStart(2,'0')} Min.`;}
const api={DAYS,FARES,PRICES,parseDay,dateDay,seasonForDate,networkFlights,dateFlights,transferType,numericPrice,toItinerary,search,returnThreshold,validReturn,nextAvailableDates,quote,passengersCount,dateShift,fmtDate,timeDuration};root.AirlineCore=api;if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);
