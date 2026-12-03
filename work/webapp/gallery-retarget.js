/* Input: COCO-17 normalized image points [x,y,confidence], in anatomical L/R order.
   The caller restores bind transforms before each invocation. All rotations preserve
   bone lengths; this is a static image reconstruction, not measured motion capture. */
export function retarget(T,model,points,category='',name=''){
  const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z),Q=()=>new T.Quaternion(),M=()=>new T.Matrix4();
  const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),unit=(v,f)=>v.lengthSq()>1e-7?v.normalize():f.clone();
  const front=points?.front, side=points?.side,desc=String(category)+' '+String(name);
  const lying=/躺|仰卧|侧卧|俯卧|卧姿|趴卧|平卧/.test(desc),kneel=/跪|膝行/.test(desc),sit=/坐|座椅|盘腿/.test(desc);
  const squat=/蹲|下腰|屈膝/.test(desc),topOnly=/半身|胸像|脸部特写|肖像特写/.test(desc);
  const valid=(s,i)=>Array.isArray(s?.[i])&&s[i].length>=2&&Number.isFinite(s[i][0])&&Number.isFinite(s[i][1])&&s[i][0]>=-.025&&s[i][0]<=1.025&&s[i][1]>=-.025&&s[i][1]<=1.025&&(s[i][2]??1)>=.28;
  const obs=Array.from({length:17},(_,i)=>i).filter(i=>valid(front,i));
  if(obs.length<3||![5,6,11,12].some(i=>valid(front,i)))return {ok:false,bones:0,observed:obs.length,reason:'too-few-body-points'};
  const bones=new Map();model.traverse(o=>{if(o.isBone&&!bones.has(o.name))bones.set(o.name,o)});
  const get=n=>bones.get(n),P=n=>get(n).getWorldPosition(V()),WR=n=>get(n).getWorldQuaternion(Q());
  if(!get('pelvis')||!get('head')||!get('foot_l'))return {ok:false,bones:0,reason:'incompatible-rig'};
  model.updateWorldMatrix(true,true);
  const modelQ=model.getWorldQuaternion(Q()),localDir=v=>v.clone().applyQuaternion(modelQ.clone().invert()),worldDir=v=>v.clone().applyQuaternion(modelQ);
  const aspectSide=clamp(+points.sideAspect||1,.35,3),aspectFront=clamp(+points.frontAspect||1,.35,3);
  const N=(s,i,asp)=>valid(s,i)?V(s[i][0]*asp,-s[i][1],0):null;
  const frontP=Array.from({length:17},(_,i)=>N(front,i,aspectFront)),sideP=Array.from({length:17},(_,i)=>N(side,i,aspectSide));
  const mid=(a,b)=>a&&b?a.clone().lerp(b,.5):a?.clone()||b?.clone()||null;
  const span=(p,a,b)=>p[a]&&p[b]?p[b].clone().sub(p[a]):null;
  const median=v=>v.sort((a,b)=>a-b)[Math.floor(v.length*.5)];
  // Meter scale per orthographic view, estimated from the least-foreshortened reliable body segments.
  const chains=[[5,7,.28],[6,8,.28],[7,9,.25],[8,10,.25],[11,13,.42],[12,14,.42],[13,15,.415],[14,16,.415],[5,6,.34],[11,12,.235],[3,4,.145]];
  function imageScale(p){
    const values=chains.map(([a,b,l])=>span(p,a,b)?.length()/l).filter(v=>v>.025);
    const sh=mid(p[5],p[6]),hp=mid(p[11],p[12]);if(sh&&hp)values.push(sh.distanceTo(hp)/.48);
    values.sort((a,b)=>a-b);return clamp(values[Math.floor(values.length*.7)]||.58,.045,5);
  }
  const fs=imageScale(frontP),ss=imageScale(sideP);
  const midId={17:[5,6],18:[11,12],19:[1,2],20:[3,4]};
  for(const [idx,[a,b]] of Object.entries(midId)){frontP[idx]=mid(frontP[a],frontP[b]);sideP[idx]=mid(sideP[a],sideP[b]);}
  const width=span(frontP,6,5);const frontFaceSign=(width&&Math.abs(width.x)>.075*fs)?Math.sign(width.x):1;
  // Check both side-view joint associations using independent vertical segment changes.
  const swap=[0,2,1,4,3,6,5,8,7,10,9,12,11,14,13,16,15,17,18,19,20];
  function correspondence(sw){
    const errors=[];for(const [a,b,l] of chains.slice(0,8)){
      const f=span(frontP,a,b),s=span(sideP,sw?swap[a]:a,sw?swap[b]:b);
      if(f&&s)errors.push(Math.abs(f.y/fs-s.y/ss)/l);
    }return errors.length>=3?median(errors):null;
  }
  let direct=correspondence(false),flipped=correspondence(true),swapSide=direct!==null&&flipped!==null&&flipped+.18<direct;
  let sideUse=sideP.filter(Boolean).length>=6&&((swapSide?flipped:direct)??.25)<.78;
  const S=swapSide?swap.map(i=>sideP[i]):sideP;
  const fromDepth=i=>{
    const ds=points?.frontDepth;
    if(Number.isInteger(i)&&i<17&&typeof ds?.[i]==='number'&&Number.isFinite(ds[i]))return ds[i];
    if(midId[i]){const v=midId[i].map(j=>fromDepth(j)).filter(x=>x!==null);if(v.length)return v.reduce((a,b)=>a+b,0)/v.length;}
    return null;
  };
  let sideSign=points.sideSign===1||points.sideSign===-1?points.sideSign:0;
  if(!sideSign&&sideUse){
    const votes=[];for(const [a,b] of chains){
      const d0=fromDepth(a),d1=fromDepth(b),u=span(S,a,b);
      if(d0!==null&&d1!==null&&u&&Math.abs(d1-d0)>.055&&Math.abs(u.x)>.045*ss)votes.push(Math.sign((d1-d0)*u.x));
    }
    if(votes.length>=3&&Math.abs(votes.reduce((a,b)=>a+b,0))>votes.length*.4)sideSign=Math.sign(votes.reduce((a,b)=>a+b,0));
    else {const ref=S[20]||S[17];sideSign=ref&&S[0]&&Math.abs(S[0].x-ref.x)>.025*ss?Math.sign(S[0].x-ref.x)*frontFaceSign:1;}
  }
  // Only fill the missing viewing axis from depth constraints; do not override observed image flexion.
  function segment(a,b,length,hint,fallback){
    const f=span(frontP,a,b),sd=sideUse?span(S,a,b):null;
    if(!f&&!sd)return fallback.clone();
    const x=f?f.x/fs:fallback.x*length,y=f?f.y/fs:sd.y/ss;
    const z0=fromDepth(a),z1=fromDepth(b);
    let sign=hint;
    if(z0!==null&&z1!==null&&Math.abs(z1-z0)>.045)sign=Math.sign(z1-z0);
    const missing=Math.sqrt(Math.max(0,length*length-x*x-y*y));
    let z=sign*missing;
    if(sd){
      const dv=Math.abs(y-sd.y/ss)/length;const mix=!f ? 1:clamp(1-(dv-.25)*.9,.28,1);
      z=z*(1-mix)+sd.x/ss*sideSign*mix;
    }
    return unit(V(x,y,z),fallback);
  }
  const touched=new Set();
  function applyWorld(n,q){
    const b=get(n);if(!b)return;b.quaternion.copy(b.parent.getWorldQuaternion(Q()).invert().multiply(q)).normalize();
    b.updateWorldMatrix(false,true);touched.add(n);
  }
  function plane(x,up){
    const y=unit(up.clone(),V(0,1,0)),u=x.clone().addScaledVector(y,-x.dot(y));
    if(u.lengthSq()<.0005){const tmp=Math.abs(y.x)<.85?V(1,0,0):V(0,0,1);u.copy(tmp).addScaledVector(y,-tmp.dot(y));}
    u.normalize();return Q().setFromRotationMatrix(M().makeBasis(u,y,V().crossVectors(u,y).normalize()));
  }
  function align(n,child,dir){
    if(!get(n)||!get(child))return;
    const cur=unit(P(child).sub(P(n)),V(0,1,0));
    applyWorld(n,Q().setFromUnitVectors(cur,worldDir(dir).normalize()).multiply(WR(n)));
  }
  const right=V(1,0,0),up=V(0,1,0);
  const hp=frontP[18],sh=frontP[17],twoHips=frontP[11]&&frontP[12],twoShoulders=frontP[5]&&frontP[6];
  function across(a,b,width,fallback){
    const f=span(frontP,a,b),s=sideUse?span(S,a,b):null;
    if(!f&&!s)return fallback.clone();const x=f?f.x/fs:fallback.x*width,y=f?f.y/fs:s.y/ss;
    const d0=fromDepth(a),d1=fromDepth(b);
    let depth=s?s.x/ss*sideSign:0;
    if(!s&&d0!==null&&d1!==null&&Math.abs(d1-d0)>.045)depth=Math.sign(d1-d0)*Math.sqrt(Math.max(0,width*width-x*x-y*y));
    // Side profiles need a lateral axis even if their left/right anchors project to the same pixel.
    if(Math.hypot(x,y,depth)<.22*width)depth=(Math.sign(d1!==null&&d0!==null?d1-d0:0)||1)*width*.85;
    return unit(V(x,y,depth),fallback);
  }
  const shoulderSide=across(6,5,.34,right),hipSide=twoHips?across(12,11,.235,shoulderSide):shoulderSide.clone();
  // A torso with one hidden hip/shoulder has a biased midpoint; prefer a complete same-side torso segment.
  let torso=up.clone();
  if(sh&&hp){
    const a=(!twoHips||!twoShoulders)&&frontP[5]&&frontP[11]?11:(!twoHips||!twoShoulders)&&frontP[6]&&frontP[12]?12:18;
    const b=a===11?5:a===12?6:17;
    torso=segment(a,b,.48,(kneel||squat?1:.45)*frontFaceSign,up);
  }else if(twoShoulders){torso=unit(V(-shoulderSide.y*frontFaceSign,Math.max(.30,Math.abs(shoulderSide.x)),.035),up);}
  const midWorld=(a,b)=>P(a).lerp(P(b),.5);
  const srcUp=midWorld('upperarm_l','upperarm_r').sub(midWorld('thigh_l','thigh_r')).normalize();
  const srcAcross=P('upperarm_l').sub(P('upperarm_r')).normalize();
  const restTorso=plane(srcAcross,srcUp),hipsOld=WR('pelvis'),shoeQ={l:WR('foot_l'),r:WR('foot_r')};
  const pelvisOrient=plane(worldDir(hipSide),worldDir(torso)).multiply(restTorso.clone().invert());
  applyWorld('pelvis',pelvisOrient.clone().multiply(hipsOld));
  const shoulderOrient=plane(worldDir(shoulderSide),worldDir(torso));
  const current=plane(P('upperarm_l').sub(P('upperarm_r')),midWorld('upperarm_l','upperarm_r').sub(midWorld('thigh_l','thigh_r')));
  const spinal=Q().slerp(shoulderOrient.clone().multiply(current.invert()),.78);
  applyWorld('spine_03',spinal.multiply(WR('spine_03')));
  const left=shoulderSide,face=unit(V().crossVectors(shoulderSide,torso),V(0,0,frontFaceSign));
  for(const [side,s,si,ei,wi,hi,ki,ai] of [['l',1,5,7,9,11,13,15],['r',-1,6,8,10,12,14,16]]){
    const fallback=(x,y,z)=>unit(left.clone().multiplyScalar(x).addScaledVector(torso,y).addScaledVector(face,z),V(0,-1,0));
    function pair(name,elbow,hand,first,second){
      align(name,elbow,first);
      const axis=worldDir(first),bend=P(hand).sub(P(elbow)).normalize(),want=worldDir(second);
      bend.addScaledVector(axis,-axis.dot(bend));want.addScaledVector(axis,-axis.dot(want));
      if(bend.length()>.035&&want.length()>.20){bend.normalize();want.normalize();
        const angle=Math.atan2(axis.dot(V().crossVectors(bend,want)),bend.dot(want));
        applyWorld(name,Q().setFromAxisAngle(axis,clamp(angle,-1.70,1.70)).multiply(WR(name)));}
      align(elbow,hand,second);
    }
    const upper=segment(si,ei,.28,-.55*frontFaceSign,fallback(s*.18,-.98,-.04)),fore=segment(ei,wi,.25,.9*frontFaceSign,fallback(s*.02,-.86,.32));
    pair('upperarm_'+side,'lowerarm_'+side,'hand_'+side,upper,fore);
    const upright=!lying,standDown=V(0,-1,0);
    const defaultThigh=lying?fallback(s*.05,-1,0):sit||kneel||squat?fallback(s*.12,-.27,.93):unit(V(s*.045,-1,.028),standDown);
    const defaultShin=lying?fallback(0,-1,0):kneel?fallback(s*.03,-.08,-1):squat?fallback(0,-.60,-.78):unit(V(0,-1,-.04),standDown);
    const thigh=topOnly?defaultThigh:segment(hi,ki,.42,.97*frontFaceSign,defaultThigh);
    const shin=topOnly?defaultShin:segment(ki,ai,.415,-.91*frontFaceSign,defaultShin);
    pair('thigh_'+side,'calf_'+side,'foot_'+side,thigh,shin);
    if(upright&&!kneel){
      const horizontalFace=V(face.x,0,face.z);if(horizontalFace.lengthSq()>.02){
        const yaw=Math.atan2(horizontalFace.x,horizontalFace.z);
        applyWorld('foot_'+side,modelQ.clone().multiply(Q().setFromAxisAngle(up,yaw)).multiply(modelQ.clone().invert()).multiply(shoeQ[side]));
      }
    }
  }
  if(sh&&(frontP[19]||frontP[20]||frontP[0])){
    const top=frontP[19]?19:frontP[20]?20:0;
    const direction=segment(17,top,.235,.18*frontFaceSign,torso);
    align('neck_01','head',unit(torso.clone().lerp(direction,.55),torso));
    const eyeAxis=frontP[1]&&frontP[2]?across(2,1,.065,shoulderSide):frontP[3]&&frontP[4]?across(4,3,.145,shoulderSide):shoulderSide;
    const target=plane(worldDir(eyeAxis),worldDir(direction)),source=plane(worldDir(shoulderSide),worldDir(torso));
    const hd=Q().slerp(target.multiply(source.invert()),.65);
    applyWorld('head',hd.multiply(WR('head')));
  }
  // Foot-to-floor distance on this robot is ~20cm (pointed boot); human image heels
  // are much shorter. Solve support contacts without shortening its thighs/shins.
  function solveIK(a,b,c,end,pole){
    const origin=P(a),v=end.clone().sub(origin);if(v.lengthSq()<.00001)return;
    const la=P(b).distanceTo(origin),lb=P(c).distanceTo(P(b)),dist=clamp(v.length(),Math.abs(la-lb)+.0001,la+lb-.0001);v.normalize();
    const bend=pole.clone().sub(origin);bend.addScaledVector(v,-bend.dot(v));
    if(bend.lengthSq()<1e-5)bend.copy(worldDir(face)).addScaledVector(v,-worldDir(face).dot(v));
    unit(bend,V(0,0,1));
    const along=(la*la-lb*lb+dist*dist)/(2*dist),joint=origin.clone().addScaledVector(v,along).addScaledVector(bend,Math.sqrt(Math.max(0,la*la-along*along)));
    align(a,b,localDir(joint.clone().sub(origin).normalize()));
    align(b,c,localDir(origin.addScaledVector(v,dist).sub(P(b)).normalize()));
  }
  let groundedKnee=null;
  if(!topOnly&&/(单膝|单腿跪|一膝|一腿跪)/.test(desc)){
    const lowerSide=(frontP[13]&&frontP[14])?(frontP[13].y<frontP[14].y?'l':'r'):(P('calf_l').y<P('calf_r').y?'l':'r');
    groundedKnee=lowerSide;const stand=lowerSide==='l'?'r':'l',k=P('calf_'+lowerSide);
    const f=P('foot_'+stand),keep=WR('foot_'+stand),target=f.clone();
    target.y=k.y+.161;solveIK('thigh_'+stand,'calf_'+stand,'foot_'+stand,target,P('calf_'+stand));applyWorld('foot_'+stand,keep);
  }else if(!topOnly&&squat&&!kneel){
    const hips=midWorld('thigh_l','thigh_r'),depth=/半蹲|微蹲|略蹲/.test(desc)?.37:.254;
    for(const side of ['l','r']){
      const ankle=P('foot_'+side),keep=WR('foot_'+side),goal=ankle.clone();
      goal.y=hips.y-depth;solveIK('thigh_'+side,'calf_'+side,'foot_'+side,goal,P('calf_'+side));applyWorld('foot_'+side,keep);
    }
  }
  if(!topOnly&&/扶膝|按膝|手撑膝|手搭膝/.test(desc)&&(squat||kneel)){
    for(const side of ['l','r']){
      const contact=groundedKnee?(groundedKnee==='l'?'r':'l'):side,goal=P('calf_'+contact);
      goal.y+=.054;goal.addScaledVector(worldDir(face),.025);if(groundedKnee)goal.addScaledVector(worldDir(left),side==='l'?.038:-.038);
      solveIK('upperarm_'+side,'lowerarm_'+side,'hand_'+side,goal,P('lowerarm_'+side));
    }
  }
  // A top-down illustration of a reclining body is indistinguishable from standing in XY alone.
  // Match the physical contact implied by its named reclining pose without changing its limb articulation.
  if(lying&&Math.abs(torso.y)>.56){
    const axis=/侧卧|侧躺/.test(desc)?V(0,0,1):V(1,0,0);
    const rad=Math.asin(clamp((torso.y-.10),0,1))*(/仰卧|仰躺|平躺|平卧/.test(desc)?-1:1);
    applyWorld('pelvis',Q().setFromAxisAngle(worldDir(axis),rad).multiply(WR('pelvis')));
  }
  // Exact support height from skinned body vertices, not foot bones (knees/forearms can be lowest).
  model.updateWorldMatrix(true,true);
  let floor=Infinity;const seen=new Set(),tmp=M(),bas=M(),boneMatrix=M();
  model.traverse(o=>{
    if(!o.isSkinnedMesh||!o.skeleton.bones.some(b=>b.name==='pelvis'||b.name==='10101_face'))return;
    const g=o.geometry,p=g.attributes.position,idx=g.attributes.skinIndex,wt=g.attributes.skinWeight;if(!p||!idx||!wt||seen.has(p))return;seen.add(p);
    const rows=[];bas.multiplyMatrices(o.matrixWorld,o.bindMatrixInverse);
    for(let i=0;i<o.skeleton.bones.length;i++){
      tmp.copy(bas).multiply(boneMatrix.multiplyMatrices(o.skeleton.bones[i].matrixWorld,o.skeleton.boneInverses[i])).multiply(o.bindMatrix);
      const e=tmp.elements;rows.push([e[1],e[5],e[9],e[13]]);
    }
    const axes=['getX','getY','getZ','getW'];
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),y=p.getY(i),z=p.getZ(i);let v=0;
      for(let a=0;a<4;a++){const w=wt[axes[a]](i);if(w){const row=rows[idx[axes[a]](i)];v+=w*(row[0]*x+row[1]*y+row[2]*z+row[3]);}}
      if(v<floor)floor=v;
    }
  });
  if(!Number.isFinite(floor))floor=Math.min(P('ball_l').y,P('ball_r').y)-.060;
  const groundY=-.052,root=get('root'),offset=groundY-floor;
  if(root){const dest=P('root');dest.y+=offset;root.position.copy(root.parent.worldToLocal(dest));root.updateWorldMatrix(false,true);touched.add('root');}
  return {ok:true,bones:touched.size,observed:obs.length,sideUsed:!!sideUse,sideSign:sideUse?sideSign:0,depthUsed:obs.some(i=>fromDepth(i)!==null),groundY,offset,source:sideUse?'paired':'front',partial:topOnly||obs.filter(i=>i>=13).length<2};
}
