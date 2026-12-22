export type VoiceState = 'free' | 'held' | 'sustained' | 'release';

const STEAL_ORDER: VoiceState[] = ['release', 'sustained', 'held'];

/** Alocação de vozes. Puro: o motor aplica os fades nas vozes devolvidas. */
export class VoiceManager {
  private st: VoiceState[];
  private key: (string | null)[];
  private t: number[];
  private sustain = false;
  /** teto dinâmico: o motor baixa quando o aparelho não dá conta */
  limit: number;

  constructor(readonly maxVoices: number) {
    this.st = Array(maxVoices).fill('free');
    this.key = Array(maxVoices).fill(null);
    this.t = Array(maxVoices).fill(0);
    this.limit = maxVoices;
  }

  state(v: number): VoiceState { return this.st[v]; }

  /** Rouba a voz mais baixa (por `level`) ou, sem ele, a mais antiga. Voz para `key`; `stolen` precisa de fade rápido; `released` entra em release normal. */
  noteOn(key: string, t: number, level?: (v: number) => number): { voice: number; stolen: number | null; released: number[] } {
    const released: number[] = [];
    for (let i = 0; i < this.maxVoices; i++) {
      if (this.key[i] === key && (this.st[i] === 'held' || this.st[i] === 'sustained')) {
        this.st[i] = 'release'; released.push(i);
      }
    }
    let used = 0;
    for (const x of this.st) if (x !== 'free') used++;
    let voice = used < this.limit ? this.st.indexOf('free') : -1;
    let stolen: number | null = null;
    if (voice < 0) {
      for (const s of STEAL_ORDER) {
        let best = -1;
        for (let i = 0; i < this.maxVoices; i++) {
          if (this.st[i] === s && (best < 0 || (level ? level(i) < level(best) : this.t[i] < this.t[best]))) best = i;
        }
        if (best >= 0) { voice = best; break; }
      }
      stolen = voice;
    }
    this.st[voice] = 'held'; this.key[voice] = key; this.t[voice] = t;
    return { voice, stolen, released: released.filter((v) => v !== voice) };
  }

  /** voz ainda viva desta chave (presa ou no pedal), ou -1 */
  find(key: string): number { for (let i = 0; i < this.maxVoices; i++) if (this.key[i] === key && (this.st[i] === 'held' || this.st[i] === 'sustained')) return i; return -1; }
  hold(v: number): void { this.st[v] = 'held'; }

  noteOff(key: string, force = false): number[] {
    const out: number[] = [];
    for (let i = 0; i < this.maxVoices; i++) {
      if (this.key[i] !== key || this.st[i] !== 'held') continue;
      if (this.sustain && !force) this.st[i] = 'sustained';
      else { this.st[i] = 'release'; out.push(i); }
    }
    return out;
  }

  setSustain(on: boolean): number[] {
    this.sustain = on;
    if (on) return [];
    const out: number[] = [];
    for (let i = 0; i < this.maxVoices; i++) if (this.st[i] === 'sustained') { this.st[i] = 'release'; out.push(i); }
    return out;
  }

  markFree(v: number): void { this.st[v] = 'free'; this.key[v] = null; }

  allNotesOff(): number[] {
    const out: number[] = [];
    // o pedal continua no estado físico: notas novas depois do pânico seguem o pé
    for (let i = 0; i < this.maxVoices; i++) if (this.st[i] !== 'free') { this.st[i] = 'release'; out.push(i); }
    return out;
  }
}
