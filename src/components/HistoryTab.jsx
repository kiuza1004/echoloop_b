import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, Trash2, Volume2 } from 'lucide-react';

function formatDateLabel(iso) {
  try {
    const d = new Date(iso);
    return d.toLocaleString('ko-KR', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

export default function HistoryTab({
  history,
  onSelectForReview,
  onDeleteItem,
  onClearAll,
}) {
  const [filterLang, setFilterLang] = useState('all');
  const [expandedId, setExpandedId] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const filtered = history.filter((item) =>
    filterLang === 'all' ? true : item.language === filterLang
  );

  return (
    <div className="space-y-3">
      {/* Top Filter & Clear Bar */}
      <div className="flex items-center justify-between gap-2 rounded-2xl border border-slate-800/90 bg-obsidian-900 p-3">
        <div className="flex items-center gap-1">
          {[
            { id: 'all', label: `전체 (${history.length})` },
            { id: 'en', label: '영어' },
            { id: 'ja', label: '일본어' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterLang(tab.id)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                filterLang === tab.id
                  ? 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {history.length > 0 && (
          <div>
            {confirmClear ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="rounded-lg bg-rose-500/20 px-2 py-1 text-[11px] font-semibold text-rose-300 ring-1 ring-rose-500/40"
                >
                  삭제 확인
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="rounded-lg px-2 py-1 text-[11px] text-slate-400"
                >
                  취소
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-slate-400 hover:bg-obsidian-850 hover:text-rose-300"
              >
                <Trash2 className="h-3.5 w-3.5" />
                전체 비우기
              </button>
            )}
          </div>
        )}
      </div>

      {/* Empty State */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-slate-800/80 bg-obsidian-900 p-8 text-center">
          <BookOpen className="mx-auto h-8 w-8 text-slate-600" />
          <p className="mt-3 text-sm font-semibold text-slate-300">
            저장된 학습 기록이 없습니다
          </p>
          <p className="mt-1 text-xs text-slate-500">
            AI 분석을 완료하면 원문·발음·해석 텍스트가 최대 20개까지 자동 저장됩니다.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {filtered.map((item) => {
            const expanded = expandedId === item.id;
            return (
              <article
                key={item.id}
                className="rounded-2xl border border-slate-800/90 bg-obsidian-900 p-3.5 transition hover:border-slate-700"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setExpandedId(expanded ? null : item.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="mb-1.5 flex items-center gap-2 text-[11px]">
                      <span className="rounded-full bg-obsidian-850 px-2 py-0.5 font-semibold text-emerald-300 ring-1 ring-emerald-500/25">
                        {item.language === 'ja' ? '🇯🇵 일본어' : '🇺🇸 영어'}
                      </span>
                      <span className="text-slate-500">{formatDateLabel(item.createdAt)}</span>
                    </div>
                    <p className="text-sm font-bold text-white leading-snug">{item.original}</p>
                    <p className="mt-1 text-xs font-medium text-emerald-300">
                      {item.korean_syllables}
                    </p>
                    <p className="mt-1 text-xs text-slate-300">{item.meaning}</p>
                  </button>

                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <button
                      type="button"
                      onClick={() => setExpandedId(expanded ? null : item.id)}
                      aria-label="상세 펼치기"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-obsidian-850 hover:text-slate-200"
                    >
                      {expanded ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      aria-label="항목 삭제"
                      className="rounded-lg p-1.5 text-slate-500 hover:bg-obsidian-850 hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {expanded && (
                  <div className="mt-3 space-y-2.5 border-t border-slate-800/80 pt-3">
                    {item.word_breakdown?.length > 0 && (
                      <div className="space-y-1">
                        {item.word_breakdown.map((wb, idx) => (
                          <div
                            key={`${wb.word}-${idx}`}
                            className="flex items-center justify-between gap-2 rounded-lg bg-obsidian-950/80 px-2.5 py-1.5 text-xs"
                          >
                            <div>
                              <span className="font-semibold text-white">{wb.word}</span>
                              {wb.sound && (
                                <span className="ml-1.5 text-emerald-300">[{wb.sound}]</span>
                              )}
                            </div>
                            <span className="text-slate-400">{wb.meaning}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {item.shadowing_tip && (
                      <div className="flex items-start gap-2 rounded-xl bg-obsidian-950/70 p-2.5 text-xs text-slate-300">
                        <Volume2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                        <span>{item.shadowing_tip}</span>
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => onSelectForReview(item)}
                      className="w-full rounded-xl bg-emerald-500/15 py-2 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/35 hover:bg-emerald-500/25"
                    >
                      스튜디오 카드로 크게 보기
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
