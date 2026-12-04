import { BufferGeometry, Float32BufferAttribute, LineBasicMaterial, LineSegments, OrthographicCamera, Scene, Color, Vector3 } from 'three';
import { createDemoFigure } from './demo-figure.js';
import { createAssetRetargeter, createRigProjection } from './rig-map.js';
import { loadCharacterAsset } from './character-asset.js';
import { faceAttachments } from './face-settings.js';
import { bindPoseCorrections } from './pose-corrections.js';
import { bindLimbVariants, NO_LIMB_OVERRIDES } from './limb-variants.js';
import { DEFAULT_ANIME_GAZE, loadEyeGaze } from './eye-gaze.js';
import { DEFAULT_HAIR_MOTION, bindHairMotion } from './hair-motion.js';
import { dominantJoint, layerJoints } from '../studio-joints.mjs';

const openBoneURL = 'https://esm.sh/@openbone/three@0.4.13?bundle&external=three';
const minFrameWidth = 310;

export async function createAnimeViewport({ bones, hips, modelId, model, source, diagnosticLayers }) {
  const { OpenBoneObject3D, prepareTexture } = await import(openBoneURL);
  const createRigDiagnostics = diagnosticLayers && (await import('./creator/rig-diagnostics.js')).createRigDiagnostics;
  const { asset, order, depth, rig, credits, hairIds, hairPreviewError, hairMotionProfile,
    expressionConfig, faceExpressionsError, correctionRules, correctionError, variants = [] } = model?.manifest
    ? await loadCharacterAsset(model.manifest, prepareTexture, {
      modelId, hairPreview: model.hairPreview, faceExpressions: model.faceExpressions, poseCorrections: model.poseCorrections, source
    })
    : createDemoFigure(prepareTexture);
  let figure;
  let applyGaze;
  let eyeGazeError = false;
  if (model?.eyeGaze && expressionConfig) {
    try {
      applyGaze = await loadEyeGaze(model.eyeGaze, modelId, expressionConfig, asset.textures, source);
    } catch {
      eyeGazeError = true;
    }
  }
  try {
    figure = await OpenBoneObject3D.from(asset, { scripts: 'none', audio: false, depthTest: false });
  } catch (error) {
    for (const texture of asset.textures.values()) texture.dispose();
    throw error;
  }

  const scene = new Scene();
  const background = new Color('#1a1f2c');
  scene.background = background;
  scene.add(figure);
  const camera = new OrthographicCamera(-330, 330, 305, -305, .1, 100);
  camera.position.z = 20;
  const diagnostics = createRigDiagnostics?.(figure, asset.textures, diagnosticLayers, scene);
  const projection = createRigProjection(bones, hips, {
    articulatedFeet: model?.articulatedFeet, stabilizeLimbs: rig?.has('leftWrist'),
    trackLandmarks: Boolean(correctionRules || diagnostics || variants.length), trackVariantAxes: Boolean(variants.length)
  });
  const applyCorrections = bindPoseCorrections(figure.skeleton.drawOrder, correctionRules);
  const applyVariants = bindLimbVariants(figure.skeleton.drawOrder, variants);
  const retarget = rig && createAssetRetargeter(rig, model?.headMinScale);
  const clothingSlots = figure.skeleton.drawOrder.filter(slot => Object.hasOwn(model?.clothing ?? {}, slot.data.id));
  const hairSlots = figure.skeleton.drawOrder.filter(slot => hairIds?.has(slot.data.id));
  const motion = bindHairMotion(figure.skeleton, hairMotionProfile);
  const faceSlots = figure.skeleton.drawOrder.filter(slot => expressionConfig?.slots.has(slot.data.id));
  for (const slot of hairSlots) slot.attachmentName = null;

  const guideGeometry = new BufferGeometry();
  // One spine chain and four limb chains.
  const guidePoints = new Float32BufferAttribute(new Float32Array(18 * 6), 3);
  guideGeometry.setAttribute('position', guidePoints);
  const guideMaterial = new LineBasicMaterial({ color: '#a9eff5', opacity: .86, transparent: true, depthTest: false });
  const guide = new LineSegments(guideGeometry, guideMaterial);
  guide.frustumCulled = false;
  guide.renderOrder = 100;
  scene.add(guide);

  let aspect = 1;
  let frameWidth = minFrameWidth;
  let frameCenterX = 0;
  let frameBottom = asset.doc.originY - asset.doc.height;
  let frameTop = asset.doc.originY;
  let panX = 0, panY = 0;
  let wireframeVisible = false;
  let renderedFrames, renderedLandmarks;
  let pixelReader;

  function pickLimb(point) {
    camera.updateMatrixWorld();
    const { x, y } = new Vector3(point.x,point.y,0).unproject(camera);
    for (const item of figure.skeleton.drawList().reverse()) {
      const { indices, vertices, uvs, attachment } = item;
      const texture = asset.textures.get(item.texture?.id ?? item.texture);
      if (item.clip || (item.texture && !texture)) continue;
      for (let i=0;i<indices.length;i+=3) {
        const triangle = [indices[i],indices[i+1],indices[i+2]];
        const [[ax,ay],[bx,by],[cx,cy]] = triangle.map(n=>[vertices[2*n],vertices[2*n+1]]);
        const det = (bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
        if (Math.abs(det)<1e-8) continue;
        const wb = ((x-ax)*(cy-ay)-(cx-ax)*(y-ay))/det;
        const wc = ((bx-ax)*(y-ay)-(x-ax)*(by-ay))/det;
        const barycentric = [1-wb-wc,wb,wc];
        if (barycentric.some(weight=>weight<0)) continue;
        const image=texture?.image;
        if (image?.width) {
          const sample = axis => triangle.reduce((sum,n,j)=>sum+uvs[2*n+axis]*barycentric[j],0);
          if (!pixelReader) {
            const canvas = document.createElement('canvas');canvas.width=canvas.height=1;
            pixelReader = canvas.getContext('2d',{willReadFrequently:true});
          }
          try {
            pixelReader.clearRect(0,0,1,1);
            pixelReader.drawImage(image,Math.min(image.width-1,Math.floor(sample(0)*image.width)),
              Math.min(image.height-1,Math.floor(sample(1)*image.height)),1,1,0,0,1,1);
            if (pixelReader.getImageData(0,0,1,1).data[3]<32) continue;
          } catch { return null; }
        }
        const influences=new Map();
        if (!attachment.weights) return layerJoints.get(item.slot.bone.data.id);
        triangle.forEach((vertex,j)=>{
          for (const {bone,weight} of attachment.weights[vertex]??[]) {
            const id=layerJoints.get(bone);
            if (id) influences.set(id,(influences.get(id)??0)+weight*barycentric[j]);
          }
        });
        return dominantJoint(influences);
      }
    }
    return null;
  }

  function resize(width, height) {
    if (width && height) aspect = width / height;
    const halfHeight = Math.max((frameTop - frameBottom) / 2, frameWidth / (aspect * 2));
    camera.position.x = frameCenterX + 2 * halfHeight * aspect * panX / 100;
    camera.position.y = (frameBottom + frameTop) / 2 + 2 * halfHeight * panY / 100;
    camera.left = -halfHeight * aspect;
    camera.right = halfHeight * aspect;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
  }

  return {
    modelId,
    label: model?.viewportLabel ?? model?.label ?? asset.doc.name,
    credits,
    hairPreview: hairSlots.length > 0,
    hairPreviewError,
    hairMotion: Boolean(motion),
    faceExpressions: faceSlots.length > 0,
    faceExpressionsError,
    eyeGaze: Boolean(applyGaze),
    eyeGazeError,
    correctionCount: correctionRules?.size ?? 0,
    correctionError,
    variants,
    jointFrames: () => renderedFrames,
    guideCamera: camera,
    sampleFrames() { const source=projection();return (retarget?retarget(source):source).frames; },
    pickLimb,
    resize,
    setFrontView(zoom, x, y) {
      camera.zoom = zoom / 100;
      panX = x;
      panY = y;
      resize();
    },
    setBackground(color) {
      scene.background = color === null ? null : background.set(color);
    },
    diagnostics: diagnostics && {
      neutral: () => diagnostics.neutral(renderedFrames, renderedLandmarks),
      analyze: (baseline, isNeutral) => diagnostics.analyze(renderedFrames, renderedLandmarks, baseline, isNeutral),
      position(id) {
        const point = renderedFrames?.get(id);
        if (!point) return;
        return [100 * (point.x - camera.position.x - camera.left) / (camera.right - camera.left),
          100 * (camera.position.y + camera.top - point.y) / (camera.top - camera.bottom)];
      }
    },
    update({ showRig, showWireframe, clothing, showHair, face, blinking, gaze = DEFAULT_ANIME_GAZE,
      hairMotion = DEFAULT_HAIR_MOTION, limbVariants = NO_LIMB_OVERRIDES }) {
      const source = projection();
      const { frames, order: dynamic, chains, warning } = retarget ? retarget(source) : source;
      renderedFrames = frames;
      renderedLandmarks = source.landmarks;
      // The source 3D hierarchy has already solved the pose. Supply its projected
      // world frames while OpenBone evaluates the attachment weights.
      for (const bone of figure.skeleton.bones) bone.world = frames.get(bone.data.id);
      for (const slot of clothingSlots) {
        slot.attachmentName = clothing?.[slot.data.id] === false ? null : slot.data.attachment;
      }
      for (const slot of hairSlots) slot.attachmentName = showHair ? slot.data.attachment : null;
      if (motion) {
        const head = frames.get('head');
        motion.setTarget(head, source.headFacing, (head.x - frames.get('torso').x) / asset.doc.width, showHair, hairMotion);
      }
      if (faceSlots.length) {
        const attachments = faceAttachments(expressionConfig, face, blinking, Boolean(applyGaze && (gaze.x || gaze.y)));
        applyGaze?.(attachments, gaze);
        for (const slot of faceSlots) slot.attachmentName = attachments?.[slot.data.id] ?? null;
      }
      applyCorrections?.(source.landmarks);
      applyVariants?.(source.landmarks, limbVariants);
      const rank = id => retarget ? (depth[id] ? dynamic[depth[id]] + order[id] / 10000 : order[id])
        : dynamic[id] ?? order[id];
      figure.skeleton.drawOrder.sort((a, b) => rank(a.data.id) - rank(b.data.id));
      figure.redraw();

      frameWidth = minFrameWidth;
      frameBottom = asset.doc.originY - asset.doc.height;
      frameTop = retarget ? asset.doc.originY : Math.max(asset.doc.originY, frames.get('head').y + 147);
      guide.visible = showRig;
      let i = 0;
      for (const chain of chains) {
        if (!retarget) for (const point of chain) {
          frameWidth = Math.max(frameWidth, 2 * (Math.abs(point.x) + 58));
          frameBottom = Math.min(frameBottom, point.y - 30);
          frameTop = Math.max(frameTop, point.y + 38);
        }
        for (let n = 1; n < chain.length; n++) {
          for (const point of [chain[n - 1], chain[n]]) guidePoints.setXYZ(i++, point.x, point.y, 1);
        }
      }
      if (retarget) {
        let left = -asset.doc.originX, right = asset.doc.width - asset.doc.originX;
        for (const { geometry } of figure.children) {
          const position = geometry.getAttribute('position');
          for (let j = 0; j < geometry.drawRange.count; j++) {
            const index = geometry.index.getX(j);
            const x = position.getX(index), y = position.getY(index);
            left = Math.min(left, x - 16);
            right = Math.max(right, x + 16);
            frameBottom = Math.min(frameBottom, y - 16);
            frameTop = Math.max(frameTop, y + 16);
          }
        }
        frameWidth = right - left;
        frameCenterX = (left + right) / 2;
      }
      guideGeometry.setDrawRange(0, i);
      guidePoints.needsUpdate = true;
      resize();
      wireframeVisible = Boolean(showWireframe);
      diagnostics?.setWireframe(wireframeVisible);
      return warning;
    },
    advance(dt) {
      if (motion?.advance(dt)) figure.redraw();
    },
    resetHairMotion() {
      if (!motion) return;
      motion.reset();
      figure.redraw();
    },
    render(renderer, includeGuides = true) {
      if (includeGuides) { renderer.render(scene, camera); return; }
      const showRig = guide.visible;
      guide.visible = false;
      if (wireframeVisible) diagnostics?.setWireframe(false);
      try { renderer.render(scene, camera); }
      finally {
        guide.visible = showRig;
        if (wireframeVisible) diagnostics?.setWireframe(true);
      }
    },
    dispose() {
      figure.dispose();
      for (const texture of asset.textures.values()) texture.dispose();
      guideGeometry.dispose();
      guideMaterial.dispose();
      diagnostics?.dispose();
      scene.clear();
    }
  };
}
