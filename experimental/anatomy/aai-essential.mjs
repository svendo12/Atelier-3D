import { validateCalibration } from './lab-data.mjs';

export const aaiVersion='0.1.0';
export const knowledgeAreas=Object.freeze(['structural','functional','tissue-mechanics','variability','applied']);
const source=(id,path)=>Object.freeze({id,path,kind:'project-method'});
const sources=Object.freeze([
  source('aal-calibration','ATELIER-ANATOMY-LIBRARY.md'),
  source('gqi-05','AAL-GQI-05-SEGMENT-STABILITY.md'),
  source('aqe','AAL-GQI-03-SELF-INTERSECTION.md'),
  source('lod','CREATIVE-PREVIEW-PLAN.md'),
  source('openbone','ANIME25D-CHARAKTEREDITOR.md')
]);
const entry=(id,area,structure,statement,sourceIds,applies={},dependencies=[])=>({
  id,area,region:'all',structure,statement,ruleType:'technical-guidance',applies,sourceIds,
  evidence:'documented-project-method',technicalValidation:'method-specific',anatomicalAssessment:'unassessed',
  modelCompatibility:'requires-applicable-references',version:1,dependencies
});
export const knowledge=Object.freeze({
  format:'atelier-anatomical-knowledge',version:1,engine:'AAI Essential',engineVersion:aaiVersion,sources,
  entries:Object.freeze([
    entry('joint-local-motion','functional','articulated segments',
      'Gelenkbewegungen werden relativ zum funktionell beteiligten Segment und in einem dokumentierten lokalen Bezugssystem verglichen.', ['gqi-05'],{representations:['3d']},['rig-anchor','segment-frame']),
    entry('segment-length','functional','technical rigid segment',
      'Bei einer reinen Gelenkbewegung bleibt der Abstand eines dafür ausgewiesenen technischen Ankerpaars erhalten. Proportionsänderungen benötigen eine neue Referenz.', ['gqi-05'],{representations:['3d']},['rig-anchor','segment-frame']),
    entry('landmarks','structural','skeletal references',
      'Technische Rig-Anker, funktionelle Gelenkzentren und knöcherne Landmarken werden anhand ihrer Herkunft und Kalibrierung unterschieden.', ['aal-calibration'],{},['anatomical-landmark']),
    entry('rig-semantics','applied','rig anchors',
      'Funktionszuordnungen verwenden eine dokumentierte Rig-Abbildung, Hierarchie und Koordinatenräume. Bone-Namen allein liefern keine Gelenkmechanik.', ['aal-calibration','gqi-05'],{},['rig-anchor']),
    entry('style-and-proportions','variability','proportions',
      'Stil und individuelle Ausgangsproportionen gehören zur Referenz. Eine beabsichtigte Änderung erzeugt einen neuen prüfbaren Modellzustand.', ['lod']),
    entry('geometry-and-tissues','tissue-mechanics','deformed surface',
      'Schnitt- und Deformationsbefunde werden geometrisch klassifiziert. Ihre anatomische Bedeutung erfordert eigene Evidenz.', ['aqe']),
    entry('layered-view','applied','layers and attachments',
      'Ebenenreihenfolge, beabsichtigte Transparenz und Überlappungen werden in der ausgewiesenen Ansicht anhand von Gelenk- und Ebenenreferenzen geprüft.', ['openbone','lod'],
      {representations:['2.5d']},['rig-anchor','surface-reference'])
  ])
});
const profiles=Object.freeze({
  realistic:{label:'Realistisch',priorities:['Gelenkfunktion','Segmentreferenzen','individuelle Proportionen','Plausibilität']},
  'semi-realistic-anime':{label:'Halbrealistischer Anime',priorities:['plausible Bewegung','Silhouette','Gelenkübergänge','Stilproportionen']},
  'classic-anime':{label:'Klassischer Anime',priorities:['Zeichenstil','stilisierte Form','Gelenkfunktion','saubere Deformation']},
  chibi:{label:'Chibi',priorities:['bewusste Vereinfachung','grundlegende Gelenkfunktion','Silhouette']},
  conservative:{label:'Konservativ · Stil offen',priorities:['technische Gelenkfunktion','identische Ausgangsproportionen','nachvollziehbare Geometrie']}
});
const representations=Object.freeze({
  '3d':{label:'3D',priorities:['räumliches Rig','Geometrie und Deformation']},
  '2.5d':{label:'2.5D',priorities:['technische Gelenkreferenzen','Ebenenreihenfolge','Überlappung und Transparenz',
    'Mesh-Verformung','Verkürzung und vorhandene Perspektivvarianten']}
});
export const profileInventory={styles:Object.keys(profiles).filter(id=>id!=='conservative'),representations:Object.keys(representations)};

export function chooseProfile({style,representation,metadataSource}={}){
  const confirmed=profileInventory.styles.includes(style);
  const id=confirmed?style:'conservative';
  const display=Object.hasOwn(representations,representation)?representations[representation]:null;
  return {id,version:1,style:confirmed?style:null,representation:display?representation:null,
    status:confirmed&&display?'assigned':'provisional',source:metadataSource??null,
    label:profiles[id].label,priorities:[...profiles[id].priorities,...display?.priorities??[]],qualityProfile:'creative-preview-lite@1'};
}

const kinds=['anatomical-landmark','functional-joint-center','rig-anchor','surface-reference','estimated-reference'];
const referenceStates=['unknown','technical','estimated','calibrated'];
export function reference({id,type,position=null,space=null,source=null,quality='unknown',conditions=[],anatomicalAssessment='unassessed'}){
  if(typeof id!=='string'||!id||!kinds.includes(type)||!referenceStates.includes(quality)||
    !Array.isArray(conditions)||conditions.some(v=>typeof v!=='string')||
    (quality==='unknown'?position!==null:
      !Array.isArray(position)||![2,3].includes(position.length)||!position.every(Number.isFinite)||!space||!source)||
    (quality==='calibrated'&&['rig-anchor','estimated-reference'].includes(type))||
    (type==='estimated-reference'&&!['unknown','estimated'].includes(quality))||
    !['unassessed','reviewed-within-scope'].includes(anatomicalAssessment)||
    (anatomicalAssessment!=='unassessed'&&(quality!=='calibrated'||!['anatomical-landmark','functional-joint-center'].includes(type))))
    throw Error('Referenztyp, Koordinaten oder Herkunft sind unvereinbar.');
  return {id,type,position,space,source,quality,conditions,anatomicalAssessment};
}

export function calibrationReferences(calibration){
  validateCalibration(calibration);
  const types={'bony-landmark':'anatomical-landmark','joint-center':'functional-joint-center',
    'rig-anchor':'rig-anchor','surface-reference':'surface-reference'};
  return calibration.points.map(p=>reference({id:p.id,type:p.status==='estimated'?'estimated-reference':types[p.kind],
    position:p.position,space:calibration.frame,source:p.source??null,
    quality:p.status==='uncalibrated'?'unknown':p.kind==='rig-anchor'&&p.status==='calibrated'?'technical':p.status,
    conditions:[calibration.frame]}));
}

export function validateKnowledge(data){
  if(data?.format!=='atelier-anatomical-knowledge'||data.version!==1||!Array.isArray(data.sources)||!Array.isArray(data.entries))
    throw Error('Unbekanntes AAI-Wissensformat.');
  const known=new Set(data.sources.map(s=>s.id));
  const ids=new Set();
  for(const s of data.sources){
    if(!s.id||!s.path||!s.kind)throw Error('AAI-Quelle ohne Herkunft.');
  }
  if(known.size!==data.sources.length)throw Error('Doppelte AAI-Quelle.');
  for(const e of data.entries){
    if(!e.id||ids.has(e.id)||!knowledgeAreas.includes(e.area)||!e.structure||!e.statement||!e.region||
      !Number.isInteger(e.version)||e.version<1||!e.ruleType||!e.evidence||!e.technicalValidation||!e.anatomicalAssessment||
      !e.modelCompatibility||!Array.isArray(e.sourceIds)||e.sourceIds.some(s=>!known.has(s))||
      !Array.isArray(e.dependencies)||!e.applies||['styles','representations'].some(f=>
        e.applies[f]!==undefined&&(!Array.isArray(e.applies[f])||e.applies[f].some(x=>
          !(f==='styles'?profileInventory.styles:profileInventory.representations).includes(x)))))
      throw Error('Ungültiger AAI-Wissenseintrag.');
    ids.add(e.id);
  }
  return data;
}

export function queryKnowledge(profile,references=[],{area,data=knowledge}={}){
  validateKnowledge(data);
  const ready=new Set(references.filter(r=>r.quality!=='unknown').map(r=>r.type));
  const matches=(list,value)=>!list||list.includes(value);
  return data.entries.filter(e=>(!area||e.area===area)&&matches(e.applies.styles,profile.style)&&
    matches(e.applies.representations,profile.representation)).map(e=>{
    const missing=e.dependencies.filter(d=>!ready.has(d));
    return {entry:e,status:missing.length?'needs-evidence':'applicable',missing};
  });
}
