function workerPose(image, { signal, onProgress }) {
  return new Promise((resolve, reject) => {
    let worker;
    try {
      worker = new Worker(new URL('./pose-worker.js', import.meta.url));
    } catch (error) {
      image.close();
      reject(error);
      return;
    }
    const stop = () => finish(reject, signal.reason);
    const timer = setTimeout(() => {
      const error = new Error('Die lokale Gelenkerkennung hat das Zeitlimit erreicht.');
      error.name = 'TimeoutError';
      finish(reject, error);
    }, 45000);
    function finish(callback, value) {
      clearTimeout(timer);
      signal.removeEventListener('abort', stop);
      worker.terminate();
      callback(value);
    }
    signal.addEventListener('abort', stop, { once: true });
    worker.onmessage = ({ data }) => {
      if (data.stage) onProgress(data);
      else if (data.error) finish(reject, new Error(data.error));
      else finish(resolve, data);
    };
    worker.onerror = event => {
      event.preventDefault();
      finish(reject, new Error('Der lokale KI-Worker konnte nicht geladen werden.'));
    };
    try {
      worker.postMessage({ bitmap: image }, [image]);
    } catch (error) {
      image.close();
      finish(reject, error);
    }
  });
}

export async function detectDrawingPose(image, { signal, onProgress }) {
  try {
    signal.throwIfAborted();
    if (typeof Worker === 'function' && typeof OffscreenCanvas === 'function' && typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(image);
        if (signal.aborted) {
          bitmap.close();
          signal.throwIfAborted();
        }
        return await workerPose(bitmap, { signal, onProgress });
      } catch (error) {
        signal.throwIfAborted();
        if (error.name === 'TimeoutError' || error.message.startsWith('Die lokale Modelldatei') ||
            error.message.startsWith('Das lokale Gelenkmodell')) throw error;
      }
    }
    // Safari can provide WebAssembly in the page even when the worker cannot create its graphics context.
    onProgress({ stage: 'fallback' });
    const { inferPose } = await import('./pose-engine.mjs');
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    return await inferPose(image, canvas, {
      signal,
      onProgress: progress => onProgress({ ...progress, fallback: true })
    });
  } catch (error) {
    if (signal.aborted || error.name === 'TimeoutError' || /^(?:(?:Die|Das) lokale|Dieser Browser)/.test(error.message)) throw error;
    throw new Error('Die lokale WebAssembly-Analyse konnte nicht gestartet werden. Du kannst die Pose mit den Gelenkreglern einstellen.', { cause: error });
  } finally {
    image.close?.();
  }
}
