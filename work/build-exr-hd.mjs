import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { gzipSync } from 'node:zlib';
import esbuild from './webapp/node_modules/esbuild/lib/main.js';
import { extractCastSubset, packLosslessGlb } from './split-cast.mjs';

const pages = process.argv.includes('--pages');
const root = path.resolve('work/webapp');
const load = x => fs.readFileSync(path.join(root, x), 'utf8');
const hash8 = buf => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);

let src = load('app.js');
const options = {
  studio_small_03: ['小型摄影棚', 'STUDIO / SOFTBOX', '#ae9d91'],
  modern_buildings_night: ['现代建筑夜景', 'MODERN BUILDINGS / NIGHT', '#6e75a4']
};
function edit(a, b) {
  if (src.split(a).length !== 2) throw Error(a);
  src = src.replace(a, () => b);
}

edit('const modes=', 'Object.assign(scenes,' + JSON.stringify(options) + ');\nconst modes=');
edit('function selectScene(id){', `let baseReflection;const trialNames=${JSON.stringify(Object.keys(options))};
function exrScene(id){
 const packed=atob(document.getElementById('hdr-'+id).textContent),half=new Uint16Array(packed.length);
 const cv=T.DataUtils.toHalfFloat;for(let i=0;i<packed.length;i+=4){const scale=2**(packed.charCodeAt(i+3)-136);for(let k=0;k<3;k++)half[i+k]=cv(packed.charCodeAt(i+k)*scale);half[i+3]=15360}
 const image=new T.DataTexture(half,1024,512,T.RGBAFormat,T.HalfFloatType);image.name=id;image.mapping=T.EquirectangularReflectionMapping;image.colorSpace=T.LinearSRGBColorSpace;image.minFilter=image.magFilter=T.LinearFilter;image.needsUpdate=true;return {group:new T.Group(),background:image,fog:null};
}
function selectScene(id){const photo=trialNames.includes(id),changedLens=photo!==trialNames.includes(state.env);`);
edit('buildEnvironment(T,id);env.group.traverse', '(photo?exrScene(id):buildEnvironment(T,id));env.group.traverse');
edit("scene.environmentIntensity=id.endsWith('night')?.29:.58;", "scene.environment=photo?env.background:baseReflection;scene.backgroundIntensity=photo?({studio_small_03:.8,modern_buildings_night:.48}[id]):1;scene.environmentIntensity=photo?({studio_small_03:.8,modern_buildings_night:.14}[id]):id.endsWith('night')?.29:.58;");
edit("scene.environment=map.texture;room.dispose();pm.dispose();selectScene('field-night');", "baseReflection=map.texture;scene.environment=map.texture;room.dispose();pm.dispose();selectScene('field-night');");
edit('let baseReflection;', fs.readFileSync('work/grounded-hd-sky.part', 'utf8') + '\nlet baseReflection;');
edit('lamp?.environment(env,scene.environmentIntensity);update()', 'lamp?.environment(env,scene.environmentIntensity);selectSky(id,photo);if(changedLens)resetView();update()');
edit('function resetView(close=false){camera.up', `function resetView(close=false){const photo=trialNames.includes(state.env);camera.fov=photo?62:40;camera.updateProjectionMatrix();
 if(photo){orbit.target.set(0,close?1.19:.81,0);camera.up.set(0,1,0);camera.position.copy(orbit.target).add(new T.Vector3(.18,.09,1).normalize().multiplyScalar(close?1.00:1.54));orbit.update();return}camera.up`);
edit('distanceTo(orbit.target)>1.9', 'distanceTo(orbit.target)>(trialNames.includes(state.env)?1.3:1.9)');
edit("$('underView').hidden=!cut", "$('underView').hidden=!cut||trialNames.includes(state.env)");

const data = JSON.parse(fs.readFileSync('work/exr-trial-data.json', 'utf8'));
const cast = fs.readFileSync(path.join(root, 'cast.glb'));

let castUrls = {};
let poseUrls = {};
let deepUrl = '';

if (pages) {
  fs.mkdirSync('web-assets', { recursive: true });
  if (fs.existsSync('web-assets/cast.bin')) fs.rmSync('web-assets/cast.bin');

  const writeHashed = (filename, buf) => {
    fs.writeFileSync('web-assets/' + filename, buf);
    return './web-assets/' + filename + '?v=' + hash8(buf);
  };

  const castSplits = {
    deep: { meshIndices: [0, 1, 2], includeAnimations: true },
    holiday: { meshIndices: [3, 4, 5], includeAnimations: false },
    sword: { meshIndices: [6, 7, 8], includeAnimations: false }
  };
  for (const [key, opts] of Object.entries(castSplits)) {
    const packed = packLosslessGlb(extractCastSubset(cast, opts));
    castUrls[key] = writeHashed(`cast-${key}.bin`, packed);
  }
  deepUrl = castUrls.deep;

  poseUrls.catalog = writeHashed('pose-catalog.bin', gzipSync(fs.readFileSync(path.join(root, 'gallery-catalog.json')), { level: 9 }));
  poseUrls.points = writeHashed('pose-points.bin', gzipSync(Buffer.from(JSON.stringify({
    galleryPoints: JSON.parse(load('gallery-points.json')),
    duetPoints: JSON.parse(load('duet-points.json'))
  })), { level: 9 }));

  const envUrls = {};
  for (const id of Object.keys(options)) {
    envUrls[id] = writeHashed(`${id}.bin`, gzipSync(Buffer.from(data[id], 'base64'), { level: 9 }));
  }

  src = "import {loadPacked} from './web-assets.js';\n" + src;
  edit("function exrScene(id){", "function exrScene(id,packed){");
  edit("const packed=atob(document.getElementById('hdr-'+id).textContent),half=", "const half=");
  src = src.replaceAll('packed.charCodeAt(i+3)', 'packed[i+3]').replaceAll('packed.charCodeAt(i+k)', 'packed[i+k]');
  edit("const url='data:image/jpeg;base64,'+document.getElementById('sky4k-'+id).textContent;", "const url='./work/'+id+'.jpg';");
  edit("function selectScene(id){const photo=trialNames.includes(id),changedLens=photo!==trialNames.includes(state.env);",
    `let sceneRequest=0;const pendingLight=new Map(),envAssetUrls=${JSON.stringify(envUrls)};
 async function selectScene(id){
  const ticket=++sceneRequest,photo=trialNames.includes(id),changedLens=photo!==trialNames.includes(state.env);
  let pixels;
  if(photo&&!envCache[id]){
   $('status').textContent='正在加载场景…';
   if(!pendingLight.has(id))pendingLight.set(id,loadPacked(envAssetUrls[id]).then(b=>new Uint8Array(b)).finally(()=>pendingLight.delete(id)));
   try{pixels=await pendingLight.get(id)}catch{if(ticket===sceneRequest)$('status').textContent='场景加载失败，请再次选择重试。';return}
   if(ticket!==sceneRequest)return;
  }
  if(ready)$('status').textContent='实验室就绪';`);
  edit('photo?exrScene(id):', 'photo?exrScene(id,pixels):');
}

const pagesAliasPlugin = {
  name: 'pages-lazy-assets',
  setup(build) {
    build.onResolve({ filter: /^\.\/(cast-source|pose-data)\.js$/ }, args => ({
      path: path.join(root, args.path.replace('./', '').replace('.js', '.pages.js'))
    }));
  }
};

const js = (await esbuild.build({
  stdin: { contents: src, resolveDir: root, sourcefile: 'exr-trial.js' },
  bundle: true,
  minify: true,
  format: 'iife',
  write: false,
  legalComments: 'eof',
  plugins: pages ? [pagesAliasPlugin] : [],
  define: pages ? {
    __CAST_URLS__: JSON.stringify(castUrls),
    __POSE_URLS__: JSON.stringify(poseUrls)
  } : {}
})).outputFiles[0].text;

if (pages) {
  const appBuf = Buffer.from(js, 'utf8');
  fs.writeFileSync('web-assets/app.js', appBuf);
  const appUrl = './web-assets/app.js?v=' + hash8(appBuf);
  const preloadTag = `<script>window.__deepFetch=fetch(${JSON.stringify(deepUrl)});</script>`;
  const html = load('page.html')
    .replace('/*STYLE*/', () => load('style.css'))
    .replace('</head>', () => preloadTag + '</head>')
    .replace('<script id="model-data" type="application/octet-stream">/*MODEL*/</script>', '')
    .replace('<script>/*APP*/</script>', () => `<script defer src="${appUrl}"></script>`);
  fs.writeFileSync('index.html', html);
} else {
  let payload = '';
  for (const id of Object.keys(options)) {
    payload += '<script type="application/octet-stream" id="sky4k-' + id + '">' + fs.readFileSync('work/' + id + '.jpg').toString('base64') + '</script>';
    payload += '<script type="application/octet-stream" id="hdr-' + id + '">' + data[id] + '</script>';
  }
  const html = load('page.html')
    .replace('/*STYLE*/', () => load('style.css'))
    .replace('/*MODEL*/', () => cast.toString('base64'))
    .replace('<script>/*APP*/</script>', () => payload + '<script>' + js.replace(/<\/script/gi, '<\\/script') + '</script>');
  fs.writeFileSync('work/cast-next.html', html);
}
