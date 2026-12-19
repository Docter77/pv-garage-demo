import './forecast-plot.js?v=20261219a';
import * as THREE from './three-r180.module.min.js';
import { makeShadowReceiver, projectHouseShadow } from './garage-surface-shadow-v1.js';
import { ESTIMATED_NEIGHBORS } from './garage-pv-shade-v1.js';
import { GarageWeather } from './garage-weather-v9.js?v=20261218a';
import { GarageAircraftLayer } from './garage-aircraft-v3.js';
import { twilightWeatherWeight } from './garage-twilight-v3.js';
import { garageDaylight } from './garage-daylight-v2.js';
import { holdGarageBackground } from '../garage-render-pause.js?v=1';
import { OrbitControls } from './OrbitControls-r180.js';
import { Line2 } from './Line2-r180.js';
import { LineGeometry } from './LineGeometry-r180.js';
import { LineMaterial } from './LineMaterial-r180.js';
import { GarageFrameMetrics } from './garage-frame-metrics-v1.js';
import { GarageUpdateTrace } from './garage-update-trace-v1.js';
import { GaragePaintTest, findPaintTestCards } from './garage-layer-test-v2.js';
import { SolarYearPreview } from './garage-solar-year-v282.js?v=20261218a';

const RAD = Math.PI / 180;
const RADIUS = 11;
const COMPACT_RADIUS = RADIUS * 1.25;
// Reduce sky geometry only; retain the original radius for camera/building framing.
const SKY_RADIUS_SCALE = 0.85;
const SUN = 0xffff00;
const MOON = 0x29a9ff;
const SKY_MARKER_DIAMETER = 1.15;
const SKY_MARKER_MIN_PIXELS = 20;
const MOON_MARKER_SCALE = 0.8;
// Private neighborhood geometry is deliberately absent from this demo fork.

const PLANETS = [['mercury', 'Me', 'Mercury'], ['venus', 'Ve', 'Venus'], ['mars', 'Ma', 'Mars'], ['jupiter', 'Ju', 'Jupiter']];

// East = +X, up = +Y, north = -Z. Azimuth is clockwise from north.
export function skyVector(azimuth, elevation, radius = RADIUS) {
  const a = azimuth * RAD, e = elevation * RAD;
  return new THREE.Vector3(radius * Math.cos(e) * Math.sin(a), radius * Math.sin(e), -radius * Math.cos(e) * Math.cos(a));
}

function release(group) {
  group.traverse(object => {
    if (object.isInstancedMesh) object.dispose();
    object.geometry?.dispose();
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      material?.map?.dispose();
      material?.dispose();
    }
  });
  group.clear();
}

export class GarageOrbit3D {
  constructor(host) {
    this.host = host;
    this.root = host.shadowRoot || host.attachShadow({ mode: 'open' });
    this.root.innerHTML = `<style>
      :host{display:block;position:relative;width:100%;height:100%;min-width:0}
      canvas{display:block;width:100%;height:100%;touch-action:none;outline:none}
      .tools{position:absolute;top:22px;left:calc(100% + 4px);width:var(--garage-rail-width,48px);display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px;z-index:2;pointer-events:none}
      .tools > *{pointer-events:auto}
      :host > .tools > .play-view{grid-column:2;grid-row:1}
      :host > .tools > .year-view{grid-column:1;grid-row:1}
      .year-view{order:0}
      .tools.year-running > :not(.year-view):not(.year-location){display:none!important}
      .expanded-dialog .tools.year-running{width:120px;grid-template-columns:26px 1fr}
      .tools .year-location{display:none;order:0;grid-column:1 / -1;box-sizing:border-box;width:100%;min-width:0;height:26px;padding:0 2px;border:1px solid #53616c;border-radius:4px;color:#e7edf0;background:#142029;font:10px Arial;cursor:pointer;touch-action:manipulation}
      :is(.expanded-dialog,.options-dialog) .tools .year-location{display:block}
      .year-location:focus-visible{outline:2px solid #2ccfff;outline-offset:2px}
      .year-status{position:absolute;left:4px;top:4px;max-width:calc(100% - 140px);padding:3px 5px;background:rgba(16,24,32,.9);color:#ffff00;font:11px Arial;pointer-events:none;z-index:1}
      :host > .tools > .expand-view{grid-column:1;grid-row:2}
      :host > .tools > .options-view{grid-column:2;grid-row:2}
      .tools button{box-sizing:border-box;width:100%;height:20px;padding:1px;font-size:14px}
      .tools button svg{width:14px;height:14px}
      .tools .flight-mode,.tools .house-mode{box-sizing:border-box;grid-column:1 / -1;width:100%;height:26px;min-width:0;padding:0 2px;border:1px solid #53616c;border-radius:4px;color:#e7edf0;background:#142029;font:10px Arial;cursor:pointer;touch-action:manipulation}
      .flight-mode:focus-visible,.house-mode:focus-visible{outline:2px solid #2ccfff;outline-offset:2px}
      .play-view{order:1}.reset-view{order:2}.planet-toggle{order:3}.flight-mode{order:4}.house-mode{order:5}.measure-view{order:6}.expand-view{order:7;grid-column:2}.options-view{order:8;grid-column:3}
      .planet-choice,.horizon-toggle{order:8}
      .tools > .reset-view,.tools > .planet-toggle,.tools > .flight-mode,.tools > .house-mode,.tools > .measure-view{display:none}
      :is(.expanded-dialog,.options-dialog) .tools > :is(.reset-view,.planet-toggle,.flight-mode,.house-mode,.measure-view){display:block}
      .expanded-dialog .tools{left:auto;right:4px;top:4px;width:88px;gap:3px;grid-template-columns:repeat(3,minmax(0,1fr))}
      :is(.expanded-dialog,.options-dialog) .tools button{height:26px}
      .expanded-dialog .options-view{display:none}
      .options-dialog{box-sizing:border-box;width:230px;max-width:calc(100vw - 24px);padding:10px;border:1px solid #53616c;border-radius:8px;background:#101820;color:#e7edf0;font:12px Arial}
      .options-dialog::backdrop{background:rgba(0,0,0,.45)}
      .options-header{display:flex;justify-content:space-between;align-items:center;margin-bottom:10px}
      .options-dialog .tools{position:static;width:100%;gap:6px;grid-template-columns:repeat(3,minmax(0,1fr))}
      .options-dialog :is(.play-view,.expand-view,.options-view){display:none}
      .tools .planet-choice,.tools .horizon-toggle{display:none}
      .weather-choice{display:none;grid-column:1 / -1;order:9;font:12px Arial;align-items:center;gap:4px}
      :is(.expanded-dialog,.options-dialog) .weather-choice{display:flex}
      .expanded-dialog .weather-choice{box-sizing:border-box;background:#101820ed;border-radius:3px;padding:2px}
      .aircraft-choice{min-width:0;min-height:20px}
      .aircraft-choice input{flex:none;margin:0 2px 0 0}
      .aircraft-choice span{min-width:0;overflow-wrap:anywhere}
      .aircraft-choice:has(input:disabled){opacity:.5}
      .expanded-dialog .tools .planet-choice,.expanded-dialog .tools .horizon-toggle{display:block}
      .tools .planet-choice{font-size:10px;font-weight:700}
      button{width:28px;height:28px;border:1px solid #53616c;border-radius:4px;color:#e7edf0;background:#142029;cursor:pointer;font:18px Arial;touch-action:manipulation}
      button:focus-visible{outline:2px solid #2ccfff;outline-offset:2px}
      button[aria-pressed="true"]{border-color:#2ccfff;color:#2ccfff;background:#223743}
      .planet-toggle svg{display:block;width:18px;height:18px;margin:auto}
      .expand-view svg,.close-expanded svg{display:block;width:18px;height:18px;margin:auto}
      .expanded-dialog{box-sizing:border-box;width:min(1100px,calc(100vw - 24px));height:min(800px,90dvh);max-width:none;max-height:none;padding:0;border:1px solid #53616c;border-radius:8px;background:#101820;color:#e7edf0;overflow:hidden}
      .expanded-dialog::backdrop{background:rgba(0,0,0,.72)}
      .expanded-layout{height:100%;display:grid;grid-template-rows:auto minmax(0,1fr) auto auto;font-family:Arial,Helvetica,sans-serif}
      .expanded-header{display:flex;align-items:center;justify-content:space-between;padding:8px 12px;border-bottom:1px solid #324451}
      .expanded-header h2{font-size:16px;font-weight:600;margin:0}
      .close-expanded{width:32px;height:32px}
      .expanded-body{display:grid;grid-template-columns:minmax(0,1fr) 150px;min-height:0}
      .expanded-scene{position:relative;min-width:0;min-height:0}
      .expanded-dialog .expand-view{display:none}
      .expanded-dialog .paint-test-view{display:none}
      .tools .paint-test-view{width:30px;font:10px Arial}
      .expanded-times{display:grid;align-content:center;gap:14px;padding:12px;margin:0;list-style:none}
      .expanded-times li{display:flex;gap:8px;align-items:baseline}
      .expanded-time-label{font:13px Arial;min-width:25px;color:#e7edf0}
      .expanded-time{font:700 20px DSEG7PV,monospace;white-space:nowrap}
      .expanded-metrics{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:12px;padding:16px;border-top:1px solid #324451}
      .expanded-metrics[data-live-location]::before{content:attr(data-live-location);grid-column:1 / -1;font:10px Arial;color:#b7c2c8}
      .expanded-metric{min-width:0}
      .expanded-metric-label{font:13px Arial;color:#b7c2c8;display:block;margin-bottom:8px}
      .expanded-metric-value{display:flex;align-items:baseline;gap:3px;white-space:nowrap}
      .expanded-number{font:700 20px DSEG7PV,monospace}
      .expanded-direction{font:700 16px DSEG14Garage,monospace}
      .expanded-slash{font:16px Arial;color:#ffff00}
      [data-number-mode="matrix"] .expanded-number{font:24px MatrixSansGarage,monospace}
      [data-number-mode="matrix"] .expanded-direction{font:20px MatrixSansGarage,monospace}
      @media(max-width:650px){
        .expanded-body{grid-template-columns:1fr;grid-template-rows:minmax(0,1fr) auto}
        .expanded-times{grid-template-columns:repeat(4,minmax(0,1fr));gap:10px 4px;padding:10px}
        .expanded-times li{display:flex;flex-direction:column;align-items:center;gap:5px}
        .expanded-time-label{font-size:11px;min-width:0}.expanded-time{font-size:14px}
        .expanded-metrics{grid-template-columns:repeat(3,minmax(0,1fr));gap:14px 8px;padding:12px}
        .expanded-number{font-size:17px}.expanded-direction{font-size:14px}
        [data-number-mode="matrix"] .expanded-number{font-size:21px}
      }
      .shadow-marker{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;overflow:hidden}
      .frame-metrics{position:absolute;left:8px;bottom:8px;box-sizing:border-box;max-width:calc(100% - 16px);max-height:calc(100% - 16px);overflow:auto;overscroll-behavior:contain;padding:6px 8px;border:1px solid #53616c;border-radius:4px;background:rgba(16,24,32,.94);color:#e7edf0;font:11px/1.4 monospace;white-space:pre-wrap;pointer-events:auto;z-index:2}
      .error{position:absolute;inset:0;display:grid;place-content:center;color:#fff;background:#101820;font:12px Arial;text-align:center;padding:20px}
      [hidden]{display:none!important}

      .expanded-dialog{width:min(1240px,98vw);height:min(885px,96dvh);border-color:#355361;border-radius:12px;background:#0d1820}
      .expanded-header{padding:5px 12px}
      .expanded-header h2{font-size:15px;letter-spacing:.3px}
      .expanded-body{grid-template-columns:minmax(0,1fr) clamp(198px,20vw,235px);grid-template-rows:minmax(0,1fr);min-width:0}
      .gx-main{display:flex;flex-direction:column;min-height:0;min-width:0}
      .expanded-scene{flex:1}
      .gx-rail{display:flex;flex-direction:column;gap:14px;min-height:0;border-left:1px solid #2d4450;overflow:auto;padding:12px;background:#11202a;scrollbar-width:thin}
      .gx-rail section:last-child{margin-top:auto}
      .gx-rail h3{margin:0 0 9px;color:#75d8f8;font:600 11px/1.1 Arial;letter-spacing:1.2px;text-transform:uppercase}
      .expanded-dialog .gx-controls .tools{position:static;width:100%;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px}
      .gx-controls .tools .year-location{order:-1}
      .gx-controls .tools :is(.year-location,.flight-mode,.house-mode){font-size:12px;padding:0 5px}
      .expanded-dialog .gx-controls .tools :is(button,select){height:29px;border:1px solid #345463;border-radius:6px;background:#162d39}
      .expanded-dialog .gx-controls .tools button[aria-pressed=true]{border-color:#30d3fa;background:#164150}
      .expanded-dialog .gx-controls .weather-choice{min-height:19px;padding:0;background:transparent;accent-color:#42ceee}
      .gx-rail .expanded-times{padding:0;grid-template-columns:1fr;gap:7px}
      .gx-rail .expanded-times li{flex-direction:row;align-items:center;justify-content:space-between;gap:2px}
      .gx-rail .expanded-times li:nth-child(5){border-top:1px solid #2b414c;padding-top:7px}
      .gx-rail .expanded-time-label{font-size:0;color:#c2d5dd}
      .gx-rail .expanded-time-label:after{content:attr(data-caption);font:12px Arial}
      .gx-rail .expanded-time{font-size:16px}
      .expanded-metrics{padding:10px 14px;gap:6px}
      .expanded-metric-label{margin-bottom:5px;font-size:12px}
      .expanded-number{font-size:clamp(13px,1.65vw,20px)}
      .expanded-direction{font-size:13px}
      .gx-travel{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:clamp(10px,2vw,28px);align-items:center;padding:11px 16px 9px;border-bottom:1px solid #29424e;background:linear-gradient(115deg,#112837,#0d1b25 60%,#122938);font:12px Arial;color:#b9d1db}
      .expanded-body:has(.year-running) .gx-travel{display:none}
      .gx-travel strong{font:700 clamp(17px,2.4vw,30px)/1.2 DSEG7PV,monospace}
      .gx-now{border:none;background:none;width:auto;height:auto;padding:0;color:#ffd077;text-align:left}
      .gx-now:disabled{color:#eafaff;cursor:default}
      .gx-temp{color:#5ce4e0;text-align:right;font-size:14px;white-space:nowrap;min-width:6.8em}
      .gx-travel small{display:block;color:#9eb8c6;font:12px Arial;margin-top:5px}
      .gx-now:not(:disabled) small{color:#ffd077}
      .gx-forecast{min-width:0}
      .gx-pv,.gx-scale{display:flex;align-items:baseline;justify-content:space-between;font-variant-numeric:tabular-nums}
      .gx-pv span{color:#ffcb6e;font-weight:bold}
      .gx-pv b{font-weight:400}
      .tools .helios-view{grid-column:1;order:12;display:grid;place-items:center}
      .gx-forecast.off .gx-pv{display:none}
      .expanded-layout:has(.year-running) .gx-slider{display:none}
      .gx-slider{display:block;justify-self:center;box-sizing:border-box;min-width:0;width:calc(100% - 28px);height:30px;padding:0;margin:0;cursor:pointer;appearance:none;-webkit-appearance:none;background:transparent;touch-action:none}
      .gx-slider:focus-visible{outline:1px solid #42d8fa;border-radius:6px;outline-offset:-1px}
      .gx-slider::-webkit-slider-runnable-track{height:3px;border-radius:4px;background:linear-gradient(to right,#42d8fa var(--pos),#395464 var(--pos))}
      .gx-slider::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border:2px solid #b1f8ff;background:#24c7e9;border-radius:50%;margin-top:-5.5px}
      .gx-slider::-moz-range-track{height:3px;background:linear-gradient(to right,#42d8fa var(--pos),#395464 var(--pos))}
      .gx-slider::-moz-range-thumb{width:12px;height:12px;border:1px solid #b1f8ff;border-radius:50%;background:#24c7e9}
      .gx-scale{font-size:10px;color:#9bb8c8;margin-top:5px}
      @media(max-height:760px),(max-width:900px){
        .gx-rail{gap:9px;padding:8px 10px}
        .gx-rail h3{margin-bottom:6px}
        .expanded-dialog .gx-controls .tools{gap:3px}
        .expanded-dialog .gx-controls .tools :is(button,select){height:25px}
        .gx-rail .expanded-times{gap:5px}
        .gx-rail .expanded-time{font-size:14px}
        .gx-travel{padding:8px 12px}
        .gx-temp{min-width:5.4em}
        .expanded-metric-value{gap:1px}
      }
      @media(max-width:700px) and (orientation:portrait){
        .expanded-body{grid-template-columns:100%;grid-template-rows:minmax(235px,1fr) auto;overflow:auto}
        .gx-rail{border:0;border-top:1px solid #29424e;display:grid;grid-template-columns:1fr 1fr;gap:14px;max-height:34dvh}
        .gx-rail section:last-child{margin-top:0}
        .gx-rail .expanded-times{gap:10px}
        .gx-rail .expanded-time-label:after{font-size:11px}
        .gx-rail .expanded-time{font-size:13px}
        .expanded-metrics{grid-template-columns:repeat(3,minmax(0,1fr))}
      }
      @media(max-width:750px){
        .gx-travel{gap:8px;padding:7px 8px;font-size:11px}
        .gx-travel small{font-size:10px}
        .gx-temp{min-width:0;font-size:10px}
        .gx-pv{flex-wrap:wrap;font-size:10px;gap:3px}
        .gx-scale span:nth-child(even){display:none}
        .expanded-metrics{padding:6px 8px}
        .expanded-metric-label{font-size:10px}
        .expanded-direction{font-size:10px}
      }

      @media(max-height:650px) and (orientation:landscape),(max-width:700px) and (orientation:portrait){
        .gx-rail{gap:9px}
        .gx-controls .tools .weather-choice:not(.lightning-choice,.aircraft-choice){grid-column:1 / span 2}
        .gx-controls .tools .weather-choice{grid-column:span 2;font-size:11px;gap:2px}
        .gx-controls .tools .weather-choice input{margin:0 2px}
        .gx-rail .expanded-times{gap:4px}
        .gx-rail .expanded-times li:nth-child(5){padding-top:4px}
        .gx-rail .expanded-time-label:after{font-size:11px}
        .expanded-metrics{padding-block:6px}
      }
      @media(max-width:700px) and (orientation:portrait){
        .gx-rail .expanded-times{gap:8px}
        .gx-rail section:last-child{margin:0}
        .expanded-body{grid-template-rows:minmax(210px,1fr) auto}
      }
      @media(max-width:375px){
        .gx-rail{padding-inline:6px;gap:7px}
        .gx-rail .expanded-time-label:after{font-size:10px}
        .gx-rail .expanded-time{font-size:12px}
        .gx-controls .tools .weather-choice{font-size:10px}
      }
      .expanded-layout:not(.eclipse-calendar-running) .expanded-metrics{padding-bottom:0}
      @media(max-height:650px){.gx-slider{height:24px}}
    </style><div class="tools"><button class="reset-view" title="Reset view" aria-label="Reset view">&#8634;</button><button class="planet-toggle" title="Show planet paths" aria-label="Show planet paths" aria-pressed="false"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="5"/><ellipse cx="12" cy="12" rx="11" ry="3" transform="rotate(-30 12 12)"/></svg></button><button class="expand-view" title="Expand view" aria-label="Expand view"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M9 3H3v6M15 3h6v6M3 15v6h6M21 15v6h-6"/></svg></button></div>
    <svg class="shadow-marker" hidden role="img"><title></title><line stroke="#101820" stroke-width="6" stroke-linecap="round"/><line class="shadow-color" stroke-width="4" stroke-linecap="round"/></svg>
    <div class="error" hidden></div>
    <dialog class="expanded-dialog" aria-labelledby="garage-expanded-title"><div class="expanded-layout"><header class="expanded-header"><h2 id="garage-expanded-title">Garage</h2><button class="close-expanded" aria-label="Close expanded view" title="Close"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header><div class="expanded-body"><div class="gx-main">
      <div class="gx-travel">
        <button class="gx-now" type="button" title="Return to start"><strong></strong><small></small></button>
        <div class="gx-forecast">
          <div class="gx-pv"><span></span><b></b></div>
          <garage-forecast-plot role="img"></garage-forecast-plot>
          <div class="gx-scale" aria-hidden="true"><span>Start</span><span>+12 h</span><span>+24 h</span><span>+36 h</span><span>+48 h</span></div>
        </div>
        <div class="gx-temp"><div><strong></strong> °C</div><small></small></div>
      </div>
      <div class="expanded-scene"></div>
    </div>
    <aside class="gx-rail">
      <section><h3>Settings</h3><div class="gx-controls"></div></section>
      <section><h3>Sun &amp; Moon</h3><ul class="expanded-times"></ul></section>
    </aside></div><div class="expanded-metrics"></div>
      <input class="gx-slider" aria-label="3D time travel · next 48 hours" type="range" min="0" max="192" step="1" value="0">
    </div></dialog>`;
    this.active = true;
    this.optionsDialog = document.createElement('dialog');
    this.optionsDialog.className = 'options-dialog';
    this.optionsDialog.setAttribute('aria-label', '3D options');
    this.optionsDialog.innerHTML = '<div class="options-header"><span>3D options</span><button class="close-options" title="Close" aria-label="Close options">&#215;</button></div><div class="options-body"></div>';
    this.root.append(this.optionsDialog);
    this.optionsDialog.querySelector('.close-options').onclick = () => this.closeOptions();
    this.optionsDialog.addEventListener('cancel', event => { event.preventDefault(); this.closeOptions(); });
    this.optionsDialog.addEventListener('close', () => this.restoreOptions());
    this.disposed = false;
    this.viewport = host;
    this.expandedDialog = this.root.querySelector('.expanded-dialog');
    this.selectedPlanets = Object.fromEntries(PLANETS.map(([id]) => [id, true]));
    this.showPlanetsBelow = false;
    try {
      const saved = JSON.parse(localStorage.getItem('pvGarageDemoRich.planetSelection'));
      for (const [id] of PLANETS) if (typeof saved?.[id] === 'boolean') this.selectedPlanets[id] = saved[id];
      this.showPlanetsBelow = localStorage.getItem('pvGarageDemoRich.planetsBelow') === 'true';
    } catch (_) {}
    const tools = this.root.querySelector('.tools'), expand = this.root.querySelector('.expand-view');
    const options = document.createElement('button');
    options.className = 'options-view';
    options.title = 'Camera, buildings, planets and performance';
    options.setAttribute('aria-label', '3D options');
    options.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18M8 3v6M16 9v6M10 15v6"/></svg>';
    options.onclick = () => this.openOptions();
    tools.append(options);
    this.heliosEnabled = true;
    const key = 'pvGarageDemoRich.helios';
    try { this.heliosEnabled = localStorage.getItem(key) !== 'false'; } catch (_) {}
    const helios = document.createElement('button');
    helios.className = 'helios-view';
    helios.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4v16h18M5 16c3 0 3-10 7-10s4 10 9 10"/></svg>';
    helios.setAttribute('aria-label','Helios');
    helios.title = 'Helios: show or hide the simulated PV forecast';
    helios.setAttribute('aria-pressed', String(this.heliosEnabled));
    helios.onclick = () => {
      this.heliosEnabled = !this.heliosEnabled;
      helios.setAttribute('aria-pressed', String(this.heliosEnabled));
      try { localStorage.setItem(key, String(this.heliosEnabled)); } catch (_) {}
      this.updateTimeline(this.data?.timeline);
    };
    tools.append(helios);
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.lightningEnabled = true;
    try { this.lightningEnabled = localStorage.getItem('pvGarageDemoRich.lightning') !== 'false'; } catch (_) {}
    const lightningLabel = document.createElement('label');
    lightningLabel.className = 'weather-choice lightning-choice';
    lightningLabel.innerHTML = '<input type="checkbox" class="lightning-choice"> Lightning';
    const lightningChoice = lightningLabel.querySelector('input');
    lightningChoice.checked = this.lightningEnabled;
    lightningChoice.disabled = this.reducedMotion;
    lightningLabel.title = this.reducedMotion ? 'Disabled by reduced-motion preference' : 'Occasional gentle flashes during thunderstorms';
    lightningChoice.onchange = () => {
      this.lightningEnabled = lightningChoice.checked;
      try { localStorage.setItem('pvGarageDemoRich.lightning', String(this.lightningEnabled)); } catch (_) {}
      this.requestRender();
    };
    tools.append(lightningLabel);
    this.aircraftEnabled = true;
    this.aircraftDestinationsEnabled = true;
    for (const [key, property, text, title] of [
      ['aircraft','aircraftEnabled','Aircraft','Show aircraft and their trails'],
      ['aircraftDestinations','aircraftDestinationsEnabled','Airports','Show destination airports']
    ]) {
      const choice = document.createElement('label');
      choice.className = 'weather-choice aircraft-choice';choice.title = title;
      const input = document.createElement('input');input.type = 'checkbox';input.dataset.aircraftSetting = key;
      input.setAttribute('aria-label', key === 'aircraft' ? 'Aircraft' : 'Destination airports');
      try { this[property] = localStorage.getItem('pvGarageDemoRich.'+key) !== 'false'; } catch (_) {}
      input.checked = this[property];
      input.onchange = () => {
        this[property] = input.checked;
        try { localStorage.setItem('pvGarageDemoRich.'+key,String(input.checked)); } catch (_) {}
        this.syncAircraftOptions();this.applyAircraftVisibility();this.requestRender();
      };
      const label = document.createElement('span');label.textContent = text;
      choice.append(input,label);tools.append(choice);
    }
    this.syncAircraftOptions();
    const houseMode = document.createElement('select');
    houseMode.className = 'house-mode';
    houseMode.title = 'Nearby buildings: Auto shows possible obstructions near the sun or moon, with a five-minute margin (estimated geometry)';
    houseMode.setAttribute('aria-label', 'Nearby buildings');
    houseMode.innerHTML = '<option value="auto">Buildings: Auto</option><option value="all">Buildings: All</option><option value="off">Buildings: Off</option>';
    let savedHouseMode;
    try { savedHouseMode = localStorage.getItem('pvGarageDemoRich.houseMode'); } catch (_) {}
    this.houseMode = ['auto', 'all', 'off'].includes(savedHouseMode) ? savedHouseMode : 'auto';
    houseMode.value = this.houseMode;
    houseMode.onchange = () => {
      this.houseMode = houseMode.value;
      this.onHouseMode?.();
      try { localStorage.setItem('pvGarageDemoRich.houseMode', this.houseMode); } catch (_) {}
      this.refreshNeighborhood();
      this.requestRender();
    };
    tools.insertBefore(houseMode, expand);
    const playButton = document.createElement('button');
    playButton.className = 'play-view';
    playButton.onclick = () => this.setPlaying(!this.playing, true);
    tools.insertBefore(playButton, tools.firstChild);
    this.setPlaying(false);
    const flightMode = document.createElement('select');
    flightMode.className = 'flight-mode';
    flightMode.title = 'Camera mode: Simple orbits the garage; Sun follows the solar view';
    flightMode.setAttribute('aria-label', flightMode.title);
    flightMode.innerHTML = '<option value="simple">Simple</option><option value="sun">Sun</option>';
    flightMode.onchange = () => this.setFlightMode(flightMode.value);
    tools.insertBefore(flightMode, playButton.nextSibling);
    let savedFlightMode;
    try { savedFlightMode = localStorage.getItem('pvGarageDemoRich.flightMode'); } catch (_) {}
    this.setFlightMode(savedFlightMode, false);
    const measureButton = document.createElement('button');
    measureButton.className = 'measure-view';
    measureButton.title = 'Measure frame timing (toggle again to restart)';
    measureButton.setAttribute('aria-label', measureButton.title);
    measureButton.setAttribute('aria-pressed', 'false');
    measureButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 3v18h18M7 16v-5m5 5V7m5 9V4"/></svg>';
    measureButton.onclick = () => this.setMeasurement(!this.frameMetrics, true);
    tools.insertBefore(measureButton, expand);
    this.metricsPanel = document.createElement('div');
    this.metricsPanel.className = 'frame-metrics';
    this.metricsPanel.hidden = true;
    this.root.append(this.metricsPanel);
    for (const [id, short, name] of PLANETS) {
      const button = document.createElement('button');
      button.className = 'planet-choice'; button.dataset.planet = id; button.textContent = short;
      button.title = `${name}: Show or hide orbit`; button.setAttribute('aria-label', button.title);
      button.onclick = () => {
        this.selectedPlanets[id] = !this.planetPathsEnabled || !this.selectedPlanets[id];
        this.planetPathsEnabled = true;
        try {
          localStorage.setItem('pvGarageDemoRich.planetSelection', JSON.stringify(this.selectedPlanets));
          localStorage.setItem('pvGarageDemoRich.planetPaths', 'true');
        } catch (_) {}
        this.refreshPlanets(); this.requestRender();
      };
      tools.insertBefore(button, expand);
    }
    const horizonButton = document.createElement('button');
    horizonButton.className = 'horizon-toggle';
    horizonButton.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12h20M12 3v7m-4-3 4-4 4 4"/><path class="below-arrow" d="M12 14v7m-4-4 4 4 4-4"/></svg>';
    horizonButton.onclick = () => {
      this.showPlanetsBelow = !this.showPlanetsBelow;
      try { localStorage.setItem('pvGarageDemoRich.planetsBelow', String(this.showPlanetsBelow)); } catch (_) {}
      this.refreshPlanets(); this.requestRender();
    };
    tools.insertBefore(horizonButton, expand);
    this.root.querySelector('.expand-view').onclick = () => this.openExpanded();
    this.root.querySelector('.close-expanded').onclick = () => this.closeExpanded();
    this.expandedDialog.addEventListener('cancel', event => {
      event.preventDefault();
      this.closeExpanded();
    });
    this.expandedDialog.addEventListener('close', () => this.restoreCompact());
    this.scene = new THREE.Scene();
    this.aircraft = new GarageAircraftLayer(this.scene, () => { this.applyAircraftVisibility();this.requestRender(); });
    this.aircraftCredit = document.createElement('span');
    this.aircraftCredit.textContent = 'Simulated flights';
    this.aircraftCredit.style.cssText = 'position:absolute;right:6px;bottom:3px;color:#83b49c;font:9px Arial;z-index:1';
    this.root.append(this.aircraftCredit);
    this.scene.background = new THREE.Color(0x101820);
    this.daySkyTint = new THREE.Color();
    this.skyFloorPoint = new THREE.Vector3();
    const skyGeometry = new THREE.BufferGeometry();
    skyGeometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
    this.daySky = new THREE.Mesh(skyGeometry,new THREE.ShaderMaterial({
      depthTest:false,depthWrite:false,toneMapped:false,
      uniforms:{base:{value:this.scene.background.clone()},tint:{value:this.scene.background.clone()},zenith:{value:this.scene.background.clone()},floorY:{value:-1},duskFloorY:{value:-1},dusk:{value:0},warm:{value:new THREE.Color(0x995b60)},green:{value:0},greenTint:{value:new THREE.Color(0x2b5742)},overcast:{value:0}},
      vertexShader:'varying float screenY;void main(){screenY=position.y;gl_Position=vec4(position.xy,1.0,1.0);}',
      fragmentShader:`uniform vec3 base;uniform vec3 tint;uniform vec3 zenith;uniform float floorY;uniform float duskFloorY;uniform float dusk;uniform vec3 warm;uniform float green;uniform vec3 greenTint;uniform float overcast;varying float screenY;
        void main(){float height=smoothstep(floorY+.22,max(floorY+.23,1.0),screenY);
        vec3 sky=mix(tint,zenith,height);
        sky=mix(sky,mix(tint,zenith,.55)*(.97+.03*sin(screenY*8.)),overcast);
        sky=mix(sky,greenTint,green*(1.0-smoothstep(.08,.48,height)));
        float duskHeight=smoothstep(duskFloorY+.22,max(duskFloorY+.23,1.0),screenY);
        sky=mix(sky,warm,dusk*(1.0-smoothstep(.05,.45,duskHeight)));
        gl_FragColor=vec4(mix(base,sky,smoothstep(floorY,floorY+.22,screenY)),1.0);
        #include <colorspace_fragment>
        }`
    }));
    this.daySky.name='garage-subtle-sky';this.daySky.frustumCulled=false;
    this.daySky.renderOrder=-10000;this.daySky.visible=false;this.scene.add(this.daySky);
    this.groundDayColor = new THREE.Color(0x2b5742);
    this.groundSurface = new THREE.Mesh(new THREE.PlaneGeometry(320,320),new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,toneMapped:false,
      uniforms:{color:{value:new THREE.Color(0x101c18)}},
      vertexShader:`varying vec2 groundXZ;void main(){vec4 world=modelMatrix*vec4(position,1.0);
        groundXZ=world.xz;gl_Position=projectionMatrix*viewMatrix*world;}`,
      fragmentShader:`uniform vec3 color;varying vec2 groundXZ;void main(){
        float fade=1.0-smoothstep(12.0,30.0,length(groundXZ));
        gl_FragColor=vec4(color,.85*fade);
        #include <colorspace_fragment>
        }`
    }));
    // Background surface: preserve below-horizon markers and exclude it from building bounds.
    this.groundSurface.name='garage-green-ground';this.groundSurface.rotation.x=-Math.PI/2;
    this.groundSurface.position.y=-.13;this.groundSurface.renderOrder=-100;
    this.groundSurface.visible=false;this.scene.add(this.groundSurface);
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.1, 200);
    try {
      this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, stencil: true, powerPreference: 'low-power' });
      this.renderPixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
      this.renderer.setPixelRatio(this.renderPixelRatio);
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.setClearColor(0x101820);
      this.renderer.domElement.setAttribute('aria-label', 'Rotatable garage with sun and moon paths');
      this.renderer.domElement.tabIndex = 0;
      this.root.prepend(this.renderer.domElement);
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = false;
      this.controls.enablePan = false;
      this.controls.minDistance = 10;
      this.controls.maxDistance = 80;
      this.controls.minPolarAngle = 0.05;
      this.controls.maxPolarAngle = Math.PI - 0.05;
      this.controls.addEventListener('change', () => this.requestRender());
      this.onOrbitStart = () => this.setPlaying(false, true);
      this.controls.addEventListener('start', this.onOrbitStart);
      this.root.querySelector('.reset-view').onclick = () => { this.setPlaying(false, true); this.resetCamera(); };
      this.root.querySelector('.reset-view').onpointerup = event => {
        if (event.pointerType === 'touch') { event.preventDefault(); this.setPlaying(false, true); this.resetCamera(); }
      };
      const planetButton = this.root.querySelector('.planet-toggle');
      this.onPlanetToggle = () => {
        this.planetPathsEnabled = !this.planetPathsEnabled;
        try { localStorage.setItem('pvGarageDemoRich.planetPaths', String(this.planetPathsEnabled)); } catch (_) {}
        this.refreshPlanets();
        this.requestRender();
      };
      planetButton.onclick = () => {
        if (performance.now() < (this.ignorePlanetClickUntil || 0)) return;
        this.onPlanetToggle();
      };
      planetButton.onpointerup = event => {
        if (event.pointerType === 'touch') {
          event.preventDefault();
          this.ignorePlanetClickUntil = performance.now() + 700;
          this.onPlanetToggle();
        }
      };
      this.onKey = event => {
        if (event.key === 'Home') { event.preventDefault(); this.resetCamera(); }
      };
      this.renderer.domElement.addEventListener('keydown', this.onKey);
      this.onLost = event => {
        event.preventDefault();
        this.annualPreview?.stop(false);
        this.setPlaying(false);
        this.showError('3D rendering interrupted. Please reload the demo.');
      };
      this.renderer.domElement.addEventListener('webglcontextlost', this.onLost);
      const ambient = new THREE.HemisphereLight(0xe5f3ff, 0x68716f, 2.5);
      this.scene.add(ambient);
      const key = new THREE.DirectionalLight(0xffffff, 2);
      key.position.set(8, 16, 12);
      this.scene.add(key);
      this.weather = new GarageWeather(this.scene, key, ambient);
      this.building = new THREE.Group();
      this.neighborhood = new THREE.Group();
      this.horizon = new THREE.Group();
      this.paths = new THREE.Group();
      this.current = new THREE.Group();
      this.planetPaths = new THREE.Group();
      this.planetCurrent = new THREE.Group();
      this.planetPaths.visible = this.planetCurrent.visible = false;
      this.scene.add(this.building, this.neighborhood, this.horizon, this.paths, this.current, this.planetPaths, this.planetCurrent);
      this.annualPreview = new SolarYearPreview(this);
      this.resizeObserver = new ResizeObserver(() => this.resize());
      this.resizeObserver.observe(host);
      this.cardScene = host.closest('.scene-three');
      if (this.cardScene) this.resizeObserver.observe(this.cardScene);
      this.visibility = () => {
        this.playTimestamp = null;
        this.nextFlightFrame = null;
        this.frameMetrics?.breakSequence();
        if (document.visibilityState === 'hidden') {
          clearTimeout(this.renderRetry); this.renderRetry = 0;
          this.annualPreview?.suspend();
          this.paintTest?.stop('Cancelled: View hidden');
          cancelAnimationFrame(this.frame); this.frame = 0;
        } else { this.annualPreview?.resume(); this.requestRender(); }
      };
      document.addEventListener('visibilitychange', this.visibility);
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  showError(message) {
    const element = this.root.querySelector('.error');
    element.textContent = message;
    element.hidden = false;
    this.failed = true;
  }

  setPlaying(playing, persist = false) {
    if (playing) this.annualPreview?.stop();
    if (!playing) this.paintTest?.stop('Cancelled: camera paused');
    this.playing = !!playing && !this.disposed && !!this.origin && !this.failed;
    if (!this.playing) { clearTimeout(this.renderRetry); this.renderRetry = 0; }
    if (persist) {
      try { localStorage.setItem('pvGarageDemoRich.playing', String(this.playing)); } catch (_) {}
    }
    this.playTimestamp = null;
    this.nextFlightFrame = null;
    this.frameMetrics?.breakSequence();
    if (this.syncPixelRatio()) this.requestRender();
    const button = this.root.querySelector('.play-view');
    button.setAttribute('aria-pressed', String(this.playing));
    button.title = this.playing ? 'Pause camera flight' : 'Start slow camera flight';
    button.setAttribute('aria-label', button.title);
    button.innerHTML = this.playing
      ? '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 4h4v16H6zM14 4h4v16h-4z"/></svg>'
      : '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="m7 3 14 9-14 9z"/></svg>';
    if (!this.playing) return;
    const offset = this.camera.position.clone().sub(this.origin);
    this.flyRadius = THREE.MathUtils.clamp(offset.length(), this.controls.minDistance, this.controls.maxDistance);
    this.flyAzimuth = Math.atan2(offset.x, offset.z);
    this.flyStartElevation = THREE.MathUtils.clamp(Math.asin(THREE.MathUtils.clamp(offset.y / (offset.length() || 1), -1, 1)), 15 * RAD, 55 * RAD);
    this.flyElapsed = 0;
    this.flyPitchOffset = 0;
    this.advanceFlight(0);
    this.frameFlight(0);
    this.requestRender();
  }

  setFlightMode(mode, persist = true) {
    const next = mode === 'sun' ? 'sun' : 'simple';
    const changed = this.flightMode !== next;
    this.flightMode = next;
    const select = this.root.querySelector('.flight-mode');
    if (select) select.value = next;
    if (persist) {
      try { localStorage.setItem('pvGarageDemoRich.flightMode', next); } catch (_) {}
    }
    if (!changed) return;
    this.playTimestamp = this.nextFlightFrame = null;
    this.flyPitchOffset = 0;
    if (this.frameMetrics) this.setMeasurement(true);
    if (this.playing) {
      this.frameFlight(0);
      this.requestRender();
    }
  }

  frameFlight(seconds) {
    if (this.flightMode !== 'simple') { this.frameFlightSun(seconds); return; }
    const horizontal = this.flyRadius * Math.cos(this.flyElevation);
    this.camera.position.set(
      this.origin.x + horizontal * Math.sin(this.flyAzimuth),
      this.origin.y + this.flyRadius * Math.sin(this.flyElevation),
      this.origin.z + horizontal * Math.cos(this.flyAzimuth));
    this.aimFlight(Math.atan(Math.tan(this.camera.fov * RAD / 2) * .5));
  }

  syncPixelRatio() {
    if (!this.renderer || this.disposed) return false;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    if (ratio === this.renderPixelRatio) return false;
    this.renderPixelRatio = ratio;
    this.renderer.setPixelRatio(ratio);
    return true;
  }

  advanceFlight(seconds) {
    this.flyElapsed += seconds;
    this.flyAzimuth += seconds * 6 * RAD;
    const sunElevation = this.data?.sun?.elevation;
    const nightScale = Number.isFinite(sunElevation)
      ? THREE.MathUtils.lerp(.60, .85, THREE.MathUtils.smoothstep(sunElevation, -6, 6)) : .85;
    const targetElevation = (16 + 5 * Math.sin(this.flyElapsed * Math.PI * 2 / 100)) * RAD * nightScale * .85;
    const elevation = THREE.MathUtils.lerp(this.flyStartElevation, targetElevation, 1 - Math.exp(-this.flyElapsed / 3));
    this.flyElevation = elevation;
  }

  frameFlightSun(seconds = 0) {
    const direction = new THREE.Vector3(Math.cos(this.flyElevation) * Math.sin(this.flyAzimuth),
      Math.sin(this.flyElevation), Math.cos(this.flyElevation) * Math.cos(this.flyAzimuth));
    this.camera.position.copy(this.origin).addScaledVector(direction, this.flyRadius);
    const forward = new THREE.Vector3(-Math.sin(this.flyAzimuth), 0, -Math.cos(this.flyAzimuth));
    const focusPitch = this.flightFocusPitch();
    let requiredOffset = 0;
    const sun = this.data?.sun;
    if (Number.isFinite(sun?.azimuth) && Number.isFinite(sun?.elevation) && this.renderHeight && this.renderWidth) {
      const point = skyVector(sun.azimuth, sun.elevation, this.skyRadius).add(this.origin).sub(this.camera.position);
      const sunPitch = Math.atan2(point.y, point.dot(forward));
      const tanV = Math.tan(this.camera.fov * RAD / 2);
      // Account for the marker's apparent size after pitching, without changing distance or FOV.
      for (let i = 0; i < 5; i++) {
        const offset = Math.max(requiredOffset, this.flyPitchOffset || 0);
        const referenceDepth = Math.max(.1, this.flyRadius * Math.cos(offset));
        const halfSymbol = Math.max(SKY_MARKER_MIN_PIXELS, SKY_MARKER_DIAMETER * this.renderHeight / (2 * referenceDepth * tanV)) / 2;
        const top = 1 - 2 * Math.min(this.renderHeight * .42, halfSymbol + 32) / this.renderHeight;
        requiredOffset = Math.max(0, sunPitch - focusPitch - Math.atan(tanV * top));
      }
    }
    // Keep the garage at 75% height; the slab guard may raise it to prevent clipping.
    const tanV = Math.tan(this.camera.fov * RAD / 2);
    const basePitchOffset = Math.atan(tanV * .5), maxPitchOffset = basePitchOffset;
    this.flyPitchOffset = Math.min(maxPitchOffset, Math.max(basePitchOffset, requiredOffset, (this.flyPitchOffset || 0) * Math.exp(-seconds / 1.5)));
    this.aimFlight(this.flyPitchOffset);
  }

  flightFocusPitch() {
    const focus = this.flightFocus || this.origin;
    return Math.atan2(focus.y - this.camera.position.y,
      Math.hypot(focus.x - this.camera.position.x, focus.z - this.camera.position.z));
  }

  aimFlight(pitchOffset) {
    let pitch = THREE.MathUtils.clamp(this.flightFocusPitch() + pitchOffset, -85 * RAD, 85 * RAD);
    const sinAz = Math.sin(this.flyAzimuth), cosAz = Math.cos(this.flyAzimuth);
    // Keep the slab above the bottom edge without changing zoom or camera distance.
    const lowerField = Math.atan(Math.tan(this.camera.fov * RAD / 2) * .96);
    for (const p of this.flightFloor || []) {
      const depth = -(p.x - this.camera.position.x) * sinAz - (p.z - this.camera.position.z) * cosAz;
      if (depth > 0) pitch = Math.min(pitch, Math.atan2(p.y - this.camera.position.y, depth) + lowerField);
    }
    const horizontal = Math.cos(pitch) * this.flyRadius;
    this.controls.target.set(
      this.camera.position.x - sinAz * horizontal,
      this.camera.position.y + Math.sin(pitch) * this.flyRadius,
      this.camera.position.z - cosAz * horizontal);
    this.controls.update();
  }

  requestRender() {
    if (this.frame || this.disposed || !this.active || document.visibilityState === 'hidden') return;
    clearTimeout(this.renderRetry); this.renderRetry = 0;
    this.frame = requestAnimationFrame(timestamp => {
      this.frame = 0;
      if (!this.disposed && this.active) {
        if (!this.viewport.clientWidth || !this.viewport.clientHeight) {
          this.playTimestamp = this.nextFlightFrame = null;
          this.zoomTimestamp = undefined;
          // Brief DOM hiding may not produce a ResizeObserver notification on return.
          if (this.playing) this.renderRetry = setTimeout(() => { this.renderRetry = 0; this.requestRender(); }, 250);
          return;
        }
        if (this.playing && !this.expanded && this.flightMode !== 'simple') {
          // Tolerate small vsync jitter; rebase after stalls instead of a short catch-up frame.
          const interval = 1000 / 30;
          const due = this.nextFlightFrame ?? timestamp;
          if (timestamp < due - 2) { this.requestRender(); return; }
          this.nextFlightFrame = (timestamp - due > interval / 4 ? timestamp : due) + interval;
        } else this.nextFlightFrame = null;
        const measureStart = this.frameMetrics && this.playing ? performance.now() : null;
        let seconds = 0;
        if (this.playing) {
          // Avoid camera jumps after a suspended or overloaded browser.
          seconds = this.playTimestamp == null ? 0 : Math.min(0.1, Math.max(0, (timestamp - this.playTimestamp) / 1000));
          this.playTimestamp = timestamp;
          this.advanceFlight(seconds);
        }
        const zooming = this.advanceZoom(timestamp);
        if (this.playing) this.frameFlight(seconds);
        const weatherLive = !!this.data?.weather && !this.annualPreview?.running;
        this.weather?.frame(this.data?.weather, weatherLive, seconds, this.data?.sun?.elevation,
          this.lightningEnabled && !this.reducedMotion && this.playing, this.data);
        this.updatePanelReflection(weatherLive);
        this.updateGroundShadow(weatherLive);
        this.updateDaySky(weatherLive);
        this.updateGroundSurface(weatherLive);
        this.updateSunAppearance(weatherLive);
        this.applyAircraftVisibility();
        this.aircraft.labels.material.uniforms.pixelRatio.value = this.renderer.getPixelRatio();
        this.renderer.render(this.scene, this.camera);
        this.updateShadowMarker();
        if (measureStart != null) {
          this.updateTrace?.record('3D Bild', measureStart, performance.now());
          if (!this.paintTest?.running || this.paintTest.measuring) this.frameMetrics.frame(timestamp, performance.now() - measureStart);
          if (timestamp >= this.metricsNextUpdate) {
            this.metricsNextUpdate = timestamp + 1000;
            this.refreshMeasurement();
          }
        }
        if (this.playing || zooming) this.requestRender();
      }
    });
  }

  setActive(active) {
    if (!active) this.annualPreview?.stop();
    this.zoomTimestamp = undefined;
    const changed = this.active !== active;
    this.active = active;
    if (active) {
      this.resize();
      if (changed) this.restoreBrowserSettings();
      if (changed) this.requestRender();
    }
    else { this.closeOptions(); this.setMeasurement(false); this.setPlaying(false); cancelAnimationFrame(this.frame); this.frame = 0; }
  }

  openOptions() {
    if (this.disposed || this.expanded || this.optionsDialog.open) return;
    this.optionsDialog.querySelector('.options-body').append(this.root.querySelector('.tools'));
    this.optionsDialog.showModal();
    this.optionsDialog.querySelector('.close-options').focus();
  }

  closeOptions() {
    if (!this.optionsDialog?.open) return;
    this.optionsDialog.close();
    this.restoreOptions();
  }

  restoreOptions() {
    const tools = this.optionsDialog?.querySelector('.tools');
    if (!tools) return;
    this.root.append(tools);
    if (!this.disposed && this.active) tools.querySelector('.options-view').focus();
  }

  restoreBrowserSettings() {
    if (!this.origin || this.disposed || this.failed) return;
    let playing = true, measurement = false;
    try {
      playing = localStorage.getItem('pvGarageDemoRich.playing') !== 'false';
      measurement = localStorage.getItem('pvGarageDemoRich.measurement') === 'true';
      this.aircraftEnabled = localStorage.getItem('pvGarageDemoRich.aircraft') !== 'false';
      this.aircraftDestinationsEnabled = localStorage.getItem('pvGarageDemoRich.aircraftDestinations') !== 'false';
    } catch (_) {}
    this.syncAircraftOptions();this.applyAircraftVisibility();
    this.setPlaying(playing);
    this.setMeasurement(measurement);
  }

  setMeasurement(enabled, persist = false) {
    if (persist) {
      try { localStorage.setItem('pvGarageDemoRich.measurement', String(!!enabled)); } catch (_) {}
    }
    this.paintTest?.stop('Cancelled: measurement toggled');
    this.paintTestReport = null;
    this.metricsObserver?.disconnect();
    this.metricsObserver = null;
    this.updateTrace?.stop();
    this.updateTrace = null;
    this.frameMetrics = enabled && !this.disposed ? new GarageFrameMetrics() : null;
    this.metricsNextUpdate = 0;
    this.root.querySelector('.measure-view')?.setAttribute('aria-pressed', String(!!this.frameMetrics));
    if (this.metricsPanel) this.metricsPanel.hidden = !this.frameMetrics;
    if (!this.frameMetrics) return;
    this.updateTrace = new GarageUpdateTrace(() => !!this.playing && this.active && document.visibilityState !== 'hidden');
    this.updateTrace.wrap(GarageOrbit3D.prototype, 'update', '3D Update');
    this.updateTrace.wrap(GarageOrbit3D.prototype, 'makeCurrent', '3D Sun/Moon', false, true);
    this.metricsHasLongTasks = false;
    try {
      if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
        this.metricsObserver = new PerformanceObserver(list => {
          if (!this.frameMetrics || !this.playing || !this.active || document.visibilityState === 'hidden' || (this.paintTest?.running && !this.paintTest.measuring)) return;
          for (const entry of list.getEntries()) {
            this.frameMetrics.longTask(entry);
            if (entry.startTime >= this.frameMetrics.startedAt) this.updateTrace?.longTask(entry);
          }
        });
        this.metricsObserver.observe({ entryTypes: ['longtask'] });
        this.metricsHasLongTasks = true;
      }
    } catch (_) { this.metricsObserver?.disconnect(); this.metricsObserver = null; }
    this.refreshMeasurement();
  }

  refreshMeasurement() {
    if (this.paintTestReport && this.metricsPanel) { this.metricsPanel.textContent = this.paintTestReport; return; }
    if (!this.frameMetrics || !this.metricsPanel) return;
    const s = this.frameMetrics.summary();
    const phase = this.paintTest?.running ? `${this.paintTest.phase.label}: ${Math.max(0, Math.ceil((this.paintTest.deadline - performance.now()) / 1000))} s\n` : '';
    this.metricsPanel.textContent = `${phase}FPS ${s.fps.toFixed(1)} | Interval P95 ${s.p95.toFixed(0)} ms\nMax ${s.maxGap.toFixed(0)} ms | >50 ms: ${s.slow}\nJS ${s.jsMean.toFixed(1)} / ${s.jsMax.toFixed(1)} ms (excluding GPU)\nBrowser >50 ms: ${this.metricsHasLongTasks ? `${s.longTasks} / Max ${s.longTaskMax.toFixed(0)} ms` : 'unavailable'}`;
    this.metricsPanel.textContent += this.updateTrace?.text() || '';
  }

  startPaintTest() {
    try {
      this.paintTestReport = 'Starting layer comparison - everything stays active ...';
      this.metricsPanel.hidden = false;
      this.refreshMeasurement();
      this.beginPaintTest();
    } catch (error) {
      try { this.paintTest?.stop('Startup error'); } catch (_) {}
      this.metricsObserver?.disconnect(); this.metricsObserver = null;
      this.frameMetrics = null;
      const button = this.root.querySelector('.paint-test-view');
      button?.setAttribute('aria-pressed', 'false');
      if (button) button.textContent = 'A/B';
      this.paintTestReport = `A/B could not start\n${String(error?.message || error).slice(0, 160)}\nRoom layer active`;
      this.metricsPanel.hidden = false;
      this.refreshMeasurement();
      console.warn('Garage A/B start failed', error);
    }
  }

  bindPaintTestButton(button) {
    const activate = () => this.paintTest?.running ? this.paintTest.stop() : this.startPaintTest();
    button.onclick = event => {
      event?.preventDefault();
      if (performance.now() < (this.ignorePaintTestClickUntil || 0)) return;
      activate();
    };
    button.onpointerup = event => {
      if (event.pointerType !== 'touch') return;
      event.preventDefault();
      this.ignorePaintTestClickUntil = performance.now() + 700;
      activate();
    };
  }

  beginPaintTest() {
    if (this.disposed || !this.active || document.visibilityState === 'hidden') throw new Error('Garage view is not active');
    if (this.expanded) throw new Error('Start A/B in the compact view');
    if (!this.playing) this.setPlaying(true);
    if (!this.playing) throw new Error('Camera flight could not start');
    this.setMeasurement(true);
    const flight = Object.fromEntries(['flyElapsed', 'flyAzimuth', 'flyStartElevation', 'flyElevation', 'flyPitchOffset', 'flyRadius'].map(key => [key, this[key]]));
    const button = this.root.querySelector('.paint-test-view');
    this.paintTest = new GaragePaintTest({
      cards: findPaintTestCards(),
      onPhase: () => {
        // Repeat the same camera segment; do not compare different viewing angles.
        Object.assign(this, flight);
        this.playTimestamp = this.nextFlightFrame = null;
        this.frameMetrics = new GarageFrameMetrics();
        this.metricsNextUpdate = 0;
        this.refreshMeasurement();
      },
      onMeasure: () => { this.frameMetrics = new GarageFrameMetrics(); },
      sample: () => ({ ...this.frameMetrics.summary(), frames: this.frameMetrics.frames, longTasksSupported: this.metricsHasLongTasks }),
      onDone: (rows, reason) => {
        button?.setAttribute('aria-pressed', 'false');
        if (button) button.textContent = 'A/B';
        this.metricsObserver?.disconnect(); this.metricsObserver = null;
        this.frameMetrics = null;
        const lines = rows.map(r => r.missing ? `${r.label}: not found` : !r.frames ? `${r.label}: no frames` :
          `${r.label}: ${r.fps.toFixed(1)} FPS | P95 ${r.p95.toFixed(0)} ms | B ${r.longTasksSupported ? r.longTasks : '-'}`);
        this.paintTestReport = `${reason} - Room layer restored\n${lines.join('\n')}\nEverything active throughout. B: blocks >50 ms`;
        this.metricsPanel.hidden = false;
        this.root.querySelector('.measure-view')?.setAttribute('aria-pressed', 'false');
        this.refreshMeasurement();
      }
    });
    button?.setAttribute('aria-pressed', 'true');
    if (button) button.textContent = 'STOP';
    this.paintTest.start();
  }

  resize() {
    const width = this.viewport.clientWidth, height = this.viewport.clientHeight;
    if (this.disposed) return;
    if (!width || !height) {
      this.playTimestamp = this.nextFlightFrame = null;
      this.zoomTimestamp = undefined;
      return;
    }
    const oldAspect = this.camera.aspect;
    const changed = width !== this.renderWidth || height !== this.renderHeight;
    if (changed) {
      this.renderWidth = width;
      this.renderHeight = height;
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.renderer.setSize(width, height, false);
    }
    // The calendar detail row changes aspect ratio without ending its active preview.
    if (!this.annualPreview?.running && !this.annualPreview?.loading && (!this.cameraReady || Math.abs(oldAspect - this.camera.aspect) > 0.35)) {
      const wasPlaying = this.playing;
      this.resetCamera();
      if (wasPlaying) this.setPlaying(true);
    }
    // A hidden viewport can stop the frame loop without changing its restored dimensions.
    if (changed || this.playing) this.requestRender();
  }

  resetCamera() {
    if (!this.origin) return;
    this.annualPreview?.stop();
    this.setPlaying(false);
    this.applySkyRadius(this.fullOrbitRadius);
    this.zoomTimestamp = undefined;
    const vertical = THREE.MathUtils.degToRad(this.camera.fov);
    const horizontal = 2 * Math.atan(Math.tan(vertical / 2) * this.camera.aspect);
    let distance = (13.5 * this.skyRadius / RADIUS) / ((this.expanded ? 1.05 : 1.85) * Math.sin(Math.min(vertical, horizontal) / 2));
    const direction = new THREE.Vector3(0.6, 0.22, 1).normalize();
    if (this.expanded && this.neighborhood.visible && this.neighborMeshes.length) {
      const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), direction).normalize();
      const up = new THREE.Vector3().crossVectors(direction, right);
      let fit = 0;
      this.neighborhood.updateMatrixWorld(true);
      for (const house of this.neighborMeshes) {
        if (!house.visible) continue;
        house.geometry.computeBoundingBox();
        const box = house.geometry.boundingBox.clone().applyMatrix4(house.matrixWorld);
        for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
          const offset = new THREE.Vector3(x, y, z).sub(this.origin);
          fit = Math.max(fit, offset.dot(direction) + Math.abs(offset.dot(right)) / Math.tan(horizontal / 2),
            offset.dot(direction) + Math.abs(offset.dot(up)) / Math.tan(vertical / 2));
        }
      }
      distance = Math.max(distance, fit * 1.1);
    }
    this.controls.maxDistance = Math.max(80, distance * 1.5);
    this.zoomReferenceDistance = distance;
    this.camera.far = Math.max(200, distance * 3);
    this.camera.updateProjectionMatrix();
    // Start compact view closer; retain the full-view reference for manual zoom.
    if (!this.expanded) distance = Math.max(this.controls.minDistance, distance * 0.74);
    this.controls.target.copy(this.origin);
    this.controls.target.y += distance * .12;
    this.camera.position.copy(this.origin).addScaledVector(direction, distance);
    this.camera.lookAt(this.controls.target);
    this.applySkyRadius(this.zoomRadius());
    this.controls.update();
    this.cameraReady = true;
    this.requestRender();
  }

  openExpanded() {
    if (this.disposed || this.expandedDialog.open) return;
    this.annualPreview?.stop();
    this.setPlaying(false);
    this.compactCamera = { position: this.camera.position.clone(), target: this.controls.target.clone(),
      skyRadius: this.skyRadius, zoomReferenceDistance: this.zoomReferenceDistance };
    this.expandedDialog.showModal();
    this.releaseBackground = holdGarageBackground();
    this.expanded = true;
    this.update(this.data);
    this.refreshPlanets();
    this.resizeObserver.unobserve(this.viewport);
    this.viewport = this.root.querySelector('.expanded-scene');
    this.viewport.append(this.aircraftCredit);
    for (const node of [this.renderer.domElement, this.root.querySelector('.tools'), this.root.querySelector('.shadow-marker'), this.root.querySelector('.error'), this.metricsPanel, this.annualPreview.status]) this.viewport.append(node);
    this.root.querySelector('.gx-controls').append(this.root.querySelector('.tools'));
    this.resizeObserver.observe(this.viewport);
    this.cameraReady = false;
    this.resize();
    this.root.querySelector('.close-expanded').focus();
  }

  closeExpanded() {
    this.expandedDialog.close();
    this.restoreCompact();
  }

  restoreCompact() {
    if (!this.expanded || this.disposed) return;
    this.annualPreview?.stop();
    this.releaseBackground?.();
    this.releaseBackground = null;
    this.setPlaying(false);
    this.resizeObserver?.unobserve(this.viewport);
    for (const node of [this.renderer.domElement, this.root.querySelector('.tools'), this.root.querySelector('.shadow-marker'), this.root.querySelector('.error'), this.metricsPanel, this.annualPreview.status]) this.root.prepend(node);
    this.viewport = this.host;
    this.root.append(this.aircraftCredit);
    this.expanded = false;
    this.update(this.data);
    this.refreshPlanets();
    if (this.disposed) return;
    this.resizeObserver.observe(this.viewport);
    this.resize();
    if (this.compactCamera) {
      this.camera.position.copy(this.compactCamera.position);
      this.controls.target.copy(this.compactCamera.target);
      this.controls.update();
      this.zoomReferenceDistance = this.compactCamera.zoomReferenceDistance;
      this.applySkyRadius(this.compactCamera.skyRadius);
      this.zoomTimestamp = undefined;
    }
    this.compactCamera = null;
    this.requestRender();
    this.root.querySelector('.expand-view').focus();
  }

  updateTimeline(t){
    if(!t)return;
    const find=sel=>this.root.querySelector('.gx-travel '+sel);
    const input=this.root.querySelector('.gx-slider'), now=find('.gx-now');
    if(!input.oninput) {
      input.oninput=e=>{e.stopPropagation();this.onTravel?.(input.value)};
      now.onclick=()=>this.onTravel?.(0);
    }
    input.value=String(t.step);
    input.setAttribute('aria-valuetext',t.step?t.date+' '+t.clock+' UTC':'Start');
    input.style.setProperty('--pos',(t.step/192*100)+'%');
    find('.gx-now strong').textContent=t.clock;
    find('.gx-now small').textContent=t.date+(t.step?' ↺':'');
    now.disabled=!t.step;
    now.title=t.step?'Return to start':'UTC';
    find('.gx-temp strong').textContent=t.temp;
    find('.gx-temp small').textContent=t.step||t.remote?'Forecast':'Outside';
    find('.gx-pv span').textContent=t.remote?'UTC · 48 h':t.line?'PV · '+t.value:'No forecast';
    find('.gx-pv b').textContent=t.peak?'Max. '+t.peak:'';
    find('.gx-forecast').classList.toggle('off',!this.heliosEnabled);
    find('garage-forecast-plot').update(t,this.heliosEnabled);
    this.compactPlot?.update(t,this.heliosEnabled);
  }
  updateExpandedDetails(data) {
    const key = JSON.stringify(data);
    if (key === this.displayKey) return;
    this.displayKey = key;
    const layout = this.root.querySelector('.expanded-layout');
    layout.dataset.numberMode = data?.numberMode || 'dseg';
    const times = this.root.querySelector('.expanded-times');
    times.replaceChildren();
    for (const [label, value, color] of data?.times || []) {
      const row = document.createElement('li');
      const name = document.createElement('span'); name.className = 'expanded-time-label'; name.textContent = label + ':';
      name.dataset.caption=({SR:'Sunrise',SE:'Shade ends',SN:'Solar noon',SS:'Sunset',MR:'Moonrise',MN:'Moon transit',MS:'Moonset'})[label]||label;
      row.title=label==='SE'?'Estimated end of full morning shade':name.dataset.caption;
      name.setAttribute('aria-label',row.title);
      const number = document.createElement('span'); number.className = 'expanded-time'; number.textContent = value; number.style.color = color;
      row.append(name, number); times.append(row);
    }
    const metrics = this.root.querySelector('.expanded-metrics');
    if (data?.locationLabel) metrics.dataset.liveLocation = data.locationLabel;
    else delete metrics.dataset.liveLocation;
    metrics.replaceChildren();
    for (const metric of data?.metrics || []) {
      const item = document.createElement('div'); item.className = 'expanded-metric';
      const label = document.createElement('span'); label.className = 'expanded-metric-label'; label.textContent = metric.label;
      const value = document.createElement('div'); value.className = 'expanded-metric-value';
      const number = document.createElement('span'); number.className = 'expanded-number'; number.textContent = metric.value; number.style.color = metric.color;
      value.append(number);
      if (metric.direction) {
        const slash = document.createElement('span'); slash.className = 'expanded-slash'; slash.textContent = '/';
        const direction = document.createElement('span'); direction.className = 'expanded-direction'; direction.textContent = metric.direction; direction.style.color = metric.directionColor;
        value.append(slash, direction);
      }
      item.append(label, value); metrics.append(item);
    }
  }

  label(text, color, scale = 1) {
    const canvas = document.createElement('canvas');
    canvas.width = 256; canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.font = 'bold 32px Arial'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineWidth = 6; ctx.strokeStyle = '#101820'; ctx.strokeText(text, 128, 32);
    ctx.fillStyle = color; ctx.fillText(text, 128, 32);
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: true, depthWrite: false }));
    sprite.scale.set(4.8 * scale, 1.2 * scale, 1);
    return sprite;
  }

  mesh(geometry, color, position, parent = this.building) {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.12, side: THREE.DoubleSide }));
    mesh.position.copy(position);
    parent.add(mesh);
    return mesh;
  }

  makeBuilding(model) {
    release(this.building); release(this.horizon);
    this.pvGlassMaterials = {};
    this.pvReflections = {};
    this.model = model;
    const { width, length, wallHeight, pitch, roofAzimuth } = model;
    const half = width / 2, slope = Math.tan(pitch * RAD);
    const ridge = wallHeight + half * slope;
    // Same surface height as the incident-ray targets, including module mounting offsets.
    const panelCenterHeight = ridge - half / 2 * slope + 0.12 + 0.04 * Math.cos(pitch * RAD);
    this.origin = new THREE.Vector3(0, panelCenterHeight, 0);
    this.building.rotation.y = (90 - roofAzimuth) * RAD;
    this.mesh(new THREE.BoxGeometry(width, wallHeight, length), 0xc9cfcf, new THREE.Vector3(0, wallHeight / 2, 0));
    this.mesh(new THREE.BoxGeometry(width + 1, 0.12, length + 1), 0x6c787c, new THREE.Vector3(0, -0.06, 0));
    for (const side of [-1, 1]) {
      const roof = this.mesh(new THREE.BoxGeometry(half / Math.cos(pitch * RAD) + 0.28, 0.11, length + 0.4), 0xae5e4f,
        new THREE.Vector3(side * half / 2, ridge - half / 2 * slope, 0));
      roof.rotation.z = -side * pitch * RAD;
      roof.name = 'garage-roof';
      const shape = new THREE.Shape();
      shape.moveTo(-half, wallHeight); shape.lineTo(half, wallHeight); shape.lineTo(0, ridge); shape.closePath();
      this.mesh(new THREE.ShapeGeometry(shape), 0x805333, new THREE.Vector3(0, 0, side * (length / 2 + 0.005)));
      // Nine modules per roof slope: three rows along the slope, three columns along the ridge.
      for (let row = 0; row < 3; row++) for (let column = 0; column < 3; column++) {
        const x = side * (0.2 + (row + 0.5) * (half - 0.4) / 3);
        const z = -length / 2 + 0.2 + (column + 0.5) * (length - 0.4) / 3;
        const panel = new THREE.Group();
        panel.name = 'pv-module';
        const facing=(roofAzimuth+(side<0?180:0)+360)%360;
        panel.userData.pvSide=facing<180?'east':'west';
        panel.position.set(x, ridge - Math.abs(x) * slope + 0.12, z);
        panel.rotation.z = -side * pitch * RAD;
        this.building.add(panel);
        const w = (half - 0.4) / 3 / Math.cos(pitch * RAD) - 0.08;
        const l = (length - 0.4) / 3 - 0.09;
        panel.userData.shadowSize = [w,l];
        this.mesh(new THREE.BoxGeometry(w, 0.045, l), 0xaebfc7, new THREE.Vector3(), panel);
        this.mesh(new THREE.BoxGeometry(w - 0.055, 0.012, l - 0.055), 0x142a3a, new THREE.Vector3(0, 0.03, 0), panel);
        for (let cell = 1; cell < 6; cell++) {
          this.mesh(new THREE.BoxGeometry(w - 0.065, 0.006, 0.009), 0x668595, new THREE.Vector3(0, 0.039, -l / 2 + cell * l / 6), panel);
        }
      }
    }
    for (const x of [-width / 4, width / 4]) {
      const door = this.mesh(new THREE.BoxGeometry(width / 2 - 0.3, wallHeight * 0.82, 0.04), 0x6c7c84,
        new THREE.Vector3(x, wallHeight * 0.41, -(length / 2 + 0.035)));
      door.name = 'garage-door';
      for (let row = 1; row < 6; row++) this.mesh(new THREE.BoxGeometry(width / 2 - 0.34, 0.025, 0.01), 0x95a3a8,
        new THREE.Vector3(x, row * wallHeight * 0.82 / 6, -(length / 2 + 0.062)));
    }
    // Rear wall is local +Z; right when looking at it is local +X.
    const rearZ = length / 2, doorX = width * 0.32;
    const doorWidth = Math.min(0.95, width * 0.18), doorHeight = wallHeight * 0.82;
    const rearDoor = new THREE.Group();
    rearDoor.name = 'rear-person-door';
    rearDoor.position.set(doorX, 0, rearZ);
    this.building.add(rearDoor);
    this.mesh(new THREE.BoxGeometry(doorWidth + 0.12, doorHeight + 0.08, 0.08), 0x46535a,
      new THREE.Vector3(0, (doorHeight + 0.08) / 2, 0.045), rearDoor);
    this.mesh(new THREE.BoxGeometry(doorWidth, doorHeight, 0.025), 0x829197,
      new THREE.Vector3(0, doorHeight / 2 + 0.025, 0.095), rearDoor);
    this.mesh(new THREE.BoxGeometry(0.045, 0.19, 0.025), 0xcbd3d5,
      new THREE.Vector3(-doorWidth * 0.35, doorHeight * 0.49, 0.12), rearDoor);
    this.mesh(new THREE.BoxGeometry(0.17, 0.035, 0.045), 0xe0e5e6,
      new THREE.Vector3(-doorWidth * 0.29, doorHeight * 0.51, 0.145), rearDoor);

    this.batchPanelMeshes();
    this.prepareStaticTransforms(this.building);
    // Frame the visible garage, not the higher PV reference point used by the sky model.
    this.building.updateMatrixWorld(true);
    const flightBounds = new THREE.Box3().setFromObject(this.building);
    this.flightFocus = flightBounds.getCenter(new THREE.Vector3());
    this.flightFloor = [];
    for (const x of [flightBounds.min.x, flightBounds.max.x]) for (const z of [flightBounds.min.z, flightBounds.max.z]) {
      this.flightFloor.push(new THREE.Vector3(x, flightBounds.min.y, z));
    }
    this.makeNeighborhood(model.surroundings);
    this.prepareGarageShadowReceivers(width,length,wallHeight,ridge);
    this.prepareGroundShadow(width, length, wallHeight, ridge);
  }

  prepareGarageShadowReceivers(width,length,wallHeight,ridge) {
    this.garageShadowReceivers=[];
    const add=(points,normal,kind,matrix=this.building.matrixWorld)=>{
      const vertices=points.map(p=>new THREE.Vector3(...p).applyMatrix4(matrix));
      const n=new THREE.Vector3(...normal).transformDirection(matrix);
      this.garageShadowReceivers.push(makeShadowReceiver(vertices,n,kind));
    };
    const half=width/2,end=length/2;
    for(const side of [-1,1]){
      const x=side*(half+.003),z=side*(end+.008);
      add([[x,0,-end],[x,0,end],[x,wallHeight,end],[x,wallHeight,-end]],[side,0,0],'wall');
      add([[-half,0,z],[half,0,z],[half,wallHeight,z],[0,ridge,z],[-half,wallHeight,z]],[0,0,side],'wall');
    }
    for(const object of this.building.children){
      if(object.name==='garage-roof'){
        const {width:w,height:h,depth:d}=object.geometry.parameters,y=h/2+.003;
        add([[-w/2,y,-d/2],[w/2,y,-d/2],[w/2,y,d/2],[-w/2,y,d/2]],[0,1,0],'roof',object.matrixWorld);
      }else if(object.name==='pv-module'){
        const [w,d]=object.userData.shadowSize,y=.048;
        add([[-w/2,y,-d/2],[w/2,y,-d/2],[w/2,y,d/2],[-w/2,y,d/2]],[0,1,0],'panel',object.matrixWorld);
      }else if(object.name==='garage-door'){
        const {width:w,height:h,depth:d}=object.geometry.parameters,z=-d/2-.014;
        add([[-w/2,-h/2,z],[w/2,-h/2,z],[w/2,h/2,z],[-w/2,h/2,z]],[0,0,-1],'door',object.matrixWorld);
      }else if(object.name==='rear-person-door'){
        const frame=object.children[0],{width:w,height:h,depth:d}=frame.geometry.parameters,z=d/2+.025;
        add([[-w/2,-h/2,z],[w/2,-h/2,z],[w/2,h/2,z],[-w/2,h/2,z]],[0,0,1],'door',frame.matrixWorld);
      }
    }
  }

  prepareGroundShadow(width, length, wallHeight, ridge) {
    if (!this.groundShadow) {
      const geometry = new THREE.BufferGeometry();
      geometry.setDrawRange(0, 0);
      this.groundShadow = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
        color: 0x020508, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
        // Mark each covered pixel once; overlapping house shadows must not blend twice.
        stencilWrite: true, stencilWriteMask: 1, stencilFuncMask: 1,
        stencilRef: 0, stencilFunc: THREE.EqualStencilFunc,
        stencilFail: THREE.KeepStencilOp, stencilZFail: THREE.KeepStencilOp, stencilZPass: THREE.IncrementWrapStencilOp
      }));
      this.groundShadow.name = 'garage-ground-shadow';
      this.groundShadow.visible = false;
      this.scene.add(this.groundShadow);
    }
    const floats=(30*21+this.garageShadowReceivers.length*20*90)*3;
    if(this.groundShadow.geometry.attributes.position?.array.length!==floats){
      this.groundShadow.geometry.setAttribute('position',new THREE.BufferAttribute(new Float32Array(floats),3).setUsage(THREE.DynamicDrawUsage));
    }
    // World-space roof silhouette; kept outside building bounds and sky zoom groups.
    this.groundShadowPoints = [];
    for (const y of [0, wallHeight]) for (const x of [-width/2-.14, width/2+.14]) for (const z of [-length/2-.2, length/2+.2]) {
      this.groundShadowPoints.push(new THREE.Vector3(x,y,z).applyMatrix4(this.building.matrixWorld));
    }
    for (const z of [-length/2-.2, length/2+.2]) this.groundShadowPoints.push(new THREE.Vector3(0,ridge+.06,z).applyMatrix4(this.building.matrixWorld));
    this.groundShadowHeight = ridge+.06;
    this.groundShadowAzimuth = this.groundShadowElevation = this.groundShadowHouseMask = undefined;
  }

  updateGroundShadow(live) {
    const mesh=this.groundShadow, sun=this.data?.sun, strength=this.data?.weather?.sun;
    if (!mesh) return;
    const valid=live && Number.isFinite(sun?.azimuth) && Number.isFinite(sun?.elevation)
      && sun.elevation>0;
    mesh.visible=!!valid;
    if (!valid) return;
    const sunlight=Number.isFinite(strength)?THREE.MathUtils.clamp(strength,0,1):0;
    // Reuse the smoothed PV inputs; the stronger roof indicates sunshine, not their sum.
    const weather=this.data?.weather;
    const east=Number.isFinite(weather?.pvEastWatts)?Math.max(0,weather.pvEastWatts):null;
    const west=Number.isFinite(weather?.pvWestWatts)?Math.max(0,weather.pvWestWatts):null;
    const watts=east!==null||west!==null?Math.max(east??0,west??0):null;
    const opacity=watts===null?.18+.24*sunlight:.18+.4*THREE.MathUtils.clamp(watts/3000,0,1);
    mesh.material.opacity=opacity*THREE.MathUtils.smoothstep(sun.elevation,0,5);
    let houseMask=0;
    if(this.neighborhood?.visible)for(let i=0;i<this.neighborMeshes.length;i++)if(this.neighborMeshes[i].visible)houseMask|=1<<i;
    if (this.groundShadowAzimuth===sun.azimuth && this.groundShadowElevation===sun.elevation && this.groundShadowHouseMask===houseMask) return;
    this.groundShadowAzimuth=sun.azimuth;this.groundShadowElevation=sun.elevation;this.groundShadowHouseMask=houseMask;
    const direction=skyVector(sun.azimuth,0,1);
    const solarCot=1/Math.tan(Math.min(sun.elevation,90)*RAD);
    const cross=(a,b,c)=>(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
    const position=mesh.geometry.attributes.position;
    let n=0;
    const append=(profile,height,limit)=>{
      const cot=Math.min(solarCot,limit/Math.max(height,.01));
      const points=profile.map(p=>({x:p.x-direction.x*Math.max(0,p.y)*cot,z:p.z-direction.z*Math.max(0,p.y)*cot})).sort((a,b)=>a.x-b.x||a.z-b.z);
      const lower=[],upper=[];
      for(const p of points){while(lower.length>=2&&cross(lower.at(-2),lower.at(-1),p)<=0)lower.pop();lower.push(p);}
      for(let i=points.length-1;i>=0;i--){const p=points[i];while(upper.length>=2&&cross(upper.at(-2),upper.at(-1),p)<=0)upper.pop();upper.push(p);}
      const hull=lower.slice(0,-1).concat(upper.slice(0,-1));
      for(let i=1;i<hull.length-1;i++)for(const p of [hull[0],hull[i],hull[i+1]])position.setXYZ(n++,p.x,.006,p.z);
    };
    append(this.groundShadowPoints,this.groundShadowHeight,18);
    // Existing visible house models share this buffer and material: still one draw.
    for(let i=0;i<this.neighborMeshes.length;i++)if(houseMask&(1<<i)){
      const house=this.neighborMeshes[i].userData;
      append(house.groundShadowPoints,house.groundShadowHeight,36);
    }
    this.groundShadowVertexCount=n;
    this.surfaceShadowCounts={};
    const sunlightDirection=skyVector(sun.azimuth,sun.elevation,1);
    for(let i=0;i<this.neighborMeshes.length;i++)if(houseMask&(1<<i)){
      const points=this.neighborMeshes[i].userData.groundShadowPoints;
      for(const receiver of this.garageShadowReceivers){
        const polygon=projectHouseShadow(receiver,points,sunlightDirection);
        if(polygon.length<3)continue;
        const count=(polygon.length-2)*3;
        if(n+count>position.count)throw new Error('Garage surface shadow capacity exceeded');
        for(let j=1;j<polygon.length-1;j++)for(const p of [polygon[0],polygon[j],polygon[j+1]])position.setXYZ(n++,p.x,p.y,p.z);
        this.surfaceShadowCounts[receiver.kind]=(this.surfaceShadowCounts[receiver.kind]||0)+count;
      }
    }
    position.needsUpdate=true;mesh.geometry.setDrawRange(0,n);mesh.geometry.computeBoundingSphere();
  }

  batchPanelMeshes() {
    // Only identical, fixed PV parts share a draw call. Building rotation stays on the parent.
    const groups = new Map();
    for (const panel of this.building.children.filter(object => object.name === 'pv-module')) {
      panel.updateMatrix();
      for (const mesh of [...panel.children]) {
        mesh.updateMatrix();
        const glass=mesh.material.color.getHex()===0x142a3a;
        const key = JSON.stringify([mesh.geometry.parameters, mesh.material.color.getHex(),glass?panel.userData.pvSide:null]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ mesh, pvSide:panel.userData.pvSide, matrix: panel.matrix.clone().multiply(mesh.matrix) });
      }
    }
    for (const parts of groups.values()) {
      const first = parts[0].mesh;
      const batch = new THREE.InstancedMesh(first.geometry, first.material, parts.length);
      batch.name = 'pv-module-parts';
      if (first.material.color.getHex() === 0x142a3a) {
        this.pvGlassMaterials[parts[0].pvSide] = first.material;
        batch.userData.pvSide=parts[0].pvSide;
      }
      parts.forEach(({ mesh, matrix }, index) => {
        batch.setMatrixAt(index, matrix);
        mesh.removeFromParent();
        if (index) { mesh.geometry.dispose(); mesh.material.dispose(); }
      });
      batch.instanceMatrix.needsUpdate = true;
      batch.computeBoundingBox();
      batch.computeBoundingSphere();
      this.building.add(batch);
    }
  }

  prepareStaticTransforms(group) {
    // Rebuild local matrices only when the static model changes; world transforms stay automatic.
    group.traverse(object => {
      object.updateMatrix();
      object.matrixAutoUpdate = false;
    });
    group.updateMatrixWorld(true);
  }

  updatePanelReflection(live) {
    const weather=this.data?.weather;
    const elevation=this.data?.sun?.elevation;
    for(const side of ['east','west']) {
      const key=side==='east'?'pvEastWatts':'pvWestWatts';
      // Legacy synthetic demos can still supply a shared value; HA supplies both keys.
      const watts=weather&&key in weather?weather[key]:weather?.pvWatts;
      const material=this.pvGlassMaterials?.[side];
      const amount=live && Number.isFinite(watts) && Number.isFinite(elevation)
        ? THREE.MathUtils.clamp(watts/3000,0,1)*THREE.MathUtils.smoothstep(elevation,0,6) : 0;
      if (!material || amount===this.pvReflections[side]) continue;
      this.pvReflections[side]=amount;
      // Two fixed glass batches reuse the scene light; only one additional draw call.
      // Both roofs stay nearly matte at low output; join the existing curve at1000W.
      const lowPower=THREE.MathUtils.smoothstep(amount,0,1/3);
      const shine=.85*Math.sqrt(amount)*lowPower;
      // Reduce gloss separately from the broad color lift; preserve the power response.
      const reflection=shine*.7;
      const lift=shine*.6;
      material.roughness=.8-.64*reflection;
      material.metalness=.12+.22*reflection;
      material.color.setHex(0x142a3a).lerp(new THREE.Color(0x9bccdf),lift*.54);
      material.emissive.setHex(0x92c8e8);
      material.emissiveIntensity=.12*lift;
    }
  }

  updateGroundSurface(live) {
    const elevation=this.data?.sun?.elevation;
    this.groundSurface.visible=!!(live&&this.flightFloor?.length&&Number.isFinite(elevation));
    if(!this.groundSurface.visible)return;
    const day=garageDaylight(elevation);
    if(day===this.groundSurfaceDay)return;
    this.groundSurfaceDay=day;
    this.groundSurface.material.uniforms.color.value.setHex(0x101c18).lerp(this.groundDayColor,day);
  }

  updateDaySky(live) {
    const weather=this.data?.weather,elevation=this.data?.sun?.elevation;
    const day=live&&Number.isFinite(elevation)?garageDaylight(elevation):0;
    const condition=weather?.cloudCondition||weather?.condition;
    this.daySky.material.uniforms.overcast.value=live&&condition==='overcast'?1:0;
    let tint=0x596d7a,zenith=0x2c414e;
    if(weather?.fog||condition==='fog'){tint=0x849096;zenith=0x3b454d;}
    else if(weather?.condition==='lightning'||weather?.condition==='lightning-rainy'){tint=0x26323f;zenith=0x14202c;}
    else if(weather?.condition==='pouring'){tint=0x3c4854;zenith=0x202b35;}
    else if(weather?.condition==='snowy'||weather?.condition==='snowy-rainy'){tint=0x87949d;zenith=0x444e58;}
    else if(weather?.rain||weather?.condition==='rainy'){tint=0x4b5966;zenith=0x25313b;}
    else if(condition==='overcast'){tint=0x79838b;zenith=0x596570;}
    else if(condition==='cloudy'){tint=0x71808d;zenith=0x41617b;}
    else if(condition==='partlycloudy'){tint=0x607581;zenith=0x345772;}
    else if(condition==='sunny'||condition==='clear-night'){tint=0x55758b;zenith=0x376c98;}
    const twilight=live&&Number.isFinite(elevation)
      ? THREE.MathUtils.smoothstep(elevation,-6,0)*(1-THREE.MathUtils.smoothstep(elevation,0,6))*twilightWeatherWeight(weather):0;
    const light=Math.max(day,.75*twilight);
    const normalDay=!weather?.fog&&!weather?.rain&&['sunny','clear-night','partlycloudy','cloudy'].includes(condition);
    const green=live&&normalDay&&Number.isFinite(elevation)?.72*THREE.MathUtils.smoothstep(elevation,6,12):0;
    this.daySky.visible=light>0&&!!this.flightFloor?.length;
    if(!this.daySky.visible)return;
    if(this.skyTint!==tint||this.skyDay!==day||this.skyTwilight!==twilight||this.skyGreen!==green){
      this.skyTint=tint;this.skyDay=day;this.skyTwilight=twilight;this.skyGreen=green;
      // Separate lower bands: green by day, unchanged red at twilight, blue zenith.
      this.daySky.material.uniforms.tint.value.setHex(0x101820).lerp(this.daySkyTint.setHex(tint),light*.088);
      this.daySky.material.uniforms.zenith.value.setHex(zenith).lerp(this.scene.background,1-light);
      this.daySky.material.uniforms.dusk.value=.65*twilight;
      this.daySky.material.uniforms.green.value=green;
    }
    // One background triangle; the foreground below the projected slab stays neutral.
    this.camera.updateMatrixWorld();
    let floor=1;
    for(const corner of this.flightFloor){
      this.skyFloorPoint.copy(corner).project(this.camera);
      if(Number.isFinite(this.skyFloorPoint.y))floor=Math.min(floor,this.skyFloorPoint.y);
    }
    this.daySky.material.uniforms.floorY.value=THREE.MathUtils.clamp(floor,-1,1);
    // Anchor twilight to the visible far-ground fade, not the slab hidden by the ground.
    const view=this.camera.matrixWorld.elements,horizontal=Math.hypot(view[8],view[10]);
    let duskFloor=floor;
    if(horizontal>1e-6){
      this.skyFloorPoint.set(-view[8]/horizontal*24,-.13,-view[10]/horizontal*24).project(this.camera);
      if(Number.isFinite(this.skyFloorPoint.y))duskFloor=Math.max(floor,this.skyFloorPoint.y-.22);
    }
    this.daySky.material.uniforms.duskFloorY.value=THREE.MathUtils.clamp(duskFloor,-1,.55);
  }

  updateSunAppearance(live) {
    const marker=this._sunMarker,elevation=this.data?.sun?.elevation;
    if(!marker)return;
    const raw=this.data?.weather?.sun;
    const strength=live&&Number.isFinite(raw)?THREE.MathUtils.clamp(raw,0,1):live?0:1;
    const twilight=live&&Number.isFinite(elevation)&&elevation>-6&&elevation<6
      ? Math.cos(elevation*Math.PI/12)**2 : 0;
    const key=`${strength}|${twilight}|${live&&elevation< -6}`;
    if(marker.userData.appearanceKey===key)return;
    marker.userData.appearanceKey=key;
    marker.material.color.setHex(0xffffff).lerp(new THREE.Color(0xffdf32),strength)
      .lerp(new THREE.Color(0xff6542),twilight);
    marker.material.opacity=live&&elevation< -6?.55:1;
    marker.userData.markerScale=live?.96+.08*strength:1;
  }

  orbitRadius() {
    const nearest = [...this.neighborMeshes].sort((a, b) =>
      Math.hypot(a.position.x, a.position.z) - Math.hypot(b.position.x, b.position.z));
    const houses = this.expanded ? nearest : nearest.slice(0, 3);
    let outerCorner = 0;
    this.neighborhood.updateMatrixWorld(true);
    for (const house of houses) {
      house.geometry.computeBoundingBox();
      const box = house.geometry.boundingBox;
      for (const x of [box.min.x, box.max.x]) for (const z of [box.min.z, box.max.z]) {
        const corner = new THREE.Vector3(x, 0, z).applyMatrix4(house.matrixWorld);
        outerCorner = Math.max(outerCorner, Math.hypot(corner.x - this.origin.x, corner.z - this.origin.z));
      }
    }
    // Enclose complete rotated footprints, not just their centers. Visibility is cosmetic.
    return Math.max(this.expanded ? (this.model.detailOrbitRadius || 33) : COMPACT_RADIUS,
      houses.length ? outerCorner + 2 : 0);
  }

  zoomRadius() {
    if (!this.zoomReferenceDistance || !this.origin) return this.fullOrbitRadius * SKY_RADIUS_SCALE;
    const full = this.fullOrbitRadius, nearRadius = Math.min(COMPACT_RADIUS, full);
    const far = this.zoomReferenceDistance;
    const near = Math.min(far - 0.001, Math.max(this.controls.minDistance, far * nearRadius / full));
    const distance = this.playing ? this.flyRadius : this.camera.position.distanceTo(this.controls.target);
    const t = THREE.MathUtils.clamp((distance - near) / (far - near), 0, 1);
    return THREE.MathUtils.lerp(nearRadius, full, t * t * (3 - 2 * t)) * SKY_RADIUS_SCALE;
  }

  advanceZoom(timestamp) {
    if (!this.data || !Number.isFinite(this.skyRadius)) return false;
    const target = this.zoomRadius();
    const delta = target - this.skyRadius;
    if (Math.abs(delta) < 0.0001) {
      if (delta) this.applySkyRadius(target);
      this.zoomTimestamp = undefined;
      return false;
    }
    const dt = this.zoomTimestamp === undefined ? 16 : Math.min(64, Math.max(0, timestamp - this.zoomTimestamp));
    this.zoomTimestamp = timestamp;
    this.applySkyRadius(this.skyRadius + delta * (1 - Math.exp(-dt / 120)));
    return true;
  }

  applySkyRadius(radius) {
    if (!Number.isFinite(radius) || !this.skyRadius || Math.abs(radius - this.skyRadius) < 1e-10) return;
    const factor = radius / this.skyRadius;
    const matrix = new THREE.Matrix4().makeScale(factor, factor, factor);
    matrix.setPosition(this.origin.clone().multiplyScalar(1 - factor));
    const move = object => {
      if (Number.isFinite(object.userData.skyAzimuth)) {
        object.position.copy(skyVector(object.userData.skyAzimuth, 0, radius + 1).add(this.origin));
      } else if (object.isLine || object.isLine2 || object.name === 'horizon-tint') {
        object.geometry.applyMatrix4(matrix);
        object.computeLineDistances?.();
      } else {
        const offset = object.userData.skyLabelOffset || 0;
        object.position.y -= offset;
        object.position.applyMatrix4(matrix);
        object.position.y += offset;
      }
    };
    // Reuse geometry and textures during wheel/pinch animation; no astronomy or building rebuild.
    for (const group of [this.horizon, this.paths, this.planetPaths, this.planetCurrent]) {
      for (const object of group.children) move(object);
    }
    for (const object of this.current.children) {
      if (object.userData.skyScaled) move(object);
      if (object.name === 'sun-ray-lit') {
        const direction = skyVector(this.data.sun.azimuth, this.data.sun.elevation, 1);
        const end = this.origin.clone().addScaledVector(direction, Math.max(radius, object.userData.obstructionEnd || 0));
        const positions = object.geometry.attributes.position;
        positions.setXYZ(1, end.x, end.y, end.z); positions.needsUpdate = true;
        object.geometry.computeBoundingSphere(); object.computeLineDistances();
      }
    }
    this.shadowState?.point.applyMatrix4(matrix);
    this.skyRadius = radius;
    this.annualPreview?.syncProjection();
  }

  makeHorizon() {
    release(this.horizon);
    const tint = new THREE.Mesh(
      new THREE.CircleGeometry(this.skyRadius, 96).rotateX(-Math.PI / 2).translate(this.origin.x, this.origin.y, this.origin.z),
      new THREE.MeshBasicMaterial({ color: 0x67b981, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false })
    );
    tint.name = 'horizon-tint';
    // The horizon is at panel-center height, not ground level. Keep its tint
    // outside the garage footprint in world space, including during sky zoom.
    const clearRadius = Math.hypot(this.model.width + 1, this.model.length + 1) / 2 + 0.05;
    tint.userData.garageClearRadius = clearRadius;
    tint.material.onBeforeCompile = shader => {
      shader.uniforms.garageClearRadius = { value: clearRadius };
      shader.vertexShader = 'varying vec3 vGarageHorizonWorld;\n' + shader.vertexShader;
      shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\nvGarageHorizonWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      shader.fragmentShader = 'varying vec3 vGarageHorizonWorld;\nuniform float garageClearRadius;\n' + shader.fragmentShader;
      shader.fragmentShader = shader.fragmentShader.replace('#include <clipping_planes_fragment>',
        '#include <clipping_planes_fragment>\nif (length(vGarageHorizonWorld.xz) < garageClearRadius) discard;');
    };
    tint.material.customProgramCacheKey = () => 'garage-horizon-mask-v1';
    // Draw the translucent base before the other transparent objects, without masking paths below it.
    tint.renderOrder = -1;
    this.horizon.add(tint);
    for (const [body, color, opacity] of [['sun', 0xaebbc2, 0.24], ['moon', MOON, 0.20], ['planet', 0xaebbc2, 0.14]]) {
      const ring = [];
      const radius = this.skyRadius * this.orbitScale(body);
      for (let angle = 0; angle <= 360; angle += 2) ring.push(skyVector(angle, 0, radius).add(this.origin));
      const line = this.line(ring, color, false, this.horizon, opacity);
      line.name = 'horizon-ring-' + body;
      line.userData.body = body;
    }
    for (let angle = 0; angle < 360; angle += 45) {
      this.line([this.origin, skyVector(angle, 0, this.skyRadius).add(this.origin)], 0xaebbc2, true, this.horizon, 0.25);
    }
    for (const [a, name, color] of [[0, 'N', '#ff4355'], [90, 'E', '#55ec69'], [180, 'S', '#439cff'], [270, 'W', '#ffff00']]) {
      const label = this.label(name, color, 1.25);
      label.userData.skyAzimuth = a;
      label.position.copy(skyVector(a, 0, this.skyRadius + 1).add(this.origin));
      this.horizon.add(label);
    }
  }

  makeNeighborhood(config = {}) {
    release(this.neighborhood);
    this.neighborMeshes = [];
    const enabled = config !== false && config?.enabled !== false;
    const houses = enabled ? (Array.isArray(config?.buildings) ? config.buildings : ESTIMATED_NEIGHBORS) : [];
    for (const house of houses.slice(0, 20)) {
      if (!house || typeof house !== 'object') continue;
      const values = ['east', 'north', 'width', 'length', 'wall_height', 'ridge_height', 'roof_azimuth']
        .map(key => key === 'roof_azimuth' && house.parallel_to_garage === true ? this.model.roofAzimuth : house[key]);
      if (!values.every(value => typeof value === 'number' && Number.isFinite(value))) continue;
      const [east, north, width, length, wall, ridge, azimuth] = values;
      const ground = house.ground_height ?? 0;
      if (!Number.isFinite(ground) || Math.abs(ground) > 30 || Math.abs(east) > 100 || Math.abs(north) > 100 ||
          width <= 0 || length <= 0 || width > 50 || length > 50 || wall <= 0 || ridge < wall || ridge > 40) continue;
      const shape = new THREE.Shape();
      shape.moveTo(-width / 2, 0); shape.lineTo(width / 2, 0);
      shape.lineTo(width / 2, wall); shape.lineTo(0, ridge); shape.lineTo(-width / 2, wall); shape.closePath();
      const geometry = new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, steps: 1 });
      geometry.translate(0, 0, -length / 2);
      const name = String(house.name || 'Home').slice(0, 40);
      const direction = name.trim().toLowerCase().replace(/\u00fc/g, 'ue');
      const tint = { ost:0xb0b5b8, sued:0x8ad29a, suedwest:0xe5a6b8, west:0x8ad29a, nord:0xe6d986 }[direction] ?? null;
      const material = new THREE.MeshBasicMaterial({ color: tint ?? 0xa8c7d3, transparent: true, opacity: 0.10,
        depthTest: true, depthWrite: false, side: THREE.DoubleSide });
      const mesh = new THREE.Mesh(geometry, material);
      mesh.name = 'estimated-neighbor'; mesh.userData.label = name;
      mesh.position.set(east, ground, -north); mesh.rotation.y = (90 - azimuth) * RAD;
      mesh.updateMatrix();
      mesh.userData.groundShadowPoints=[];
      for(const y of [0,wall])for(const x of [-width/2,width/2])for(const z of [-length/2,length/2])mesh.userData.groundShadowPoints.push(new THREE.Vector3(x,y,z).applyMatrix4(mesh.matrix));
      for(const z of [-length/2,length/2])mesh.userData.groundShadowPoints.push(new THREE.Vector3(0,ridge,z).applyMatrix4(mesh.matrix));
      mesh.userData.groundShadowHeight=Math.max(.01,ground+ridge);
      mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geometry),
        new THREE.LineBasicMaterial({ color: tint ?? 0xb7d0da, transparent: true, opacity: 0.48, depthWrite: false })));
      this.neighborhood.add(mesh); this.neighborMeshes.push(mesh);
    }
    this.neighborhood.visible = enabled;
    this.prepareStaticTransforms(this.neighborhood);
    this.houseDayKey = undefined;
    this.groundShadowHouseMask = undefined;
    this.root.querySelector('.house-mode').hidden = !this.neighborMeshes.length;
  }

  refreshNeighborhood() {
    if (!this.neighborhood || !this.data) return false;
    const day = this.data.houseDay, now = this.data.now;
    const validDay = day && Number.isFinite(now) && now >= day.start && now < day.end;
    if (this.houseMode === 'auto' && validDay) {
      const key = JSON.stringify(['house-windows-v2', day.key, this.geometryKey]);
      if (key !== this.houseDayKey) {
        let cached;
        try { cached = JSON.parse(localStorage.getItem('pvGarageDemoRich.houseDay')); } catch (_) {}
        const validWindows = rows => Array.isArray(rows) && rows.length === this.neighborMeshes.length && rows.every(row =>
          ['sun', 'moon'].every(body => Array.isArray(row?.[body]) && row[body].length <= 128 && row[body].every(w =>
            Array.isArray(w) && w.length === 2 && w.every(Number.isFinite) && w[0] >= day.start && w[1] <= day.end && w[1] >= w[0])));
        if (cached?.key === key && validWindows(cached.windows)) {
          this.houseWindows = cached.windows;
        } else {
          this.houseWindows = this.dailyHouseWindows(day);
          if (this.houseWindows) {
            try { localStorage.setItem('pvGarageDemoRich.houseDay', JSON.stringify({key, windows:this.houseWindows})); } catch (_) {}
          }
        }
        this.houseDayKey = key;
      }
    } else if (!validDay) {
      this.houseDayKey = undefined;
      this.houseWindows = undefined;
    }
    const groupVisible = this.houseMode !== 'off';
    let changed = this.neighborhood.visible !== groupVisible;
    this.neighborhood.visible = groupVisible;
    this.neighborMeshes.forEach((house, i) => {
      const windows = this.houseWindows?.[i];
      const visible = this.houseMode !== 'auto' || !windows || ['sun', 'moon'].some(body =>
        this.data[body]?.elevation > 0 && windows[body].some(([start, end]) => now >= start && now <= end));
      changed ||= house.visible !== visible;
      house.visible = visible;
    });
    return changed;
  }

  dailyHouseWindows(day) {
    // Conservative box sweep: keep borderline houses; display filtering never changes physical rays.
    if (!['sun', 'moon'].every(body => Array.isArray(day[body]) && day[body].length >= 2 && day[body].every((s, i, samples) =>
      [s.time, s.azimuth, s.elevation].every(Number.isFinite) && (!i || s.time > samples[i - 1].time)))) return null;
    this.building.updateMatrixWorld(true);
    this.neighborhood.updateMatrixWorld(true);
    const garage = new THREE.Box3().setFromObject(this.building);
    const origin = garage.getCenter(new THREE.Vector3());
    // Half-metre tolerance covers sampling boundaries and estimated footprints.
    const extent = garage.getSize(new THREE.Vector3()).multiplyScalar(0.5).addScalar(0.5);
    const ray = new THREE.Ray(origin), hit = new THREE.Vector3();
    const boxes = this.neighborMeshes.map(house => {
      house.geometry.computeBoundingBox();
      const box = house.geometry.boundingBox.clone().applyMatrix4(house.matrixWorld);
      box.min.sub(extent); box.max.add(extent);
      return box;
    });
    const windows = boxes.map(() => ({sun:[], moon:[]})), padding = 5 * 60000;
    for (const body of ['sun', 'moon']) {
      const samples = day[body];
      for (let i = 0; i < samples.length - 1; i++) {
        const a = samples[i], b = samples[i + 1];
        const delta = ((b.azimuth - a.azimuth + 540) % 360) - 180;
        const steps = Math.max(1, Math.ceil(Math.max(Math.abs(delta), Math.abs(b.elevation - a.elevation)) / 0.25));
        for (let j = 0; j <= steps; j++) {
          const t = j / steps, elevation = a.elevation + (b.elevation - a.elevation) * t;
          if (elevation <= 0) continue;
          ray.direction.copy(skyVector(a.azimuth + delta * t, elevation, 1));
          const time = a.time + (b.time - a.time) * t;
          const start = Math.max(day.start, time - padding), end = Math.min(day.end, time + padding);
          boxes.forEach((box, index) => {
            if (!ray.intersectBox(box, hit)) return;
            const runs = windows[index][body], last = runs[runs.length - 1];
            if (last && start <= last[1]) last[1] = Math.max(last[1], end);
            else runs.push([start, end]);
          });
        }
      }
    }
    return windows;
  }

  neighborObstruction(origin, direction) {
    // Infinite physical ray: the symbolic sky radius must not exclude distant buildings.
    this.neighborRay ||= new THREE.Raycaster();
    this.neighborRay.set(origin, direction);
    this.neighborRay.near = 0.001;
    this.neighborRay.far = Infinity;
    this.neighborhood.updateMatrixWorld(true);
    const hits = this.neighborRay.intersectObjects(this.neighborMeshes, false);
    return hits.length ? hits[hits.length - 1] : null;
  }

  sunlightLine(origin, direction, minimumLength, parent = this.current) {
    const hit = this.neighborObstruction(origin, direction);
    const shadowEnd = hit?.distance || 0;
    const length = Math.max(minimumLength, shadowEnd ? shadowEnd + 2 : 0);
    if (shadowEnd) {
      const dim = this.currentLine('sun-ray-attenuated', [origin, origin.clone().addScaledVector(direction, shadowEnd)], SUN, 0.20);
      dim.name = 'sun-ray-attenuated';
      dim.userData = { estimated: true, building: hit.object.userData.label };
    }
    const lit = this.currentLine('sun-ray-lit', [origin.clone().addScaledVector(direction, shadowEnd), origin.clone().addScaledVector(direction, length)], SUN, 0.85);
    lit.name = 'sun-ray-lit';
    lit.userData.obstructionEnd = shadowEnd ? shadowEnd + 2 : 0;
    return hit;
  }

  currentLine(key, points, color, opacity) {
    this._currentLines ||= new Map();
    let line = this._currentLines.get(key);
    if (!line) {
      line = this.line(points, color, true, this.current, opacity);
      line.name = key;
      this._currentLines.set(key, line);
    } else {
      const positions = line.geometry.attributes.position;
      points.forEach((point, i) => positions.setXYZ(i, point.x, point.y, point.z));
      positions.needsUpdate = true;
      const distances = line.geometry.attributes.lineDistance;
      distances.setX(0, 0); distances.setX(1, points[0].distanceTo(points[1]));
      distances.needsUpdate = true;
      line.geometry.computeBoundingSphere();
    }
    line.visible = true;
    line.userData.skyScaled = !key.startsWith('sun-ray-');
    return line;
  }

  line(points, color, dashed, parent, opacity = 1) {
    const geometry = new THREE.BufferGeometry().setFromPoints(points);
    const material = dashed
      ? new THREE.LineDashedMaterial({ color, dashSize: 0.19, gapSize: 0.13, transparent: opacity < 1, opacity })
      : new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity });
    // Guide lines should respect buildings, but never punch holes in a sky marker.
    material.depthWrite = false;
    const line = new THREE.Line(geometry, material);
    if (dashed) line.computeLineDistances();
    parent.add(line);
    return line;
  }

  orbitScale(body) {
    return body === 'sun' ? 1 : body === 'moon' ? 0.90 : 0.95;
  }

  horizonIntersections(points, segments = false) {
    const hits = [], epsilon = 1e-7;
    const add = point => {
      point.y = 0;
      if (point.lengthSq() < epsilon * epsilon) return;
      point.normalize();
      if (!hits.some(hit => hit.distanceToSquared(point) < 1e-8)) hits.push(point);
    };
    for (let i = 1; i < points.length; i += segments ? 2 : 1) {
      const a = points[i - 1], b = points[i];
      if (![a.x,a.y,a.z,b.x,b.y,b.z].every(Number.isFinite)) continue;
      if (Math.abs(a.y) <= epsilon && Math.abs(b.y) <= epsilon) continue;
      if (Math.abs(a.y) <= epsilon) add(a.clone());
      if (Math.abs(b.y) <= epsilon) add(b.clone());
      if (a.y * b.y < 0) add(a.clone().lerp(b, -a.y / (b.y - a.y)));
    }
    return hits;
  }

  horizonCrossingMarker(color) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 32;
    const ctx = canvas.getContext('2d');
    ctx.beginPath(); ctx.arc(16,16,11,0,Math.PI*2);
    ctx.fillStyle = new THREE.Color(color).getStyle(); ctx.fill();
    ctx.strokeStyle = '#000000'; ctx.lineWidth = 4; ctx.stroke();
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const marker = this.skyMarker(new THREE.SpriteMaterial({ map:texture, transparent:true, depthTest:true, depthWrite:false }), .26, 8);
    marker.name = 'horizon-crossing';
    return marker;
  }

  trajectory(samples, color, body) {
    let run = [], previous;
    const flush = () => {
      if (run.length > 1) {
        if (previous < 0) {
          // Mesh-based lines support subpixel widths, unlike native WebGL lines.
          const geometry = new LineGeometry().setPositions(run.flatMap(point => point.toArray()));
          const material = new LineMaterial({ color, linewidth: body==='moon'?.35:.5, dashed: true,
            transparent:body==='moon', opacity:body==='moon'?.4:1, depthWrite:false,
            dashSize: 0.19, gapSize: 0.13, alphaToCoverage: true });
          const line = new Line2(geometry, material);
          line.name = 'night-trajectory';
          line.userData.body = body;
          line.computeLineDistances();
          this.paths.add(line);
        } else this.line(run, color, false, this.paths,body==='moon'?.6:1).userData.body = body;
      }
      run = [];
    };
    for (const sample of samples) {
      if (!Number.isFinite(sample.azimuth) || !Number.isFinite(sample.elevation)) continue;
      const point = skyVector(sample.azimuth, sample.elevation, this.skyRadius * this.orbitScale(body)).add(this.origin);
      if (previous !== undefined && (sample.elevation >= 0) !== (previous >= 0)) {
        run.push(point); flush(); run.push(point);
      } else run.push(point);
      previous = sample.elevation;
    }
    flush();
    const points = samples.map(sample => skyVector(sample.azimuth, sample.elevation, 1));
    for (const point of this.horizonIntersections(points)) {
      const marker = this.horizonCrossingMarker(color);
      marker.userData.body = body;
      marker.position.copy(point).multiplyScalar(this.skyRadius * this.orbitScale(body)).add(this.origin);
      this.paths.add(marker);
    }
  }

  makePaths(data) {
    release(this.paths);
    this.trajectory(data.tracks.sun, SUN, 'sun');
    this.trajectory(data.tracks.moon, MOON, 'moon');
    for (const event of data.tracks.events) {
      if (!Number.isFinite(event.azimuth) || !Number.isFinite(event.elevation)) continue;
      const body = event.label.startsWith('M') ? 'moon' : 'sun';
      const point = skyVector(event.azimuth, event.elevation, this.skyRadius * this.orbitScale(body)).add(this.origin);
      const color = event.label.startsWith('M') ? MOON : SUN;
      const dot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color, depthWrite: false }));
      dot.userData.body = body;
      dot.position.copy(point); this.paths.add(dot);
      const text = this.label(event.label, color === SUN ? '#ffff00' : '#58bcff', 0.85);
      text.userData.skyLabelOffset = 0.65;
      text.userData.body = body;
      text.position.copy(point).add(new THREE.Vector3(0, 0.65, 0)); this.paths.add(text);
    }
  }

  moonMarker(lightPath) {
    if (!this._moonSprite) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 128;
      const map = new THREE.CanvasTexture(canvas);
      map.colorSpace = THREE.SRGBColorSpace;
      const material = new THREE.SpriteMaterial({ map, transparent: true, depthTest: true, depthWrite: false });
      const sprite = this.skyMarker(material, SKY_MARKER_DIAMETER * MOON_MARKER_SCALE, SKY_MARKER_MIN_PIXELS * MOON_MARKER_SCALE);
      sprite.name = 'moon-phase';
      sprite.userData.skyScaled = true;
      sprite.renderOrder = 1;
      this._moonSprite = sprite;
      this.current.add(sprite);
    }
    const sprite = this._moonSprite;
    if (sprite.userData.lightPath !== lightPath) {
      const map = sprite.material.map;
      const ctx = map.image.getContext('2d');
      ctx.clearRect(0, 0, 128, 128);
      ctx.save();
      ctx.translate(64, 64);
      ctx.scale(59, 59);
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, 2 * Math.PI);
      ctx.fillStyle = '#344553';
      ctx.fill();
      if (lightPath) {
        const light = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
        light.addColorStop(0, '#fff3d4');
        light.addColorStop(1, '#ffdc94');
        ctx.fillStyle = light;
        ctx.fill(new Path2D(lightPath));
      }
      ctx.strokeStyle = 'rgba(217,234,255,0.38)';
      ctx.lineWidth = 0.046;
      ctx.stroke();
      ctx.restore();
      sprite.userData.lightPath = lightPath;
      map.needsUpdate = true;
    }
    return sprite;
  }

  skyMarker(material, diameter, minimumPixels) {
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(diameter, diameter, 1);
    const cameraPoint = new THREE.Vector3(), referencePoint = new THREE.Vector3();
    sprite.onBeforeRender = (renderer, scene, camera) => {
      cameraPoint.copy(sprite.position).applyMatrix4(camera.matrixWorldInverse);
      referencePoint.copy(this.origin).applyMatrix4(camera.matrixWorldInverse);
      const pixelSize = 2 * Math.max(0, -cameraPoint.z) * Math.tan(camera.fov * RAD / 2) / Math.max(1, this.renderHeight);
      // Use the common scene-center distance: neither body grows when its symbolic orbit comes closer.
      const referencePixelSize = 2 * Math.max(0.1, -referencePoint.z) * Math.tan(camera.fov * RAD / 2) / Math.max(1, this.renderHeight);
      const size = Math.max(diameter / referencePixelSize, minimumPixels) * pixelSize * (sprite.userData.markerScale ?? 1);
      sprite.scale.set(size, size, 1);
      sprite.updateMatrixWorld();
    };
    return sprite;
  }

  sunMarker(point, elevation) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 80;
    const ctx = canvas.getContext('2d');
    ctx.lineCap = 'round';
    for (const [color, width] of [['#000000', 4], ['#ffffff', 2]]) {
      ctx.strokeStyle = color; ctx.lineWidth = width;
      for (let i = 0; i < 8; i++) {
        const a = i * Math.PI / 4;
        ctx.beginPath(); ctx.moveTo(40 + 32 * Math.cos(a), 40 + 32 * Math.sin(a));
        ctx.lineTo(40 + 36 * Math.cos(a), 40 + 36 * Math.sin(a)); ctx.stroke();
      }
    }
    ctx.beginPath(); ctx.arc(40, 40, 28, 0, Math.PI * 2);
    if (elevation >= 0) { ctx.fillStyle = '#ffffff'; ctx.fill(); }
    ctx.strokeStyle = '#000000'; ctx.lineWidth = elevation < 0 ? 9 : 4; ctx.stroke();
    if (elevation < 0) { ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 6; ctx.stroke(); }
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const sprite = this.skyMarker(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: true, depthWrite: false, opacity: 1 }), SKY_MARKER_DIAMETER, SKY_MARKER_MIN_PIXELS);
    sprite.name = 'sun-marker'; sprite.position.copy(point);
    return sprite;
  }

  eclipseMoonMarker(newMoon) {
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
    const ctx = canvas.getContext('2d');
    ctx.beginPath(); ctx.arc(32,32,28,0,Math.PI*2);
    ctx.fillStyle = newMoon ? '#101820' : '#d9e4ef'; ctx.fill();
    ctx.strokeStyle = '#000000'; ctx.lineWidth = 6; ctx.stroke();
    ctx.strokeStyle = '#58bcff'; ctx.lineWidth = 2; ctx.stroke();
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    return this.skyMarker(new THREE.SpriteMaterial({ map:texture, transparent:true, depthTest:true, depthWrite:false }),
      SKY_MARKER_DIAMETER * MOON_MARKER_SCALE, SKY_MARKER_MIN_PIXELS * MOON_MARKER_SCALE);
  }

  makeCurrent(data) {
    // Keep GPU resources across position updates. Inactive branches remain hidden for reuse.
    for (const object of this.current.children) object.visible = false;
    this.shadowState = data.sun.elevation > 0 && data.sun.shadowLevel > 0
      ? { point: skyVector(data.sun.azimuth, data.sun.elevation, this.skyRadius).add(this.origin), level: data.sun.shadowLevel, color: data.sun.shadowColor }
      : null;
    for (const [name, body, color] of [['Sun', data.sun, SUN], ['Moon', data.moon, MOON]]) {
      if (!Number.isFinite(body.azimuth) || !Number.isFinite(body.elevation)) continue;
      const point = skyVector(body.azimuth, body.elevation, this.skyRadius * this.orbitScale(name === 'Moon' ? 'moon' : 'sun')).add(this.origin);
      if (name === 'Moon') {
        const moon = this.moonMarker(body.lightPath ?? '');
        moon.position.copy(point);
        moon.material.opacity = 1 - .75 * THREE.MathUtils.smoothstep(-body.elevation, 0, 6);
        moon.visible = true;
      } else {
        const above = body.elevation >= 0;
        if (!this._sunMarker || this._sunAbove !== above) {
          const fresh = this.sunMarker(point, body.elevation);
          if (this._sunMarker) {
            this._sunMarker.material.map.dispose();
            this._sunMarker.material.map = fresh.material.map;
            this._sunMarker.material.needsUpdate = true;
            fresh.material.dispose();
          } else {
            this._sunMarker = fresh; this.current.add(fresh);
            fresh.userData.skyScaled = true;
          }
          this._sunAbove = above;
        }
        this._sunMarker.position.copy(point); this._sunMarker.visible = true;
      }
      if (name === 'Sun' && body.elevation > 0) {
        this.sunlightLine(this.origin, skyVector(body.azimuth, body.elevation, 1), this.skyRadius);
      } else this.currentLine(name + '-radius', [this.origin, point], color, 0.75);
      this.currentLine(name + '-height', [point, new THREE.Vector3(point.x, this.origin.y, point.z)], color, 0.35);
    }
    this.panelSunVectors(data.sun);
  }

  updateShadowMarker() {
    if (this.annualPreview?.running) {
      if (this.shadowDom) this.setShadowVisible(false);
      else this.root.querySelector('.shadow-marker').hidden = true;
      return;
    }
    if (!this.shadowDom) {
      const marker = this.root.querySelector('.shadow-marker');
      this.shadowDom = { marker, lines: Array.from(marker.querySelectorAll('line')),
        color: marker.querySelector('.shadow-color'), title: marker.querySelector('title'),
        visible: !marker.hasAttribute('hidden') };
    }
    const dom = this.shadowDom;
    const state = this.shadowState;
    if (!state || !this.renderWidth || !this.renderHeight) return this.setShadowVisible(false);
    const scratch = this.shadowMarkerScratch ||= {
      projected: new THREE.Vector3(), direction: new THREE.Vector3(),
      origin: new THREE.Vector3(), edge: new THREE.Vector3(), right: new THREE.Vector3(), hits: []
    };
    const p = scratch.projected.copy(state.point).project(this.camera);
    // An offscreen marker cannot be shown, so skip the recursive building raycast.
    if (![p.x, p.y, p.z].every(Number.isFinite) || p.z < -1 || p.z > 1 || Math.abs(p.x) > 1 || Math.abs(p.y) > 1) return this.setShadowVisible(false);
    this.shadowOcclusionRay ||= new THREE.Raycaster();
    const toSun = scratch.direction.copy(state.point).sub(this.camera.position);
    this.shadowOcclusionRay.far = toSun.length();
    this.shadowOcclusionRay.set(this.camera.position, toSun.normalize());
    scratch.hits.length = 0;
    const blocked = this.shadowOcclusionRay.intersectObject(this.building, true, scratch.hits).length > 0;
    scratch.hits.length = 0;
    if (blocked) return this.setShadowVisible(false);
    const o = scratch.origin.copy(this.origin).project(this.camera);
    const width = this.renderWidth, height = this.renderHeight;
    const dx = (o.x - p.x) * width, dy = -(o.y - p.y) * height;
    const length = Math.hypot(dx, dy);
    const ux = length > 0.01 ? dx / length : 0, uy = length > 0.01 ? dy / length : 1;
    // Screen-space tangent keeps the bar visible at the inner edge while rotating.
    const sunRadius = (this.current.getObjectByName('sun-marker')?.scale.x || 0.9) * 0.4;
    const edge = scratch.edge.copy(state.point).addScaledVector(scratch.right.setFromMatrixColumn(this.camera.matrixWorld, 0), sunRadius).project(this.camera);
    const radius = Math.abs(edge.x - p.x) * width / 2;
    const cx = (p.x + 1) * width / 2 + ux * (radius + 4);
    const cy = (1 - p.y) * height / 2 + uy * (radius + 4);
    const half = Math.max(6, radius + 2);
    const coordinates = [cx - uy * half, cy + ux * half, cx + uy * half, cy - ux * half];
    for (const [i, attribute] of ['x1', 'y1', 'x2', 'y2'].entries()) {
      if (dom.coordinates?.[i] === coordinates[i]) continue;
      for (const line of dom.lines) line.setAttribute(attribute, coordinates[i]);
    }
    dom.coordinates = coordinates;
    const color = state.color || (state.level >= 1 ? '#ff4355' : '#ffff00');
    if (dom.stroke !== color) { dom.color.setAttribute('stroke', color); dom.stroke = color; }
    const title = state.level >= 1 ? 'Full shadow (object model)' : 'Partial shadow (object model)';
    if (dom.label !== title) {
      dom.title.textContent = title;
      dom.marker.setAttribute('aria-label', title);
      dom.label = title;
    }
    this.setShadowVisible(true);
  }

  setShadowVisible(visible) {
    const dom = this.shadowDom;
    if (dom.visible === visible) return;
    if (visible) dom.marker.removeAttribute('hidden');
    else dom.marker.setAttribute('hidden', '');
    dom.visible = visible;
  }

  panelSunVectors(sun) {
    if (!Number.isFinite(sun.azimuth) || !Number.isFinite(sun.elevation) || sun.elevation <= 0) return;
    const { width, wallHeight, pitch } = this.model;
    const sunDirection = skyVector(sun.azimuth, sun.elevation, 1);
    const slope = pitch * RAD;
    const ridge = wallHeight + width / 2 * Math.tan(slope);
    this.building.updateMatrixWorld(true);
    for (const side of [-1, 1]) {
      const normal = new THREE.Vector3(side * Math.sin(slope), Math.cos(slope), 0)
        .transformDirection(this.building.matrixWorld);
      const incidence = normal.dot(sunDirection);
      if (incidence <= 1e-6) continue;
      const target = this.building.localToWorld(new THREE.Vector3(side * width / 4,
        ridge - width / 4 * Math.tan(slope) + 0.12, 0)).addScaledVector(normal, 0.04);
      // Parallel incident rays preserve the real solar direction despite the symbolic sky radius.
      const length = 3.5;
      const start = target.clone().addScaledVector(sunDirection, length);
      this._panelArrows ||= new Map();
      let arrow = this._panelArrows.get(side);
      if (!arrow) {
        arrow = new THREE.ArrowHelper(sunDirection.clone().negate(), start, length, SUN, 0.45, 0.24);
        arrow.name = 'panel-sun-vector';
        this._panelArrows.set(side, arrow); this.current.add(arrow);
      } else {
        arrow.position.copy(start); arrow.setDirection(sunDirection.clone().negate());
      }
      arrow.visible = true;
      arrow.userData = { side, incidence, target: target.toArray(), direction: sunDirection.clone().negate().toArray(), length };
      const blocked = !!this.neighborObstruction(target, sunDirection);
      for (const part of [arrow.line, arrow.cone]) {
        if (part.material.transparent !== blocked) part.material.needsUpdate = true;
        part.material.transparent = blocked; part.material.opacity = blocked ? 0.20 : 1;
        part.material.depthWrite = !blocked;
      }
      if (blocked) arrow.userData.estimatedObstruction = true;
    }
  }

  refreshPlanets() {
    const enabled = !!this.planetPathsEnabled;
    const fullOrbit = !!this.expanded && this.showPlanetsBelow;
    const selected = id => !this.expanded || this.selectedPlanets[id];
    for (const button of this.root.querySelectorAll('.planet-choice')) {
      button.setAttribute('aria-pressed', String(enabled && this.selectedPlanets[button.dataset.planet]));
    }
    const horizonButton = this.root.querySelector('.horizon-toggle');
    horizonButton.setAttribute('aria-pressed', String(this.showPlanetsBelow));
    horizonButton.title = this.showPlanetsBelow ? 'Above and below: switch to above horizon only' : 'Above only: show above and below horizon';
    horizonButton.setAttribute('aria-label', horizonButton.title);
    horizonButton.querySelector('.below-arrow').style.display = this.showPlanetsBelow ? '' : 'none';
    const sunElevation = this.data?.sun?.elevation;
    const darkEnough = Number.isFinite(sunElevation) && sunElevation <= 0;
    this.planetPaths.visible = this.planetCurrent.visible = enabled && darkEnough;
    const button = this.root.querySelector('.planet-toggle');
    button.setAttribute('aria-pressed', String(enabled));
    const title = enabled ? 'Hide planet paths' : 'Show planet paths';
    button.title = title;
    button.setAttribute('aria-label', title);
    const data = this.planetData;
    if (!enabled || !darkEnough || !data) return;
    if (this.planetTrackKey !== data.key) {
      release(this.planetPaths);
      for (const body of data.bodies) {
        const hits = [];
        for (const samples of body.segments) {
          for (const point of this.horizonIntersections(samples.map(sample => skyVector(sample.azimuth, sample.elevation, 1)))) {
            if (!hits.some(hit => hit.distanceToSquared(point) < 1e-8)) hits.push(point);
          }
        }
        for (const point of hits) {
          const marker = this.horizonCrossingMarker(body.color);
          marker.userData = { planet:body.id, body:body.id, below:false };
          marker.position.copy(point).multiplyScalar(this.skyRadius * this.orbitScale(body.id)).add(this.origin);
          this.planetPaths.add(marker);
        }
      }
      for (const body of data.bodies) for (const [below, segments] of [[false, body.segments], [true, body.nightSegments || []]]) for (const samples of segments) {
        // Defensive clipping also prevents below-horizon chords in malformed data.
        let run = [];
        const flush = () => {
          if (run.length > 1) {
            const line = this.line(run, body.color, below, this.planetPaths, below ? 0.22 : 0.42);
            line.material.depthWrite = false;
            line.name = 'planet-path'; line.userData.planet = body.id;
            line.userData.below = below;
          }
          run = [];
        };
        for (const sample of samples) {
          if (Number.isFinite(sample.azimuth) && Number.isFinite(sample.elevation) && (below ? sample.elevation <= 0 : sample.elevation >= 0)) run.push(skyVector(sample.azimuth, sample.elevation, this.skyRadius * this.orbitScale(body.id)).add(this.origin));
          else flush();
        }
        flush();
      }
      this.planetTrackKey = data.key;
    }
    const aboveHorizon = new Set(data.bodies
      .filter(body => Number.isFinite(body.azimuth) && Number.isFinite(body.elevation) && body.elevation > 0)
      .map(body => body.id));
    const validPositions = new Set(data.bodies.filter(body => Number.isFinite(body.azimuth) && Number.isFinite(body.elevation)).map(body => body.id));
    for (const path of this.planetPaths.children) {
      const id = path.userData.planet;
      path.visible = !!selected(id) && validPositions.has(id) && (fullOrbit || (!path.userData.below && aboveHorizon.has(id)));
    }
    const key = JSON.stringify([fullOrbit, data.bodies.map(({ id, azimuth, elevation }) => [id, azimuth, elevation, selected(id)])]);
    if (key !== this.planetCurrentKey) {
      release(this.planetCurrent);
      for (const body of data.bodies) {
        if (!selected(body.id) || !Number.isFinite(body.azimuth) || !Number.isFinite(body.elevation) || (!fullOrbit && body.elevation <= 0)) continue;
        const point = skyVector(body.azimuth, body.elevation, this.skyRadius * this.orbitScale(body.id)).add(this.origin);
        const marker = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: body.color, depthWrite: false }));
        marker.name = 'planet-marker'; marker.userData.planet = body.id;
        marker.position.copy(point); this.planetCurrent.add(marker);
        const label = this.label(body.label, body.color, 0.6);
        label.position.copy(point).add(new THREE.Vector3(0, 0.45, 0));
        label.name = 'planet-label'; label.userData.planet = body.id;
        label.userData.skyLabelOffset = 0.45;
        this.planetCurrent.add(label);
      }
      this.planetCurrentKey = key;
    }
  }

  syncAircraftOptions() {
    const plane = this.root.querySelector('[data-aircraft-setting="aircraft"]');
    const destination = this.root.querySelector('[data-aircraft-setting="aircraftDestinations"]');
    if (plane) plane.checked = this.aircraftEnabled;
    if (destination) { destination.checked = this.aircraftDestinationsEnabled;destination.disabled = !this.aircraftEnabled; }
  }

  applyAircraftVisibility() {
    if (!this.aircraft) return;
    this.aircraft.group.visible = this.aircraftEnabled && this.aircraft.hasData && !this.annualPreview?.running;
    this.aircraft.labels.visible = this.aircraftDestinationsEnabled;
    if (this.aircraftCredit) this.aircraftCredit.hidden = !this.aircraftEnabled || !this.data?.aircraftLocation || !!this.annualPreview?.running;
  }

  setAircraft(payload, location) {
    if (this.disposed || !this.origin) return;
    if (this.data) { this.data.aircraft = payload; this.data.aircraftLocation = location; }
    this.aircraft.update(payload, location, this.origin);
    this.applyAircraftVisibility();
    this.requestRender();
  }

  update(data) {
    if (this.disposed) return;
    if (this.annualPreview?.deferUpdate(data)) return;
    const garageShape = model => {
      const {surroundings, ...garage} = model || {};
      return JSON.stringify(garage);
    };
    // Location only hides/restores neighbors; it must not refit the user's camera.
    const preserveView = this.cameraReady && this.data?.location?.id && data.location?.id &&
      this.data.location.id !== data.location.id && garageShape(this.data.model) === garageShape(data.model);
    this.data = data;
    if (data.location?.id && this.annualPreview) {
      this.annualPreview.locationId = data.location.id;
      this.annualPreview.locationSelect.value = data.location.id;
    }
    const previousRadius = this.skyRadius;
    this.updateExpandedDetails(data.display);
    this.updateTimeline(data.timeline);
    const geometryKey = JSON.stringify(data.model);
    const geometryChanged = this.geometryKey !== geometryKey;
    if (geometryChanged) {
      this.geometryKey = geometryKey;
      this.makeBuilding(data.model);
      this.weather?.place(data.model);
      this.weather?.atmosphere.stars.position.copy(this.origin);
      this.weather?.atmosphere.starLines.position.copy(this.origin);
      if (!preserveView) this.cameraReady = false;
    }
    const housesChanged = this.refreshNeighborhood();
    const radiusModeChanged = this.radiusMode !== !!this.expanded;
    if ((!preserveView && geometryChanged) || radiusModeChanged || !this.fullOrbitRadius)
      this.fullOrbitRadius = this.orbitRadius();
    if ((!preserveView && geometryChanged) || radiusModeChanged || !this.skyRadius) {
      this.skyRadius = this.fullOrbitRadius;
      this.zoomTimestamp = undefined;
    }
    this.radiusMode = !!this.expanded;
    const projectionChanged = previousRadius !== this.skyRadius;
    if (projectionChanged || geometryChanged) this.makeHorizon();
    const tracksChanged = radiusModeChanged || projectionChanged || geometryChanged || this.trackKey !== data.tracks.key;
    if (tracksChanged) {
      this.trackKey = data.tracks.key;
      this.makePaths(data);
    }
    const currentKey = JSON.stringify([data.sun.azimuth, data.sun.elevation, data.sun.shadowLevel, data.sun.shadowColor,
      data.moon.azimuth, data.moon.elevation, data.moon.lightPath]);
    const currentChanged = projectionChanged || geometryChanged || this.currentKey !== currentKey;
    if (currentChanged) {
      this.makeCurrent(data);
      this.currentKey = currentKey;
    }
    this.planetData = data.planets;
    if (this.planetPathsEnabled === undefined) {
      let saved;
      try { saved = localStorage.getItem('pvGarageDemoRich.planetPaths'); } catch (_) {}
      this.planetPathsEnabled = saved === 'true' || (saved !== 'false' && data.planets?.defaultVisible === true);
    }
    const oldPlanetTrackKey = this.planetTrackKey, oldPlanetCurrentKey = this.planetCurrentKey;
    if (geometryChanged || projectionChanged) this.planetTrackKey = this.planetCurrentKey = undefined;
    this.refreshPlanets();
    this.setAircraft(data.aircraft, data.aircraftLocation);
    this.resize();
    if (!this.browserSettingsRestored) {
      this.browserSettingsRestored = true;
      this.restoreBrowserSettings();
    }
    if (housesChanged || geometryChanged || tracksChanged || currentChanged || oldPlanetTrackKey !== this.planetTrackKey || oldPlanetCurrentKey !== this.planetCurrentKey) this.requestRender();
  }

  dispose() {
    this.releaseBackground?.();
    this.releaseBackground = null;
    this.disposed = true;
    this.weatherObserver?.disconnect();
    this.weather?.dispose();
    this.aircraft?.dispose();
    this.aircraftCredit?.remove();
    this.annualPreview?.dispose();
    this.closeOptions();
    this.setMeasurement(false);
    this.setPlaying(false);
    if (this.expandedDialog?.open) this.expandedDialog.close();
    cancelAnimationFrame(this.frame);
    this.resizeObserver?.disconnect();
    this.weather?.dispose();
    document.removeEventListener('visibilitychange', this.visibility);
    this.controls?.dispose();
    if (this.renderer) {
      this.renderer.domElement.removeEventListener('webglcontextlost', this.onLost);
      this.renderer.domElement.removeEventListener('keydown', this.onKey);
      release(this.scene);
      this._moonSprite = null;
      this.renderer.dispose();
      this.renderer.forceContextLoss();
      this.renderer.domElement.remove();
    }
  }
}
