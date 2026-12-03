/* Opposing skinned vertex pairs locate the original abdominal insert, not a fixed scene point. */
export function moduleBench(T,scene,mesh,core){
 const group=new T.Group(),slider=new T.Group(),V=()=>new T.Vector3();group.name='Abdominal calibration port';scene.add(group);group.add(slider);group.visible=false;
 const steel=new T.MeshStandardMaterial({color:0xc8d5da,metalness:.76,roughness:.25}),dark=new T.MeshStandardMaterial({color:0x26313b,metalness:.52,roughness:.35}),led=new T.MeshStandardMaterial({color:0x669ca4,emissive:0x45bccc,emissiveIntensity:.85});core.indicator(led);
 function tube(parent,mat,a,b,h,y,n=28){const m=new T.Mesh(new T.CylinderGeometry(a,b,h,n),mat);m.position.y=y;parent.add(m)}
 tube(group,dark,.015,.011,.011,-.001,12);tube(group,steel,.014,.014,.003,-.007);tube(group,dark,.012,.012,.002,-.009);
 const rose=new T.MeshStandardMaterial({color:0xec83a9,metalness:.24,roughness:.34});
 tube(slider,rose,.008,.010,.004,-.002);
 // Eight shallow annular ribs. The radial slope gives each ridge its own highlight.
 const shaft=new T.CylinderGeometry(.010,.010,.088,32,64),pos=shaft.attributes.position,norm=shaft.attributes.normal;
 const colors=[],valley=new T.Color(0xcf568d),crest=new T.Color(0xffa7c7),c=new T.Color();
 for(let i=0;i<pos.count;i++){
  const x=pos.getX(i),z=pos.getZ(i),angle=(pos.getY(i)/.088+.5)*16*Math.PI,w=(1-Math.cos(angle))*.5;
  const scale=1+.15*w;pos.setXYZ(i,x*scale,pos.getY(i),z*scale);
  if(Math.abs(norm.getY(i))<.5){const slope=.00075*16*Math.PI/.088*Math.sin(angle),n=Math.hypot(1,slope);norm.setXYZ(i,x/.010/n,-slope/n,z/.010/n)}
  c.copy(valley).lerp(crest,w);colors.push(c.r,c.g,c.b)
 }
 shaft.setAttribute('color',new T.Float32BufferAttribute(colors,3));const sleeve=new T.Mesh(shaft,new T.MeshStandardMaterial({vertexColors:true,metalness:.24,roughness:.34}));sleeve.position.y=-.048;slider.add(sleeve);
 tube(slider,dark,.009,.011,.033,-.108,8);tube(slider,led,.010,.010,.0035,-.104);tube(slider,steel,.011,.010,.006,-.127,8);
 const base=V(),axis=V(),tmp=V(),up=new T.Vector3(0,1,0);
 function mid(a,b,out){return mesh.getVertexPosition(a,out).add(mesh.getVertexPosition(b,tmp)).multiplyScalar(.5).applyMatrix4(mesh.matrixWorld)}
 const [loA,loB,hiA,hiB]=mesh.geometry.userData.portAnchors;
 function align(){mid(loA,loB,base);mid(hiA,hiB,axis).sub(base).normalize();group.position.copy(base);group.quaternion.setFromUnitVectors(up,axis)}
 const layers=['spine_01','10102_Chest_L01','10102_Chest_R01'].map(name=>({bone:mesh.skeleton.bones.find(b=>b.name===name),base:V()}));
 const inv=new T.Matrix3();let applied=false,expression=0,frequency=15;
 function before(){if(!applied)return;for(const {bone,base} of layers)bone.position.copy(base);applied=false}
 // One smooth impulse at contact, then a smaller return. Chest suspension trails the torso.
 function pulse(t){return t>0&&t<1?Math.sin(Math.PI*t)**2:0}
 function kick(t){return pulse((t-.64)/.55)-.44*pulse((t-1.19)/.49)+.16*pulse((t-1.68)/.43)}
 // Secondary motion in world space: the support moves first, each suspended module lags and settles.
 const support=mesh.skeleton.bones.find(b=>b.name==='spine_03'),last=V(),anchor=V(),velocity=V(),vLast=V(),accel=V(),drive=V();
 const springs=[{x:V(),v:V(),w:23},{x:V(),v:V(),w:24}];let seeded=false;
 function recoil(dt){
  support.getWorldPosition(anchor);const h=Math.min(.08,Math.max(0,dt));
  if(!seeded||anchor.distanceTo(last)>.20){last.copy(anchor);vLast.set(0,0,0);accel.set(0,0,0);for(const s of springs){s.x.set(0,0,0);s.v.set(0,0,0)}seeded=true}
  if(h>0){velocity.subVectors(anchor,last).divideScalar(h);accel.lerp(drive.subVectors(velocity,vLast).divideScalar(h).clampLength(0,30),1-Math.exp(-17*h));vLast.copy(velocity);last.copy(anchor)}
  for(let i=0;i<layers.length;i++){const {bone,base}=layers[i];base.copy(bone.position);inv.setFromMatrix4(bone.parent.matrixWorld).invert();
   if(i===0)tmp.set(0,active?.014*kick(time):0,0);
   else {const s=springs[i-1];drive.set(-.25*accel.x,-.60*accel.y,-.33*accel.z);
    drive.y+=(active?.035*kick(time-.09):0)*s.w*s.w;
    for(let left=h;left>1e-8;left-=1/180){const d=Math.min(left,1/180);s.v.addScaledVector(drive,d).addScaledVector(s.x,-s.w*s.w*d).multiplyScalar(Math.exp(-2*.33*s.w*d));s.x.addScaledVector(s.v,d).clampLength(0,.052)}
    tmp.copy(s.x)
   }bone.position.add(tmp.applyMatrix3(inv));bone.updateWorldMatrix(false,true)
  }applied=true
 }
 let active=false,time=0,depth=-.048,phase='待机';
 function update(dt){before();if(active)time=(time+dt*frequency/15)%4;recoil(dt);if(!active)return;align();let s;
 if(time<1.35){s=time/1.35;phase='接入'}else if(time<2.15){s=1;phase='检测'}else if(time<3.5){s=1-(time-2.15)/1.35;phase='退出'}else{s=0;phase='待机'}
 s=s*s*(3-2*s);expression=s*s*(1.12+.88*(frequency-8)/112);depth=-.048+.105*s;slider.position.y=depth;group.updateMatrixWorld(true)}
 function set(on){before();active=on;group.visible=on;time=0;expression=0;phase='待机';if(on)update(0)}
 function focus(cam,orbit){align();orbit.target.copy(base).addScaledVector(axis,.033);cam.up.set(0,1,0);cam.position.copy(orbit.target).add(new T.Vector3(.17,.04,.49));orbit.update()}
 return {set,before,update,focus,group,slider,set frequency(v){frequency=v},get frequency(){return frequency},get suspension(){return springs.map(s=>s.x.y)},get expression(){return expression},get active(){return active},get phase(){return phase},get depth(){return depth}};
}
