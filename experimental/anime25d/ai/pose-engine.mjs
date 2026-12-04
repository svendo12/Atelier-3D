import { assetUrl } from '../../edition.mjs';

const modelBytes = 5777746;
const runtime = path => assetUrl('anime25d/ai/runtime/' + path).href;

async function readModel(signal, report) {
  const response = await fetch(runtime('pose_landmarker_lite.task'), { mode: 'same-origin', signal });
  if (!response.ok || !response.body) {
    throw new Error('Das lokale Gelenkmodell konnte nicht geladen werden. Prüfe, ob die Seite vollständig geladen ist.');
  }
  const weights = new Uint8Array(modelBytes);
  const reader = response.body.getReader();
  let bytes = 0, lastPercent = -10;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (bytes + value.length > weights.length) throw new Error('Die lokale Modelldatei hat eine unerwartete Größe.');
      weights.set(value, bytes);
      bytes += value.length;
      const percent = Math.floor(bytes / modelBytes * 100);
      if (percent - lastPercent >= 10 || percent === 100) {
        report({ stage: 'weights', percent });
        lastPercent = percent;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (bytes !== modelBytes) throw new Error('Die lokale Modelldatei ist unvollständig.');
  return weights;
}

export async function inferPose(image, canvas, { signal, onProgress }) {
  if (typeof WebAssembly !== 'object') throw new Error('Dieser Browser unterstützt die lokale WebAssembly-Analyse nicht.');
  let detector;
  try {
    signal?.throwIfAborted();
    onProgress({ stage: 'runtime' });
    const { FilesetResolver, PoseLandmarker } = await import(runtime('vision_bundle.mjs'));
    const weights = await readModel(signal, onProgress);
    onProgress({ stage: 'initialize' });
    const resolver = await FilesetResolver.forVisionTasks(runtime('wasm'));
    signal?.throwIfAborted();
    detector = await PoseLandmarker.createFromOptions(resolver, {
      baseOptions: { modelAssetBuffer: weights, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numPoses: 1,
      outputSegmentationMasks: false
    });
    signal?.throwIfAborted();
    const context = canvas.getContext('2d');
    onProgress({ stage: 'detect' });
    // Allow a progress update to paint before inference on the browser thread.
    await new Promise(resolve => setTimeout(resolve, 0));
    signal?.throwIfAborted();
    const start = performance.now();
    let landmarks = [], worldLandmarks = [], passes = 0;
    for (const background of ['#202638', '#f3f1ec']) {
      context.fillStyle = background;
      context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(image, 0, 0);
      passes++;
      const result = detector.detect(canvas);
      landmarks = result.landmarks[0] ?? [];
      worldLandmarks = result.worldLandmarks[0] ?? [];
      if (landmarks.length) break;
    }
    return { landmarks, worldLandmarks, passes, elapsedMs: performance.now() - start };
  } finally {
    detector?.close();
    canvas.width = canvas.height = 1;
  }
}
