self.onmessage = async ({ data: { bitmap } }) => {
  try {
    const { inferPose } = await import('./pose-engine.mjs');
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    self.postMessage(await inferPose(bitmap, canvas, {
      onProgress: progress => self.postMessage(progress)
    }));
  } catch (error) {
    self.postMessage({ error: error.message });
  } finally {
    bitmap.close();
  }
};
