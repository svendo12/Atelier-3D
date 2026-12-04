export function detectDrawingPose(bitmap, { signal, onProgress }) {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { bitmap.close(); reject(signal.reason); return; }
    let worker;
    try {
      worker = new Worker(new URL('./pose-worker.js', import.meta.url));
    } catch {
      bitmap.close();
      reject(new Error('Der Browser konnte den lokalen KI-Worker nicht starten.'));
      return;
    }
    const stop = () => finish(reject, signal.reason);
    const timer = setTimeout(() => finish(reject,
      new Error('Die lokale Gelenkerkennung hat das Zeitlimit erreicht. Die Bearbeitung kann fortgesetzt werden.')), 45000);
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
    worker.onerror = () => finish(reject, new Error('Der lokale KI-Worker konnte nicht geladen werden.'));
    try {
      worker.postMessage({ bitmap }, [bitmap]);
    } catch {
      bitmap.close();
      finish(reject, new Error('Das Vorschaubild konnte nicht an die lokale Analyse übergeben werden.'));
    }
  });
}
