import { AudioWaveform, Settings } from 'lucide-react';

const LANG_OPTIONS = [
  { value: 'auto', short: '자동' },
  { value: 'en', short: '영어' },
  { value: 'ja', short: '일본어' },
];

export default function Header({ language, onLanguageChange, hasApiKey, onOpenSettings }) {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-obsidian-900/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-3.5 py-3">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-400 ring-1 ring-emerald-500/30">
            <AudioWaveform className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold tracking-tight text-white leading-none">
              EchoLoop<span className="text-emerald-400">-Mic</span>
            </h1>
            <p className="mt-1 truncate text-[11px] text-slate-400 leading-none">
              외국어 청취 스튜디오
            </p>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <div
            className="flex items-center rounded-lg bg-obsidian-850 p-0.5 ring-1 ring-slate-800"
            role="group"
            aria-label="인식 언어 선택"
          >
            {LANG_OPTIONS.map((opt) => {
              const active = language === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => onLanguageChange(opt.value)}
                  className={`whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                    active
                      ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {opt.short}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="API 및 앱 설정 열기"
            className="relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-obsidian-850 text-slate-300 ring-1 ring-slate-800 transition hover:bg-obsidian-800 hover:text-white"
          >
            <Settings className="h-4 w-4" />
            <span
              className={`absolute right-1.5 top-1.5 h-2 w-2 rounded-full ${
                hasApiKey ? 'bg-emerald-400' : 'animate-pulse bg-amber-400'
              }`}
              title={hasApiKey ? 'Gemini API 연결됨' : 'API Key 설정 필요'}
            />
          </button>
        </div>
      </div>
    </header>
  );
}
