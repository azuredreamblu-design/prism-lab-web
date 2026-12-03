/* Self-contained, metre-scale environments. THREE is the same instance as the viewport. */
export function buildEnvironment(THREE, mode) {
  const indoor = mode === 'lab-day' || mode === 'lab-night';
  const night = mode === 'lab-night' || mode === 'field-night';
  const group = new THREE.Group(); group.name = 'environment:' + mode;
  const TAU = Math.PI * 2, v = (x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
  const fg = indoor ? (night ? 0x172237 : 0x8dabb5) : (night ? 0x172944 : 0xaac4d1);
  const background = new THREE.Color(fg), fog = new THREE.Fog(fg, indoor?5.8:13, indoor?21:52);
  const rng = (()=>{let s=night?387:671;return ()=>((s=Math.imul(s,1664525)+1013904223>>>0)/4294967296);})();
  const mx = new THREE.Object3D(), materials=new Map(), batches=new Map();
  const flat = c => {
    const key='b'+c;
    if (!materials.has(key)) materials.set(key,new THREE.MeshBasicMaterial({color:c,side:THREE.DoubleSide}));
    return materials.get(key);
  };
  const surface = (c, metal=0.32, rough=0.66) => {
    const key=[c,metal,rough].join('/');
    if(!materials.has(key)) materials.set(key,new THREE.MeshStandardMaterial({color:c,metalness:metal,roughness:rough,side:THREE.DoubleSide}));
    return materials.get(key);
  };
  const cube=new THREE.BoxGeometry(1,1,1), tube=new THREE.CylinderGeometry(1,1,1,10);
  const disk=new THREE.CylinderGeometry(1,1,1,64);
  const mesh = (geo,material,x=0,y=0,z=0)=>{
    const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);m.receiveShadow=true;group.add(m);return m;
  };
  function stamp(geo,material,pos,scale,rotation=0,quat=null){
    const key=geo.uuid+':'+material.uuid;
    if(!batches.has(key)) batches.set(key,{geo,material,matrices:[]});
    mx.position.copy(pos);mx.scale.copy(scale);mx.rotation.set(0,rotation,0);
    if(quat)mx.quaternion.copy(quat);mx.updateMatrix();batches.get(key).matrices.push(mx.matrix.clone());
  }
  const box=(mat,p,s,r=0)=>stamp(cube,mat,p,s,r);
  const cylinder=(mat,p,r,h)=>stamp(tube,mat,p,v(r,h,r));
  const cap=(mat,p,r,h)=>stamp(disk,mat,p,v(r,h,r));
  const ray=(r,a,y=0)=>v(r*Math.sin(a),y,r*Math.cos(a));
  const beam=(mat,a,b,w,h=w)=>{
    const d=b.clone().sub(a),l=d.length();
    if(l>1e-5) stamp(cube,mat,a.clone().lerp(b,.5),v(w,l,h),0,new THREE.Quaternion().setFromUnitVectors(v(0,1,0),d.normalize()));
  };
  const ring=(ri,ro,y,mat,start=0,len=TAU)=>{
    const o=mesh(new THREE.RingGeometry(ri,ro,96,1,start,len),mat,0,y,0);o.rotation.x=-Math.PI/2;return o;
  };
  const frame=surface(indoor?(night?0x242d3b:0x5d717a):0x526170);
  const steel=surface(night?0x354252:0x8798a0,.58,.48);
  const ink=surface(0x263644), ticks=flat(night?0x8c9da5:0xaebfc1);
  const accent=flat(indoor?(night?0xff9666:0xb3f3fc):(night?0x87c9ed:0xffc06c));
  const hemi=new THREE.HemisphereLight(indoor?(night?0xb6d3fe:0xe8faf7):(night?0x94baf6:0xeaf4ff),night?0x63516e:0xa89f95,night?1.05:1.45);group.add(hemi);
  function sun(col,intensity,x,y,z){
    const l=new THREE.DirectionalLight(col,intensity);l.position.set(x,y,z);group.add(l);return l;
  }
  if(indoor && night){sun(0xff8e64,2.45,-3,2.5,-2);sun(0xa5d6ff,1.95,2,2,3);}
  else if(indoor){sun(0xffedd1,2.35,-2.5,4,2.3);sun(0xadddfe,1.30,2,2,-3);}
  else if(night){sun(0xb5cafa,2.4,-2.9,5,-3);sun(0xedd8c9,1.25,3,1.7,3);}
  else {sun(0xffdda4,3.05,-4.5,4.0,2.2);sun(0xc2e1fe,1.0,2,2.2,-4);}

  // All parts stay in open space around a low, flush registration plate.
  const deck=surface(indoor?(night?0x303744:0x88979d):(night?0x344356:0x869398),.37,.67);
  cap(frame,v(0,-.17,0),2.50,.17); cap(deck,v(0,-.106,0),2.46,.10);
  ring(2.23,2.24,-.054,ink); ring(1.64,1.649,-.053,ticks);
  for(let i=0;i<48;i++){let a=i*TAU/48;box(i%12===0?accent:ticks,ray(2.30,a,-.050),v(i%4===0?.023:.012,.004,i%4===0?.13:.055),a);}
  for(let i=0;i<4;i++)ring(1.69,1.714,-.052,accent,.11+i*Math.PI/2,.25);
  const contact=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    vertexShader:'varying vec2 q;void main(){q=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'varying vec2 q;void main(){float d=dot(q,q);gl_FragColor=vec4(.005,.009,.015,.27*pow(max(0.,1.-d),2.));}'});
  const shadow=mesh(new THREE.PlaneGeometry(1.10,.87),contact,0,-.047,0);shadow.rotation.x=-Math.PI/2;shadow.renderOrder=0;

  // A sky gradient, not a flat backdrop; outdoor sun/moon and horizon are fixed while orbiting.
  const top=new THREE.Color(night?0x0d152f:0x6496ba),horizon=new THREE.Color(night?0x3a4965:0xe4d9c5);
  const skyMaterial=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,
    uniforms:{zen:{value:top},low:{value:horizon},orb:{value:new THREE.Color(night?0xe7eaf7:0xffebbb)},dir:{value:v(-.60,night?.32:.25,-.77).normalize()}},
    vertexShader:'varying vec3 n;void main(){n=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`varying vec3 n;uniform vec3 zen,low,orb,dir;void main(){vec3 d=normalize(n);float t=clamp(d.y*1.55+.11,0.,1.);vec3 col=mix(low,zen,sqrt(t));float m=dot(d,dir);col+=orb*(.12*pow(max(0.,m),90.)+smoothstep(.9989,.99920,m)*.95);gl_FragColor=vec4(col,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`});
  const sky=mesh(new THREE.SphereGeometry(52,40,18),skyMaterial);sky.renderOrder=-10;
  const baseFloor=mesh(new THREE.PlaneGeometry(100,100),surface(indoor?(night?0x252c38:0x697a83):(night?0x253342:0x889790),.09,.9),0,-.266,0);baseFloor.rotation.x=-Math.PI/2;
  if(indoor) {
    const shell=surface(night?0x202733:0x82959e), panel=surface(night?0x394553:0xbac7c9),window=flat(night?0x172944:0xbad6de);
    const n=12,r=7.25,w=2*r*Math.tan(Math.PI/n);
    for(let i=0;i<n;i++){
      const a=i*TAU/n;
      const at=(h,dx=0,dr=0)=>ray(r+dr,a,h).add(v(Math.cos(a)*dx,0,-Math.sin(a)*dx));
      box(shell,at(.19),v(w-.025,.9,.16),a);
      box(panel,at(.77),v(w-.07,.22,.27),a);
      box(shell,at(3.85),v(w,1.02,.30),a);
      box(frame,at(4.42),v(w,.16,.53),a);
      box(frame,at(2.07,-w*.48),v(.22,2.83,.42),a);
      // Window bays alternate with sealed equipment cassettes and deep oblique reveals.
      if(i%3!==1){
        box(window,at(2.16,0,.15),v(w-.23,2.62,.10),a);
        for(let k=0;k<2;k++){const x=(k-.5)*w*.70;beam(steel,at(.87,x-.10,-.14),at(3.43,x+.28,-.14),.072,.105);}
        for(const y of [1.12,2.96])box(frame,at(y,0,-.11),v(w-.10,.045,.072),a);
        box(accent,at(3.53,-.25,-.19),v(w*.64,.054,.04),a);
      }else{
        box(panel,at(2.09),v(w-.15,2.55,.21),a);
        for(let k=0;k<6;k++)box(ink,at(1.44+k*.135,w*.17,-.13),v(w*.35,.041,.10),a);
        box(frame,at(2.68,-.19*w,-.15),v(.79,.35,.06),a);
        box(accent,at(2.70,-.19*w,-.19),v(.54,.04,.05),a);
      }
      beam(frame,at(4.13,-w*.46,-.06),ray(3.0,a,4.67),.16,.19);
      if(i%2===0)beam(accent,ray(6.1,a,4.34),ray(4.6,a,4.52),.05,.04);
    }
    // Floor guide rails steer the eye into the room, away from the avatar silhouette.
    for(let i=0;i<6;i++){let a=i*TAU/6;
      beam(steel,ray(2.51,a,-.249),ray(6.7,a,-.249),.028,.018);
      for(let j=0;j<3;j++)box(i%2?accent:ink,ray(3.35+j*.13,a,-.246),v(.31,.008,.042),a+.36);
    }
  } else {
    // Continuous low-poly ridge layers surround the platform, no billboard seam when orbiting.
    for(let k=0;k<3;k++){
      const pos=[],ix=[],ct=68,rr=11+k*9;
      const phase=rng()*TAU;let heights=[];
      for(let j=0;j<ct;j++){const a=j*TAU/ct;heights.push((.28+.19*Math.sin(3*a+phase)+.15*Math.sin(8*a+2*phase)+rng()*.22)*(1.05+k*.95)+.08);}
      for(let j=0;j<ct;j++){
        const a=j*TAU/ct;
        for(const [dist,y] of [[rr-1.9,-.29],[rr+1.0,heights[j]],[rr+3.8,-.30]])pos.push(dist*Math.sin(a),y,dist*Math.cos(a));
        const u=3*j,b=3*((j+1)%ct);ix.push(u,b,u+1,b,b+1,u+1,u+1,b+1,u+2,b+1,b+2,u+2);
      }
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(ix);g.computeVertexNormals();
      mesh(g,surface((night?[0x37455b,0x4f5e74,0x58667a]:[0x738b87,0x83989c,0x97aab0])[k],0,.96));
    }
    if(night){
      const stars=[];for(let i=0;i<650;i++){const a=rng()*TAU,h=.04+rng()*.95,rr=47*Math.sqrt(1-h*h);stars.push(rr*Math.cos(a),47*h,rr*Math.sin(a));}
      const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(stars,3)); group.add(new THREE.Points(g,new THREE.PointsMaterial({color:0xdee4fa,size:.053,fog:false,depthWrite:false})));
    }
    // Parabolic array dishes built from a lathed profile, complete with receiver and three support struts.
    const dishGeo=new THREE.LatheGeometry(Array.from({length:8},(_,j)=>{const u=j/7;return new THREE.Vector2(u,.36*u*u);}),28);
    const dishmat=surface(night?0x9db2c2:0xced0c6,.52,.52),signal=flat(night?0xfda07b:0xcceaff);
    const dishes=night?[[-5.7,-5.6,1.0],[-7,2,.76],[4,-8,.66],[7,2,.66]]:[[-5.5,-6.5,.76],[6.2,4,.65]];
    dishes.forEach(([x,z,s],i)=>{
      const H=2.25*s,y=-.25;
      cap(steel,v(x,y+.12,z),s*.79,.24);cylinder(frame,v(x,y+H*.47,z),s*.14,H*.94);
      for(let j=0;j<3;j++){const d=ray(s*.66,j*TAU/3);beam(steel,v(x+d.x,y+.22,z+d.z),v(x,y+H*.62,z),s*.09);}
      const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(-.62,i*.69,.26,'YXZ'));
      const local=(a,b,c)=>v(a*s,b*s,c*s).applyQuaternion(q).add(v(x,y+H,z));
      stamp(dishGeo,dishmat,v(x,y+H,z),v(s,s,s),0,q);
      for(let j=0;j<3;j++){const a=j*TAU/3;beam(steel,local(.80*Math.sin(a),.25,.8*Math.cos(a)),local(0,.78,0),.035*s);}
      cylinder(signal,local(0,.80,0),.079*s,.11*s);
    });
    const rail=surface(night?0x4f6270:0x586e70);
    for(let i=0;i<16;i++){
      const a=i*TAU/16,b=(i+1)*TAU/16;
      if(i%4!==1){beam(rail,ray(4.65,a,.41),ray(4.65,b,.41),.046);beam(rail,ray(4.65,a,.14),ray(4.65,b,.14),.027);}
      cylinder(rail,ray(4.65,a,.10),.040,.67);cap(accent,ray(4.65,a,.445),.051,.025);
    }
  }
  for(const {geo,material,matrices} of batches.values()){
    const b=new THREE.InstancedMesh(geo,material,matrices.length);matrices.forEach((m,i)=>b.setMatrixAt(i,m));b.instanceMatrix.needsUpdate=true;b.receiveShadow=true;group.add(b);
  }
  return {group,background,fog};
}
