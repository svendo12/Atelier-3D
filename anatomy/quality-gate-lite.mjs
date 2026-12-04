import { chooseProfile,queryKnowledge } from './aai-essential.mjs';

export const aqgVersion='0.1.0';
export const pillars=Object.freeze(['anatomy','geometry','motion','identity','stability','reliability']);
export const protectedIssues=Object.freeze(['corrupt-data','geometry-invalid','rig-invalid','invalid-transform',
  'severe-unintended-intersection','missing-parts','identity-drift','master-integrity']);
const validators={
  'atelier-asset-structure@1':{features:['asset'],binding:['modelFingerprint','rig','representation','pipeline'],scope:'asset'},
  'atelier-preview-browser@1':{features:['pose','png','project','camera'],binding:['modelFingerprint','rig','representation','pipeline','geometryState'],scope:'pose'},
  'atelier-hard-finding@1':{features:['protection'],binding:['modelFingerprint','rig','representation','pipeline','geometryState'],scope:'any'}
};
export const canonical=value=>JSON.stringify(value,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)
  ?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
export async function fingerprint(input){
  const bytes=typeof input==='string'?new TextEncoder().encode(input):input;
  const digest=await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
const sha256=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
export const poseScope=id=>({kind:'single-pose',id});
const assetScope={kind:'asset'};
const isPose=s=>s?.kind==='single-pose'&&typeof s.id==='string'&&s.id.length>0;
const same=(a,b)=>canonical(a)===canonical(b);

export function checkCompatibility(receipt,state){
  const spec=Object.hasOwn(validators,receipt.method)?validators[receipt.method]:null;
  if(!spec||!spec.features.includes(receipt.feature)||!['pass','fail'].includes(receipt.status)||
    !receipt.source?.id||!sha256(receipt.source.digest)||(spec.scope==='asset'&&receipt.scope?.kind!=='asset')||
    (spec.scope==='pose'&&!isPose(receipt.scope))||
    (spec.scope==='any'&&receipt.scope?.kind!=='asset'&&!isPose(receipt.scope))||
    (receipt.status==='fail'&&!protectedIssues.includes(receipt.issue))||
    !sha256(receipt.binding?.modelFingerprint)||!sha256(receipt.binding?.pipeline)||
    (spec.binding.includes('geometryState')&&!sha256(receipt.binding.geometryState)))
    return {status:'unsupported',fields:[]};
  const fields=['id','modelVersion',...spec.binding].filter(k=>state[k]==null||receipt.binding?.[k]==null||!same(state[k],receipt.binding[k]));
  return {status:fields.length?'stale':'compatible',fields};
}

export function technicalReceipt(method,feature,status,scope,binding,source,issue=null){
  return {method,feature,status,scope,binding,source,issue};
}

export function qualityDecision(passport,feature,scope,{alternate,experimental=false}={}){
  const checks=passport.checks.filter(r=>r.compatibility.status==='compatible');
  const applicable=r=>r.scope.kind==='asset'||same(r.scope,scope);
  const blockers=checks.filter(r=>r.status==='fail'&&applicable(r));
  const alternative=alternate?.profile.representation===passport.profile.representation?alternate:null;
  const result=(status,reason,extra={})=>({status,reason,feature,scope,experimental,...extra});
  if(blockers.length){
    const safe=alternative&&qualityDecision(alternative,feature,scope);
    if(safe?.status==='cleared')return result('validated-alternative','compatible-hard-finding',{alternative:alternate.character.id,blockers});
    return result('blocked','compatible-hard-finding',{blockers});
  }
  const asset=checks.some(r=>r.feature==='asset'&&r.status==='pass');
  const covered=checks.some(r=>r.feature===feature&&r.status==='pass'&&same(r.scope,scope));
  if(asset&&covered&&passport.exposure!=='experimental')return result('cleared','evidence-for-exact-scope');
  const safe=alternative&&qualityDecision(alternative,feature,scope);
  if(safe?.status==='cleared')return result('validated-alternative','requested-scope-unverified',{alternative:alternate.character.id});
  if(asset)return result('restricted','asset-checked-scope-open',{experimental:true});
  return result('unverified','missing-compatible-evidence',{experimental:true});
}

export function createPassport(character,{receipts=[],references=[],notes=[],historicalFindings=[]}={}){
  const profile=chooseProfile(character);
  const checks=receipts.map(r=>({...r,compatibility:checkCompatibility(r,character)}));
  const coverage=checks.filter(r=>r.compatibility.status==='compatible'&&r.status==='pass');
  const poses=[...new Set(coverage.filter(r=>r.feature==='pose'&&isPose(r.scope)).map(r=>r.scope.id))];
  const openRules=queryKnowledge(profile,references).filter(x=>x.missing.length)
    .map(x=>({rule:x.entry.id,missing:x.missing}));
  const passport={format:'atelier-character-quality-passport',version:1,engineVersion:aqgVersion,
    character:{...character},profile,references,checks,coverage:{checkedPoses:poses,checkedSequences:[],checkedRanges:[]},
    pillars:{anatomy:'unassessed',geometry:coverage.some(r=>r.feature==='asset')?'asset-structure-checked':'unverified',
      motion:poses.length?'checked-discrete-poses':'unverified',
      identity:'unverified',stability:'unverified',reliability:coverage.some(r=>r.feature==='asset')?'asset-structure-checked':'unverified'},
    openRules,historicalFindings,notes,anatomicalAssessment:'unassessed',exposure:character.exposure??'preview'};
  // Structural evidence supports an asset smoke test, with no shape or anatomical rating.
  const neutral=poseScope('neutral');
  passport.preview=Object.fromEntries(['pose','png','project','camera'].map(feature=>[feature,qualityDecision(passport,feature,neutral)]));
  passport.validatedFunctions=[...new Set(coverage.filter(r=>r.feature!=='asset'&&
    qualityDecision(passport,r.feature,r.scope).status==='cleared').map(r=>r.feature))];
  passport.technicalStatus=checks.some(r=>r.compatibility.status==='compatible'&&r.status==='fail'&&r.scope.kind==='asset')
    ?'blocked':passport.validatedFunctions.length?'cleared-for-listed-functions':coverage.length?'restricted':'unverified';
  return passport;
}

export function recommendPreview(passports,{feature='pose',scope=poseScope('neutral'),representation=null}={}){
  const order={cleared:0,restricted:1,unverified:2,blocked:3};
  return passports.filter(p=>!representation||p.profile.representation===representation).map(p=>{
    const decision=qualityDecision(p,feature,scope);
    return {id:p.character.id,name:p.character.name,status:decision.status,functions:p.validatedFunctions,
      experimental:decision.experimental,representation:p.profile.representation,notes:p.notes,
      suitability:decision.status==='cleared'?'creative-test':decision.status==='restricted'?'experimental':'not-yet-suitable'};
  }).sort((a,b)=>order[a.status]-order[b.status]||b.functions.length-a.functions.length);
}

// Report links preserve context; AOE/AVE/ASR reports are not preview workflow receipts.
export function intelligenceReference(report,character,digest){
  if(!sha256(digest)||character.rig?.type!=='mpfb'||!sha256(character.modelFingerprint)||!character.batchFingerprint)return null;
  const isRun=report?.format==='atelier-optimization-run'&&[1,2,3,4,5].includes(report.version);
  if(isRun&&report.master?.sha256Before===character.modelFingerprint&&report.master.sha256After===character.modelFingerprint&&
    report.baseline?.fingerprint===character.batchFingerprint){
    return {kind:'aoe-ave',engine:report.engine,digest,status:report.status,scope:'batch-only',
      openAnatomicalQuestions:report.originalQuestions?.replayedOpen??null,anatomicalAssessment:'unassessed'};
  }
  const asr=report?.format==='atelier-smart-review-report'&&[1,2].includes(report.version);
  if(asr&&report.scope?.fingerprint===character.batchFingerprint&&report.scope?.modelSha256===character.modelFingerprint)
    return {kind:'asr',digest,status:'linked',scope:'batch-only',anatomicalAssessment:'unassessed'};
  return null;
}
