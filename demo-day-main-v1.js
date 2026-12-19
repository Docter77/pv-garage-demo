import './pv-flow-lite-card.js?v=20261218a';
import './garage-sun-moon-demo.js?v=20261219a';
import {advanceDay,initialValues,dailyKeys} from './demo-day-model-v1.js?v=20261218a';
import {garageBackgroundPaused} from './garage-render-pause.js?v=1';
import {demoWeather} from './demo-weather.js?v=20261218a';
import {solarSample} from './demo-sky.js?v=20261219a';

const $=id=>document.getElementById(id);
const card=document.querySelector('pv-flow-lite-card'),garage=document.querySelector('garage-sun-moon-demo');
const weather=$('scenario'),play=$('animate');
let timer,weatherTick=0,values=initialValues(),yesterday={},lastTime,context;
card.setConfig({entities:Object.fromEntries(Object.keys(values).map(k=>[k,'sensor.demo_'+k])),yesterday_entities:Object.fromEntries(dailyKeys.map(k=>[k,'sensor.demo_yesterday_'+k])),grid_values:2});

function render(){
 const sample=garage.sample;
 if(!sample||card.shadowRoot.querySelector('dialog[open]'))return;
 const {location,demoWeather:w}=garage,buildings=garage.view.houseMode!=='off';
 const key=location.id+buildings,now=sample.time,start=Math.floor(now/86400000)*86400000;
 const solar=t=>solarSample(t,location,buildings,w);
 const advance=(v,t,minutes)=>advanceDay(v,Math.floor(t/60000)%1440,w.energy,minutes/60,solar(t));
 // Seeking is deterministic; normal playback keeps the running energy counters.
 const seek=key!==context||lastTime==null||now<lastTime||now-lastTime>600000;
 if(seek){
  values=initialValues();
  for(let t=start-86400000;t<start;t+=600000)values=advance(values,t,10);
  yesterday=values;values={...values};
  for(const k of dailyKeys)values[k]=0;
  for(let t=start;t<now;t+=600000)values=advance(values,t,Math.min(10,(now-t)/60000));
 }else if(now>lastTime){
  values=advance(values,lastTime,(Math.min(now,start>lastTime?start:now)-lastTime)/60000);
  if(lastTime<start){
   yesterday=values;values={...values};
   for(const k of dailyKeys)values[k]=0;
   if(now>start)values=advance(values,start,(now-start)/60000);
  }
 }
 lastTime=now;context=key;
 const current=advance(values,now,0);
 for(const [i,name] of ['forecast_rest','forecast_tomorrow','forecast_next'].entries()){
  const end=start+(i+1)*86400000;
  let wh=0;
  for(let t=i?end-86400000:now;t<end;t+=900000)wh+=solar(t).total*Math.min(900000,end-t)/3600000;
  current[name]=wh/1000;
 }
 const states={};
 for(const [k,v]of Object.entries(current))states['sensor.demo_'+k]={state:String(v)};
 for(const k of dailyKeys)states['sensor.demo_yesterday_'+k]={state:String(yesterday[k])};
 card.solar=sample;
 card.hass={states};
 $('demo-clock').textContent=new Date(now).toISOString().slice(5,16).replace('T',' ')+' UTC';
}
function renderWeather(){
 const w=demoWeather(weather.value,weatherTick);
 $('weather-now').textContent=w.label;
 garage.setWeather(w);
}
function cancel(){clearTimeout(timer);}
function schedule(){
 cancel();if(document.hidden||!card.isConnected)return;
 timer=setTimeout(()=>{
  if(!document.hidden&&!card.shadowRoot.querySelector('dialog[open]')){
   garage.flightTick=Math.floor(Date.now()/30000);
   if(play.checked&&!garageBackgroundPaused()&&!garage.step&&!garage.view?.annualPreview.running){
    weatherTick++;
    garage.advance();
    renderWeather();
   }else if(garage.view&&!garage.step&&!garage.view.annualPreview.running)garage.refreshFlights();
  }
  schedule();
 },2000);
}
garage.addEventListener('solar-change',render);
garage.addEventListener('morning',()=>{play.checked=false;weather.value='sun';garage.weatherLighting='day';renderWeather();});
garage.shadowRoot.getElementById('time').addEventListener('input',()=>{play.checked=false;});
weather.addEventListener('change',()=>{renderWeather();schedule();});
play.addEventListener('change',schedule);
document.addEventListener('visibilitychange',schedule);
window.addEventListener('pagehide',cancel);window.addEventListener('pageshow',schedule);
garage.flightTick=Math.floor(Date.now()/30000);
renderWeather();schedule();
