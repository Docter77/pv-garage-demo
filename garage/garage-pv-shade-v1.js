import { makeShadowReceiver, projectHouseShadow } from './garage-surface-shadow-v1.js';

// The only building in the demonstration is a fictional example.
export const ESTIMATED_NEIGHBORS = [];
export const GARAGE_MODEL = {width:6,length:6,wallHeight:2.5,pitch:34,roofAzimuth:90,surroundings:{enabled:true,buildings:[{name:'Example east house',east:10,north:3,width:6,length:8,wall_height:8,ridge_height:10,roof_azimuth:90}]},detailOrbitRadius:20};

const RAD=Math.PI/180,EPS=1e-9;
const dot=(a,b)=>a.x*b.x+a.y*b.y+a.z*b.z;
const sub=(a,b)=>({x:a.x-b.x,y:a.y-b.y,z:a.z-b.z});
const rotateY=(p,a)=>({x:p.x*Math.cos(a)+p.z*Math.sin(a),y:p.y,z:-p.x*Math.sin(a)+p.z*Math.cos(a)});
const rotateZ=(p,a)=>({x:p.x*Math.cos(a)-p.y*Math.sin(a),y:p.x*Math.sin(a)+p.y*Math.cos(a),z:p.z});
export const sunVector=(az,el)=>({x:Math.cos(el*RAD)*Math.sin(az*RAD),y:Math.sin(el*RAD),z:-Math.cos(el*RAD)*Math.cos(az*RAD)});

export function panelReceivers(model=GARAGE_MODEL){
  const {width,length,wallHeight,pitch,roofAzimuth}=model;
  const half=width/2,slope=Math.tan(pitch*RAD),ridge=wallHeight+half*slope,a=(90-roofAzimuth)*RAD,panels=[];
  for(const side of [-1,1])for(let row=0;row<3;row++)for(let col=0;col<3;col++){
    const x=side*(.2+(row+.5)*(half-.4)/3),z=-length/2+.2+(col+.5)*(length-.4)/3;
    const w=(half-.4)/3/Math.cos(pitch*RAD)-.08,l=(length-.4)/3-.09,b=-side*pitch*RAD;
    const vertices=[[-w/2,-l/2],[w/2,-l/2],[w/2,l/2],[-w/2,l/2]].map(([px,pz])=>{
      const p=rotateZ({x:px,y:.048,z:pz},b);p.x+=x;p.y+=ridge-Math.abs(x)*slope+.12;p.z+=z;return rotateY(p,a);
    });
    const receiver=makeShadowReceiver(vertices,rotateY(rotateZ({x:0,y:1,z:0},b),a),'panel');
    receiver.side=(roofAzimuth+(side<0?180:0)+360)%360<180?'east':'west';receiver.area=w*l;
    panels.push(receiver);
  }
  return panels;
}

export function houseVertices(model=GARAGE_MODEL){
  const c=model.surroundings;
  const houses=c===false||c?.enabled===false?[]:Array.isArray(c?.buildings)?c.buildings:ESTIMATED_NEIGHBORS;
  return houses.slice(0,20).flatMap(h=>{
    if(!h||typeof h!=='object')return [];
    const values=['east','north','width','length','wall_height','ridge_height','roof_azimuth'].map(k=>k==='roof_azimuth'&&h.parallel_to_garage===true?model.roofAzimuth:h[k]);
    if(!values.every(v=>typeof v==='number'&&Number.isFinite(v)))return [];
    const [east,north,w,l,wall,ridge,az]=values,g=h.ground_height??0;
    if(!Number.isFinite(g)||Math.abs(g)>30||Math.abs(east)>100||Math.abs(north)>100||w<=0||l<=0||w>50||l>50||wall<=0||ridge<wall||ridge>40)return [];
    const points=[];
    for(const y of [0,wall])for(const x of [-w/2,w/2])for(const z of [-l/2,l/2])points.push({x,y,z});
    for(const z of [-l/2,l/2])points.push({x:0,y:ridge,z});
    return [points.map(p=>{const q=rotateY(p,(90-az)*RAD);return{x:q.x+east,y:q.y+g,z:q.z-north};})];
  });
}

// Union area by vertical strips. Vertex/crossing X coordinates partition all
// changes of edge ordering; within each strip the covered length is linear.
export function polygonUnionArea(polygons){
  const edges=[],xs=[];
  for(const p of polygons)for(let i=0;i<p.length;i++){xs.push(p[i].x);edges.push([p[i],p[(i+1)%p.length]]);}
  for(let i=0;i<edges.length;i++)for(let j=i+1;j<edges.length;j++){
    const [a,b]=edges[i],[c,d]=edges[j],rx=b.x-a.x,ry=b.y-a.y,sx=d.x-c.x,sy=d.y-c.y,den=rx*sy-ry*sx;
    if(Math.abs(den)<EPS)continue;
    const t=((c.x-a.x)*sy-(c.y-a.y)*sx)/den,u=((c.x-a.x)*ry-(c.y-a.y)*rx)/den;
    if(t>0&&t<1&&u>0&&u<1)xs.push(a.x+t*rx);
  }
  xs.sort((a,b)=>a-b);let area=0;
  for(let i=1;i<xs.length;i++){
    const dx=xs[i]-xs[i-1];if(dx<EPS)continue;const x=(xs[i]+xs[i-1])/2,intervals=[];
    for(const p of polygons){const ys=[];for(let j=0;j<p.length;j++){
      const a=p[j],b=p[(j+1)%p.length];if((a.x<x&&b.x>x)||(b.x<x&&a.x>x))ys.push(a.y+(b.y-a.y)*(x-a.x)/(b.x-a.x));
    }if(ys.length>=2)intervals.push([Math.min(...ys),Math.max(...ys)]);}
    intervals.sort((a,b)=>a[0]-b[0]);let lo=null,hi=null,total=0;
    for(const [a,b] of intervals){if(lo===null){lo=a;hi=b;}else if(a<=hi){hi=Math.max(hi,b);}else{total+=hi-lo;lo=a;hi=b;}}
    if(lo!==null)total+=hi-lo;area+=dx*total;
  }
  return area;
}

export function calculateShade(model,azimuth,elevation){
  if(![azimuth,elevation].every(Number.isFinite)||elevation<=0)return null;
  const sun=sunVector(azimuth,elevation),houses=houseVertices(model),totals={east:{area:0,shade:0},west:{area:0,shade:0}};
  for(const r of panelReceivers(model)){
    const t=totals[r.side];t.area+=r.area;
    if(dot(r.n,sun)<=1e-5){t.shade+=r.area;continue;}
    const polygons=houses.map(h=>projectHouseShadow(r,h,sun)).filter(p=>p.length>2).map(p=>p.map(v=>{const d=sub(v,r.origin);return{x:dot(d,r.u),y:dot(d,r.v)};}));
    t.shade+=Math.min(r.area,Math.max(0,polygonUnionArea(polygons)));
  }
  return Object.fromEntries(Object.entries(totals).map(([k,t])=>[k,Math.max(0,Math.min(1,t.shade/t.area))]));
}

export function shadedMaximum(baseline,shade,elevation,incidence){
  if(!Number.isFinite(baseline)||baseline<0)return NaN;
  if(!Number.isFinite(shade)||!Number.isFinite(elevation)||!Number.isFinite(incidence))return baseline;
  // The >=80-degree branch already is the existing diffuse-only approximation.
  if(incidence>=80)return baseline;
  const diffuse=Math.min(baseline,Math.max(0,(.5-.5*Math.cos(elevation*RAD))*5000));
  return diffuse+(baseline-diffuse)*(1-Math.max(0,Math.min(1,shade)));
}
