/* Baked garment islands and clipped continuous panels define the detachable regions.
   Rigid detached assemblies keep snapshots, including their children's mating poses. */
export function prepareLimbs(T, model) {
  const R=[], byKey=new Map(), keyOf=(side,seg)=>side+seg;
  for(const [side,suffix,sign] of [['left','l',1],['right','r',-1]]) {
    for(const [seg,bone,parent,x,y] of [
      ['UpperArm','upperarm',null,.67,1.42],['Forearm','lowerarm','UpperArm',.73,1.10],['Hand','hand','Forearm',.84,.82],
      ['Thigh','thigh',null,.51,.90],['Shin','calf','Thigh',.53,.53],['Foot','foot','Shin',.63,.17]]) {
      const key=keyOf(side,seg),rec={key,name:bone+'_'+suffix,parent:parent?byKey.get(keyOf(side,parent)):null,
        idx:R.length,skins:[],joint:null,packet:null,want:false,t:0,dock:new T.Vector3(sign*x,y,.15)};
      R.push(rec);byKey.set(key,rec);
    }
  }
  const xyz=['getX','getY','getZ','getW'],counts=Object.fromEntries(R.map(r=>[r.key,0]));
  const region=(r,p)=>{for(let a=r;a;a=a.parent)if(a===p)return true;return false;};
  const host=r=>{for(let a=r;a;a=a.parent)if(a.packet)return a;return null;};
  const makeBin=(g,list)=>{
    const out=new T.BufferGeometry();out.userData={...g.userData};for(const [k,v] of Object.entries(g.attributes))out.setAttribute(k,v);
    out.morphAttributes=g.morphAttributes;out.morphTargetsRelative=g.morphTargetsRelative;const ids=[];
    for(const t of list) {
      const grp=g.groups.find(o=>t>=o.start && t<o.start+o.count);if(grp){
        const last=out.groups[out.groups.length-1];if(last&&last.materialIndex===grp.materialIndex)last.count+=3;else out.addGroup(ids.length,3,grp.materialIndex);
      }
      for(let k=0;k<3;k++)ids.push(g.index?g.index.getX(t+k):t+k);
    }
    out.setIndex(ids);return out;
  };
  const originals=[];model.traverse(o=>{if(o.isSkinnedMesh)originals.push(o);});
  let partitionedTriangles=0,retainedTriangles=0;
  const N=R.length, torso=N;
  function partitionMesh(mesh){
    const created=[];
    if(!mesh?.isSkinnedMesh)return created;
    const g=mesh.geometry,si=g.attributes.skinIndex,sw=g.attributes.skinWeight;if(!si||!sw)return [mesh];
    const bones=mesh.skeleton.bones,joints=R.map(r=>bones.find(b=>b.name.toLowerCase().replace(/^.*[:|]/,'')===r.name));
    if(!joints.some(Boolean))return [mesh];
    const n=g.index.count,bins=Array.from({length:N+1},()=>[]),seams=g.userData.seamCounts;
    if(seams?.length!==N+1||seams.reduce((a,b)=>a+b,0)*3!==n)throw Error('拆装网格缺少接缝数据：'+mesh.name);
    let t=0;for(let i=0;i<seams.length;i++)for(let j=0;j<seams[i];j++,t+=3)bins[i].push(t);
    if(bins[torso].length===n/3)return [mesh];partitionedTriangles+=n/3;retainedTriangles+=bins[torso].length;
    for(const r of R){if(!bins[r.idx].length)continue;
      const sub=mesh.clone(false);sub.geometry=makeBin(g,bins[r.idx]);sub.name=mesh.name+' / '+r.key;sub.userData.norniumPart=r.key;
      mesh.parent.add(sub);sub.frustumCulled=false;r.skins.push(sub);r.joint=joints[r.idx];counts[r.key]+=bins[r.idx].length;
      created.push({r,sub});
    }
    mesh.geometry=makeBin(g,bins[torso]);mesh.frustumCulled=false;
    return {all:[mesh,...created.map(c=>c.sub)],created};
  }
  for(const mesh of originals)partitionMesh(mesh);
  const unit=new T.Vector3(1,1,1),invModel=new T.Matrix4();
  // freeze a posed indexed mesh in the coordinate system of its assembly.
  function snapshot(mesh,frameInverse) {
    const src=mesh.geometry,old=[],map=new Map(),ids=[];
    for(let i=0;i<src.index.count;i++){const v=src.index.getX(i);if(!map.has(v)){map.set(v,old.length);old.push(v);}ids.push(map.get(v));}
    const g=new T.BufferGeometry(),verts=new Float32Array(3*old.length),p=new T.Vector3(),m=new T.Matrix4().multiplyMatrices(frameInverse,mesh.matrixWorld);
    for(let j=0;j<old.length;j++)mesh.getVertexPosition(old[j],p).applyMatrix4(m).toArray(verts,j*3);
    g.setAttribute('position',new T.BufferAttribute(verts,3));g.setIndex(ids);
    for(const [name,a] of Object.entries(src.attributes))if(name.startsWith('uv')||name==='color'){
      const values=new Float32Array(old.length*a.itemSize);
      for(let j=0;j<old.length;j++)for(let k=0;k<a.itemSize;k++)values[j*a.itemSize+k]=a[xyz[k]](old[j]);
      g.setAttribute(name,new T.BufferAttribute(values,a.itemSize));
    }
    for(const v of src.groups)g.addGroup(v.start,v.count,v.materialIndex);
    g.computeVertexNormals();g.computeBoundingSphere();return g;
  }
  function origin(r,source) {
    // Returned matrices are model-local and contain no scaling.
    let m;
    if(source){const pk=source.packet;m=new T.Matrix4().multiplyMatrices(invModel,pk.node.matrixWorld).multiply(pk.frames.get(r.key))}
    else m=new T.Matrix4().multiplyMatrices(invModel,r.joint.matrixWorld);
    const q=new T.Quaternion(),p=new T.Vector3();m.decompose(p,q,new T.Vector3());return m.compose(p,q,unit);
  }
  const vec=new T.Vector3(),rot=new T.Quaternion(),discard=new T.Vector3();
  function locate(node,matrix){matrix.decompose(node.position,node.quaternion,discard);node.updateWorldMatrix(true,false);}
  function snapshotInto(holder,src,worldInverse,key){
    const geom=src.isSkinnedMesh?snapshot(src,worldInverse):src.geometry.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(worldInverse,src.matrixWorld));
    const m=new T.Mesh(geom,src.material);m.name='Detached '+key;m.userData.detachedPart=key;m.castShadow=src.castShadow;m.receiveShadow=src.receiveShadow;holder.add(m);
  }
  function capture(r){
    const parentHost=host(r.parent),anchor=origin(r,parentHost),localInv=anchor.clone().invert();
    const node=new T.Group();node.name='Dock '+r.key;node.userData.detachedPart=r.key;model.add(node);locate(node,anchor);
    const packet={node,members:new Map(),frames:new Map(),rotation:node.quaternion.clone()};
    const worldInverse=node.matrixWorld.clone().invert();
    for(const sub of R)if(sub.joint&&region(sub,r)){
      const holder=new T.Group();holder.name='Segment '+sub.key;holder.userData.carriedPart=sub.key;node.add(holder);packet.members.set(sub.key,holder);
      packet.frames.set(sub.key,localInv.clone().multiply(origin(sub,parentHost)));
      // When a child is removed from an already docked arm, take its actual parked shape and pose.
      const sources=parentHost?parentHost.packet.members.get(sub.key).children:sub.skins;
      for(const src of sources)snapshotInto(holder,src,worldInverse,sub.key);
    }
    r.packet=packet;r.t=0;
  }
  function showOwners(){
    for(const r of R){const owner=host(r);for(const m of r.skins)m.visible=!owner;
      for(let a=r;a;a=a.parent){const holder=a.packet?.members.get(r.key);if(holder)holder.visible=owner===a;}
    }
  }
  function discardPacket(r){if(!r.packet)return;
    const node=r.packet.node;node.traverse(o=>{if(o.isMesh)o.geometry.dispose()});node.removeFromParent();
    r.packet=null;r.t=0;
  }
  function refresh(){model.updateWorldMatrix(true,true);invModel.copy(model.matrixWorld).invert();}
  function setDetached(key,on){
    const r=byKey.get(key);if(!r?.joint || !counts[key])return false;
    on=Boolean(on);if(on===r.want)return true;refresh();
    if(on&&!r.packet)capture(r);r.want=on;showOwners();return true;
  }
  function update(dt){
    if(!R.some(r=>r.packet))return;refresh();let changed=false;
    // Parents are updated before children: when returning the forearm, its hand follows it.
    for(const r of R)if(r.packet){
      const pk=r.packet,parentHost=host(r.parent);
      r.t=T.MathUtils.clamp(r.t+(r.want?1:-1)*Math.max(0,dt)*3.4,0,1);
      if(!r.want&&!r.t){discardPacket(r);changed=true;continue;}
      const ease=r.t*r.t*(3-2*r.t);origin(r,parentHost).decompose(vec,rot,discard);
      pk.node.position.lerpVectors(vec,r.dock,ease);pk.node.quaternion.copy(rot).slerp(pk.rotation,ease);pk.node.updateWorldMatrix(true,true);
    }
    if(changed)showOwners();
  }
  function addMesh(mesh){
    const res=partitionMesh(mesh);
    if(Array.isArray(res))return res;
    if(res.created.length && R.some(r=>r.packet)){
      refresh();
      const invCache=new Map();
      for(const {r,sub} of res.created){
        const owner=host(r);if(!owner)continue;
        let worldInverse=invCache.get(owner);
        if(!worldInverse){
          worldInverse=new T.Matrix4().multiplyMatrices(model.matrixWorld,origin(owner,host(owner.parent))).invert();
          invCache.set(owner,worldInverse);
        }
        const holder=owner.packet.members.get(r.key);
        if(holder)snapshotInto(holder,sub,worldInverse,r.key);
      }
    }
    showOwners();
    return res.all;
  }
  function getState(key){const r=byKey.get(key);if(!r)return null;if(r.want)return 'detached';for(let a=r.parent;a;a=a.parent)if(a.want)return 'carried';return 'attached';}
  return {setDetached,addMesh,update,counts,getState,isDetached:key=>Boolean(byKey.get(key)?.want),
    reset(){for(const r of R){r.want=false;discardPacket(r);}showOwners();},audit:{partitionedTriangles,retainedTriangles}};
}
