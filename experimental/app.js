import { storageName } from './edition.mjs';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { applyLimbPose, fingerNames } from './limb-pose.js';
import { bindJointGizmo, createSurfacePicker, jointGeometry } from './studio-gizmo.js';
import { createPoseHistory, studioJoints } from './studio-joints.mjs';
import { fitReference, landmarkJoints, readReferenceObservation } from './reference-pose.mjs';
import { bindReferencePose } from './reference-pose-ui.js';
import { createStudioLight, LIGHT_DEFAULTS, LIGHT_FIELDS, LIGHT_PRESETS } from './studio-light.js';
import { createFacePanel, readFaceSettings } from './face-settings.js';
import { APPEARANCE_FIELDS, createAppearancePanel, readAppearance } from './appearance-settings.js';
import { softMakeupTexture } from './appearance-materials.js';
import { readWardrobe } from './vrm-wardrobe.js';
import { defaultAccessory, localAssetEntries, readAccessories, setAccessory } from './wardrobe-catalog.js';
import { createWardrobeAttachments, disposeWardrobeObject, matchingAccessories } from './wardrobe-attachments.js';
import { createLocalAssetSources, loadLocalWardrobeAsset } from './wardrobe-local.js';
import { createWardrobePanel } from './wardrobe-panel.js';
import { createLocalClothesPanel } from './wardrobe-clothes-panel.js';
import { CLOTHING_SLOTS, clothingSlotsOverlap, readLocalClothes, wearLocalClothing } from './wardrobe-clothes.js';
import { createHairPanel } from './wardrobe-hair.js';
import { createBodyShapePanel } from './body-shape-panel.js';
import { readBodyShapeSettings } from './vrm-body-shapes.js';
import { createPoseLibrary, readLibraryBookmark } from './pose-library.js';
import { createLibraryRig, libraryControls } from './pose-library-rig.js';
import { animeModels, DEFAULT_ANIME_MODEL, readAnimeClothing, readAnimeHiddenLayers, readAnimeModel } from './anime25d/catalog.js';
import { ANIME_FACE_PRESETS, readAnimeFace } from './anime25d/face-settings.js';
import { DEFAULT_ANIME_GAZE, readAnimeGaze } from './anime25d/eye-gaze.js';
import { readHairMotionSettings } from './anime25d/hair-motion.js';
import { DEFAULT_ANIME_APPEARANCE, legacyAnimeAppearance, readAnimeAppearance, readAnimeFigureAppearance } from './anime25d/appearance-settings.js';
import { deleteLocalCharacter, isLocalAnimeModel, listLocalCharacters, readLocalCharacter, renameLocalCharacter,
  saveLocalCharacter } from './anime25d/local-characters.js';
import { models3d, previewCatalog } from './anatomy/creative-preview-catalog.mjs';
import { bindCreativePreview } from './anatomy/creative-preview-panel.mjs';
import { canonical as qualityStateKey } from './anatomy/quality-gate-lite.mjs';
import { assertProjectEnvelope, readBodyProfiles, readFrontZoom } from './anatomy/project-envelope.mjs';
import { bindPersonalPoses } from './studio-poses.mjs';
import { oppositeSide, poseSideConvention, readAnatomicalPose, rigPoseKey, swapPoseSides } from './pose-sides.mjs';
import { defaultBackground, defaultFieldOfView, equivalentFocalLength, perspectiveDistance, perspectiveHeight,
  readBackground, readCameraPresets, readFieldOfView, readOrthographicHeight, readPan, readStudioCamera, viewDirection } from './camera-studio.mjs';
import { createClayView } from './studio-materials.js';
import { bindCharacterLibrary } from './character-library.js';
import { fingerprint, getOriginal, keepOriginal, makeCreativeArchive, openCreativeArchive, styles } from './personal-characters.mjs';

// ATELIER 3D — erster Prototyp. Alle Einstellungen bleiben lokal im Browser.
const STORAGE_KEY = storageName('atelier3d-prototyp-v1');
const IMPORTED_MODEL = 'imported';
const BODY_FIELDS = [
  { key: 'height', label: 'Gesamtgröße', min: 0.8, max: 1.2, step: 0.01, unit: '×' },
  { key: 'head', label: 'Kopfgröße', min: 0.75, max: 1.45, step: 0.01, unit: '×' },
  { key: 'shoulders', label: 'Schulterbreite', min: 0.75, max: 1.4, step: 0.01, unit: '×' },
  { key: 'chest', label: 'Brustumfang', min: 0.75, max: 1.35, step: 0.01, unit: '×' },
  { key: 'torso', label: 'Taillenbreite', min: 0.75, max: 1.35, step: 0.01, unit: '×' },
  { key: 'glutes', label: 'Gesäßumfang', min: 0.75, max: 1.35, step: 0.01, unit: '×' },
  { key: 'legs', label: 'Beinlänge', min: 0.8, max: 1.2, step: 0.01, unit: '×' }
];
const BASIC_POSE_FIELDS = [
  { key: 'headTurn', label: 'Kopf drehen', min: -80, max: 80, step: 1, unit: '°' },
  { key: 'headPitch', label: 'Kinn heben / senken', min: -50, max: 60, step: 1, unit: '°' },
  { key: 'headTilt', label: 'Kopf seitlich neigen', min: -45, max: 45, step: 1, unit: '°' },
  { key: 'torsoTurn', label: 'Oberkörper drehen', min: -45, max: 45, step: 1, unit: '°' },
  { key: 'leftArm', label: 'Arm links anheben', min: -30, max: 180, step: 1, unit: '°' },
  { key: 'rightArm', label: 'Arm rechts anheben', min: -30, max: 180, step: 1, unit: '°' },
  { key: 'leftElbow', label: 'Ellenbogen links', min: -5, max: 150, step: 1, unit: '°' },
  { key: 'rightElbow', label: 'Ellenbogen rechts', min: -5, max: 150, step: 1, unit: '°' },
  { key: 'leftLeg', label: 'Hüfte links beugen / strecken', min: -25, max: 125, step: 1, unit: '°' },
  { key: 'rightLeg', label: 'Hüfte rechts beugen / strecken', min: -25, max: 125, step: 1, unit: '°' },
  { key: 'leftKnee', label: 'Knie links', min: -5, max: 140, step: 1, unit: '°' },
  { key: 'rightKnee', label: 'Knie rechts', min: -5, max: 140, step: 1, unit: '°' }
];
const EXTRA_LIMB_FIELDS = [
  { key: 'leftArmForward', label: 'Arm links vor / zurück', min: -60, max: 180, step: 1, unit: '°' },
  { key: 'rightArmForward', label: 'Arm rechts vor / zurück', min: -60, max: 180, step: 1, unit: '°' },
  { key: 'leftArmTwist', label: 'Oberarm links drehen', min: -70, max: 90, step: 1, unit: '°' },
  { key: 'rightArmTwist', label: 'Oberarm rechts drehen', min: -70, max: 90, step: 1, unit: '°' },
  { key: 'leftForearmTwist', label: 'Unterarm links drehen', min: -90, max: 90, step: 1, unit: '°' },
  { key: 'rightForearmTwist', label: 'Unterarm rechts drehen', min: -90, max: 90, step: 1, unit: '°' },
  { key: 'leftLegSpread', label: 'Bein links seitlich führen', min: -25, max: 45, step: 1, unit: '°' },
  { key: 'rightLegSpread', label: 'Bein rechts seitlich führen', min: -25, max: 45, step: 1, unit: '°' },
  { key: 'leftHipTwist', label: 'Bein links aus der Hüfte drehen', min: -40, max: 45, step: 1, unit: '°' },
  { key: 'rightHipTwist', label: 'Bein rechts aus der Hüfte drehen', min: -40, max: 45, step: 1, unit: '°' }
];
const ANIME_TORSO_FIELDS = [
  { key: 'torsoPitch', label: 'Oberkörper vor / zurück neigen', min: -25, max: 70, step: 1, unit: '°' },
  { key: 'torsoTilt', label: 'Oberkörper seitlich neigen', min: -35, max: 35, step: 1, unit: '°' }
];
const KNEE_TWIST_FIELDS = ['left', 'right'].map((side, i) => ({
  key: side + 'KneeTwist', label: 'Knie ' + ['links', 'rechts'][i] + ' drehen', min: -20, max: 30, step: 1, unit: '°'
}));
const HAND_FIELDS = ['left', 'right'].map(side => [
  { key: side + 'WristBend', label: 'Hand beugen / strecken', min: -65, max: 75, step: 1, unit: '°' },
  { key: side + 'WristSide', label: 'Hand seitlich neigen', min: -20, max: 30, step: 1, unit: '°' },
  ...['Daumen', 'Zeigefinger', 'Mittelfinger', 'Ringfinger', 'Kleinfinger'].map((label, j) => ({
    key: side + fingerNames[j] + 'Curl', label: label + ' beugen', min: 0, max: 100, step: 1, unit: '%'
  }))
]);
const POSE_FIELDS = [...BASIC_POSE_FIELDS, ...ANIME_TORSO_FIELDS, ...EXTRA_LIMB_FIELDS, ...KNEE_TWIST_FIELDS, ...HAND_FIELDS.flat()];
const CHARACTER_FIELDS = [...BODY_FIELDS, ...POSE_FIELDS];
const HIP_FIELDS = new Map([['leftLeg', 'leftKnee'], ['rightLeg', 'rightKnee']]);
const POSE_OFFSETS = {
  headTurn: 0, headPitch: 0, headTilt: 0, torsoTurn: 0,
  torsoPitch: 0, torsoTilt: 0,
  ...Object.fromEntries([...EXTRA_LIMB_FIELDS, ...KNEE_TWIST_FIELDS, ...HAND_FIELDS.flat()].map(({ key }) => [key, 0]))
};
const DEFAULTS = {
  ...POSE_OFFSETS,
  ...LIGHT_DEFAULTS,
  animeTop: 'original',
  clothGravity: true,
  clothPaused: false,
  pngGuides: false,
  proportions: {},
  animeFrontZoom: 100,
  animePanX: 0, animePanY: 0,
  cameraPresets: [], transparentBackground: false, backgroundColor: defaultBackground, surfaceStyle: 'original',
  importedModel: null,
  personalCharacter: null,
  templateBackup: null,
  referencePose: null,
  libraryPose: null,
  displayMode: '3d', anime25dModel: DEFAULT_ANIME_MODEL, anime25dView: 'front', animeShowRig: false, animeLocalName: null,
  animeClothing: {},
  animeAppearance: {},
  model: 'mannequin', style: 'anime', height: 1, head: 1, shoulders: 1, torso: 1, legs: 1, chest: 1, glutes: 1,
  leftArm: 12, rightArm: 12, leftElbow: 0, rightElbow: 0,
  leftLeg: 0, rightLeg: 0, leftKnee: 0, rightKnee: 0,
  preset: 'neutral', showGrid: true, showJoints: true
};
const MODELS = models3d;
const PRESETS = Object.fromEntries(Object.entries({
  neutral: { leftArm: 12, rightArm: 12, leftElbow: 0, rightElbow: 0, leftLeg: 0, rightLeg: 0, leftKnee: 0, rightKnee: 0 },
  tpose: { leftArm: 90, rightArm: 90, leftElbow: 0, rightElbow: 0, leftLeg: 0, rightLeg: 0, leftKnee: 0, rightKnee: 0 },
  wave: { leftArm: 12, rightArm: 80, leftElbow: 0, rightElbow: 105, leftLeg: 0, rightLeg: 0, leftKnee: 0, rightKnee: 0 },
  step: { leftArm: 45, rightArm: 15, leftElbow: 25, rightElbow: 40, leftLeg: -25, rightLeg: 37, leftKnee: 40, rightKnee: 12 },
  relaxed: { leftArm: 7, rightArm: 10, leftElbow: 12, rightElbow: 17, rightKnee: 8, headTilt: 4 },
  raise: { leftArm: 136, rightArm: 15, leftElbow: 18 },
  sit: { leftArm: 18, rightArm: 18, leftElbow: 45, rightElbow: 45,
    leftLeg: 82, rightLeg: 82, leftKnee: 88, rightKnee: 88, leftLegSpread: 8, rightLegSpread: 8 },
  squat: { leftLeg: 55, rightLeg: 55, leftKnee: 90, rightKnee: 90, leftLegSpread: 12, rightLegSpread: 12,
    leftArmForward: 45, rightArmForward: 45, torsoPitch: 18 },
  turn: { torsoTurn: 15, headTurn: -10, leftElbow: 15 }
}).map(([id, pose]) => [id, swapPoseSides(pose)]));
const RIG_TEST_POSES = new Map([
  ['neutral', { label: 'Neutral', values: PRESETS.neutral }],
  ['wave', { label: 'Winken', values: PRESETS.wave }],
  ['raise', { label: 'Armhebung', values: { leftArm: 154, rightArm: 154, leftElbow: 8, rightElbow: 8 } }],
  ['squat', { label: 'Kniebeuge', values: { leftLeg: 68, rightLeg: 68, leftKnee: 108, rightKnee: 108,
    leftLegSpread: 14, rightLegSpread: 14, torsoPitch: 26, leftArmForward: 52, rightArmForward: 52 } }],
  ['step', { label: 'Schritt', values: PRESETS.step }],
  ['sit', { label: 'Aufrechter Sitz', values: { leftArm: 20, rightArm: 20, leftElbow: 25, rightElbow: 25,
    leftLeg: 91, rightLeg: 91, leftKnee: 96, rightKnee: 96, leftLegSpread: 11, rightLegSpread: 11 } }]
]);
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const deg = (n) => THREE.MathUtils.degToRad(n);
const localAnimeEntries = new Map();
const unavailableAnimePackages = new Map();
let localAnimeError = '';
try {
  for (const entry of await listLocalCharacters()) registerAnimeEntry(entry);
} catch {
  localAnimeError = 'Die lokale Figurenbibliothek kann in diesem Browser nicht geöffnet werden. ZIP-Dateien lassen sich im Assistenten weiterhin verwenden.';
}
const state = { ...DEFAULTS, faces: {}, appearances: {}, wardrobes: {}, accessories: {}, bodyShapes: {}, localClothes: {} };
let initialModel = DEFAULTS.model;
let initialCameraView;
let saveTimer;
let missingImportedModel = false;
let referencePreview = null;
try {
  const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  if (stored && typeof stored === 'object') {
    initialModel = readState(stored);
    initialCameraView = readStudioCamera(stored.cameraView);
  }
} catch (error) { console.warn('Gespeicherte Daten konnten nicht geladen werden.', error); }

function getPoseLimit(field, settings = state) {
  if (field.key.endsWith('KneeTwist')) {
    const kneeAngle = settings[field.key.replace('Twist', '')];
    const mobility = clamp(kneeAngle / 90, 0, 1);
    return { ...field, min: Math.round(field.min * mobility), max: Math.round(field.max * mobility) };
  }
  const knee = HIP_FIELDS.get(field.key);
  if (!knee) return field;
  // Approximate the gradual release of the hamstrings as the knee bends.
  const max = Math.round(THREE.MathUtils.lerp(90, field.max, clamp(settings[knee] / 90, 0, 1)));
  return { ...field, max };
}

function constrainCoupledJoints(settings = state) {
  for (const field of BASIC_POSE_FIELDS) {
    if (HIP_FIELDS.has(field.key)) settings[field.key] = Math.min(settings[field.key], getPoseLimit(field, settings).max);
  }
  for (const field of KNEE_TWIST_FIELDS) {
    const { min, max } = getPoseLimit(field, settings);
    settings[field.key] = clamp(settings[field.key], min, max);
  }
}

function readRangeValues(fields, input, target) {
  for (const { key, min, max } of fields) {
    const n = Number(input[key]);
    if (input[key] !== undefined && Number.isFinite(n)) target[key] = clamp(n, min, max);
  }
}

function readImportedInfo(input, convention) {
  if (typeof input?.name !== 'string' || !input.name || input.name.length > 255 ||
      !Number.isSafeInteger(input.size) || input.size <= 0) return null;
  const pose = {};
  if (input.pose && typeof input.pose === 'object') {
    readRangeValues(CHARACTER_FIELDS, readAnatomicalPose(input.pose, convention), pose);
    pose.libraryPose = readLibraryBookmark(input.pose.libraryPose);
    if (typeof input.pose.preset === 'string') pose.preset = input.pose.preset;
  }
  const sha256 = typeof input.sha256 === 'string' && /^[a-f0-9]{64}$/.test(input.sha256) ? input.sha256 : null;
  return { name: input.name, size: input.size, sha256, pose, cameraView: readStudioCamera(input.cameraView) };
}

function sameVrmFile(a, b) {
  return Boolean(a && b && a.size === b.size && (b.sha256 ? a.sha256 === b.sha256 : a.name === b.name));
}

function readState(input) {
  const pose = readAnatomicalPose(input, input.poseSideConvention);
  const activeModel = Object.hasOwn(MODELS, input.model) || input.model === IMPORTED_MODEL ? input.model : DEFAULTS.model;
  const displayedModel = state.model;
  Object.assign(state, DEFAULTS, { model: displayedModel });
  state.displayMode = input.displayMode === '2.5d' ? '2.5d' : '3d';
  state.anime25dModel = readAnimeModel(input.anime25dModel);
  state.animeLocalName = isLocalAnimeModel(state.anime25dModel)
    ? (localAnimeEntries.get(state.anime25dModel)?.name ?? characterName(input.animeLocalName)) : null;
  state.anime25dView = DEFAULTS.anime25dView;
  state.animeFrontZoom = readFrontZoom(input.animeFrontZoom);
  state.animePanX = readPan(input.animePanX);
  state.animePanY = readPan(input.animePanY);
  state.cameraPresets = readCameraPresets(input.cameraPresets);
  state.transparentBackground = input.transparentBackground === true;
  state.backgroundColor = readBackground(input.backgroundColor);
  state.surfaceStyle = input.surfaceStyle === 'clay' ? 'clay' : 'original';
  state.pngGuides = input.pngGuides === true;
  state.animeShowRig = input.animeShowRig === true;
  state.animeClothing = readAnimeClothing(input.animeClothing);
  state.animeAppearance = readAnimeAppearance(input);
  state.faces = {};
  state.appearances = {};
  state.bodyShapes = {};
  for (const [id, { bodyShapeProfile }] of Object.entries(MODELS)) {
    if (Object.hasOwn(input.appearances ?? {}, id)) state.appearances[id] = readAppearance(input.appearances[id]);
    if (bodyShapeProfile) {
      const shapes = readBodyShapeSettings(input.bodyShapes?.[id], bodyShapeProfile.fields);
      if (Object.keys(shapes).length) state.bodyShapes[id] = shapes;
    }
  }
  state.libraryPose = readLibraryBookmark(input.libraryPose);
  for (const [id, model] of Object.entries(MODELS)) {
    if (model.url && Object.hasOwn(input.faces ?? {}, id)) {
      state.faces[id] = readFaceSettings(input.faces[id]);
    }
  }
  state.importedModel = readImportedInfo(input.importedModel, input.poseSideConvention);
  state.referencePose = readReferenceObservation(input.referencePose);
  const personal = input.personalCharacter;
  if (typeof personal?.id === 'string' && /^character-[a-f0-9-]{36}$/.test(personal.id) && styles.has(personal.style)) {
    state.personalCharacter = { id: personal.id, style: personal.style, name: characterName(personal.name) };
    const backup=input.templateBackup;
    if (backup?.model === (state.displayMode==='2.5d'?state.anime25dModel:activeModel) &&
        backup?.settings && typeof backup.settings==='object') state.templateBackup=backup;
  }
  const wardrobeModels = state.importedModel ? [...Object.keys(MODELS), IMPORTED_MODEL] : Object.keys(MODELS);
  state.proportions = readBodyProfiles(input.proportions, BODY_FIELDS, wardrobeModels, activeModel, input);
  state.accessories = readAccessories(input.accessories, wardrobeModels);
  state.localClothes = readLocalClothes(input.localClothes, Object.keys(MODELS).filter(id =>
    MODELS[id].bodyShapeProfile?.createWardrobe));
  if (state.importedModel && Object.hasOwn(input.faces ?? {}, IMPORTED_MODEL)) {
    state.faces[IMPORTED_MODEL] = readFaceSettings(input.faces[IMPORTED_MODEL]);
  }
  if (state.importedModel && Object.hasOwn(input.appearances ?? {}, IMPORTED_MODEL)) {
    state.appearances[IMPORTED_MODEL] = readAppearance(input.appearances[IMPORTED_MODEL]);
  }
  state.lightEnabled = input.lightEnabled === true;
  if (typeof input.lightColor === 'string' && /^#[0-9a-f]{6}$/i.test(input.lightColor)) {
    state.lightColor = input.lightColor;
  }
  state.animeTop = input.animeTop === 'short' ? 'short' : DEFAULTS.animeTop;
  state.wardrobes = {};
  for (const id of ['anime', 'realistic-female']) {
    if (input.wardrobes?.[id] || (id === 'anime' && state.animeTop === 'short')) {
      state.wardrobes[id] = readWardrobe(input.wardrobes?.[id],
        id === 'anime' ? state.animeTop : undefined, MODELS[id].bodyShapeProfile?.wardrobeLabels);
    }
  }
  state.animeTop = ['original', 'short'].includes(state.wardrobes.anime?.top)
    ? state.wardrobes.anime.top : DEFAULTS.animeTop;
  state.clothGravity = typeof input.clothGravity === 'boolean' ? input.clothGravity : DEFAULTS.clothGravity;
  state.clothPaused = input.clothPaused === true && state.clothGravity;
  readRangeValues(POSE_FIELDS, pose, state);
  readRangeValues(LIGHT_FIELDS, input, state);
  applyBodyProfile(displayedModel);
  constrainCoupledJoints();
  if (['anime', 'natural'].includes(input.style)) state.style = input.style;
  if (typeof input.showGrid === 'boolean') state.showGrid = input.showGrid;
  if (typeof input.showJoints === 'boolean') state.showJoints = input.showJoints;
  if (typeof input.preset === 'string') state.preset = input.preset;
  if (input.model === IMPORTED_MODEL && state.importedModel) return IMPORTED_MODEL;
  return typeof input.model === 'string' && Object.hasOwn(MODELS, input.model)
    ? input.model
    : DEFAULTS.model;
}
function projectSettings() {
  const cameraView = captureCamera();
  const importedModel = state.model === IMPORTED_MODEL && state.importedModel
    ? { ...state.importedModel, cameraView } : state.importedModel;
  return { ...state, ...legacyAnimeAppearance(state.animeAppearance), importedModel, poseSideConvention,
    model: missingImportedModel ? IMPORTED_MODEL : state.model,
    cameraView: missingImportedModel ? importedModel?.cameraView ?? null : cameraView };
}

function saveState() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  if (state.model === IMPORTED_MODEL && state.importedModel) {
    state.importedModel.pose = Object.fromEntries(CHARACTER_FIELDS.map(({ key }) => [key, state[key]]));
    state.importedModel.pose.preset = state.preset;
    state.importedModel.pose.libraryPose = state.libraryPose;
    state.importedModel.cameraView = captureCamera();
  }
  const status = document.getElementById('saveStatus');
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(projectSettings()));
    if (status.hasAttribute('data-error')) status.textContent = 'Lokal gespeichert';
    status.removeAttribute('data-error');
  } catch (error) {
    console.warn('Lokales Speichern nicht möglich.', error);
    if (!status.hasAttribute('data-error')) status.textContent = 'Speichern fehlgeschlagen';
    status.setAttribute('data-error', '');
  }
}

function queueSave() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveState, 250);
}

function applyBodyProfile(id) {
  const saved = state.proportions[id];
  for (const { key } of BODY_FIELDS) state[key] = saved?.[key] ?? DEFAULTS[key];
}

const stage = document.getElementById('stage');
const scene = new THREE.Scene();
const solidBackground = new THREE.Color(defaultBackground);
scene.background = solidBackground;
const perspectiveCamera = new THREE.PerspectiveCamera(defaultFieldOfView, 1, 0.1, 100);
const orthographicCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
let camera = perspectiveCamera;
let orthoHeight = 5.4;
let viewAspect = 1;
const startCamera = new THREE.Vector3(4.4, 2.8, 6.2);
const targetCamera = new THREE.Vector3(0, 1.49, 0);
camera.position.copy(startCamera);
const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(Math.max(stage.clientWidth, 1), Math.max(stage.clientHeight, 1), false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0, 0);
const clayView = createClayView();
stage.appendChild(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.target.copy(targetCamera);
controls.minDistance = 2.4;
controls.maxDistance = 15;
controls.minPolarAngle = .001;
controls.maxPolarAngle = Math.PI - .001;
controls.minZoom = .12;
controls.maxZoom = 12;
controls.update();

function captureCamera() {
  return { position: camera.position.toArray(), target: controls.target.toArray(), orientation: camera.quaternion.toArray(),
    projection: camera.isOrthographicCamera ? 'orthographic' : 'perspective', fov: perspectiveCamera.fov,
    orthoHeight: orthoHeight / orthographicCamera.zoom, locked: !controls.enableRotate };
}

function updateProjection() {
  perspectiveCamera.aspect = viewAspect;
  perspectiveCamera.updateProjectionMatrix();
  orthographicCamera.top = orthoHeight / 2;
  orthographicCamera.bottom = -orthographicCamera.top;
  orthographicCamera.right = orthographicCamera.top * viewAspect;
  orthographicCamera.left = -orthographicCamera.right;
  orthographicCamera.updateProjectionMatrix();
}

function restoreCameraView(view) {
  const saved = readStudioCamera(view);
  if (!saved) return;
  // Consume the previous orbit's momentum before applying the saved coordinates.
  const damping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  camera = saved.projection === 'orthographic' ? orthographicCamera : perspectiveCamera;
  controls.object = camera;
  studioLight.setCamera(camera);
  camera.position.fromArray(saved.position);
  controls.target.fromArray(saved.target);
  perspectiveCamera.fov = saved.fov;
  orthoHeight = saved.orthoHeight;
  orthographicCamera.zoom = 1;
  const distance = camera.position.distanceTo(controls.target);
  controls.maxDistance = Math.max(controls.maxDistance, distance);
  perspectiveCamera.far = orthographicCamera.far = Math.max(100, controls.maxDistance + 10);
  controls.enableRotate = controls.enablePan = controls.enableZoom = !saved.locked;
  updateProjection();
  controls.update();
  controls.enableDamping = damping;
  syncCameraPanel();
}
const ambientLight = new THREE.HemisphereLight(0xd4e1ff, 0x4b465f, 2.1);
scene.add(ambientLight);
const keyLight = new THREE.DirectionalLight(0xffffff, 2.6);
keyLight.position.set(4, 9, 6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024,1024);
keyLight.shadow.camera.left = keyLight.shadow.camera.bottom = -5;
keyLight.shadow.camera.right = keyLight.shadow.camera.top = 5;
keyLight.shadow.bias = -0.0002;
scene.add(keyLight);
const rim = new THREE.DirectionalLight(0xa89cff, 1.4);
rim.position.set(-4, 4, -5);
scene.add(rim);
const grid = new THREE.GridHelper(12, 24, 0x55516e, 0x33394a);
grid.position.y = -0.035;
grid.material.transparent = true;
grid.material.opacity = 0.42;
scene.add(grid);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200,200), new THREE.ShadowMaterial({ opacity: 0.22 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.041;
floor.receiveShadow = true;
scene.add(floor);

const skinMat = new THREE.MeshStandardMaterial({ color: '#ccb4e6', roughness: 0.76, metalness: 0.01 });
const chestMat = new THREE.MeshStandardMaterial({ color: '#a18ccc', roughness: 0.79 });
const jointMat = new THREE.MeshStandardMaterial({ color: '#73718e', roughness: 0.58, metalness: 0.08 });
const eyeWhite = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });
const eyeDark = new THREE.MeshStandardMaterial({ color: '#36304c', roughness: 0.5 });
const mouthMat = new THREE.MeshStandardMaterial({ color: '#827091', roughness: 0.9 });
const joints = [];
function ellipsoid(parent, x, y, z, sx, sy, sz, material, isJoint = false) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 20), material);
  mesh.position.set(x, y, z);
  mesh.scale.set(sx, sy, sz);
  mesh.castShadow = true;
  parent.add(mesh);
  if (isJoint) joints.push(mesh);
  return mesh;
}
function limb(parent, y, length, radius) {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(.05,length - radius*2), 6, 14), skinMat);
  mesh.position.y = y;
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
const figure = new THREE.Group();
scene.add(figure);
const hips = new THREE.Group();
figure.add(hips);
const pelvis = ellipsoid(hips, 0, 0.04, 0, 0.36, 0.22, 0.22, chestMat);
const torsoGroup = new THREE.Group();
torsoGroup.position.y = 0.12;
hips.add(torsoGroup);
const torso = ellipsoid(torsoGroup, 0, 0.37, 0, .35, .55, .21, skinMat);
const chest = ellipsoid(torsoGroup, 0, 0.63, 0.025, .44, .27, .24, chestMat);
const neck = ellipsoid(torsoGroup, 0, 0.94, 0, .095, .16, .09, skinMat);
const headPivot = new THREE.Group();
headPivot.position.y = 1.07;
torsoGroup.add(headPivot);
ellipsoid(headPivot, 0, 0, 0, 0.12, 0.12, 0.11, jointMat, true);
const faceGroup = new THREE.Group();
headPivot.add(faceGroup);
const skull = ellipsoid(faceGroup, 0, .185, 0, .245, .295, .218, skinMat);
const earL = ellipsoid(faceGroup, -.244, .165, -.005, .055, .095, .055, skinMat);
const earR = ellipsoid(faceGroup, .244, .165, -.005, .055, .095, .055, skinMat);
const eyeL = ellipsoid(faceGroup, -.096, .215, .193, .052, .066, .024, eyeWhite);
const eyeR = ellipsoid(faceGroup, .096, .215, .193, .052, .066, .024, eyeWhite);
const pupilL = ellipsoid(faceGroup, -.096, .215, .218, .028, .043, .01, eyeDark);
const pupilR = ellipsoid(faceGroup, .096, .215, .218, .028, .043, .01, eyeDark);
ellipsoid(faceGroup, 0, .125, .224, .038, .05, .045, skinMat);
const mouth = ellipsoid(faceGroup, 0, .055, .205, .062, .008, .011, mouthMat);

function makeupPatch(material, x, y, width, height) {
  const geometry = new THREE.PlaneGeometry(width, height, 12, 9);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const u = positions.getX(i) + x;
    const v = positions.getY(i) + y;
    const surface = Math.sqrt(Math.max(0.04, 1 - (u / .245) ** 2 - ((v - .185) / .295) ** 2));
    positions.setXYZ(i, u, v, .218 * surface + .002);
  }
  geometry.computeVertexNormals();
  const patch = new THREE.Mesh(geometry, material);
  faceGroup.add(patch);
  return patch;
}

const blushMaterial = new THREE.MeshStandardMaterial({
  map: softMakeupTexture(), transparent: true, depthWrite: false, roughness: .9
});
const shadowMaterial = blushMaterial.clone();
const cheekPatches = [-1, 1].map(sign => makeupPatch(blushMaterial, sign * .143, .150, .137, .084));
const lidPatches = [-1, 1].map(sign => makeupPatch(shadowMaterial, sign * .096, .277, .115, .045));
const mannequinAppearance = {
  fields: new Map(['skin', 'iris', 'lipstick', 'blush', 'eyeshadow'].map(key => [key, APPEARANCE_FIELDS[key]])),
  apply(settings, style) {
    const anime = style === 'anime';
    skinMat.color.set(settings?.skin?.color ?? (anime ? '#d5bdeb' : '#ccb2a7'));
    chestMat.color.set(settings?.skin?.color ?? (anime ? '#a28bce' : '#b88e86'));
    eyeDark.color.set(settings?.iris?.color ?? '#36304c');
    mouthMat.color.set('#827091');
    const lipstick = settings?.lipstick;
    if (lipstick?.amount) mouthMat.color.lerp(makeupColor.set(lipstick.color), lipstick.amount / 100);
    for (const [entry, material, patches] of [
      [settings?.blush, blushMaterial, cheekPatches], [settings?.eyeshadow, shadowMaterial, lidPatches]
    ]) {
      if (entry) material.color.set(entry.color);
      material.opacity = (entry?.amount ?? 0) / 100;
      for (const patch of patches) patch.visible = material.opacity > 0;
    }
  }
};
const makeupColor = new THREE.Color();


function makeArm(side) {
  const shoulder = new THREE.Group();
  shoulder.position.set(side * .445, .76, 0);
  torsoGroup.add(shoulder);
  ellipsoid(shoulder, 0, 0, 0, .125, .13, .13, jointMat, true);
  limb(shoulder, -.27, .54, .115);
  const elbow = new THREE.Group();
  elbow.position.y = -.57;
  shoulder.add(elbow);
  ellipsoid(elbow, 0, 0, 0, .105, .107, .105, jointMat, true);
  limb(elbow, -.245, .46, .092);
  const hand = new THREE.Group();
  hand.position.y = -.46;
  elbow.add(hand);
  ellipsoid(hand, 0, -.074, 0, .068, .091, .042, skinMat);
  const digits = {};
  for (const [i, length] of [.088, .105, .122, .109, .088].entries()) {
    const finger = fingerNames[i];
    let parent = hand;
    digits[finger] = [0.39, 0.34, 0.27].map((ratio, segment) => {
      const joint = new THREE.Group();
      const previousLength = length * (segment === 1 ? .39 : .34);
      joint.position.set(segment ? 0 : side * (-.075 + i * .027), segment ? -previousLength : i ? -.139 : -.062, i ? 0 : .018 * (segment === 0));
      parent.add(joint);
      parent = joint;
      ellipsoid(joint, 0, -length * ratio / 2, 0, i ? .013 : .016, length * ratio * .63, .014, skinMat);
      return { joint, axis: new THREE.Vector3(-1, 0, 0) };
    });
  }
  return { shoulder, elbow, hand, digits };
}
function makeLeg(side) {
  const hip = new THREE.Group();
  hip.position.set(side * .22, -.09, 0);
  hips.add(hip);
  ellipsoid(hip, 0, 0, 0, .17, .17, .16, jointMat, true);
  limb(hip, -.38, .73, .17);
  const knee = new THREE.Group();
  knee.position.y = -.78;
  hip.add(knee);
  ellipsoid(knee, 0, 0, 0, .13, .13, .13, jointMat, true);
  limb(knee, -.35, .65, .13);
  const foot = ellipsoid(knee, 0, -.72, .08, .14, .10, .23, skinMat);
  return { hip, knee, foot };
}
const armL = makeArm(-1), armR = makeArm(1), legL = makeLeg(-1), legR = makeLeg(1);
const mannequin = {
  object: figure,
  bones: {
    head: headPivot, headTip: skull, spine: torsoGroup,
    leftArm: armL.shoulder, leftElbow: armL.elbow, leftHand: armL.hand, leftPalm: armL.digits.Middle[0].joint,
    rightArm: armR.shoulder, rightElbow: armR.elbow, rightHand: armR.hand, rightPalm: armR.digits.Middle[0].joint,
    leftLeg: legL.hip, leftKnee: legL.knee, leftFoot: legL.foot,
    rightLeg: legR.hip, rightKnee: legR.knee, rightFoot: legR.foot
  },
  applyLimbPose(pose) {
    applyMannequinLimbs(pose);
    mannequinLibrary.adjustLimbs();
  }
};

function applyMannequinLimbs(pose) {
  applyLimbPose(mannequin.bones, swapPoseSides(pose), 'hanging', { left: armL.digits, right: armR.digits });
}
function applyMannequinJoints(pose) {
  torsoGroup.rotation.set(animeViewport ? deg(pose.torsoPitch) : 0, deg(pose.torsoTurn),
    animeViewport ? deg(pose.torsoTilt) : 0, 'YXZ');
  headPivot.rotation.set(-deg(pose.headPitch), deg(pose.headTurn), deg(pose.headTilt), 'YXZ');
  applyMannequinLimbs(pose);
}

const mannequinNodes = { hips, spine: torsoGroup, head: headPivot };
const mannequinLimbNodes = new Set();
for (const [side, arm, leg] of [['left', armR, legR], ['right', armL, legL]]) {
  Object.assign(mannequinNodes, {
    [side + 'UpperArm']: arm.shoulder, [side + 'LowerArm']: arm.elbow, [side + 'Hand']: arm.hand,
    [side + 'UpperLeg']: leg.hip, [side + 'LowerLeg']: leg.knee, [side + 'Foot']: leg.foot
  });
  for (const node of [arm.shoulder, arm.elbow, arm.hand, leg.hip, leg.knee]) mannequinLimbNodes.add(node);
  for (const [name, chain] of Object.entries(arm.digits)) {
    const suffixes = name === 'Thumb' ? ['Metacarpal', 'Proximal', 'Distal'] : ['Proximal', 'Intermediate', 'Distal'];
    chain.forEach(({ joint }, i) => {
      mannequinNodes[side + name + suffixes[i]] = joint;
      mannequinLimbNodes.add(joint);
    });
  }
}
const mannequinLibrary = createLibraryRig({
  object: figure, nodes: mannequinNodes, driven: new Set([...mannequinLimbNodes, torsoGroup, headPivot]),
  limbNodes: mannequinLimbNodes, restFloor: -1.69
});
const modelSelect = document.getElementById('characterModel');
const localVrmInput = document.getElementById('localVrm');
const importedOption = document.getElementById('importedModelOption');
const importedHint = document.getElementById('importedModelHint');
const removeVrmButton = document.getElementById('removeVrm');
let importedVrm;
let builtinCamera;
function mannequinFootAnchor(foot) {
  const anchor = new THREE.Group();
  anchor.scale.set(1 / foot.scale.x, 1 / foot.scale.y, 1 / foot.scale.z);
  foot.add(anchor);
  return anchor;
}
const mannequinAnchors = {
  ...mannequinNodes, head: faceGroup, chest: torsoGroup,
  leftFoot: mannequinFootAnchor(mannequinNodes.leftFoot), rightFoot: mannequinFootAnchor(mannequinNodes.rightFoot)
};
const localAssetSources = createLocalAssetSources();
const localClothesSessions = new Map();
const wardrobeAttachments = createWardrobeAttachments((asset, error) => {
  if (asset.format === 'local') {
    localAssetSources.remove(asset.id);
  } else {
    state.accessories[state.model][asset.id].visible = false;
  }
  syncWardrobePanel();
  saveState();
  toast(asset.format === 'local' ? error.message : `${asset.name} konnte nicht geladen werden.`);
}, localAssetSources.open);
const emptyAccessories = {};
const wardrobePanel = createWardrobePanel({
  onImport: importWardrobeAsset,
  onOutfit(slot, id) {
    if (!activeVrm?.wardrobe) return;
    for (const item of Object.values(state.localClothes[state.model] ?? {})) {
      if (clothingSlotsOverlap(slot, item.slot) && (slot !== 'dress' || id !== 'none' || item.slot === 'dress')) {
        item.visible = false;
      }
    }
    const outfit = { ...currentOutfit(), [slot]: id };
    if (slot === 'top' || slot === 'bottom') outfit.dress = 'none';
    state.wardrobes[state.model] = readWardrobe(outfit, undefined, activeVrm.wardrobe.labels);
    if (state.model === 'anime' && slot === 'top') {
      state.animeTop = ['original', 'short'].includes(outfit.top) ? outfit.top : DEFAULTS.animeTop;
    }
    applyCharacter();
    saveState();
  },
  onAccessory(id, item) {
    if (item) {
      setAccessory(state.accessories[state.model] ??= {}, id, item);
    } else {
      const equipped = state.accessories[state.model];
      if (equipped[id].source) localAssetSources.remove(id);
      delete equipped[id];
      if (!Object.keys(equipped).length) delete state.accessories[state.model];
    }
    syncWardrobePanel();
    saveState();
  }
});
const localClothesPanel = createLocalClothesPanel({
  onImport: importLocalClothes,
  onShow(id) {
    const items = state.localClothes[state.model];
    if (!items?.[id] || !localClothesSessions.has(id)) return;
    if (items[id].visible) items[id].visible = false;
    else wearLocalClothing(items, id);
    applyCharacter();
    saveState();
  },
  onRemove(id) {
    const items = state.localClothes[state.model];
    if (!items?.[id]) return;
    removeLocalClothing(id);
    delete items[id];
    if (!Object.keys(items).length) delete state.localClothes[state.model];
    applyCharacter();
    saveState();
  }
});
const clothGravityControl = document.getElementById('clothGravity');
const clothPauseButton = document.getElementById('clothPause');
const clothesAvailability = document.getElementById('clothesAvailability');
const modelStatus = document.getElementById('modelStatus');
const modelLabel = document.getElementById('modelLabel');
const mannequinControls = document.getElementById('mannequinControls');
const lightEnabledInput = document.getElementById('lightEnabled');
const lightColorInput = document.getElementById('lightColor');
const vrmModels = new Map();
let activeVrm;
let modelRequest = 0;
let activeTab = 'figure';
let panelOpen = !(navigator.maxTouchPoints > 0 && matchMedia('(max-width: 720px)').matches);
const workspace = document.getElementById('workspace');
const settingsPanel = document.getElementById('settingsPanel');
const toolsToggle = document.getElementById('toggleTools');
const toolButtons = [...document.querySelectorAll('[data-tab]')];
const animeTabs = new Set(['figure', 'pose', 'view', 'files']);
const modeSelect = document.getElementById('displayMode');
const animeModelSelect = document.getElementById('anime25dModel');
const openCharacterCreator = document.getElementById('openCharacterCreator');
const characterCreator = document.getElementById('characterCreator');
const creatorRigStatus = document.getElementById('creatorRigStatus');
const endCreatorRig = document.getElementById('endCreatorRig');
const localAnimeActions = document.getElementById('localAnimeActions');
const localAnimeName = document.getElementById('localAnimeName');
const localAnimeStatus = document.getElementById('localAnimeStatus');
const draftLibraryStatus = document.getElementById('draftLibraryStatus');
const saveDraftToLibrary = document.getElementById('saveDraftToLibrary');
const animeVariantPanel = document.getElementById('animeVariantPanel');
const animeVariantFields = document.getElementById('animeVariantFields');
let characterAssistant;
let libraryBusy = false;
characterCreator.addEventListener('close', () => (draftPreview ? endCreatorRig : openCharacterCreator).focus());
endCreatorRig.addEventListener('click', returnToJointEditor);
async function getCharacterAssistant() {
  if (!characterAssistant) {
    const { createCharacterAssistant } = await import('./anime25d/creator/assistant.js');
    characterAssistant ??= createCharacterAssistant(characterCreator, download, showDraftRig);
  }
  return characterAssistant;
}
openCharacterCreator.addEventListener('click', async () => {
  openCharacterCreator.disabled = true;
  try {
    (await getCharacterAssistant()).open();
  } catch {
    toast('Der 2.5D-Import-Assistent konnte nicht geöffnet werden.');
  } finally {
    openCharacterCreator.disabled = false;
  }
});
syncAnimeCatalog();
showLibraryMessage(localAnimeStatus, localAnimeError);
const animeCredits = document.getElementById('animeModelCredits');
const animeModeStatus = document.getElementById('animeModeStatus');
const animeWarning = document.getElementById('animePoseWarning');
const animeGuide = document.getElementById('animeShowRig');
const animeFrontZoom = document.getElementById('animeFrontZoom');
const pngGuides = document.getElementById('pngGuides');
const animeHairPreview = document.getElementById('animeHairPreview');
const animeHairLabel = document.getElementById('animeHairLabel');
const animeHairError = document.getElementById('animeHairError');
const animeHairMotionControls = document.getElementById('animeHairMotionControls');
const animeHairMotionEnabled = document.getElementById('animeHairMotionEnabled');
const animeHairMotionStrength = document.getElementById('animeHairMotionStrength');
const animeHairMotionValue = document.getElementById('animeHairMotionValue');
const animeClothes = document.getElementById('animeClothes');
const animeClothesFields = document.getElementById('animeClothesFields');
const animeFacePanel = document.getElementById('animeFacePanel');
const animeFaceControls = document.getElementById('animeFaceControls');
const animeFaceError = document.getElementById('animeFaceError');
const animeExpression = document.getElementById('animeExpression');
const animeEyesClosed = document.getElementById('animeEyesClosed');
const animeMouthOpen = document.getElementById('animeMouthOpen');
const animeBlink = document.getElementById('animeBlink');
const animeGazeControls = document.getElementById('animeGazeControls');
const animeGazeError = document.getElementById('animeGazeError');
const animeGazeX = document.getElementById('animeGazeX');
const animeGazeY = document.getElementById('animeGazeY');
const animeGazeXValue = document.getElementById('animeGazeXValue');
const animeGazeYValue = document.getElementById('animeGazeYValue');
animeExpression.replaceChildren(...Object.entries(ANIME_FACE_PRESETS).map(([id, label]) => new Option(label, id)));
let animeViewport;
let draftPreview;
let rigQualityPanel;
const lastRigPoses = new WeakMap();
let displayRequest = 0;
let blinkTimer;
const facePanel = createFacePanel({
  container: document.getElementById('faceControls'),
  finePanel: document.getElementById('faceFine'),
  fineContainer: document.getElementById('faceFineControls'),
  unavailable: document.getElementById('faceUnavailable'),
  reset: document.getElementById('resetFace'),
  hint: document.getElementById('faceOverride'),
  onChange(settings) {
    if (!activeVrm?.face) return;
    state.faces[state.model] = settings;
    activeVrm.face.set(settings);
    activeVrm.face.update();
    creativeQuality.refresh();
    saveState();
  }
});
const appearancePanel = createAppearancePanel({
  groups: {
    figure: document.getElementById('appearanceFigure'),
    clothes: document.getElementById('appearanceClothes'),
    makeup: document.getElementById('appearanceMakeup')
  },
  empty: document.getElementById('appearanceEmpty'),
  reset: document.getElementById('appearanceReset'),
  onChange: updateAppearance
});
const bodyShapePanel = createBodyShapePanel({
  onChange(settings) {
    if (Object.keys(settings).length) state.bodyShapes[state.model] = settings;
    else delete state.bodyShapes[state.model];
    applyCharacter();
    saveState();
  },
  onExport({ inventory, fields }) {
    const report = { model: modelName(state.model), morphTargets: inventory, bodyControls: fields };
    download('atelier3d-shape-keys.json', new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
  }
});
const hairPanel = createHairPanel(color => {
  if (!currentAppearance().fields.has('hair')) return;
  const settings = { ...state.appearances[state.model] };
  if (color) settings.hair = { color, amount: 100 };
  else delete settings.hair;
  updateAppearance(settings);
});
function updateAppearance(settings) {
  state.appearances[state.model] = settings;
  applyAppearance();
  syncAppearancePanel();
  saveState();
}
function currentAppearance() {
  return activeVrm ? activeVrm.appearance : mannequinAppearance;
}
function syncAppearancePanel() {
  const appearance = currentAppearance();
  const settings = state.appearances[state.model];
  appearancePanel.show(appearance, settings);
  hairPanel.show(appearance.fields.get('hair'), settings?.hair);
  document.getElementById('wardrobePaletteLink').hidden = ![...appearance.fields.values()]
    .some(field => field.group === 'clothes');
}
function applyAppearance() {
  currentAppearance().apply(state.appearances[state.model], state.style);
}

const studioLight = createStudioLight({
  scene, camera, canvas: renderer.domElement, orbit: controls,
  ambient: ambientLight, key: keyLight, rim,
  moveLight(position) {
    state.lightX = Number(position.x.toFixed(1));
    state.lightY = Number(position.y.toFixed(1));
    state.lightZ = Number(position.z.toFixed(1));
    syncSliders(LIGHT_FIELDS);
    applyLighting();
    saveState();
  }
});

let libraryHold;
let libraryPreview;
const poseLibrary = createPoseLibrary(document.getElementById('poseLibrary'), {
  adopt(bookmark, sample, label) {
    libraryPreview = undefined;
    libraryHold = { sample, reference: referenceControls(sample) };
    state.libraryPose = bookmark;
    Object.assign(state, libraryHold.reference, { preset: 'library' });
    syncSliders();
    applyCharacter();
    saveState();
    toast(label + ' als Pose übernommen.');
  },
  preview(sample) {
    if (!libraryPreview) {
      libraryPreview = sample;
      if (!animeViewport) activeVrm?.applyPose({ ...state, clothGravity: false }, libraryHold, currentOutfit());
      syncSliders();
    }
    libraryPreview = sample;
    showLibraryPreview();
  },
  finishPreview() {
    libraryPreview = undefined;
    syncSliders();
    applyCharacter();
  }
});

function referenceControls(sample) {
  const values = { ...POSE_OFFSETS, ...PRESETS.neutral, ...swapPoseSides(libraryControls(sample)) };
  for (const field of POSE_FIELDS) {
    const { min, max } = getPoseLimit(field, values);
    values[field.key] = clamp(Math.round(values[field.key]), min, max);
  }
  return values;
}

function showLibraryPreview() {
  if (activeVrm && !animeViewport) activeVrm.previewLibrary(libraryPreview);
  else {
    mannequinLibrary.preview(libraryPreview);
    if (animeViewport) updateAnimePose();
  }
}

function clearLibraryPose() {
  poseLibrary.cancel({ restore: false });
  libraryPreview = libraryHold = undefined;
  state.libraryPose = null;
}

async function restoreLibraryPose() {
  const bookmark = state.libraryPose;
  libraryHold = undefined;
  if (!bookmark) return;
  try {
    const sample = await poseLibrary.restore(bookmark);
    if (sample && state.libraryPose === bookmark) {
      libraryHold = { sample, reference: referenceControls(sample) };
      applyCharacter();
    }
  } catch (error) {
    if (state.libraryPose === bookmark) toast('Die gespeicherte Bibliothekspose konnte nicht geladen werden.');
    console.warn('Gespeicherte Bibliothekspose', error);
  }
}

function applyMannequin(pose = state, heldPose = libraryHold) {
  figure.scale.setScalar(pose.height);
  hips.position.y = 1.7 * pose.legs;
  legL.hip.scale.y = pose.legs;
  legR.hip.scale.y = pose.legs;
  faceGroup.scale.setScalar(pose.head * (pose.style === 'anime' ? 1.13 : 0.92));
  torso.scale.x = .35 * pose.torso;
  chest.scale.x = .44 * pose.shoulders * (1 + (pose.chest - 1) * .6);
  chest.scale.z = .24 * pose.chest;
  pelvis.scale.x = .36 * (pose.torso * .55 + .45) * (1 + (pose.glutes - 1) * .65);
  pelvis.scale.z = .22 * pose.glutes;
  pelvis.position.z = -.06 * (pose.glutes - 1);
  legL.hip.position.x = -.22 * (1 + (pose.glutes - 1) * .30);
  legR.hip.position.x = .22 * (1 + (pose.glutes - 1) * .30);
  armL.shoulder.position.x = -.445 * pose.shoulders;
  armR.shoulder.position.x = .445 * pose.shoulders;
  const anime = pose.style === 'anime';
  eyeL.scale.set(anime ? .052 : .032, anime ? .066 : .029, .024);
  eyeR.scale.copy(eyeL.scale);
  pupilL.scale.set(anime ? .028 : .017, anime ? .043 : .019, .011);
  pupilR.scale.copy(pupilL.scale);
  mannequinLibrary.prepare(heldPose, applyMannequinJoints);
  applyMannequinJoints(pose);
  mannequinLibrary.apply();
  for (const joint of joints) joint.visible = pose.showJoints;
}

function currentOutfit() {
  return readWardrobe(state.wardrobes[state.model], undefined, MODELS[state.model]?.bodyShapeProfile?.wardrobeLabels);
}

function removeLocalClothing(id) {
  localClothesSessions.get(id)?.dispose();
  localClothesSessions.delete(id);
}

function reconcileLocalClothing() {
  for (const [id, { model, source }] of localClothesSessions) {
    if (JSON.stringify(state.localClothes[model]?.[id]?.source) !== JSON.stringify(source)) {
      removeLocalClothing(id);
    }
  }
}

function localClothingSlots() {
  const slots = new Set();
  for (const [id, item] of Object.entries(state.localClothes[state.model] ?? {})) {
    if (!item.visible || !localClothesSessions.has(id)) continue;
    slots.add(item.slot);
    if (item.slot === 'dress') {
      slots.add('top');
      slots.add('bottom');
    }
  }
  return slots;
}

function syncWardrobePanel(overriddenSlots = localClothingSlots()) {
  const anchors = activeVrm ? activeVrm.attachmentAnchors : mannequinAnchors;
  const equipped = state.accessories[state.model] ?? emptyAccessories;
  const assets = [
    ...matchingAccessories(state.model, anchors),
    ...localAssetEntries(state.model, anchors, activeVrm, equipped, localAssetSources.has)
  ];
  wardrobeAttachments.apply(state.model, anchors, assets, equipped, usesLocalFraming(state.model) ? 1 : state.head);
  wardrobePanel.show({
    model: state.model, wardrobe: activeVrm?.wardrobe, outfit: currentOutfit(), assets, equipped, overriddenSlots
  });
  localClothesPanel.show({
    model: state.model, supported: Boolean(activeVrm?.wardrobe?.attachLocalClothing),
    items: state.localClothes[state.model] ?? {}, sessions: localClothesSessions
  });
}

async function importWardrobeAsset(files, targetId, isCurrent) {
  const { model, accessories } = state;
  const avatar = activeVrm;
  const existing = targetId ? accessories[model]?.[targetId] : undefined;
  if (targetId && !existing?.source) return;
  const id = targetId ?? 'local-' + crypto.randomUUID();
  const result = await loadLocalWardrobeAsset(files, existing?.source);
  const equipped = accessories[model];
  if (!isCurrent() || accessories !== state.accessories || model !== state.model ||
      avatar !== activeVrm || (targetId && !equipped?.[id])) {
    disposeWardrobeObject(result.object);
    return;
  }

  const item = equipped?.[id] ?? { ...defaultAccessory(), anchor: 'head', source: result.source };
  localAssetSources.remember(id, result, item.visible);
  (accessories[model] ??= {})[id] = item;
  syncWardrobePanel();
  saveState();
  return { id, name: item.source.name };
}

async function importLocalClothes(files, { id = null, slot }, isCurrent) {
  const { model, localClothes } = state;
  const wardrobe = activeVrm?.wardrobe;
  const existing = id ? localClothes[model]?.[id] : undefined;
  if (id && !existing) return;
  if (!wardrobe?.attachLocalClothing) throw new Error('Diese Figur unterstützt keine importierte Wechselkleidung.');
  const category = existing?.slot ?? slot;
  if (!Object.hasOwn(CLOTHING_SLOTS, category)) return;
  const result = await loadLocalWardrobeAsset(files, existing?.source, { skinned: true });
  if (!isCurrent() || model !== state.model || wardrobe !== activeVrm?.wardrobe ||
      localClothes !== state.localClothes || (id && localClothes[model]?.[id] !== existing)) {
    disposeWardrobeObject(result.object);
    return;
  }
  let garment;
  try {
    garment = wardrobe.attachLocalClothing(result.object);
  } catch (error) {
    disposeWardrobeObject(result.object);
    throw error;
  }
  id ??= 'local-' + crypto.randomUUID();
  removeLocalClothing(id);
  localClothesSessions.set(id, { ...garment, model, source: result.source });
  const items = localClothes[model] ??= {};
  items[id] = existing ?? { source: result.source, slot: category, visible: false };
  if (!existing) wearLocalClothing(items, id);
  applyCharacter();
  saveState();
  const name = result.source.name;
  const shapeHint = garment.matchedShapes
    ? `Körperform-Shape-Keys: ${garment.matchedShapes} von ${garment.totalShapes}.`
    : 'Die Passform ist für die Originalkörperform vorgesehen.';
  return { id, message: `${name} wurde lokal geladen. ${shapeHint}` };
}

const demoProportions = Object.fromEntries(BODY_FIELDS.map(({ key }) => [key, DEFAULTS[key]]));

function syncPresetButtons() {
  document.querySelectorAll('[data-preset]').forEach(el => el.classList.toggle('is-active', el.dataset.preset === state.preset));
}

function currentPoseSettings() {
  return draftPreview?.qa.testPose ?? state;
}

function applyProjectPose(values, preset, bookmark = null) {
  referenceTools.invalidate();
  clearLibraryPose();
  Object.assign(state, POSE_OFFSETS, PRESETS.neutral, values, { preset, libraryPose: bookmark, referencePose:null });
  syncSliders();
  applyCharacter();
  if (bookmark) restoreLibraryPose();
  saveState();
}

function activeAnimeAppearance() {
  if (draftPreview) return draftPreview.appearance;
  return state.animeAppearance[animeViewport?.modelId] ?? DEFAULT_ANIME_APPEARANCE;
}

function editAnimeAppearance(changes) {
  if (draftPreview) {
    draftPreview.appearance = { ...draftPreview.appearance, ...changes };
    return;
  }
  state.animeAppearance = {
    ...state.animeAppearance,
    [animeViewport.modelId]: { ...activeAnimeAppearance(), ...changes }
  };
}

function updateAnimePose(showOverlays = true) {
  const qa = draftPreview?.qa;
  const warning = animeViewport.update({
    ...activeAnimeAppearance(),
    showRig: showOverlays && (qa?.joints ?? state.animeShowRig),
    showWireframe: showOverlays && qa?.mesh,
    clothing: activeAnimeClothing(),
    blinking: blinkTimer !== undefined
  });
  if (!showOverlays) return;
  if (animeWarning.textContent !== warning) animeWarning.textContent = warning;
  animeWarning.hidden = !warning;
  if (qa) rigQualityPanel.placeMarkers(animeViewport.diagnostics.position);
  creativeQuality.refresh();
}

function animeClothingOptions() {
  if (draftPreview) return draftPreview.model.clothing;
  return animeModels[animeViewport?.modelId]?.clothing;
}

function activeAnimeClothing() {
  return draftPreview ? draftPreview.clothing : state.animeClothing[animeViewport?.modelId];
}

function syncAnimeClothing() {
  const clothing = activeAnimeClothing();
  const items = Object.entries(animeClothingOptions() ?? {});
  animeClothes.hidden = !items.length;
  animeClothesFields.replaceChildren(...items.map(([layer, name]) => {
    const label = document.createElement('label');
    label.className = 'check-label';
    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.dataset.layer = layer;
    checkbox.checked = clothing?.[layer] !== false;
    label.append(checkbox, ' ' + name);
    return label;
  }));
  document.getElementById('animeClothesReset').disabled = !clothing;
}

function syncAnimeVariants() {
  const groups = animeViewport?.variants ?? [];
  const overrides = activeAnimeAppearance().limbVariants ?? {};
  animeVariantPanel.hidden = !groups.length;
  animeVariantFields.replaceChildren(...groups.map(({ id, label, options }) => {
    const field = document.createElement('label');
    field.className = 'model-controls';
    const title = document.createElement('span');
    title.className = 'control-title';
    title.textContent = label;
    const select = document.createElement('select');
    select.dataset.variantGroup = id;
    select.add(new Option('Automatisch', 'auto'));
    select.add(new Option('Rig-Original', 'base'));
    for (const option of options) select.add(new Option(option.label, option.layer));
    select.value = [...select.options].some(option => option.value === overrides[id]) ? overrides[id] : 'auto';
    field.append(title, select);
    return field;
  }));
}

function syncAnimeFace() {
  const { face, gaze } = activeAnimeAppearance();
  const available = animeViewport?.faceExpressions === true;
  const failed = animeViewport?.faceExpressionsError === true;
  animeFacePanel.hidden = !available && !failed && !animeViewport?.eyeGaze;
  animeFaceControls.hidden = !available;
  animeFaceError.hidden = !failed;
  animeExpression.value = face.preset;
  animeEyesClosed.checked = face.eyesClosed;
  animeMouthOpen.checked = face.mouthOpen;
  animeBlink.disabled = face.eyesClosed;
  animeGazeControls.hidden = !animeViewport?.eyeGaze;
  animeGazeError.hidden = !animeViewport?.eyeGazeError;
  animeGazeX.value = gaze.x;
  animeGazeY.value = gaze.y;
  animeGazeXValue.value = `${gaze.x} %`;
  animeGazeYValue.value = `${gaze.y} %`;
}

function stopAnimeBlink() {
  clearTimeout(blinkTimer);
  blinkTimer = undefined;
}

function syncAnimeHairMotion() {
  const { hairMotion: { enabled, strength }, showHair } = activeAnimeAppearance();
  animeHairMotionControls.hidden = !(animeViewport?.hairMotion &&
    (draftPreview || animeViewport.modelId === state.anime25dModel) && showHair);
  animeHairMotionEnabled.checked = enabled;
  animeHairMotionStrength.disabled = !enabled;
  animeHairMotionStrength.value = strength;
  animeHairMotionValue.value = `${strength} %`;
}

function syncRigQuality() {
  rigQualityPanel?.render(draftPreview);
  const testing = Boolean(draftPreview?.qa.testPose);
  for (const id of ['presetHeading', 'projectPresets', 'poseLibrary']) document.getElementById(id).hidden = testing;
}

function rigTestSettings(pose) {
  const settings = { ...POSE_OFFSETS, ...PRESETS.neutral, ...RIG_TEST_POSES.get(pose).values, preset: pose };
  constrainCoupledJoints(settings);
  return settings;
}

function poseRigForMeasurement(pose) {
  applyMannequin({ ...state, ...demoProportions, ...rigTestSettings(pose) }, null);
  updateAnimePose(false);
}

function baselineRigQuality() {
  const { qa } = draftPreview;
  if (qa.baseline) return;
  poseRigForMeasurement('neutral');
  qa.baseline = animeViewport.diagnostics.neutral();
}

function queueRigFindings() {
  const draft = draftPreview;
  if (!draft?.qa.testPose || draft.qa.running || draft.qa.pending) return;
  draft.qa.pending = true;
  requestAnimationFrame(() => {
    draft.qa.pending = false;
    if (draftPreview !== draft || !draft.qa.testPose || draft.qa.running) return;
    const { qa } = draft;
    try {
      qa.result = animeViewport.diagnostics.analyze(qa.baseline, qa.compare || qa.testPose.preset === 'neutral');
      qa.error = '';
    } catch (error) {
      qa.result = undefined;
      qa.error = 'Die Pose konnte nicht ausgewertet werden. ' + (error.message ?? '');
    }
    if (!qa.result?.findings.some(entry => entry.joint === qa.selected)) qa.selected = undefined;
    syncRigQuality();
    rigQualityPanel.placeMarkers(animeViewport.diagnostics.position);
  });
}

function setRigTestPose(pose, settings) {
  const draft = draftPreview;
  if (!draft || (pose !== 'project' && !RIG_TEST_POSES.has(pose))) return;
  const { qa } = draft;
  qa.compare = false;
  qa.pose = pose;
  qa.result = undefined;
  qa.error = '';
  qa.testPose = pose === 'project' ? undefined : (settings ?? rigTestSettings(pose));
  if (qa.testPose) {
    poseLibrary.cancel({ restore: false });
    libraryPreview = undefined;
    try { baselineRigQuality(); }
    catch (error) { qa.error = 'Die Neutralpose konnte nicht ausgewertet werden. ' + (error.message ?? ''); }
  } else qa.selected = undefined;
  syncRigQuality();
  syncSliders();
  applyCharacter();
}

function runRigQuality() {
  const draft = draftPreview;
  if (!draft || draft.qa.running) return;
  draft.qa.running = true;
  draft.qa.error = '';
  syncRigQuality();
  requestAnimationFrame(() => {
    if (draftPreview !== draft) return;
    const { qa } = draft;
    try {
      baselineRigQuality();
      const summary = new Map();
      for (const [pose] of RIG_TEST_POSES) {
        poseRigForMeasurement(pose);
        summary.set(pose, animeViewport.diagnostics.analyze(qa.baseline, pose === 'neutral'));
      }
      qa.summary = summary;
    } catch (error) {
      qa.error = 'Die Prüfung konnte nicht abgeschlossen werden. ' + (error.message ?? '');
    } finally {
      qa.running = false;
      if (qa.summary && qa.pose === 'project' && !qa.error) setRigTestPose('neutral');
      else { syncRigQuality(); applyCharacter(); }
    }
  });
}

function returnToJointEditor() {
  const draft = draftPreview;
  if (!draft) return;
  const { pose, testPose, selected, joints, mesh } = draft.qa;
  const quality = draft.qa.summary ? [...draft.qa.summary].map(([id, { findings }]) =>
    ({ label: RIG_TEST_POSES.get(id).label, findings })) : draft.qa.result ?
    [{ label: RIG_TEST_POSES.get(pose)?.label ?? 'Testpose', findings: draft.qa.result.findings }] : [];
  lastRigPoses.set(draft.key, { pose, testPose, selected, joints, mesh });
  syncDisplayMode();
  changeTab('figure');
  characterAssistant.open(2, selected, quality);
}

function characterName(value) {
  return typeof value === 'string' ? value.trim().slice(0, 100) : '';
}

function registerAnimeEntry(entry) {
  localAnimeEntries.set(entry.id, entry);
  animeModels[entry.id] = { ...entry.model, label: entry.name };
  unavailableAnimePackages.delete(entry.id);
}

function syncAnimeCatalog() {
  document.getElementById('animeBuiltIns').replaceChildren(...Object.entries(animeModels)
    .filter(([id]) => !isLocalAnimeModel(id)).map(([id, model]) => new Option(model.label, id)));
  const group = document.getElementById('animeLocalOptions');
  const items = [...localAnimeEntries.values()].sort((a, b) => a.name.localeCompare(b.name, 'de'))
    .map(({ id, name }) => new Option(name, id));
  const requested = state.anime25dModel;
  if (isLocalAnimeModel(requested) && !localAnimeEntries.has(requested)) {
    items.push(new Option((state.animeLocalName || 'Eigene Figur') + ' · Paket fehlt', requested));
  }
  group.replaceChildren(...items);
  group.hidden = !items.length;
  animeModelSelect.value = requested;
}

function selectAnimeId(id) {
  state.anime25dModel = id;
  state.animeLocalName = localAnimeEntries.get(id)?.name ?? null;
  syncAnimeCatalog();
}

function syncLibraryActions() {
  const entry = localAnimeEntries.get(state.anime25dModel);
  localAnimeActions.hidden = !entry || Boolean(draftPreview);
  if (entry && (localAnimeName.dataset.id !== entry.id || localAnimeName.dataset.original !== entry.name)) {
    localAnimeName.dataset.id = entry.id;
    localAnimeName.dataset.original = entry.name;
    localAnimeName.value = entry.name;
  }
  saveDraftToLibrary.textContent = draftPreview?.editing ? 'Änderungen in Bibliothek speichern' : 'In Figurenbibliothek speichern';
}

function showLibraryMessage(element, message, error = false) {
  element.textContent = message;
  element.classList.toggle('creator-error', error);
  element.hidden = !message;
}

async function runLibraryAction(status, action) {
  if (libraryBusy) return;
  libraryBusy = true;
  showLibraryMessage(status, 'Figurenpaket wird verarbeitet …');
  const buttons = [...localAnimeActions.querySelectorAll('button'), saveDraftToLibrary, document.getElementById('exportDraftPackage')];
  for (const button of buttons) button.disabled = true;
  try { showLibraryMessage(status, await action() ?? ''); }
  catch (error) {
    const message = error?.name === 'QuotaExceededError'
      ? 'Der Browserspeicher ist voll. Sichere die Figur als ZIP, um sie zu behalten.' :
      error?.message ?? 'Die Figurenbibliothek konnte nicht bearbeitet werden.';
    showLibraryMessage(status, message, true);
  } finally {
    libraryBusy = false;
    for (const button of buttons) button.disabled = false;
  }
}

function packagePose() {
  return { ...Object.fromEntries(POSE_FIELDS.map(({ key }) => [key, state[key]])),
    preset: state.preset, libraryPose: state.libraryPose, poseSideConvention };
}

function readPackagePose(pose) {
  if (!pose || typeof pose !== 'object' || Array.isArray(pose)) return;
  if (pose.poseSideConvention !== undefined && pose.poseSideConvention !== poseSideConvention) return;
  pose = readAnatomicalPose(pose, pose.poseSideConvention);
  const values = { ...POSE_OFFSETS, ...PRESETS.neutral };
  for (const { key, min, max } of POSE_FIELDS) {
    if (Number.isFinite(pose[key])) values[key] = clamp(pose[key], min, max);
  }
  constrainCoupledJoints(values);
  values.libraryPose = typeof pose.libraryPose?.kind === 'string' ? readLibraryBookmark(pose.libraryPose) : null;
  values.preset = values.libraryPose ? 'library' :
    typeof pose.preset === 'string' && Object.hasOwn(PRESETS, pose.preset) ? pose.preset : 'custom';
  values.poseSideConvention = poseSideConvention;
  return values;
}

function applyPackagePose(pose) {
  clearLibraryPose();
  Object.assign(state, pose);
  restoreLibraryPose();
}

function packageFilename(name) {
  return (name.replace(/[^\p{L}\p{N}-]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 90) || 'Atelier-Figur') + '.zip';
}

function exportIdForDraft(draft) {
  if (draft.editing) return draft.editing.id;
  if (isLocalAnimeModel(draft.libraryId) && isAnimeRestore(draft.libraryId)) return draft.libraryId;
  return draft.exportId ??= 'local-25d-' + crypto.randomUUID();
}

function isAnimeRestore(id) {
  const entry = localAnimeEntries.get(id);
  return !entry || (state.anime25dModel === id && unavailableAnimePackages.get(id) === entry.revision);
}

function savePreviewCharacter(adopt) {
  const draft = draftPreview;
  if (!draft) return;
  const name = characterName(draft.model.label) || 'Meine Animefigur';
  const id = exportIdForDraft(draft);
  const restoring = adopt && !draft.editing && state.anime25dModel === id && isAnimeRestore(id);
  const revision = draft.editing?.revision ?? (restoring ? localAnimeEntries.get(id)?.revision : undefined);
  const projectPose = packagePose();
  const poseChanged = JSON.stringify(projectPose) !== draft.initialProjectPose;
  const portablePose = !draft.editing && !poseChanged && readPackagePose(draft.packageSettings?.pose);
  const settings = {
    appearance: restoring ? readAnimeFigureAppearance(state.animeAppearance[id], draft.model) : draft.appearance,
    clothing: restoring ? readAnimeHiddenLayers(state.animeClothing[id], draft.model) : draft.clothing ?? {},
    pose: (!restoring && portablePose) || projectPose
  };
  return runLibraryAction(draftLibraryStatus, async () => {
    const { exportDraftPackage, portableModel } = await import('./anime25d/creator/portable.js');
    const { archive, manifest } = await exportDraftPackage(draft.packageData, id, name, settings);
    if (!adopt) {
      download(packageFilename(name), archive);
      return 'Charakterpaket als ZIP gesichert.';
    }
    const entry = await saveLocalCharacter({ id, name, model: portableModel(manifest) }, archive, revision);
    registerAnimeEntry(entry);
    syncAnimeCatalog();
    if (draftPreview === draft) {
      state.animeAppearance[id] = readAnimeFigureAppearance(settings.appearance, animeModels[id]);
      state.animeClothing = readAnimeClothing({ ...state.animeClothing, [id]: settings.clothing });
      if (!restoring && portablePose) applyPackagePose(portablePose);
      state.displayMode = '2.5d';
      selectAnimeId(id);
      await syncDisplayMode(true);
      saveState();
      changeTab('figure');
    }
    toast('Figur in der Bibliothek gespeichert.');
    return 'Figur in der Bibliothek gespeichert.';
  });
}

saveDraftToLibrary.addEventListener('click', () => savePreviewCharacter(true));
document.getElementById('exportDraftPackage').addEventListener('click', () => savePreviewCharacter(false));
document.getElementById('localAnimeRename').addEventListener('click', () => {
  const entry = localAnimeEntries.get(state.anime25dModel);
  const name = characterName(localAnimeName.value);
  if (!entry || !name || entry.name === name) return;
  runLibraryAction(localAnimeStatus, async () => {
    registerAnimeEntry(await renameLocalCharacter(entry.id, entry.revision, name));
    if (state.anime25dModel === entry.id) state.animeLocalName = name;
    if (animeViewport?.modelId === entry.id) animeViewport.label = name;
    syncAnimeCatalog();
    syncDisplayUi();
    saveState();
    return 'Figur umbenannt.';
  });
});
document.getElementById('localAnimeEdit').addEventListener('click', () => {
  const entry = localAnimeEntries.get(state.anime25dModel);
  if (!entry) return;
  runLibraryAction(localAnimeStatus, async () => {
    const archive = await readLocalCharacter(entry.id);
    const assistant = await getCharacterAssistant();
    if (!characterCreator.open) assistant.open(0);
    await assistant.loadPackage(new File([archive], packageFilename(entry.name), { type: archive.type }), entry);
  });
});
document.getElementById('localAnimeExport').addEventListener('click', () => {
  const entry = localAnimeEntries.get(state.anime25dModel);
  if (!entry) return;
  const settings = { appearance: state.animeAppearance[entry.id] ?? DEFAULT_ANIME_APPEARANCE,
    clothing: state.animeClothing[entry.id] ?? {}, pose: packagePose() };
  runLibraryAction(localAnimeStatus, async () => {
    const { exportSavedPackage } = await import('./anime25d/creator/portable.js');
    const archive = await exportSavedPackage(await readLocalCharacter(entry.id), entry.id, entry.name, settings);
    download(packageFilename(entry.name), archive);
    return 'Charakterpaket als ZIP gesichert.';
  });
});
document.getElementById('localAnimeDelete').addEventListener('click', () => {
  const entry = localAnimeEntries.get(state.anime25dModel);
  if (!entry || libraryBusy || !confirm(`„${entry.name}“ aus der lokalen Figurenbibliothek entfernen?`)) return;
  runLibraryAction(localAnimeStatus, async () => {
    await deleteLocalCharacter(entry.id, entry.revision);
    localAnimeEntries.delete(entry.id);
    unavailableAnimePackages.delete(entry.id);
    delete animeModels[entry.id];
    delete state.animeAppearance[entry.id];
    delete state.animeClothing[entry.id];
    if (state.anime25dModel === entry.id) selectAnimeId(DEFAULT_ANIME_MODEL);
    else syncAnimeCatalog();
    await syncDisplayMode();
    saveState();
    return 'Figur aus der Bibliothek entfernt.';
  });
});

function syncDisplayUi() {
  const wantsAnime = Boolean(draftPreview) || state.displayMode === '2.5d';
  const animeActive = Boolean(animeViewport);
  modeSelect.value = wantsAnime ? '2.5d' : state.displayMode;
  modeSelect.disabled = Boolean(draftPreview);
  animeModelSelect.disabled = Boolean(draftPreview);
  openCharacterCreator.hidden = Boolean(draftPreview);
  creatorRigStatus.hidden = !draftPreview;
  endCreatorRig.hidden = !draftPreview;
  animeModelSelect.value = state.anime25dModel;
  const credits = animeViewport?.credits;
  animeCredits.hidden = !credits;
  animeCredits.textContent = credits ? `${credits.author} · ${credits.license}` : '';
  document.getElementById('animeFigureOptions').hidden = !wantsAnime;
  document.getElementById('figure3dOptions').hidden = wantsAnime;
  document.getElementById('animeViewControls').hidden = !animeActive;
  document.getElementById('animeTorsoControls').hidden = !animeActive;
  const currentAnime = animeActive && (draftPreview || animeViewport.modelId === state.anime25dModel);
  animeHairPreview.parentElement.hidden = !(currentAnime && animeViewport.hairPreview);
  animeHairLabel.textContent = animeModels[animeViewport?.modelId]?.hairLabel ?? 'Frisur anzeigen';
  animeHairPreview.checked = activeAnimeAppearance().showHair;
  animeHairError.hidden = !(currentAnime && animeViewport.hairPreviewError);
  syncAnimeHairMotion();
  animeGuide.checked = draftPreview?.qa.joints ?? state.animeShowRig;
  syncFrontView();
  pngGuides.checked = state.pngGuides;
  animeWarning.hidden = true;
  workspace.classList.toggle('is-anime25d', animeActive);
  controls.enabled = !animeActive;
  stage.setAttribute('aria-label', animeActive ? '2.5D-Anime in Vorderansicht' : 'Interaktive 3D-Ansicht');
  modelLabel.textContent = animeActive ? `${draftPreview ? 'Rig-Vorschau' : '2.5D-Anime'} · ${animeViewport.label}` : modelName(state.model);
  syncAnimeClothing();
  syncAnimeVariants();
  syncAnimeFace();
  syncLibraryActions();
  syncRigQuality();
  for (const button of toolButtons) button.hidden = animeActive && !allowsAnimeTab(button.dataset.tab);
  changeTab(activeTab, panelOpen);
  syncSliders();
  syncStudioFigure();
}

function syncFrontView() {
  const zoom = draftPreview ? 100 : state.animeFrontZoom;
  animeFrontZoom.value = zoom;
  document.getElementById('animeFrontZoomValue').value = `${zoom} %`;
  animeFrontZoom.disabled = Boolean(draftPreview);
  document.getElementById('animeFrontReset').disabled = Boolean(draftPreview);
  const pan = ['animePanX', 'animePanY'].map(id => {
    const value = draftPreview ? 0 : state[id];
    const slider = document.getElementById(id);
    slider.value = value;
    slider.disabled = Boolean(draftPreview);
    document.getElementById(id + 'Value').value = `${value} %`;
    return value;
  });
  animeViewport?.setFrontView(zoom, ...pan);
  syncBackground();
}

async function showDraftRig({ modelId, model, source, diagnosticLayers, diagnosticKey, native, ignored,
  skippedAddons, unmatchedCorrections, packageData, packageSettings, editing, libraryId }, signal) {
  const [{ createAnimeViewport }, { createQualityPanel }] = await Promise.all([
    import('./anime25d/viewport.js'), import('./anime25d/creator/quality-panel.js')
  ]);
  if (signal.aborted) return;
  const view = await createAnimeViewport({ bones: mannequin.bones, hips, modelId, model, source, diagnosticLayers });
  if (signal.aborted) { view.dispose(); return; }
  ++displayRequest;
  stopAnimeBlink();
  animeViewport?.resetHairMotion();
  rigQualityPanel ??= createQualityPanel(RIG_TEST_POSES, {
    run: runRigQuality,
    pose: setRigTestPose,
    joints(show) {
      draftPreview.qa.joints = animeGuide.checked = show;
      updateAnimePose();
    },
    mesh(show) { draftPreview.qa.mesh = show; updateAnimePose(); },
    compare(show) {
      draftPreview.qa.compare = show;
      applyCharacter();
    },
    edit: returnToJointEditor,
    select(joint, fromMarker) {
      draftPreview.qa.selected = joint;
      if (fromMarker) changeTab('pose');
      syncRigQuality();
      if (fromMarker) document.getElementById('rigQualityEdit').scrollIntoView({ block: 'nearest' });
    }
  });
  const last = lastRigPoses.get(diagnosticKey);
  const appearance = editing ? state.animeAppearance[editing.id] : packageSettings?.appearance;
  const hidden = readAnimeHiddenLayers(editing ? state.animeClothing[editing.id] : packageSettings?.clothing, model);
  draftPreview = { previous: animeViewport, model, key: diagnosticKey, packageData, packageSettings, editing, libraryId,
    initialProjectPose: JSON.stringify(packagePose()),
    appearance: readAnimeFigureAppearance(appearance, model), clothing: Object.keys(hidden).length ? hidden : undefined,
    qa: { pose: 'project', compare: false, joints: last?.joints ?? state.animeShowRig,
      mesh: last?.mesh ?? false, selected: last?.selected } };
  showLibraryMessage(draftLibraryStatus, '');
  animeViewport = view;
  animeModeStatus.hidden = true;
  const details = [native ? 'Vorhandenes Skinning' : 'Automatisch gewichtetes Mesh',
    view.correctionError ? `Korrekturlayer übersprungen. ${view.correctionError}` :
      (view.correctionCount ? `${view.correctionCount} Korrekturlayer` : 'Keine Korrekturzeichnungen aktiv')];
  if (view.variants.length) details.push(`${view.variants.length} Perspektivgruppen`);
  if (ignored.length) details.push('Zusatzmanifeste mit abweichender Modell-ID übersprungen.');
  if (skippedAddons) details.push('Fehlende oder fehlerhafte Zusatzebenen übersprungen.');
  if (unmatchedCorrections) details.push(`${unmatchedCorrections} Korrekturzeichnungen ohne Posenregel übersprungen.`);
  creatorRigStatus.textContent = details.join(' · ');
  syncDisplayUi();
  changeTab('pose');
  resize();
  if (last?.testPose) setRigTestPose(last.pose, last.testPose);
  else applyCharacter();
}

async function openAnimeViewport(id) {
  const { createAnimeViewport } = await import('./anime25d/viewport.js');
  let model = animeModels[id];
  let source;
  if (isLocalAnimeModel(id)) {
    const { readPortablePackage, portableModel } = await import('./anime25d/creator/portable.js');
    let pack;
    try { pack = await readPortablePackage(await readLocalCharacter(id), id); }
    catch (error) {
      unavailableAnimePackages.set(id, localAnimeEntries.get(id)?.revision);
      throw error;
    }
    model = portableModel(pack.manifest, model.label);
    source = pack.source;
  }
  return createAnimeViewport({ bones: mannequin.bones, hips, modelId: id, model, source });
}

async function syncDisplayMode(reload = false) {
  const request = ++displayRequest;
  stopAnimeBlink();
  if (draftPreview) {
    animeViewport.dispose();
    animeViewport = draftPreview.previous;
    draftPreview = undefined;
  }
  animeViewport?.resetHairMotion();
  if (state.displayMode !== '2.5d') {
    animeViewport?.dispose();
    animeViewport = undefined;
    animeModeStatus.hidden = true;
    syncDisplayUi();
    applyCharacter();
    return;
  }
  const requested = state.anime25dModel;
  const modelId = animeModels[requested] ? requested : DEFAULT_ANIME_MODEL;
  const model = animeModels[modelId];
  const missing = modelId !== requested;
  let message = missing ? `Das Paket für „${state.animeLocalName || 'Eigene Figur'}“ fehlt in diesem Browser. Öffne die ZIP-Datei erneut im Charaktereditor.` : '';
  if (reload || animeViewport?.modelId !== modelId) {
    syncDisplayUi();
    animeModeStatus.textContent = `${model.label} wird geladen …`;
    animeModeStatus.hidden = false;
    try {
      const view = await openAnimeViewport(modelId);
      if (request !== displayRequest) {
        view.dispose();
        return;
      }
      animeViewport?.dispose();
      animeViewport = view;
    } catch (error) {
      if (request !== displayRequest) return;
      console.warn('2.5D-Modell', error);
      if (isLocalAnimeModel(requested)) {
        message ||= `„${model.label}“ konnte nicht geöffnet werden. ${error.message} Du kannst das ZIP-Paket erneut laden.`;
        if (animeViewport?.modelId !== DEFAULT_ANIME_MODEL) {
          const fallback = await openAnimeViewport(DEFAULT_ANIME_MODEL).catch(() => undefined);
          if (request !== displayRequest) { fallback?.dispose(); return; }
          animeViewport?.dispose();
          animeViewport = fallback;
        }
      } else {
        message = `${model.label} konnte nicht geladen werden. ${error.message}`;
        selectAnimeId(animeViewport?.modelId ?? DEFAULT_ANIME_MODEL);
        if (!animeViewport) state.displayMode = '3d';
      }
      saveState();
    }
  }
  animeModeStatus.textContent = message;
  animeModeStatus.hidden = !message;
  syncDisplayUi();
  resize();
  applyCharacter();
}

function applyCharacter(preparedVrm = false) {
  const visiblePose = referencePreview ? { ...state,...referencePreview } : state;
  if (animeViewport) {
    const qa = draftPreview?.qa;
    const previewPose = qa?.compare ? rigTestSettings('neutral') : qa?.testPose;
    applyMannequin({ ...visiblePose, ...demoProportions, ...previewPose }, previewPose ? null : libraryHold);
    if (!previewPose && libraryPreview) showLibraryPreview();
    else updateAnimePose();
    if (qa?.baseline) queueRigFindings();
    syncPresetButtons();
    creativeQuality.refresh();
    return;
  }
  const overridden = localClothingSlots();
  if (activeVrm && !preparedVrm) {
    const outfit = activeVrm.wardrobe ? currentOutfit() : undefined;
    if (outfit && overridden.size) {
      for (const slot of overridden) outfit[slot] = slot === 'dress' ? 'none' : 'original';
      if (overridden.has('top') || overridden.has('bottom')) outfit.dress = 'none';
    }
    for (const [id, item] of Object.entries(state.localClothes[state.model] ?? {})) {
      const garment = localClothesSessions.get(id);
      if (garment) garment.object.visible = item.visible;
    }
    activeVrm.wardrobe?.equip(outfit);
    activeVrm.face?.set(state.faces[state.model]);
    activeVrm.bodyShapes?.set(state.bodyShapes[state.model]);
    activeVrm.applyPose(libraryPreview ? { ...visiblePose, clothGravity: false } : visiblePose, libraryHold, outfit);
  } else if (!activeVrm) {
    applyMannequin(visiblePose);
  }
  if (libraryPreview) showLibraryPreview();
  bodyShapePanel.show(activeVrm?.bodyShapes, state.bodyShapes[state.model]);
  applyAppearance();
  syncWardrobePanel(overridden);
  syncMotionControls();
  grid.visible = state.showGrid;
  document.querySelectorAll('[data-style]').forEach(el => el.classList.toggle('is-active', el.dataset.style === state.style));
  syncPresetButtons();
  document.getElementById('showGrid').checked = state.showGrid;
  document.getElementById('showJoints').checked = state.showJoints;
  applyLighting();
  creativeQuality.refresh();
}

function syncMotionControls() {
  const { hasSprings, hasCloth } = activeVrm?.motion ?? {};
  const available = hasSprings || hasCloth;
  clothGravityControl.checked = Boolean(available && state.clothGravity);
  clothGravityControl.disabled = !available;
  clothPauseButton.disabled = !available || !state.clothGravity;
  clothPauseButton.textContent = state.clothPaused ? 'Bewegung fortsetzen' : 'Bewegung einfrieren';
  if (!available) {
    clothesAvailability.textContent = activeVrm
      ? 'Dieses Modell hat keine Spring Bones oder für Stoffbewegung markierten Flächen.'
      : 'Diese Gliederpuppe hat keine bewegliche Kleidung oder Haare.';
  } else if (hasSprings && hasCloth) {
    clothesAvailability.textContent = 'Spring Bones und bewegliche Stoffflächen sind verfügbar.';
  } else {
    clothesAvailability.textContent = hasSprings
      ? 'Die Spring Bones dieses Modells bewegen die dafür vorbereiteten Haare oder Kleidung.'
      : 'Schwerkraft wirkt auf die beweglichen Teile der Kleidung.';
  }
}

function applyLighting() {
  lightEnabledInput.checked = state.lightEnabled;
  lightColorInput.value = state.lightColor;
  document.getElementById('surfaceStyle').value = state.surfaceStyle;
  const localFraming = usesLocalFraming(state.model);
  const toon = localFraming ? activeVrm?.toon : MODELS[state.model].toon;
  const lightSettings = localFraming ? { ...state, legs: 1 } : state;
  studioLight.apply(lightSettings, activeVrm?.object ?? figure, toon);
  studioLight.showHandle(state.lightEnabled && panelOpen && activeTab === 'light');
}

function getVrmModel(id) {
  if (!vrmModels.has(id)) {
    const loading = import('./vrm-character.js')
      .then(({ loadVrmCharacter }) => loadVrmCharacter(MODELS[id].url, MODELS[id].bodyShapeProfile))
      .catch(error => {
        vrmModels.delete(id);
        throw error;
      });
    vrmModels.set(id, loading);
  }
  return vrmModels.get(id);
}

function modelName(id) {
  return id === IMPORTED_MODEL ? importedVrm?.info.name ?? state.importedModel?.name ?? 'Eigenes VRM' : MODELS[id].label;
}

function syncImportPanel() {
  importedOption.hidden = importedOption.disabled = !importedVrm;
  importedOption.textContent = importedVrm?.info.name ?? '';
  const needsFile = state.importedModel && !importedVrm;
  importedHint.hidden = !needsFile;
  importedHint.textContent = needsFile ? `Wähle ${state.importedModel.name} erneut aus, um das gespeicherte Modell zu öffnen.` : '';
  removeVrmButton.hidden = !state.importedModel;
}

function usesLocalFraming(id) {
  return id === IMPORTED_MODEL || Boolean(MODELS[id]?.bodyShapeProfile);
}

function visibleCharacterBounds() {
  const object = activeVrm?.object ?? figure;
  object.updateMatrixWorld(true);
  const bounds = new THREE.Box3();
  object.traverseVisible(mesh => { if (mesh.isMesh) bounds.expandByObject(mesh, true); });
  return bounds;
}

function frameLocalModel(bounds = visibleCharacterBounds()) {
  if (bounds.isEmpty()) return;
  const sphere = bounds.getBoundingSphere(new THREE.Sphere());
  const halfFov = deg(perspectiveCamera.fov / 2);
  const limitingAngle = Math.min(halfFov, Math.atan(Math.tan(halfFov) * viewAspect));
  const distance = Math.max(controls.minDistance, 1.12 * sphere.radius / Math.sin(limitingAngle));
  const direction = camera.position.clone().sub(controls.target).normalize();
  controls.maxDistance = Math.max(15, distance * 1.5);
  const view = captureCamera();
  restoreCameraView({ ...view, target: sphere.center.toArray(),
    position: sphere.center.clone().addScaledVector(direction, distance).toArray(),
    orthoHeight: 2.22 * sphere.radius / Math.min(1, viewAspect) });
}

function activateModel(id, nextVrm, preparedBounds) {
  const previousVrm = activeVrm;
  if (state.model !== id || previousVrm !== nextVrm) resetPoseTools();
  const localFraming = usesLocalFraming(id);
  if (localFraming && !usesLocalFraming(state.model)) {
    builtinCamera = { position: camera.position.clone(), target: controls.target.clone() };
  } else if (!localFraming && builtinCamera) {
    camera.position.copy(builtinCamera.position);
    controls.target.copy(builtinCamera.target);
    controls.maxDistance = 15;
    camera.far = 100;
    camera.updateProjectionMatrix();
    controls.update();
    builtinCamera = undefined;
  }
  if (previousVrm !== nextVrm) {
    clayView.clear();
    wardrobePanel.cancelLocalImport();
    if (poseLibrary.previewActive) poseLibrary.cancel({ restore: false });
    libraryPreview = undefined;
    if (previousVrm) scene.remove(previousVrm.object);
    if (nextVrm) scene.add(nextVrm.object);
    activeVrm = nextVrm;
  }
  state.model = id;
  applyBodyProfile(id);
  syncImportPanel();
  modelSelect.value = id;
  figure.visible = !activeVrm;
  const bodyHint = document.getElementById('importedBodyHint');
  bodyHint.hidden = !localFraming;
  bodyHint.textContent = nextVrm?.bodyShapes
    ? 'Die Gesamtgröße skaliert die ganze Figur. Modellspezifische Körperformen stehen unter „Erweiterte Körperform“.'
    : 'Bei eigenen Modellen kannst du die Gesamtgröße einstellen.';
  if (nextVrm?.bodyShapes) {
    const shapes = readBodyShapeSettings(state.bodyShapes[id], nextVrm.bodyShapes.fields);
    if (Object.keys(shapes).length) state.bodyShapes[id] = shapes;
    else delete state.bodyShapes[id];
  }
  mannequinControls.classList.toggle('hidden', Boolean(activeVrm));
  document.getElementById('showJoints').disabled = Boolean(activeVrm);
  document.getElementById('jointAvailability').classList.toggle('hidden', !activeVrm);
  if (!animeViewport) modelLabel.textContent = modelName(id);
  modelStatus.textContent = '';
  document.getElementById('faceUnavailable').textContent = localFraming
    ? 'Dieses Modell enthält keine unterstützten Gesichtsausdrücke.'
    : 'Gesichtsausdrücke sind bei den VRM-Figuren im Menü Figur verfügbar.';
  facePanel.show(activeVrm?.face, state.faces[id]);
  syncAppearancePanel();
  syncSliders();
  applyCharacter(Boolean(preparedBounds) && !libraryHold);
  if (localFraming && previousVrm !== nextVrm) frameLocalModel(preparedBounds);
  syncStudioFigure();
}

async function selectModel(id, cameraView) {
  const request = ++modelRequest;
  const missing = id === IMPORTED_MODEL && !importedVrm;
  if (missing) {
    id = DEFAULTS.model;
    cameraView = null;
  }
  const label = modelName(id);
  modelSelect.value = id;
  const url = MODELS[id]?.url;
  modelStatus.textContent = url && id !== state.model ? `${label} wird geladen …` : '';
  try {
    const nextVrm = id === IMPORTED_MODEL ? importedVrm.avatar : url ? await getVrmModel(id) : undefined;
    if (request !== modelRequest) return;
    missingImportedModel = missing;
    activateModel(id, nextVrm);
    restoreCameraView(cameraView);
    saveState();
    return true;
  } catch (error) {
    if (request !== modelRequest) return;
    console.warn('VRM konnte nicht geladen werden.', error);
    modelSelect.value = state.model;
    const detail = MODELS[id]?.bodyShapeProfile ? ` ${error.message}` : '';
    modelStatus.textContent = `${label} konnte nicht geladen werden.${detail} Aktive Figur: ${modelName(state.model)}.`;
  }
}

async function importLocalModel(file, { cached = false } = {}) {
  const request = ++modelRequest;
  modelSelect.value = state.model;
  modelStatus.textContent = `${file.name} wird lokal geöffnet …`;
  let avatar;
  let bounds;
  let reopening, importedPose, importedCamera, info;
  let importedProportions;
  try {
    if (!/\.vrm$/i.test(file.name)) throw new Error('Bitte wähle eine Datei mit der Endung .vrm.');
    const { loadLocalVrmCharacter } = await import('./vrm-character.js');
    avatar = await loadLocalVrmCharacter(file);
    if (request !== modelRequest) {
      avatar.dispose();
      return;
    }
    info = { name: file.name, size: file.size, sha256: avatar.fileSha256 };
    reopening = sameVrmFile(info, state.importedModel);
    if ((cached || missingImportedModel) && !reopening) {
      avatar.dispose();
      modelStatus.textContent = `Wähle die ursprüngliche VRM-Datei „${state.importedModel.name}“ für dieses Projekt.`;
      return;
    }
    importedPose = reopening ? state.importedModel.pose : undefined;
    importedCamera = reopening ? state.importedModel.cameraView : null;
    if (reopening) {
      importedProportions = state.proportions[IMPORTED_MODEL] ??
        readBodyProfiles(null, BODY_FIELDS, [IMPORTED_MODEL], IMPORTED_MODEL, importedPose)[IMPORTED_MODEL];
    }
    checkImportedMotion(avatar);
    if (reopening) avatar.face?.set(state.faces[IMPORTED_MODEL]);
    avatar.applyPose({ ...state, ...demoProportions, ...importedPose, ...importedProportions });
    bounds = new THREE.Box3().setFromObject(avatar.object, true);
    if (bounds.isEmpty() || ![...bounds.min, ...bounds.max].every(Number.isFinite)) {
      throw new Error('Das Skelett kann mit der gespeicherten Pose nicht dargestellt werden.');
    }
  } catch (error) {
    avatar?.dispose();
    if (request !== modelRequest) return;
    if (avatar) console.warn('VRM konnte nicht in Pose dargestellt werden.', error);
    modelStatus.textContent = `${file.name}: ${error.message}`;
    return;
  }

  let storageError = '';
  if (!cached) {
    try { await keepOriginal(file, info.sha256, true); }
    catch { storageError = ' Der Browser konnte die Originaldatei nicht dauerhaft speichern. Sichere das Projekt als ZIP.'; }
  }
  if (request !== modelRequest) { avatar.dispose(); return; }
  const previous = importedVrm;
  if (reopening) {
    Object.assign(state, importedPose);
    if (importedProportions) state.proportions = { ...state.proportions, [IMPORTED_MODEL]: importedProportions };
    if (importedPose && Object.hasOwn(importedPose, 'libraryPose')) restoreLibraryPose();
  } else {
    restoreTemplateSettings();
    const { [IMPORTED_MODEL]: previousProfile, ...profiles } = state.proportions;
    state.proportions = profiles;
    delete state.faces[IMPORTED_MODEL];
    delete state.appearances[IMPORTED_MODEL];
    delete state.accessories[IMPORTED_MODEL];
    localAssetSources.reconcile(state.accessories);
  }
  importedVrm = { avatar, info, original: file };
  state.importedModel = info;
  missingImportedModel = false;
  activateModel(IMPORTED_MODEL, avatar, bounds);
  restoreCameraView(importedCamera);
  previous?.avatar.dispose();
  saveState();
  modelStatus.textContent = `${info.name} wurde importiert.${storageError}`;
  return true;
}

function checkImportedMotion(avatar) {
  const { anatomicalNodes:nodes }=avatar;
  const segment=(a,b)=>nodes[a].getWorldPosition(new THREE.Vector3()).distanceTo(nodes[b].getWorldPosition(new THREE.Vector3()));
  const pairs=['left','right'].flatMap(side=>[['UpperArm','LowerArm'],['LowerArm','Hand'],['UpperLeg','LowerLeg'],['LowerLeg','Foot']]
    .map(([a,b])=>[side+a,side+b]));
  const sample=pose=>avatar.applyPose({ ...state,...demoProportions,...POSE_OFFSETS,...PRESETS.neutral,...pose,clothGravity:false });
  sample({});
  const lengths=pairs.map(([a,b])=>segment(a,b));
  if (lengths.some(n=>!Number.isFinite(n)||n<1e-5)) throw new Error('Das VRM besitzt keine durchgehend auswertbaren Gliedmaßensegmente.');
  const checks=[];
  for (const side of ['left','right']) {
    sample({});
    const active=nodes[side+'UpperArm'], opposite=nodes[oppositeSide(side)+'UpperArm'];
    const same=opposite.quaternion.clone(), initial=active.quaternion.clone();
    sample({[side+'Arm']:60});
    const angular=(a,b)=>a.clone().normalize().angleTo(b.clone().normalize());
    checks.push({side, ownRadians:angular(active.quaternion,initial),oppositeRadians:angular(opposite.quaternion,same),
      maximumLengthDeviation:Math.max(...pairs.map(([a,b],i)=>Math.abs(segment(a,b)-lengths[i])/lengths[i]))});
  }
  const sides=checks.every(check=>check.oppositeRadians<=1e-4&&check.ownRadians>=.12);
  if (!sides) throw new Error('Die erwartete anatomische Seitenbewegung ist für dieses VRM nicht reproduzierbar.');
  const lengthsStable=checks.every(check=>check.maximumLengthDeviation<=.005);
  avatar.importProfile.technicalChecks=['Eingebettete Struktur','Endliche neutrale Lage','Geprüfte einseitige Armbewegungen',
    lengthsStable?'Stabile technische Segmentlängen in Prüfposen':'Segmentlängentest weicht ab. Gizmo und Referenztransfer sind eingeschränkt.'];
  avatar.importProfile.motion={sides,lengthsStable,checks};
}

async function restore3dModel(id, view) {
  if (id === IMPORTED_MODEL && !sameVrmFile(importedVrm?.info, state.importedModel)) {
    const info = state.importedModel;
    const pending = modelRequest;
    const original = await getOriginal(info?.sha256).catch(() => null);
    if (state.importedModel !== info || pending !== modelRequest) return false;
    if (original && await importLocalModel(new File([original], info.name), { cached: true })) {
      restoreCameraView(view);
      saveState();
      return true;
    }
  }
  return selectModel(id, view);
}

function releaseImportedModel() {
  const previous = importedVrm;
  importedVrm = undefined;
  if (state.model === IMPORTED_MODEL) activateModel(DEFAULTS.model);
  previous?.avatar.dispose();
  syncImportPanel();
}

function buildSliders(fields, container, apply = applyCharacter) {
  for (const field of fields) {
    const wrapper = document.createElement('div');
    wrapper.className = 'slider-control';
    if (field.key.endsWith('Curl')) wrapper.setAttribute('data-only-3d', '');
    const label = document.createElement('label');
    label.className = 'slider-label';
    const name = document.createElement('span');
    name.textContent = field.label;
    const output = document.createElement('output');
    label.append(name, output);
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.className = 'slider';
    slider.min = field.min;
    slider.max = field.max;
    slider.step = field.step;
    slider.id = `control-${field.key}`;
    label.htmlFor = slider.id;
    const paint = () => { slider.value = String(state[field.key]); output.value = `${state[field.key]}${field.unit}`; };
    paint();
    slider.addEventListener('input', () => {
      const isPose = POSE_FIELDS.includes(field);
      if (isPose && referencePreview) referenceTools.invalidate();
      const settings = isPose ? currentPoseSettings() : state;
      settings[field.key] = Number(slider.value);
      if (isPose) settings.preset = 'custom';
      if (settings !== state) draftPreview.qa.compare = false;
      if (BODY_FIELDS.includes(field)) {
        state.proportions = { ...state.proportions,
          [state.model]: { ...state.proportions[state.model], [field.key]: settings[field.key] } };
      }
      syncSliders();
      apply();
      if (settings === state) queueSave();
    });
    slider.addEventListener('change', () => { if (saveTimer !== undefined) saveState(); });
    wrapper.append(label,slider);
    container.append(wrapper);
  }
}
buildSliders(BODY_FIELDS, document.getElementById('bodyControls'));
buildSliders(BASIC_POSE_FIELDS.filter(field => field.key.startsWith('head')), document.getElementById('headPoseControls'));
buildSliders(BASIC_POSE_FIELDS.filter(field => field.key === 'torsoTurn'), document.getElementById('torsoPoseControls'));
buildSliders(ANIME_TORSO_FIELDS, document.getElementById('animeTorsoControls'));
const limbFields = [...BASIC_POSE_FIELDS, ...EXTRA_LIMB_FIELDS, ...KNEE_TWIST_FIELDS];
buildSliders(limbFields.filter(field => /Arm|Elbow|Forearm/.test(field.key)), document.getElementById('extraLimbControls'));
buildSliders(limbFields.filter(field => /Leg|Knee|Hip/.test(field.key)), document.getElementById('legPoseControls'));
buildSliders(HAND_FIELDS[0], document.getElementById('leftHandControls'));
buildSliders(HAND_FIELDS[1], document.getElementById('rightHandControls'));
buildSliders(LIGHT_FIELDS, document.getElementById('lightControls'), applyLighting);
function syncSliders(fields = [...BODY_FIELDS, ...POSE_FIELDS, ...LIGHT_FIELDS]) {
  const pose = currentPoseSettings();
  constrainCoupledJoints(pose);
  for (const field of fields) {
    const settings = POSE_FIELDS.includes(field) ? pose : state;
    const input = document.getElementById(`control-${field.key}`);
    const { min, max } = getPoseLimit(field, settings);
    input.min = min;
    input.max = max;
    const unsupported = !animeViewport && activeVrm?.unavailableFields.has(rigPoseKey(field.key));
    input.parentElement.hidden = Boolean(unsupported);
    input.disabled = min === max || Boolean(unsupported) ||
      Boolean(libraryPreview && settings === state && POSE_FIELDS.includes(field));
    input.value = String(settings[field.key]);
    input.previousElementSibling.querySelector('output').value = `${settings[field.key]}${field.unit}`;
  }
}
function allowsAnimeTab(tab) {
  return animeTabs.has(tab) || (tab === 'clothes' && Boolean(animeClothingOptions())) ||
    (tab === 'face' && (animeViewport?.faceExpressions || animeViewport?.faceExpressionsError || animeViewport?.eyeGaze));
}

function changeTab(tab, open = true) {
  if (animeViewport && !allowsAnimeTab(tab)) tab = 'figure';
  if (activeTab !== tab) settingsPanel.scrollTop = 0;
  activeTab = tab;
  panelOpen = open;
  if (open && tab === 'face' && !animeViewport) facePanel.show(activeVrm?.face, state.faces[state.model]);
  if (open && tab === 'appearance') syncAppearancePanel();
  if (open && tab === 'view') syncCameraPanel();
  workspace.classList.toggle('panel-collapsed', !open);
  settingsPanel.hidden = !open;
  toolsToggle.setAttribute('aria-expanded', String(open));
  toolsToggle.textContent = open ? 'Panel ausblenden' : 'Panel einblenden';
  for (const button of toolButtons) {
    const selected = button.dataset.tab === tab;
    document.getElementById(button.getAttribute('aria-controls')).classList.toggle('hidden', !selected);
    button.classList.toggle('is-active', selected && open);
    button.setAttribute('aria-pressed', String(selected && open));
  }
  studioLight.showHandle(!animeViewport && state.lightEnabled && open && tab === 'light');
}
const readPoseFields = () => Object.fromEntries(POSE_FIELDS.map(({key})=>[key,state[key]]));
const captureEditablePose = () => ({ values:readPoseFields(),preset:state.preset,bookmark:state.libraryPose,observation:state.referencePose });
function restoreEditablePose({values,preset,bookmark,observation}) { applyProjectPose(values,preset,bookmark);state.referencePose=observation??null; }
function activePoseKey() { return draftPreview || libraryPreview || libraryHold || (state.displayMode==='2.5d'&&!animeViewport) ? null : animeViewport ?? activeVrm ?? mannequin; }
function constrainStudioValues(pose) {
  readRangeValues(POSE_FIELDS,pose,pose);
  constrainCoupledJoints(pose);
  return pose;
}
function previewStudioValues(values) {
  Object.assign(state, values, { preset:'custom' });
  syncSliders();
  applyCharacter();
}
const undoButton=document.getElementById('studioUndo'), redoButton=document.getElementById('studioRedo');
const poseHistory=createPoseHistory({ key:activePoseKey,capture:captureEditablePose,apply(entry) {
  restoreEditablePose(entry); saveState();
}, changed(undo,redo) {undoButton.disabled=!undo;redoButton.disabled=!redo;} });
undoButton.addEventListener('click',()=>poseHistory.undo());
redoButton.addEventListener('click',()=>poseHistory.redo());
const pickSurface=createSurfacePicker();

function poseNodeSet() { return !animeViewport && activeVrm ? activeVrm.normalizedNodes : mannequinNodes; }
function sampleStudioPose(pose, read) {
  const avatar=!animeViewport && activeVrm;
  const nodes=poseNodeSet();
  const touched = Object.values(nodes);
  const rotations = touched.map(node=>node.quaternion.clone());
  try {
    if (avatar) avatar.sampleStudioPose(pose);
    else applyMannequinJoints(pose);
    return read(nodes);
  } finally { touched.forEach((node,i)=>node.quaternion.copy(rotations[i])); }
}

function gizmoRig() {
  const identity=activePoseKey();
  if (!identity || referencePreview || (!animeViewport && activeVrm?.importProfile?.motion?.lengthsStable===false)) return null;
  const drawn=Boolean(animeViewport);
  const nodes=poseNodeSet();
  const jointFields=id=>studioJoints[id].fields.map(field=>{
    if (!field || (!drawn && (field==='torsoPitch'||field==='torsoTilt'||activeVrm?.unavailableFields.has(rigPoseKey(field))))) return null;
    const {min,max}=getPoseLimit(POSE_FIELDS.find(item=>item.key===field));
    return min===max ? null : field;
  });
  const supports=id=>Boolean(studioJoints[id]&&nodes[id]&&jointFields(id).some(Boolean));
  return { identity,drawn,supports,fields:jointFields,
    pick: point=>drawn ? animeViewport.pickLimb(point) : pickSurface(activeVrm?.object??figure,camera,point,activeVrm?.anatomicalNodes??nodes),
    rotation(id,pose) { return sampleStudioPose(pose,current=>current[id].getWorldQuaternion(new THREE.Quaternion())); },
    geometry(id,rect) {
      const world=nodes[id].getWorldQuaternion(new THREE.Quaternion());
      if (!drawn) return jointGeometry(nodes[id].getWorldPosition(new THREE.Vector3()),world,camera,rect);
      const frame=animeViewport.jointFrames()?.get(studioJoints[id].layer);
      return frame && jointGeometry(new THREE.Vector3(frame.x,frame.y,0),world,animeViewport.guideCamera,rect);
    }
  };
}
renderer.domElement.tabIndex=0;
const jointGizmo=bindJointGizmo({stage,canvas:renderer.domElement,rig:gizmoRig,controls,
  readPose:readPoseFields,capture:captureEditablePose,preview:previewStudioValues,restore:restoreEditablePose,
  commit:entry=>poseHistory.commit(entry),save:saveState,constrain:constrainStudioValues});
function measureReferencePose(observation) {
  const rig=gizmoRig();
  if (!rig) return {status:'rejected',reason:'Beende zuerst die aktuelle Vorschau oder wähle eine verfügbare Figur.'};
  const start=readPoseFields();
  const result=fitReference(observation,{ start, drawn:rig.drawn, constrain:constrainStudioValues,
    fields(group,segments) {
      const observed=new Set(segments.flatMap(segment=>[segment.from]));
      return group.filter(key=>observed.has(key)).flatMap(key=>rig.fields(key).filter(field=>field&&!/Twist$/.test(field)));
    },
    sample(pose) {
      return sampleStudioPose(pose,nodes=>{
        if (rig.drawn) {
          const frames=animeViewport.sampleFrames();
          return Object.fromEntries(Object.keys(landmarkJoints).flatMap(id=>{
            const layer=studioJoints[id]?.layer ?? oppositeSide(id.startsWith('left')?'left':'right')+'Foot';
            const frame=frames.get(layer);
            return frame ? [[id,[frame.x,frame.y]]] : [];
          }));
        }
        return Object.fromEntries(Object.keys(landmarkJoints).flatMap(id=>nodes[id]?
          [[id,nodes[id].getWorldPosition(new THREE.Vector3()).toArray()]]:[]));
      });
    }
  });
  return { ...result, identity:rig.identity, start };
}
function checkReferenceTarget(result) {
  if (result.identity!==activePoseKey() || JSON.stringify(result.start)!==JSON.stringify(readPoseFields())) {
    throw new Error('Ziel oder Pose wurde geändert. Analysiere das Bild erneut.');
  }
}
function applyReferencePose(result,observation) {
  if (result.status==='rejected') throw new Error(result.reason);
  checkReferenceTarget(result);
  const before=captureEditablePose();
  referencePreview=null;
  previewStudioValues(result.pose);
  state.referencePose=observation;
  poseHistory.commit(before);
  saveState();
}
const referenceTools=bindReferencePose(document.getElementById('referencePosePanel'),{
  fit:measureReferencePose,
  preview(result) {checkReferenceTarget(result);jointGizmo.clear();referencePreview=result.pose;applyCharacter();},
  discard() {referencePreview=null;applyCharacter();},
  apply:applyReferencePose
});
function resetPoseTools() { jointGizmo.clear(); poseHistory.clear(); referenceTools.invalidate(); }

const studioPicks = [...document.querySelectorAll('[data-studio-model]')];
const personalPoses = bindPersonalPoses(document.getElementById('personalPoses'), {
  fields: POSE_FIELDS,
  readBookmark: readLibraryBookmark,
  rig() {
    if (draftPreview || (state.displayMode === '2.5d' && !animeViewport)) return null;
    const representation = animeViewport ? '2.5d' : '3d';
    const id = animeViewport?.modelId ?? state.model;
    if (id === IMPORTED_MODEL) return importedVrm?.info.sha256 ? `3d:vrm:${importedVrm.info.sha256}` : null;
    const revision = localAnimeEntries.get(id)?.revision;
    if (isLocalAnimeModel(id)) return revision === undefined ? null : `2.5d:${id}:${revision}`;
    const model = previewCatalog.find(entry => entry.id === id && entry.representation === representation);
    return model ? `${representation}:${id}:${model.modelVersion}` : null;
  },
  capture() {
    if (libraryPreview || referencePreview) return null;
    return captureEditablePose();
  },
  apply(entry) {const before=captureEditablePose();restoreEditablePose(entry);poseHistory.commit(before);saveState();},
  transfer(observation) {applyReferencePose(measureReferencePose(observation),observation);},
  download
});

function syncStudioFigure() {
  const active = animeViewport?.modelId ?? state.model;
  const representation = animeViewport ? '2.5d' : '3d';
  for (const button of studioPicks) {
    button.disabled = Boolean(draftPreview);
    button.setAttribute('aria-pressed', String(!draftPreview && button.dataset.studioModel === active &&
      button.dataset.representation === representation));
  }
  personalPoses.refresh();
  if (state.personalCharacter && !draftPreview) {
    modelLabel.textContent = `${state.personalCharacter.name} · ${representation === '2.5d' ? '2.5D' : '3D'}`;
  }
}

async function selectStudioCharacter(id, representation) {
  resetPoseTools();
  restoreTemplateSettings();
  state.displayMode = representation;
  if (representation === '2.5d') selectAnimeId(id);
  await syncDisplayMode();
  if (state.displayMode !== representation) return;
  if (representation === '3d') await selectModel(id);
  else saveState();
}

const characterGroups = ['proportions','faces','appearances','wardrobes','accessories','bodyShapes','localClothes','animeAppearance','animeClothing'];
function restoreTemplateSettings() {
  const backup=state.templateBackup;
  state.personalCharacter=null;
  state.templateBackup=null;
  if (!backup || backup.model===IMPORTED_MODEL) return;
  const { model,settings }=backup;
  const merged={...projectSettings(),style:settings.prefs?.style,animeTop:settings.prefs?.animeTop};
  for (const group of characterGroups) {
    merged[group]={...state[group]};
    delete merged[group][model];
    if (settings[group]!==undefined) merged[group][model]=settings[group];
  }
  readState(merged);
}
bindCharacterLibrary(document.getElementById('personalCharacters'), {
  capture() {
    if (draftPreview || libraryPreview || referencePreview || missingImportedModel || state.displayMode === '2.5d' && animeViewport?.modelId !== state.anime25dModel) {
      throw new Error('Schließe die Vorschau oder stelle zuerst das Originalmodell wieder her.');
    }
    const active = animeViewport?.modelId ?? state.model;
    const project = { app:'Atelier 3D', version:1, ...packagePose(), displayMode:state.displayMode,
      model: animeViewport ? DEFAULTS.model : state.model, anime25dModel: animeViewport ? active : DEFAULT_ANIME_MODEL,
      animeLocalName: localAnimeEntries.get(active)?.name ?? null, style:state.style, animeTop:state.animeTop };
    for (const group of characterGroups) project[group] = structuredClone(state[group]?.[active] === undefined ? {} : { [active]:state[group][active] });
    if (state.model === IMPORTED_MODEL && !animeViewport) project.importedModel = { ...importedVrm.info, pose:packagePose() };
    return { source: animeViewport ? (isLocalAnimeModel(active) ? 'openbone' : 'template') : active === IMPORTED_MODEL ? 'vrm' : 'template', project };
  },
  async apply(record) {
    restoreTemplateSettings();
    const current = projectSettings();
    const target = record.project;
    const model = target.displayMode === '2.5d' ? target.anime25dModel : target.model;
    const merged = { ...current, ...target, cameraView:current.cameraView, personalCharacter:{ id:record.id, name:record.name, style:record.style } };
    merged.templateBackup={model,settings:{prefs:{style:current.style,animeTop:current.animeTop},
      ...Object.fromEntries(characterGroups.flatMap(group=>current[group]?.[model]===undefined?[]:[[group,current[group][model]]]))}};
    merged.importedModel = target.model === IMPORTED_MODEL ? target.importedModel : current.importedModel;
    if (target.displayMode === '2.5d') merged.model = current.model;
    for (const group of characterGroups) {
      merged[group] = { ...current[group] };
      delete merged[group][model];
      if (target[group]?.[model] !== undefined) merged[group][model] = target[group][model];
    }
    await restoreProject(merged);
  },
  original: projectOriginal, restoreOriginal, download
});
document.getElementById('newCharacterVrm').addEventListener('click', () => localVrmInput.click());

for (const button of studioPicks) {
  button.addEventListener('click', () => selectStudioCharacter(button.dataset.studioModel, button.dataset.representation));
}
for (const button of toolButtons) {
  button.addEventListener('click', () => changeTab(button.dataset.tab, !panelOpen || activeTab !== button.dataset.tab));
}
document.querySelectorAll('[data-open-tools]').forEach(button =>
  button.addEventListener('click', () => changeTab(button.dataset.openTools))
);
toolsToggle.addEventListener('click', () => changeTab(activeTab, !panelOpen));
modeSelect.addEventListener('change', () => {
  restoreTemplateSettings();
  resetPoseTools();
  state.displayMode = modeSelect.value;
  syncDisplayMode();
  saveState();
});
animeModelSelect.addEventListener('change', async () => {
  const model=readAnimeModel(animeModelSelect.value);
  restoreTemplateSettings();resetPoseTools();
  selectAnimeId(model);
  showLibraryMessage(localAnimeStatus, localAnimeError);
  await syncDisplayMode();
  saveState();
});
animeGuide.addEventListener('change', () => {
  if (draftPreview) {
    draftPreview.qa.joints = animeGuide.checked;
    syncRigQuality();
    updateAnimePose();
    return;
  }
  state.animeShowRig = animeGuide.checked;
  if (animeViewport) updateAnimePose();
  saveState();
});
function setFrontZoom(value) {
  if (draftPreview) return;
  state.animeFrontZoom = readFrontZoom(value);
  syncFrontView();
  queueSave();
}
animeFrontZoom.addEventListener('input', () => setFrontZoom(animeFrontZoom.valueAsNumber));
for (const id of ['animePanX', 'animePanY']) {
  document.getElementById(id).addEventListener('input', event => {
    if (draftPreview) return;
    state[id] = readPan(event.target.valueAsNumber);
    syncFrontView(); queueSave();
  });
}
document.getElementById('animeFrontReset').addEventListener('click', () => {
  state.animePanX = state.animePanY = 0;
  setFrontZoom(100);
});
pngGuides.addEventListener('change', () => { state.pngGuides = pngGuides.checked; saveState(); });
animeHairPreview.addEventListener('change', () => {
  if (!animeViewport?.hairPreview) return;
  editAnimeAppearance({ showHair: animeHairPreview.checked });
  syncAnimeHairMotion();
  updateAnimePose();
  saveState();
});
animeHairMotionControls.addEventListener('input', () => {
  if (!animeViewport?.hairMotion) return;
  editAnimeAppearance({ hairMotion: readHairMotionSettings({
    enabled: animeHairMotionEnabled.checked,
    strength: animeHairMotionStrength.valueAsNumber
  }) });
  syncAnimeHairMotion();
  updateAnimePose();
  saveState();
});
document.getElementById('animeHairMotionReset').addEventListener('click', () => {
  if (!animeViewport?.hairMotion) return;
  animeViewport.resetHairMotion();
  updateAnimePose();
});
animeFaceControls.addEventListener('change', () => {
  if (!animeViewport?.faceExpressions) return;
  stopAnimeBlink();
  editAnimeAppearance({ face: readAnimeFace({
    preset: animeExpression.value,
    eyesClosed: animeEyesClosed.checked,
    mouthOpen: animeMouthOpen.checked
  }) });
  syncAnimeFace();
  updateAnimePose();
  saveState();
});
animeBlink.addEventListener('click', () => {
  if (!animeViewport?.faceExpressions || activeAnimeAppearance().face.eyesClosed) return;
  stopAnimeBlink();
  blinkTimer = setTimeout(() => {
    blinkTimer = undefined;
    updateAnimePose();
  }, 160);
  updateAnimePose();
});
document.getElementById('animeFaceReset').addEventListener('click', () => {
  if (!animeViewport?.faceExpressions) return;
  stopAnimeBlink();
  editAnimeAppearance({ face: readAnimeFace() });
  syncAnimeFace(); updateAnimePose(); saveState();
});
function setAnimeGaze(gaze) {
  if (!animeViewport?.eyeGaze) return;
  editAnimeAppearance({ gaze: readAnimeGaze(gaze) });
  syncAnimeFace();
  updateAnimePose();
  saveState();
}
animeGazeControls.addEventListener('input', () => setAnimeGaze({
  x: animeGazeX.valueAsNumber, y: animeGazeY.valueAsNumber
}));
document.getElementById('animeGazeReset').addEventListener('click', () => setAnimeGaze(DEFAULT_ANIME_GAZE));
animeVariantFields.addEventListener('change', event => {
  const { variantGroup } = event.target.dataset;
  if (!animeViewport?.variants.some(group => group.id === variantGroup)) return;
  const limbVariants = { ...activeAnimeAppearance().limbVariants };
  if (event.target.value === 'auto') delete limbVariants[variantGroup];
  else limbVariants[variantGroup] = event.target.value;
  editAnimeAppearance({ limbVariants });
  if (draftPreview) {
    draftPreview.qa.summary = undefined;
    syncRigQuality();
  }
  applyCharacter();
  saveState();
});
animeClothesFields.addEventListener('change', event => {
  const { modelId } = animeViewport;
  const { layer } = event.target.dataset;
  if (draftPreview) {
    const hidden = { ...draftPreview.clothing };
    if (event.target.checked) delete hidden[layer];
    else hidden[layer] = false;
    draftPreview.clothing = Object.keys(hidden).length ? hidden : undefined;
    document.getElementById('animeClothesReset').disabled = !draftPreview.clothing;
    updateAnimePose();
    return;
  }
  state.animeClothing = readAnimeClothing({
    ...state.animeClothing,
    [modelId]: { ...state.animeClothing[modelId], [layer]: event.target.checked }
  });
  document.getElementById('animeClothesReset').disabled = !state.animeClothing[modelId];
  updateAnimePose();
  saveState();
});
document.getElementById('animeClothesReset').addEventListener('click', () => {
  if (draftPreview) {
    draftPreview.clothing = undefined;
    syncAnimeClothing();
    updateAnimePose();
    return;
  }
  state.animeClothing = readAnimeClothing({ ...state.animeClothing, [animeViewport.modelId]: {} });
  syncAnimeClothing();
  updateAnimePose();
  saveState();
});
modelSelect.addEventListener('change', () => { const model=modelSelect.value;restoreTemplateSettings();selectModel(model); });
document.getElementById('importVrm').addEventListener('click', () => localVrmInput.click());
localVrmInput.addEventListener('change', () => {
  const file = localVrmInput.files?.[0];
  localVrmInput.value = '';
  if (!file) return;
  void (async () => {
    if (!await importLocalModel(file)) return;
    state.displayMode = '3d';
    await syncDisplayMode();
    saveState();
  })();
});
removeVrmButton.addEventListener('click', () => {
  missingImportedModel = false;
  ++modelRequest;
  state.importedModel = null;
  delete state.faces[IMPORTED_MODEL];
  delete state.appearances[IMPORTED_MODEL];
  delete state.accessories[IMPORTED_MODEL];
  localAssetSources.reconcile(state.accessories);
  releaseImportedModel();
  modelSelect.value = state.model;
  modelStatus.textContent = '';
  saveState();
});
lightEnabledInput.addEventListener('change', () => {
  state.lightEnabled = lightEnabledInput.checked;
  applyLighting();
  saveState();
});
lightColorInput.addEventListener('input', () => {
  state.lightColor = lightColorInput.value;
  applyLighting();
  saveState();
});
for (const button of document.querySelectorAll('[data-light-preset]')) {
  button.addEventListener('click', () => {
    Object.assign(state, LIGHT_PRESETS[button.dataset.lightPreset]);
    syncSliders(LIGHT_FIELDS); applyLighting(); saveState();
  });
}
document.getElementById('surfaceStyle').addEventListener('change', event => {
  state.surfaceStyle = event.target.value === 'clay' ? 'clay' : 'original';
  if (state.surfaceStyle === 'original') clayView.clear();
  saveState();
});
clothGravityControl.addEventListener('change', () => {
  state.clothGravity = clothGravityControl.checked;
  state.clothPaused = false;
  applyCharacter();
  saveState();
});
clothPauseButton.addEventListener('click', () => {
  state.clothPaused = !state.clothPaused;
  syncMotionControls();
  saveState();
});
document.querySelectorAll('[data-style]').forEach(button => button.addEventListener('click', () => {
  state.style = button.dataset.style; applyCharacter(); saveState();
}));
document.querySelectorAll('[data-preset]').forEach(button => button.addEventListener('click', () => {
  applyProjectPose(PRESETS[button.dataset.preset], button.dataset.preset);
  changeTab('pose');
  toast('Pose angewendet – Gelenke kannst du links anpassen.');
}));
document.getElementById('bodyReset').addEventListener('click', () => {
  const { [state.model]: previousProfile, ...profiles } = state.proportions;
  state.proportions = profiles;
  delete state.bodyShapes[state.model];
  applyBodyProfile(state.model);
  syncSliders(); applyCharacter(); saveState();
});
document.getElementById('showGrid').addEventListener('change', e => { state.showGrid = e.target.checked; applyCharacter(); saveState(); });
document.getElementById('showJoints').addEventListener('change', e => { state.showJoints = e.target.checked; applyCharacter(); saveState(); });
document.getElementById('cameraReset').addEventListener('click', () => {
  restoreCameraView({ position: startCamera.toArray(), target: targetCamera.toArray() });
  if (usesLocalFraming(state.model)) frameLocalModel();
  saveState();
  toast('Kamera zurückgesetzt.');
});
document.getElementById('cameraFit').addEventListener('click', () => { frameLocalModel(); saveState(); });
document.querySelectorAll('[data-camera-angle]').forEach(button => button.addEventListener('click', () => {
  const direction = new THREE.Vector3(...viewDirection(Number(button.dataset.cameraAngle) || 0,
    Number(button.dataset.cameraElevation) || 0));
  const position = controls.target.clone().addScaledVector(direction, camera.position.distanceTo(controls.target));
  restoreCameraView({ ...captureCamera(), position: position.toArray() });
  saveState();
}));

const cameraProjection = document.getElementById('cameraProjection');
const cameraFov = document.getElementById('cameraFov');
const cameraOrthoHeight = document.getElementById('cameraOrthoHeight');
const cameraDistance = document.getElementById('cameraDistance');
const cameraLock = document.getElementById('cameraLock');
const cameraPresetName = document.getElementById('cameraPresetName');
const cameraPresetSelect = document.getElementById('cameraPresetSelect');

function syncCameraPanel() {
  const view = captureCamera();
  cameraProjection.value = view.projection;
  cameraFov.value = view.fov;
  document.getElementById('cameraFovValue').value = `${view.fov}° · ${Math.round(equivalentFocalLength(view.fov))} mm (36 × 24)`;
  document.getElementById('perspectiveLens').hidden = view.projection === 'orthographic';
  document.getElementById('orthoLens').hidden = view.projection !== 'orthographic';
  if (document.activeElement !== cameraOrthoHeight) cameraOrthoHeight.value = view.orthoHeight.toFixed(2);
  if (document.activeElement !== cameraDistance) cameraDistance.value = camera.position.distanceTo(controls.target).toFixed(2);
  cameraLock.checked = view.locked;
}

function setCameraDistance(view, distance) {
  const direction = camera.position.clone().sub(controls.target).normalize();
  view.position = controls.target.clone().addScaledVector(direction, Math.max(controls.minDistance, distance)).toArray();
}

cameraProjection.addEventListener('change', () => {
  const view = captureCamera();
  view.projection = cameraProjection.value;
  if (view.projection === 'orthographic') view.orthoHeight = perspectiveHeight(camera.position.distanceTo(controls.target), view.fov);
  else setCameraDistance(view, perspectiveDistance(view.orthoHeight, view.fov));
  restoreCameraView(view); saveState();
});
cameraFov.addEventListener('input', () => {
  perspectiveCamera.fov = readFieldOfView(cameraFov.valueAsNumber);
  updateProjection(); syncCameraPanel(); queueSave();
});
cameraOrthoHeight.addEventListener('change', () => {
  restoreCameraView({ ...captureCamera(), orthoHeight: cameraOrthoHeight.valueAsNumber });
  cameraOrthoHeight.value = captureCamera().orthoHeight.toFixed(2);
  saveState();
});
cameraDistance.addEventListener('change', () => {
  const view = captureCamera();
  if (Number.isFinite(cameraDistance.valueAsNumber)) setCameraDistance(view, Math.min(120, cameraDistance.valueAsNumber));
  restoreCameraView(view); cameraDistance.value = camera.position.distanceTo(controls.target).toFixed(2); saveState();
});
cameraLock.addEventListener('change', () => {
  restoreCameraView({ ...captureCamera(), locked: cameraLock.checked }); saveState();
});

function syncCameraPresets(selected = cameraPresetSelect.value) {
  cameraPresetSelect.replaceChildren(new Option('Ansicht auswählen', ''),
    ...state.cameraPresets.map(({ name }) => new Option(name, name)));
  cameraPresetSelect.value = [...cameraPresetSelect.options].some(option => option.value === selected) ? selected : '';
  for (const id of ['cameraPresetApply', 'cameraPresetDelete']) document.getElementById(id).disabled = !cameraPresetSelect.value;
}
cameraPresetSelect.addEventListener('change', () => syncCameraPresets());
document.getElementById('cameraPresetSave').addEventListener('click', () => {
  const name = cameraPresetName.value.trim();
  if (!name) { toast('Gib der Ansicht einen Namen.'); cameraPresetName.focus(); return; }
  if (state.cameraPresets.some(entry => entry.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    toast('Dieser Name gehört bereits zu einer Ansicht.'); return;
  }
  if (state.cameraPresets.length >= 100) { toast('Es können 100 Kameraansichten gespeichert werden.'); return; }
  state.cameraPresets = [...state.cameraPresets, { name, view: captureCamera() }];
  syncCameraPresets(name); saveState();
});
document.getElementById('cameraPresetApply').addEventListener('click', () => {
  const saved = state.cameraPresets.find(entry => entry.name === cameraPresetSelect.value);
  if (saved) { restoreCameraView(saved.view); saveState(); }
});
document.getElementById('cameraPresetDelete').addEventListener('click', () => {
  const name = cameraPresetSelect.value;
  if (!name || !confirm(`Kameraansicht „${name}“ löschen?`)) return;
  state.cameraPresets = state.cameraPresets.filter(entry => entry.name !== name);
  syncCameraPresets(); saveState();
});

const backgroundColor = document.getElementById('backgroundColor');
const transparentBackground = document.getElementById('transparentBackground');
function syncBackground() {
  const color = state.transparentBackground ? null : state.backgroundColor;
  scene.background = color === null ? null : solidBackground.set(color);
  animeViewport?.setBackground(color);
  floor.visible = color !== null;
  stage.classList.toggle('transparent-preview', color === null);
  backgroundColor.value = state.backgroundColor;
  backgroundColor.disabled = state.transparentBackground;
  transparentBackground.checked = state.transparentBackground;
}
backgroundColor.addEventListener('input', () => {
  state.backgroundColor = readBackground(backgroundColor.value); syncBackground(); queueSave();
});
transparentBackground.addEventListener('change', () => {
  state.transparentBackground = transparentBackground.checked; syncBackground(); saveState();
});

document.getElementById('resetAll').addEventListener('click', () => {
  missingImportedModel = false;
  clearLibraryPose();
  state.faces = {};
  state.appearances = {};
  state.wardrobes = {};
  state.accessories = {};
  state.bodyShapes = {};
  state.localClothes = {};
  localAssetSources.reconcile(state.accessories);
  reconcileLocalClothing();
  wardrobePanel.cancelLocalImport();
  localClothesPanel.cancel();
  Object.assign(state, DEFAULTS, { model: state.model, cameraPresets: state.cameraPresets });
  syncAnimeCatalog();
  syncDisplayMode();
  releaseImportedModel();
  selectModel(DEFAULTS.model); changeTab('figure', panelOpen); toast('Alle Einstellungen zurückgesetzt.');
});
function download(name, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url; anchor.download = name; document.body.appendChild(anchor); anchor.click(); anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3000);
}
const saveConfig = document.getElementById('saveConfig');
const savePortableConfig = document.getElementById('savePortableConfig');

async function projectOriginal(project) {
  if (project.displayMode === '2.5d' && isLocalAnimeModel(project.anime25dModel)) return readLocalCharacter(project.anime25dModel);
  if (project.displayMode === '3d' && project.model === IMPORTED_MODEL) {
    const info = project.importedModel;
    const original = sameVrmFile(importedVrm?.info, info) ? importedVrm.original : await getOriginal(info?.sha256);
    if (!original) throw new Error('Das Original-VRM fehlt. Verknüpfe die ursprüngliche VRM-Datei erneut.');
    return original;
  }
  return null;
}

async function restoreOriginal(project, original) {
  if (!original) return;
  if (project.displayMode === '2.5d') {
    const { readPortablePackage, portableModel } = await import('./anime25d/creator/portable.js');
    const id = project.anime25dModel;
    const existing = localAnimeEntries.get(id);
    if (existing) {
      const current = await readLocalCharacter(id);
      if (await fingerprint(current) !== await fingerprint(original)) throw new Error('Eine andere Revision dieser 2.5D-Figur ist bereits gespeichert. Das bestehende Original wurde bewahrt.');
      return;
    }
    const { manifest } = await readPortablePackage(original, id);
    const name = characterName(manifest.name);
    if (!name) throw new Error('Das 2.5D-Paket hat keinen gültigen Namen.');
    registerAnimeEntry(await saveLocalCharacter({ id, name, model: portableModel(manifest) }, original));
    syncAnimeCatalog();
    return;
  }
  const { readEmbeddedVrm } = await import('./anatomy/vrm-container.mjs');
  readEmbeddedVrm(await original.arrayBuffer());
  await keepOriginal(original, project.importedModel.sha256, true);
}

async function saveProject(portable) {
  if (libraryPreview || draftPreview || referencePreview) {
    toast(draftPreview ? 'Speichere den Figurenentwurf im Charaktereditor.' : 'Übernimm zuerst den Moment aus der Pose-Vorschau.');
    return;
  }
  const project = { app: 'Atelier 3D', version: 1, ...projectSettings() };
  saveConfig.disabled = savePortableConfig.disabled = true;
  try {
    const proof = await creativeQuality.projectEvidence();
    const expected = project.displayMode === '2.5d' ? project.anime25dModel : project.model;
    if (proof.id === expected && proof.representation === project.displayMode) project.characterEvidence = proof;
  } catch (error) {
    console.warn('Der Charakterpass für den Projektexport konnte nicht gelesen werden.', error);
  }
  try {
    if (portable) download('atelier3d-projekt.zip', await makeCreativeArchive('atelier-creative-project', project, await projectOriginal(project)));
    else download('atelier3d-einstellungen.json', new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' }));
    toast(portable ? 'Projekt-ZIP gesichert.' : 'Einstellungen exportiert.');
  } catch (error) { toast(error.message); }
  finally { saveConfig.disabled = savePortableConfig.disabled = false; }
}

async function restoreProject(parsed) {
  resetPoseTools();
  clearLibraryPose();
  const model = readState(parsed);
  syncAnimeCatalog();
  localAssetSources.reconcile(state.accessories);
  reconcileLocalClothing();
  wardrobePanel.cancelLocalImport();
  localClothesPanel.cancel();
  if (!sameVrmFile(importedVrm?.info, state.importedModel)) releaseImportedModel();
  syncSliders(); syncAppearancePanel();
  syncCameraPresets('');
  const [loaded] = await Promise.all([restore3dModel(model, readStudioCamera(parsed.cameraView)), syncDisplayMode()]);
  await restoreLibraryPose();
  if (state.displayMode === '2.5d' && animeViewport?.modelId !== state.anime25dModel) throw new Error('Das Projekt benötigt das ursprüngliche 2.5D-Figurenpaket.');
  if (missingImportedModel && state.displayMode === '3d') throw new Error('Wähle die ursprüngliche VRM-Datei aus, um die Figur wiederherzustellen.');
  if (!loaded) throw new Error('Die Projektfigur konnte nicht geladen werden.');
  saveState();
}

saveConfig.addEventListener('click', () => saveProject(false));
savePortableConfig.addEventListener('click', () => saveProject(true));
document.getElementById('importConfig').addEventListener('click', () => document.getElementById('loadConfig').click());
document.getElementById('loadConfig').addEventListener('change', async e => {
  const file = e.target.files?.[0]; if (!file) return;
  try {
    if (/\.zip$/i.test(file.name)) {
      const { settings, original } = await openCreativeArchive(file, 'atelier-creative-project');
      await restoreOriginal(settings, original);
      await restoreProject(settings);
    } else {
      if (file.size > 2 * 1024 * 1024) throw new Error('Die Projekteinstellungen überschreiten 2 MiB.');
      await restoreProject(assertProjectEnvelope(JSON.parse(await file.text())));
    }
    toast('Einstellungen importiert.');
  } catch (error) { toast(error instanceof SyntaxError ? 'Die JSON-Datei konnte nicht gelesen werden.' : error.message); }
  e.target.value = '';
});
document.getElementById('screenshot').addEventListener('click', () => {
  try {
    const isAnime = Boolean(animeViewport);
    studioLight.withoutHandle(() => {
      renderViewport(state.pngGuides);
      renderer.domElement.toBlob(blob => {
        if (!blob) { toast('PNG konnte nicht erstellt werden.'); return; }
        download(isAnime ? 'atelier3d-anime25d.png' : 'atelier3d-figur.png', blob);
        toast(isAnime ? '2.5D-Ansicht als PNG gespeichert.' : '3D-Ansicht als PNG gespeichert.');
      }, 'image/png');
    });
  } catch { toast('PNG-Export ist fehlgeschlagen.'); }
});
let toastTimer;
function toast(message) {
  const el = document.getElementById('toast'); el.textContent = message; el.classList.add('is-visible');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2700);
}

function studioCapabilityProfile() {
  const drawn=Boolean(animeViewport);
  const rig=gizmoRig();
  const profile=activeVrm?.importProfile;
  const modelId=animeViewport?.modelId??state.model;
  return {version:1,representation:drawn?'2.5d':'3d',style:state.personalCharacter?.style??null,
    origin:drawn&&isLocalAnimeModel(modelId)?'openbone-package':state.model===IMPORTED_MODEL&&!drawn?'vrm-file':'bundled-template',
    rig:drawn?'openbone-front-v1':activeVrm?'vrm-humanoid-normalized-v1':'atelier-procedural-v1',
    poseSideConvention,neutralReference:'atelier-neutral-v1',
    joints:Object.fromEntries(Object.keys(studioJoints).filter(id=>rig?.supports(id)).map(id=>[id,
      {axes:rig.fields(id).flatMap((key,i)=>key?['XYZ'[i]]:[]),reference:'technical-rig-anchor'}])),
    appearance:drawn?{expressions:animeViewport.faceExpressions,gaze:animeViewport.eyeGaze,hair:animeViewport.hairPreview,
      clothing:Boolean(animeClothingOptions())}:{expressions:Boolean(activeVrm?.face),materials:true,
      proportions:state.model===IMPORTED_MODEL?['height']:BODY_FIELDS.map(field=>field.key),clothing:Boolean(activeVrm?.wardrobe)},
    camera:drawn?['front-frame','pan','zoom']:['perspective','orthographic','orbit','pan','zoom'],
    light:drawn?['painted']:['original','clay','studio-light'],export:['png','project'],
    referenceTransfer:rig?'experimental-partial':'unavailable',anatomicalAssessment:'unassessed',
    openBoneMesh:drawn&&isLocalAnimeModel(modelId)?'validated-load-and-retarget':null,
    importAnalysis:drawn?null:profile??null};
}

const creativeQuality = bindCreativePreview(document.getElementById('creativeQuality'), {
  download,
  summary: document.getElementById('studioFigureStatus'),
  snapshot() {
    const isAnime = Boolean(animeViewport);
    const id = isAnime ? animeViewport.modelId : state.model;
    const hasOverrides = group => Object.keys(group?.[id] ?? {}).length > 0;
    const neutralGeometry = isAnime
      ? !hasOverrides(state.animeClothing) &&
        qualityStateKey(activeAnimeAppearance()) === qualityStateKey(DEFAULT_ANIME_APPEARANCE) && !draftPreview
      : (id !== 'mannequin' || state.style === DEFAULTS.style) && BODY_FIELDS.every(({ key }) => state[key] === DEFAULTS[key]) &&
        [state.bodyShapes,state.faces,state.wardrobes,state.localClothes,state.accessories].every(group => !hasOverrides(group)) &&
        state.animeTop === DEFAULTS.animeTop && (id === 'mannequin' || state.clothGravity === DEFAULTS.clothGravity);
    const preset = Object.hasOwn(PRESETS,state.preset) ? PRESETS[state.preset] : null;
    const pose = preset && !libraryHold && !libraryPreview && !draftPreview &&
      POSE_FIELDS.every(({key}) => state[key] === (preset[key] ?? DEFAULTS[key])) ? state.preset : 'custom';
    return {id:draftPreview?'draft':id, name:state.personalCharacter?.name||(isAnime?animeViewport.label:modelName(id)),
      representation:isAnime?'2.5d':'3d',defaultGeometry:neutralGeometry,pose,
      style:state.personalCharacter?.style??null, integration:studioCapabilityProfile(),
      modelVersion:id === IMPORTED_MODEL ? 'local-vrm' : localAnimeEntries.get(id)?.revision ?? null,
      modelFingerprint:id === IMPORTED_MODEL ? importedVrm?.info.sha256 ?? null : null,
      rig:null,pipeline:null,geometryState:null};
  },
  selectModel: model => selectStudioCharacter(model.id, model.representation)
});

function resize() {
  const width = Math.max(1,stage.clientWidth);
  const height = Math.max(1,stage.clientHeight);
  renderer.setSize(width,height,false);
  viewAspect = width / height;
  updateProjection();
  animeViewport?.resize(width, height);
  if (draftPreview) rigQualityPanel.placeMarkers(animeViewport.diagnostics.position);
}
function renderViewport(includeGuides = true) {
  if (animeViewport) { animeViewport.render(renderer, includeGuides); return; }
  const draw = () => renderer.render(scene, camera);
  const render = () => state.surfaceStyle === 'clay' ? clayView.draw(activeVrm?.object ?? figure, draw) : draw();
  if (includeGuides) { render(); return; }
  const showGrid = grid.visible;
  const showJoints = joints.map(mesh => mesh.visible);
  grid.visible = false;
  for (const mesh of joints) mesh.visible = false;
  try { render(); }
  finally {
    grid.visible = showGrid;
    joints.forEach((mesh, index) => { mesh.visible = showJoints[index]; });
  }
}

export function inspectStudioJoints({includeScreen=false}={}) {
  const joints = ['UpperArm', 'LowerArm', 'Hand', 'UpperLeg', 'LowerLeg', 'Foot'];
  const drawn = ['Arm', 'Forearm', 'Hand', 'Thigh', 'Shin', 'Foot'];
  const frames = animeViewport?.jointFrames();
  const nodes = activeVrm?.anatomicalNodes ?? mannequinNodes;
  const result = {};
  for (const side of ['left', 'right']) for (const [index, joint] of joints.entries()) {
    const key = side + joint;
    if (animeViewport) {
      const frame = frames?.get(oppositeSide(side) + drawn[index]);
      if (frame) result[key] = { position: [frame.x, frame.y], rotation: [frame.a, frame.b, frame.c, frame.d] };
    } else if (nodes[key]) {
      result[key] = { position: nodes[key].getWorldPosition(new THREE.Vector3()).toArray(),
        rotation: nodes[key].quaternion.toArray() };
    }
    if (includeScreen && result[key]) {
      const projectionCamera=animeViewport?.guideCamera??camera;
      const rect=renderer.domElement.getBoundingClientRect();
      projectionCamera.updateMatrixWorld(true);
      const projected=new THREE.Vector3(...result[key].position).project(projectionCamera);
      result[key].screen=[rect.left+(1+projected.x)*rect.width/2,rect.top+(1-projected.y)*rect.height/2];
    }
  }
  return result;
}
const observer = new ResizeObserver(resize);
observer.observe(stage);
window.addEventListener('resize',resize);
applyCharacter();syncSliders();resize();syncImportPanel();syncAppearancePanel();syncStudioFigure();syncFrontView();syncCameraPanel();syncCameraPresets();
pngGuides.checked = state.pngGuides;
controls.addEventListener('change', () => { if (panelOpen && activeTab === 'view') syncCameraPanel(); queueSave(); });
changeTab(activeTab,panelOpen);
window.addEventListener('pagehide', () => { if (saveTimer !== undefined) saveState(); });
if (initialModel !== DEFAULTS.model || initialCameraView) restore3dModel(initialModel, initialCameraView);
restoreLibraryPose();
if (state.displayMode === '2.5d') syncDisplayMode();
let lastFrameTime;
renderer.setAnimationLoop(time => {
  const delta = lastFrameTime === undefined ? 0 : (time - lastFrameTime) / 1000;
  lastFrameTime = time;
  poseLibrary.advance(delta);
  animeViewport?.advance(delta);
  if (!animeViewport && !state.clothPaused && !libraryPreview) activeVrm?.motion.advance(delta);
  if (controls.enabled) controls.update();
  jointGizmo.update();
  renderViewport();
});
