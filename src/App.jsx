import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import AnalysisCard from './components/AnalysisCard';
import Header from './components/Header';
import HistoryTab from './components/HistoryTab';
import SettingsModal from './components/SettingsModal';
import ThumbDock from './components/ThumbDock';
import WaveformPlayer from './components/WaveformPlayer';
import {
  createSpeechClarityWavBlob,
  decodeAudioBlob,
  extractWaveformPeaks,
  getSupportedRecordingMimeType,
  prepareAudioPayloadForGemini,
} from './utils/audioProcessing';
import { analyzeAudioWithGemini } from './utils/geminiApi';
import {
  clearHistory,
  loadHistory,
  loadSettings,
  prependHistoryItem,
  removeHistoryItem,
  saveSettings,
} from './utils/storage';

function applyPreservesPitch(audioEl) {
  if (!audioEl) return;
  try {
    audioEl.preservesPitch = true;
    audioEl.mozPreservesPitch = true;
    audioEl.webkitPreservesPitch = true;
  } catch {
    // Ignore on browsers without pitch control property
  }
}

export default function App() {
  const [settings, setSettings] = useState(() => loadSettings());
  const [history, setHistory] = useState(() => loadHistory());
  const [activeTab, setActiveTab] = useState('studio');

  // Auto-open API key modal on first launch if no API key is stored
  const [isSettingsOpen, setIsSettingsOpen] = useState(() => !loadSettings().apiKey);
  const [settingsPromptReason, setSettingsPromptReason] = useState('');

  // Recording state
  const [isRecording, setIsRecording] = useState(false);
  const [recordingElapsed, setRecordingElapsed] = useState(0);
  const [analyserNode, setAnalyserNode] = useState(null);
  const [micError, setMicError] = useState('');

  // Loaded audio asset state
  const [audioLabel, setAudioLabel] = useState('');
  const [rawAudioUrl, setRawAudioUrl] = useState('');
  const [filteredAudioUrl, setFilteredAudioUrl] = useState('');
  const [waveformPeaks, setWaveformPeaks] = useState([]);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [playbackGain, setPlaybackGain] = useState(() => loadSettings().playbackGain);
  const [voiceFilterEnabled, setVoiceFilterEnabled] = useState(
    () => loadSettings().voiceFilter
  );

  // A-B loop state
  const [loopEnabled, setLoopEnabled] = useState(false);
  const [loopStart, setLoopStart] = useState(0);
  const [loopEnd, setLoopEnd] = useState(0);

  // Gemini analysis state
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState(null);
  const [analysisError, setAnalysisError] = useState('');
  const [toastMessage, setToastMessage] = useState('');

  // Refs for audio engine & recording cleanup
  const audioRef = useRef(null);
  const rawBlobRef = useRef(null);
  const decodedBufferRef = useRef(null);
  const rawUrlRef = useRef('');
  const filteredUrlRef = useRef('');

  const mediaRecorderRef = useRef(null);
  const mediaStreamRef = useRef(null);
  const recAudioCtxRef = useRef(null);
  const recTimerRef = useRef(null);
  const recChunksRef = useRef([]);

  const playbackAudioCtxRef = useRef(null);
  const playbackGainNodeRef = useRef(null);
  const playbackGainRef = useRef(playbackGain);

  const loopEnabledRef = useRef(loopEnabled);
  const loopStartRef = useRef(loopStart);
  const loopEndRef = useRef(loopEnd);
  const durationRef = useRef(duration);
  const settingsRef = useRef(settings);

  useEffect(() => {
    loopEnabledRef.current = loopEnabled;
  }, [loopEnabled]);
  useEffect(() => {
    loopStartRef.current = loopStart;
  }, [loopStart]);
  useEffect(() => {
    loopEndRef.current = loopEnd;
  }, [loopEnd]);
  useEffect(() => {
    durationRef.current = duration;
  }, [duration]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);
  useEffect(() => {
    playbackGainRef.current = playbackGain;
    if (playbackGainNodeRef.current) {
      playbackGainNodeRef.current.gain.value = playbackGain;
    }
  }, [playbackGain]);

  const showToast = useCallback((msg) => {
    setToastMessage(msg);
  }, []);

  useEffect(() => {
    if (!toastMessage) return undefined;
    const t = setTimeout(() => setToastMessage(''), 2600);
    return () => clearTimeout(t);
  }, [toastMessage]);

  const revokeAudioUrls = useCallback(() => {
    if (rawUrlRef.current) {
      URL.revokeObjectURL(rawUrlRef.current);
      rawUrlRef.current = '';
    }
    if (filteredUrlRef.current) {
      URL.revokeObjectURL(filteredUrlRef.current);
      filteredUrlRef.current = '';
    }
  }, []);

  const cleanupRecordingResources = useCallback(() => {
    if (recTimerRef.current) {
      clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((track) => track.stop());
      mediaStreamRef.current = null;
    }
    if (recAudioCtxRef.current) {
      recAudioCtxRef.current.close().catch(() => {});
      recAudioCtxRef.current = null;
    }
    setAnalyserNode(null);
  }, []);

  useEffect(() => {
    return () => {
      cleanupRecordingResources();
      revokeAudioUrls();
      if (playbackAudioCtxRef.current) {
        playbackAudioCtxRef.current.close().catch(() => {});
        playbackAudioCtxRef.current = null;
      }
    };
  }, [cleanupRecordingResources, revokeAudioUrls]);

  const ensurePlaybackAudioGraph = useCallback(async () => {
    const audio = audioRef.current;
    if (!audio) return;
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;

    try {
      if (!playbackAudioCtxRef.current) {
        const ctx = new Ctx();
        playbackAudioCtxRef.current = ctx;
        const source = ctx.createMediaElementSource(audio);
        const gainNode = ctx.createGain();
        gainNode.gain.value = playbackGainRef.current;

        // Safety limiter protects speakers when boosting quiet recordings up to 300%
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -2;
        limiter.knee.value = 0;
        limiter.ratio.value = 20;
        limiter.attack.value = 0.001;
        limiter.release.value = 0.05;

        source.connect(gainNode);
        gainNode.connect(limiter);
        limiter.connect(ctx.destination);

        playbackGainNodeRef.current = gainNode;
      }
      if (playbackAudioCtxRef.current.state === 'suspended') {
        await playbackAudioCtxRef.current.resume();
      }
    } catch {
      // Fallback cleanly to native <audio> output if Web Audio graph is restricted
    }
  }, []);

  const activeAudioUrl =
    voiceFilterEnabled && filteredAudioUrl ? filteredAudioUrl : rawAudioUrl;

  const isSegmentNarrowed =
    duration > 0.5 && (loopStart > 0.15 || loopEnd < duration - 0.15);

  // Sync <audio> src seamlessly when activeAudioUrl changes (e.g. voice filter toggle)
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !activeAudioUrl) return;

    const prevTime = audio.currentTime || 0;
    const wasPlaying = !audio.paused;

    audio.src = activeAudioUrl;
    audio.playbackRate = playbackRate;
    applyPreservesPitch(audio);

    const handleLoaded = () => {
      applyPreservesPitch(audio);
      audio.playbackRate = playbackRate;
      if (prevTime > 0 && prevTime < (audio.duration || durationRef.current)) {
        audio.currentTime = prevTime;
      }
      if (!durationRef.current && Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
        setLoopEnd(audio.duration);
      }
      if (wasPlaying) {
        audio.play().catch(() => setIsPlaying(false));
      }
    };

    audio.addEventListener('loadedmetadata', handleLoaded, { once: true });
    return () => {
      audio.removeEventListener('loadedmetadata', handleLoaded);
    };
  }, [activeAudioUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  // Enforce playbackRate & preservesPitch whenever rate changes
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.playbackRate = playbackRate;
    applyPreservesPitch(audio);
  }, [playbackRate]);

  // High-precision 60fps loop polling for tight A-B repeating
  useEffect(() => {
    if (!isPlaying) return undefined;
    let rafId = 0;

    const tick = () => {
      const audio = audioRef.current;
      if (audio && !audio.paused) {
        const t = audio.currentTime;
        if (
          loopEnabledRef.current &&
          loopEndRef.current > loopStartRef.current + 0.15 &&
          t >= loopEndRef.current - 0.025
        ) {
          audio.currentTime = loopStartRef.current;
          setCurrentTime(loopStartRef.current);
        } else {
          setCurrentTime(t);
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const runAnalysis = useCallback(
    async ({ bufferOverride, blobOverride, startSec, endSec } = {}) => {
      const currentSettings = settingsRef.current;
      if (!currentSettings.apiKey) {
        setSettingsPromptReason(
          'AI 음절·연음 분석을 실행하려면 Gemini API Key를 먼저 입력해 주세요.'
        );
        setIsSettingsOpen(true);
        return;
      }

      const targetBlob = blobOverride || rawBlobRef.current;
      const targetBuffer = bufferOverride !== undefined ? bufferOverride : decodedBufferRef.current;
      if (!targetBlob && !targetBuffer) return;

      setIsAnalyzing(true);
      setAnalysisError('');

      try {
        const useStart =
          typeof startSec === 'number'
            ? startSec
            : loopEnabledRef.current || isSegmentNarrowed
            ? loopStartRef.current
            : 0;
        const useEnd =
          typeof endSec === 'number'
            ? endSec
            : loopEnabledRef.current || isSegmentNarrowed
            ? loopEndRef.current
            : null;

        const payload = await prepareAudioPayloadForGemini({
          audioBuffer: targetBuffer,
          fallbackBlob: targetBlob,
          startSec: useStart,
          endSec: useEnd,
        });

        if (payload.sizeBytes > 18 * 1024 * 1024) {
          throw new Error(
            '오디오 용량이 너무 큽니다. A-B 구간 반복 슬라이더로 짧은 대사 구간(5~30초)을 지정해 분석해주세요.'
          );
        }

        const result = await analyzeAudioWithGemini({
          apiKey: currentSettings.apiKey,
          model: currentSettings.model,
          language: currentSettings.language,
          base64Audio: payload.base64,
          mimeType: payload.mimeType,
        });

        setAnalysis(result);

        const entry = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          createdAt: new Date().toISOString(),
          duration: targetBuffer?.duration || durationRef.current || 0,
          ...result,
        };
        const updatedHistory = prependHistoryItem(entry);
        setHistory(updatedHistory);
      } catch (err) {
        setAnalysisError(err?.message || 'AI 분석 중 오류가 발생했습니다.');
      } finally {
        setIsAnalyzing(false);
      }
    },
    [isSegmentNarrowed]
  );

  const loadAudioAsset = useCallback(
    async (blob, label, { triggerAutoAnalyze = false } = {}) => {
      const audio = audioRef.current;
      if (audio) {
        audio.pause();
        audio.currentTime = 0;
      }
      setIsPlaying(false);
      setCurrentTime(0);
      setMicError('');
      setAnalysis(null);
      setAnalysisError('');
      revokeAudioUrls();

      rawBlobRef.current = blob;
      decodedBufferRef.current = null;
      const newRawUrl = URL.createObjectURL(blob);
      rawUrlRef.current = newRawUrl;
      setRawAudioUrl(newRawUrl);
      setFilteredAudioUrl('');
      setAudioLabel(label);
      setLoopEnabled(false);
      setLoopStart(0);

      let decoded = null;
      try {
        decoded = await decodeAudioBlob(blob);
        decodedBufferRef.current = decoded;
        const dur = decoded.duration;
        setDuration(dur);
        setLoopEnd(dur);
        setWaveformPeaks(extractWaveformPeaks(decoded, 110));

        // Pre-render speech-clarity filtered WAV for crisp noise-reduced playback
        try {
          const filteredBlob = await createSpeechClarityWavBlob(decoded);
          const newFilteredUrl = URL.createObjectURL(filteredBlob);
          filteredUrlRef.current = newFilteredUrl;
          setFilteredAudioUrl(newFilteredUrl);
        } catch {
          setFilteredAudioUrl('');
        }
      } catch {
        // Fallback when browser <audio> can play format natively without decodeAudioData
        setWaveformPeaks(new Array(96).fill(0.22));
        setDuration(0);
        setLoopEnd(0);
      }

      if (triggerAutoAnalyze && settingsRef.current.autoAnalyze && settingsRef.current.apiKey) {
        await runAnalysis({
          bufferOverride: decoded,
          blobOverride: blob,
          startSec: 0,
          endSec: decoded?.duration ?? null,
        });
      }
    },
    [revokeAudioUrls, runAnalysis]
  );

  const stopRecording = useCallback(() => {
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        cleanupRecordingResources();
        setIsRecording(false);
      }
    } else {
      cleanupRecordingResources();
      setIsRecording(false);
    }
  }, [cleanupRecordingResources]);

  const startRecording = useCallback(async () => {
    setMicError('');
    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof window.MediaRecorder === 'undefined'
    ) {
      setMicError(
        '현재 브라우저에서는 마이크 녹음을 지원하지 않습니다. HTTPS 환경이나 최신 모바일 브라우저를 사용하거나 오디오 파일을 불러와 주세요.'
      );
      return;
    }

    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setIsPlaying(false);
    }

    let stream;
    const useWebRtcFilter = settingsRef.current.micMode === 'voice';
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          noiseSuppression: useWebRtcFilter,
          echoCancellation: useWebRtcFilter,
          autoGainControl: useWebRtcFilter,
        },
      });
    } catch (err) {
      if (err?.name === 'OverconstrainedError') {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (fallbackErr) {
          setMicError(
            fallbackErr?.name === 'NotAllowedError'
              ? '마이크 권한이 거부되었습니다. 브라우저 주소창 옆 권한 설정에서 마이크를 허용해주세요.'
              : '마이크에 접근할 수 없습니다. 장치 연결 상태를 확인해주세요.'
          );
          return;
        }
      } else {
        setMicError(
          err?.name === 'NotAllowedError'
            ? '마이크 권한이 거부되었습니다. 브라우저 권한 설정에서 마이크를 허용해주세요.'
            : err?.name === 'NotFoundError'
            ? '사용 가능한 마이크 장치를 찾을 수 없습니다.'
            : '마이크를 시작할 수 없습니다. 권한과 HTTPS 연결을 확인해주세요.'
        );
        return;
      }
    }

    mediaStreamRef.current = stream;
    recChunksRef.current = [];

    // Setup Web Audio AnalyserNode for live recording waveform visualization
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        const audioCtx = new Ctx();
        recAudioCtxRef.current = audioCtx;
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;
        source.connect(analyser);
        setAnalyserNode(analyser);
      }
    } catch {
      // Visualizer is optional; recording continues even if AnalyserNode fails
    }

    const mimeType = getSupportedRecordingMimeType();
    let recorder;
    try {
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
    } catch {
      recorder = new MediaRecorder(stream);
    }
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) {
        recChunksRef.current.push(event.data);
      }
    };

    recorder.onstop = () => {
      const finalMime = recorder.mimeType || mimeType || 'audio/webm';
      const blob = new Blob(recChunksRef.current, { type: finalMime });
      cleanupRecordingResources();
      setIsRecording(false);

      if (blob.size > 0) {
        const timeTag = new Date().toLocaleTimeString('ko-KR', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
        });
        loadAudioAsset(blob, `마이크 녹음 (${timeTag})`, { triggerAutoAnalyze: true });
      }
    };

    recorder.onerror = () => {
      cleanupRecordingResources();
      setIsRecording(false);
      setMicError('녹음 중 오류가 발생했습니다. 다시 시도해주세요.');
    };

    const startedAt = Date.now();
    setRecordingElapsed(0);
    setIsRecording(true);
    setActiveTab('studio');
    recorder.start();

    recTimerRef.current = setInterval(() => {
      setRecordingElapsed((Date.now() - startedAt) / 1000);
    }, 100);
  }, [cleanupRecordingResources, loadAudioAsset]);

  const handleToggleRecord = () => {
    if (isRecording) {
      stopRecording();
    } else {
      startRecording();
    }
  };

  const handleFileSelected = (file) => {
    setActiveTab('studio');
    loadAudioAsset(file, file.name, { triggerAutoAnalyze: true });
  };

  const handleTogglePlay = async () => {
    const audio = audioRef.current;
    if (!audio || !activeAudioUrl) return;
    if (audio.paused) {
      if (loopEnabled && (audio.currentTime < loopStart || audio.currentTime >= loopEnd - 0.05)) {
        audio.currentTime = loopStart;
        setCurrentTime(loopStart);
      }
      await ensurePlaybackAudioGraph();
      applyPreservesPitch(audio);
      audio.playbackRate = playbackRate;
      audio
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => setIsPlaying(false));
    } else {
      audio.pause();
      setIsPlaying(false);
    }
  };

  const handlePlaybackGainChange = (nextGain) => {
    const clamped = Math.max(1.0, Math.min(3.0, Math.round(nextGain * 10) / 10));
    setPlaybackGain(clamped);
    const nextSettings = { ...settingsRef.current, playbackGain: clamped };
    setSettings(nextSettings);
    saveSettings(nextSettings);
  };

  const handleMicModeChange = (nextMode) => {
    const nextSettings = { ...settingsRef.current, micMode: nextMode };
    setSettings(nextSettings);
    saveSettings(nextSettings);
  };

  const handleSeek = (time) => {
    const audio = audioRef.current;
    const clamped = Math.max(0, Math.min(duration || 0, time));
    setCurrentTime(clamped);
    if (audio) {
      audio.currentTime = clamped;
    }
  };

  const handleLoopStartChange = (val) => {
    const minGap = Math.min(0.2, duration * 0.1);
    const clamped = Math.max(0, Math.min(val, Math.max(0, loopEnd - minGap)));
    setLoopStart(clamped);
    if (!loopEnabled) setLoopEnabled(true);
  };

  const handleLoopEndChange = (val) => {
    const minGap = Math.min(0.2, duration * 0.1);
    const clamped = Math.min(duration, Math.max(val, Math.min(duration, loopStart + minGap)));
    setLoopEnd(clamped);
    if (!loopEnabled) setLoopEnabled(true);
  };

  const handleResetLoop = () => {
    setLoopStart(0);
    setLoopEnd(duration);
    setLoopEnabled(false);
  };

  const handleSetLoopAToCurrent = () => {
    handleLoopStartChange(currentTime);
    showToast('현재 위치가 A 시작점으로 설정되었습니다.');
  };

  const handleSetLoopBToCurrent = () => {
    handleLoopEndChange(currentTime);
    showToast('현재 위치가 B 끝점으로 설정되었습니다.');
  };

  const handleLanguageQuickChange = (nextLang) => {
    const next = { ...settings, language: nextLang };
    setSettings(next);
    saveSettings(next);
  };

  const handleSaveSettings = (nextSettings) => {
    setSettings(nextSettings);
    saveSettings(nextSettings);
    setVoiceFilterEnabled(nextSettings.voiceFilter);
    setSettingsPromptReason('');
    setIsSettingsOpen(false);
    showToast('설정이 저장되었습니다.');
  };

  const handleDeleteHistory = (id) => {
    setHistory(removeHistoryItem(id));
  };

  const handleClearHistory = () => {
    setHistory(clearHistory());
    showToast('학습 기록을 모두 비웠습니다.');
  };

  const handleSelectHistoryForReview = (item) => {
    setAnalysis(item);
    setAnalysisError('');
    setActiveTab('studio');
    showToast('스튜디오 카드에 기록을 불러왔습니다.');
  };

  return (
    <div className="min-h-dvh bg-obsidian-950 text-slate-100">
      {/* Hidden native audio element supporting reliable preservesPitch = true */}
      <audio
        ref={audioRef}
        playsInline
        preload="auto"
        onPlay={() => setIsPlaying(true)}
        onPause={() => setIsPlaying(false)}
        onEnded={() => {
          const audio = audioRef.current;
          if (loopEnabledRef.current && audio && durationRef.current > 0.2) {
            audio.currentTime = loopStartRef.current;
            setCurrentTime(loopStartRef.current);
            audio.play().catch(() => setIsPlaying(false));
          } else {
            setIsPlaying(false);
          }
        }}
      />

      <Header
        language={settings.language}
        onLanguageChange={handleLanguageQuickChange}
        hasApiKey={Boolean(settings.apiKey)}
        onOpenSettings={() => {
          setSettingsPromptReason('');
          setIsSettingsOpen(true);
        }}
      />

      {/* Toast Notification */}
      {toastMessage && (
        <div className="pointer-events-none fixed inset-x-0 top-16 z-40 flex justify-center px-4">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-obsidian-900/95 px-3.5 py-1.5 text-xs font-medium text-emerald-200 shadow-lg backdrop-blur">
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
            {toastMessage}
          </div>
        </div>
      )}

      <main className="mx-auto max-w-md space-y-3.5 px-4 pb-40 pt-4">
        {micError && (
          <div className="flex items-start gap-2.5 rounded-2xl border border-rose-500/35 bg-rose-500/10 p-3.5 text-xs text-rose-200">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <p className="flex-1 leading-relaxed">{micError}</p>
            <button
              type="button"
              onClick={() => setMicError('')}
              aria-label="오류 닫기"
              className="text-rose-300 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {activeTab === 'studio' ? (
          <>
            <WaveformPlayer
              isRecording={isRecording}
              recordingElapsed={recordingElapsed}
              analyserNode={analyserNode}
              hasAudio={Boolean(rawAudioUrl)}
              audioLabel={audioLabel}
              waveformPeaks={waveformPeaks}
              duration={duration}
              currentTime={currentTime}
              isPlaying={isPlaying}
              playbackRate={playbackRate}
              playbackGain={playbackGain}
              micMode={settings.micMode}
              loopEnabled={loopEnabled}
              loopStart={loopStart}
              loopEnd={loopEnd}
              voiceFilterEnabled={voiceFilterEnabled}
              hasFilteredAudio={Boolean(filteredAudioUrl)}
              onTogglePlay={handleTogglePlay}
              onSeek={handleSeek}
              onSpeedChange={setPlaybackRate}
              onPlaybackGainChange={handlePlaybackGainChange}
              onMicModeChange={handleMicModeChange}
              onToggleLoop={() => setLoopEnabled((v) => !v)}
              onLoopStartChange={handleLoopStartChange}
              onLoopEndChange={handleLoopEndChange}
              onResetLoop={handleResetLoop}
              onToggleVoiceFilter={() => setVoiceFilterEnabled((v) => !v)}
              onSetLoopAToCurrent={handleSetLoopAToCurrent}
              onSetLoopBToCurrent={handleSetLoopBToCurrent}
            />

            <AnalysisCard
              hasAudio={Boolean(rawAudioUrl)}
              isAnalyzing={isAnalyzing}
              analysis={analysis}
              error={analysisError}
              hasApiKey={Boolean(settings.apiKey)}
              model={settings.model}
              isSegmentNarrowed={isSegmentNarrowed}
              loopStart={loopStart}
              loopEnd={loopEnd}
              duration={duration}
              onAnalyze={() => runAnalysis()}
              onOpenSettings={() => {
                setSettingsPromptReason(
                  'AI 음절·연음 분석을 사용하려면 Gemini API Key를 입력해주세요.'
                );
                setIsSettingsOpen(true);
              }}
            />
          </>
        ) : (
          <HistoryTab
            history={history}
            onSelectForReview={handleSelectHistoryForReview}
            onDeleteItem={handleDeleteHistory}
            onClearAll={handleClearHistory}
          />
        )}
      </main>

      <ThumbDock
        activeTab={activeTab}
        historyCount={history.length}
        isRecording={isRecording}
        hasAudio={Boolean(rawAudioUrl)}
        isPlaying={isPlaying}
        loopEnabled={loopEnabled}
        isAnalyzing={isAnalyzing}
        onTabChange={setActiveTab}
        onToggleRecord={handleToggleRecord}
        onFileSelected={handleFileSelected}
        onTogglePlay={handleTogglePlay}
        onToggleLoop={() => setLoopEnabled((v) => !v)}
        onAnalyze={() => runAnalysis()}
      />

      <SettingsModal
        isOpen={isSettingsOpen}
        settings={settings}
        promptReason={settingsPromptReason}
        onSave={handleSaveSettings}
        onClose={() => {
          setSettingsPromptReason('');
          setIsSettingsOpen(false);
        }}
      />
    </div>
  );
}
