export function assertProjectEnvelope(data){
  if(!data||typeof data!=='object'||Array.isArray(data))throw Error('Keine gültige Atelier-Projektdatei.');
  if(Object.hasOwn(data,'app')||Object.hasOwn(data,'version')||Object.hasOwn(data,'format')){
    if(data.app==='Atelier 3D'&&data.version===1&&!Object.hasOwn(data,'format'))return data;
    throw Error('Unbekanntes Atelier-Projektformat oder nicht unterstützte Version.');
  }
  if(['model','displayMode','anime25dModel','preset','height','showGrid'].some(key=>Object.hasOwn(data,key)))return data;
  throw Error('Die Datei enthält keine erkennbaren Atelier-Einstellungen.');
}

export function readCameraView(input) {
  const isVector = value => Array.isArray(value) && value.length === 3 &&
    value.every(component => Number.isFinite(component) && Number.isFinite(Math.fround(component)));
  if (!isVector(input?.position) || !isVector(input?.target)) return null;
  const distance = Math.hypot(...input.position.map((component, axis) => component - input.target[axis]));
  if (!distance || !Number.isFinite(Math.fround(distance))) return null;
  return { position: [...input.position], target: [...input.target] };
}

export function readBodyProfiles(input, fields, modelIds, activeModel, legacy) {
  const profiles = {};
  for (const id of modelIds) {
    const saved = input?.[id] ?? (!input && id === activeModel ? legacy : null);
    const values = {};
    for (const { key, min, max } of fields) {
      const value = saved?.[key];
      if (Number.isFinite(value)) values[key] = Math.min(max, Math.max(min, value));
    }
    if (Object.keys(values).length) profiles[id] = values;
  }
  return profiles;
}

export function readFrontZoom(value) {
  return Number.isFinite(value) ? Math.min(150, Math.max(75, Math.round(value))) : 100;
}
