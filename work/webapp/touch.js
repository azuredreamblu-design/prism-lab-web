/* Bind-space touch shapes: the skinning pass carries dents and facial expressions with the pose.
   No material shader hooks and no animation-bone writes. Call after the mixer and limb updates. */
export function createTouch(T,{model,scene,camera,canvas,orbit,core,onHit}) {
  const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z), config={
    tap:{radius:.046,depth:-.014,label:'微笑眨眼'},poke:{radius:.059,depth:-.033,label:'睁眼惊讶'},pinch:{radius:.054,depth:.034,label:'偏侧眯眼'}
  };
  const entries=[],byPos=new Map(),decormats=[],root=new T.Group(),tmp=Array.from({length:12},()=>V());
  scene.add(root);root.name='Contact probes';root.visible=false;
  const rc=new T.Raycaster(),ndc=new T.Vector2(),up=V(0,1,0);
  const pads=[0,1].map(()=>{
    const group=new T.Group(), sheath=new T.MeshStandardMaterial({color:0xc7d5dd,metalness:.34,roughness:.38});
    const bulb=new T.MeshStandardMaterial({color:0x62e4e2,emissive:0x1a706d,emissiveIntensity:.3,metalness:.12,roughness:.30});core?.indicator(bulb);
    const shaft=new T.Mesh(new T.CapsuleGeometry(.011,.032,4,12),sheath);shaft.position.y=.031;
    const tip=new T.Mesh(new T.SphereGeometry(.012,14,8),bulb);tip.scale.set(.84,1,.84);tip.position.y=.009;
    group.add(shaft,tip);root.add(group);decormats.push(sheath,bulb);return group
  });
  const matOf=o=>Array.isArray(o.material)?o.material[0]:o.material;
  function registerMesh(o){
    if(!o?.isSkinnedMesh)return;
    const g=o.geometry,p=g.getAttribute('position'),n=g.getAttribute('normal');
    if(!p||!n||!g.index)return;
    let rec=byPos.get(p);
    if(!rec) {
      rec={p,n,base:p.array.slice(),norm:n.array.slice(),dirty:new Set(),changed:false,lo:Infinity,hi:-1,expr:[]};
      p.setUsage(T.DynamicDrawUsage);n.setUsage(T.DynamicDrawUsage);byPos.set(p,rec);
    }
    const ids=Array.from(new Set(g.index.array)),name=matOf(o).name.replace(/^(Holiday|Sword)(?=Face$|Eye$)/,'').replace(/^Holiday/,'');
    entries.push({o,g,rec,ids,name});
    if(name==='Face'||name==='Eye') {
      for(const i of ids) {
        const [x,y,z]=rec.base.subarray(i*3,i*3+3),ax=Math.abs(x),eye=name==='Eye';
        if(z<.035)continue;
        const gauss=(x,y)=>Math.exp(-x*x-y*y);
        const lid=eye?1:gauss((ax-.037)/.029,(y-1.495)/.020);
        const brow=eye?0:gauss((ax-.036)/.026,(y-1.513)/.011);
        const mouth=eye?0:gauss(x/.029,(y-1.444)/.013);
        const cheek=eye?0:gauss((ax-.044)/.023,(y-1.465)/.023);
        if(lid+brow+mouth+cheek>.035)rec.expr.push({i,x,y,ax,lid,brow,mouth,cheek,eye});
      }
    }
  }
  model.traverse(registerMesh);
  let mode=null,active=null,response=null,pointer=null,savedOrbit=true,disposed=false,lastHit=null;
  const visible=o=>{for(let p=o;p;p=p.parent)if(!p.visible)return false;return true};
  const shown=o=>{const m=matOf(o);return visible(o)&&m&&m.visible&&(!m.transparent||m.opacity>.025)};
  function rayPick(x,y) {
    const rect=canvas.getBoundingClientRect();if(!rect.width||!rect.height)return null;
    ndc.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);camera.updateWorldMatrix(true,false);
    model.updateWorldMatrix(true,true);rc.setFromCamera(ndc,camera);
    // At most one skinning evaluation per vertex for the entire click. No stale bind-pose ray bounds.
    const caches=new Map(),a=tmp[0],b=tmp[1],c=tmp[2],hit=tmp[3],ray=rc.ray;
    let best=null,dist=Infinity;
    for(const e of entries) {
      if(!shown(e.o))continue;
      let k=caches.get(e.rec);
      if(!k){k={v:new Float32Array(e.rec.p.count*3),seen:new Uint8Array(e.rec.p.count)};caches.set(e.rec,k)}
      // A split hand still shares its sibling's skin, bind matrix and local transform.
      for(const i of e.ids)if(!k.seen[i]){e.o.getVertexPosition(i,a).applyMatrix4(e.o.matrixWorld).toArray(k.v,i*3);k.seen[i]=1}
      const ix=e.g.index.array;
      for(let t=0;t<ix.length;t+=3){
        const j=ix[t],l=ix[t+1],m=ix[t+2];
        a.fromArray(k.v,3*j);b.fromArray(k.v,3*l);c.fromArray(k.v,3*m);
        if(!ray.intersectTriangle(a,b,c,false,hit))continue;
        const d=ray.origin.distanceToSquared(hit);
        if(d>=dist)continue;
        const bary=T.Triangle.getBarycoord(hit,a,b,c,V());if(!bary)continue;
        best={e,tri:[j,l,m],bary,point:hit.clone(),side:T.Triangle.getNormal(a,b,c,tmp[4]).dot(ray.direction)>0?-1:1};dist=d;
      }
    }
    if(best){
      const blockers=[];scene.traverse(o=>{if(o.isMesh&&!o.isSkinnedMesh&&o.parent?.parent!==root&&shown(o))blockers.push(o)});
      const closest=rc.intersectObjects(blockers,false).find(h=>matOf(h.object).depthWrite!==false);
      if(closest&&closest.distance*closest.distance<dist-.00001)return null;
    }
    return best
  }
  function start(hit){
    const {e,tri,bary}=hit,rec=e.rec,cen=V(),nv=V();
    for(let j=0;j<3;j++){const w=bary.getComponent(j);cen.addScaledVector(tmp[0].fromArray(rec.base,3*tri[j]),w);nv.addScaledVector(tmp[0].fromArray(rec.norm,3*tri[j]),w)}
    nv.normalize().multiplyScalar(hit.side);
    const info=config[mode],near=[],r=info.radius,delta=tmp[0];
    for(const i of e.ids) {
      delta.fromArray(rec.base,3*i).sub(cen);const h=delta.dot(nv);if(Math.abs(h)>r*.55)continue;
      const tangent=tmp[1].copy(delta).addScaledVector(nv,-h),q=(tangent.lengthSq()+h*h*1.8)/(r*r);if(q>=1)continue;
      const localN=tmp[2].fromArray(rec.norm,3*i);if(localN.dot(nv)*hit.side<-.25)continue;
      near.push({i,weight:(1-q)**2,gradient:-4*(1-q)/(r*r),t:tangent.clone()})
    }
    if(!near.length)return false;
    active={...hit,mode,nv,near,age:0,amp:0,vel:0,released:false,held:0,drag:0};
    response={mode,age:0,side:cen.x<0?-1:1};
    const part=e.o.userData.norniumPart||({Hair:'hair',Face:'face',Eye:'eye',Inner:'inner',Shell:'shell'}[e.name]||'body');
    lastHit={mode,part,material:e.name,expression:info.label,point:hit.point.toArray(),vertexCount:near.length};
    onHit?.({...lastHit});return true
  }
  function mark(r,i){r.dirty.add(i);r.changed=true;r.lo=Math.min(r.lo,i);r.hi=Math.max(r.hi,i)}
  function restore(){
    for(const r of byPos.values()){
      r.lo=Infinity;r.hi=-1;r.changed=false;
      for(const i of r.dirty){const j=i*3;r.p.array.set(r.base.subarray(j,j+3),j);r.n.array.set(r.norm.subarray(j,j+3),j);r.lo=Math.min(r.lo,i);r.hi=Math.max(r.hi,i);r.changed=true}
      r.dirty.clear()
    }
  }
  function flush(){
    for(const r of byPos.values())if(r.changed){
      for(const attr of [r.p,r.n]){attr.clearUpdateRanges();attr.addUpdateRange(3*r.lo,3*(r.hi-r.lo+1));attr.needsUpdate=true}
    }
  }
  function face(dt){
    if(!response)return;
    response.age+=dt;const {age:t,mode:m,side}=response;
    const life=m==='pinch'?1.15:m==='poke'?.88:.72;
    if(t>=life){response=null;return}
    const env=Math.min(1,t/.09)**.75*(1-Math.max(0,(t-life*.46)/(life*.54)))**1.5;
    const blink=Math.exp(-(((t-.135)/.083)**2));
    for(const r of byPos.values())for(const f of r.expr){
      const {i,x,y,ax,lid,brow,mouth,cheek}=f,sg=x<0?-1:1;
      let dy=0,dx=0,dz=0;const ey=y-1.4944;
      if(m==='tap'){
        dy+=-ey*.89*lid*blink+mouth*(ax/.021)*.005*env;dx=sg*mouth*.0019*env;dz=.0012*cheek*env;
      }else if(m==='poke'){
        dy+=(ey*.38*lid+.0065*brow-.0035*cheek+Math.tanh((y-1.444)/.0023)*.0038*mouth)*env;
        dx=-sg*.0026*mouth*env;
      }else{
        const near=sg===side?1:.27;dy+=(-ey*.82*lid*near-.0037*brow*near+.0038*cheek*near+sg*side*.003*mouth)*env;
        dx=side*.0036*mouth*env;dz=.0022*cheek*near*env;
      }
      const j=3*i;r.p.array[j]+=dx;r.p.array[j+1]+=dy;r.p.array[j+2]+=dz;mark(r,i);
    }
  }
  function probe(a){
    root.visible=true;
    const [va,vb,vc]=a.tri.map((v,j)=>a.e.o.getVertexPosition(v,tmp[j]).applyMatrix4(a.e.o.matrixWorld));
    const b=a.bary,p=tmp[3].set(0,0,0).addScaledVector(va,b.x).addScaledVector(vb,b.y).addScaledVector(vc,b.z);
    const n=T.Triangle.getNormal(va,vb,vc,tmp[4]).multiplyScalar(a.side),right=tmp[5].setFromMatrixColumn(camera.matrixWorld,0);right.addScaledVector(n,-right.dot(n)).normalize();
    const pinch=a.mode==='pinch';pads[1].visible=pinch;
    for(let i=0;i<(pinch?2:1);i++){
      const sign=i?-1:1,o=pads[i];o.position.copy(p).addScaledVector(right,pinch?sign*(.028-.013*Math.min(1,a.amp)):0);
      o.quaternion.setFromUnitVectors(up,tmp[6].copy(n).addScaledVector(right,sign*(pinch?.57:.36)).normalize());
      o.scale.setScalar(Math.min(1,a.age*25)*(!a.released?1:Math.max(0,1-a.held*6)))
    }
  }
  function testFace(amount){
    if(!amount)return;
    for(const r of byPos.values())for(const {i,x,y,lid,brow,mouth} of r.expr){
      // Relax the upper lids; lift and tuck the lower lip slightly on one side.
      const lower=mouth*Math.exp(-((y-1.441)**2)/.000038-((x-.006)**2)/.00027);
      const j=3*i;r.p.array[j+1]+=-(.55*(y-1.491)*lid)*(amount<=1?amount:1+.65*(amount-1))+amount*(-.0016*brow+.0040*lower);
      r.p.array[j+2]-=amount*.0034*lower;mark(r,i)
    }
  }
  function update(dt,benchExpression=0){
    if(disposed)return;dt=Math.min(.05,Math.max(0,dt));restore();testFace(benchExpression);face(dt);
    if(active){
      const a=active;const cfg=config[a.mode];a.age+=dt;
      if(a.released)a.held+=dt;
      if(a.mode==='tap'&&a.age>.105&&!a.released){a.released=true;a.held=0}
      if(!shown(a.e.o))active=null;
      else{
        // Brief clicks still show the incoming press; on release the underdamped pad overshoots and settles.
        const target=(a.age<.10||!a.released)?1:0,w=a.mode==='tap'?24:19;
        for(let t=dt;t>1e-8;t-=1/180){const h=Math.min(1/180,t);a.vel+=((target-a.amp)*w*w-2*.49*w*a.vel)*h;a.amp+=a.vel*h}
        const r=a.e.rec,nv=a.nv,depth=cfg.depth*a.amp*(1+(a.mode==='pinch'?a.drag:0));
        for(const u of a.near){
          const i=u.i,j=3*i,wgt=u.weight,h=wgt*depth,shrink=a.mode==='pinch'?-wgt*.63*a.amp:0;
          r.p.array[j]+=nv.x*h+u.t.x*shrink;r.p.array[j+1]+=nv.y*h+u.t.y*shrink;r.p.array[j+2]+=nv.z*h+u.t.z*shrink;
          tmp[7].fromArray(r.norm,j).addScaledVector(u.t,-depth*u.gradient*a.side).normalize().toArray(r.n.array,j);mark(r,i)
        }
        probe(a);
        if(a.released&&a.held>.75)active=null
      }
    }
    if(!active)root.visible=false;flush()
  }
  function down(ev){
    if(!mode||pointer!==null||ev.button!==0||ev.isPrimary===false)return;
    const hit=rayPick(ev.clientX,ev.clientY);if(!hit||!start(hit))return;
    pointer=ev.pointerId;savedOrbit=orbit.enabled;orbit.enabled=false;canvas.setPointerCapture?.(pointer);active.startY=ev.clientY;ev.preventDefault();ev.stopImmediatePropagation()
  }
  function move(ev){if(pointer!==ev.pointerId)return;if(active&&active.mode==='pinch')active.drag=T.MathUtils.clamp((active.startY-ev.clientY)/100,0,.7);ev.preventDefault();ev.stopImmediatePropagation()}
  function upEvent(ev){if(pointer!==ev.pointerId)return;if(active&&!active.released){active.released=true;active.held=0}releasePointer();ev.preventDefault();ev.stopImmediatePropagation()}
  function releasePointer(){if(pointer!==null){const id=pointer;pointer=null;orbit.enabled=savedOrbit;if(canvas.hasPointerCapture?.(id))canvas.releasePointerCapture(id)}}
  const listeners=[['pointerdown',down],['pointermove',move],['pointerup',upEvent],['pointercancel',upEvent],['lostpointercapture',upEvent]];
  for(const [n,f] of listeners)canvas.addEventListener(n,f,true);
  function reset(){releasePointer();active=null;response=null;root.visible=false;restore();flush();lastHit=null}
  return {setMode(v){if(v!==null&&!config[v])return;reset();mode=v},addMesh:registerMesh,update,reset,get mode(){return mode},get lastHit(){return lastHit},dispose(){reset();disposed=true;for(const [n,f] of listeners)canvas.removeEventListener(n,f,true);root.removeFromParent();root.traverse(o=>o.geometry?.dispose());for(const m of decormats)m.dispose()}}
}

