import { describe, expect, it } from 'vitest';

import type { SimEvent } from '../../src/contracts/sim';
import { Surface } from '../../src/contracts/world';
import { createDirector, toContextTime } from '../../src/audio/director';
import { createAudioEngine } from '../../src/audio/engine';
import { LOOKAHEAD_S } from '../../src/audio/recipes';
import { Rng } from '../../src/core/rng';

class FakeParam {
  value = 0;
  calls: { method: string; value: number; time: number }[] = [];

  setValueAtTime(v: number, t: number): this {
    this.value = v;
    this.calls.push({ method: 'setValueAtTime', value: v, time: t });
    return this;
  }

  linearRampToValueAtTime(v: number, t: number): this {
    this.value = v;
    this.calls.push({ method: 'linearRamp', value: v, time: t });
    return this;
  }

  exponentialRampToValueAtTime(v: number, t: number): this {
    this.value = v;
    this.calls.push({ method: 'exponentialRamp', value: v, time: t });
    return this;
  }

  setTargetAtTime(v: number, t: number): this {
    this.value = v;
    this.calls.push({ method: 'setTarget', value: v, time: t });
    return this;
  }

  cancelScheduledValues(t: number): this {
    this.calls.push({ method: 'cancel', value: 0, time: t });
    return this;
  }
}

class FakeNode {
  gain = new FakeParam();
  frequency = new FakeParam();
  Q = new FakeParam();
  detune = new FakeParam();
  pan = new FakeParam();
  threshold = new FakeParam();
  ratio = new FakeParam();
  attack = new FakeParam();
  release = new FakeParam();
  knee = new FakeParam();
  type = 'sine';
  buffer: unknown = null;
  loop = false;
  onended: (() => void) | null = null;

  connect(dest: unknown): unknown {
    return dest;
  }

  disconnect(): void {
    // no-op
  }

  start(): void {
    // no-op
  }

  stop(): void {
    // no-op
  }
}

class FakeAudioContext {
  sampleRate = 48000;
  currentTime = 0;
  destination = new FakeNode();

  createGain(): GainNode {
    return new FakeNode() as unknown as GainNode;
  }

  createBiquadFilter(): BiquadFilterNode {
    return new FakeNode() as unknown as BiquadFilterNode;
  }

  createOscillator(): OscillatorNode {
    return new FakeNode() as unknown as OscillatorNode;
  }

  createBufferSource(): AudioBufferSourceNode {
    return new FakeNode() as unknown as AudioBufferSourceNode;
  }

  createDynamicsCompressor(): DynamicsCompressorNode {
    return new FakeNode() as unknown as DynamicsCompressorNode;
  }

  createStereoPanner(): StereoPannerNode {
    return new FakeNode() as unknown as StereoPannerNode;
  }

  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      duration: length / sampleRate,
      getChannelData: (c: number) => data[c] as Float32Array,
      copyToChannel: (src: Float32Array, c: number) => {
        data[c]?.set(src);
      },
    } as unknown as AudioBuffer;
  }
}

function stepEvent(index: number): SimEvent {
  return {
    type: 'step',
    foot: index % 2 === 0 ? 'L' : 'R',
    surface: Surface.Grass,
    strideM: 100 / 65,
    gradient: 0,
    speedMps: 1.4,
  };
}

describe('audio scheduling time (P3-A5)', () => {
  it('toContextTime schedules ctxNow + (event - simNow) + 0.040 and clamps the past', () => {
    const rng = new Rng('audio-time-test');
    let pastCount = 0;
    for (let i = 0; i < 500; i++) {
      const eventSimT = rng.range(0, 1000);
      const simNowT = rng.range(0, 1000);
      const ctxNowT = rng.range(0, 1000);
      const got = toContextTime(eventSimT, simNowT, ctxNowT);
      const raw = ctxNowT + (eventSimT - simNowT) + LOOKAHEAD_S;
      const expected = raw < ctxNowT ? ctxNowT : raw;
      expect(Math.abs(got - expected)).toBeLessThanOrEqual(0.005);
      if (raw < ctxNowT) {
        pastCount++;
        expect(got).toBe(ctxNowT);
      }
    }
    expect(pastCount).toBeGreaterThan(0);
    expect(toContextTime(5, 10, 100)).toBe(100);
    expect(toContextTime(10.5, 10, 100)).toBeCloseTo(100.5 + LOOKAHEAD_S, 6);
  });

  it('fake-clock director schedules every step/chime within 5 ms of converted time', () => {
    const fake = new FakeAudioContext();
    const ctx = fake as unknown as BaseAudioContext;
    const engine = createAudioEngine(ctx);
    const recorded: { kind: string; when: number; expected: number }[] = [];
    let currentExpected = 0;

    const director = createDirector(engine, {
      onVoice: (info) => {
        recorded.push({ kind: info.kind, when: info.when, expected: currentExpected });
      },
    });

    let expectedSteps = 0;
    for (let i = 0; i < 20; i++) {
      const eventSimT = (i + 1) * 0.5;
      const simNowT = eventSimT;
      const ctxNowT = eventSimT - 0.01;
      fake.currentTime = ctxNowT;
      currentExpected = toContextTime(eventSimT, simNowT, ctxNowT);
      const events: SimEvent[] = [stepEvent(i)];
      if (i === 9) {
        events.push({ type: 'chime', index: 1, triple: false });
      }
      director.handleEvents(events, eventSimT, simNowT);
      expectedSteps++;
    }

    // One event delivered late: it must play immediately at ctxNow.
    const lateCtxNow = 12.5;
    fake.currentTime = lateCtxNow;
    currentExpected = lateCtxNow;
    director.handleEvents([stepEvent(99)], 11.0, 12.0);
    expectedSteps++;

    const stepRecords = recorded.filter((r) => r.kind === 'step');
    expect(stepRecords.length).toBe(expectedSteps);
    for (const r of recorded) {
      expect(Math.abs(r.when - r.expected)).toBeLessThanOrEqual(0.005);
    }
    const late = stepRecords[stepRecords.length - 1];
    expect(late?.when).toBe(lateCtxNow);

    const chimeRecords = recorded.filter((r) => r.kind === 'chime');
    expect(chimeRecords.length).toBe(1);
    expect(Math.abs((chimeRecords[0]?.when ?? 0) - (5 - 0.01 + LOOKAHEAD_S))).toBeLessThanOrEqual(
      0.005,
    );

    director.dispose();
    engine.dispose();
  });
});
