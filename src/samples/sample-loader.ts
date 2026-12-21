import { staticSample, type Manifest, type ManifestEntry, type Quality, type SampleRef } from './manifest';
import { joinTail, toInt16 } from './convert';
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

/** apaga do IndexedDB os arquivos de versões antigas do piano (libera a cota) */
export async function pruneOld(version: string): Promise<void> {
  try {
    const db = await openDb();
    const keys = await tx<IDBValidKey[]>(db, 'readonly', (s) => s.getAllKeys());
    for (const k of keys) if (typeof k === 'string' && !k.startsWith(`${version}/`) && !k.startsWith('manifest:')) await tx(db, 'readwrite', (s) => s.delete(k));
  } catch { /* sem IndexedDB */ }
}

export type Join = { prev: Int16Array[]; at: number; ov: number };
export type Convert = (ch: Float32Array[], join?: Join) => Promise<Int16Array[]>;
const syncConvert: Convert = async (ch, join) => {
  const out = ch.map(toInt16);
  return join ? out.map((c, i) => joinTail(join.prev[i], c, join.at, join.ov)) : out;
};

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
  let n = 0;
  const one = async (e: ManifestEntry): Promise<SampleRef> => {
    const ab = await decode(await bytes(e.head));
    const r = ab.sampleRate / 48000;
    const head = await convert(channels(ab));
    const headFrames = head[0].length;
    onProgress(++n, order.length);
    return {
      id: e.id, root: e.root, velLow: e.velLow, velHigh: e.velHigh, tune: e.tune, gl: e.gl, gr: e.gr, lag: e.lag, rate: ab.sampleRate,
      head, headFrames, tailStart: e.tail ? Math.round(e.tailStart * r) : headFrames,
      totalFrames: e.tail ? Math.round(e.totalFrames * r) : headFrames, tail: null,
    };
  };
  // uma camada por vez, 4 arquivos em paralelo: a primeira fica pronta (e tocando) rápido
  for (let i = 0; i < order.length;) {
    let j = i; while (j < order.length && order[j].velLow === order[i].velLow) j++;
    const list = order.slice(i, j), out: SampleRef[] = Array(list.length); let k = 0;
    await Promise.all([0, 1, 2, 3].map(async () => { while (k < list.length) { const x = k++; out[x] = await one(list[x]); } }));
    onBatch(out); i = j;
  }
}

const OV48 = 4800; // sobreposição de 100 ms usada no pipeline (48 kHz)

/**
 * Caudas sob demanda (pedido do worklet). Primeiro os segundos iniciais (decodificação rápida, cabem
 * no prazo da cabeça), depois a cauda inteira emendada. Até 3 decodificações ao mesmo tempo;
 * o pedido mais recente passa na frente (é a nota que está tocando agora).
 */
export class TailService {
  private busy = new Map<string, Promise<void>>();
  private queue: (() => void)[] = [];
  private running = 0;
  onFail: (id: string) => void = () => {};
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
      p = this.load(e).catch(() => this.onFail(id)).finally(() => this.busy.delete(id));
      this.busy.set(id, p);
    }
    return p;
  }

  private async load(e: ManifestEntry): Promise<void> {
    const first = await this.slot(async () => {
      const ab = await this.decode(await this.bytes(e.tail!));
      const data = await this.convert(channels(ab));
      const keep = e.tail2 ? data.map((d) => d.slice()) : null; // cópia: o original vai transferido ao worklet
      this.send(e.id, data);
      return { keep, r: ab.sampleRate / 48000 };
    });
    if (!e.tail2 || !first.keep) return;
    await this.slot(async () => {
      const ab = await this.decode(await this.bytes(e.tail2!));
      const at = Math.round((e.tail2Start ?? 0) * first.r);
      this.send(e.id, await this.convert(channels(ab), { prev: first.keep!, at, ov: Math.round(OV48 * first.r) }));
    });
  }

  private async slot<T>(fn: () => Promise<T>): Promise<T> {
    if (this.running >= 3) await new Promise<void>((r) => this.queue.push(r));
    this.running++;
    try { return await fn(); } finally { this.running--; this.queue.pop()?.(); }
  }
}

export function workerConvert(): Convert {
  const w = new Worker(new URL('./convert.worker.ts', import.meta.url), { type: 'module' });
  let id = 0; const wait = new Map<number, (o: Int16Array[]) => void>();
  w.onmessage = (e) => { wait.get(e.data.id)?.(e.data.out); wait.delete(e.data.id); };
  return (ch, join) => new Promise((res) => {
    const k = ++id; wait.set(k, res);
    const tr: Transferable[] = ch.map((c) => c.buffer);
    if (join) tr.push(...join.prev.map((p) => p.buffer));
    w.postMessage({ id: k, ch, join }, tr);
  });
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

export type Instrument = { manifest: Manifest; tails: TailService; prefetch: (onP: (done: number, total: number) => void, idle: () => boolean) => Promise<void> };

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
  // baixa todas as caudas para o modo offline, só nos intervalos em que ninguém está tocando
  const prefetch = async (onP: (done: number, total: number) => void, idle: () => boolean) => {
    const files = entries.flatMap((e) => [e.tail, e.tail2].filter((f): f is string => !!f));
    let n = 0;
    for (const f of files) {
      while (!idle()) await new Promise((r) => setTimeout(r, 1000));
      await bytes(f).catch(() => {});
      onP(++n, files.length);
    }
    await pruneOld(m.version);
  };
  return { manifest: m, tails, prefetch };
}
