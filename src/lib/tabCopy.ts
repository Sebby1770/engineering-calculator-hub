// Only an opaque, per-tab reference travels in a URL. Bound the collection so
// comparing a number of large facilities doesn't exhaust session storage.

const LIMIT = 8;
const LIFE = 60 * 60 * 1000;
const missing = 'This copy is unavailable in this tab. Reopen the original design or import its JSON file.';
export function stageCopy(storage: Storage, prefix: string, text: string) {
  const created = Date.now();
  const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i))
    .filter((key): key is string => !!key?.startsWith(prefix))
    .sort();
  const id = created + '-' + crypto.randomUUID();
  storage.setItem(prefix + id, text);
  for (const [i, key] of keys.entries()) {
    if (i <= keys.length - LIMIT || Number(key.slice(prefix.length).split('-')[0]) < created - LIFE)
      storage.removeItem(key);
  }
  return id;
}

export function readCopy(storage: Storage, prefix: string, id: string) {
  if (!/^\d{13}-[a-f0-9-]{36}$/.test(id)) throw new Error(missing);
  const key = prefix + id;
  if (Number(id.slice(0, 13)) < Date.now() - LIFE) {
    storage.removeItem(key);
    throw new Error(missing);
  }
  const raw = storage.getItem(key);
  if (!raw) throw new Error(missing);
  return raw;
}
