/**
 * The AI that suggests Pass/Fail per attribute from the call notes.
 * Pluggable through env, so IT can point it at Gemini or at the company's own AI:
 *
 *   AI_PROVIDER=gemini   GEMINI_API_KEY=...                     (Google "gemini-decision-1")
 *   AI_PROVIDER=openai   AI_BASE_URL=https://ai.company/v1      (any OpenAI-compatible server:
 *                        AI_API_KEY=...  AI_MODEL=...            vLLM, Ollama, LM Studio, Azure OpenAI, OpenAI...)
 *   AI_PROVIDER=none     (the AI box is hidden)
 *
 * Both return answers in one shape, so the scoring code doesn't care which one ran.
 */
import { GoogleGenAI } from '@google/genai';

export type DecisionQuestion =
  | { type: 'choice'; instructions: string; criteria: Record<string, string> }
  | { type: 'noul'; instructions: string; criteria?: { true_description?: string; false_description?: string } };

export type DecisionAnswer =
  | { type: 'choice'; choice: string; confidence: number }
  | { type: 'noul'; noul: number; confidence: number };

const env = (k: string) => (process.env[k] || '').trim();
const geminiKey = () => {
  const k = env('GEMINI_API_KEY');
  return k && k !== 'MY_GEMINI_API_KEY' ? k : '';
};

export function aiProvider(): 'gemini' | 'openai' | 'none' {
  const p = env('AI_PROVIDER').toLowerCase();
  if (p === 'none' || p === 'off') return 'none';
  if (p === 'openai') return env('AI_BASE_URL') && env('AI_MODEL') ? 'openai' : 'none';
  if (p === 'gemini') return geminiKey() ? 'gemini' : 'none';
  // not set: use whichever is configured
  if (env('AI_BASE_URL') && env('AI_MODEL')) return 'openai';
  if (geminiKey()) return 'gemini';
  return 'none';
}

export const aiEnabled = () => aiProvider() !== 'none';

/** Ask every question about the call at once. Returns null if the model refused. */
export async function askDecisions(context: unknown, questions: Record<string, DecisionQuestion>): Promise<Record<string, DecisionAnswer> | null> {
  const provider = aiProvider();
  if (provider === 'gemini') return askGemini(context, questions);
  if (provider === 'openai') return askOpenAiCompatible(context, questions);
  throw new Error('AI is not configured on the server (AI_PROVIDER).');
}

async function askGemini(context: unknown, questions: Record<string, DecisionQuestion>) {
  const ai = new GoogleGenAI({ apiKey: geminiKey(), apiVersion: 'v1beta' });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const result = await (ai as any).decisions.create({
    model: env('GEMINI_MODEL') || 'gemini-decision-1',
    input: [{ type: 'text', text: JSON.stringify(context) }],
    questions,
  });
  return (result?.answers as Record<string, DecisionAnswer> | undefined) || null;
}

const clamp01 = (n: unknown) => {
  const x = Number(n);
  return Number.isFinite(x) ? Math.min(1, Math.max(0, x > 1 ? x / 100 : x)) : 0;
};

async function askOpenAiCompatible(context: unknown, questions: Record<string, DecisionQuestion>) {
  const base = env('AI_BASE_URL').replace(/\/+$/, '');
  const spec = Object.fromEntries(
    Object.entries(questions).map(([k, q]) => [
      k,
      q.type === 'choice'
        ? { instructions: q.instructions, pick_one_of: q.criteria }
        : { instructions: q.instructions, yes_means: q.criteria?.true_description, no_means: q.criteria?.false_description },
    ]),
  );
  const system =
    'You are a strict sales-call QA reviewer. Answer every question about the call. Reply with ONE JSON object only, no prose. ' +
    'For a question that has "pick_one_of", answer {"choice": "<one of its keys>", "confidence": 0..1}. ' +
    'For a yes/no question, answer {"probability": <0..1 that the answer is yes>, "confidence": 0..1}. ' +
    'The JSON keys must be exactly the question keys.';
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (env('AI_API_KEY')) headers.Authorization = `Bearer ${env('AI_API_KEY')}`;
  const body = {
    model: env('AI_MODEL'),
    temperature: 0,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: JSON.stringify({ call: context, questions: spec }) },
    ],
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), Number(env('AI_TIMEOUT_MS')) || 60_000);
  let res: Response;
  try {
    res = await fetch(`${base}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(body), signal: ctrl.signal });
    // some servers don't know response_format — retry once without it
    if (res.status === 400) {
      const { response_format: _drop, ...plain } = body;
      res = await fetch(`${base}/chat/completions`, { method: 'POST', headers, body: JSON.stringify(plain), signal: ctrl.signal });
    }
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw new Error(`AI server answered ${res.status}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content || '';
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let raw: Record<string, Record<string, unknown>>;
  try {
    raw = JSON.parse(m[0]);
  } catch {
    return null;
  }
  const out: Record<string, DecisionAnswer> = {};
  for (const [k, q] of Object.entries(questions)) {
    const a = raw[k];
    if (!a || typeof a !== 'object') continue;
    if (q.type === 'choice') {
      const choice = String(a.choice ?? '');
      if (choice in q.criteria) out[k] = { type: 'choice', choice, confidence: clamp01(a.confidence ?? 0.5) };
    } else {
      out[k] = { type: 'noul', noul: clamp01(a.probability ?? a.noul ?? (a.answer === true ? 1 : 0)), confidence: clamp01(a.confidence ?? 0.5) };
    }
  }
  return out;
}
