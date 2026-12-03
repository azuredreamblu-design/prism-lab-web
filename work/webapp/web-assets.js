import {gunzipSync} from 'three/addons/libs/fflate.module.js';
// Both actors parse their own rig from the same downloaded, lossless GLB bytes.
export async function loadPacked(url){
 const r=await fetch(url);
 if(!r.ok)throw Error('HTTP '+r.status+' · '+url);
 const blob=await r.blob();
 if(typeof DecompressionStream==='function')
  return new Response(blob.stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
 const data=gunzipSync(new Uint8Array(await blob.arrayBuffer()));
 return data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
}
