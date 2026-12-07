const test=require('node:test');
const assert=require('node:assert/strict');
const data=require('../data.js');
const core=require('../airline-core.js');
const logic=require('../logic.js');

test('published flight durations stay fixed across service dates and renders',()=>{
 const weeks=['2027-05-07','2027-05-14','2027-05-21','2027-05-28','2027-06-04','2027-06-11'];
 const observed=[];
 for(const day of weeks){
  const a=core.dateFlights(data,day).find(f=>f.routeId==='mol-mhh'&&f.from==='MOL');
  const b=core.dateFlights(data,day).find(f=>f.id===a.id);
  assert.equal(a.duration,b.duration,'duration must be stable for same flight and date');
  assert.equal(a.duration,data.routes.find(r=>r.id===a.routeId).duration,'dated service must use canonical planned duration');
  assert.equal(a.arriveMinute-a.departMinute,a.duration);
  assert.equal(a.arrive,logic.fmtTime(a.arriveMinute));
  observed.push(a.duration);
 }
 assert.equal(new Set(observed).size,1,'weekly timing must not fluctuate without a schedule change');
});

test('search itineraries show the same dated arrival times as flight-status board',()=>{
 const day='2027-05-17';
 const flight=core.dateFlights(data,day).find(f=>f.routeId==='mol-mhh'&&f.from==='MOL');
 const route=core.search(data,'MOL','MHH',day,{maxStops:0})
  .find(x=>x.legs[0].id.startsWith(flight.id+'@'));
 assert.ok(route);
 assert.equal(route.arrive,flight.arrive);
 assert.equal(route.minutes,flight.duration);
 assert.equal(route.legs[0].arriveDate,day);
});

test('return flights compute time by their own date and arrival stays after departure',()=>{
 const tripOut=core.search(data,'MOL','MHH','2027-05-07',{maxStops:0})[0];
 const tripBack=core.search(data,'MHH','MOL','2027-05-17',{maxStops:0})[0];
 assert.ok(tripOut&&tripBack);
 for(const leg of [...tripOut.legs,...tripBack.legs]){
  assert.equal(leg.arriveMinute-leg.departMinute,leg.duration);
  assert.equal(leg.duration,data.routes.find(r=>r.id===leg.routeId).duration);
 }
});