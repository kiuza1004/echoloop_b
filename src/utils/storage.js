const SETTINGS_KEY = 'echoloop_mic_settings_v1';
const HISTORY_KEY = 'echoloop_mic_history_v1';
export const MAX_HISTORY_ITEMS = 20;

export const DEFAULT_SETTINGS = {
  apiKey: '',
  language: 'auto', // 'auto' | 'en' | 'ja'
  model: 'gemini-flash-latest',
  autoAnalyze: true,
  voiceFilter: true,
  micMode: 'speaker', // 'speaker' (echoCancellation off) | 'voice' (WebRTC NS/EC/AGC on)
  playbackGain: 1.0, // 1.0 (100%) ~ 3.0 (300%)
};

export function loadSettings() {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    const parsedGain = Number(parsed?.playbackGain);
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      apiKey: typeof parsed?.apiKey === 'string' ? parsed.apiKey.trim() : '',
      language: ['auto', 'en', 'ja'].includes(parsed?.language) ? parsed.language : 'auto',
      model:
        typeof parsed?.model === 'string' && parsed.model.trim()
          ? parsed.model.trim()
          : DEFAULT_SETTINGS.model,
      autoAnalyze: typeof parsed?.autoAnalyze === 'boolean' ? parsed.autoAnalyze : true,
      voiceFilter: typeof parsed?.voiceFilter === 'boolean' ? parsed.voiceFilter : true,
      micMode: ['speaker', 'voice'].includes(parsed?.micMode)
        ? parsed.micMode
        : DEFAULT_SETTINGS.micMode,
      playbackGain:
        Number.isFinite(parsedGain) && parsedGain >= 1.0 && parsedGain <= 3.0
          ? Math.round(parsedGain * 10) / 10
          : DEFAULT_SETTINGS.playbackGain,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(nextSettings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(nextSettings));
    return true;
  } catch {
    return false;
  }
}

export function loadHistory() {
  try {
    const raw = window.localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, MAX_HISTORY_ITEMS);
  } catch {
    return [];
  }
}

export function saveHistory(items) {
  try {
    const trimmed = Array.isArray(items) ? items.slice(0, MAX_HISTORY_ITEMS) : [];
    window.localStorage.setItem(HISTORY_KEY, JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
}

export function prependHistoryItem(entry) {
  const current = loadHistory();
  const next = [entry, ...current.filter((item) => item.id !== entry.id)].slice(
    0,
    MAX_HISTORY_ITEMS
  );
  saveHistory(next);
  return next;
}

export function removeHistoryItem(id) {
  const current = loadHistory();
  const next = current.filter((item) => item.id !== id);
  saveHistory(next);
  return next;
}

export function clearHistory() {
  saveHistory([]);
  return [];
}
