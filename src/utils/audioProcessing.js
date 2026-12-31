/**
 * Browser Web Audio API helpers for waveform extraction, voice clarity filtering,
 * and lightweight 16kHz mono WAV encoding for fast Gemini multimodal analysis.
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

export function encodeMonoAudioBufferToWavBlob(audioBuffer) {
  const sampleRate = audioBuffer.sampleRate;
  const channelCount = 1;
  const numSamples = audioBuffer.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channelCount * 2, true);
  view.setUint16(32, channelCount * 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, numSamples * 2, true);

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;

  let peak = 0;
  for (let i = 0; i < numSamples; i++) {
    const sample = ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i];
    const abs = Math.abs(sample);
    if (abs > peak) peak = abs;
  }

  // Gentle auto-level boost for quiet speaker recordings without clipping
  const gain = peak > 0.005 && peak < 0.85 ? Math.min(4.0, 0.9 / peak) : 1.0;

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const sample = (ch1 ? (ch0[i] + ch1[i]) * 0.5 : ch0[i]) * gain;
    const clamped = Math.max(-1, Math.min(1, sample));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

/**
 * Applies a speech-clarity DSP chain (high-pass rumble removal + 2.8kHz presence boost
 * + high-hiss cut + dynamic compression) via OfflineAudioContext for crystal-clear playback.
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
  highpass.frequency.value = 95;
  highpass.Q.value = 0.7;

  const presence = offline.createBiquadFilter();
  presence.type = 'peaking';
  presence.frequency.value = 2800;
  presence.Q.value = 1.1;
  presence.gain.value = 4.2;

  const lowpass = offline.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = 7800;
  lowpass.Q.value = 0.7;

  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.value = -24;
  compressor.knee.value = 12;
  compressor.ratio.value = 4;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.16;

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

function encodeFloat32ToWavBlob(samples, sampleRate) {
  const numSamples = samples.length;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, numSamples * 2, true);

  let peak = 0;
  for (let i = 0; i < numSamples; i++) {
    const abs = Math.abs(samples[i]);
    if (abs > peak) peak = abs;
  }
  const gain = peak > 0.005 && peak < 0.85 ? Math.min(4.0, 0.9 / peak) : 1.0;

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i] * gain));
    view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: 'audio/wav' });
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
 * Slices [startSec, endSec] from decoded AudioBuffer and converts it to a
 * compact 16kHz mono WAV (~32KB/s) so Gemini audio analysis is ultra-fast
 * and immune to browser-specific MediaRecorder MIME quirks (e.g. iOS audio/mp4).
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
  const sliceLen = endSample - startSample;

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : null;
  const monoSlice = new Float32Array(sliceLen);
  for (let i = 0; i < sliceLen; i++) {
    const idx = startSample + i;
    monoSlice[i] = ch1 ? (ch0[idx] + ch1[idx]) * 0.5 : ch0[idx];
  }

  const targetRate = 16000;
  const downsampled = downsampleBufferLinear(monoSlice, audioBuffer.sampleRate, targetRate);
  const wavBlob = encodeFloat32ToWavBlob(downsampled, targetRate);
  const base64 = await blobToBase64(wavBlob);

  return {
    base64,
    mimeType: 'audio/wav',
    sizeBytes: wavBlob.size,
  };
}
