/* Position-based, world-space spring strands on the authored hair skeleton.
   Only overlay rotations: mixer / pose editor always get their original local transforms back. */
export function createHair(T,model) {
  const V=()=>new T.Vector3(), Q=()=>new T.Quaternion(), byName=new Map(), inverse=new Map();
  model.traverse(o=>{if(o.isBone)byName.set(o.name,o);if(o.isSkinnedMesh)o.skeleton.bones.forEach((b,i)=>inverse.set(b.name,o.skeleton.boneInverses[i]))});
  const head=byName.get('headroot'),chains=[],localDown=V().set(0,-1,0);
  for(const first of head?.children||[]){
    if(!first.isBone)continue;
    const bones=[];for(let b=first;b?.isBone;b=b.children.find(c=>c.isBone))bones.push(b);
    // Extrapolate the terminal tangent from the actual last pair of bind origins.
    const restPoint=b=>V().setFromMatrixPosition(inverse.get(b.name).clone().invert());
    const end=bones.at(-1),prev=bones.at(-2)||head,last=restPoint(end),terminal=last.clone().sub(restPoint(prev)).multiplyScalar(.72).add(last).applyMatrix4(inverse.get(end.name));
    const count=bones.length,vs=n=>Array.from({length:n},V);
    chains.push({bones,long:count>=4,fringe:count===2,terminal,goals:vs(count+1),rootPrev:V(),p:vs(count+1),v:vs(count+1),
      base:bones.map(Q),applied:bones.map(Q),dir:vs(count),len:new Float32Array(count),seeded:false});
  }
  const anchors=(name,bindPosition)=>{
    const bone=byName.get(name);return {bone,point:V().fromArray(bindPosition).applyMatrix4(inverse.get(name)),world:V()};
  };
  // Deliberately conservative inner proxies. They follow the posed bones; hair stays outside
  // the main head, neck, torso and upper arms. This is not strand/triangle self-collision.
  const capsules=[];
  function proxy(n1,p1,n2,p2,r){
    if(inverse.has(n1)&&inverse.has(n2))capsules.push({a:anchors(n1,p1),b:anchors(n2,p2),r,ab:V(),d2:0});
  }
  proxy('head',[0,1.48,.004],'head',[0,1.546,.003],.064);
  proxy('neck_01',[0,1.357,-.005],'head',[0,1.448,-.004],.041);
  proxy('spine_02',[0,1.087,.006],'spine_03',[0,1.295,.008],.083);
  proxy('upperarm_r',[-.086,1.322,-.008],'upperarm_l',[.086,1.322,-.008],.049);
  for(const s of [-1,1]){
    const side=s>0?'l':'r';proxy('upperarm_'+side,[s*.091,1.325,-.004],'lowerarm_'+side,[s*.258,1.209,-.012],.034);
  }
  const old=V(),axis=V(),target=V(),nearest=V(),along=V(),orth=V(),sample=V(),scaleV=V(),gravity=V(),neutral=V();
  const q=Q(),qp=Q(),delta=Q(),bindHead=Q();if(head)inverse.get('headroot').clone().invert().decompose(V(),bindHead,V());
  let enabled=!!chains.length,overlaid=false,collisionCount=0;
  function before(){
    if(!overlaid)return;
    for(const s of chains)for(let j=0;j<s.bones.length;j++){
      const b=s.bones[j];
      // If the user supplied a new quaternion since update, do not erase their edit.
      if(Math.abs(b.quaternion.dot(s.applied[j]))>1-1e-9)b.quaternion.copy(s.base[j]);
    }
    overlaid=false;head?.updateWorldMatrix(true,true)
  }
  function reset(){before();for(const s of chains)s.seeded=false}
  function setEnabled(e){e=!!e&&!!chains.length;if(e!==enabled){reset();enabled=e}}
  function repel(root,dir,len,radius,scale){
    for(const c of capsules)for(const f of [.65,1]){
      const l=len*f;sample.copy(root).addScaledVector(dir,l);
      along.subVectors(sample,c.a.world);const t=T.MathUtils.clamp(along.dot(c.ab)/c.d2,0,1);
      nearest.copy(c.a.world).addScaledVector(c.ab,t);const R=c.r*scale+radius;
      if(nearest.distanceToSquared(sample)>=R*R)continue;
      along.subVectors(nearest,root);const d=along.length();if(d<1e-7)continue;along.divideScalar(d);
      // Closest direction on the segment-length sphere which also clears the capsule.
      const hi=T.MathUtils.clamp((d*d+l*l-R*R)/(2*d*l),-1,1);
      orth.copy(dir).addScaledVector(along,-dir.dot(along));
      if(orth.lengthSq()<1e-9){orth.set(0,0,-1).addScaledVector(along,along.z);if(orth.lengthSq()<1e-9)orth.set(1,0,0)}
      dir.copy(along).multiplyScalar(hi).addScaledVector(orth.normalize(),Math.sqrt(Math.max(0,1-hi*hi))).normalize();collisionCount++;
    }
  }
  function update(dt){
    if(!enabled||!head)return;
    before();head.updateWorldMatrix(true,true);model.getWorldScale(scaleV);
    const scale=Math.max(.001,(Math.abs(scaleV.x)+Math.abs(scaleV.y)+Math.abs(scaleV.z))/3);
    for(const c of capsules){for(const a of [c.a,c.b]){a.bone.updateWorldMatrix(true,false);a.world.copy(a.point).applyMatrix4(a.bone.matrixWorld)}
      c.ab.subVectors(c.b.world,c.a.world);c.d2=Math.max(1e-12,c.ab.lengthSq())}
    // Exported strand shapes are already gravity-settled at bind. Partially compensate
    // their resting sag in head space; world gravity does not rotate with the character.
    head.getWorldQuaternion(q);neutral.copy(localDown).applyQuaternion(q.multiply(delta.copy(bindHead).invert()));
    gravity.set(0,-9.81,0).addScaledVector(neutral,-6.2).multiplyScalar(scale);
    const lag=dt>.16||!Number.isFinite(dt);dt=Number.isFinite(dt)?T.MathUtils.clamp(dt,0,1/15):0;collisionCount=0;
    for(const s of chains){
      const B=s.bones,N=B.length;
      for(let i=0;i<N;i++){s.base[i].copy(B[i].quaternion);s.goals[i].setFromMatrixPosition(B[i].matrixWorld)}
      s.goals[N].copy(s.terminal).applyMatrix4(B[N-1].matrixWorld);
      for(let i=0;i<N;i++){s.dir[i].subVectors(s.goals[i+1],s.goals[i]);s.len[i]=Math.max(1e-6,s.dir[i].length());s.dir[i].divideScalar(s.len[i])}
      if(!s.seeded||s.rootPrev.distanceTo(s.goals[0])>.62*scale||lag){
        for(let i=0;i<=N;i++){s.p[i].copy(s.goals[i]);s.v[i].set(0,0,0)}s.rootPrev.copy(s.goals[0]);s.seeded=true
      }
      const steps=Math.max(1,Math.ceil(dt*150)),h=dt/steps;
      if(h>0)for(let sub=1;sub<=steps;sub++){
        s.p[0].lerpVectors(s.rootPrev,s.goals[0],sub/steps);
        for(let j=0;j<N;j++){
          const len=s.len[j],pos=s.p[j+1],vel=s.v[j+1],parent=s.p[j],depth=j/Math.max(1,N-1);
          old.copy(pos);target.copy(parent).addScaledVector(s.dir[j],len).sub(pos);
          // Short fringe holds its shape; the long back locks can swing past the
          // shoulder or hang toward the head when the character is inverted.
          const k=(s.long?27:s.fringe?115:81)*(1-.38*depth),drag=s.long?4.0:6.4;
          vel.multiplyScalar(Math.exp(-drag*h)).addScaledVector(target,k*h).addScaledVector(gravity,h*(s.long?1:s.fringe?.40:.62));
          pos.addScaledVector(vel,h);axis.subVectors(pos,parent);if(axis.lengthSq()<1e-12)axis.copy(s.dir[j]);else axis.normalize();
          repel(parent,axis,len,(s.long?.009:.0035)*scale,scale);pos.copy(parent).addScaledVector(axis,len);
          vel.subVectors(pos,old).divideScalar(h);vel.clampLength(0,3.5*scale);
        }
      }
      s.rootPrev.copy(s.goals[0]);
      for(let j=0;j<N;j++){
        const b=B[j],child=B[j+1];b.updateWorldMatrix(true,false);b.getWorldQuaternion(q);b.parent.getWorldQuaternion(qp);
        axis.copy(child?child.position:s.terminal).normalize().applyQuaternion(q);
        target.subVectors(s.p[j+1],s.p[j]).normalize();
        delta.setFromUnitVectors(axis,target);b.quaternion.copy(qp.invert().multiply(delta).multiply(q)).normalize();s.applied[j].copy(b.quaternion);
      }
    }
    overlaid=true;head.updateWorldMatrix(true,true)
  }
  return {before,update,reset,setEnabled,dispose:reset,get enabled(){return enabled},get chains(){return chains.length},get bones(){return chains.reduce((a,s)=>a+s.bones.length,0)},get contacts(){return collisionCount}};
}

