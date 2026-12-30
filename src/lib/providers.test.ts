import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { askText, describe as describePhoto, shotsOn, setShots, testKey } from './ai';
import {
  connect,
  choose,
  disconnect,
  getKey,
  getModel,
  inUse,
  PROVIDERS,
  setModel,
  type ProviderId,
} from './providers';
import { fakeStorage } from '@/test/storage';

const HOSTS: Record<ProviderId, string> = {
  gemini: 'generativelanguage.googleapis.com',
  openrouter: 'openrouter.ai',
  groq: 'api.groq.com',
  openai: 'api.openai.com',
  claude: 'api.anthropic.com',
  grok: 'api.x.ai',
  mistral: 'api.mistral.ai',
  deepseek: 'api.deepseek.com',
};
const SAID = '{"name":"Red saree"}';
const answer = {
  candidates: [{ content: { parts: [{ text: SAID }] } }],
  choices: [{ message: { content: SAID } }],
  output: [
    { type: 'reasoning', content: [{ type: 'reasoning_text', text: 'hm' }] },
    { type: 'message', content: [{ type: 'output_text', text: SAID }] },
  ],
  content: [
    { type: 'thinking', thinking: '', signature: 's' },
    { type: 'text', text: SAID },
  ],
  stop_reason: 'end_turn',
};
let calls: Request[];
const reply = (make: () => Response) => {
  calls = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
      calls.push(new Request(url, init));
      return make();
    }),
  );
};
const photo = new Blob(['photo'], { type: 'image/jpeg' });

beforeEach(() => vi.stubGlobal('localStorage', fakeStorage()));
afterEach(() => vi.unstubAllGlobals());

describe('every AI company', () => {
  it.each(PROVIDERS.map((p) => p.id))('%s gets the photo, its own key and nobody else’s', async (id) => {
    PROVIDERS.forEach((p) => connect(p.id, `key-of-${p.id}`));
    choose(id);
    reply(() => Response.json(answer));
    expect(await describePhoto(photo)).toEqual({ name: 'Red saree' });
    expect(calls).toHaveLength(1);
    expect(new URL(calls[0].url).host).toBe(HOSTS[id]);
    const sent = JSON.stringify([...calls[0].headers]) + calls[0].url;
    expect(sent.match(/key-of-\w+/g)).toEqual([`key-of-${id}`]);
    const body = await calls[0].text();
    expect(body).toContain(btoa('photo'));
    expect(body + calls[0].url).toContain(getModel(id));
  });
  it.each(PROVIDERS.map((p) => [p.id, p.name] as const))('%s explains a wrong key', async (id, name) => {
    reply(() => Response.json({ error: { message: 'Invalid API Key' } }, { status: 401 }));
    await expect(testKey(id, 'wrong')).rejects.toThrow(`${name} didn’t accept your key`);
    expect(getKey(id)).toBeNull();
  });
  it.each([
    ['grok', 400, 'Incorrect API key provided', /didn’t accept your key/],
    ['openai', 429, '{"error":{"code":"credit_balance_exhausted"}}', /no credit left/],
    ['openai', 429, '{"error":{"code":"api_key_spend_limit_exceeded"}}', /no credit left/],
    ['openai', 429, 'slow_down', /busy/],
    ['mistral', 402, '{"code":"2314"}', /no credit left/],
    [
      'claude',
      400,
      '{"type":"error","error":{"type":"invalid_request_error","message":"Your credit balance is too low to access the Anthropic API."}}',
      /no credit left/,
    ],
    ['groq', 429, 'rate_limit', /free Groq limit/],
    [
      'gemini',
      429,
      'You exceeded your current quota, please check your plan and billing details.',
      /free Gemini limit/,
    ],
    [
      'openrouter',
      429,
      'Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day',
      /free OpenRouter limit/,
    ],
    ['openrouter', 404, 'No endpoints found', /choose another model/],
    ['deepseek', 500, '', /isn’t answering/],
  ] as const)('%s says what to do after %i %s', async (id, status, body, message) => {
    reply(() => new Response(body, { status }));
    await expect(testKey(id, 'k')).rejects.toThrow(message);
  });
  it('says when there is no connection', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('offline');
      }),
    );
    await expect(testKey('openai', 'k')).rejects.toThrow('Couldn’t reach OpenAI');
  });
  it('says when Claude declines', async () => {
    reply(() => Response.json({ ...answer, content: [], stop_reason: 'refusal' }));
    await expect(testKey('claude', 'k')).rejects.toThrow('declined');
  });
});

describe('choosing one', () => {
  it('keeps using a Gemini key saved before there was a choice', () => {
    localStorage.setItem('everworn.geminiKey', 'old');
    expect(inUse()).toBe('gemini');
  });
  it('uses the newest connection, and falls back when it is removed', () => {
    expect(inUse()).toBeNull();
    connect('gemini', 'a');
    connect('openrouter', ' b ');
    expect(inUse()).toBe('openrouter');
    expect(getKey('openrouter')).toBe('b');
    disconnect('openrouter');
    expect(inUse()).toBe('gemini');
  });
  it('sends the model that was picked', async () => {
    connect('openrouter', 'k');
    setModel('openrouter', 'some/model');
    reply(() => Response.json(answer));
    await askText('hi');
    expect(await calls[0].json()).toMatchObject({ model: 'some/model' });
  });
  it('offers ironed photos only with a Gemini key', () => {
    setShots(true);
    connect('openai', 'k');
    expect(shotsOn()).toBe(false);
    connect('gemini', 'k');
    expect(shotsOn()).toBe(true);
  });
});
