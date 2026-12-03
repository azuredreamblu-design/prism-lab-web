import {RectAreaLightUniformsLib} from 'three/addons/lights/RectAreaLightUniformsLib.js';
/* Shared emissive treatment. Non-emitting surfaces and the scene lighting are not animated. */
export function coreFinish(T,material){
 const modes=['steady','breath','cycle','stream','fall','rainfall'];
 const u={prismTint:{value:new T.Color('#47baff')},prismUseTint:{value:0},prismGlow:{value:1},prismGain:{value:1},prismTime:{value:0},prismMode:{value:1}};
 function install(mat,core){
  const prior=mat.onBeforeCompile,baseKey=mat.customProgramCacheKey();
  mat.onBeforeCompile=function(sh,r){prior.call(this,sh,r);Object.assign(sh.uniforms,u);
   sh.vertexShader='varying vec3 prismPosition;\n'+sh.vertexShader.replace('#include <project_vertex>',`#include <project_vertex>
    prismPosition=(modelMatrix*vec4(transformed,1.)).xyz;`);
   sh.fragmentShader='varying vec3 prismPosition; uniform vec3 prismTint; uniform float prismUseTint,prismGlow,prismGain,prismTime,prismMode;\n'+sh.fragmentShader;
   if(core)sh.fragmentShader=sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    vec3 prismBase=diffuseColor.rgb;float accent=smoothstep(.009,.075,prismBase.b-prismBase.r)*smoothstep(.018,.13,max(prismBase.b,prismBase.g));
    diffuseColor.rgb=mix(prismBase,prismTint*max(max(prismBase.r,prismBase.g),prismBase.b),prismUseTint*accent);`);
   sh.fragmentShader=sh.fragmentShader.replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
    float energy=max(max(totalEmissiveRadiance.r,totalEmissiveRadiance.g),totalEmissiveRadiance.b);
    vec3 single=mix(${core?'vec3(.16,.50,1.)':'totalEmissiveRadiance/max(.0001,energy)'},prismTint,prismUseTint);
    ${core?'energy+=.37*accent;':''}
    float t=prismTime,h=fract(t*.16),strength=1.;
    if(prismMode>.5 && prismMode<1.5)strength=.18+.82*(.5-.5*cos(6.283185*t/2.8));
    if(prismMode>2.5 && prismMode<3.5)h=fract(t*.27+prismPosition.y*1.9+prismPosition.x*.62);
    if(prismMode>3.5){float wave=fract(prismPosition.y*3.1+t*.78);if(prismMode>4.5)h=fract(t*.19+prismPosition.y*1.3+prismPosition.x*.4);strength=.12+.96*pow(wave,3.);}
    vec3 spectrum=clamp(abs(fract(h+vec3(0.,.666667,.333333))*6.-3.)-1.,0.,1.);
    vec3 emission=((prismMode>1.5 && prismMode<3.5)||prismMode>4.5)?spectrum*energy:single*energy;
    totalEmissiveRadiance=emission*strength*prismGlow*prismGain;`);
  };mat.customProgramCacheKey=()=>baseKey+(core?'-prism-core-fx':'-prism-indicator-fx');mat.needsUpdate=true;
 }
 install(material,true);
 const state={color:'#47baff',custom:false,on:true,gain:1,mode:'breath',speed:1};
 return {state,frame:m=>install(m,true),indicator:m=>install(m,false),update(dt){if(state.on)u.prismTime.value+=dt*state.speed},set(o){Object.assign(state,o);u.prismTint.value.set(state.color);u.prismUseTint.value=+state.custom;u.prismGlow.value=+state.on;u.prismGain.value=state.gain;u.prismMode.value=modes.indexOf(state.mode)}};
}
export function testLights(T,scene){
 RectAreaLightUniformsLib.init();let group=new T.Group(),target=new T.Object3D();group.name='Optical test bench';target.position.set(0,.97,0);group.add(target);
 const lights={sun:new T.DirectionalLight(),point:new T.PointLight(),spot:new T.SpotLight(),soft:new T.RectAreaLight(0xffffff,1,1.25,.80)};
 lights.sun.target=lights.spot.target=target;lights.spot.angle=.39;lights.spot.penumbra=.55;for(const l of Object.values(lights))group.add(l);scene.add(group);
 let currentEnv,envLevel=1;
 const state={type:'sun',on:false,solo:false,yaw:32,pitch:24,power:1,color:'#fff2dd'};
 function apply(){const active=state.on;group.visible=active;
  if(currentEnv)currentEnv.group.traverse(o=>{if(o.isLight)o.visible=!(active&&state.solo)});
  scene.environmentIntensity=active&&state.solo?.045:envLevel;
  for(const [key,l] of Object.entries(lights)){l.visible=key===state.type;if(!l.visible)continue;
   let y=state.yaw*Math.PI/180,p=state.pitch*Math.PI/180,r=2.2;
   l.position.set(r*Math.sin(y)*Math.cos(p),.97+r*Math.sin(p),r*Math.cos(y)*Math.cos(p));l.color.set(state.color);l.intensity=state.power*({sun:2.1,point:9,spot:16,soft:11})[key];if(key==='soft')l.lookAt(target.position);}
 }
 return {state,lights,group,set(o){Object.assign(state,o);apply()},environment(e,n){currentEnv=e;envLevel=n;apply()}};
}
