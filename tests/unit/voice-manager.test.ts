import { describe, it, expect } from 'vitest';
import { VoiceManager } from '../../src/audio/voice-manager';

describe('VoiceManager', () => {
  it('rouba a mais antiga quando cheio', () => {
    const vm = new VoiceManager(4);
    const v = [1, 2, 3, 4].map((n) => vm.noteOn(`0:${n}`, n).voice);
    const r = vm.noteOn('0:5', 5);
    expect(r.stolen).toBe(v[0]);
    expect(r.voice).toBe(v[0]);
  });
  it('prioriza release, depois sustained, depois held', () => {
    const vm = new VoiceManager(3);
    const a = vm.noteOn('0:1', 1).voice;
    const b = vm.noteOn('0:2', 2).voice;
    const c = vm.noteOn('0:3', 3).voice;
    vm.setSustain(true);
    vm.noteOff('0:2'); // b sustained
    vm.setSustain(false); // b release
    vm.setSustain(true);
    vm.noteOff('0:3'); // c sustained
    expect(vm.state(b)).toBe('release');
    expect(vm.noteOn('0:4', 4).stolen).toBe(b);
    // agora: a held, c sustained, nova held
    expect(vm.noteOn('0:5', 5).stolen).toBe(c);
    expect(vm.noteOn('0:6', 6).stolen).toBe(a);
  });
  it('sustain segura e libera', () => {
    const vm = new VoiceManager(4);
    const v = vm.noteOn('0:60', 0).voice;
    vm.setSustain(true);
    expect(vm.noteOff('0:60')).toEqual([]);
    expect(vm.state(v)).toBe('sustained');
    expect(vm.setSustain(false)).toEqual([v]);
    expect(vm.state(v)).toBe('release');
  });
  it('nota repetida no sustain usa voz nova e solta a antiga', () => {
    const vm = new VoiceManager(4);
    vm.setSustain(true);
    const a = vm.noteOn('0:60', 0).voice;
    vm.noteOff('0:60');
    const r = vm.noteOn('0:60', 1);
    expect(r.voice).not.toBe(a);
    expect(vm.state(a)).toBe('release');
    expect(r.released).toEqual([a]);
  });
  it('noteOff sem sustain libera', () => {
    const vm = new VoiceManager(4);
    const v = vm.noteOn('0:60', 0).voice;
    expect(vm.noteOff('0:60')).toEqual([v]);
  });
  it('markFree e allNotesOff', () => {
    const vm = new VoiceManager(4);
    const a = vm.noteOn('0:1', 0).voice; const b = vm.noteOn('0:2', 1).voice;
    vm.markFree(a);
    expect(vm.state(a)).toBe('free');
    expect(vm.allNotesOff()).toEqual([b]);
  });
});
