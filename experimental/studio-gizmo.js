import * as THREE from 'three';
import { axes, dominantJoint, improvePose, studioJoints } from './studio-joints.mjs';

const unit = axes.map((_,i) => new THREE.Vector3().setComponent(i,1));
const tau = Math.PI * 2;
const p2 = (value, rect) => [(value.x+1)*rect.width/2,(1-value.y)*rect.height/2];
const pathFrom = points => points.map((point,index) => (index ? 'L' : 'M') + point.map(n => n.toFixed(2)).join(' ')).join(' ');

export function createSurfacePicker() {
  const ray = new THREE.Raycaster();
  return (object,camera,point,nodes) => {
    object.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    ray.setFromCamera(point,camera);
    const meshes = [];
    object.traverseVisible(mesh => {
      if (!mesh.isMesh) return;
      if (mesh.isSkinnedMesh) { mesh.boundingSphere=null; mesh.boundingBox=null; }
      meshes.push(mesh);
    });
    const [hit] = ray.intersectObjects(meshes,false);
    if (!hit) return null;
    const ids = new Map(Object.entries(nodes).map(([id,node])=>[node,id]));
    function find(node) {
      for (let current=node;current;current=current.parent) {
        const id=ids.get(current);
        if (id) return id;
      }
    }
    if (!hit.object.isSkinnedMesh) return find(hit.object);
    const { skinIndex,skinWeight } = hit.object.geometry.attributes;
    if (!skinIndex || !skinWeight || !hit.face || !hit.barycoord) return null;
    const scores=new Map();
    for (const [i,vertex] of [hit.face.a,hit.face.b,hit.face.c].entries()) for (let component=0;component<4;component++) {
      const weight=skinWeight.getComponent(vertex,component) * hit.barycoord.getComponent(i);
      if (weight<=0) continue;
      const key=find(hit.object.skeleton.bones[skinIndex.getComponent(vertex,component)]);
      if (key) scores.set(key,(scores.get(key)??0)+weight);
    }
    return dominantJoint(scores);
  };
}

export function bindJointGizmo({ stage, canvas, rig, controls, capture, readPose, preview, restore, commit, save, constrain }) {
  const overlay=document.getElementById('jointGizmo');
  const label=document.getElementById('gizmoLabel');
  const picker=document.getElementById('gizmoJoint');
  const space=document.getElementById('gizmoSpace');
  const actions=document.getElementById('jointGizmoActions');
  const selectionName=document.getElementById('jointGizmoName');
  const undo=document.getElementById('studioUndo'), redo=document.getElementById('studioRedo');
  const gizmoUndo=document.getElementById('gizmoUndo'), gizmoRedo=document.getElementById('gizmoRedo');
  const handles=axes.map(axis=>actions.querySelector('[data-gizmo-axis="'+axis+'"]'));
  const paths=axes.map(axis=>overlay.querySelector('[data-axis="'+axis+'"]'));
  const axisLabels=axes.map(axis=>overlay.querySelector('[data-label="'+axis+'"]'));
  let id, identity, drag, context, drawing, pickerIdentity, measurements, longPress;
  const choose=(key,current)=>{
    if (!current || !key || !current.supports(key)) return false;
    id=key;identity=current.identity;measurements=null;
    picker.value=id;
    selectionName.textContent=studioJoints[id].name;
    canvas.focus({preventScroll:true});
    return true;
  };

  function finish(abort=false) {
    if (!drag) return;
    const { target,pointer,previous,wasEnabled,model }=drag;
    drag=null;
    if (target.hasPointerCapture(pointer)) target.releasePointerCapture(pointer);
    if (rig()?.identity === model) {
      controls.enabled = wasEnabled;
      if (abort) restore(previous);
      else { commit(previous); save(); }
    }
  }

  function clear(abort=true) {
    cancelLongPress();
    finish(abort);
    id=null;identity=null;context=null;drawing=null;measurements=null;
    overlay.setAttribute('hidden','');
    actions.hidden=true;
    picker.value='';
  }

  function cancelLongPress() { clearTimeout(longPress?.timer);longPress=null; }
  function selectSurface(clientX,clientY) {
    const current=rig();
    const rect=canvas.getBoundingClientRect();
    if (!current || !rect.width || !rect.height) return false;
    const point=new THREE.Vector2((clientX-rect.left)*2/rect.width-1,1-(clientY-rect.top)*2/rect.height);
    return choose(current.pick(point),current);
  }

  function update() {
    const current=rig();
    if (pickerIdentity!==current?.identity) {
      pickerIdentity=current?.identity;
      picker.replaceChildren(new Option('Gelenk auswählen',''),...Object.entries(studioJoints)
        .filter(([key])=>current?.supports(key)).map(([key,joint])=>new Option(joint.name,key)));
      space.querySelector('[value=world]').disabled=Boolean(current?.drawn);
      if (current?.drawn) space.value='local';
    }
    if (!id) return;
    if (!current || identity!==current.identity || !current.supports(id)) { clear(); return; }
    const rect=stage.getBoundingClientRect();
    const geometry=current.geometry(id,rect);
    if (!geometry || !geometry.center.every(Number.isFinite) || geometry.center[0] < -45 ||
        geometry.center[0] > rect.width+45 || geometry.center[1] < -45 || geometry.center[1] > rect.height+45) {
      overlay.setAttribute('hidden','');
      drawing=null;
      for (const handle of handles) handle.disabled=true;
      return;
    }
    const pose=readPose();
    const fields=current.fields(id);
    const stamp=JSON.stringify([space.value,fields.map(field=>pose[field]),geometry.world.toArray()]);
    if (!drag && stamp!==measurements?.stamp) {
      const local=fields.map(field=>{
        if (!field) return null;
        const next=current.rotation(id,{...pose,[field]:pose[field]+1});
        const q=next.multiply(geometry.world.clone().invert());
        if (q.w<0) q.set(-q.x,-q.y,-q.z,-q.w);
        const dir=new THREE.Vector3(q.x,q.y,q.z);
        return dir.lengthSq()>1e-10 ? dir.normalize() : null;
      });
      const normals=space.value==='world' ? unit.map(axis=>local.some(dir=>dir&&Math.abs(dir.dot(axis))>.35)?axis:null) : local;
      measurements={stamp,normals};
    }
    if (!measurements) return;
    overlay.removeAttribute('hidden');
    actions.hidden=false;
    gizmoUndo.disabled=undo.disabled || Boolean(drag);
    gizmoRedo.disabled=redo.disabled || Boolean(drag);
    overlay.setAttribute('viewBox','0 0 '+rect.width+' '+rect.height);
    label.setAttribute('x',geometry.center[0]+12);
    label.setAttribute('y',geometry.center[1]-50);
    const display = fields.map((field,i) => field ? axes[i]+' '+pose[field]+'°' : null).filter(Boolean);
    label.textContent=studioJoints[id].name+' · '+display.join('  ');
    drawing={geometry,paths:[]};
    for (const [i,path] of paths.entries()) {
      const normal=measurements.normals[i];
      handles[i].disabled=!normal;
      path.style.display=axisLabels[i].style.display=normal?'':'none';
      if (!normal) continue;
      const base=normal.clone().cross(Math.abs(normal.y)<.8?unit[1]:unit[0]).normalize();
      const perpendicular=normal.clone().cross(base);
      const points=Array.from({ length:65 },(_,j)=> geometry.projectDirection(base.clone().multiplyScalar(Math.cos(tau*j/64))
        .addScaledVector(perpendicular,Math.sin(tau*j/64)),34+i*7));
      drawing.paths[i]=points;
      path.setAttribute('d',pathFrom(points));
      const [x,y]=points.reduce((best,p)=>p[0]>best[0]?p:best,points[0]);
      axisLabels[i].setAttribute('x',x+3);axisLabels[i].setAttribute('y',y-4);
    }
  }

  stage.addEventListener('pointerdown',event=>{
    if (drag && event.target!==drag.target) {
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (event.target!==canvas) return;
    if (event.button===2) {
      context={suppress:false};
      if (!selectSurface(event.clientX,event.clientY)) { clear(); return; }
      context={suppress:true};
      event.preventDefault();event.stopImmediatePropagation();
      update();
    } else if (event.button===0) {
      clear();
      if (event.pointerType==='touch' && event.isPrimary) {
        const {pointerId,clientX,clientY}=event;
        longPress={pointerId,clientX,clientY,timer:setTimeout(()=>{
          longPress=null;
          if (selectSurface(clientX,clientY)) {context={suppress:true};update();}
        },500)};
      }
    }
  },true);
  stage.addEventListener('pointermove',event=>{
    if (longPress?.pointerId===event.pointerId && Math.hypot(event.clientX-longPress.clientX,event.clientY-longPress.clientY)>8) cancelLongPress();
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(type,event=>{
    if (longPress?.pointerId===event.pointerId) cancelLongPress();
  });
  stage.addEventListener('contextmenu',event=>{
    if (context?.suppress || overlay.contains(event.target)) event.preventDefault();
    context=null;
  });
  picker.addEventListener('change',()=> { if (!choose(picker.value,rig())) clear(); update(); });
  space.addEventListener('change',()=> { measurements=null;update(); });
  document.getElementById('gizmoClose').addEventListener('click',()=>clear());
  gizmoUndo.addEventListener('click',()=>undo.click());
  gizmoRedo.addEventListener('click',()=>redo.click());

  stage.addEventListener('pointerdown',event=>{
    const handle=event.target.dataset.gizmoAxis;
    const index=axes.indexOf(handle ?? event.target.dataset.axis);
    const current=rig(), ring=drawing?.paths[index];
    if (event.button!==0 || !ring || !current || drag || !measurements.normals[index]) return;
    event.preventDefault();event.stopPropagation();
    const tangent=new THREE.Vector2(1,0);
    if (!handle) {
      const rect=stage.getBoundingClientRect();
      const point=[event.clientX-rect.left,event.clientY-rect.top];
      const nearest=ring.reduce((best,p,j)=>Math.hypot(p[0]-point[0],p[1]-point[1])<best.distance ?
        {j,distance:Math.hypot(p[0]-point[0],p[1]-point[1])}:best,{distance:Infinity}).j%64;
      const a=ring[(nearest+63)%64],b=ring[(nearest+1)%64];
      tangent.set(b[0]-a[0],b[1]-a[1]);
      if (tangent.lengthSq()<.05) tangent.set(0,-1);
    }
    drag={ target:event.target,pointer:event.pointerId,wasEnabled:controls.enabled,model:identity,
      point:new THREE.Vector2(event.clientX,event.clientY),tangent:tangent.normalize(),pose:readPose(),previous:capture(),
      index,normal:measurements.normals[index],world:drawing.geometry.world.clone(),fields:current.fields(id),mode:space.value };
    controls.enabled=false;
    event.target.setPointerCapture(event.pointerId);
  });
  stage.addEventListener('pointermove',event=>{
    const current=rig();
    if (drag?.pointer!==event.pointerId || current?.identity!==drag.model) return;
    const { point,tangent,pose,index,normal,world,fields,mode }=drag;
    const angle=Math.round(new THREE.Vector2(event.clientX,event.clientY).sub(point).dot(tangent)*1.25);
    if (!angle && drag.angle===undefined || angle===drag.angle) return;
    drag.angle=angle;
    if (mode==='local') preview(constrain({...pose,[fields[index]]:pose[fields[index]]+angle}));
    else {
      const desired=new THREE.Quaternion().setFromAxisAngle(normal,THREE.MathUtils.degToRad(angle)).multiply(world);
      const distance=trial=>1-Math.abs(desired.dot(current.rotation(id,trial)));
      const start={ ...pose };
      preview(improvePose(start,fields.filter(Boolean),constrain,distance,[Math.max(3,Math.min(32,Math.abs(angle))),8,3,1]).pose);
    }
  });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) stage.addEventListener(type,event=>{
    if (drag?.pointer===event.pointerId) finish(type!=='pointerup');
  });
  window.addEventListener('blur',()=>clear());
  window.addEventListener('keydown',event=>{ if (event.key==='Escape' && id) clear(); });
  return { update,clear };
}

export function jointGeometry(position, world, camera, rect, virtualCenter) {
  camera.updateMatrixWorld(true);
  const projected=position.clone().project(camera);
  if (!projected.toArray().every(Number.isFinite) || projected.z < -1 || projected.z > 1) return null;
  const center=virtualCenter??p2(projected,rect);
  const inverseCamera=camera.getWorldQuaternion(new THREE.Quaternion()).invert();
  return {center,world,projectDirection(dir,radius) {
    dir.applyQuaternion(inverseCamera);
    return [center[0]+dir.x*radius,center[1]-dir.y*radius];
  }};
}
