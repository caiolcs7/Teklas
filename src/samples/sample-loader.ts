import { staticSample, type Manifest, type ManifestEntry, type Quality, type SampleRef } from './manifest';
import { joinTail, sealLoop, toInt16 } from './convert';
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
export async function pruneOld(versions: string[]): Promise<void> {
  try {
    const db = await openDb();
    const keys = await tx<IDBValidKey[]>(db, 'readonly', (s) => s.getAllKeys());
    for (const k of keys) if (typeof k === 'string' && !versions.some((v) => k.startsWith(`${v}/`)) && !k.startsWith('manifest:')) await tx(db, 'readwrite', (s) => s.delete(k));
  } catch { /* sem IndexedDB */ }
}

export type Join = { prev: Int16Array[]; at: number; ov: number };
export type Convert = (ch: Float32Array[], join?: Join) => Promise<Int16Array[]>;
const syncConvert: Convert = async (ch, join) => {
  const out = ch.map(toInt16);
  return join ? out.map((c, i) => joinTail(join.prev[i], c, join.at, join.ov)) : out;
};

/** gravação mono: os dois canais usam a mesma memória */
const stereo = (d: Int16Array[]): Int16Array[] => (d.length === 1 ? [d[0], d[0]] : d);
const channels = (ab: AudioBuffer) => {
  const ch = Array.from({ length: Math.min(2, ab.numberOfChannels) }, (_, i) => ab.getChannelData(i).slice());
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
    const head = stereo(await convert(channels(ab)));
    const headFrames = head[0].length;
    if (e.loop) for (const h of new Set(head)) sealLoop(h, e.loop[0] * r, e.loop[1] * r);
    onProgress(++n, order.length);
    return {
      id: e.id, root: e.root, velLow: e.velLow, velHigh: e.velHigh, tune: e.tune, gl: e.gl, gr: e.gr, lag: e.lag, on: e.on && Math.round(e.on * r), hs: e.hs, su: e.su, rate: ab.sampleRate,
      head, headFrames, loop: e.loop && [e.loop[0] * r, e.loop[1] * r], tailStart: e.tail ? Math.round(e.tailStart * r) : headFrames,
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
      this.send(e.id, stereo(data));
      return { keep, r: ab.sampleRate / 48000 };
    });
    if (!e.tail2 || !first.keep) return;
    await this.slot(async () => {
      const ab = await this.decode(await this.bytes(e.tail2!));
      const at = Math.round((e.tail2Start ?? 0) * first.r);
      this.send(e.id, stereo(await this.convert(channels(ab), { prev: first.keep!, at, ov: Math.round(OV48 * first.r) })));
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
  throw new Error('Não foi possível carregar o som. Conecte-se à internet uma vez para baixar os sons.');
}

export type LibraryOut = {
  samples: (inst: string, s: SampleRef[]) => void;
  tail: (id: string, data: Int16Array[]) => void;
  tailFailed: (id: string) => void;
  unload: (inst: string) => void;
  forget: (inst: string, id: string) => void;
};
type Entry = { ready: boolean; playable: Promise<void>; full: Promise<void>; bytes: number; used: number; tails?: TailService; ids: string[]; credit: string };

/**
 * Todos os timbres do app. Carrega por prioridade (o preset atual primeiro), mantém em memória até um
 * limite e solta os que não estão em uso. As caudas são decodificadas sob demanda.
 */
export class Library {
  private map = new Map<string, Entry>(); private owner = new Map<string, string>(); private convert = workerConvert(); private clock = 0; private pinned = new Set<string>(); private manifests = new Map<string, Promise<Manifest>>();
  /** progresso 0..1 do que está carregando em primeiro plano */
  onProgress: (inst: string, p: number) => void = () => {};
  constructor(private base: string, private ctx: BaseAudioContext, private quality: Quality, private out: LibraryOut, private limit: number, /** síntese em tempo real: nada a carregar */ private synth: (id: string) => boolean = () => false) {}

  private manifest(id: string): Promise<Manifest> { let m = this.manifests.get(id); if (!m) { m = loadManifest(`${this.base}/${id}/manifest.json`); this.manifests.set(id, m); m.catch(() => this.manifests.delete(id)); } return m; }
  private bytes(id: string, m: Manifest, file: string): Promise<ArrayBuffer> { return cachedBytes(`${m.version}/${file}`, `${this.base}/${id}/${file}`, async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.arrayBuffer(); }); }
  private padIds: string[] = [];
  /** carrega um tom de pad contínuo; mantém os 5 últimos na memória */
  async drone(id: string): Promise<void> {
    if (this.padIds.includes(id)) return; const m = await this.manifest('drone'), e = m.sets.alta.find((x) => x.id === id); if (!e) throw new Error(`pad ${id}`);
    await loadSet([e], (f) => this.bytes('drone', m, f), (b) => this.ctx.decodeAudioData(b), () => {}, (s) => this.out.samples('drone', s), this.convert);
    this.padIds.push(id); if (this.padIds.length > 5) this.out.forget('drone', this.padIds.shift()!);
  }
  isReady(ids: string[]): boolean { return ids.every((i) => this.synth(i) || this.map.get(i)?.ready); }
  credits(): string[] { return [...new Set([...this.map.values()].map((e) => e.credit).filter(Boolean))]; }
  need(id: string): void { const o = this.owner.get(id); if (o) void this.map.get(o)?.tails?.need(id); }
  /** instrumentos do preset atual: nunca são soltos */
  pin(ids: string[]): void { this.pinned = new Set(ids); for (const i of ids) { const e = this.map.get(i); if (e) e.used = ++this.clock; } }

  /** resolve assim que a primeira camada de cada um toca; o resto segue carregando */
  async ensure(ids: string[]): Promise<void> { await Promise.all([...new Set(ids)].filter((i) => !this.synth(i)).map((i) => this.start(i).playable)); }
  async full(ids: string[]): Promise<void> { for (const i of new Set(ids)) if (!this.synth(i)) await this.start(i).full; }

  private start(id: string): Entry {
    const had = this.map.get(id); if (had) { had.used = ++this.clock; return had; }
    let ok!: () => void, no!: (e: unknown) => void; const playable = new Promise<void>((a, b) => { ok = a; no = b; }); playable.catch(() => {});
    const e: Entry = { ready: false, playable, full: Promise.resolve(), bytes: 0, used: ++this.clock, ids: [], credit: '' }; this.map.set(id, e);
    e.full = this.load(id, e, ok).catch((x) => { this.map.delete(id); no(x); throw x; }); e.full.catch(() => {}); return e;
  }
  private async load(id: string, e: Entry, playable: () => void): Promise<void> {
    const m = await this.manifest(id), set = m.sets[this.quality] ?? m.sets.alta, decode = (b: ArrayBuffer) => this.ctx.decodeAudioData(b), bytes = (f: string) => this.bytes(id, m, f);
    e.credit = m.credit; e.ids = set.map((x) => x.id); for (const x of e.ids) this.owner.set(x, id);
    e.tails = new TailService(new Map(set.map((x) => [x.id, x])), bytes, decode, this.convert, this.out.tail); e.tails.onFail = this.out.tailFailed;
    const total = set.length + m.release.length + m.pedal.length; let done = 0;
    const size = (s: SampleRef[]) => { for (const x of s) e.bytes += x.head[0].byteLength * (x.head[0] === x.head[1] ? 1 : 2); this.trim(); };
    await loadSet(set, bytes, decode, (l) => this.onProgress(id, (done = l) / total), (s) => { size(s); this.out.samples(id, s); e.ready = true; playable(); }, this.convert);
    for (const [kind, list] of [['rel', m.release], ['pedal', m.pedal]] as const) if (list.length) {
      const refs: SampleRef[] = Array(list.length); let k = 0;
      await Promise.all([0, 1, 2, 3].map(async () => { while (k < list.length) { const i = k++, x = list[i], ab = await decode(await bytes(x.file)); refs[i] = staticSample(x.id, x.root, stereo(await this.convert(channels(ab))), ab.sampleRate); this.onProgress(id, ++done / total); } }));
      size(refs); this.out.samples(`${id}:${kind}`, refs);
    }
    this.onProgress(id, 1);
  }
  private trim(): void {
    let sum = 0; for (const e of this.map.values()) sum += e.bytes; if (sum <= this.limit) return;
    for (const [id, e] of [...this.map].sort((a, b) => a[1].used - b[1].used)) { if (sum <= this.limit) break; if (this.pinned.has(id) || !e.ready || !e.bytes || e.used === this.clock) continue; sum -= e.bytes; this.map.delete(id); for (const x of e.ids) this.owner.delete(x); this.out.unload(id); }
  }
  /** há espaço para deixar mais um instrumento pronto sem empurrar outro para fora? */
  get room(): boolean { let s = 0; for (const e of this.map.values()) s += e.bytes; return s < this.limit * 0.85; }

  /** baixa tudo para uso sem internet, só nos intervalos em que ninguém está tocando */
  async prefetch(ids: string[], onP: (p: number) => void, idle: () => boolean): Promise<void> {
    const all: [string, Manifest, string][] = []; const versions: string[] = [];
    for (const id of ids) { const m = await this.manifest(id).catch(() => null); if (!m) return; versions.push(m.version); for (const e of m.sets[this.quality] ?? m.sets.alta) for (const f of [e.head, e.tail, e.tail2]) if (f) all.push([id, m, f]); for (const x of [...m.release, ...m.pedal]) all.push([id, m, x.file]); }
    let n = 0, bad = 0; for (const [id, m, f] of all) { while (!idle()) await new Promise((r) => setTimeout(r, 1000)); await this.bytes(id, m, f).catch(() => bad++); n++; onP((n - bad) / all.length); }
    if (!bad) await pruneOld(versions);
  }
}
