import { useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { formatTime } from '../utils/audioProcessing';

function renderHighlightedSyllables(text) {
  if (!text) return '-';
  // Highlight **bold** or [bracketed] stress markers in mint
  const parts = text.split(/(\*\*[^*]+\*\*|\[[^\]]+\])/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**')) {
      return (
        <span key={idx} className="font-extrabold text-emerald-300 underline decoration-emerald-500/50 underline-offset-4">
          {part.slice(2, -2)}
        </span>
      );
    }
    if (part.startsWith('[') && part.endsWith(']')) {
      return (
        <span key={idx} className="font-extrabold text-emerald-300">
          {part}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export default function AnalysisCard({
  hasAudio,
  isAnalyzing,
  analysis,
  error,
  hasApiKey,
  model,
  isSegmentNarrowed,
  loopStart,
  loopEnd,
  duration,
  onAnalyze,
  onOpenSettings,
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!analysis) return;
    const text = [
      analysis.original,
      analysis.korean_syllables,
      analysis.meaning,
      `Tip: ${analysis.shadowing_tip}`,
    ].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures on restricted contexts
    }
  };

  if (!hasAudio && !analysis) {
    return null;
  }

  return (
    <section className="rounded-2xl border border-slate-800/90 bg-obsidian-900 p-4">
      {/* Action Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-bold text-white">AI 음절 · 연음 분석</h2>
        </div>

        {hasAudio && (
          <button
            type="button"
            disabled={isAnalyzing}
            onClick={onAnalyze}
            className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/40 transition hover:bg-emerald-500/25 disabled:opacity-50"
          >
            {isAnalyzing ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                분석 중...
              </>
            ) : (
              <>
                <Sparkles className="h-3.5 w-3.5" />
                {isSegmentNarrowed
                  ? `구간 분석 (${formatTime(loopStart, false)}~${formatTime(loopEnd, false)})`
                  : `AI 분석하기 (${formatTime(duration, false)})`}
              </>
            )}
          </button>
        )}
      </div>

      {/* Loading State */}
      {isAnalyzing && (
        <div className="mt-3 space-y-2.5 rounded-xl border border-emerald-500/20 bg-obsidian-950/70 p-4">
          <div className="flex items-center gap-2 text-xs text-emerald-300">
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>16kHz 음성 최적화 후 {model}로 초고속 분석 중...</span>
          </div>
          <div className="h-3 w-3/4 animate-pulse rounded bg-obsidian-800" />
          <div className="h-3 w-full animate-pulse rounded bg-obsidian-800" />
          <div className="h-3 w-2/3 animate-pulse rounded bg-obsidian-800" />
        </div>
      )}

      {/* Error State */}
      {!isAnalyzing && error && (
        <div className="mt-3 rounded-xl border border-rose-500/35 bg-rose-500/10 p-3.5">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
            <div className="flex-1 text-xs text-rose-200">
              <p className="font-semibold">분석에 실패했습니다</p>
              <p className="mt-1 leading-relaxed text-rose-200/90">{error}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                {!hasApiKey ? (
                  <button
                    type="button"
                    onClick={onOpenSettings}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-500/25 px-2.5 py-1 text-xs font-semibold text-white ring-1 ring-rose-400/40"
                  >
                    <KeyRound className="h-3.5 w-3.5" />
                    API Key 설정하기
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={onAnalyze}
                    className="rounded-lg bg-rose-500/25 px-2.5 py-1 text-xs font-semibold text-white ring-1 ring-rose-400/40"
                  >
                    다시 시도
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Parsed Result Card */}
      {!isAnalyzing && analysis && (
        <div className="mt-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1 rounded-full bg-obsidian-850 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
              {analysis.language === 'ja' ? '🇯🇵 일본어' : '🇺🇸 영어'}
            </span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-400 hover:bg-obsidian-850 hover:text-slate-200"
            >
              {copied ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  복사됨
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  텍스트 복사
                </>
              )}
            </button>
          </div>

          {/* Original Sentence */}
          <div className="rounded-xl bg-obsidian-950/90 p-3.5 ring-1 ring-slate-800/80">
            <p className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              원문 대사
            </p>
            <p className="mt-1 text-lg font-bold leading-snug text-white">
              {analysis.original}
            </p>
          </div>

          {/* Korean Phonetic Syllables */}
          <div className="rounded-xl bg-emerald-500/10 p-3.5 ring-1 ring-emerald-500/30">
            <p className="text-[11px] font-semibold text-emerald-300">
              들리는 대로의 발음 (강세 · 장음 · 연음)
            </p>
            <p className="mt-1 text-base font-semibold leading-relaxed text-emerald-100">
              {renderHighlightedSyllables(analysis.korean_syllables)}
            </p>
          </div>

          {/* Natural Meaning */}
          <div className="rounded-xl bg-obsidian-850/80 p-3.5 ring-1 ring-slate-800">
            <p className="text-[11px] font-medium text-slate-400">자연스러운 해석</p>
            <p className="mt-1 text-sm leading-relaxed text-slate-100">{analysis.meaning}</p>
          </div>

          {/* Word / Chunk Breakdown */}
          {analysis.word_breakdown?.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-medium text-slate-400">
                단어 · 연음 청크 분해
              </p>
              <div className="grid grid-cols-1 gap-1.5">
                {analysis.word_breakdown.map((item, index) => (
                  <div
                    key={`${item.word}-${index}`}
                    className="flex items-center justify-between gap-2 rounded-xl bg-obsidian-850/60 px-3 py-2 ring-1 ring-slate-800/80"
                  >
                    <div className="min-w-0">
                      <span className="text-sm font-semibold text-white">{item.word}</span>
                      {item.sound && (
                        <span className="ml-2 text-xs font-medium text-emerald-300">
                          [{item.sound}]
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 text-xs text-slate-300">{item.meaning}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Shadowing Tip */}
          <div className="flex items-start gap-2.5 rounded-xl border border-emerald-500/20 bg-obsidian-950/70 p-3">
            <Volume2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
            <div className="text-xs leading-relaxed text-slate-300">
              <span className="font-semibold text-emerald-300">쉐도잉 포인트: </span>
              {analysis.shadowing_tip}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
