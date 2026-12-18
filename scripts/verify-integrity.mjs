import assert from 'node:assert/strict';
import { parseUsgsSeries, parseNormals, scoreWeather, buildDecision } from '../api/tahquamenon-falls.js';

const time = '2026-09-19T12:00:00.000-04:00';
const now = Date.parse('2026-09-19T13:30:00.000-04:00');
const feature = (overrides = {}) => ({type:'Feature',properties:{
  monitoring_location_id:'USGS-04045500',parameter_code:'00060',statistic_id:'00011',time,
  unit_of_measure:'ft^3/s',approval_status:'Provisional',value:'725',qualifier:null,...overrides
}});
const read = (flow, extra=[]) => parseUsgsSeries({type:'FeatureCollection',links:[],
  numberReturned:2+extra.length,features:[feature(flow),feature({parameter_code:'00065',
    value:'4.12',unit_of_measure:'ft',time:'2026-09-19T13:30:00.000-04:00'}),...extra]},now);
const river=read({},[feature({parameter_code:'00045',unit_of_measure:'in',value:null,qualifier:['SEASONAL']})]);
assert.equal(river.cfs,725);
assert.equal(river.gageHeightFt,4.12);
assert.equal(river.precipIn,null);
assert.equal(river.observedAt,time);
assert.equal(river.dischargeObservedAt,time);
assert.equal(river.stageObservedAt,'2026-09-19T13:30:00.000-04:00');
for (const patch of [{value:null},{value:''},{value:-999999},{qualifier:['Ice']},{unit_of_measure:'ft'},
  {time:'2026-09-19T10:00:00-04:00'},{time:'2026-09-19T14:00:00-04:00'},
  {monitoring_location_id:'USGS-04031000'},{statistic_id:'00003'}]) {
  const missing=read(patch);
  assert.equal(missing.cfs,null);
  assert.equal(missing.observedAt,null);
  assert.equal(missing.gageHeightFt,4.12);
}
assert.equal(read({},[feature()]).cfs,null);
assert.equal(read({value:'0'}).cfs,0);
const stats = (patch={})=>parseNormals({type:'FeatureCollection',next:null,features:[{type:'Feature',
  properties:{monitoring_location_id:'USGS-04045500',data:[{parameter_code:'00060',unit_of_measure:'ft^3/s',
    parent_statistic_id:'00003',values:[{time_of_year:'09-19',time_of_year_type:'day_of_year',
      approval_status:'approved',sample_count:72,computation:'percentile',percentiles:['5','25','50','75','95'],
      values:['240','300','500','780','1040'],...patch}]}]}}]},'09-19');
assert.equal(stats().median,500);
for (const patch of [{sample_count:4},{approval_status:'provisional'},{time_of_year:'09-18'},
  {values:[1,2,3,4,0]},{values:[1,2,null,4,5]},{percentiles:[5,25,50,50,95]}])assert.equal(stats(patch),null);

const unverifiedSafety = scoreWeather({ tempF: 62, windMph: 5, precipChance: 0, cloudCover: 45 }, [], false);
assert.equal(unverifiedSafety.safety, 70, 'Unverified alert feed must not be treated as clear');
const verifiedSafety = scoreWeather({ tempF: 62, windMph: 5, precipChance: 0, cloudCover: 45 }, [], true);
assert.equal(verifiedSafety.safety, 96);

const decision = buildDecision({
  river: { cfs: 725, observedAt: new Date().toISOString() },
  stats: { p05: 180, p25: 300, median: 500, p75: 800, p95: 1300 },
  weather: { tempF: 62, windMph: 5, precipChance: 10, cloudCover: 45, qpf24In: 0.1 },
  alerts: [],
  sourceHealth: { usgs: true, nws: true, nwsAlerts: false, openMeteo: true }
});
assert(decision.reasons.some(reason => /could not be verified/i.test(reason)), 'Decision must disclose unverified hazard status');
assert(decision.confidence < 100, 'Unverified alert feed must reduce confidence');
console.log('Tahquamenon live-source integrity checks passed');
