import { previewCatalog,projectRoot } from './creative-preview-catalog.mjs';
import { previewScanner } from './preview-asset-check.mjs';
import { createPassport,qualityDecision,poseScope } from './quality-gate-lite.mjs';

const labels={cleared:'Für diese Funktion und Pose geprüft','validated-alternative':'Geprüfte Alternative verfügbar',
  restricted:'Eingeschränkt nutzbar','unverified':'Prüfung steht aus',blocked:'Technischer Schutzbefund'};
const featureLabels={pose:'Posing',png:'PNG',project:'Projektdatei',camera:'Kamera'};

export function bindCreativePreview(panel,{snapshot,selectModel,download,summary}){
  const status=panel.querySelector('[data-quality-status]');
  const details=panel.querySelector('[data-quality-details]');
  const alternative=panel.querySelector('[data-quality-alternative]');
  const exportButton=panel.querySelector('[data-quality-export]');
  const read=async url=>{
    if(url.origin!==projectRoot.origin)throw Error('Das Modell muss aus diesem Projekt geladen werden.');
    const response=await fetch(url);
    if(!response.ok)throw Error('Prüfdatei konnte nicht geladen werden (HTTP '+response.status+').');
    return response.arrayBuffer();
  };
  const scan=previewScanner(read);
  let sources,lastKey='',request=0,passport,alternate;
  async function evidence(){
    if(!sources)sources=fetch(new URL('anatomy/preview-browser-evidence-v1.json',projectRoot)).then(async response=>{
      if(!response.ok)return [];
      const data=await response.json();
      return data.format==='atelier-preview-evidence'&&data.version===1&&Array.isArray(data.receipts)?data.receipts:[];
    }).catch(()=>[]);
    return sources;
  }
  async function load(model,current){
    if(!model)return createPassport(current,{notes:['Für diese lokale Figur ist noch kein kompatibler Modellnachweis hinterlegt.']});
    const [item,proofs]=await Promise.all([scan(model),evidence()]);
    const character={...item.character,name:current.name??item.character.name,style:current.style??item.character.style,
      integration:current.integration,geometryState:current.defaultGeometry?item.character.geometryState:null};
    return createPassport(character,{references:item.references,notes:item.notes,
      receipts:[...item.receipts,...proofs.filter(r=>r.binding?.id===model.id)]});
  }
  const findModel=current=>previewCatalog.find(entry=>entry.id===current.id&&entry.representation===current.representation);
  async function projectEvidence(){
    const current=snapshot();
    const data=await load(findModel(current),current);
    const scope=poseScope(current.pose);
    const {id,modelVersion,modelFingerprint,pipeline}=data.character;
    return {version:1,id,modelVersion,modelFingerprint,pipeline,profile:data.profile.id,
      style:data.profile.style,representation:data.profile.representation,scope,
      status:qualityDecision(data,'pose',scope).status,anatomicalAssessment:data.anatomicalAssessment,integration:current.integration,
      checks:data.checks.filter(r=>r.compatibility.status==='compatible'&&
        (r.scope.kind==='asset'||r.scope.id===scope.id)).map(({method,feature,status,source})=>({method,feature,status,source}))};
  }
  async function refresh(){
    const current=snapshot();
    const key=JSON.stringify([current,panel.open]);
    if(key===lastKey)return;
    lastKey=key;
    const token=++request;
    passport=alternate=null;
    alternative.hidden=true;exportButton.disabled=true;
    status.textContent=current.name+' · Prüfdaten werden abgeglichen';
    try{
      const model=findModel(current);
      const data=await load(model,current);
      let decision=qualityDecision(data,'pose',poseScope(current.pose));
      let option;
      if(panel.open&&decision.status!=='cleared'){
        const candidate=previewCatalog.find(m=>m.id!==(model?.id??current.id)&&
          m.id===(current.representation==='2.5d'?'aka':'mannequin'));
        if(candidate){
          const suggested=await load(candidate,{defaultGeometry:true});
          if(qualityDecision(suggested,'pose',poseScope('neutral')).status==='cleared')option=candidate;
        }
      }
      if(token!==request)return;
      passport=data;alternate=option;
      summary.textContent=[data.character.name,current.representation==='2.5d'?'2.5D':'3D',
        data.profile.style?data.profile.label:null,labels[decision.status]].filter(Boolean).join(' · ');
      status.textContent=data.character.name+' · '+labels[decision.status];
      const features=Object.keys(featureLabels).filter(feature=>qualityDecision(data,feature,poseScope(current.pose)).status==='cleared');
      details.textContent=[
        features.length?'Geprüfte Funktionen in dieser Pose · '+features.map(f=>featureLabels[f]).join(', '):
          'Für diese Pose oder Figur liegt noch kein passender Funktionsnachweis vor.',
        ...(decision.blockers??[]).map(b=>b.issue), ...data.notes,
        ...(current.integration?.importAnalysis?.technicalChecks??[]),
        data.coverage.checkedPoses.length?'Geprüfte Einzelposen · '+data.coverage.checkedPoses.join(', '):'Geprüfte Einzelposen · offen',
        'Anatomische Beurteilung · offen'
      ].join('\n');
      alternative.hidden=!option;
      if(option)alternative.textContent=option.name+' als Alternative auswählen';
      exportButton.disabled=false;
    }catch(error){
      if(token!==request)return;
      status.textContent=current.name+' · Prüfung steht aus';
      summary.textContent=status.textContent;
      details.textContent=error.message;
    }
  }
  panel.addEventListener('toggle',refresh);
  alternative.addEventListener('click',()=>{if(alternate)selectModel(alternate);});
  exportButton.addEventListener('click',()=>{
    if(passport)download('atelier-charakterpass.json',new Blob([JSON.stringify(passport,null,2)],{type:'application/json'}));
  });
  return {refresh,projectEvidence};
}
