import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type {
  ReleaseNotesSections,
  TranslatedReleaseNotes,
} from '../shared/types.ts';

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;

  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function buildInputPayload(notes: ReleaseNotesSections) {
  const pick = (items: { text: string; subItems: string[] }[], limit: number) =>
    items.slice(0, limit).map((item) => {
      if (item.subItems.length > 0) {
        return `${item.text} (${item.subItems.slice(0, 2).join('; ')})`;
      }
      return item.text;
    });

  return {
    highlights: pick(notes.highlights, 6),
    compiler: pick(notes.compiler, 4),
    libraries: pick(notes.libraries, 6),
    cargo: pick(notes.cargo, 4),
    bugFixes: pick(notes.bugFixes, 3),
  };
}

export async function translateReleaseNotesToRussian(
  version: string,
  notes: ReleaseNotesSections
): Promise<TranslatedReleaseNotes | null> {
  const ai = getGeminiClient();
  if (!ai) {
    return null;
  }

  const input = buildInputPayload(notes);
  const totalItems =
    input.highlights.length +
    input.compiler.length +
    input.libraries.length +
    input.cargo.length +
    input.bugFixes.length;

  if (totalItems === 0) {
    return null;
  }

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Переведи на русский язык официальные пункты RELEASES.md для Rust ${version}. Входные данные (JSON):\n${JSON.stringify(input)}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        systemInstruction: [
          'Ты технический переводчик официальных release notes языка программирования Rust.',
          'Переводи только те пункты, которые переданы во входном JSON, без выдумывания новых фактов, версий или дат.',
          'Пиши кратко, ясно и грамотно на русском языке, сохраняя технические термины, названия API, типажей, атрибутов, флагов Cargo и имён функций в оригинале (в обратных кавычках `...`).',
          'Если входной массив для категории пуст, верни для него пустой массив []. Количество элементов в каждом массиве должно соответствовать входному JSON.',
        ].join(' '),
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            highlights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Перевод пунктов раздела Language / Highlights.',
            },
            compiler: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Перевод пунктов раздела Compiler.',
            },
            libraries: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Перевод пунктов раздела Libraries / Stabilized APIs.',
            },
            cargo: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Перевод пунктов раздела Cargo.',
            },
            bugFixes: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: 'Перевод пунктов раздела Compatibility / Fixes.',
            },
          },
        },
      },
    });

    const rawText = response.text?.trim();
    if (!rawText) {
      return null;
    }

    const parsed = JSON.parse(rawText) as Partial<TranslatedReleaseNotes>;
    return {
      highlights: Array.isArray(parsed.highlights)
        ? parsed.highlights.filter((s): s is string => typeof s === 'string')
        : [],
      compiler: Array.isArray(parsed.compiler)
        ? parsed.compiler.filter((s): s is string => typeof s === 'string')
        : [],
      libraries: Array.isArray(parsed.libraries)
        ? parsed.libraries.filter((s): s is string => typeof s === 'string')
        : [],
      cargo: Array.isArray(parsed.cargo)
        ? parsed.cargo.filter((s): s is string => typeof s === 'string')
        : [],
      bugFixes: Array.isArray(parsed.bugFixes)
        ? parsed.bugFixes.filter((s): s is string => typeof s === 'string')
        : [],
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.warn(`[Translator] Failed to translate Rust ${version}:`, msg);
    return null;
  }
}
