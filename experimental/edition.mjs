const assetRoot = new URL('../', import.meta.url);
const storagePrefix = 'experimental:';

export const assetUrl = path => new URL(path, assetRoot);
export const storageName = name => storagePrefix + name;
