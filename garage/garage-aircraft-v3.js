import * as THREE from './three-r180.module.min.js';

const LIMIT = 128, RAD = Math.PI / 180, RADIUS = 85;
const number = v => v === null || v === '' || typeof v === 'boolean' ? NaN : Number(v);

export function aircraftTracks(payload, location, now = Date.now()/1000) {
  if (!location || payload?.location_key !== location || !Array.isArray(payload.tracks)) return [];
  const result = [];
  for (const row of payload.tracks.slice(0, LIMIT)) {
    if (!Array.isArray(row?.points)) continue;
    const points = row.points.slice(-3).map(p => ({t:number(p?.t),az:number(p?.az),el:number(p?.el)}))
      .filter(p => [p.t,p.az,p.el].every(Number.isFinite) && now-p.t >= -30 && now-p.t < 120 && p.el >= 5 && p.el <= 90 && p.az >= 0 && p.az < 360);
    if (!points.length || now-points.at(-1).t >= 90 || points.some((p,i)=>i && (p.t<=points[i-1].t || p.t-points[i-1].t>60))) continue;
    points.destination = typeof row.destination === 'string' && /^[A-Z]{3,4}$/.test(row.destination) ? row.destination : '';
    result.push(points);
  }
  return result;
}

export class GarageAircraftLayer {
  constructor(scene, refresh) {
    this.refresh = refresh;
    this.group = new THREE.Group();
    this.group.name = 'garage-demo-aircraft';
    scene.add(this.group);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(LIMIT*3), 3));
    geometry.setDrawRange(0,0);
    this.dots = new THREE.Points(geometry,new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,toneMapped:false,
      vertexShader:'void main(){gl_PointSize=5.0;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:'void main(){float a=1.0-smoothstep(.24,.5,length(gl_PointCoord-vec2(.5)));if(a<.01)discard;gl_FragColor=vec4(.18,1.0,.38,a);}'
    }));
    const lineGeometry = new THREE.BufferGeometry();
    lineGeometry.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(LIMIT*12),3));
    lineGeometry.setDrawRange(0,0);
    this.lines = new THREE.LineSegments(lineGeometry,new THREE.LineBasicMaterial({color:0x2eff61,transparent:true,opacity:.65,depthWrite:false,toneMapped:false}));
    this.dots.frustumCulled = this.lines.frustumCulled = false;
    this.dots.renderOrder = this.lines.renderOrder = -8;
    this.group.add(this.lines,this.dots);
    // One shared text atlas and one draw call for all airport labels.
    this.atlas = document.createElement('canvas');
    this.atlas.width = 640;this.atlas.height = 1280;
    this.labelTexture = new THREE.CanvasTexture(this.atlas);
    this.labelTexture.generateMipmaps = false;
    this.labelTexture.minFilter = THREE.LinearFilter;
    const labelGeometry = new THREE.BufferGeometry();
    labelGeometry.setAttribute('position',geometry.attributes.position);
    labelGeometry.setAttribute('slot',new THREE.Float32BufferAttribute(Array.from({length:LIMIT},(_,i)=>i),1));
    labelGeometry.setDrawRange(0,0);
    this.labels = new THREE.Points(labelGeometry,new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,toneMapped:false,
      uniforms:{atlas:{value:this.labelTexture},pixelRatio:{value:1}},
      vertexShader:'attribute float slot;varying float cell;uniform float pixelRatio;void main(){cell=slot;gl_PointSize=80.0*pixelRatio;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader:'uniform sampler2D atlas;varying float cell;void main(){vec2 uv=vec2((mod(cell,8.0)+gl_PointCoord.x)/8.0,1.0-(floor(cell/8.0)+gl_PointCoord.y)/16.0);vec4 c=texture2D(atlas,uv);if(c.a<.01)discard;gl_FragColor=c;}'
    }));
    this.labels.frustumCulled=false;this.labels.renderOrder=-7;
    this.group.add(this.labels);
    this.group.visible = false;
  }

  update(payload,location,origin) {
    if (this.disposed) return;
    clearTimeout(this.timer);
    this.payload=payload;this.location=location;
    if(origin)this.group.position.copy(origin);
    const now=Date.now()/1000,tracks=aircraftTracks(payload,location,now);
    const dots=this.dots.geometry.attributes.position,lines=this.lines.geometry.attributes.position;
    let d=0,l=0,expiry=Infinity;
    const vector=p=>{const a=p.az*RAD,e=p.el*RAD;return[RADIUS*Math.cos(e)*Math.sin(a),RADIUS*Math.sin(e),-RADIUS*Math.cos(e)*Math.cos(a)];};
    for(const points of tracks){
      const last=points.at(-1);dots.setXYZ(d++,...vector(last));
      expiry=Math.min(expiry,last.t+90,...points.map(p=>p.t+120));
      for(let i=1;i<points.length;i++) {lines.setXYZ(l++,...vector(points[i-1]));lines.setXYZ(l++,...vector(points[i]));}
    }
    dots.needsUpdate=lines.needsUpdate=true;
    this.dots.geometry.setDrawRange(0,d);this.lines.geometry.setDrawRange(0,l);
    const codes=tracks.map(t=>t.destination),signature=JSON.stringify(codes);
    if(signature!==this.labelSignature){
      this.labelSignature=signature;
      const ctx=this.atlas.getContext('2d');ctx.clearRect(0,0,640,1280);
      ctx.font='bold 11px Arial';ctx.textBaseline='middle';ctx.lineJoin='round';
      ctx.strokeStyle='#10201a';ctx.lineWidth=3;ctx.fillStyle='#a1ffb2';
      codes.forEach((code,i)=>{if(code){const x=(i%8)*80+47,y=Math.floor(i/8)*80+40;ctx.strokeText(code,x,y);ctx.fillText(code,x,y);}});
      this.labelTexture.needsUpdate=true;
    }
    this.labels.geometry.setDrawRange(0,codes.some(Boolean)?d:0);
    this.hasData=d>0;this.group.visible=this.hasData;
    // One expiry callback, including when the camera is paused.
    if(Number.isFinite(expiry))this.timer=setTimeout(()=>{this.update(this.payload,this.location);this.refresh();},Math.max(10,(expiry-now)*1000+20));
  }

  dispose() {
    this.disposed=true;clearTimeout(this.timer);
    this.group.removeFromParent();
    for(const o of [this.dots,this.lines,this.labels]){o.geometry.dispose();o.material.dispose();}
    this.labelTexture.dispose();
  }
}
