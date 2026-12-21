/// <reference lib="webworker" />
import { toInt16 } from './convert';

self.onmessage = (e: MessageEvent<{ id: number; ch: Float32Array[] }>) => {
  const out = e.data.ch.map(toInt16);
  (self as unknown as Worker).postMessage({ id: e.data.id, out }, out.map((o) => o.buffer));
};
