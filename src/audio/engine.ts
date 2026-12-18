// Web Audio engine: buses, master compressor, shared noise buffer, voice limit
// and node accounting (TDD P3.3, P3-T04, P3-T10). Works with AudioContext and
// OfflineAudioContext (BaseAudioContext).

import { clamp } from '../core/math';
import { Rng } from '../core/rng';
import {
  COMPRESSOR,
  MAX_VOICES,
  MIX,
  NOISE_DURATION_S,
  NOISE_SEED_KEY,
} from './recipes';

export type AudioBus = 'sfx' | 'ambience' | 'body';

export interface AudioEngineOptions {
  /**
   * When true, voices whose end time is at or before a newly scheduled voice's
   * start time are disconnected immediately. This models a live real-time walk
   * without rendering and is used by the offline leak test (P3-A10). Normal
   * live and offline-render engines leave cleanup to each source's onended so
   * offline renders are not cut short before rendering starts.
   */
  virtualTimeline?: boolean;
}

export interface AudioEngine {
  readonly ctx: BaseAudioContext;
  readonly sfx: GainNode;
  readonly ambience: GainNode;
  readonly body: GainNode;
  readonly master: GainNode;
  readonly compressor: DynamicsCompressorNode;
  readonly noise: AudioBuffer;
  setBusVolume(bus: AudioBus, v: number): void;
  setMasterVolume(v: number): void;
  createNoiseSource(): AudioBufferSourceNode;
  startVoice(
    nodes: AudioNode[],
    primary: AudioScheduledSourceNode,
    when: number,
    endTime: number,
  ): void;
  trackPersistent(nodes: AudioNode[]): void;
  pruneThrough(when: number): void;
  liveNodes(): number;
  dispose(): void;
}

interface VoiceEntry {
  nodes: AudioNode[];
  endTime: number;
}

function stopSource(node: AudioNode): void {
  if ('stop' in node && typeof (node as AudioScheduledSourceNode).stop === 'function') {
    try {
      (node as AudioScheduledSourceNode).stop();
    } catch {
      // already stopped
    }
  }
}

export function createAudioEngine(
  ctx: BaseAudioContext,
  opts: AudioEngineOptions = {},
): AudioEngine {
  const virtualTimeline = opts.virtualTimeline ?? false;

  const sfx = ctx.createGain();
  sfx.gain.value = MIX.sfxDefault;
  const ambience = ctx.createGain();
  ambience.gain.value = MIX.ambienceDefault;
  const body = ctx.createGain();
  body.gain.value = MIX.bodyDefault;
  const master = ctx.createGain();
  master.gain.value = MIX.masterDefault;

  const compressor = ctx.createDynamicsCompressor();
  compressor.threshold.value = COMPRESSOR.thresholdDb;
  compressor.ratio.value = COMPRESSOR.ratio;
  compressor.attack.value = COMPRESSOR.attackS;
  compressor.release.value = COMPRESSOR.releaseS;
  compressor.knee.value = COMPRESSOR.kneeDb;

  sfx.connect(master);
  ambience.connect(master);
  body.connect(master);
  master.connect(compressor);
  compressor.connect(ctx.destination);

  // Shared 2 s mono noise buffer from a fixed-seed PRNG (TDD P3.3).
  const length = Math.max(1, Math.round(ctx.sampleRate * NOISE_DURATION_S));
  const noise = ctx.createBuffer(1, length, ctx.sampleRate);
  {
    const data = noise.getChannelData(0);
    const rng = new Rng(NOISE_SEED_KEY);
    for (let i = 0; i < length; i++) {
      data[i] = rng.float() * 2 - 1;
    }
  }

  const live = new Set<AudioNode>();
  const persistent: AudioNode[] = [];
  const voices: VoiceEntry[] = [];

  const baseNodes: AudioNode[] = [sfx, ambience, body, master, compressor];
  for (const node of baseNodes) {
    live.add(node);
    persistent.push(node);
  }

  function releaseNodes(nodes: AudioNode[], stopSources: boolean): void {
    for (const node of nodes) {
      if (stopSources) {
        stopSource(node);
      }
      try {
        node.disconnect();
      } catch {
        // already disconnected
      }
      live.delete(node);
    }
  }

  function releaseVoice(entry: VoiceEntry, stopSources: boolean): void {
    const index = voices.indexOf(entry);
    if (index >= 0) {
      voices.splice(index, 1);
    }
    releaseNodes(entry.nodes, stopSources);
  }

  function pruneThrough(when: number): void {
    for (let i = voices.length - 1; i >= 0; i--) {
      const entry = voices[i];
      if (entry !== undefined && entry.endTime <= when) {
        releaseVoice(entry, true);
      }
    }
  }

  function startVoice(
    nodes: AudioNode[],
    primary: AudioScheduledSourceNode,
    when: number,
    endTime: number,
  ): void {
    if (virtualTimeline) {
      pruneThrough(when);
    }

    // Voice limit: 12 simultaneous voices; oldest active timeline voice stolen.
    let activeCount = 0;
    let oldest: VoiceEntry | null = null;
    for (const entry of voices) {
      if (entry.endTime > when) {
        activeCount++;
        if (oldest === null) {
          oldest = entry;
        }
      }
    }
    if (activeCount >= MAX_VOICES && oldest !== null) {
      releaseVoice(oldest, true);
    }

    for (const node of nodes) {
      live.add(node);
    }
    const entry: VoiceEntry = { nodes, endTime };
    voices.push(entry);
    primary.onended = () => {
      releaseVoice(entry, false);
    };
  }

  function createNoiseSource(): AudioBufferSourceNode {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    source.loop = true;
    return source;
  }

  function setBusVolume(bus: AudioBus, v: number): void {
    const target = bus === 'sfx' ? sfx : bus === 'ambience' ? ambience : body;
    const c = clamp(v, 0, 1);
    target.gain.value = c * c;
  }

  function setMasterVolume(v: number): void {
    const c = clamp(v, 0, 1);
    master.gain.value = c * c;
  }

  function trackPersistent(nodes: AudioNode[]): void {
    for (const node of nodes) {
      live.add(node);
      persistent.push(node);
    }
  }

  function dispose(): void {
    const copy = voices.slice();
    for (const entry of copy) {
      releaseVoice(entry, true);
    }
    for (const node of persistent) {
      stopSource(node);
      try {
        node.disconnect();
      } catch {
        // already disconnected
      }
      live.delete(node);
    }
    persistent.length = 0;
    live.clear();
  }

  return {
    ctx,
    sfx,
    ambience,
    body,
    master,
    compressor,
    noise,
    setBusVolume,
    setMasterVolume,
    createNoiseSource,
    startVoice,
    trackPersistent,
    pruneThrough,
    liveNodes: () => live.size,
    dispose,
  };
}
