/**
 * Minimal promise wrapper over IndexedDB (no dependency). One database per browser profile:
 *  - articles: one record per downloaded item (keyPath "id")
 *  - meta:     small keyed values ("user" snapshot, "outbox" queue)
 */
const DB_NAME = 'keepwise-offline';
const DB_VERSION = 1;

export type StoreName = 'articles' | 'meta';

let dbPromise: Promise<IDBDatabase> | null = null;

export const offlineSupported = () => typeof indexedDB !== 'undefined';

function openDb(): Promise<IDBDatabase> {
  if (!offlineSupported()) return Promise.reject(new Error('Offline storage isn’t available in this browser'));
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('articles')) db.createObjectStore('articles', { keyPath: 'id' });
      if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta');
    };
    req.onsuccess = () => {
      const db = req.result;
      // Another tab upgraded the schema: let it, and reopen on next use.
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    req.onerror = () => {
      dbPromise = null;
      reject(req.error ?? new Error('Couldn’t open offline storage'));
    };
  });
  return dbPromise;
}

/** Runs `fn` in one transaction and resolves with its result once the transaction commits. */
async function run<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T> | Promise<T>): Promise<T> {
  const db = await openDb();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    let result: T;
    const out = fn(tx.objectStore(store));
    if (out instanceof IDBRequest) out.onsuccess = () => (result = out.result);
    else out.then((v) => (result = v), reject);
    tx.oncomplete = () => resolve(result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error('Offline storage transaction aborted'));
  });
}

const req = <T>(r: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });

export const idbGet = <T>(store: StoreName, key: IDBValidKey) => run<T | undefined>(store, 'readonly', (s) => s.get(key));
export const idbGetAll = <T>(store: StoreName) => run<T[]>(store, 'readonly', (s) => s.getAll());
export const idbKeys = (store: StoreName) => run<IDBValidKey[]>(store, 'readonly', (s) => s.getAllKeys());
export const idbPut = (store: StoreName, value: unknown, key?: IDBValidKey) => run(store, 'readwrite', (s) => s.put(value, key));
export const idbDelete = (store: StoreName, key: IDBValidKey) => run(store, 'readwrite', (s) => s.delete(key));
export const idbClear = (store: StoreName) => run(store, 'readwrite', (s) => s.clear());

/**
 * Read-modify-write of one record inside a single transaction, so two tabs can't interleave and
 * lose an update. `fn` returning undefined deletes the record.
 */
export function idbUpdate<T>(store: StoreName, key: IDBValidKey, fn: (current: T | undefined) => T | undefined): Promise<T | undefined> {
  return run<T | undefined>(store, 'readwrite', async (s) => {
    const next = fn(await req<T | undefined>(s.get(key)));
    if (next === undefined) await req(s.delete(key));
    else await req(s.put(next, s.keyPath === null ? key : undefined));
    return next;
  });
}
