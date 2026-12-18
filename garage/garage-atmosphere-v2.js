import * as THREE from './three-r180.module.min.js';
import { twilightWeatherWeight } from './garage-twilight-v1.js';
import { garageDaylight } from './garage-daylight-v2.js';
import { EXPANDED_STAR_CATALOG as STAR_CATALOG, EXPANDED_STAR_EDGES as STAR_EDGES, starPositions, visibleStarEdges } from './garage-stars-v2.js';

export class GarageAtmosphere {
  constructor(scene, ambient) {
    this.scene = scene;
    this.ambient = ambient;
    this.baseIntensity = ambient.intensity;
    this.baseSky = ambient.color.clone();
    this.baseGround = ambient.groundColor.clone();
    this.nightSky = new THREE.Color(0xe4e9ee);
    this.nightGround = new THREE.Color(0x89919a);
    this.twilight = new THREE.Color(0xff7451);
    const starsGeometry=new THREE.BufferGeometry();
    starsGeometry.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(STAR_CATALOG.length*3),3));
    starsGeometry.setAttribute('starSize',new THREE.Float32BufferAttribute(new Float32Array(STAR_CATALOG.length),1));
    starsGeometry.setDrawRange(0,0);
    this.stars=new THREE.Points(starsGeometry,new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      uniforms:{amount:{value:0},brightness:{value:1.5}},
      vertexShader:`attribute float starSize;varying float strength;
        void main(){strength=min(1.0,.7+(starSize-1.8)*.25);gl_PointSize=starSize;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}`,
      fragmentShader:`uniform float amount;uniform float brightness;varying float strength;
        void main(){float d=length(gl_PointCoord-vec2(.5));
        float a=min(1.0,(1.0-smoothstep(.12,.5,d))*strength*brightness)*amount;
        gl_FragColor=vec4(.91,.95,1.0,a);}`
    }));
    this.stars.name='garage-clear-night-stars';this.stars.visible=false;
    this.stars.frustumCulled=false;
    this.stars.renderOrder=-10;scene.add(this.stars);
    const lineGeometry=new THREE.BufferGeometry();
    lineGeometry.setAttribute('position',new THREE.Float32BufferAttribute(new Float32Array(STAR_EDGES.length*6),3));
    lineGeometry.setDrawRange(0,0);
    this.starLines=new THREE.LineSegments(lineGeometry,new THREE.LineBasicMaterial({color:0x8cacc2,transparent:true,opacity:0,depthWrite:false}));
    this.starLines.name='garage-constellation-lines';this.starLines.visible=false;
    this.starLines.frustumCulled=false;this.starLines.renderOrder=-11;scene.add(this.starLines);
    this.starKey=null;this.starValid=false;
    this.lamps = new THREE.Group();
    this.lamps.name = 'garage-night-lamps';
    this.lamps.visible = false;
    scene.add(this.lamps);
    this.washes = new THREE.InstancedMesh(new THREE.PlaneGeometry(2.4,2.3),new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
      uniforms:{amount:{value:0}},
      vertexShader:`varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);}`,
      fragmentShader:`varying vec2 vUv; uniform float amount;
        void main(){float down=1.0-vUv.y;float width=mix(.06,.48,down);
        float beam=1.0-smoothstep(width*.3,width,abs(vUv.x-.5));
        float fade=smoothstep(0.0,.08,down)*(1.0-smoothstep(.25,1.0,down));
        gl_FragColor=vec4(1.0,.68,.29,beam*fade*.58*amount);}`
    }),2);
    this.lamps.add(this.washes);
    const positions=[],centers=[],uv=[],indices=[];
    for(let i=0;i<3;i++){
      const center=[[-3,1.5,-5],[4,2.1,1],[-1,1.2,6]][i];
      positions.push(-12,-2,0,12,-2,0,12,2,0,-12,2,0);
      for(let j=0;j<4;j++)centers.push(...center);
      uv.push(0,0,1,0,1,1,0,1);const n=i*4;indices.push(n,n+1,n+2,n,n+2,n+3);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('center',new THREE.Float32BufferAttribute(centers,3));
    geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);
    this.mist=new THREE.Mesh(geometry,new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,
      uniforms:{brightness:{value:1}},
      vertexShader:`attribute vec3 center; varying vec2 vUv; varying float seed;
        void main(){vUv=uv;seed=center.z;vec4 p=modelViewMatrix*vec4(center,1.0);
        p.xy+=position.xy;gl_Position=projectionMatrix*p;}`,
      fragmentShader:`uniform float brightness;varying vec2 vUv;varying float seed;
        void main(){vec2 p=vUv;float x=p.x*18.0+seed;
        float ribbon=.5+.1*sin(x*.71)+.06*sin(x*1.9);
        float soft=exp(-pow((p.y-ribbon)*6.0,2.0));
        float cloud=.55+.25*sin(x*.52+p.y*7.0)+.2*sin(x*1.43-p.y*5.0);
        float edge=smoothstep(0.0,.16,p.x)*(1.0-smoothstep(.84,1.0,p.x));
        gl_FragColor=vec4(vec3(.72,.78,.8)*brightness,soft*cloud*edge*.34);}`
    }));
    this.mist.name='garage-fog-wisps';this.mist.frustumCulled=false;this.mist.visible=false;this.mist.renderOrder=3;
    scene.add(this.mist);
  }

  place(model) {
    this.lamps.rotation.y=(90-model.roofAzimuth)*Math.PI/180;
    const y=Math.min(model.wallHeight-.18,model.wallHeight*.88);
    const doorX=model.width*.32,doorWidth=Math.min(.95,model.width*.18);
    const poses=[{x:0,z:-model.length/2-.13,angle:Math.PI},
      {x:doorX-doorWidth/2-.45,z:model.length/2+.13,angle:0}];
    const object=new THREE.Object3D();
    poses.forEach((p,i)=>{
      object.rotation.set(0,p.angle,0);
      object.position.set(p.x,y-1.05,p.z);object.updateMatrix();this.washes.setMatrixAt(i,object.matrix);
    });
    this.washes.instanceMatrix.needsUpdate=true;this.washes.computeBoundingSphere();
  }

  updateStars(sky) {
    const time=sky?.now,latitude=sky?.solarYear?.latitude,longitude=sky?.solarYear?.longitude;
    const minute=Number.isFinite(time)?Math.floor(time/60000):NaN,cacheKey=`${minute}/${latitude}/${longitude}`;
    if(cacheKey===this.starKey)return this.starValid;
    this.starKey=cacheKey;
    const positions=starPositions(minute*60000,latitude,longitude,true);
    this.starValid=!!positions;
    if(!positions){this.stars.geometry.setDrawRange(0,0);this.starLines.geometry.setDrawRange(0,0);return false;}
    const points=this.stars.geometry.attributes.position,sizes=this.stars.geometry.attributes.starSize;
    let count=0;
    positions.forEach((p,i)=>{
      if(p[1]<=0)return;
      points.setXYZ(count,p[0]*85,p[1]*85,p[2]*85);
      sizes.setX(count,THREE.MathUtils.clamp(3.3-STAR_CATALOG[i][4]*.4,1.8,3.6));count++;
    });
    points.needsUpdate=true;sizes.needsUpdate=true;this.stars.geometry.setDrawRange(0,count);
    const edges=visibleStarEdges(positions,true),lines=this.starLines.geometry.attributes.position;
    edges.forEach((v,i)=>{lines.array[i]=v*85;});lines.needsUpdate=true;
    this.starLines.geometry.setDrawRange(0,edges.length/3);
    return true;
  }

  frame(data, live, seconds, elevation, key, sky) {
    const active=live&&Number.isFinite(elevation);
    const day=active?garageDaylight(elevation):1;
    const dusk=active&&elevation>-6&&elevation<6?Math.sin(THREE.MathUtils.smoothstep(elevation,-6,6)*Math.PI)*twilightWeatherWeight(data):0;
    // Draw the night sky behind the existing cloud and mist layers in any weather.
    let stars=active?1-THREE.MathUtils.smoothstep(elevation,-6,-4):0;
    if(stars>.005&&!this.updateStars(sky))stars=0;
    this.stars.visible=stars>.005;this.stars.material.uniforms.amount.value=stars;
    this.starLines.visible=this.stars.visible&&this.starLines.geometry.drawRange.count>0;
    this.starLines.material.opacity=stars*.36;
    // Neutral moonlight fill keeps both gables readable without another light/shadow pass.
    this.ambient.intensity=THREE.MathUtils.lerp(1.10,this.baseIntensity,day);
    this.ambient.color.copy(this.nightSky).lerp(this.baseSky,day).lerp(this.twilight,dusk*.38);
    this.ambient.groundColor.copy(this.nightGround).lerp(this.baseGround,day);
    if(active){key.intensity*=.06+.94*day;key.color.lerp(this.twilight,dusk*.8);}
    const lamp=active?1-day:0;
    this.lamps.visible=lamp>.005;
    this.washes.material.uniforms.amount.value=lamp;
    this.mist.visible=!!(live&&data?.fog===true);
    this.mist.material.uniforms.brightness.value=.38+.62*day;
  }

  dispose() {
    this.ambient.intensity=this.baseIntensity;this.ambient.color.copy(this.baseSky);this.ambient.groundColor.copy(this.baseGround);
    this.lamps.removeFromParent();this.mist.removeFromParent();
    this.stars.removeFromParent();this.stars.geometry.dispose();this.stars.material.dispose();
    this.starLines.removeFromParent();this.starLines.geometry.dispose();this.starLines.material.dispose();
    for(const mesh of [this.washes,this.mist]){mesh.dispose?.();mesh.geometry.dispose();mesh.material.dispose();}
  }
}
