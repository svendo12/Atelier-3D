const modelBytes = 5777746;
const local = path => new URL(path, self.location.href).href;

async function readModel() {
  const response = await fetch(local('./runtime/pose_landmarker_lite.task'), { mode: 'same-origin' });
  if (!response.ok || !response.body) throw new Error('Das lokale Modell fehlt. Prüfe den Runtime-Ordner der H1/H2-Version.');
  const reader = response.body.getReader();
  const weights = new Uint8Array(modelBytes);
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
        self.postMessage({ stage: 'weights', percent });
        lastPercent = percent;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  if (bytes !== modelBytes) throw new Error('Die lokale Modelldatei ist unvollständig.');
  return weights;
}

self.onmessage = async ({ data: { bitmap } }) => {
  let detector;
  try {
    if (typeof OffscreenCanvas !== 'function') throw new Error('Dieser Browser unterstützt die lokale Bildanalyse im Worker nicht.');
    self.postMessage({ stage: 'runtime' });
    const { FilesetResolver, PoseLandmarker } = await import('./runtime/vision_bundle.mjs');
    const weights = await readModel();
    self.postMessage({ stage: 'initialize' });
    const resolver = await FilesetResolver.forVisionTasks(local('./runtime/wasm'));
    detector = await PoseLandmarker.createFromOptions(resolver, {
      baseOptions: { modelAssetBuffer: weights, delegate: 'CPU' },
      runningMode: 'IMAGE',
      numPoses: 1,
      outputSegmentationMasks: false
    });
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext('2d');
    self.postMessage({ stage: 'detect' });
    const start = performance.now();
    let landmarks = [], passes = 0;
    for (const background of ['#202638', '#f3f1ec']) {
      ctx.fillStyle = background;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(bitmap, 0, 0);
      passes++;
      landmarks = detector.detect(canvas).landmarks[0] ?? [];
      if (landmarks.length) break;
    }
    const elapsedMs = performance.now() - start;
    canvas.width = canvas.height = 1;
    self.postMessage({ landmarks, passes, elapsedMs });
  } catch (error) {
    const message = error?.message ?? '';
    const text = /^Das lokale|^Die lokale Modelldatei|^Dieser Browser/.test(message) ? message :
      'Die lokale KI-Runtime konnte nicht ausgeführt werden. Prüfe die WASM-Dateien oder verwende einen aktuellen Browser.';
    self.postMessage({ error: text });
  } finally {
    detector?.close();
    bitmap.close();
  }
};
