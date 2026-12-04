# Mitgelieferte Runtime für Atelier AI

MediaPipe Tasks Vision `0.10.21` und Pose Landmarker Lite, Float16, Version 1. Beide werden unter Apache-2.0 bereitgestellt. Die Lizenz liegt hier in [LICENSE](LICENSE).

- Die JavaScript-Datei und die zugehörigen WASM-Dateien stammen aus dem unveränderten [npm-Paket @mediapipe/tasks-vision 0.10.21](https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/package.json).
- `pose_landmarker_lite.task` ist bytegleich mit dem [offiziellen Modell-Download](https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task) und der [Apache-2.0-Modellveröffentlichung bei LiteRT Community](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite/tree/105f65fd3484e46a25fe517a3722932d4392083c). Die Datei ist 5.777.746 Byte groß. SHA-256 `59929e1d1ee95287735ddd833b19cf4ac46d29bc7afddbbf6753c459690d574a`.
- Die Laufzeit wählt je Browser SIMD oder die mitgelieferte WASM-Variante ohne SIMD. Die Dateien werden erst nach Start der Analyse über die App-Adresse geladen.
