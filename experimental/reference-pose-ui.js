import { detectDrawingPose } from './anime25d/ai/model-loader.js';
import { interpretReference, landmarkJoints, readReferenceObservation, segmentGroups } from './reference-pose.mjs';

const maxFile = 16 * 1024 * 1024;
const maxPixels = 25_000_000;
const imageError = 'Wähle ein JPEG-, PNG- oder lesbares HEIC/HEIF-Bild bis 16 MiB und 25 Megapixel.';
const heifBrands = new Set(['heic','heix','hevc','hevx','heim','heis','hevm','hevs','mif1','msf1']);

function heifSize(view) {
  const tag = offset => String.fromCharCode(...new Uint8Array(view.buffer, offset, 4));
  function* boxes(start, end) {
    for (let offset=start;offset+8<=end;) {
      const length = view.getUint32(offset);
      if (length<8 || offset+length>end) return;
      yield { type:tag(offset+4),start:offset+8,end:offset+length };
      offset+=length;
    }
  }
  const [type] = boxes(0, view.byteLength);
  if (type?.type!=='ftyp' || type.end-type.start<8 || !heifBrands.has(tag(type.start))) return null;
  for (const meta of boxes(type.end, view.byteLength)) {
    if (meta.type!=='meta') continue;
    const sizes=[];
    for (const properties of boxes(meta.start+4,meta.end)) {
      if (properties.type!=='iprp') continue;
      for (const container of boxes(properties.start,properties.end)) {
        if (container.type!=='ipco') continue;
        for (const entry of boxes(container.start,container.end)) {
          if (entry.type==='ispe' && entry.end-entry.start>=12) sizes.push([view.getUint32(entry.start+4),view.getUint32(entry.start+8)]);
        }
      }
    }
    if (sizes.length) return [Math.max(...sizes.map(([w])=>w)),Math.max(...sizes.map(([,h])=>h))];
  }
  return null;
}

export function referenceImageSize(buffer) {
  const view=new DataView(buffer);
  if (view.byteLength>=24 && view.getUint32(0)===0x89504e47 && view.getUint32(4)===0x0d0a1a0a &&
      view.getUint32(8)===13 && view.getUint32(12)===0x49484452) {
    return [view.getUint32(16),view.getUint32(20)];
  }
  if (view.byteLength>=4 && view.getUint16(0)===0xffd8) {
    for (let offset=2;offset+8<view.byteLength;) {
      if (view.getUint8(offset++)!==255) break;
      while (offset<view.byteLength-8 && view.getUint8(offset)===255) offset++;
      const marker=view.getUint8(offset++);
      if (marker===0xda || marker===0xd9) break;
      if (marker===0x01 || (marker>=0xd0 && marker<=0xd7)) continue;
      const length=view.getUint16(offset);
      if (length<2 || offset+length>view.byteLength) break;
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker) && length>=8) {
        return [view.getUint16(offset+5),view.getUint16(offset+3)];
      }
      offset+=length;
    }
  }
  return heifSize(view);
}

function drawLocalImage(file, canvas, longestSide) {
  return new Promise((resolve,reject) => {
    const url=URL.createObjectURL(file);
    const image=new Image();
    function finish(error) {
      URL.revokeObjectURL(url);
      image.onload=image.onerror=null;
      if (error) reject(error);
      else resolve();
    }
    image.onload=()=>{
      const width=image.naturalWidth, height=image.naturalHeight;
      if (!width || !height || width*height>maxPixels || Math.max(width,height)>8192) {
        finish(new Error(imageError));
        return;
      }
      const scale=Math.min(1,longestSide/Math.max(width,height));
      canvas.width=Math.max(1,Math.round(width*scale));
      canvas.height=Math.max(1,Math.round(height*scale));
      try { canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height); finish(); }
      catch (error) { finish(error); }
    };
    image.onerror=()=>finish(new Error('Dieses Bild lässt sich hier nicht lesen. Exportiere es aus Fotos als JPEG oder PNG und wähle es erneut.'));
    image.src=url;
  });
}

export function bindReferencePose(panel,{ fit, preview, discard, apply }) {
  const byId=id=>panel.querySelector('#'+id);
  const input=byId('referenceImage');
  const figure=byId('referenceCanvas');
  const canvas=figure.getContext('2d');
  const status=byId('referenceStatus');
  const detail=byId('referenceDetail');
  const analyze=byId('referenceAnalyze');
  const cancel=byId('referenceCancel');
  const take=byId('referenceApply');
  const show=byId('referencePreview');
  const mirror=byId('referenceMirror');
  let picture, controller, observation, fitResult, fileVersion=0, previewing=false;
  const message=text=>{ status.textContent=text; };

  function update() {
    show.disabled=take.disabled=!fitResult;
    cancel.disabled=!controller&&!previewing;
    analyze.disabled=!picture||Boolean(controller);
    mirror.disabled=Boolean(controller);
  }
  function stopPreview() {
    if (previewing) discard();
    previewing=false;
    show.textContent='Pose-Vorschau zeigen';
  }
  function draw() {
    if (!picture) return;
    const w=figure.width,h=figure.height;
    canvas.save();
    if (mirror.checked) {canvas.translate(w,0);canvas.scale(-1,1);}
    canvas.clearRect(0,0,w,h);
    canvas.drawImage(picture,0,0,w,h);
    canvas.restore();
    if (!observation) return;
    const cover=interpretReference(observation);
    const display = id => {
      const original=mirror.checked ? id.replace(/^(left|right)/,side=>side==='left'?'right':'left') : id;
      const p=observation.landmarks[landmarkJoints[original]];
      if (!p || p.x<0 || p.x>1 || p.y<0 || p.y>1) return null;
      return [(mirror.checked?1-p.x:p.x)*w,p.y*h];
    };
    canvas.lineWidth=2;
    for (const chain of segmentGroups) for (let i=1;i<chain.length;i++) {
      const [a,b]=chain.slice(i-1,i+1);
      const from=display(a),to=display(b);
      if (!from || !to) continue;
      canvas.strokeStyle=cover.joints[a]&&cover.joints[b]?'#acf5e2':'#ffd488';
      canvas.setLineDash(cover.joints[a]&&cover.joints[b]?[]:[4,4]);
      canvas.beginPath();canvas.moveTo(...from);canvas.lineTo(...to);canvas.stroke();
    }
    for (const id of Object.keys(landmarkJoints)) {
      const position=display(id);if (!position) continue;
      canvas.fillStyle=cover.joints[id]?'#acf5e2':'#ffd488';
      canvas.beginPath();canvas.arc(...position,3,0,2*Math.PI);canvas.fill();
    }
    canvas.setLineDash([]);
  }
  async function load(file) {
    const version=++fileVersion;
    controller?.abort();
    stopPreview();
    fitResult=observation=null;
    if (picture) picture.width=picture.height=1;
    picture=null;figure.hidden=true;
    figure.width=figure.height=1;
    detail.textContent=''; update();
    if (!file) return;
    message('Bild wird lokal vorbereitet …');
    try {
      if (!file.size || file.size>maxFile) throw Error(imageError);
      const size=referenceImageSize(await file.slice(0,2*1024*1024).arrayBuffer());
      if (!size || !size[0] || !size[1] || size[0]*size[1]>maxPixels || Math.max(...size)>8192) {
        throw Error(imageError+' Falls nötig, exportiere aus Fotos eine kleinere JPEG- oder PNG-Kopie.');
      }
      const resized=document.createElement('canvas');
      await drawLocalImage(file,resized,matchMedia('(pointer: coarse)').matches?640:768);
      if (version!==fileVersion) { resized.width=resized.height=1;return; }
      picture=resized;
      figure.width=picture.width;
      figure.height=picture.height;
      figure.hidden=false;draw();
      message('Referenz bereit. Starte die lokale Analyse.');
    } catch (error) { if (version===fileVersion) message(error.message); }
    finally { update(); }
  }
  function propose() {
    stopPreview();
    fitResult=null;
    if (!observation) {update();return;}
    observation={...observation,mirror:mirror.checked};
    draw();
    try {
      const result=fit(observation);
      if (result.status==='rejected') { message(result.reason);detail.textContent='';return; }
      fitResult=result;
      message(`Teilpose bereit · ${result.accepted.length} berücksichtigte Segmente. Prüfe die Vorschau.`);
      detail.textContent='Berücksichtigt · '+result.accepted.map(segment=>segment.from+'/'+segment.to).join(', ')+'\n'+
        result.limitations.join('\n') + (result.uncertain.length?'\nUnsicher oder abgeschnitten · '+result.uncertain.join(', '):'') +
        (result.skipped.length?'\nAusrichtung nicht passend · '+result.skipped.join(', '):'');
    } catch (error) { message(error.message); }
    finally { update(); }
  }
  input.addEventListener('change',()=>{const file=input.files[0];input.value='';void load(file);});
  panel.addEventListener('dragover',event=>{if(event.dataTransfer.types.includes('Files'))event.preventDefault();});
  panel.addEventListener('drop',event=>{event.preventDefault();void load(event.dataTransfer.files[0]);});
  analyze.addEventListener('click',async ()=>{
    if (!picture || controller) return;
    const task=new AbortController();
    controller=task;
    stopPreview();fitResult=observation=null;detail.textContent='';draw();update();
    message('Lokales Modell wird vorbereitet …');
    try {
      const result=await detectDrawingPose(picture,{signal:task.signal,onProgress(progress) {
        const note=progress.fallback?' · Browser-Ersatzmodus':'';
        if (progress.stage==='fallback') message('Die Analyse wechselt in den Browser-Ersatzmodus.');
        if (progress.stage==='runtime') message('Lokale Bildanalyse wird vorbereitet'+note+' …');
        if (progress.stage==='weights') message(`Lokales Modell wird geladen · ${progress.percent} %`);
        if (progress.stage==='initialize') message('WebAssembly wird gestartet'+note+' …');
        if (progress.stage==='detect') message('Eine Person wird lokal ausgewertet'+note+' …');
      }});
      if (task.signal.aborted) return;
      observation=readReferenceObservation({version:1,landmarks:result.landmarks,world:result.worldLandmarks,
        aspect:figure.width/figure.height,mirror:mirror.checked});
      if (!observation) { message('Keine einzelne Person sicher erkannt. Die Pose bleibt erhalten.');return; }
      propose();
    } catch (error) { if (!task.signal.aborted) message(error.message); }
    finally { if(controller===task)controller=null;update(); }
  });
  mirror.addEventListener('change',()=>{if(observation)propose();else draw();});
  cancel.addEventListener('click',()=>{
    controller?.abort();stopPreview();message('Vorschau beendet. Die Ausgangspose bleibt erhalten.');update();
  });
  show.addEventListener('click',()=>{
    if (!fitResult) return;
    if (previewing) stopPreview();
    else {
      try { preview(fitResult);previewing=true;show.textContent='Pose-Vorschau ausblenden'; }
      catch (error) { message(error.message); }
    }
    update();
  });
  take.addEventListener('click',()=>{
    if (!fitResult) return;
    try {
      apply(fitResult,observation);stopPreview();message('Teilpose übernommen. Unter „Eigene Posen“ kannst du sie benennen.');
    } catch (error) { message(error.message); }
    fitResult=null;update();
  });
  update();
  return { invalidate() { controller?.abort();stopPreview();fitResult=null;update();if(observation)message('Ziel oder Pose geändert. Analysiere erneut.'); } };
}
