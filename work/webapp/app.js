import {initLanguage,currentText} from './language.js';
import {moduleBench} from './module-bench.js';
import * as T from 'three';
import {TrackballControls} from 'three/addons/controls/TrackballControls.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {buildEnvironment} from './environment.js';
import {prepareLimbs} from './limbs.js';
import {loadPosePoints} from './pose-data.js';
import {hasAllLooksInBase,loadBaseModel,loadLookModel} from './cast-source.js';
import {retarget} from './gallery-retarget.js';
import {bindPose,applyReference} from './pose-library.js';
import {localPoseTools} from './local-poses.js';
import {createHair} from './hair.js';
import {createPose} from './pose.js';
import {createTouch} from './touch.js';
import {coreFinish,testLights} from './optics.js';
const $=id=>document.getElementById(id), all=q=>Array.from(document.querySelectorAll(q));
const scenes={'lab-day':['日光检修舱','HANGAR / DAY','#6c818d'],'lab-night':['夜间应急舱','HANGAR / NIGHT','#574667'],'field-day':['晴空观测台','ARRAY / DAY','#667e81'],'field-night':['月夜天线阵','ARRAY / NIGHT','#38415d']};
const modes={idle:'待机',walk:'步行',run:'跑步',sprint:'冲刺',brake:'急停',jump:'完整跳跃',jumpLeft:'左脚起跳',jumpRight:'右脚起跳',sit:'坐下再起身',sitdown:'坐下',seated:'保持坐姿',standup:'起身'};
const parts={leftUpperArm:'左上臂',rightUpperArm:'右上臂',leftForearm:'左前臂',rightForearm:'右前臂',leftHand:'左手',rightHand:'右手',leftThigh:'左大腿',rightThigh:'右大腿',leftShin:'左小腿',rightShin:'右小腿',leftFoot:'左脚',rightFoot:'右脚'}, presets={pearl:'游戏默认 · 珠光紫',original:'透明紫晶',ice:'磨砂青晶',metal:'钛合金',amber:'琥珀树脂'};
const state={env:'field-night',motion:'idle',material:'pearl',alpha:96,exposure:1,paused:false,rate:1};
let scene,camera,renderer,orbit,mixer,skills={},current,model,shell,headpiece,original,limbs,env,envCache={},ready=false,lastTime=0,raf=0,seat;
let innerMesh,bench,guardFace=()=>{},hair,pose,touch,core,lamp,inner,activeTab='motion',gesture='tap';
const gestureNames={orbit:'仅旋转',tap:'轻触',poke:'指尖戳',pinch:'按捏'};
const actors=[];let who=null,secondVisible=false,changing=false,uiCore=null,poseLibrary=null,makeActorFn=null,actorBPromise=null;
const actorKeys=['motion','material','alpha','paused','rate'],labels={deep:'泪之深井 · 枪械',holiday:'杀手假日 · 双剑',sword:'形骸 · 双剑原版'};
function bindActor(a){who=a;({model,shell,headpiece,original,limbs,bench,guardFace,hair,pose,touch,core,inner,mixer,skills,seat,current}=a);Object.assign(state,a.values)}
function saveActor(){if(!who)return;who.gesture=gesture;who.current=current;for(const k of actorKeys)who.values[k]=state[k]}
function skinView(a){
 for(const m of a.castMats){
  const h=m.name.startsWith('Holiday'),sw=m.name.startsWith('Sword');m.visible=a.look===(h?'holiday':sw?'sword':'deep');
  if(m===a.shell)m.visible=m.visible&&a.values.alpha>0;
  if(m.name==='HolidayHeadpiece'||m.name==='SwordHeadpiece')m.visible=m.visible&&a.headShown;
  if(m.name==='SwordGlass'){
   const game=a.swordFinish==='game';m.userData.gameMask.value=+game;m.opacity=a.values.alpha/100;m.visible=m.visible&&m.opacity>0;
   m.color.copy(game||a.values.material==='pearl'?a.white:a.shell.color);m.roughness=game?.28:a.shell.roughness;m.metalness=game?.09:a.shell.metalness;m.clearcoat=game?.56:0;m.clearcoatRoughness=.19;
   const side=game?T.FrontSide:T.DoubleSide;if(m.side!==side){m.side=side;m.needsUpdate=true}
  }
  if(m===a.inner||m.name==='SwordInner'){
   const frame=a.frame==='auto'?(a.look==='deep'?'gun':'sword'):a.frame;
   m.visible=a.showShared&&(m===a.inner?frame==='gun':frame==='sword');
  }
  const shoe=m.name.endsWith('Shoe'),base=shoe?m.name.slice(0,-4):m.name;
  if(shoe)m.visible=m.visible&&a.shoes[a.look];
  if(h&&['HolidayBody','HolidaySkin','HolidayGlass'].includes(base)){
   const glass=base==='HolidayGlass',value=base==='HolidaySkin'?a.skinAlpha:a.suitAlpha;
   m.opacity=(glass?.38:1)*value/100;const transparent=glass||value<100;
   if(m.transparent!==transparent){m.transparent=transparent;m.needsUpdate=true}m.depthWrite=!transparent;m.visible=m.visible&&value>0;
   if(glass){m.color.copy(a.values.material==='pearl'?a.white:a.shell.color);m.roughness=a.shell.roughness;m.metalness=a.shell.metalness}
  }
 }
 a.headpiece.visible=a.headShown;
}
function layerPanel(){
 const holiday=who?.look==='holiday';$('holidayLayers').hidden=!holiday;$('outerOpacityName').textContent=holiday?'白色胶衣／腿衣不透明度':'外壳不透明度';
 $('shoeRow').hidden=!who||who.look==='deep';$('showShoes').checked=who?.shoes[who.look]??true;
 $('sharedFrame').checked=who?.showShared??true;$('swordFinishes').hidden=who?.look!=='sword';
 for(const b of all('[data-finish]'))b.setAttribute('aria-pressed',b.dataset.finish===who?.swordFinish);
 if(holiday){$('skinAlpha').value=who.skinAlpha;$('skinAlphaVal').textContent=who.skinAlpha+'%';$('sharedFrame').checked=who.showShared}
 const opacity=holiday?who.suitAlpha:state.alpha;$('alpha').value=opacity;$('alphaVal').textContent=opacity+'%';
}
function displayCast(){
 if(!who)return;$('castSlot').value=String(actors.indexOf(who));$('castB').disabled=false;layerPanel();$('castLook').value=who.look;
 $('framePick').value=who.frame;$('castPlace').hidden=!secondVisible;for(const axis of ['x','y','z']){$('cast'+axis).value=Math.round(who.stage.position[axis]*100);$('cast'+axis+'Val').textContent=$('cast'+axis).value+' cm'}
 $('addCast').textContent=secondVisible?'仅显示角色 '+(who===actors[0]?'A':'B'):'＋ 双人同屏';document.querySelector('.hud h1').textContent=labels[who.look].split(' · ')[0];
 document.querySelector('.hud p').textContent=(who===actors[0]?'A · ':'B · ')+labels[who.look];
}
function pickActor(a){if(!a||changing||a===who)return;changing=true;
 if(who){saveActor();who.pose.setHandlesVisible(false);who.touch.setMode(null)}
 bindActor(a);gesture=a.gesture||'tap';all('[data-touch]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.touch===gesture));pose.setHandlesVisible(activeTab==='posePanel');touch.setMode(activeTab==='touchPanel'&&gesture!=='orbit'?gesture:null);
 if(ready){$('rate').value=state.rate;$('showHeadpiece').checked=a.headShown;$('hairGravity').checked=hair.enabled;$('moduleFrequency').value=bench.frequency;$('moduleFrequencyVal').textContent=bench.frequency+' 次/分钟';$('moduleTest').textContent=bench.active?'停止自检':'开始自检';$('moduleTest').setAttribute('aria-pressed',bench.active);$('modulePhase').textContent=bench.phase;uiCore?.({});syncPose();update()}
 displayCast();changing=false
}
function placeCast(duo,selected){secondVisible=duo;
 for(const [i,a] of actors.entries()){
  const visible=duo||a===selected;a.stage.visible=visible;a.bench.group.visible=visible&&a.bench.active;
  if(!visible){a.pose.setHandlesVisible(false);a.touch.setMode(null);a.seat.visible=false}
  a.stage.position.set(duo?(i?.43:-.43):0,0,0);a.hair.reset();a.stage.updateMatrixWorld(true)
 }
 if(duo)frameCast();else resetView();displayCast()
}
function showSecond(on){if(!actors[1])return false;if(on!==secondVisible)placeCast(on,who);return true}
function frameCast(){
 if(!secondVisible)return;const box=new T.Box3(),v=new T.Vector3();for(const a of actors)a.model.traverse(o=>{
  if(!o.isSkinnedMesh||!o.visible||!o.material.visible)return;const ix=o.geometry.index;if(!ix||!ix.count)return;
  for(let k=0;k<ix.count;k+=Math.max(1,Math.floor(ix.count/180)))box.expandByPoint(o.getVertexPosition(ix.getX(k),v).applyMatrix4(o.matrixWorld))
 });if(box.isEmpty())return;box.expandByScalar(.06);const center=box.getCenter(v),dir=camera.position.clone().sub(orbit.target).normalize(),up=camera.up.clone().normalize(),right=up.clone().cross(dir).normalize();up.crossVectors(dir,right);
 const tan=Math.tan(T.MathUtils.degToRad(camera.fov/2));let dist=.5;
 for(const x of [box.min.x,box.max.x])for(const y of [box.min.y,box.max.y])for(const z of [box.min.z,box.max.z]){const q=new T.Vector3(x,y,z).sub(center);dist=Math.max(dist,q.dot(dir)+Math.max(Math.abs(q.dot(up))/tan,Math.abs(q.dot(right))/(tan*camera.aspect))*1.05)}
 orbit.target.copy(center);camera.position.copy(center).addScaledVector(dir,dist);orbit.update()
}
async function ensureActorB(){
 if(actors[1])return actors[1];
 if(actorBPromise)return actorBPromise;
 actorBPromise=(async()=>{
  const prevWho=who,prevStatus=$('status').textContent;
  saveActor();$('status').textContent='正在载入角色 B…';
  const b=makeActorFn(await loadBaseModel(),1);
  b.stage.visible=false;bindActor(b);surface('pearl',96);b.headShown=true;
  await ensureLooksFor(b);skinView(b);
  if(prevWho)bindActor(prevWho);
  if(ready)$('status').textContent=prevStatus==='正在载入角色 B…'?'实验室就绪':prevStatus;
  return b;
 })().catch(e=>{
  actorBPromise=null;
  if(ready)$('status').textContent='角色 B 加载失败，请重试。';
  console.error(e);return null;
 });
 return actorBPromise;
}
function configureCoatMaterial(o){
 const m=o.material;
 if(m.name!=='SwordGlass')return;
 const coat=new T.MeshPhysicalMaterial();T.MeshStandardMaterial.prototype.copy.call(coat,m);coat.defines={STANDARD:'',PHYSICAL:''};const u={value:1};coat.userData.gameMask=u;
 coat.onBeforeCompile=sh=>{sh.uniforms.swordGameMask=u;sh.fragmentShader='uniform float swordGameMask;\n'+sh.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
  if(swordGameMask>.5){float mask=clamp(diffuseColor.a/max(opacity,.00001),0.,1.);diffuseColor.a=opacity*mix(.58,.93,mask);}`)};
 o.material=coat;
}
async function ensureLook(a,look){
 if(!a||a.looks.has(look)||(look!=='holiday'&&look!=='sword'))return true;
 a.pendingLooks??=new Map();
 if(a.pendingLooks.has(look))return a.pendingLooks.get(look);
 const p=(async()=>{
  $('status').textContent='正在加载外观…';
  const extra=await loadLookModel(look);
  const boneMap=new Map();a.model.traverse(b=>{if(b.isBone&&!boneMap.has(b.name))boneMap.set(b.name,b)});
  const meshes=[];extra.scene.traverse(o=>{if(o.isMesh)meshes.push(o)});
  for(const o of meshes){
   if(o.isSkinnedMesh){const bones=o.skeleton.bones.map(b=>boneMap.get(b.name)||b);o.bind(new T.Skeleton(bones,o.skeleton.boneInverses),o.bindMatrix)}
   const m=o.material;
   if(m.name.startsWith('Holiday')||m.name.startsWith('Sword'))o.frustumCulled=false;
   configureCoatMaterial(o);
   if(/^(Holiday|Sword)Body(Shoe)?$/.test(o.material.name))a.core.indicator(o.material);else if(o.material.name==='SwordInner')a.core.frame(o.material);
   a.castMats.add(o.material);a.model.add(o);
   for(const sm of a.limbs.addMesh(o))a.touch.addMesh(sm);
  }
  a.looks.add(look);
  if(ready)$('status').textContent='实验室就绪';
  return true;
 })().catch(e=>{
  console.error(e);
  if(ready)$('status').textContent='外观加载失败，请再次选择重试。';
  return false;
 }).finally(()=>a.pendingLooks.delete(look));
 a.pendingLooks.set(look,p);
 return p;
}
async function ensureLooksFor(a){
 if(!a)return true;
 const needed=[],frame=a.frame==='auto'?(a.look==='deep'?'gun':'sword'):a.frame;
 if(a.look!=='deep')needed.push(a.look);
 if(frame==='sword'&&!needed.includes('sword'))needed.push('sword');
 const missing=needed.filter(l=>!a.looks.has(l));
 if(!missing.length)return true;
 const ok=await Promise.all(missing.map(l=>ensureLook(a,l)));
 return ok.every(Boolean);
}
async function pairApply(g){
 const {duetPoints}=await loadPosePoints();const data=duetPoints[g.key];if(!data)return false;
 if(!await ensureActorB()||!showSecond(true))return false;
 const snap=actors.map(a=>{if(!a.pose.active)a.pose.enter();return a.pose.saveFrame()});
 const prev=actors.map(a=>a.stage.position.clone());actors.forEach(a=>{a.stage.position.set(0,0,0);a.stage.updateMatrixWorld(true)});
 const ok=actors.map((a,i)=>{let valid=false;a.pose.loadFrame(()=>{bindPose(a.model);valid=retarget(T,a.model,data[i],g.type+' '+g.cat,g.name).ok});return valid});
 if(!ok.every(Boolean)){actors.forEach((a,i)=>{a.stage.position.copy(prev[i]);a.pose.loadFrame(snap[i])});return false}
 const mid=(d,j,k,axis=0)=>{const p=[d.front[j],d.front[k]].filter(Boolean);return p.length?p.reduce((v,q)=>v+q[axis],0)/p.length:.5};
 const height=Math.max(.25,...data.map(d=>{let p=d.front.filter(v=>v&&v[2]>.27).map(v=>v[1]);return Math.max(...p)-Math.min(...p)}));
 const aspect=data[0].frontAspect,unit=1.57/height,dx=T.MathUtils.clamp((mid(data[1],11,12)-mid(data[0],11,12))*aspect*unit,-1.5,1.5);
 const hips=actors.map(a=>a.model.getObjectByName('pelvis').getWorldPosition(new T.Vector3()).y-a.stage.position.y);
 const dy=T.MathUtils.clamp((mid(data[0],11,12,1)-mid(data[1],11,12,1))*unit-(hips[1]-hips[0]),-1.3,1.3);
 const dep=d=>[11,12,5,6].map(i=>d.frontDepth?.[i]).filter(Number.isFinite),zs=data.map(d=>{const a=dep(d);return a.length?a.reduce((x,y)=>x+y)/a.length:.5});let dz=T.MathUtils.clamp((zs[1]-zs[0])*1.1,-.6,.6);if(Math.abs(dx)<.25&&Math.abs(dz)<.17)dz=dz<0?-.22:.22;
 actors.forEach((a,i)=>{a.hair.reset();a.stage.position.set((i?.5:-.5)*dx,Math.max(0,i?dy:-dy),(i?.5:-.5)*dz);a.pose.setHandlesVisible(a===who&&activeTab==='posePanel');a.stage.updateMatrixWorld(true)});frameCast();displayCast();
 syncPose();update();return true
}
function castUI(){for(const axis of ['x','y','z'])$('cast'+axis).oninput=e=>{who.stage.position[axis]=Number(e.target.value)/100;who.stage.updateMatrixWorld(true);$('cast'+axis+'Val').textContent=e.target.value+' cm'};const slot=$('castSlot');
 slot.onchange=async()=>{const want=Number(slot.value);if(want===1&&!actors[1]&&!await ensureActorB()){slot.value=String(actors.indexOf(who));return}const a=actors[want];if(!a||a===who)return;pickActor(a);if(!secondVisible)placeCast(false,a)};
 $('skinAlpha').oninput=e=>{who.skinAlpha=+e.target.value;skinView(who);layerPanel()};
 $('showShoes').onchange=e=>{who.shoes[who.look]=e.target.checked;skinView(who)};
 $('sharedFrame').onchange=e=>{who.showShared=e.target.checked;skinView(who)};
 $('addCast').onclick=async()=>{if(!secondVisible){const other=await ensureActorB();if(!other)return;showSecond(true);pickActor(other)}else showSecond(false)};
 let lookTicket=0;
 $('framePick').onchange=async e=>{const target=who,prev=target.frame,next=e.target.value,ticket=++lookTicket;target.frame=next;if(!await ensureLooksFor(target)){if(ticket===lookTicket&&target===who){target.frame=prev;$('framePick').value=prev}return}if(ticket!==lookTicket||target!==who)return;skinView(target)};
 for(const b of all('[data-finish]'))b.onclick=()=>{who.swordFinish=b.dataset.finish;surface('pearl',who.swordFinish==='game'?100:96)};
 $('castLook').onchange=async e=>{const target=who,prevLook=target.look,nextLook=e.target.value,ticket=++lookTicket;
  target.surfaces[prevLook]=[state.material,state.alpha];target.look=nextLook;
  if(!await ensureLooksFor(target)){if(ticket===lookTicket&&target===who){target.look=prevLook;$('castLook').value=prevLook}return}
  if(ticket!==lookTicket||target!==who)return;
  const preset=target.surfaces[nextLook]||['pearl',nextLook==='deep'?96:100];surface(...preset);displayCast()};displayCast()}
function tickActor(a,dt){
 const {model,mixer,bench,hair,limbs,core,pose,touch,seat,values:v}=a;bench.before();hair.before();if(!v.paused&&!pose.active)mixer.update(dt*v.rate);
 model.updateMatrixWorld(true);bench.update(dt);hair.update(dt);limbs.update(dt);core.update(dt);pose.update();touch.update(dt,bench.expression);
 seat.visible=!pose.libraryPose&&['sit','sitdown','seated','standup'].includes(v.motion)
}

function btn(parent,name,fn,data={},cls=''){const el=document.createElement('button');el.textContent=name;el.className=cls;Object.assign(el.dataset,data);el.onclick=fn;parent.append(el);return el;}
function update(){for(const key of ['env','motion','material'])all('[data-'+key+']').forEach(b=>b.setAttribute('aria-pressed',state[key]===b.dataset[key]));all('[data-part]').forEach(b=>{let p=limbs?.getState(b.dataset.part)??'attached';b.setAttribute('aria-pressed',p!=='attached');b.querySelector('small').textContent=p==='detached'?'独立 · 装回':p==='carried'?'随上级 · 单拆':'已连接 · 拆下';});$('envname').textContent=scenes[state.env][0];$('motionName').textContent=(pose?.active?'自由摆姿':modes[state.motion]);$('pause').textContent=state.paused?'继续播放':'暂停';layerPanel();$('exVal').textContent=state.exposure.toFixed(2)+'×';}
function tab(id){activeTab=id;touch?.setMode(id==='touchPanel'&&gesture!=='orbit'?gesture:null);if(id==='posePanel'){poseLibrary?.ensureLoaded();if(ready&&!pose.active)pose.enter()}pose?.setHandlesVisible(id==='posePanel');syncPose();update();all('[data-tab]').forEach(b=>{let on=b.dataset.tab===id;b.setAttribute('aria-selected',on);$(b.dataset.tab).hidden=!on;})}
function resetView(close=false){camera.up.set(0,1,0);orbit.target.set(0,close?1.18:.86,0);camera.position.set(close?.69:1.07,close?1.47:1.28,close?1.25:2.39);orbit.update();}
function selectScene(id){state.env=id;if(env)scene.remove(env.group);env=envCache[id]??=buildEnvironment(T,id);env.group.traverse(o=>{if(o.isMesh||o.isPoints)o.visible=true});env.cutaway=false;scene.add(env.group);scene.background=env.background;scene.fog=env.fog;scene.environmentIntensity=id.endsWith('night')?.29:.58;lamp?.environment(env,scene.environmentIntensity);update()}
function play(name){if(!skills[name])return;if(who&&pose?.libraryPose){who.stage.position.set(secondVisible?(who===actors[0]?-.43:.43):0,0,0);hair.reset();displayCast()}if(pose?.active){pose.exit();syncPose()}const act=skills[name],old=current;const loop=['idle','walk','run','sprint','seated'].includes(name);act.reset();act.setLoop(loop?T.LoopRepeat:T.LoopOnce,loop?Infinity:1);act.clampWhenFinished=true;act.enabled=true;act.setEffectiveWeight(1);act.setEffectiveTimeScale(1);act.play();if(old&&old!==act){old.fadeOut(.16);act.fadeIn(.16)}current=act;state.paused=false;state.motion=name;update();}
function surface(id,alpha){if(!shell)return;state.material=id;state.alpha=Number(alpha);
 const pearl=id==='pearl';shell.side=pearl?T.FrontSide:T.DoubleSide;shell.clearcoat=pearl?.9:0;shell.clearcoatRoughness=.10;shell.iridescence=pearl?.21:0;shell.iridescenceIOR=1.28;shell.iridescenceThicknessRange=[160,260];shell.userData.pearl.value=+pearl;
 const values={pearl:[0xe0c5ff,.17,.13],original:[original.color,original.roughness,original.metalness],ice:[0xa8ebe3,.79,.08],metal:[0xcad0e2,.24,.85],amber:[0xffb653,.28,.16]}[id];
 shell.color.set(values[0]);shell.roughness=values[1];shell.metalness=values[2];shell.opacity=state.alpha/100;shell.transparent=state.alpha<100;shell.depthWrite=!shell.transparent;shell.visible=state.alpha>0;shell.needsUpdate=true;if(who){if(ready&&who.look==='holiday')who.suitAlpha=state.alpha;saveActor();skinView(who)}update();}
function syncPose(){
 if(!pose||!$('jointPick').options.length)return;
 const on=pose.active,id=pose.selected, pick=$('jointPick'),j=pose.joints.find(q=>q.id===id),angles=pose.getAngles(id)||{};
 $('poseToggle').textContent=on?'退出摆姿 · 恢复原动作':'定格并编辑姿势';$('poseFields').hidden=!on;
 for(const op of pick.options)op.disabled=!pose.isAvailable(op.value);
 if(id)pick.value=id;
 for(const ax of ['x','y','z']){const el=$('axis'+ax);if(!el)continue;el.disabled=!on||!j||!pose.isAvailable(id);const lim=j?.limits[ax]||[-90,90];el.min=lim[0];el.max=lim[1];el.value=angles[ax]||0;$('degree'+ax).textContent=Math.round(angles[ax]||0)+'°'}
}
function setupFullscreen(){
 const view=$('view'),button=$('fullView');let expanded=false;
 const native=()=>document.fullscreenElement===view;
 function sync(){const on=native()||expanded;view.classList.toggle('expandedView',expanded);document.body.classList.toggle('expandedCanvas',expanded);button.textContent=on?'退出全屏':'全屏';button.setAttribute('aria-pressed',String(on));button.setAttribute('aria-label',on?'退出全屏':'全屏查看角色');button.title=on?'退出全屏 (Esc)':'全屏查看角色';}
 async function leave(){expanded=false;if(native())await document.exitFullscreen();sync();button.focus({preventScroll:true})}
 button.onclick=async()=>{if(native()||expanded)return leave();try{if(!view.requestFullscreen||!document.fullscreenEnabled)throw Error();await view.requestFullscreen()}catch{expanded=true}sync()};
 document.addEventListener('fullscreenchange',sync);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&(expanded||native())){e.preventDefault();leave()}});
}
function cameraPanel(){setupFullscreen();
 const box=$('cameraBox');$('cameraTools').onclick=()=>{box.hidden=!box.hidden;$('cameraTools').setAttribute('aria-expanded',!box.hidden)};
 const dirs={front:[0,0,1],back:[0,0,-1],left:[1,0,0],right:[-1,0,0],top:[0,1,0],bottom:[0,-1,0]};
 for(const [id,name] of Object.entries({front:'正面',back:'背面',left:'左侧',right:'右侧',top:'顶视',bottom:'底视'}))btn($('snapViews'),name,()=>{let dist=camera.position.distanceTo(orbit.target);camera.up.set(0,1,0);if(id==='top'||id==='bottom')camera.up.set(0,0,id==='top'?-1:1);camera.position.copy(orbit.target).addScaledVector(new T.Vector3(...dirs[id]),dist);orbit.update();},{view:id});
 for(const [label,x,y] of [['←',-1,0],['↑',0,1],['↓',0,-1],['→',1,0]]){let b=btn($('panPad'),label,()=>{camera.updateMatrixWorld();const step=.09*camera.position.distanceTo(orbit.target);const d=new T.Vector3().setFromMatrixColumn(camera.matrixWorld,0).multiplyScalar(x*step).addScaledVector(new T.Vector3().setFromMatrixColumn(camera.matrixWorld,1),y*step);camera.position.add(d);orbit.target.add(d);orbit.update()});b.setAttribute('aria-label','相机平移 '+label);}
}
function setupLibrary(){
 const msg=$('libraryMsg'),pick=$('myPoses'),key='prism:10102:poses:v1';let saved=[];
 try{const data=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(data))saved=data.filter(r=>r&&typeof r.name==='string'&&Array.isArray(r.frame))}catch{}
 function refresh(){pick.replaceChildren();if(!saved.length)pick.add(new Option('尚未保存',''));saved.forEach((r,i)=>pick.add(new Option(r.name,i)));$('loadMine').disabled=!saved.length}
 refresh();
 $('saveMine').onclick=()=>{const name=$('poseName').value.trim();if(!name){msg.textContent='请先给姿势起个名字。';$('poseName').focus();return}
   if(saved.some(r=>r.name===name)){msg.textContent='这个名字已经用过，请换一个。';return}if(!pose.active)pose.enter();
   saved.push({name,frame:pose.saveFrame()});refresh();pick.value=saved.length-1;$('poseName').value='';try{localStorage.setItem(key,JSON.stringify(saved));msg.textContent='已保存：'+name}catch{msg.textContent='仅本次可用：浏览器未允许持久保存。'}};
 $('loadMine').onclick=()=>{const r=saved[+pick.value];if(r){msg.textContent=pose.loadFrame(r.frame)?'已套用：'+r.name:'姿势与本版骨架不匹配';update()}};
 poseLibrary=localPoseTools(new Proxy({},{get:(_,k)=>pose[k]}),async g=>{
  if(g.group==='双人参考')return pairApply(g);
  const {galleryPoints}=await loadPosePoints();
  const preset=({full_sexy_P003:'P003',full_sexy_P033:'P033'})[g.key],points=galleryPoints[g.key];if(!preset&&!points)return false;
  if(preset){pose.loadFrame(()=>applyReference(T,model,preset));update();return true}
  if(!pose.active)pose.enter();const previous=pose.saveFrame();let ok=false;
  pose.loadFrame(()=>{bindPose(model);ok=retarget(T,model,points,g.type+' '+g.cat,g.name).ok});
  if(!ok)pose.loadFrame(previous);update();return ok;
 },update);
 $('hairGravity').onchange=e=>hair.setEnabled(e.target.checked);
}
function setupBench(){cameraPanel();setupLibrary();
 $('moduleTest').onclick=()=>{bench.set(!bench.active);$('moduleTest').setAttribute('aria-pressed',bench.active);$('moduleTest').textContent=bench.active?'停止自检':'开始自检';$('modulePhase').textContent=bench.active?bench.phase:'待机'};
 $('moduleFrequency').oninput=e=>{bench.frequency=Number(e.target.value);$('moduleFrequencyVal').textContent=e.target.value+' 次/分钟'};
 $('moduleFocus').onclick=()=>bench.focus(camera,orbit);
 const picker=$('jointPick');for(const j of pose.joints)picker.add(new Option(j.label,j.id));picker.onchange=()=>pose.select(picker.value);
 for(const ax of ['x','y','z']){let l=document.createElement('label');l.className='axisrow';l.innerHTML=ax.toUpperCase()+' 轴 <output id="degree'+ax+'">0°</output><input type="range" step="1" id="axis'+ax+'">';$('axes').append(l);$('axis'+ax).oninput=e=>{pose.setAxis(ax,+e.target.value);syncPose()}}
 $('poseToggle').onclick=()=>{if(pose.active){pose.exit()}else{pose.enter();pose.setHandlesVisible(true)}syncPose();update()};$('resetJoint').onclick=()=>{pose.resetSelected();syncPose()};$('resetPose').onclick=()=>{pose.resetAll();syncPose()};syncPose();
 for(const [id,label] of Object.entries(gestureNames))btn($('touchTools'),label,()=>{gesture=id;touch.setMode(id==='orbit'?null:id);all('[data-touch]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.touch===id));$('touchReadout').textContent=id==='orbit'?'仅旋转视角':(id==='pinch'?'按住表面并略微拖动，再松手':'请点角色表面')},{touch:id});
 all('[data-touch]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.touch===gesture));
 const hex=n=>Math.round(Math.max(0,Math.min(255,n||0))).toString(16).padStart(2,'0');
 const setCore=o=>{core.set(o);const v=core.state;$('ledMode').value=v.mode;$('ledSpeed').value=Math.round(v.speed*100);$('ledSpeedVal').textContent=v.speed.toFixed(2)+'×';$('coreColor').value=v.color;['R','G','B'].forEach((k,i)=>$('core'+k).value=parseInt(v.color.slice(1+2*i,3+2*i),16));$('coreOn').checked=v.on;$('coreGain').value=Math.round(v.gain*100);$('coreGainVal').textContent=v.gain.toFixed(2)+'×';all('[data-tint]').forEach(b=>b.setAttribute('aria-pressed',v.color===b.dataset.tint))};
 for(const [label,c] of Object.entries({'冰蓝':'#47baff','紫晶':'#b377ff','赤红':'#ff4053','翠绿':'#42eda6','琥珀':'#ffb641'})){let b=btn($('coreSwatches'),'',()=>setCore({color:c,custom:true}),{tint:c});b.title=label;b.setAttribute('aria-label',label);b.style.setProperty('--chip',c)}
 $('coreColor').oninput=e=>setCore({color:e.target.value,custom:true});for(const ch of 'RGB')$('core'+ch).onchange=()=>setCore({color:'#'+[...'RGB'].map(k=>hex(+$('core'+k).value)).join(''),custom:true});
 $('ledMode').onchange=e=>setCore({mode:e.target.value});$('ledSpeed').oninput=e=>setCore({speed:+e.target.value/100});$('coreOn').onchange=e=>setCore({on:e.target.checked});$('coreGain').oninput=e=>setCore({gain:+e.target.value/100});$('coreReset').onclick=()=>setCore({color:'#47baff',custom:false,on:true,gain:1});uiCore=setCore;setCore({});
 const setLamp=o=>{lamp.set(o);const v=lamp.state;$('lampOn').checked=v.on;$('lampSolo').checked=v.solo;for(const k of ['yaw','pitch','power'])$(k+'Val').textContent=k==='power'?v.power.toFixed(2)+'×':v[k]+'°';all('[data-lamp]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.lamp===v.type&&v.on))};
 for(const [type,label] of Object.entries({sun:'平行光',point:'点光源',spot:'聚光灯',soft:'柔光板'}))btn($('lampTypes'),label,()=>setLamp({type,on:true}),{lamp:type});
 $('lampOn').onchange=e=>setLamp({on:e.target.checked});$('lampSolo').onchange=e=>setLamp({on:true,solo:e.target.checked});$('lampColor').oninput=e=>setLamp({on:true,color:e.target.value});
 for(const k of ['yaw','pitch','power'])$(k).oninput=e=>setLamp({on:true,[k]:+e.target.value/(k==='power'?100:1)});setLamp({});
}
function setupUI(){
 for(const [id,[name,eng,col]] of Object.entries(scenes)){const b=btn($('envs'),'',()=>selectScene(id),{env:id},'env');b.style.setProperty('--sw',col);let icon=id.startsWith('lab')?'<path d="m5 37 10-22 14-7 17 6 6 25M8 34h38M13 25l15-8 18 6M28 17v19"/>':'<path d="M4 42 16 31l6 6 10-10 19 14M19 13q7 19 24 11L19 13Zm13 13-5 11m-6 1h15"/>';b.innerHTML='<svg viewBox="0 0 56 50" fill="none" stroke="currentColor" stroke-width="1.5">'+icon+'</svg><strong>'+name+'</strong><small>'+eng+'</small>';}
 for(const [title,ids] of [['基础与移动',['idle','walk','run','sprint','brake']],['跳跃',['jump','jumpLeft','jumpRight']],['坐姿与过渡',['sit','sitdown','seated','standup']]]){let h=document.createElement('div');h.className='groupname';h.textContent=title;$('motions').append(h);let g=document.createElement('div');g.className='choices';$('motions').append(g);ids.forEach(n=>btn(g,modes[n],()=>play(n),{motion:n}));}
 Object.entries(presets).forEach(([id,name])=>btn($('materials'),name,()=>{if(who?.look==='sword')who.swordFinish='edit';surface(id,{pearl:96,original:33,ice:48,metal:100,amber:44}[id])},{material:id}));
 Object.entries(parts).forEach(([id,name])=>{let b=btn($('parts'),name,()=>{if(!limbs)return;limbs.setDetached(id,limbs.getState(id)!=='detached');pose?.update();syncPose();update()},{part:id});b.append(document.createElement('small'))});
 all('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));tab('motion');$('alpha').oninput=e=>surface(state.material,e.target.value);
 $('showHeadpiece').onchange=e=>{if(who){who.headShown=e.target.checked;skinView(who)}};$('matReset').onclick=()=>{if(who.look==='sword')who.swordFinish='game';surface('pearl',who.look==='sword'?100:96)};$('restore').onclick=()=>{limbs?.reset();pose?.update();syncPose();update()};
 $('pause').onclick=()=>{if(!ready)return;if(pose.active){pose.exit();state.paused=false;syncPose()}else state.paused=!state.paused;update()};$('rate').onchange=e=>state.rate=+e.target.value;
 $('exposure').oninput=e=>{state.exposure=+e.target.value/100;renderer.toneMappingExposure=state.exposure;update()};
 $('home').onclick=()=>resetView();$('zoom').onclick=()=>resetView(camera.position.distanceTo(orbit.target)>1.9);update();
}
async function start(){
 initLanguage();setupUI();const host=$('canvasHost');renderer=new T.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.toneMapping=T.ACESFilmicToneMapping;host.append(renderer.domElement);scene=new T.Scene();camera=new T.PerspectiveCamera(40,1,.035,110);orbit=new TrackballControls(camera,renderer.domElement);orbit.staticMoving=true;orbit.rotateSpeed=2.6;orbit.panSpeed=.95;orbit.zoomSpeed=1.25;orbit.minDistance=.23;orbit.maxDistance=5;resetView();
 const pm=new T.PMREMGenerator(renderer),room=new RoomEnvironment(),map=pm.fromScene(room,.04);scene.environment=map.texture;room.dispose();pm.dispose();selectScene('field-night');
 new ResizeObserver(()=>{let w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();orbit.handleResize()}).observe(host);
 function makeActor(gltf,index){
 const a={look:index?'holiday':'deep',looks:new Set(hasAllLooksInBase?['deep','holiday','sword']:['deep']),frame:'auto',swordFinish:'game',surfaces:{},shoes:{holiday:true,sword:true},headShown:true,suitAlpha:100,skinAlpha:100,showShared:true,white:new T.Color(0xffffff),values:{motion:'idle',material:'pearl',alpha:96,paused:false,rate:1}};let model,shell,headpiece,original,limbs,bench,guardFace=()=>{},hair,pose,touch,core,inner,innerMesh,mixer,skills={},current,seat;
 model=gltf.scene;const stage=new T.Group();stage.add(model);scene.add(stage);a.stage=stage;
 model.traverse(o=>{if(!o.isMesh)return;const m=o.material,ref=gltf.parser.associations.get(o);
  // A posed face can be far outside its cached standing-pose bounding sphere.
  if(o.isSkinnedMesh && ['Face','Eye','Hair','Shell'].includes(m.name))o.frustumCulled=false;
  if((m.name.startsWith('Holiday')||m.name.startsWith('Sword')))o.frustumCulled=false;
  if(m.name==='Face' && o.isSkinnedMesh){
   const bone=o.skeleton.bones[0];o.geometry.computeBoundingSphere();
   const local=o.geometry.boundingSphere.clone().applyMatrix4(o.bindMatrix).applyMatrix4(o.skeleton.boneInverses[0]);
   const sphere=new T.Sphere(),delta=new T.Vector3();
   guardFace=()=>{sphere.copy(local).applyMatrix4(bone.matrixWorld);delta.subVectors(camera.position,sphere.center);
    const d=delta.length(),limit=sphere.radius+.012,near=d<limit+.16?.006:.035;
    if(camera.near!==near){camera.near=near;camera.updateProjectionMatrix()}
    if(d<limit){if(d<1e-6)camera.getWorldDirection(delta).negate();else delta.divideScalar(d);
     delta.multiplyScalar(limit-d);camera.position.add(delta);orbit.target.add(delta);camera.updateMatrixWorld();}
   };
  }
  if(m.name==='Shell' && gltf.parser.json.meshes[ref?.meshes]?.name==='10102_Hair02'){headpiece=o;o.material=m.clone();o.material.name='Headpiece';o.material.transparent=false;o.material.opacity=1;o.material.depthWrite=true;return}
  if(m.name==='Shell'){shell=new T.MeshPhysicalMaterial();T.MeshStandardMaterial.prototype.copy.call(shell,m);shell.defines={STANDARD:'',PHYSICAL:''};o.material=shell;}
  configureCoatMaterial(o);
  if(m.name==='Inner'){inner=m;innerMesh=o}
 });if(!shell||!headpiece)throw Error('缺少外壳或左右头饰');original={color:shell.color.clone(),metalness:shell.metalness,roughness:shell.roughness};
 // Preserve painted markings; raise the lavender base and vary the reflection with the actual view/lights.
 const pearlMode={value:1};shell.userData.pearl=pearlMode;
 shell.onBeforeCompile=shader=>{shader.uniforms.pearlMode=pearlMode;shader.fragmentShader='uniform float pearlMode;\n'+shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
 if(pearlMode>.5){
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.67,.49,.85),.48);
   diffuseColor.a=mix(diffuseColor.a,opacity,.99);
 }`);};
  core=coreFinish(T,inner);let castMats=new Set();model.traverse(o=>{if(o.isMesh)castMats.add(o.material)});for(const m of castMats)if(/^(Holiday|Sword)Body(Shoe)?$/.test(m.name))core.indicator(m);else if(m.name==='SwordInner')core.frame(m);a.castMats=castMats;
 limbs=prepareLimbs(T,model);bench=moduleBench(T,scene,innerMesh,core);
 hair=createHair(T,model);pose=createPose(T,{beforeSnapshot:()=>{bench.before();hair.before()},model,scene,camera,canvas:renderer.domElement,orbit,onSelect:()=>{if(who===a)syncPose()},isDetached:id=>limbs.getState(id)!=='attached'});
 touch=createTouch(T,{core,model,scene,camera,canvas:renderer.domElement,orbit,onHit:h=>{
   const zone=parts[h.part]||({Shell:'透明外壳',Body:'机体护甲',Hair:'发束',Inner:'内部骨架',Face:'脸部',Eye:'眼部',Outline:'表面'}[h.material])||'角色表面';
   $('touchReadout').textContent=(gestureNames[h.mode]||'触碰')+' · '+zone+' · '+(h.expression||'回弹');
 }});
 mixer=new T.AnimationMixer(model);for(let c of gltf.animations)skills[c.name]=mixer.clipAction(c);
 for(let n of Object.keys(modes))if(!skills[n])throw Error('缺少动作：'+n);
 // Seat is a simple inspection prop, not part of the game asset.
 seat=new T.Group();let top=new T.Mesh(new T.BoxGeometry(.42,.035,.31),new T.MeshStandardMaterial({color:0x646279,roughness:.68}));top.position.set(0,.42,-.17);seat.add(top);for(let x of [-.15,.15])for(let z of [-.26,-.08]){let leg=new T.Mesh(new T.BoxGeometry(.03,.42,.03),top.material);leg.position.set(x,.21,z);seat.add(leg)}stage.add(seat);seat.visible=false;
 Object.assign(a,{model,shell,headpiece,original,limbs,bench,guardFace,hair,pose,touch,core,inner,mixer,skills,current,seat});
 mixer.addEventListener('finished',e=>{if(e.action!==a.current)return;const name=a.values.motion==='sitdown'?'seated':'idle';const act=skills[name];act.reset().play();a.current=act;a.values.motion=name;if(who===a){state.motion=name;windowCurrent(a);update()}});
 a.current=skills.idle.reset().play();actors.push(a);skinView(a);return a;
 }
 function windowCurrent(a){current=a.current}
 makeActorFn=makeActor;
 lamp=testLights(T,scene);lamp.environment(env,scene.environmentIntensity);
 const a=makeActor(await loadBaseModel(),0);bindActor(a);setupBench();play('idle');surface('pearl',96);
 castUI();ready=true;$('loading').hidden=true;$('status').textContent='实验室就绪';update();
 function tick(now){raf=requestAnimationFrame(tick);let dt=lastTime?Math.min((now-lastTime)/1000,.08):0;lastTime=now;saveActor();for(const a of actors)if(a.stage.visible)tickActor(a,dt);if(bench.active&&$('modulePhase').textContent!==currentText(bench.phase))$('modulePhase').textContent=bench.phase;orbit.update();guardFace();const cut=camera.position.y<-.045;if(env.cutaway!==cut){env.cutaway=cut;env.group.traverse(o=>{if(o.isMesh||o.isPoints)o.visible=!cut});}$('underView').hidden=!cut;renderer.render(scene,camera)}
 raf=requestAnimationFrame(tick);
 if(location.hash==='#qa')window.__lab={actors,who:()=>who,T,state,scenes,model,scene,camera,orbit,shell,headpiece,limbs,core,bench,lamp,pose,hair,touch,mixer,skills,renderer,env:()=>env};
}
start().catch(e=>{$('loading').hidden=false;$('loading').textContent='无法启动 3D 场景：'+e.message+'。请用启用硬件加速的 Chrome 或 Edge 打开。';$('status').textContent='加载失败';console.error(e)});
