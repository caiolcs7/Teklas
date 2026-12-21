import { staticSample, type Manifest, type ManifestEntry, type Quality, type SampleRef } from './manifest';
import { toInt16 } from './convert';
export { toInt16 };

const DB = 'teklas-samples';
const STORE = 'bytes';

/** Camada de velocity do meio primeiro, depois alternando para fora: toca cedo com timbre médio. */
export function loadOrder(entries: ManifestEntry[]): ManifestEntry[] {
  const layers = [...new Set(entries.map((e) => e.velLow))].sort((a, b) => a - b);
  const mid = Math.floor((layers.length - 1) / 2);
  const order: number[] = [layers[mid]];
  for (let k = 1; order.length < layers.length; k++) {
    if (mid + k < layers.length) order.push(layers[mid + k]);
    if (mid - k >= 0) order.push(layers[mid - k]);
  }
  return order.flatMap((v) => entries.filter((e) => e.velLow === v));
}

let dbp: Promise<IDBDatabase> | null = null;
/** Uma conexão para a sessão inteira. */
function openDb(): Promise<IDBDatabase> {
  return (dbp ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  }).catch((e) => { dbp = null; throw e; }));
}
const tx = <T>(db: IDBDatabase, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
  new Promise<T>((res, rej) => { const q = fn(db.transaction(STORE, mode).objectStore(STORE)); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });

/** Bytes do cache (IndexedDB) ou da rede; sem IndexedDB, só rede. */
export async function cachedBytes(key: string, url: string, get: (url: string) => Promise<ArrayBuffer>): Promise<ArrayBuffer> {
  let db: IDBDatabase | null = null;
  try { db = await openDb(); const hit = await tx<ArrayBuffer | undefined>(db, 'readonly', (s) => s.get(key)); if (hit) return hit.slice(0); } catch { db = null; }
  const buf = await get(url);
  if (db) { try { await tx(db, 'readwrite', (s) => s.put(buf.slice(0), key)); } catch { /* cota cheia: segue sem cache */ } }
  return buf;
}

export type Convert = (ch: Float32Array[]) => Promise<Int16Array[]>;
const syncConvert: Convert = async (ch) => ch.map(toInt16);

const channels = (ab: AudioBuffer) => {
  const ch = Array.from({ length: Math.min(2, ab.numberOfChannels) }, (_, i) => ab.getChannelData(i).slice());
  if (ch.length === 1) ch.push(ch[0].slice());
  return ch;
};

/**
 * Carrega as cabeças em lotes por camada de velocity; `onBatch` recebe cada camada pronta.
 * Frames do manifest (48 kHz) são ajustados à taxa real do AudioContext.
 */
export async function loadSet(
  entries: ManifestEntry[],
  bytes: (file: string) => Promise<ArrayBuffer>,
  decode: (b: ArrayBuffer) => Promise<AudioBuffer>,
  onProgress: (loaded: number, total: number) => void,
  onBatch: (s: SampleRef[]) => void,
  convert: Convert = syncConvert,
): Promise<void> {
  const order = loadOrder(entries);
  let batch: SampleRef[] = [], cur = order[0]?.velLow, n = 0;
  for (const e of order) {
    if (e.velLow !== cur) { onBatch(batch); batch = []; cur = e.velLow; }
    const ab = await decode(await bytes(e.head));
    const r = ab.sampleRate / 48000;
    const head = await convert(channels(ab));
    const headFrames = head[0].length;
    const tailStart = e.tail ? Math.round(e.tailStart * r) : headFrames;
    batch.push({
      id: e.id, root: e.root, velLow: e.velLow, velHigh: e.velHigh, tune: e.tune, rate: ab.sampleRate,
      head, headFrames, tailStart, totalFrames: e.tail ? Math.round(e.totalFrames * r) : headFrames, tail: null,
    });
    onProgress(++n, order.length);
  }
  if (batch.length) onBatch(batch);
}

/** Decodifica caudas sob demanda (pedido do worklet); até 3 ao mesmo tempo, sem pedidos repetidos. */
export class TailService {
  private busy = new Map<string, Promise<void>>();
  private queue: (() => void)[] = [];
  private running = 0;
  constructor(
    private entries: Map<string, ManifestEntry>,
    private bytes: (file: string) => Promise<ArrayBuffer>,
    private decode: (b: ArrayBuffer) => Promise<AudioBuffer>,
    private convert: Convert,
    private send: (id: string, data: Int16Array[]) => void,
  ) {}

  need(id: string): Promise<void> {
    const e = this.entries.get(id);
    if (!e?.tail) return Promise.resolve();
    let p = this.busy.get(id);
    if (!p) {
      p = this.slot(async () => {
        const data = await this.convert(channels(await this.decode(await this.bytes(e.tail!))));
        this.send(id, data);
      }).finally(() => this.busy.delete(id));
      this.busy.set(id, p);
    }
    return p;
  }

  private async slot(fn: () => Promise<void>): Promise<void> {
    if (this.running >= 3) await new Promise<void>((r) => this.queue.push(r));
    this.running++;
    try { await fn(); } finally { this.running--; this.queue.shift()?.(); }
  }
}

export function workerConvert(): Convert {
  const w = new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' });
  let id = 0; const wait = new Map<number, (o: Int16Array[]) => void>();
  w.onmessage = (e) => { wait.get(e.data.id)?.(e.data.out); wait.delete(e.data.id); };
  return (ch) => new Promise((res) => { const k = ++id; wait.set(k, res); w.postMessage({ id: k, ch }, ch.map((c) => c.buffer)); });
}

export function pickQuality(): Quality {
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
  return mem <= 4 ? 'leve' : 'alta';
}

const isManifest = (m: unknown): m is Manifest =>
  !!m && typeof (m as Manifest).version === 'string' && !!(m as Manifest).sets?.alta;

/**
 * Manifest da rede com limite de tempo; guarda a última cópia válida no IndexedDB.
 * Offline, rede lenta ou portal cativo (HTML com 200) caem na cópia guardada.
 */
export async function loadManifest(
  url: string, get: (u: string) => Promise<Response> = (u) => fetch(u, { cache: 'no-cache' }), timeoutMs = 2000,
): Promise<Manifest> {
  const key = `manifest:${url}`;
  try {
    const r = await Promise.race([get(url), new Promise<never>((_, rej) => setTimeout(() => rej(new Error('timeout')), timeoutMs))]);
    const m = r.ok ? await r.json() : null;
    if (isManifest(m)) {
      try { const db = await openDb(); await tx(db, 'readwrite', (s) => s.put(JSON.stringify(m), key)); } catch { /* sem cache */ }
      return m;
    }
  } catch { /* cai na cópia guardada */ }
  try {
    const db = await openDb();
    const raw = await tx<string | undefined>(db, 'readonly', (s) => s.get(key));
    const m = raw ? JSON.parse(raw) : null;
    if (isManifest(m)) return m;
  } catch { /* sem cópia */ }
  throw new Error('Não foi possível carregar o piano. Conecte-se à internet uma vez para baixar os sons.');
}

export type Instrument = { manifest: Manifest; tails: TailService; prefetch: (onP: (done: number, total: number) => void) => Promise<void> };

/**
 * Cabeças (tocam já), depois soltura e pedal. As caudas são decodificadas sob demanda pelo TailService;
 * `prefetch` baixa os bytes de todas as caudas para o IndexedDB (modo offline completo).
 */
export async function loadInstrument(
  base: string, ctx: BaseAudioContext, quality: Quality,
  onProgress: (loaded: number, total: number) => void,
  onBatch: (inst: string, s: SampleRef[]) => void,
  sendTail: (id: string, data: Int16Array[]) => void,
): Promise<Instrument> {
  const m = await loadManifest(`${base}/manifest.json`);
  const get = async (u: string) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.arrayBuffer(); };
  const bytes = (file: string) => cachedBytes(`${m.version}/${file}`, `${base}/${file}`, get);
  const decode = (b: ArrayBuffer) => ctx.decodeAudioData(b);
  const convert = workerConvert();
  const entries = m.sets[quality];
  const extras = m.release.length + m.pedal.length;
  const total = entries.length + extras;
  await loadSet(entries, bytes, decode, (l) => onProgress(l, total), (s) => onBatch(m.instrument, s), convert);
  let done = entries.length;
  for (const [kind, list] of [['rel', m.release], ['pedal', m.pedal]] as const) {
    const refs: SampleRef[] = [];
    for (const x of list) {
      const ab = await decode(await bytes(x.file));
      refs.push(staticSample(x.id, x.root, await convert(channels(ab)), ab.sampleRate));
      onProgress(++done, total);
    }
    onBatch(`${m.instrument}:${kind}`, refs);
  }
  const tails = new TailService(new Map(entries.map((e) => [e.id, e])), bytes, decode, convert, sendTail);
  const prefetch = async (onP: (done: number, total: number) => void) => {
    const list = entries.filter((e) => e.tail);
    let n = 0;
    for (const e of list) { await bytes(e.tail!).catch(() => {}); onP(++n, list.length); }
  };
  return { manifest: m, tails, prefetch };
}
