import { useRef } from 'react';
import {
  BookOpen,
  FolderOpen,
  Loader2,
  Mic,
  Pause,
  Play,
  Repeat,
  Sparkles,
  Square,
} from 'lucide-react';

export default function ThumbDock({
  activeTab,
  historyCount,
  isRecording,
  hasAudio,
  isPlaying,
  loopEnabled,
  isAnalyzing,
  onTabChange,
  onToggleRecord,
  onFileSelected,
  onTogglePlay,
  onToggleLoop,
  onAnalyze,
}) {
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      onFileSelected(file);
    }
    e.target.value = '';
  };

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-800/90 bg-obsidian-950/95 backdrop-blur-lg pb-safe">
      <div className="mx-auto max-w-md px-3 pt-2">
        {/* Hidden audio file input */}
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          onChange={handleFileChange}
          className="hidden"
        />

        {/* One-handed Thumb Studio Controls */}
        {activeTab === 'studio' && (
          <div className="mb-2 grid grid-cols-5 items-center gap-1.5 px-1">
            {/* File Upload */}
            <button
              type="button"
              disabled={isRecording}
              onClick={() => fileInputRef.current?.click()}
              className="flex flex-col items-center justify-center gap-1 rounded-2xl py-2 text-slate-300 transition hover:bg-obsidian-850 hover:text-white disabled:opacity-40"
            >
              <FolderOpen className="h-5 w-5" />
              <span className="text-[10px] font-medium">파일</span>
            </button>

            {/* Play / Pause */}
            <button
              type="button"
              disabled={!hasAudio || isRecording}
              onClick={onTogglePlay}
              className="flex flex-col items-center justify-center gap-1 rounded-2xl py-2 text-slate-200 transition hover:bg-obsidian-850 disabled:opacity-35"
            >
              {isPlaying ? (
                <Pause className="h-5 w-5 text-emerald-400" />
              ) : (
                <Play className="h-5 w-5 text-emerald-400" />
              )}
              <span className="text-[10px] font-medium">
                {isPlaying ? '정지' : '재생'}
              </span>
            </button>

            {/* Giant Center Record / Stop Thumb Button */}
            <div className="flex justify-center">
              <button
                type="button"
                onClick={onToggleRecord}
                aria-label={isRecording ? '녹음 정지' : '녹음 시작'}
                className={`-mt-4 flex h-16 w-16 flex-col items-center justify-center rounded-full border-4 border-obsidian-950 font-bold transition active:scale-95 ${
                  isRecording
                    ? 'bg-rose-500 text-white shadow-roseGlow'
                    : 'bg-emerald-500 text-slate-950 shadow-emeraldGlow hover:bg-emerald-400'
                }`}
              >
                {isRecording ? (
                  <>
                    <Square className="h-5 w-5 fill-current" />
                    <span className="mt-0.5 text-[9px]">정지</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-6 w-6" />
                    <span className="mt-0.5 text-[9px]">녹음</span>
                  </>
                )}
              </button>
            </div>

            {/* A-B Loop Toggle */}
            <button
              type="button"
              disabled={!hasAudio || isRecording}
              onClick={onToggleLoop}
              className={`flex flex-col items-center justify-center gap-1 rounded-2xl py-2 transition disabled:opacity-35 ${
                loopEnabled
                  ? 'bg-amber-400/10 text-amber-300'
                  : 'text-slate-300 hover:bg-obsidian-850'
              }`}
            >
              <Repeat className="h-5 w-5" />
              <span className="text-[10px] font-medium">구간반복</span>
            </button>

            {/* AI Analyze Trigger */}
            <button
              type="button"
              disabled={!hasAudio || isRecording || isAnalyzing}
              onClick={onAnalyze}
              className="flex flex-col items-center justify-center gap-1 rounded-2xl py-2 text-emerald-300 transition hover:bg-emerald-500/10 disabled:opacity-35"
            >
              {isAnalyzing ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : (
                <Sparkles className="h-5 w-5" />
              )}
              <span className="text-[10px] font-medium">AI 분석</span>
            </button>
          </div>
        )}

        {/* Bottom Navigation Tabs */}
        <nav
          aria-label="하단 탭 내비게이션"
          className="grid grid-cols-2 gap-1.5 rounded-2xl bg-obsidian-900 p-1 ring-1 ring-slate-800/80"
        >
          <button
            type="button"
            onClick={() => onTabChange('studio')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              activeTab === 'studio'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/35'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Mic className="h-3.5 w-3.5" />
            청취 스튜디오
          </button>

          <button
            type="button"
            onClick={() => onTabChange('history')}
            className={`flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-semibold transition ${
              activeTab === 'history'
                ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/35'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            복습 기록 ({historyCount})
          </button>
        </nav>
      </div>
    </div>
  );
}
