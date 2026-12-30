'use client';

import { useSyncExternalStore } from 'react';

export class AiError extends Error {}

export type ProviderId = 'gemini' | 'openrouter' | 'groq' | 'openai' | 'claude' | 'grok' | 'mistral' | 'deepseek';

export interface Question {
  prompt: string;
  photo?: { type: string; data: string };
}

interface Call extends Question {
  key: string;
  model: string;
}

export interface Provider {
  id: ProviderId;
  name: string;
  about: string;
  free: boolean;
  keys: { site: string; url: string };
  terms: string;
  note: string;
  models: { id: string; name: string }[];
  anyModel?: boolean;
  send: (call: Call) => Promise<string>;
}

const paidNote = (name: string) =>
  `${name} charges your account for each use. A chat app subscription doesn’t cover it.`;

async function post(url: string, headers: Record<string, string>, body: unknown) {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
  } catch {
    throw new ProviderError(0, '');
  }
  const text = await res.text();
  if (!res.ok) throw new ProviderError(res.status, text);
  try {
    return JSON.parse(text);
  } catch {
    throw new ProviderError(502, text);
  }
}

/** A refusal from a provider's server. Status 0 means it couldn't be reached. */
export class ProviderError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`AI request failed (${status})`);
  }
}

const dataUrl = ({ type, data }: NonNullable<Question['photo']>) => `data:${type};base64,${data}`;

const chat =
  (base: string, extra: object = {}) =>
  async ({ key, model, prompt, photo }: Call): Promise<string> => {
    const content = photo
      ? [
          { type: 'text', text: prompt },
          { type: 'image_url', image_url: { url: dataUrl(photo) } },
        ]
      : prompt;
    const reply = await post(
      `${base}/chat/completions`,
      { Authorization: `Bearer ${key}` },
      { model, messages: [{ role: 'user', content }], ...extra },
    );
    return reply.choices?.[0]?.message?.content ?? '';
  };

interface ResponsesOutput {
  type: string;
  content?: { type: string; text?: string }[];
}

const responses =
  (base: string) =>
  async ({ key, model, prompt, photo }: Call): Promise<string> => {
    const content = [
      ...(photo ? [{ type: 'input_image', image_url: dataUrl(photo) }] : []),
      { type: 'input_text', text: prompt },
    ];
    const reply = await post(
      `${base}/responses`,
      { Authorization: `Bearer ${key}` },
      { model, input: [{ role: 'user', content }], reasoning: { effort: 'low' }, store: false },
    );
    const output: ResponsesOutput[] = reply.output ?? [];
    return output
      .filter((entry) => entry.type === 'message')
      .flatMap((entry) => entry.content ?? [])
      .map((part) => (part.type === 'output_text' ? (part.text ?? '') : ''))
      .join('');
  };

const gemini = async ({ key, model, prompt, photo }: Call): Promise<string> => {
  const parts = [{ text: prompt }, ...(photo ? [{ inlineData: { mimeType: photo.type, data: photo.data } }] : [])];
  const reply = await post(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { 'x-goog-api-key': key },
    { contents: [{ parts }], generationConfig: { responseMimeType: 'application/json' } },
  );
  const answer: { text?: string }[] = reply.candidates?.[0]?.content?.parts ?? [];
  return answer.map((part) => part.text ?? '').join('');
};

export const PROVIDERS: Provider[] = [
  {
    id: 'gemini',
    name: 'Gemini',
    about: 'Google’s AI. The easiest free start.',
    free: true,
    keys: { site: 'Google AI Studio', url: 'https://aistudio.google.com/apikey' },
    terms: 'https://ai.google.dev/gemini-api/terms',
    note: 'On the free plan, Google may use the photos you send to improve its products.',
    models: [
      { id: 'gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash-Lite' },
      { id: 'gemini-flash-lite-latest', name: 'Newest Flash-Lite' },
    ],
    send: gemini,
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    about: 'One key for hundreds of models.',
    free: true,
    keys: { site: 'OpenRouter', url: 'https://openrouter.ai/settings/keys' },
    terms: 'https://openrouter.ai/privacy',
    note: 'Free models allow 50 requests a day. The company running a model may keep what you send, depending on your OpenRouter privacy settings.',
    models: [
      { id: 'openrouter/free', name: 'Any free model' },
      { id: 'google/gemma-4-31b-it:free', name: 'Gemma 4 31B (free)' },
    ],
    anyModel: true,
    send: chat('https://openrouter.ai/api/v1'),
  },
  {
    id: 'groq',
    name: 'Groq',
    about: 'Open models, answered very fast.',
    free: true,
    keys: { site: 'the Groq console', url: 'https://console.groq.com/keys' },
    terms: 'https://groq.com/privacy-policy',
    note: 'The free plan has a daily limit.',
    models: [{ id: 'qwen/qwen3.8-27b', name: 'Qwen 3.8 27B' }],
    send: chat('https://api.groq.com/openai/v1', { reasoning_effort: 'none' }),
  },
  {
    id: 'openai',
    name: 'OpenAI',
    about: 'The company behind ChatGPT.',
    free: false,
    keys: { site: 'the OpenAI platform', url: 'https://platform.openai.com/api-keys' },
    terms: 'https://openai.com/policies/privacy-policy/',
    note: paidNote('OpenAI'),
    models: [
      { id: 'gpt-6-luna', name: 'GPT-6 Luna, lowest cost' },
      { id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol' },
    ],
    send: responses('https://api.openai.com/v1'),
  },
  {
    id: 'claude',
    name: 'Claude',
    about: 'Made by Anthropic.',
    free: false,
    keys: { site: 'the Claude console', url: 'https://platform.claude.com/settings/keys' },
    terms: 'https://www.anthropic.com/legal/privacy',
    note: paidNote('Anthropic'),
    models: [
      { id: 'claude-opus-5-6', name: 'Claude Opus 5.6' },
      { id: 'claude-sonnet-5-6', name: 'Claude Sonnet 5.6' },
      { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5, lowest cost' },
    ],
    send: async (call) => (await import('./claude')).askClaude(call),
  },
  {
    id: 'grok',
    name: 'Grok',
    about: 'Made by xAI.',
    free: false,
    keys: { site: 'the xAI console', url: 'https://console.x.ai' },
    terms: 'https://x.ai/legal/privacy-policy',
    note: paidNote('xAI'),
    models: [{ id: 'grok-4.7', name: 'Grok 4.7' }],
    send: responses('https://api.x.ai/v1'),
  },
  {
    id: 'mistral',
    name: 'Mistral',
    about: 'Made by Mistral AI in France.',
    free: false,
    keys: { site: 'the Mistral console', url: 'https://console.mistral.ai/api-keys' },
    terms: 'https://mistral.ai/terms',
    note: paidNote('Mistral'),
    models: [{ id: 'mistral-small-latest', name: 'Mistral Small' }],
    send: chat('https://api.mistral.ai/v1'),
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    about: 'Low-cost models.',
    free: false,
    keys: { site: 'the DeepSeek platform', url: 'https://platform.deepseek.com/api_keys' },
    terms: 'https://cdn.deepseek.com/policies/en-US/deepseek-privacy-policy.html',
    note: paidNote('DeepSeek'),
    models: [{ id: 'deepseek-flash', name: 'DeepSeek Flash' }],
    send: chat('https://api.deepseek.com', { thinking: { type: 'disabled' } }),
  },
];

export const provider = (id: ProviderId) => PROVIDERS.find((p) => p.id === id)!;

const IN_USE = 'everworn.ai';
const keyName = (id: ProviderId) => (id === 'gemini' ? 'everworn.geminiKey' : `everworn.ai.${id}`);
const modelName = (id: ProviderId) => `everworn.ai.${id}.model`;

const read = (name: string) => {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
};

const listeners = new Set<() => void>();
const write = (name: string, value: string | null) => {
  if (value) localStorage.setItem(name, value);
  else localStorage.removeItem(name);
  listeners.forEach((listener) => listener());
};

export const getKey = (id: ProviderId) => read(keyName(id));
export const getModel = (id: ProviderId) => read(modelName(id)) || provider(id).models[0].id;
export const setModel = (id: ProviderId, model: string) => write(modelName(id), model.trim());

/** The one that answers: the person's choice, or the first with a key. */
export function inUse(): ProviderId | null {
  const chosen = PROVIDERS.find((p) => p.id === read(IN_USE));
  if (chosen && getKey(chosen.id)) return chosen.id;
  return PROVIDERS.find((p) => getKey(p.id))?.id ?? null;
}

export const choose = (id: ProviderId) => write(IN_USE, id);

export function connect(id: ProviderId, key: string) {
  write(keyName(id), key.trim());
  choose(id);
}

export function disconnect(id: ProviderId) {
  write(modelName(id), null);
  write(keyName(id), null);
}

const watch = (listener: () => void) => {
  listeners.add(listener);
  addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    removeEventListener('storage', listener);
  };
};

/** A string, so React can tell whether the list changed. */
const connected = () =>
  PROVIDERS.filter((p) => getKey(p.id))
    .map((p) => p.id)
    .join();

export function useProviders() {
  const ids = useSyncExternalStore(watch, connected, () => '');
  const active = useSyncExternalStore(watch, inUse, () => null);
  return { connected: (ids ? ids.split(',') : []) as ProviderId[], active: active && provider(active) };
}

const NO_CREDIT = /credit_balance_exhausted|insufficient_quota|spend_limit_exceeded|credit balance is too low/i;
const BAD_KEY = /API[_ ]KEY/i;

export function explain(p: Provider, { status, body }: ProviderError) {
  if (!status) return `Couldn’t reach ${p.name}. Check your connection.`;
  if (status === 402 || NO_CREDIT.test(body)) {
    return `Your ${p.name} account has no credit left. Add some there, or use a free AI in Settings.`;
  }
  if (status === 429) {
    return p.free
      ? `Today’s free ${p.name} limit is used up. Fill the details in yourself, or try again later.`
      : `${p.name} is busy or you’ve reached your limit. Try again in a minute.`;
  }
  if (status === 401 || status === 403 || BAD_KEY.test(body)) {
    return `${p.name} didn’t accept your key. Check it in Settings.`;
  }
  if (status === 404) {
    return p.anyModel
      ? `${p.name} can’t offer that model. Check your privacy settings there, or choose another model in Settings.`
      : `${p.name} no longer has this model. Choose another in Settings.`;
  }
  return `${p.name} isn’t answering right now. Try again in a minute.`;
}

const canRetry = (status: number) => status === 0 || status === 404 || status === 429 || status >= 500;

/** Sends one question. Each key only ever goes to the company that issued it. */
export async function ask(p: Provider, key: string, model: string, question: Question): Promise<string> {
  const fallback = p.id === 'gemini' && p.models.find((m) => m.id !== model)?.id;
  try {
    return await p.send({ ...question, key, model });
  } catch (e) {
    if (!(e instanceof ProviderError)) throw e;
    if (!fallback || !canRetry(e.status)) throw new AiError(explain(p, e));
  }
  try {
    return await p.send({ ...question, key, model: fallback });
  } catch (e) {
    throw e instanceof ProviderError ? new AiError(explain(p, e)) : e;
  }
}
