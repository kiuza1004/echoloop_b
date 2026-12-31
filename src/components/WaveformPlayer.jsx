import { useEffect, useRef } from 'react';
import {
  Filter,
  Mic,
  Pause,
  Play,
  Repeat,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { formatTime } from '../utils/audioProcessing';

const SPEED_OPTIONS = [0.5, 0.65, 0.8, 1.0];
const GAIN_PRESETS = [1.0, 1.5, 2.0, 3.0];

export default function WaveformPlayer({
  isRecording,
  recordingElapsed,
  analyserNode,
  hasAudio,
  audioLabel,
  waveformPeaks,
  duration,
  currentTime,
  isPlaying,
  playbackRate,
  playbackGain = 1.0,
  micMode = 'speaker',
  loopEnabled,
  loopStart,
  loopEnd,
  voiceFilterEnabled,
  hasFilteredAudio,
  onTogglePlay,
  onSeek,
  onSpeedChange,
  onPlaybackGainChange,
  onMicModeChange,
  onToggleLoop,
  onLoopStartChange,
  onLoopEndChange,
  onResetLoop,
  onToggleVoiceFilter,
  onSetLoopAToCurrent,
  onSetLoopBToCurrent,
}) {
  const liveCanvasRef = useRef(null);
  const waveCanvasRef = useRef(null);
  const draggingSeekRef = useRef(false);

  // Live microphone analyser visualizer during recording
  useEffect(() => {
    if (!isRecording || !analyserNode) return undefined;
    const canvas = liveCanvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext('2d');
    const bufferLength = analyserNode.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    let rafId = 0;

    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const width = Math.max(200, Math.floor(rect.width * dpr));
      const height = Math.max(80, Math.floor(rect.height * dpr));

      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }

      ctx.clearRect(0, 0, width, height);
      analyserNode.getByteFrequencyData(dataArray);

      const barCount = 44;
      const gap = 3 * dpr;
      const barWidth = Math.max(2 * dpr, (width - gap * (barCount - 1)) / barCount);
      const centerY = height / 2;

      for (let i = 0; i < barCount; i++) {
        // Focus on voice frequency bands (lower-mid spectrum)
        const binIndex = Math.min(
          bufferLength - 1,
          Math.floor((i / barCount) * (bufferLength * 0.55))
        );
        const value = dataArray[binIndex] / 255;
        const barH = Math.max(6 * dpr, value * (height * 0.86));
        const x = i * (barWidth + gap);
        const y = centerY - barH / 2;

        ctx.fillStyle = value > 0.55 ? '#6ee7b7' : '#10b981';
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(x, y, barWidth, barH, barWidth / 2);
        } else {
          ctx.rect(x, y, barWidth, barH);
        }
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(draw);
    };

    rafId = window.requestAnimationFrame(draw);
    return () => window.cancelAnimationFrame(rafId);
  }, [isRecording, analyserNode]);

  // Decoded static waveform + A-B loop region + playhead cursor
  useEffect(() => {
    if (isRecording || !hasAudio) return;
    const canvas = waveCanvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    const width = Math.max(200, Math.floor(rect.width * dpr));
    const height = Math.max(80, Math.floor(rect.height * dpr));

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    ctx.clearRect(0, 0, width, height);

    const safeDur = Math.max(0.01, duration);
    const startRatio = Math.max(0, Math.min(1, loopStart / safeDur));
    const endRatio = Math.max(startRatio, Math.min(1, loopEnd / safeDur));
    const playRatio = Math.max(0, Math.min(1, currentTime / safeDur));

    // Shaded A-B selection window
    if (loopEnabled || startRatio > 0.005 || endRatio < 0.995) {
      const rx = startRatio * width;
      const rw = Math.max(2 * dpr, (endRatio - startRatio) * width);
      ctx.fillStyle = loopEnabled ? 'rgba(16, 185, 129, 0.14)' : 'rgba(148, 163, 184, 0.08)';
      ctx.fillRect(rx, 0, rw, height);
    }

    const peaks = waveformPeaks?.length ? waveformPeaks : new Array(96).fill(0.15);
    const barCount = peaks.length;
    const gap = 2 * dpr;
    const barWidth = Math.max(1.5 * dpr, (width - gap * (barCount - 1)) / barCount);
    const centerY = height / 2;

    for (let i = 0; i < barCount; i++) {
      const barRatio = (i + 0.5) / barCount;
      const inLoop = barRatio >= startRatio && barRatio <= endRatio;
      const isPlayed = barRatio <= playRatio;

      if (isPlayed && inLoop) {
        ctx.fillStyle = '#34d399';
      } else if (isPlayed) {
        ctx.fillStyle = '#10b981';
      } else if (inLoop) {
        ctx.fillStyle = '#475569';
      } else {
        ctx.fillStyle = '#263242';
      }

      const barH = Math.max(5 * dpr, peaks[i] * (height * 0.82));
      const x = i * (barWidth + gap);
      const y = centerY - barH / 2;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(x, y, barWidth, barH, barWidth / 2);
      } else {
        ctx.rect(x, y, barWidth, barH);
      }
      ctx.fill();
    }

    // A & B boundary lines
    if (loopEnabled || startRatio > 0.005 || endRatio < 0.995) {
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2 * dpr;
      const ax = Math.max(dpr, startRatio * width);
      const bx = Math.min(width - dpr, endRatio * width);
      ctx.beginPath();
      ctx.moveTo(ax, 0);
      ctx.lineTo(ax, height);
      ctx.moveTo(bx, 0);
      ctx.lineTo(bx, height);
      ctx.stroke();
    }

    // Playhead cursor
    const px = Math.max(dpr, Math.min(width - dpr, playRatio * width));
    ctx.strokeStyle = '#a7f3d0';
    ctx.lineWidth = 2.5 * dpr;
    ctx.beginPath();
    ctx.moveTo(px, 0);
    ctx.lineTo(px, height);
    ctx.stroke();
  }, [
    isRecording,
    hasAudio,
    waveformPeaks,
    duration,
    currentTime,
    loopEnabled,
    loopStart,
    loopEnd,
  ]);

  const handleWaveformPointer = (clientX) => {
    const canvas = waveCanvasRef.current;
    if (!canvas || duration <= 0) return;
    const rect = canvas.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    onSeek(ratio * duration);
  };

  if (isRecording) {
    return (
      <section className="rounded-2xl border border-rose-500/35 bg-obsidian-900 p-4 shadow-roseGlow">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-rose-500" />
            <span className="text-xs font-semibold text-rose-300">
              스피커 음성 수음 중...
            </span>
          </div>
          <span className="font-mono text-base font-bold tabular-nums text-white">
            {formatTime(recordingElapsed)}
          </span>
        </div>

        <canvas
          ref={liveCanvasRef}
          className="h-24 w-full rounded-xl bg-obsidian-950/90 px-2"
        />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span className="inline-flex items-center gap-1 text-emerald-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            {micMode === 'voice'
              ? '노이즈 억제 · 에코 제거 · 자동 게인 활성'
              : '스피커 원음 수음 (에코 제거 OFF · 자음 보존)'}
          </span>
          <span>5~15초 대사 권장 · 정지 버튼으로 종료</span>
        </div>
      </section>
    );
  }

  if (!hasAudio) {
    return (
      <section className="rounded-2xl border border-slate-800/90 bg-obsidian-900 p-5 text-center">
        <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/10 text-emerald-400 ring-1 ring-emerald-500/25">
          <Mic className="h-6 w-6" />
        </div>
        <h2 className="text-sm font-semibold text-white">
          TV·모니터 스피커 가까이 대고 녹음하세요
        </h2>
        <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
          하단 중앙의 <strong className="text-emerald-300">녹음 버튼</strong>을 눌러 5~10초만
          녹음하거나, 보유한 오디오 파일을 불러와 느리게 구간 반복하고 AI로 분석할 수 있습니다.
        </p>
        <div className="mt-4 rounded-xl border border-slate-800/90 bg-obsidian-850/70 p-2.5 text-left">
          <div className="mb-1.5 flex items-center justify-between text-[11px]">
            <span className="font-semibold text-slate-300">마이크 수음 모드</span>
            <span className="text-slate-400">
              {micMode === 'speaker' ? 'TV·스피커 녹음 권장' : '시끄러운 주변 소음 억제'}
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => onMicModeChange?.('speaker')}
              className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                micMode === 'speaker'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/45'
                  : 'bg-obsidian-900 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
              }`}
            >
              스피커 원음 (추천)
            </button>
            <button
              type="button"
              onClick={() => onMicModeChange?.('voice')}
              className={`rounded-lg px-2.5 py-2 text-xs font-semibold transition ${
                micMode === 'voice'
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/45'
                  : 'bg-obsidian-900 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
              }`}
            >
              잡음·에코 억제
            </button>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center justify-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-obsidian-850 px-2.5 py-1 text-[11px] text-emerald-300 ring-1 ring-emerald-500/20">
            <ShieldCheck className="h-3 w-3" /> RMS 음량 자동 보정
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-obsidian-850 px-2.5 py-1 text-[11px] text-slate-300 ring-1 ring-slate-800">
            <Repeat className="h-3 w-3 text-emerald-400" /> A-B 무한 반복
          </span>
          <span className="inline-flex items-center gap-1 rounded-full bg-obsidian-850 px-2.5 py-1 text-[11px] text-slate-300 ring-1 ring-slate-800">
            <Sparkles className="h-3 w-3 text-emerald-400" /> 최대 300% 출력 증폭
          </span>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-obsidian-900 p-4">
      {/* Top audio metadata & voice clarity toggle */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Volume2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span className="truncate text-xs font-medium text-slate-200">{audioLabel}</span>
        </div>

        <button
          type="button"
          disabled={!hasFilteredAudio}
          onClick={onToggleVoiceFilter}
          className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition ${
            voiceFilterEnabled && hasFilteredAudio
              ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40'
              : 'bg-obsidian-850 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
          }`}
          title="저음 잡음 제거 및 사람 목소리 대역 강조 필터"
        >
          <Filter className="h-3 w-3" />
          음성 선명 필터 {voiceFilterEnabled && hasFilteredAudio ? 'ON' : 'OFF'}
        </button>
      </div>

      {/* Interactive Speech Waveform */}
      <div className="relative overflow-hidden rounded-xl bg-obsidian-950/90 ring-1 ring-slate-800/80">
        <canvas
          ref={waveCanvasRef}
          onPointerDown={(e) => {
            draggingSeekRef.current = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            handleWaveformPointer(e.clientX);
          }}
          onPointerMove={(e) => {
            if (draggingSeekRef.current) {
              handleWaveformPointer(e.clientX);
            }
          }}
          onPointerUp={() => {
            draggingSeekRef.current = false;
          }}
          onPointerCancel={() => {
            draggingSeekRef.current = false;
          }}
          className="h-24 w-full cursor-pointer touch-none"
        />
      </div>

      {/* Seek Slider + Timestamps */}
      <div className="mt-2.5">
        <input
          type="range"
          min={0}
          max={Math.max(0.1, duration)}
          step={0.02}
          value={Math.min(currentTime, duration || 0)}
          onChange={(e) => onSeek(Number(e.target.value))}
          aria-label="재생 위치 조절"
          className="echo-slider"
        />
        <div className="mt-0.5 flex items-center justify-between font-mono text-xs tabular-nums">
          <span className="text-emerald-300 font-semibold">{formatTime(currentTime)}</span>
          <span className="text-[11px] text-slate-400">
            {loopEnabled
              ? `반복 ${formatTime(loopStart)} ~ ${formatTime(loopEnd)}`
              : '파형을 터치해 원하는 음절로 이동'}
          </span>
          <span className="text-slate-300">{formatTime(duration)}</span>
        </div>
      </div>

      {/* Primary Play & Speed Controls */}
      <div className="mt-3 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onTogglePlay}
          className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-emerald-500 px-4 text-xs font-bold text-slate-950 shadow-emeraldGlow transition active:scale-95 hover:bg-emerald-400"
        >
          {isPlaying ? <Pause className="h-4 w-4 fill-current" /> : <Play className="h-4 w-4 fill-current" />}
          {isPlaying ? '일시정지' : '재생'}
        </button>

        <div className="flex items-center gap-1 rounded-xl bg-obsidian-850 p-1 ring-1 ring-slate-800">
          {SPEED_OPTIONS.map((rate) => {
            const active = Math.abs(playbackRate - rate) < 0.01;
            return (
              <button
                key={rate}
                type="button"
                onClick={() => onSpeedChange(rate)}
                className={`rounded-lg px-2.5 py-1.5 font-mono text-xs font-semibold transition ${
                  active
                    ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {rate === 1 ? '1.0x' : `${rate}x`}
              </button>
            );
          })}
        </div>
      </div>

      {/* Output Volume Boost (100% ~ 300%) */}
      <div className="mt-3 rounded-xl border border-slate-800/90 bg-obsidian-850/70 px-3 py-2.5">
        <div className="mb-1.5 flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
            <Volume2 className="h-3.5 w-3.5 text-emerald-400" />
            출력 볼륨 증폭
            <span className="font-mono text-emerald-300">{Math.round(playbackGain * 100)}%</span>
          </span>
          <div className="flex items-center gap-1">
            {GAIN_PRESETS.map((preset) => {
              const active = Math.abs(playbackGain - preset) < 0.05;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => onPlaybackGainChange?.(preset)}
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold transition ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                      : 'bg-obsidian-900 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {Math.round(preset * 100)}%
                </button>
              );
            })}
          </div>
        </div>
        <input
          type="range"
          min={1.0}
          max={3.0}
          step={0.1}
          value={playbackGain}
          onChange={(e) => onPlaybackGainChange?.(Number(e.target.value))}
          aria-label="출력 볼륨 증폭 비율"
          className="echo-slider"
        />
        <p className="mt-0.5 text-[10px] text-slate-400">
          리미터 보호 하에 작은 녹음도 최대 3배까지 증폭합니다. (iOS에서 수화기로 작게 나면 새로고침 또는 무음모드 확인)
        </p>
      </div>

      {/* A-B Loop Range Sliders */}
      <div className="mt-3 rounded-xl border border-slate-800/90 bg-obsidian-850/70 p-3">
        <div className="mb-2 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onToggleLoop}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition ${
              loopEnabled
                ? 'bg-amber-400/15 text-amber-300 ring-1 ring-amber-400/40'
                : 'bg-obsidian-900 text-slate-300 ring-1 ring-slate-700 hover:text-white'
            }`}
          >
            <Repeat className="h-3.5 w-3.5" />
            A-B 무한 반복 {loopEnabled ? 'ON' : 'OFF'}
          </button>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">음높이 유지</span>
            <button
              type="button"
              onClick={onResetLoop}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-400 hover:bg-obsidian-800 hover:text-slate-200"
            >
              <RotateCcw className="h-3 w-3" />
              전체
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-1.5">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSetLoopAToCurrent}
              className="w-16 shrink-0 rounded-md bg-obsidian-900 px-1.5 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/10"
              title="현재 재생 위치를 A 시작점으로 지정"
            >
              A {formatTime(loopStart)}
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, duration)}
              step={0.05}
              value={loopStart}
              onChange={(e) => onLoopStartChange(Number(e.target.value))}
              aria-label="구간 반복 A 시작점"
              className="echo-slider echo-slider-amber"
            />
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onSetLoopBToCurrent}
              className="w-16 shrink-0 rounded-md bg-obsidian-900 px-1.5 py-1 text-[11px] font-semibold text-amber-300 ring-1 ring-amber-500/30 hover:bg-amber-500/10"
              title="현재 재생 위치를 B 끝점으로 지정"
            >
              B {formatTime(loopEnd)}
            </button>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, duration)}
              step={0.05}
              value={loopEnd}
              onChange={(e) => onLoopEndChange(Number(e.target.value))}
              aria-label="구간 반복 B 끝점"
              className="echo-slider echo-slider-amber"
            />
          </div>
        </div>
      </div>
    </section>
  );
}
