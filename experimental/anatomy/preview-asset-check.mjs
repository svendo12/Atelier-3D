import { readEmbeddedVrm } from './vrm-container.mjs';
import { reference } from './aai-essential.mjs';
import { canonical,fingerprint,technicalReceipt } from './quality-gate-lite.mjs';
import { projectRoot } from './creative-preview-catalog.mjs';

export const defaultGeometry='atelier-default-artistic-geometry-v1';
const vector=(a,n)=>Array.isArray(a)&&a.length===n&&a.every(Number.isFinite);
function ensure(value,message,issue){
  if(!value)throw Object.assign(Error(message),{issue});
}
const localPath=/^(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.png$/i;
const isGlbVrm=c=>c.rig.type==='vrm-humanoid';
const scope={kind:'asset'};

export function modelReferences(data){
  const one=data.extensions.VRMC_vrm?.humanoid?.humanBones;
  const old=data.extensions.VRM?.humanoid?.humanBones;
  const roles=one??Object.fromEntries((old??[]).map(x=>[x.bone,x]));
  const required=['hips','head','spine',...['left','right'].flatMap(s=>
    ['UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot'].map(j=>s+j))];
  const nodes=data.nodes;
  ensure(Array.isArray(nodes)&&nodes.length<=16384,'VRM überschreitet das Limit von 16.384 Knoten.','rig-invalid');
  ensure(Array.isArray(nodes)&&required.every(k=>Number.isSafeInteger(roles[k]?.node)&&nodes[roles[k].node]),'VRM-Humanoid-Anker unvollständig.','rig-invalid');
  const parent=new Map();
  for(const [index,n] of nodes.entries()){
    ensure(n&&Object.entries({translation:3,rotation:4,scale:3,matrix:16}).every(([k,l])=>
      n[k]===undefined||vector(n[k],l)), 'VRM-Transformation enthält ungültige Zahlen.', 'invalid-transform');
    ensure(n.children===undefined||Array.isArray(n.children),'Ungültige VRM-Hierarchie.','rig-invalid');
    for(const child of n.children??[]){
      ensure(Number.isSafeInteger(child)&&nodes[child]&&!parent.has(child),'Ungültige oder mehrfach verknüpfte VRM-Knochen.','rig-invalid');
      parent.set(child,index);
    }
  }
  const checked=new Set();
  for(const id of parent.keys()){
    const seen=new Set();
    for(let i=id;i!==undefined&&!checked.has(i);i=parent.get(i)){
      ensure(!seen.has(i),'Zyklus in der VRM-Hierarchie.','rig-invalid');
      seen.add(i);
    }
    for(const node of seen) checked.add(node);
  }
  ensure(Array.isArray(data.meshes)&&data.meshes.length&&data.meshes.every(m=>m.primitives?.length&&m.primitives.every(p=>
    Number.isSafeInteger(p.attributes?.POSITION)&&data.accessors?.[p.attributes.POSITION]?.count>0)),
    'VRM enthält keine auswertbaren Positionszugriffe.','geometry-invalid');
  ensure(data.skins?.length&&data.skins.every(s=>s.joints?.length&&s.joints.every(i=>Number.isSafeInteger(i)&&nodes[i])),
    'VRM-Skinningreferenzen unvollständig.','rig-invalid');
  return required.map(id=>{
    const i=roles[id].node,n=nodes[i];
    return reference({id,type:'rig-anchor',position:n.matrix?n.matrix.slice(12,15):n.translation??[0,0,0],
      space:'gltf-node-parent-local-authored',source:(one?'VRMC_vrm':'VRM')+'#humanoid.'+id,
      quality:'technical',conditions:[parent.has(i)?'parent-node:'+parent.get(i):'root-node']});
  });
}

function layeredReferences(data){
  ensure(data?.format==='atelier-anime25d'&&data.version===1&&data.view==='front'&&
    Object.keys(data.joints??{}).length&&Array.isArray(data.layers)&&data.layers.length,
    '2.5D-Manifest, Vorderansicht oder Rig fehlen.','corrupt-data');
  const ids=new Set();
  for(const l of data.layers){
    ensure(typeof l.id==='string'&&!ids.has(l.id)&&data.joints[l.bone]&&vector(l.bounds,4)&&Number.isFinite(l.order)&&
      l.bounds[2]>l.bounds[0]&&l.bounds[3]>l.bounds[1],
      'Ebene enthält einen ungültigen Bereich oder Anker.','geometry-invalid');
    ids.add(l.id);
  }
  return Object.entries(data.joints).flatMap(([id,n])=>n.position===undefined?[]:[reference({id,type:'rig-anchor',
    position:n.position,space:'openbone-front-artboard',source:'atelier-anime25d#joints.'+id,quality:'technical',conditions:['front']})]);
}
async function readLayers(url,read,hashes){
  const bytes=await read(url);
  hashes.push([url.pathname.split('/').at(-2)+'/'+url.pathname.split('/').at(-1),await fingerprint(bytes)]);
  const data=JSON.parse(new TextDecoder().decode(bytes));
  for(const image of [...new Set([...(data.layers??[]).map(l=>l.image),data.atlas].filter(Boolean))].sort()){
    ensure(localPath.test(image),'2.5D-Bild verweist außerhalb des Modells.','corrupt-data');
    const png=await read(new URL(image,url));
    const signature=[137,80,78,71,13,10,26,10];
    ensure(png.byteLength>=24&&signature.every((n,i)=>new Uint8Array(png)[i]===n),'2.5D-Ebene enthält keinen gültigen PNG-Kopf.','corrupt-data');
    hashes.push([image,await fingerprint(png)]);
  }
  return data;
}

export function previewScanner(read){
  const files=new Map(),assets=new Map();
  const hash=url=>{
    if(!files.has(url.href))files.set(url.href,read(url).then(fingerprint));
    return files.get(url.href);
  };
  return async descriptor=>{
    if(!assets.has(descriptor.id))assets.set(descriptor.id,scan(descriptor));
    return assets.get(descriptor.id);
  };

  async function scan({asset,extras=[],pipeline,...descriptor}){
    const geometryState=await fingerprint(defaultGeometry);
    const notes=[...descriptor.notes],issues=[];
    let modelFingerprint=null,pipelineFingerprint=null;
    let refs=[],rig=descriptor.rig;
    try{
      pipelineFingerprint=await fingerprint(canonical(await Promise.all(pipeline.map(async file=>[file,await hash(new URL(file,projectRoot))]))));
      if(!asset){
        modelFingerprint=await hash(new URL(descriptor.representation==='3d'?'app.js':'anime25d/demo-figure.js',projectRoot));
      }else if(isGlbVrm(descriptor)){
        const bytes=await read(asset);
        modelFingerprint=await fingerprint(bytes);
        const model=readEmbeddedVrm(bytes);
        refs=modelReferences(model);
        rig={...rig,version:model.extensions.VRMC_vrm?.specVersion??'0.x'};
      }else{
        const dependencies=[];
        const base=await readLayers(asset,read,dependencies);
        for(const extra of extras)await readLayers(extra,read,dependencies);
        modelFingerprint=await fingerprint(canonical(dependencies));
        refs=layeredReferences(base);
      }
    }catch(error){
      issues.push({message:error.message,issue:error.issue??'corrupt-data',traceback:error.stack??null});
    }
    const binding={id:descriptor.id,modelVersion:descriptor.modelVersion,modelFingerprint,rig,
      representation:descriptor.representation,pipeline:pipelineFingerprint,geometryState};
    const receipts=[];
    const provenance={id:'local-asset-inventory',digest:await fingerprint(canonical({binding,issues}))};
    if(!issues.length)receipts.push(technicalReceipt('atelier-asset-structure@1','asset','pass',scope,binding,provenance));
    else {
      notes.push(...issues.map(e=>e.message));
      if(modelFingerprint&&pipelineFingerprint)
        for(const e of issues)receipts.push(technicalReceipt('atelier-asset-structure@1','asset','fail',scope,binding,provenance,e.issue));
    }
    return {character:{...descriptor,...binding},references:refs,receipts,notes,issues};
  }
}
