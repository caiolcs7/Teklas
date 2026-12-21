import { defaultPreset, validatePreset } from '../core/preset';
import type { Preset } from '../core/types';

type Open = () => Promise<IDBDatabase>;

const openNamed = (name: string): Open => () => new Promise((res, rej) => {
  const r = indexedDB.open(name, 1);
  r.onupgradeneeded = () => { r.result.createObjectStore('presets', { keyPath: 'id' }); r.result.createObjectStore('meta'); };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});

function req<T>(db: IDBDatabase, store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  return new Promise((res, rej) => {
    const q = fn(db.transaction(store, mode).objectStore(store));
    q.onsuccess = () => res(q.result as T);
    q.onerror = () => rej(q.error);
  });
}

/** Presets em IndexedDB. Falhas de armazenamento nunca derrubam o palco: caem no preset padrão. */
export class PresetStore {
  private open: Open;
  private db: Promise<IDBDatabase> | null = null;
  constructor(name = 'teklas', open?: Open) { this.open = open ?? openNamed(name); }

  /** uma conexão para a sessão; se falhar, a próxima operação tenta de novo */
  private conn(): Promise<IDBDatabase> {
    return (this.db ??= this.open().catch((e) => { this.db = null; throw e; }));
  }

  private async safe<T>(fn: (db: IDBDatabase) => Promise<T>, fallback: T): Promise<T> {
    try { return await fn(await this.conn()); } catch { return fallback; }
  }

  list(): Promise<Preset[]> {
    return this.safe(async (db) => (await req<unknown[]>(db, 'presets', 'readonly', (s) => s.getAll())).flatMap((x) => {
      try { return [validatePreset(x)]; } catch { return []; }
    }), []);
  }
  save(p: Preset): Promise<void> {
    return this.safe(async (db) => { await req(db, 'presets', 'readwrite', (s) => s.put(structuredClone(p))); }, undefined);
  }
  remove(id: string): Promise<void> {
    return this.safe(async (db) => { await req(db, 'presets', 'readwrite', (s) => s.delete(id)); }, undefined);
  }
  setLast(id: string): Promise<void> {
    return this.safe(async (db) => { await req(db, 'meta', 'readwrite', (s) => s.put(id, 'last')); }, undefined);
  }
  getLast(): Promise<Preset> {
    return this.safe(async (db) => {
      const id = await req<string | undefined>(db, 'meta', 'readonly', (s) => s.get('last'));
      const raw = id ? await req<unknown>(db, 'presets', 'readonly', (s) => s.get(id)) : undefined;
      return raw ? validatePreset(raw) : defaultPreset();
    }, defaultPreset());
  }
}
