import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  RefreshCw,
  ShieldAlert,
  X,
} from 'lucide-react';
import { fetchAvailableFlashModels, PRESET_MODELS } from '../utils/geminiApi';

export default function SettingsModal({
  isOpen,
  settings,
  promptReason,
  onSave,
  onClose,
}) {
  const [apiKey, setApiKey] = useState(settings.apiKey || '');
  const [language, setLanguage] = useState(settings.language || 'auto');
  const [model, setModel] = useState(settings.model || 'gemini-flash-latest');
  const [autoAnalyze, setAutoAnalyze] = useState(settings.autoAnalyze ?? true);
  const [voiceFilter, setVoiceFilter] = useState(settings.voiceFilter ?? true);
  const [micMode, setMicMode] = useState(settings.micMode || 'speaker');
  const [showKey, setShowKey] = useState(false);

  const [checkingModels, setCheckingModels] = useState(false);
  const [discoveredModels, setDiscoveredModels] = useState([]);
  const [modelStatus, setModelStatus] = useState('');

  useEffect(() => {
    if (isOpen) {
      setApiKey(settings.apiKey || '');
      setLanguage(settings.language || 'auto');
      setModel(settings.model || 'gemini-flash-latest');
      setAutoAnalyze(settings.autoAnalyze ?? true);
      setVoiceFilter(settings.voiceFilter ?? true);
      setMicMode(settings.micMode || 'speaker');
      setModelStatus('');
    }
  }, [isOpen, settings]);

  if (!isOpen) return null;

  const modelChoices = [
    ...PRESET_MODELS,
    ...discoveredModels.filter((dm) => !PRESET_MODELS.some((pm) => pm.id === dm.id)),
  ];

  const handleCheckModels = async () => {
    setCheckingModels(true);
    setModelStatus('');
    try {
      const list = await fetchAvailableFlashModels(apiKey);
      setDiscoveredModels(list);
      setModelStatus(`연결 확인 완료 (${list.length}개 모델 사용 가능)`);
    } catch (err) {
      setModelStatus(err.message || '모델 목록 조회에 실패했습니다.');
    } finally {
      setCheckingModels(false);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onSave({
      apiKey: apiKey.trim(),
      language,
      model: model.trim() || 'gemini-flash-latest',
      autoAnalyze,
      voiceFilter,
      micMode,
      playbackGain: settings.playbackGain ?? 1.0,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm sm:items-center sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="flex max-h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl border border-slate-800 bg-obsidian-900 shadow-2xl sm:rounded-3xl">
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800/80 px-5 py-4">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-emerald-400" />
            <h2 id="settings-modal-title" className="text-base font-bold text-white">
              EchoLoop-Mic 설정
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="설정 닫기"
            className="rounded-xl p-1.5 text-slate-400 hover:bg-obsidian-850 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-3.5 overflow-y-auto px-5 py-4">
            {(!settings.apiKey || promptReason) && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-200">
                {promptReason ||
                  'AI 음절·연음 분석을 사용하려면 Gemini API Key를 입력해주세요. 키 없이도 녹음·음성 필터·구간 반복 재생은 바로 사용 가능합니다.'}
              </div>
            )}
          {/* API Key */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="gemini-key-input" className="text-xs font-semibold text-slate-200">
                Gemini API Key
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:underline"
              >
                무료 키 발급받기 <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <div className="relative">
              <input
                id="gemini-key-input"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="AIzaSy..."
                autoComplete="off"
                className="w-full rounded-xl border border-slate-700 bg-obsidian-950 px-3.5 py-2.5 pr-10 text-sm text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setShowKey((v) => !v)}
                aria-label={showKey ? '키 숨기기' : '키 보기'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Language Selection */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-200">
              분석 대상 언어
            </span>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'auto', label: '자동 감지' },
                { id: 'en', label: '영어 (EN)' },
                { id: 'ja', label: '일본어 (JA)' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLanguage(opt.id)}
                  className={`rounded-xl py-2 text-xs font-semibold transition ${
                    language === opt.id
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/45'
                      : 'bg-obsidian-950 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Model Selection + Verify */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="gemini-model-select" className="text-xs font-semibold text-slate-200">
                Gemini 모델
              </label>
              <button
                type="button"
                disabled={checkingModels || !apiKey.trim()}
                onClick={handleCheckModels}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-400 hover:underline disabled:opacity-40"
              >
                {checkingModels ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <RefreshCw className="h-3 w-3" />
                )}
                키 연결 및 모델 조회
              </button>
            </div>
            <select
              id="gemini-model-select"
              value={modelChoices.some((m) => m.id === model) ? model : '__custom__'}
              onChange={(e) => {
                if (e.target.value !== '__custom__') setModel(e.target.value);
              }}
              className="w-full rounded-xl border border-slate-700 bg-obsidian-950 px-3 py-2.5 text-xs text-white focus:border-emerald-500 focus:outline-none"
            >
              {modelChoices.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label} ({m.id})
                </option>
              ))}
              <option value="__custom__">직접 입력 ({model})</option>
            </select>
            <input
              type="text"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              placeholder="예: gemini-flash-latest"
              className="mt-1.5 w-full rounded-xl border border-slate-800 bg-obsidian-950/70 px-3 py-2 font-mono text-xs text-slate-300 focus:border-emerald-500 focus:outline-none"
            />
            {modelStatus && (
              <p className="mt-1.5 flex items-center gap-1 text-[11px] text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                {modelStatus}
              </p>
            )}
          </div>

          {/* Mic Recording Mode */}
          <div>
            <span className="mb-1.5 block text-xs font-semibold text-slate-200">
              마이크 수음 모드
            </span>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMicMode('speaker')}
                className={`rounded-xl px-3 py-2 text-left transition ${
                  micMode === 'speaker'
                    ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/45'
                    : 'bg-obsidian-950 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                }`}
              >
                <span className="block text-xs font-semibold">스피커 원음 (권장)</span>
                <span className="mt-0.5 block text-[10px] opacity-80">
                  에코·잡음 제거 OFF, 대사 손실 최소화
                </span>
              </button>
              <button
                type="button"
                onClick={() => setMicMode('voice')}
                className={`rounded-xl px-3 py-2 text-left transition ${
                  micMode === 'voice'
                    ? 'bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-500/45'
                    : 'bg-obsidian-950 text-slate-400 ring-1 ring-slate-800 hover:text-slate-200'
                }`}
              >
                <span className="block text-xs font-semibold">잡음·에코 억제</span>
                <span className="mt-0.5 block text-[10px] opacity-80">
                  주변 소음이 매우 큰 환경용
                </span>
              </button>
            </div>
          </div>

          {/* Toggles */}
          <div className="space-y-2 rounded-xl border border-slate-800 bg-obsidian-950/70 p-3">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <div>
                <span className="block text-xs font-semibold text-slate-200">
                  녹음/업로드 후 자동 AI 분석
                </span>
                <span className="text-[11px] text-slate-400">
                  API 키가 설정된 경우 정지 즉시 분석 시작
                </span>
              </div>
              <input
                type="checkbox"
                checked={autoAnalyze}
                onChange={(e) => setAutoAnalyze(e.target.checked)}
                className="h-4 w-4 accent-emerald-500"
              />
            </label>

            <div className="border-t border-slate-800/80 pt-2">
              <label className="flex cursor-pointer items-center justify-between gap-3">
                <div>
                  <span className="block text-xs font-semibold text-slate-200">
                    음성 선명 필터 기본 활성화
                  </span>
                  <span className="text-[11px] text-slate-400">
                    저음 잡음 컷 + 자음 명료도 보정 필터 자동 적용
                  </span>
                </div>
                <input
                  type="checkbox"
                  checked={voiceFilter}
                  onChange={(e) => setVoiceFilter(e.target.checked)}
                  className="h-4 w-4 accent-emerald-500"
                />
              </label>
            </div>
          </div>

          {/* Privacy & Cost Info */}
          <div className="flex items-start gap-2 rounded-xl bg-obsidian-950/90 p-3 text-[11px] leading-relaxed text-slate-400 ring-1 ring-slate-800">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
            <div>
              <p>
                API Key는 사용자 브라우저의 <code className="text-slate-300">localStorage</code>
                에만 저장되며 외부 서버를 거치지 않고 Google Gemini API로 직접 요청됩니다.
              </p>
              <p className="mt-1">
                Google AI Studio 무료 티어는 무료이지만, 유료 결제 계정이 연결되어 있거나 무료
                할당량을 초과할 경우 API 요금이 청구될 수 있습니다.
              </p>
            </div>
            </div>
          </div>

          {/* Sticky Footer Actions */}
          <div className="flex shrink-0 gap-2 border-t border-slate-800/80 bg-obsidian-900/95 px-5 py-3.5 pb-safe">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl bg-obsidian-850 py-2.5 text-xs font-semibold text-slate-300 ring-1 ring-slate-700 hover:text-white"
            >
              닫기
            </button>
            <button
              type="submit"
              className="flex-[1.4] rounded-xl bg-emerald-500 py-2.5 text-xs font-bold text-slate-950 shadow-emeraldGlow hover:bg-emerald-400"
            >
              설정 저장
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
