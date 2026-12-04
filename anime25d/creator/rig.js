import { bodyRoles, defaultOrder, validateLayers, visibleLayers } from './layers.js';
import { createMeshBuilder, layerBounds } from './rig-mesh.js';
import { buildJoints, rigProfiles } from './rig-weights.js';
import { requireInput } from './zip.js';
import { localRigSource, rigPath, rigUrl } from './portable.js';
import { packageFormat } from './package.js';

const modelId = 'creator-draft';

function localAssets() {
  const documents = new Map(), images = new Map(), imagePaths = new Map();
  function checked(map, path) {
    const value = map.get(path);
    requireInput(value, 'Datei fehlt im lokalen Rig: ' + path);
    return value;
  }
  return {
    documents,
    images,
    json(path, value) {
      documents.set(path, value);
      return rigUrl(path);
    },
    png(path, blob) {
      requireInput(blob, 'Bilddatei des Rigs fehlt: ' + path);
      if (path.includes('/') && imagePaths.has(blob)) return imagePaths.get(blob);
      images.set(path, blob);
      imagePaths.set(blob, path);
      return path;
    },
    source: localRigSource(path => checked(documents, path), path => checked(images, path))
  };
}

function generatedLayers(drawing, points, profiles, mesh, assets) {
  const clothing = {};
  const diagnosticLayers = new Map();
  const layers = visibleLayers(drawing).map(layer => {
    const id = 'layer-' + drawing.layers.indexOf(layer);
    const image = assets.png('images/' + id + '.png', layer.blob);
    const { role, rect, box } = layer;
    const isHeadLayer = role === 'face' || role === 'hair';
    const profile = profiles.get(role) ?? (isHeadLayer ? { bone: 'head', zones: [] } :
      profiles.get(rect[1] + (box[1] + box[3]) / 2 < points.torso[1] ? 'torso' : 'pelvis'));
    if (role === 'clothing') clothing[id] = layer.label.split('/').at(-1).replace(/\.png$/i, '');
    if (profiles.has(role)) diagnosticLayers.set(id, role);
    return { id, image, element: id, kind: isHeadLayer || role === 'clothing' ? role : 'body',
      bone: profile.bone, depthSlot: profile.depthSlot, order: layer.order ?? defaultOrder(role),
      bounds: layerBounds(layer, drawing.artboard), mesh: mesh.generate(layer, profile) };
  });
  return { layers, clothing, diagnosticLayers };
}

function originalLayers(drawing, assets) {
  const clothing = {};
  const diagnosticLayers = new Map();
  const layers = drawing.native.layers.map((layer, i) => {
    if (layer.kind === 'clothing') {
      const label = drawing.manifest.clothing?.[layer.id];
      clothing[layer.id] = typeof label === 'string' && label.trim() && label.length <= 240 ? label : layer.id.replaceAll('-', ' ');
    }
    if (layer.kind === 'body') {
      diagnosticLayers.set(layer.id, bodyRoles.some(role => role.id === layer.element) ? layer.element : null);
    }
    return { ...layer, image: assets.png('images/authored-' + i + '.png', drawing.layers[i].blob) };
  });
  return { layers, clothing, diagnosticLayers };
}

function correctionsFor(drawing, profiles, mesh, assets) {
  const layers = [], rules = [];
  let unmatched = 0;
  for (const layer of drawing.layers.filter(item => item.role === 'corrections')) {
    const file = layer.label.split('/').at(-1);
    const match = /^(elbow_bent|knee_bent|shoulder_raised)[_-]([lr])\.png$/i.exec(file);
    if (!match) { unmatched++; continue; }
    const [, kind, direction] = match.map(value => value.toLowerCase());
    const side = direction === 'r' ? 'left' : 'right';
    const arm = side + 'Arm', elbow = side + 'Elbow';
    const thigh = side + 'Thigh', knee = side + 'Knee';
    const isKnee = kind === 'knee_bent';
    const isShoulder = kind === 'shoulder_raised';
    const id = 'correction-' + layers.length;
    const profile = profiles.get((isKnee ? 'shin-' : 'upper-arm-') + direction);
    const bone = isKnee ? knee : isShoulder ? arm : elbow;
    const vectors = isKnee ? [[thigh, knee], [knee, side + 'Foot']] :
      isShoulder ? [['head', 'torso'], [arm, elbow]] : [[arm, elbow], [elbow, side + 'Hand']];
    layers.push({ id, image: assets.png('images/' + id + '.png', layer.blob), kind: 'correction', element: id,
      bone, order: layer.order ?? 47, bounds: layerBounds(layer, drawing.artboard), mesh: mesh.generate(layer, profile) });
    rules.push({ layer: id, when: [{ metric: 'angle', space: '3d', vectors, fade: isShoulder ? [55, 100] : [60, 105] }] });
  }
  return { url: layers.length ? assets.json('automatic-corrections.json', {
    format: 'atelier-anime25d-layer-set', version: 1, model: modelId, artboard: drawing.artboard, layers, rules
  }) : undefined, unmatched };
}

function authoredExtensions(drawing, assets, points) {
  const extensions = {};
  const oldHead = drawing.native?.joints.head.position;
  const baseHead = oldHead ? [oldHead[0] + drawing.artboard.originX, drawing.artboard.originY - oldHead[1]] : null;
  const declaredId = drawing.manifest.modelId ?? Object.values(drawing.extensions)[0]?.data.model;
  const ignored = [];
  for (const [type, { images, data }] of Object.entries(drawing.extensions)) {
    if (!declaredId || data.model !== declaredId) { ignored.push(type); continue; }
    const manifest = { ...data, model: modelId };
    if (type === 'eyeGaze') {
      manifest.atlas = assets.png('eye-atlas.png', drawing.extensionFiles.get(images[0]));
    } else {
      manifest.layers = data.layers.map((layer, i) => ({ ...layer,
        image: assets.png('images/' + type + '-' + i + '.png', drawing.extensionFiles.get(images[i])) }));
      if (baseHead && baseHead.every((value, i) => data.rigHeadPivotPx?.[i] === value)) {
        // Authored layers keep their canvas coordinates while the local bind origin moves.
        manifest.rigHeadPivotPx = points.head;
      }
    }
    extensions[type] = assets.json(type + '.json', manifest);
  }
  return { extensions, ignored };
}

export function prepareDraftRig(drawing, markers) {
  const { errors } = validateLayers(drawing);
  requireInput(!errors.length, errors[0]);
  const points = Object.fromEntries(Object.entries(markers).map(([id, entry]) => [id, entry.position]));
  const options = drawing.manifest.rigOptions;
  const torsoShoulderRadius = options?.torsoShoulderRadius ?? 1;
  requireInput(Number.isFinite(torsoShoulderRadius) && torsoShoulderRadius >= .25 && torsoShoulderRadius <= 1,
    'Der Schulterradius für das Rumpfmesh muss zwischen 0,25 und 1 liegen.');
  const assets = localAssets();
  const mesh = createMeshBuilder(drawing.artboard);
  try {
    const { profiles, tips } = drawing.native ? {} : rigProfiles(drawing, points, torsoShoulderRadius);
    const joints = buildJoints(drawing, points, tips);
    const { layers, clothing, diagnosticLayers } = drawing.native ? originalLayers(drawing, assets) : generatedLayers(drawing, points, profiles, mesh, assets);
    const manifest = assets.json('rig.json', {
      format: 'atelier-anime25d', version: 1, view: 'front', name: drawing.name,
      credits: drawing.native?.credits ?? { author: 'Lokal importiert', license: 'Entwurf' },
      artboard: drawing.artboard, joints, layers
    });
    const { extensions, ignored } = authoredExtensions(drawing, assets, points);
    const correction = !drawing.native && !extensions.poseCorrections
      ? correctionsFor(drawing, profiles, mesh, assets) : {};
    const articulatedFeet = typeof options?.articulatedFeet === 'boolean' ? options.articulatedFeet : Boolean(joints.leftAnkle);
    const headMinScale = options?.headMinScale ?? (joints.leftAnkle ? .8 : 0);
    requireInput(Number.isFinite(headMinScale) && headMinScale >= 0 && headMinScale <= 1,
      'Die minimale Kopfskalierung im Paket muss zwischen 0 und 1 liegen.');
    const authored = Object.fromEntries(Object.entries(extensions).map(([type, url]) => [type, rigPath(url)]));
    const corrections = extensions.poseCorrections ?? correction.url;
    const packageManifest = {
      format: packageFormat, version: 1, view: 'front', name: drawing.name, modelId,
      bodyManifest: rigPath(manifest), artboard: drawing.artboard, jointsPx: points, clothing,
      rigOptions: { articulatedFeet, headMinScale, ...(torsoShoulderRadius < 1 ? { torsoShoulderRadius } : {}) },
      extensions: corrections ? { ...authored, poseCorrections: rigPath(corrections) } : authored
    };
    if (drawing.aiAdoptions?.length) packageManifest.aiAdoptions = drawing.aiAdoptions;
    const manualJoints = Object.keys(markers).filter(id => markers[id].source === 'Bearbeitet');
    if (manualJoints.length) packageManifest.manualJoints = manualJoints;
    if (!drawing.native) {
      packageManifest.authoring = {
        extensions: authored,
        layers: drawing.layers.map((layer, i) => ({
          path: assets.png('images/source-' + i + '.png', layer.blob),
          label: layer.label, role: layer.role, rect: layer.rect, order: layer.order
        }))
      };
    }
    return { modelId, model: { label: drawing.name, manifest, clothing: Object.keys(clothing).length ? clothing : undefined,
      ...extensions, poseCorrections: corrections, articulatedFeet, headMinScale },
      source: assets.source, diagnosticLayers, diagnosticKey: drawing, native: Boolean(drawing.native), ignored,
      libraryId: drawing.manifest.modelId, editing: drawing.editing, packageSettings: drawing.manifest.settings,
      packageData: { manifest: packageManifest, documents: assets.documents, images: assets.images },
      skippedAddons: drawing.extensionErrors.length, unmatchedCorrections: correction.unmatched ?? 0 };
  } finally {
    mesh.release();
  }
}
