import { assetUrl } from '../edition.mjs';
import { animeModels } from '../anime25d/catalog.js';

export const models3d={
  mannequin:{label:'Gliederpuppe'},
  realistic:{label:'Realistisch · Männlich',url:assetUrl('models/realistic.vrm').href},
  'realistic-female':{label:'Realistisch · Weiblich',url:assetUrl('models/realistic-female.vrm').href},
  anime:{label:'Anime/Manga · Weiblich',url:assetUrl('models/anime.vrm').href,toon:true},
  'anime-male':{label:'Anime/Manga · Männlich',url:assetUrl('models/anime-male.vrm').href,toon:true},
};

const root=new URL('../',import.meta.url);
const common=['index.html','app.js','style.css','edition.mjs','limb-pose.js','studio-gizmo.js','studio-joints.mjs','pose-library.js','pose-library-rig.js',
  'studio-light.js','studio-poses.mjs','pose-sides.mjs','camera-studio.mjs','studio-materials.js',
  'personal-characters.mjs','character-library.js','reference-pose.mjs','reference-pose-ui.js',
  'anatomy/project-envelope.mjs','anatomy/creative-preview-panel.mjs'];
const vrm=['vrm-character.js','vrm-local.js','anatomy/vrm-container.mjs','vrm-motion.js','vrm-proportions.js',
  'vrm-wardrobe.js','vrm-body-shapes.js','cloth-gravity.js','appearance-materials.js','appearance-settings.js',
  'face-settings.js'];
const anime=['anime25d/viewport.js','anime25d/character-asset.js','anime25d/rig-map.js','anime25d/demo-figure.js',
  'anime25d/pose-corrections.js','anime25d/limb-variants.js','anime25d/hair-motion.js','anime25d/eye-gaze.js',
  'anime25d/face-settings.js','anime25d/appearance-settings.js','anime25d/catalog.js'];
export const previewCatalog=[
  ...Object.entries(models3d).map(([id,m])=>({
    id,name:m.label,style:id.startsWith('realistic')?'realistic':null,representation:'3d',
    modelVersion:'bundled-1',rig:{type:m.url?'vrm-humanoid':'atelier-procedural',version:m.url?'gltf2-humanoid':'1'},
    ...(m.url?{asset:new URL(m.url,root)}:{}),
    pipeline:[...common,...(m.url?vrm:[])],
    metadataSource:m.url?'built-in-model-catalog':'atelier-procedural',
    notes:m.url?['Freigabe gilt für den geprüften Darstellungs- und Posezustand.']:
      ['Prozedurale Zeichenreferenz. Gelenkanzeige und bewusste Segmenttrennung gehören zum Modell.']
  })),
  ...Object.entries(animeModels).map(([id,m])=>({
    id,name:m.label,style:id==='studio-demo'?null:'classic-anime',representation:'2.5d',
    modelVersion:'bundled-1',rig:{type:'openbone',version:'1'},
    ...(m.manifest?{asset:m.manifest}:{}),
    extras:[m.hairPreview,m.faceExpressions,m.poseCorrections,m.eyeGaze].filter(Boolean),
    pipeline:[...common,...anime],metadataSource:'atelier-2.5d-catalog',
    notes:['Geprüft wird die Vorderansicht. Überdeckungen und transparente Bereiche sind Teil des Ebenenmodells.']
  }))
];
export const projectRoot=root;
