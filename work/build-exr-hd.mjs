import fs from 'node:fs';import path from 'node:path';import esbuild from './webapp/node_modules/esbuild/lib/main.js';
const root=path.resolve('work/webapp'),load=x=>fs.readFileSync(path.join(root,x),'utf8');
let src=load('app.js');
const options={
 studio_small_03:['小型摄影棚','STUDIO / SOFTBOX','#ae9d91'],modern_buildings_night:['现代建筑夜景','MODERN BUILDINGS / NIGHT','#6e75a4']};
function edit(a,b){if(src.split(a).length!==2)throw Error(a);src=src.replace(a,()=>b)}
edit('const modes=', 'Object.assign(scenes,'+JSON.stringify(options)+');\nconst modes=');
edit('function selectScene(id){',`let baseReflection;const trialNames=${JSON.stringify(Object.keys(options))};
function exrScene(id){
 const packed=atob(document.getElementById('hdr-'+id).textContent),half=new Uint16Array(packed.length);
 const cv=T.DataUtils.toHalfFloat;for(let i=0;i<packed.length;i+=4){const scale=2**(packed.charCodeAt(i+3)-136);for(let k=0;k<3;k++)half[i+k]=cv(packed.charCodeAt(i+k)*scale);half[i+3]=15360}
 const image=new T.DataTexture(half,1024,512,T.RGBAFormat,T.HalfFloatType);image.name=id;image.mapping=T.EquirectangularReflectionMapping;image.colorSpace=T.LinearSRGBColorSpace;image.minFilter=image.magFilter=T.LinearFilter;image.needsUpdate=true;return {group:new T.Group(),background:image,fog:null};
}
function selectScene(id){const photo=trialNames.includes(id),changedLens=photo!==trialNames.includes(state.env);`);
edit('buildEnvironment(T,id);env.group.traverse', '(photo?exrScene(id):buildEnvironment(T,id));env.group.traverse');
edit("scene.environmentIntensity=id.endsWith('night')?.29:.58;","scene.environment=photo?env.background:baseReflection;scene.backgroundIntensity=photo?({studio_small_03:.8,modern_buildings_night:.48}[id]):1;scene.environmentIntensity=photo?({studio_small_03:.8,modern_buildings_night:.14}[id]):id.endsWith('night')?.29:.58;");
edit("scene.environment=map.texture;room.dispose();pm.dispose();selectScene('field-night');","baseReflection=map.texture;scene.environment=map.texture;room.dispose();pm.dispose();selectScene('field-night');");
edit('let baseReflection;',fs.readFileSync('work/grounded-hd-sky.part','utf8')+'\nlet baseReflection;');
edit('lamp?.environment(env,scene.environmentIntensity);update()', 'lamp?.environment(env,scene.environmentIntensity);selectSky(id,photo);if(changedLens)resetView();update()');
edit('function resetView(close=false){camera.up', `function resetView(close=false){const photo=trialNames.includes(state.env);camera.fov=photo?62:40;camera.updateProjectionMatrix();
 if(photo){orbit.target.set(0,close?1.19:.81,0);camera.up.set(0,1,0);camera.position.copy(orbit.target).add(new T.Vector3(.18,.09,1).normalize().multiplyScalar(close?1.00:1.54));orbit.update();return}camera.up`);
edit('distanceTo(orbit.target)>1.9','distanceTo(orbit.target)>(trialNames.includes(state.env)?1.3:1.9)');
edit("$('underView').hidden=!cut","$('underView').hidden=!cut||trialNames.includes(state.env)");
const js=(await esbuild.build({stdin:{contents:src,resolveDir:root,sourcefile:'exr-trial.js'},bundle:true,minify:true,format:'iife',write:false,legalComments:'eof'})).outputFiles[0].text;
const data=JSON.parse(fs.readFileSync('work/exr-trial-data.json','utf8'));let html=load('page.html').replace('/*STYLE*/',()=>load('style.css')).replace('/*MODEL*/',()=>fs.readFileSync(path.join(root,'cast.glb')).toString('base64')).replace('<script>/*APP*/</script>',()=>Object.keys(options).map(id=>'<script type="application/octet-stream" id="sky4k-'+id+'">'+fs.readFileSync('work/'+id+'.jpg').toString('base64')+'</script>').join('')+Object.keys(options).map(id=>'<script type="application/octet-stream" id="hdr-'+id+'">'+data[id]+'</script>').join('')+'<script>'+js.replace(/<\/script/gi,'<\\/script')+'</script>');
fs.writeFileSync('work/cast-next.html',html);
