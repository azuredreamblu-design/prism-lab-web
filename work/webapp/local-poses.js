import {english} from './language.js';
import {loadPoseCatalog,loadPosePoints} from './pose-data.js';
const $=id=>document.getElementById(id);
export function localPoseTools(pose,apply,redraw){
 const msg=$('libraryMsg'),name=$('poseName');
 $('downloadPose').onclick=()=>{const already=pose.active;if(!already)pose.enter();const frame=pose.saveFrame();if(!already)pose.exit();
  const title=name.value.trim()||'我的姿势',data={format:'PrismLab.pose',version:1,model:'Nornium-10102',name:title,bones:pose.rigKeys,frame};
  const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download=title.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_')+'.pose.json';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);msg.textContent='已生成姿势文件，请在浏览器下载记录中查看。';redraw()};
 $('openPose').onclick=()=>$('poseFile').click();
 $('poseFile').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f)return;
 try{if(f.size>2e6)throw Error();const d=JSON.parse(await f.text()),keys=pose.rigKeys;
 if(d.format!=='PrismLab.pose'||d.version!==1||d.model!=='Nornium-10102'||!Array.isArray(d.bones)||d.bones.length!==keys.length||!Array.isArray(d.frame)||d.frame.length!==keys.length)throw Error();
 const indices=new Map(d.bones.map((k,i)=>[k,i])),frame=keys.map(k=>d.frame[indices.get(k)]);
 if(!frame.every(a=>Array.isArray(a)&&a.length===10&&a.every(v=>Number.isFinite(v)&&Math.abs(v)<1e5)&&Math.abs(Math.hypot(...a.slice(3,7))-1)<.02))throw Error();
 if(!pose.loadFrame(frame))throw Error();name.value=typeof d.name==='string'?d.name.slice(0,32):'';redraw();msg.textContent='已从文件恢复：'+(name.value||f.name);
 }catch{msg.textContent='未导入：请选择折光实验室为 10102 导出的 .pose.json。当前姿势未改变。'}};
 const category=$('galleryCategory'),query=$('galleryQuery'),grid=$('galleryGrid'),status=$('galleryStatus');
 const order=['站姿','坐姿','跪姿','蹲姿','卧姿','上半身','双人参考','其他'];
 let sorted=[],duetPoints={},selected='',loaded=false,loading=null,applying=false;
 function show(){const q=query.value.trim().toLowerCase();const items=sorted.filter(g=>(!category.value||category.value===g.group)&&(!q||(g.key+' '+g.name+' '+g.group+' '+g.type+' '+g.cat+' '+english(g.name)+' '+english(g.group)).toLowerCase().includes(q)));
  const fragment=document.createDocumentFragment();
  for(const g of items){const b=document.createElement('button'),im=document.createElement('img'),title=document.createElement('span'),meta=document.createElement('small');b.type='button';b.dataset.poseKey=g.key;b.setAttribute('aria-pressed',String(g.key===selected));
   im.loading='lazy';im.decoding='async';im.alt='';im.width=90;im.height=120;im.src=g.img;title.textContent=g.name;meta.textContent=g.group+' · '+g.key.split('_').at(-1);b.title=g.type+' / '+g.cat+' / '+g.key;b.append(im,title,meta);
   if(g.group==='双人参考'&&!duetPoints[g.key]){b.title+=' · 未能可靠分离两人';meta.textContent+=' · 仅参考';}
   b.onclick=async ()=>{if(applying)return;if(g.group==='双人参考'&&!duetPoints[g.key]){status.textContent='此图人物遮挡，暂不能可靠分离。请选择其他双人姿势。';return}applying=true;try{if(!await apply(g)){status.textContent='这项姿势未能套用。';return}selected=g.key;grid.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed','false');b.setAttribute('aria-pressed','true');status.textContent='已套用：'+g.name+(g.group==='双人参考'?'（A、B 两人）':'')}finally{applying=false}};
   fragment.append(b)}
  grid.replaceChildren(fragment);grid.scrollTop=0;$('galleryCount').textContent=items.length?'共 '+items.length+' 个姿势':'没有匹配的姿势，试试切换分类或搜索编号。';
 }
 async function ensureLoaded(){
  if(loaded)return true;
  if(!loading){
   status.textContent='正在加载姿势库…';
   loading=(async()=>{
    const [catalog,pts]=await Promise.all([loadPoseCatalog(),loadPosePoints()]);
    duetPoints=pts.duetPoints||{};
    sorted=[...catalog].sort((a,b)=>order.indexOf(a.group)-order.indexOf(b.group)||a.key.localeCompare(b.key));
    category.replaceChildren(new Option('全部分类 · '+catalog.length,''));
    for(const group of order){const n=catalog.filter(g=>g.group===group).length;if(n)category.add(new Option(group+' · '+n,group))}
    category.onchange=show;query.oninput=show;show();
    loaded=true;if(status.textContent==='正在加载姿势库…')status.textContent='';
    return true;
   })().catch(e=>{loading=null;status.textContent='姿势库加载失败，请重试。';console.error(e);return false});
  }
  return loading;
 }
 return {ensureLoaded};
}
