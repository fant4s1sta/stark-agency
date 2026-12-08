import * as T from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
export type Member='Jarvis'|'DUM-E'
export function studioScene(host:HTMLElement,select:(m:Member)=>void){
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true})
  renderer.setPixelRatio(Math.min(devicePixelRatio,2)); renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap; host.appendChild(renderer.domElement)
  const scene=new T.Scene(), camera=new T.OrthographicCamera(-6,6,5,-5,.1,100)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.enableDamping=true;controls.minZoom=.6;controls.maxZoom=2.8
  controls.minPolarAngle=.15;controls.maxPolarAngle=Math.PI*.46
  function reset(){camera.position.set(8,8.5,11);controls.target.set(0,.6,0);camera.zoom=1;camera.updateProjectionMatrix();controls.update()}
  reset()
  scene.add(new T.HemisphereLight(0xfff6df,0xb4c7bd,2.2))
  const sun=new T.DirectionalLight(0xffecd2,3);sun.position.set(-3,9,5);sun.castShadow=true
  sun.shadow.mapSize.set(2048,2048);Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8});sun.shadow.bias=-.0003;scene.add(sun)
  const materials=new Map<string,T.MeshStandardMaterial>()
  function material(c:string){if(!materials.has(c))materials.set(c,new T.MeshStandardMaterial({color:c,roughness:.78}));return materials.get(c)!}
  function mesh(p:T.Object3D,g:T.BufferGeometry,c:string,x:number,y:number,z:number){
    const o=new T.Mesh(g,material(c));o.position.set(x,y,z);o.castShadow=o.receiveShadow=true;p.add(o);return o
  }
  function box(p:T.Object3D,x:number,y:number,z:number,w:number,h:number,d:number,c:string,r=.045){
    return mesh(p,new RoundedBoxGeometry(w,h,d,2,Math.min(r,w/3,h/3,d/3)),c,x,y,z)
  }
  function ball(p:T.Object3D,x:number,y:number,z:number,w:number,h:number,d:number,c:string){
    const b=mesh(p,new T.SphereGeometry(1,24,16),c,x,y,z);b.scale.set(w,h,d);return b
  }
  function rod(p:T.Object3D,a:number[],b:number[],radius:number,c:string){
    const start=new T.Vector3(...a),end=new T.Vector3(...b),diff=end.clone().sub(start),mid=start.clone().lerp(end,.5)
    const o=mesh(p,new T.CylinderGeometry(radius,radius,diff.length(),18),c,mid.x,mid.y,mid.z)
    o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),diff.normalize());return o
  }
  const cream='#f4e8cc',ink='#263c39',wood='#c69263',sage='#8ba99b',orange='#ed9450'
  box(scene,0,-.23,0,8,.46,5.8,'#54746b',.15)
  for(let i=0;i<20;i++)box(scene,-3.8+i*.4,.015,0,.395,.1,5.67,['#ddbb91','#e6c59b','#e4c098'][i%3],.015)
  box(scene,-1.75,.67,-2.72,4.3,1.23,.14,sage)
  box(scene,-3.8,.5,-1.14,.16,.88,3.2,sage)
  // A freestanding planning board and colored notes.
  box(scene,-1.75,1.38,-2.57,2.32,1.14,.12,wood)
  box(scene,-1.75,1.38,-2.48,2.2,1.03,.075,cream)
  for(let i=0;i<6;i++)box(scene,-2.44+i%3*.53,1.62-Math.floor(i/3)*.36,-2.425,.33,.2,.02,[sage,orange,'#d9b555'][i%3],.01)
  // Mat, shared desk, monitor and keyboard.
  box(scene,.25,.09,.25,4.8,.035,2.86,'#afbdab')
  box(scene,.15,.99,-.54,3.12,.17,1.22,wood)
  for(const x of [-1.16,1.46])for(const z of [-.98,-.07])box(scene,x,.53,z,.14,.9,.14,ink)
  box(scene,.14,1.18,-.9,.17,.31,.12,ink)
  box(scene,.14,1.66,-.91,1.36,.81,.13,ink);box(scene,.14,1.66,-.832,1.23,.68,.02,'#355550')
  for(let i=0;i<6;i++)box(scene,-.22+(i%3)*.07,1.89-i*.09,-.814,.4+(i%3)*.12,.022,.012,[sage,cream,orange][i%3],.004)
  box(scene,.17,1.1,-.22,.82,.04,.27,ink)
  for(let i=0;i<3;i++)box(scene,.17,1.125,-.31+i*.075,.69,.009,.02,sage,.003)
  function plant(x:number,z:number){
    mesh(scene,new T.CylinderGeometry(.23,.17,.4,24),'#be775a',x,.28,z)
    for(let i=0;i<7;i++){const a=i*2.4,l=ball(scene,x+Math.sin(a)*.13,.57+(i%3)*.11,z+Math.cos(a)*.13,.11,.28,.085,['#749478','#668a66'][i%2]);l.rotation.z=Math.sin(a)*.7;l.rotation.x=Math.cos(a)*.6}
  }
  plant(3.15,-1.99);plant(-3.1,1.95)
  box(scene,2.95,.55,-.75,.77,.96,.72,'#596f69')
  for(let i=0;i<4;i++){box(scene,2.95,.29+i*.18,-.373,.6,.13,.032,ink);ball(scene,3.15,.29+i*.18,-.345,.022,.022,.012,'#acd6a3')}
  const jarvis=new T.Group();scene.add(jarvis);jarvis.position.set(-2.32,.1,.75)
  for(const x of [-.17,.17])box(jarvis,x,.13,.04,.27,.23,.37,ink)
  box(jarvis,0,.49,0,.59,.59,.43,sage,.14)
  for(const x of [-.38,.38])ball(jarvis,x,.49,.04,.12,.23,.13,cream)
  box(jarvis,0,1.02,0,.88,.67,.66,cream,.19)
  for(const x of [-.21,.21]){
    const ring=mesh(jarvis,new T.TorusGeometry(.137,.025,12,32),ink,x,1.04,.332)
    ball(jarvis,x,ring.position.y,.34,.046,.064,.035,ink)
  }
  box(jarvis,0,1.06,.342,.14,.027,.035,ink)
  rod(jarvis,[0,1.31,0],[0,1.52,0],.025,ink);ball(jarvis,0,1.55,0,.075,.075,.075,orange)
  const arm=new T.Group();scene.add(arm);arm.position.set(1.64,.1,.5)
  mesh(arm,new T.CylinderGeometry(.44,.51,.26,32),ink,0,.14,0)
  const turret=new T.Group();arm.add(turret)
  const joints=[[0,.33,0],[.02,1.15,-.09],[-.64,1.48,-.25],[-.88,1.25,-.37]]
  joints.slice(1).forEach((b,i)=>rod(turret,joints[i],b,i===2?.085:.145,orange))
  for(const j of joints)ball(turret,j[0],j[1],j[2],.163,.163,.163,ink)
  for(const dz of [-.09,.09])rod(turret,[-.88,1.25,-.37+dz],[-1.03,1.19,-.37+dz],.035,cream)
  const selected=mesh(scene,new T.TorusGeometry(.59,.025,8,64),'#f2fbba',0,.13,0);selected.rotation.x=-Math.PI/2
  const ray=new T.Raycaster();let downX=0,downY=0,member:Member='Jarvis',phase='idle'
  renderer.domElement.onpointerdown=e=>{downX=e.clientX;downY=e.clientY}
  renderer.domElement.onpointerup=e=>{
    if(Math.hypot(e.clientX-downX,e.clientY-downY)>5)return
    const rect=host.getBoundingClientRect();ray.setFromCamera(new T.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera)
    let obj:T.Object3D|null=ray.intersectObjects([jarvis,arm],true)[0]?.object??null
    while(obj){if(obj===jarvis||obj===arm){select(obj===jarvis?'Jarvis':'DUM-E');break}obj=obj.parent}
  }
  function resize(){const w=host.clientWidth,h=host.clientHeight;if(!w||!h)return;const half=Math.max(3.75,5.35*h/w);camera.left=-half*w/h;camera.right=half*w/h;camera.top=half;camera.bottom=-half;camera.updateProjectionMatrix();renderer.setSize(w,h)}
  const observer=new ResizeObserver(resize);observer.observe(host);resize()
  let previous=performance.now()
  renderer.setAnimationLoop(now=>{
    const dt=Math.min((now-previous)/1000,.1);previous=now
    const reviewing=phase==='review'||phase==='done'
    jarvis.position.x=T.MathUtils.damp(jarvis.position.x,reviewing?-.87:-2.32,3,dt)
    jarvis.rotation.y=T.MathUtils.damp(jarvis.rotation.y,reviewing?2.6:.3,3,dt)
    turret.rotation.y=Math.sin(now/(phase==='develop'?370:1400))*(phase==='develop'?.16:.045)
    const target=member==='Jarvis'?jarvis:arm;selected.position.x=target.position.x;selected.position.z=target.position.z
    controls.update();renderer.render(scene,camera)
  })
  return {reset,setState:(m:Member,p:string)=>{member=m;phase=p},dispose:()=>{observer.disconnect();controls.dispose();renderer.setAnimationLoop(null);scene.traverse(o=>{if(o instanceof T.Mesh)o.geometry.dispose()});materials.forEach(m=>m.dispose());renderer.dispose();renderer.domElement.remove()}}
}
