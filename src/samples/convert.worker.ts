/// <reference lib="webworker" />
import { joinTail, toInt16 } from './convert';

type Msg = { id: number; ch: Float32Array[]; join?: { prev: Int16Array[]; at: number; ov: number } };

self.onmessage = (e: MessageEvent<Msg>) => {
  const { id, ch, join } = e.data;
  let out = ch.map(toInt16);
  if (join) out = out.map((c, i) => joinTail(join.prev[i], c, join.at, join.ov));
  (self as unknown as Worker).postMessage({ id, out }, out.map((o) => o.buffer));
};
