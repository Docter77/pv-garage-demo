import {forecast,flights,moonLightPath,solarSample} from './demo-sky.js?v=20261219a';
import {GARAGE_MODEL} from './garage/garage-pv-shade-v1.js';
import {GarageOrbit3D} from './garage/garage-orbit-3d-v283.js?v=20261219a';
import SunCalc from './garage/suncalc-1.9.0.esm.js';
import {planetPosition} from './garage/garage-planet-position-v1.js';
import {GARAGE_LOCATIONS} from './garage/garage-locations-v1.js';
const D=180/Math.PI,lat=52,lon=13;
const positionAt=(time,moon=false,latitude=lat,longitude=lon)=>{const p=moon?SunCalc.getMoonPosition(new Date(time),latitude,longitude):SunCalc.getPosition(new Date(time),latitude,longitude);return {time,azimuth:(p.azimuth*D+180)%360,elevation:p.altitude*D};};
const clock=d=>d instanceof Date&&Number.isFinite(+d)?d.toISOString().slice(11,16):'--:--';
export class GarageSunMoonDemo extends HTMLElement {
 constructor(){super();this.attachShadow({mode:'open'});this.minute=360;this.step=0;this.flightTick=Math.floor(Date.now()/30000);}
 connectedCallback(){
  if(this.view)return;
  this.shadowRoot.innerHTML=`<style>:host{display:block;color:#e7edf0;font:13px Arial,sans-serif;letter-spacing:0}*{box-sizing:border-box}.tools{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 12px}input{font:inherit;background:#18262e;color:inherit;border:1px solid #506b79;border-radius:4px;padding:6px;min-height:36px;max-width:100%}.stage{height:480px;max-height:70vh;display:grid;grid-template-columns:minmax(0,1fr) 54px;min-width:0}.host{height:100%;min-width:0}.time{display:flex;align-items:center;gap:8px;margin-top:12px}.time input{flex:1;min-width:0;accent-color:#36d4fc}.time button,.tools button,select{background:#172831;color:#7fe4ff;border:1px solid #507280;border-radius:4px;padding:7px;cursor:pointer;min-height:34px}.time button:disabled{opacity:.5;cursor:default}.travel{font-size:12px}.travel output{min-width:54px}.travel input{padding:0}output{min-width:42px;font-variant-numeric:tabular-nums}.legend{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;color:#9dafb9;margin-top:12px;font-size:12px}@media(max-width:500px){.stage{height:360px}}.error{padding:20px;color:#ffa172}</style>
   <style>.stage{position:relative}.rail-times{position:absolute;right:0;top:96px;width:52px;margin:0;padding:0;list-style:none;display:grid;gap:9px}.rail-times li{display:flex;align-items:baseline;justify-content:space-between;gap:2px}.rail-times .name{font:8px Arial}.rail-times .number{font:700 9px DemoDseg,Arial}.metrics{margin-top:16px;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:8px}.metric{min-width:0;display:flex;flex-direction:column;gap:7px}.metric label{font-size:10px;color:#a9bac5}.metric .number{font:700 15px DemoDseg,Arial;white-space:nowrap}.metric .direction{font:11px Arial;color:#8ed8ef;min-height:13px}@media(max-width:600px){.metrics{grid-template-columns:repeat(3,minmax(0,1fr));row-gap:14px}}</style>
   <div class="tools"><input type="date" aria-label="Date" id="date"><span>Example location 52° N / 13° E</span><button id="morning">Morning shadows</button></div><div class="stage"><div class="host"></div><ul class="rail-times" id="times" aria-label="Sun and moon times"></ul></div><div class="metrics" id="metrics" aria-label="Sun and moon values"></div><label class="time"><input type="range" min="0" max="1439" value="360" aria-label="Time (UTC)" id="time"><output>06:00</output><span>UTC</span></label><garage-forecast-plot role="img" compact></garage-forecast-plot><div class="time travel"><label for="travel">+48 h</label><input id="travel" type="range" min="0" max="192" step="1" value="0" aria-label="Time travel, 15-minute steps"><output id="offset"></output><button id="back">Reset</button></div><div class="legend"><span id="sun"></span><span id="moon"></span></div>`;
  this.shadowRoot.getElementById('date').value=new Date().getUTCFullYear()+'-06-15';
  try{this.view=new GarageOrbit3D(this.shadowRoot.querySelector('.host'));}catch(error){console.error(error);this.shadowRoot.querySelector('.stage').innerHTML='<div class="error">3D unavailable (WebGL).</div>';return;}
  this.location=GARAGE_LOCATIONS[0];
  const byId=id=>this.shadowRoot.getElementById(id);
  this.view.compactPlot=this.shadowRoot.querySelector('garage-forecast-plot');
  this.view.onHouseMode=()=>this.update();
  this.view.onTravel=step=>{
   this.view.annualPreview.stop();
   this.step=Number(step);
   this.update();
  };
  byId('travel').oninput=e=>this.view.onTravel(e.target.value);
  byId('back').onclick=()=>this.view.onTravel(0);
  byId('morning').onclick=()=>{
   this.view.annualPreview.stop();
   this.location=GARAGE_LOCATIONS[0];this.locationSelect.value=this.location.id;
   byId('date').value=new Date().getUTCFullYear()+'-06-15';
   this.minute=360;this.step=0;
   const mode=this.view.root.querySelector('.house-mode');
   if(this.view.houseMode==='off'&&mode){mode.value='all';mode.onchange();}
   this.dispatchEvent(new Event('morning'));
   this.update(true);
  };
  this.locationSelect=document.createElement('select');
  this.locationSelect.setAttribute('aria-label','Demo location');
  for(const {id,label}of GARAGE_LOCATIONS)this.locationSelect.add(new Option(label,id));
  this.shadowRoot.querySelector('.tools span').replaceWith(this.locationSelect);
  const selectLocation=id=>{this.view.annualPreview.stop();this.location=GARAGE_LOCATIONS.find(l=>l.id===id)||GARAGE_LOCATIONS[0];this.locationSelect.value=this.location.id;this.update(true);};
  this.locationSelect.onchange=()=>selectLocation(this.locationSelect.value);
  this.shadowRoot.addEventListener('garage-location-change',e=>selectLocation(e.detail.id));
  this.shadowRoot.getElementById('date').onchange=()=>{this.view.annualPreview.stop();this.step=0;this.update(true);};
  this.shadowRoot.getElementById('time').oninput=e=>{this.view.annualPreview.stop();this.step=0;this.minute=Number(e.target.value);this.update();};
  this.update(true);this.view.setActive(true);this.view.setPlaying(true);
  this.observer=new IntersectionObserver(entries=>{this.view?.setActive(entries.some(e=>e.isIntersecting)||!!this.view?.expanded);});this.observer.observe(this);
 }
 update(rebuild=false){
  const {latitude:lat,longitude:lon}=this.location;
  const at=(time,moon=false)=>positionAt(time,moon,lat,lon);
  const anchor=Date.parse(this.shadowRoot.getElementById('date').value+'T00:00:00Z')+this.minute*60000;
  if(!Number.isFinite(anchor)||!this.view)return;
  const buildings=this.view.houseMode!=='off';
  const key=[anchor,this.location.id,buildings,this.demoWeather?.energy].join(':');
  if(this.forecastKey!==key){
   this.range=forecast(anchor,this.location,buildings,this.demoWeather);
   this.forecastKey=key;
  }
  const {sample,timeline}=this.range(this.step);
  const now=sample.time,date=new Date(now).toISOString().slice(0,10),base=Math.floor(now/86400000)*86400000;
  const phase=SunCalc.getMoonIllumination(new Date(now));
  const sun=at(now),moon=at(now,true),times=SunCalc.getTimes(new Date(base+43200000),lat,lon),mt=SunCalc.getMoonTimes(new Date(base),lat,lon,true);
  if(rebuild||this.day!==date){
   this.day=date;this.tracks={key:date+this.location.id,sunDayKey:date+this.location.id,sun:[],moon:[],events:[]};this.planetTracks={};
   for(let m=0;m<=1440;m+=10){const time=base+m*60000;this.tracks.sun.push(at(time));this.tracks.moon.push(at(time,true));}
   for(const [label,time]of [['SR',times.sunrise],['SN',times.solarNoon],['SS',times.sunset],['MR',mt.rise],['MS',mt.set]])if(time&&Number.isFinite(+time))this.tracks.events.push({label,...at(+time,label.startsWith('M'))});
   for(const id of ['mercury','venus','mars','jupiter']){
    const upper=[],lower=[];let run=[],last=null;
    for(let m=0;m<=1440;m+=10){const time=base+m*60000,p=planetPosition(id,new Date(time),lat,lon),part=p.elevation>=0;
     if(at(time).elevation>0){if(run.length>1)(last?upper:lower).push(run);run=[];last=null;continue;}
     if(last!==null&&part!==last){if(run.length>1)(last?upper:lower).push(run);run=[];}
     run.push({...p,time});last=part;
    }if(run.length>1)(last?upper:lower).push(run);this.planetTracks[id]={segments:upper,nightSegments:lower};
   }
  }
  const tomorrow=SunCalc.getTimes(new Date(base+86400000+43200000),lat,lon);
  const dl=(+times.sunset-+times.sunrise)/3600000,metrics=[['Sun',sun.elevation,'#ffff00'],['Moon',moon.elevation,'#29a9ff'],['DayL',dl,'#6be997'],['NightL',24-dl,'#7dbaff'],['T2SS',((now<=+times.sunset?+times.sunset:+tomorrow.sunset)-now)/3600000,'#ffff00'],['T2SR',((now<=+times.sunrise?+times.sunrise:+tomorrow.sunrise)-now)/3600000,'#7dbaff']].map(([label,value,color])=>({label,value:Number.isFinite(value)?value.toFixed(1):'--',color}));
  const bearing=a=>['N','NE','E','SE','S','SW','W','NW'][Math.round(a/45)%8];
  metrics[0].direction=bearing(sun.azimuth);metrics[1].direction=bearing(moon.azimuth);
  const highest=this.tracks.moon.reduce((a,b)=>a.elevation>b.elevation?a:b);let peak=null;
  if(highest.time>base&&highest.time<base+86400000){let lo=highest.time-600000,hi=highest.time+600000;for(let i=0;i<24;i++){const a=lo+(hi-lo)/3,b=hi-(hi-lo)/3;if(at(a,true).elevation<at(b,true).elevation)lo=a;else hi=b;}peak=new Date((lo+hi)/2);}
  if(peak&&!this.tracks.events.some(e=>e.label==='MN'))this.tracks.events.push({label:'MN',...at(+peak,true)});
  const seKey=this.tracks.key+buildings;
  if(this.seKey!==seKey){
   this.seKey=seKey;
   this.shadeEnd=null;
   if(buildings&&Number.isFinite(+times.sunrise)){
    for(let time=+times.sunrise+60000;time<+times.solarNoon;time+=300000){
     const shade=solarSample(time,this.location,true,this.demoWeather).shade;
     if(!shade)continue;
     if(shade.east>=.999)this.shadeEnd=new Date(time+300000);
     else if(this.shadeEnd)break;
    }
   }
  }
  const eventTimes=[['SR',clock(times.sunrise),'#ffff00'],['SE',clock(this.shadeEnd),'#7c8d97'],['SN',clock(times.solarNoon),'#6ad8ff'],['SS',clock(times.sunset),'#ffbd57'],['MR',clock(mt.rise),'#29a9ff'],['MN',clock(peak),'#29a9ff'],['MS',clock(mt.set),'#29a9ff']];
  this.shadowRoot.getElementById('times').innerHTML=eventTimes.map(([label,value,color])=>`<li title="${label==='SE'?'Estimated end of full morning shade (UTC)':'Time (UTC)'}"><span class="name">${label}</span><span class="number" style="color:${color}">${value}</span></li>`).join('');
  this.shadowRoot.getElementById('metrics').innerHTML=metrics.map(m=>`<div class="metric"><label>${m.label}</label><span class="number" style="color:${m.color}">${m.value}</span><span class="direction">${m.direction||'h'}</span></div>`).join('');
  this.sample=sample;
  const weather={...this.demoWeather,pvEastWatts:sample.watts.east,pvWestWatts:sample.watts.west};
  this.view.update({now,weather,timeline,aircraft:this.step?null:flights(this.location,this.flightTick),aircraftLocation:this.step?null:this.location.id,solarYear:{latitude:lat,longitude:lon,timeZone:'UTC'},homeLocation:GARAGE_LOCATIONS[0],location:this.location,locationLabel:this.location.label+' / synthetic weather',houseDay:null,
   display:{numberMode:'dseg',times:eventTimes,metrics},
   model:GARAGE_MODEL,
   sun:{...sun,shadowLevel:0,shadowColor:'#ffff00'},moon:{...moon,lightPath:moonLightPath({illumination:phase.fraction,waxing:phase.phase<.5})},tracks:this.tracks,
   planets:{key:date+this.location.id,defaultVisible:false,bodies:[['mercury','Mercury','#d7d2c4'],['venus','Venus','#b9e5ff'],['mars','Mars','#ff7b55'],['jupiter','Jupiter','#ffe0a3']].map(([id,label,color])=>({id,label,color,...planetPosition(id,new Date(now),lat,lon),...this.planetTracks[id]}))}
  });
  this.shadowRoot.getElementById('time').value=this.minute;
  this.shadowRoot.querySelector('output').textContent=clock(new Date(anchor));
  this.shadowRoot.getElementById('travel').value=this.step;
  this.shadowRoot.getElementById('offset').textContent='+'+Math.floor(this.step/4)+':'+String(this.step%4*15).padStart(2,'0');
  this.shadowRoot.getElementById('back').disabled=!this.step;
  this.dispatchEvent(new Event('solar-change'));
  this.shadowRoot.getElementById('sun').textContent=`${timeline.date} ${timeline.clock} UTC · Sun ${sun.elevation.toFixed(1)}° · SR ${clock(times.sunrise)} / SS ${clock(times.sunset)}`;
  this.shadowRoot.getElementById('moon').textContent=`Moon ${moon.elevation.toFixed(1)}°`;
 }
 setWeather(weather){
  const {latitude:lat,longitude:lon}=this.location;
  this.demoWeather=weather;
  if(!this.view?.data)return;
  const lighting=weather?.lighting||'day';
  if(lighting!==this.weatherLighting&&!this.step&&!this.view.annualPreview?.running){
   const initial=!this.weatherLighting;
   this.weatherLighting=lighting;
   if(initial&&lighting==='day'){this.update();return;}
   const base=Date.parse(this.shadowRoot.getElementById('date').value+'T00:00:00Z');
   const times=SunCalc.getTimes(new Date(base+43200000),lat,lon);
   const target=lighting==='day'?+times.solarNoon:+times.sunset+(lighting==='night'?7200000:0);
   if(Number.isFinite(target)){
    this.minute=((Math.round((target-base)/60000)%1440)+1440)%1440;
    this.shadowRoot.getElementById('time').value=this.minute;
    this.update();return;
   }
  }
  this.update();
 }
 refreshFlights(){
  if(this.lastFlight===this.flightTick)return;
  this.lastFlight=this.flightTick;
  this.view.setAircraft(flights(this.location,this.flightTick),this.location.id);
 }
 advance(){
  if(!this.view||this.view.expanded||this.view.annualPreview.running||this.step||this.weatherLighting!=='day')return;
  this.minute+=10;
  if(this.minute>=1440){
   const date=this.shadowRoot.getElementById('date');
   if(!date.value)return;
   date.stepUp();this.minute=0;
  }
 }
 disconnectedCallback(){this.observer?.disconnect();this.view?.dispose();this.view=null;}
}
customElements.define('garage-sun-moon-demo',GarageSunMoonDemo);
