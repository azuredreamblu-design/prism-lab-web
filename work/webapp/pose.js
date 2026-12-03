/* Non-destructive FK posing: offsets are relative to the pose captured on enter, not to a T-pose.
   The caller suspends its AnimationMixer while active. Blank canvas still orbits normally. */
export function createPose(T, {model, scene, camera, canvas, orbit, onSelect, isDetached, beforeSnapshot}) {
  const V = () => new T.Vector3(), Q = () => new T.Quaternion();
  const bones = new Map(), partMeshes = new Map();
  model.traverse(o => {
    if (o.isBone && !bones.has(o.name)) bones.set(o.name,o);
    const p=o.userData?.norniumPart;
    if(p){if(!partMeshes.has(p))partMeshes.set(p,[]);partMeshes.get(p).push(o);}
  });
  const list=[], records=new Map();
  function add(id,label,group,range,child,part=null){
    const bone=bones.get(id); if(!bone)return;
    const limits=Object.fromEntries(['x','y','z'].map((axis,i)=>[axis,[-range[i],range[i]]]));
    const meta={id,label,group,limits,part};
    list.push(meta);records.set(id,{meta,bone,child:bones.get(child),base:Q(),offset:{x:0,y:0,z:0},pt:V(),uv:V(),shown:false});
  }
  add('pelvis','骨盆','躯干',[90,150,90],'spine_01');
  add('spine_02','腰部','躯干',[110,120,100],'spine_03');
  add('spine_03','胸椎','躯干',[75,95,80],'neck_01');
  add('neck_01','颈部','躯干',[60,75,65],'head');
  add('head','头部','躯干',[80,100,75],'faceG');
  for(const [side,cn,hand,foot] of [['l','左','leftHand','leftFoot'],['r','右','rightHand','rightFoot']]){
    add('clavicle_'+side,cn+'锁骨','手臂',[55,60,65],'upperarm_'+side);
    add('upperarm_'+side,cn+'肩','手臂',[180,160,180],'lowerarm_'+side,(side==='l'?'left':'right')+'UpperArm');
    add('lowerarm_'+side,cn+'肘','手臂',[90,150,165],'hand_'+side,(side==='l'?'left':'right')+'Forearm');
    add('hand_'+side,cn+'腕','手臂',[100,95,105],'middle_01_'+side,hand);
    add('thigh_'+side,cn+'髋','腿部',[120,180,180],'calf_'+side,(side==='l'?'left':'right')+'Thigh');
    add('calf_'+side,cn+'膝','腿部',[45,165,150],'foot_'+side,(side==='l'?'left':'right')+'Shin');
    add('foot_'+side,cn+'踝','腿部',[70,85,80],'ball_'+side,foot);
  }
  const group=new T.Group();group.name='Pose controls';group.visible=false;scene.add(group);
  // Two instanced discs form outlined billboards with screen-space radius; no texture or fetch.
  const circle=new T.CircleGeometry(1,20), materials=[];
  function discs(){
    const m=new T.MeshBasicMaterial({color:0xffffff,depthTest:false,depthWrite:false,toneMapped:false});materials.push(m);
    const mesh=new T.InstancedMesh(circle,m,list.length);mesh.frustumCulled=false;mesh.count=0;group.add(mesh);return mesh;
  }
  const rim=discs(),fill=discs();rim.renderOrder=2101;fill.renderOrder=2102;
  const lineGeo=new T.BufferGeometry(), attr=new T.Float32BufferAttribute(new Float32Array(list.length*6),3);
  lineGeo.setAttribute('position',attr);const lm=new T.LineBasicMaterial({color:0xa1ddd6,transparent:true,opacity:.44,depthTest:false,depthWrite:false,toneMapped:false});
  const links=new T.LineSegments(lineGeo,lm);links.frustumCulled=false;links.renderOrder=2100;group.add(links);
  for(const r of records.values()){
    let parent=r.bone.parent;
    while(parent && !records.has(parent.name))parent=parent.parent;
    r.parent=parent?records.get(parent.name):null;
  }
  const dummy=new T.Object3D(), white=new T.Color(0xf5fffe), outer=new T.Color(0x183b40),inside=new T.Color(0x9de1d3), gold=new T.Color(0xffc477);
  let active=false,handlesVisible=true,selected=records.has('spine_03')?'spine_03':list[0]?.id,drag=null;
  const meta=id=>records.get(id);
  function available(id){
    const m=meta(id)?.meta;if(!m)return false;if(!m.part)return true;
    return isDetached ? !isDetached(m.part) : !(partMeshes.get(m.part)?.every(o=>!o.visible)??false);
  }
  function inform(){onSelect?.(selected,selected?getAngles():null);}
  function getAngles(id=selected){return {...(meta(id)?.offset??{x:0,y:0,z:0})};}
  function select(id){
    if(!active||!available(id))return false; selected=id;update();inform();return true;
  }
  const euler=new T.Euler(), dq=Q(), rad=T.MathUtils.DEG2RAD, deg=T.MathUtils.RAD2DEG;
  function apply(r){
    const a=r.offset;if(a.x===0 && a.y===0 && a.z===0){r.bone.quaternion.copy(r.base);return;}
    r.bone.quaternion.copy(r.base).multiply(dq.setFromEuler(euler.set(a.x*rad,a.y*rad,a.z*rad,'XYZ'))).normalize();
  }
  function write(r,a){
    for(const k of ['x','y','z']){const [lo,hi]=r.meta.limits[k];r.offset[k]=T.MathUtils.clamp(a[k],lo,hi);}
    apply(r);update();inform();
  }
  function setAxis(axis,value,id=selected){
    const r=meta(id);if(!active||!r||!available(id)||!['x','y','z'].includes(axis)||!Number.isFinite(Number(value)))return false;
    write(r,{...r.offset,[axis]:Number(value)});return true;
  }
  function resetSelected(){const r=meta(selected);if(active&&r)write(r,{x:0,y:0,z:0});}
  function resetAll(){if(!active)return;for(const r of records.values()){r.offset={x:0,y:0,z:0};apply(r);}update();inform();}
  const worldCamera=V(),right=V(),up=V(),front=V(),cameraQuat=Q();
  function update(){
    if(!active||!handlesVisible)return;
    if(!available(selected)){
      if(drag)finish();selected=list.find(m=>available(m.id))?.id;inform();
    }
    model.updateWorldMatrix(true,true);camera.updateWorldMatrix(true,false);camera.getWorldPosition(worldCamera);camera.getWorldQuaternion(cameraQuat);
    const h=Math.max(1,canvas.clientHeight||canvas.height||1);
    let n=0,ln=0;
    for(const r of records.values()){
      r.bone.getWorldPosition(r.pt);r.uv.copy(r.pt).project(camera);
      r.shown=available(r.meta.id)&&r.uv.z>=-1&&r.uv.z<=1;
      if(!r.shown)continue;
      const px=r.meta.id===selected?7.7:5.5;
      const depth=camera.isPerspectiveCamera?Math.max(.01,-dummy.position.copy(r.pt).applyMatrix4(camera.matrixWorldInverse).z):1;
      const diameter=camera.isPerspectiveCamera?2*depth*Math.tan(camera.fov*rad/2)/camera.zoom:(camera.top-camera.bottom)/camera.zoom;
      const size=px*diameter/h;dummy.position.copy(r.pt);dummy.quaternion.copy(cameraQuat);dummy.scale.setScalar(size);dummy.updateMatrix();rim.setMatrixAt(n,dummy.matrix);
      dummy.scale.setScalar(size*.70);dummy.updateMatrix();fill.setMatrixAt(n,dummy.matrix);
      rim.setColorAt(n,r.meta.id===selected?white:outer);fill.setColorAt(n,r.meta.id===selected?gold:inside);n++;
    }
    for(const r of records.values())if(r.shown&&r.parent?.shown){
      attr.setXYZ(ln++,r.pt.x,r.pt.y,r.pt.z);attr.setXYZ(ln++,r.parent.pt.x,r.parent.pt.y,r.parent.pt.z);
    }
    for(const g of [rim,fill]){g.count=n;g.instanceMatrix.needsUpdate=true;if(g.instanceColor)g.instanceColor.needsUpdate=true;}
    attr.needsUpdate=true;lineGeo.setDrawRange(0,ln);
  }
  // Presets may move the root and unpickable bones. Preserve the entire incoming pose on exit.
  const rig=[model,...bones.values()];let incoming=null,libraryPose=false;
  const capture=()=>rig.map(o=>[...o.position.toArray(),...o.quaternion.toArray(),...o.scale.toArray()]);
  function restore(frame){
    if(!Array.isArray(frame)||frame.length!==rig.length||!frame.every(a=>Array.isArray(a)&&a.length===10&&a.every(Number.isFinite)))return false;
    rig.forEach((o,i)=>{const a=frame[i];o.position.fromArray(a);o.quaternion.fromArray(a,3);o.scale.fromArray(a,7)});return true;
  }
  function rebase(){
    for(const r of records.values()){r.base.copy(r.bone.quaternion);r.offset={x:0,y:0,z:0};}
    model.updateMatrixWorld(true);update();inform();
  }
  function enter(){
    if(active)return;beforeSnapshot?.();incoming=capture();libraryPose=false;active=true;handlesVisible=true;group.visible=true;rebase();
  }
  function exit(){
    if(!active)return;finish();beforeSnapshot?.();restore(incoming);incoming=null;
    model.updateWorldMatrix(true,true);group.visible=false;active=false;inform();
  }
  function loadFrame(source){
    if(!active)enter();finish();beforeSnapshot?.();
    if(typeof source==='function')source();else if(!restore(source))return false;
    libraryPose=true;rebase();return true;
  }
  function saveFrame(){if(!active)return null;beforeSnapshot?.();return capture();}
  function pick(e){
    const b=canvas.getBoundingClientRect();let best=null,score=Infinity;const tolerance=e.pointerType==='touch'?20:12;
    for(const r of records.values())if(r.shown){
      const dx=b.left+(.5+r.uv.x*.5)*b.width-e.clientX,dy=b.top+(.5-r.uv.y*.5)*b.height-e.clientY,d=Math.hypot(dx,dy);
      // Camera-depth tiebreaker only, not a mesh hit test (back-side joints remain selectable).
      const s=d+(r.uv.z+1)*.08;
      if(d<=tolerance&&s<score){best=r;score=s;}
    }
    return best;
  }
  function consume(e){e.preventDefault();e.stopImmediatePropagation();}
  function down(e){
    if(!active||!handlesVisible||e.button!==0||e.isPrimary===false||drag)return;update();
    const r=pick(e);if(!r)return;
    consume(e);select(r.meta.id);
    const startWorld=r.bone.getWorldQuaternion(Q()),pWorld=r.bone.parent.getWorldQuaternion(Q());
    const childDir=r.child?r.child.getWorldPosition(V()).sub(r.pt):V();
    if(childDir.lengthSq()<.000025)childDir.set(0,1,0).applyQuaternion(startWorld);
    drag={id:e.pointerId,x:e.clientX,y:e.clientY,r,startWorld,pInv:pWorld.invert(),dir:childDir.normalize(),initial:r.base.clone().invert(),orbitWas:orbit.enabled};
    orbit.enabled=false;canvas.setPointerCapture?.(e.pointerId);
  }
  function move(e){
    if(!drag||e.pointerId!==drag.id)return;consume(e);
    const d=drag;
    if(!available(d.r.meta.id)){finish();update();return;}
    const pixels=Math.max(85,Math.min(220,(canvas.clientHeight||400)*.26));
    const dx=(e.clientX-d.x)/pixels,dy=(d.y-e.clientY)/pixels;
    camera.getWorldQuaternion(cameraQuat);right.set(1,0,0).applyQuaternion(cameraQuat);up.set(0,1,0).applyQuaternion(cameraQuat);front.set(0,0,1).applyQuaternion(cameraQuat);
    // Push a virtual endpoint in the image plane. Pulling along the projected limb bends in depth.
    const sweep=right.multiplyScalar(dx).add(up.multiplyScalar(dy));
    const distance=sweep.length();sweep.addScaledVector(front,-.8*sweep.dot(d.dir));
    const axis=d.dir.clone().cross(sweep);if(axis.lengthSq()<1e-10)return;
    const spin=Q().setFromAxisAngle(axis.normalize(),Math.min(Math.PI,distance*1.55));
    const relative=Q().copy(d.initial).multiply(d.pInv).multiply(spin).multiply(d.startWorld).normalize();
    euler.setFromQuaternion(relative,'XYZ');const raw=[euler.x*deg,euler.y*deg,euler.z*deg];
    // XYZ has two equivalent solutions. Keep the continuous one when dragging past 90 degrees.
    const wrap=v=>T.MathUtils.euclideanModulo(v+180,360)-180, keys=['x','y','z'];
    const options=[raw,[raw[0]+180,180-raw[1],raw[2]+180]].map(v=>v.map((val,i)=>{
     const k=keys[i],x=wrap(val);return Math.abs(x+180)<1e-6&&d.r.offset[k]>0?180:x
    }));
    const score=v=>v.reduce((sum,x,i)=>{const k=keys[i],[lo,hi]=d.r.meta.limits[k];
     return sum+4*(x-T.MathUtils.clamp(x,lo,hi))**2+wrap(x-d.r.offset[k])**2},0);
    const a=score(options[0])<=score(options[1])?options[0]:options[1];write(d.r,{x:a[0],y:a[1],z:a[2]});
  }
  function finish(){
    if(!drag)return;const d=drag;drag=null;orbit.enabled=d.orbitWas;
    if(canvas.hasPointerCapture?.(d.id))canvas.releasePointerCapture(d.id);
  }
  function upEvent(e){if(drag&&drag.id===e.pointerId){consume(e);finish();}}
  const bindings=[['pointerdown',down],['pointermove',move],['pointerup',upEvent],['pointercancel',upEvent],['lostpointercapture',upEvent]];
  for(const [event,fn] of bindings)canvas.addEventListener(event,fn,{capture:true,passive:false});
  function setHandlesVisible(value){handlesVisible=Boolean(value);group.visible=active&&handlesVisible;if(!handlesVisible)finish();else update();}
  function dispose(){exit();for(const [event,fn] of bindings)canvas.removeEventListener(event,fn,true);group.removeFromParent();rim.dispose();fill.dispose();circle.dispose();lineGeo.dispose();lm.dispose();materials.forEach(m=>m.dispose());}
  return {rigKeys:rig.map((o,i)=>i?o.name:"@model"),joints:list,get active(){return active;},get libraryPose(){return active&&libraryPose;},get selected(){return selected;},enter,exit,loadFrame,saveFrame,update,select,getAngles,setAxis,isAvailable:available,resetSelected,resetAll,setHandlesVisible,dispose};
}

