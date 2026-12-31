const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

export const PRESET_MODELS = [
  { id: 'gemini-flash-latest', label: 'Gemini Flash (최신 권장 · 무료 티어)' },
  { id: 'gemini-flash-lite-latest', label: 'Gemini Flash-Lite (초고속 경량)' },
  { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash (고정밀 멀티모달)' },
];

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    language: {
      type: 'STRING',
      enum: ['ja', 'en'],
      description: 'Detected or selected spoken language code: ja or en',
    },
    original: {
      type: 'STRING',
      description: 'Verbatim transcript of the spoken foreign language audio',
    },
    korean_syllables: {
      type: 'STRING',
      description:
        'Phonetic transcription in Korean Hangul reflecting actual connected speech, stress, and long vowels',
    },
    word_breakdown: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          word: { type: 'STRING' },
          meaning: { type: 'STRING' },
          sound: { type: 'STRING' },
        },
        required: ['word', 'meaning', 'sound'],
      },
      description: 'Key words or phonetic chunks broken down with Korean meaning and sound',
    },
    meaning: {
      type: 'STRING',
      description: 'Natural Korean translation of the sentence',
    },
    shadowing_tip: {
      type: 'STRING',
      description: 'One-line Korean tip focusing on rhythm, liaison, reduction, or pitch accent',
    },
  },
  required: [
    'language',
    'original',
    'korean_syllables',
    'word_breakdown',
    'meaning',
    'shadowing_tip',
  ],
};

function buildPrompt(language) {
  const langInstruction =
    language === 'ja'
      ? '오디오의 언어는 일본어(ja)입니다. language 필드는 반드시 "ja"로 설정하세요.'
      : language === 'en'
      ? '오디오의 언어는 영어(en)입니다. language 필드는 반드시 "en"으로 설정하세요.'
      : '오디오가 일본어인지 영어인지 자동 감지하여 language 필드를 "ja" 또는 "en"으로 정확히 설정하세요.';

  return [
    '당신은 외국어 청취 및 쉐도잉 전문 코치입니다. 첨부된 음성 클립(TV/모니터 대사 또는 음성 녹음)을 정밀하게 분석하세요.',
    langInstruction,
    '',
    '반드시 아래 규칙을 지켜 JSON 형식으로만 응답하세요:',
    '1. original: 실제 들리는 원문 대사를 정확하게 전사합니다. (일본어라면 자연스러운 일본어 표기)',
    '2. korean_syllables: 교과서 발음이 아니라 원어민이 실제로 연음/축약해서 말할 때 귀에 들리는 대로의 한글 발음을 적습니다. 강세나 높낮이 포인트는 [강조] 또는 **강조**로 표시하고, 일본어 장음은 (ー) 또는 모음 연장으로, 촉음은 받침으로 자연스럽게 표시하세요.',
    '3. word_breakdown: 대사를 구성하는 핵심 단어나 연음 덩어리(청크)를 순서대로 3~8개 정도로 나누어 {word, meaning, sound} 배열로 작성하세요.',
    '4. meaning: 문맥에 맞는 자연스러운 한국어 의역을 제공합니다.',
    '5. shadowing_tip: 따라 말할 때 주의해야 할 연음, 탈락, 강세, 리듬 포인트를 한국어 한 줄로 요약하세요.',
    '만약 음성이 너무 작거나 잡음만 있어 인식할 수 없다면, 추측으로 지어내지 말고 original에 "(음성 인식 불가)"를 넣고 meaning과 shadowing_tip에 마이크 위치나 재녹음 안내를 적으세요.',
  ].join('\n');
}

export function parseGeminiAnalysis(rawText, preferredLanguage = 'auto') {
  if (!rawText || typeof rawText !== 'string') {
    throw new Error('AI 응답 본문이 비어 있습니다.');
  }

  let cleaned = rawText.trim();
  // Strip markdown code fences if present
  cleaned = cleaned.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();

  // Extract JSON object bounds if extra prose surrounds it
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    throw new Error('AI가 반환한 JSON 형식을 해석하지 못했습니다. 다시 분석을 시도해주세요.');
  }

  const normalizedLang =
    parsed?.language === 'ja' || parsed?.language === 'en'
      ? parsed.language
      : preferredLanguage === 'ja'
      ? 'ja'
      : 'en';

  const breakdown = Array.isArray(parsed?.word_breakdown)
    ? parsed.word_breakdown
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          word: String(item.word || '').trim(),
          meaning: String(item.meaning || '').trim(),
          sound: String(item.sound || '').trim(),
        }))
        .filter((item) => item.word || item.meaning || item.sound)
    : [];

  return {
    language: normalizedLang,
    original: String(parsed?.original || '').trim() || '(인식된 원문 없음)',
    korean_syllables: String(parsed?.korean_syllables || '').trim() || '-',
    word_breakdown: breakdown,
    meaning: String(parsed?.meaning || '').trim() || '-',
    shadowing_tip:
      String(parsed?.shadowing_tip || '').trim() || '천천히 구간 반복하며 리듬을 따라해 보세요.',
  };
}

function mapGeminiHttpError(status, message) {
  const lower = (message || '').toLowerCase();
  if (status === 400 && (lower.includes('api key') || lower.includes('key not valid'))) {
    return 'Gemini API Key가 유효하지 않습니다. 설정에서 키를 다시 확인해주세요.';
  }
  if (status === 401 || status === 403) {
    return 'API 인증 또는 권한 오류가 발생했습니다. 키 권한과 리퍼러 제한 설정을 확인해주세요.';
  }
  if (status === 404) {
    return '선택한 Gemini 모델을 찾을 수 없습니다. 설정에서 다른 모델(예: gemini-flash-latest)로 변경해주세요.';
  }
  if (status === 429) {
    return '무료 티어 요청 한도(분당/일일 횟수)에 도달했습니다. 잠시 후 다시 시도해주세요.';
  }
  if (status >= 500) {
    return 'Gemini 서버가 일시적으로 혼잡합니다. 잠시 후 다시 시도해주세요.';
  }
  return message || `Gemini API 호출에 실패했습니다 (HTTP ${status}).`;
}

export async function analyzeAudioWithGemini({
  apiKey,
  model = 'gemini-flash-latest',
  language = 'auto',
  base64Audio,
  mimeType = 'audio/wav',
}) {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('Gemini API Key가 설정되지 않았습니다.');
  }

  const endpoint = `${GEMINI_API_BASE}/models/${encodeURIComponent(
    model.trim() || 'gemini-flash-latest'
  )}:generateContent?key=${encodeURIComponent(trimmedKey)}`;

  const payload = {
    contents: [
      {
        parts: [
          { text: buildPrompt(language) },
          {
            inlineData: {
              mimeType,
              data: base64Audio,
            },
          },
        ],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error('네트워크 연결에 실패했습니다. 인터넷 상태를 확인해주세요.');
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const apiMessage = data?.error?.message || '';
    throw new Error(mapGeminiHttpError(response.status, apiMessage));
  }

  const candidateText =
    data?.candidates?.[0]?.content?.parts
      ?.map((part) => part.text || '')
      .join('\n')
      .trim() || '';

  if (!candidateText) {
    const blockReason = data?.promptFeedback?.blockReason;
    if (blockReason) {
      throw new Error(`안전 정책으로 인해 응답이 차단되었습니다 (${blockReason}).`);
    }
    throw new Error('AI가 분석 결과를 생성하지 못했습니다. 오디오를 다시 확인해주세요.');
  }

  return parseGeminiAnalysis(candidateText, language);
}

export async function fetchAvailableFlashModels(apiKey) {
  const trimmedKey = (apiKey || '').trim();
  if (!trimmedKey) {
    throw new Error('API Key를 먼저 입력해주세요.');
  }

  const response = await fetch(
    `${GEMINI_API_BASE}/models?key=${encodeURIComponent(trimmedKey)}`
  );
  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(mapGeminiHttpError(response.status, data?.error?.message));
  }

  const models = Array.isArray(data?.models) ? data.models : [];
  return models
    .filter(
      (m) =>
        Array.isArray(m.supportedGenerationMethods) &&
        m.supportedGenerationMethods.includes('generateContent') &&
        m.name?.includes('gemini')
    )
    .map((m) => ({
      id: m.name.replace(/^models\//, ''),
      label: m.displayName || m.name.replace(/^models\//, ''),
    }))
    .filter((m) => !m.id.includes('embedding') && !m.id.includes('tts'));
}
