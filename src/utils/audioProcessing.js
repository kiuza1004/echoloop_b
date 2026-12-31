/**
 * Browser Web Audio API helpers for waveform extraction, voice clarity filtering,
 * RMS-based loudness normalization with soft limiting, and lightweight 16kHz mono WAV encoding.
 */

export function formatTime(seconds, showTenths = true) {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return showTenths ? '00:00.0' : '00:00';
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return showTenths ? `${mm}:${ss}.${tenths}` : `${mm}:${ss}`;
}

export function getSupportedRecordingMimeType() {
  if (typeof window === 'undefined' || typeof window.MediaRecorder === 'undefined') {
    return '';
  }
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const type of candidates) {
    try {
      if (MediaRecorder.isTypeSupported(type)) {
        return type;
      }
    } catch {
      // Ignore probe error and try next codec
    }
  }
  return '';
}

function createAudioContext() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) {
    throw new Error('이 브라우저는 Web Audio API를 지원하지 않습니다.');
  }
  return new Ctx();
}

export async function decodeAudioBlob(blob) {
  const ctx = createAudioContext();
  try {
    const arrayBuffer = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(arrayBuffer);
    return audioBuffer;
  } finally {
    try {
      await ctx.close();
    } catch {
      // Ignore close errors
    }
  }
}

/**
 * Safely mixes an AudioBuffer slice to mono while guarding against
 * destructive phase cancellation on phase-inverted stereo audio files.
 */
export function mixAudioBufferToMono(
  audioBuffer,
  startSample = 0,
  endSample = audioBuffer.length
) {
  const safeStart = Math.max(0, startSample);
  const safeEnd = Math.min(audioBuffer.length, Math.max(safeStart + 1, endSample));
  const len = safeEnd - safeStart;
  const ch0 = audioBuffer.getChannelData(0);

  if (audioBuffer.numberOfChannels < 2) {
    return ch0.slice(safeStart, safeEnd);
  }

  const ch1 = audioBuffer.getChannelData(1);
  let sumCh0Sq = 0;
  let sumMixSq = 0;
  const probeStep = Math.max(1, Math.floor(len / 512));

  for (let i = safeStart; i < safeEnd; i += probeStep) {
    const s0 = ch0[i];
    const mix = (s0 + ch1[i]) * 0.5;
    sumCh0Sq += s0 * s0;
    sumMixSq += mix * mix;
  }

  const phaseCancelled = sumCh0Sq > 1e-6 && sumMixSq < sumCh0Sq * 0.45;
  const mono = new Float32Array(len);

  if (phaseCancelled) {
    for (let i = 0; i < len; i++) {
      mono[i] = ch0[safeStart + i];
    }
    return mono;
  }

  for (let i = 0; i < len; i++) {
    const idx = safeStart + i;
    mono[i] = (ch0[idx] + ch1[idx]) * 0.5;
  }
  return mono;
}

/**
 * Estimates active speech RMS across 50ms windows (75th percentile of non-silent windows)
 * so silent padding or a single short button click never blocks volume boosting.
 */
export function computeActiveSpeechRms(samples, sampleRate) {
  if (!samples || samples.length === 0) return 0;
  const winSize = Math.max(1, Math.floor(sampleRate * 0.05));
  const windowRms = [];

  for (let start = 0; start < samples.length; start += winSize) {
    const end = Math.min(samples.length, start + winSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const s = samples[i];
      sumSq += s * s;
    }
    const rms = Math.sqrt(sumSq / (end - start));
    if (rms > 0.0015) {
      windowRms.push(rms);
    }
  }

  if (windowRms.length === 0) {
    let totalSq = 0;
    for (let i = 0; i < samples.length; i++) {
      totalSq += samples[i] * samples[i];
    }
    return Math.sqrt(totalSq / samples.length);
  }

  windowRms.sort((a, b) => a - b);
  const idx = Math.min(windowRms.length - 1, Math.floor(windowRms.length * 0.75));
  return windowRms[idx];
}

/**
 * Boosts quiet speech toward -15 dBFS active RMS and applies a smooth tanh soft limiter
 * above 0.72 so transient clicks never clip harshly or mute quieter dialogue.
 */
export function applyRmsNormalizeAndSoftLimit(
  samples,
  sampleRate,
  { targetRms = 0.18, maxGain = 16.0 } = {}
) {
  const activeRms = computeActiveSpeechRms(samples, sampleRate);
  const gain =
    activeRms > 0.0008 ? Math.min(maxGain, Math.max(1.0, targetRms / activeRms)) : 1.0;

  const out = new Float32Array(samples.length);
  const threshold = 0.72;
  const headroom = 0.25;

  for (let i = 0; i < samples.length; i++) {
    const x = samples[i] * gain;
    const abs = Math.abs(x);
    if (abs <= threshold) {
      out[i] = x;
    } else {
      const excess = (abs - threshold) / headroom;
      const limited = threshold + headroom * Math.tanh(excess);
      out[i] = Math.sign(x) * Math.min(0.97, limited);
    }
  }
  return out;
}

export function extractWaveformPeaks(audioBuffer, barCount = 110) {
  if (!audioBuffer || audioBuffer.length === 0) {
    return new Array(barCount).fill(0.08);
  }
  const channels = audioBuffer.numberOfChannels;
  const length = audioBuffer.length;
  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = channels > 1 ? audioBuffer.getChannelData(1) : null;

  const blockSize = Math.max(1, Math.floor(length / barCount));
  const rawPeaks = new Float32Array(barCount);
  let maxPeak = 0.0001;

  for (let i = 0; i < barCount; i++) {
    const start = i * blockSize;
    const end = Math.min(length, start + blockSize);
    let peak = 0;
    let sumSq = 0;
    const step = Math.max(1, Math.floor((end - start) / 64));
    let samples = 0;

    for (let j = start; j < end; j += step) {
      const sample = ch1 ? (ch0[j] + ch1[j]) * 0.5 : ch0[j];
      const abs = Math.abs(sample);
      if (abs > peak) peak = abs;
      sumSq += sample * sample;
      samples++;
    }
    const rms = samples > 0 ? Math.sqrt(sumSq / samples) : 0;
    const val = rms * 0.65 + peak * 0.35;
    rawPeaks[i] = val;
    if (val > maxPeak) maxPeak = val;
  }

  return Array.from(rawPeaks, (v) => {
    const norm = Math.pow(v / maxPeak, 0.78);
    return Math.max(0.06, Math.min(1, norm));
  });
}

function writeString(view, offset, str) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

function encodeFloat32ToWavBlob(samples, sampleRate, normalize = true) {
  const processed = normalize
    ? applyRmsNormalizeAndSoftLimit(samples, sampleRate)
    : samples;
  const numSamples = processed.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, processed[i]));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

export function encodeMonoAudioBufferToWavBlob(audioBuffer) {
  const mono = mixAudioBufferToMono(audioBuffer);
  return encodeFloat32ToWavBlob(mono, audioBuffer.sampleRate, true);
}

/**
 * Applies a speech-clarity DSP chain (110Hz rumble cut + 3kHz presence boost
 * + 11.5kHz high-hiss cut + dynamic compression) followed by RMS loudness normalization
 * and soft limiting via OfflineAudioContext.
 */
export async function createSpeechClarityWavBlob(audioBuffer) {
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineCtx) {
    return encodeMonoAudioBufferToWavBlob(audioBuffer);
  }

  const sampleRate = Math.min(audioBuffer.sampleRate, 44100);
  const frameCount = Math.max(1, Math.ceil(audioBuffer.duration * sampleRate));
  const offline = new OfflineCtx(1, frameCount, sampleRate);

  const source = offline.createBufferSource();
  source.buffer = audioBuffer;

  const highpass = offline.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 110;
  highpass.Q.value = 0.7;

  const presence = offline.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 3000;
  presence.Q.value = 1.0;
  presence.gain.value = 5.0;

  const lowpass = offline.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 11500;
  lowpass.Q.value = 0.6;

  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.value = -26;
  compressor.knee.value = 14;
  compressor.ratio.value = 3.5;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.14;

  source.connect(highpass);
  highpass.connect(presence);
  presence.connect(lowpass);
  lowpass.connect(compressor);
  compressor.connect(offline.destination);

  source.start(0);
  const rendered = await offline.startRendering();
  return encodeMonoAudioBufferToWavBlob(rendered);
}

function downsampleBufferLinear(samples, fromRate, toRate) {
  if (fromRate === toRate) return samples;
  const ratio = fromRate / toRate;
  const newLength = Math.max(1, Math.round(samples.length / ratio));
  const result = new Float32Array(newLength);
  for (let i = 0; i < newLength; i++) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = samples[Math.min(idx, samples.length - 1)];
    const s1 = samples[Math.min(idx + 1, samples.length - 1)];
    result[i] = s0 + (s1 - s0) * frac;
  }
  return result;
}

export async function blobToBase64(blob) {
  const arrayBuffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(arrayBuffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return window.btoa(binary);
}

/**
 * Slices [startSec, endSec] from decoded AudioBuffer, normalizes active speech RMS,
 * and converts it to a compact 16kHz mono WAV (~32KB/s) for Gemini multimodal analysis.
 */
export async function prepareAudioPayloadForGemini({
  audioBuffer,
  fallbackBlob,
  startSec = 0,
  endSec = null,
}) {
  if (!audioBuffer) {
    const rawMime = (fallbackBlob?.type || 'audio/webm').split(';')[0].trim() || 'audio/webm';
    const base64 = await blobToBase64(fallbackBlob);
    return { base64, mimeType: rawMime, sizeBytes: fallbackBlob.size };
  }

  const totalDur = audioBuffer.duration;
  const safeStart = Math.max(0, Math.min(startSec, Math.max(0, totalDur - 0.1)));
  const safeEnd =
    endSec !== null && endSec > safeStart + 0.15
      ? Math.min(totalDur, endSec)
      : totalDur;

  const startSample = Math.floor(safeStart * audioBuffer.sampleRate);
  const endSample = Math.max(startSample + 1, Math.floor(safeEnd * audioBuffer.sampleRate));

  const monoSlice = mixAudioBufferToMono(audioBuffer, startSample, endSample);
  const targetRate = 16000;
  const downsampled = downsampleBufferLinear(monoSlice, audioBuffer.sampleRate, targetRate);
  const wavBlob = encodeFloat32ToWavBlob(downsampled, targetRate, true);
  const base64 = await blobToBase64(wavBlob);

  return {
    base64,
    mimeType: 'audio/wav',
    sizeBytes: wavBlob.size,
  };
}
