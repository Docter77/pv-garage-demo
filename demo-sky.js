import SunCalc from './garage/suncalc-1.9.0.esm.js';
import {GARAGE_MODEL,calculateShade,shadedMaximum,sunVector} from './garage/garage-pv-shade-v1.js';

export function moonLightPath({ illumination, waxing }) {
    if (!Number.isFinite(illumination) || illumination <= 0) return "";
    const limb = waxing ? 1 : 0;
    const t = Math.round((2 * illumination - 1) * 1000) / 1000;
    const sweep = t > 0 ? limb : 1 - limb;
    const edge = t === 0 ? "L0 -1" : `A${Math.abs(t)} 1 0 0 ${sweep} 0 -1`;
    return `M0 -1 A1 1 0 0 ${limb} 0 1 ${edge} Z`;
  }

// The same fictional building and sun direction drive both displays.
const cache=new Map();
export function solarSample(time,location,buildings,weather){
 const key=[time,location.id,buildings].join('/');
 let clear=cache.get(key);
 if(!clear){
  const sun=SunCalc.getPosition(new Date(time),location.latitude,location.longitude);
  const el=sun.altitude*180/Math.PI,az=(sun.azimuth*180/Math.PI+180)%360;
  const shade=calculateShade(buildings?GARAGE_MODEL:{...GARAGE_MODEL,surroundings:false},az,el);
  const vector=sunVector(az,el),pitch=GARAGE_MODEL.pitch*Math.PI/180;
  const side=sign=>{
   const cos=vector.y*Math.cos(pitch)+sign*vector.x*Math.sin(pitch);
   const incidence=Math.acos(Math.min(1,Math.max(-1,cos)))*180/Math.PI;
   const diffuse=2500*(1-Math.cos(sun.altitude));
   const raw=!shade?0:incidence>=80?diffuse:Math.max(diffuse,3000*cos);
   return {raw,max:shadedMaximum(raw,shade?.[sign>0?'east':'west'],el,incidence)};
  };
  clear={shade,east:side(1),west:side(-1),el};
  if(cache.size>=2400)cache.clear();
  cache.set(key,clear);
 }
 const factor=weather?.energy==='overcast'?.22:weather?.energy==='cloud'?.65:.96;
 const east=Math.round(clear.east.max*factor),west=Math.round(clear.west.max*factor);
 return {...clear,watts:{east,west},total:east+west,time};
}

// Synthetic 15-minute bins. Only rebuild when the anchor or the weather changes.
export function forecast(anchor,location,buildings,weather){
 const samples=Array.from({length:193},(_,i)=>solarSample(anchor+i*900000,location,buildings,weather));
 const peak=Math.max(...samples.map(s=>s.total));
 const scale=peak<=1000?1000:Math.ceil(peak/2000)*2000;
 const ys=samples.map(s=>98-96*s.total/scale);
 const line=ys.map((y,i)=>(i?'L':'M')+i+' '+y.toFixed(2)).join('');
 return step=>{
  const sample=samples[step],date=new Date(sample.time).toISOString();
  return {sample,timeline:{step,date:date.slice(5,10),clock:date.slice(11,16),
   temp:Math.round(9+sample.el*.2)+'',line,scale,night:sample.el<=0,area:line+'L192 98H0Z',
   marker:ys[step],peak:(peak/1000).toFixed(1)+' kW',value:(sample.total/1000).toFixed(1)+' kW'}};
 };
}

const destinations=['AMS','LHR','JFK','VIE','MAD','HEL','CPH','LIS','FRA','NBO','DXB','SIN','MUC','IST','HND','CDG'];
export function flights(location,tick){
 const t=Math.floor(Date.now()/1000);
 return {location_key:location.id,tracks:destinations.map((destination,i)=>({
  destination,points:[-2,-1,0].map(offset=>{
   const n=tick+offset,angle=i*360/destinations.length+location.longitude+n*1.6;
   return {az:(angle%360+360)%360,el:10+4*Math.sin(i*2.7+n*.08),t:t+30*offset};
  })
 }))};
}
