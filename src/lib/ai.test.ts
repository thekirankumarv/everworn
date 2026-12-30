import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { describe as describePhoto, ironedShot, outfitPrompt, parseOutfits, parseSuggestion, parseTrip } from './ai';
import { connect } from './providers';
import type { Item } from './types';
import { fakeStorage } from '@/test/storage';

beforeEach(() => {
  vi.stubGlobal('localStorage', fakeStorage());
  connect('gemini', 'gemini-key');
});
afterEach(() => vi.unstubAllGlobals());

it('reads a reply wrapped in other text and drops unknown values', () => {
  const reply =
    'Sure!\n```json\n{"name":"Navy linen shirt","category":"TOP","colour":"#1D2747","seasons":["summer","spring"],"occasions":["office"],"fabric":"Linen","price":5}\n```';
  expect(parseSuggestion(reply)).toEqual({
    name: 'Navy linen shirt',
    category: 'top',
    colour: '#1d2747',
    seasons: ['summer'],
    occasions: ['office'],
    fabric: 'linen',
  });
});

it('rejects replies with nothing usable', () => {
  expect(parseSuggestion('I cannot help')).toBeNull();
  expect(parseSuggestion('{broken')).toBeNull();
  expect(parseSuggestion('{"category":"spaceship","colour":"blue"}')).toBeNull();
});

const photo = new Blob(['x'], { type: 'image/webp' });

it('explains a used-up free limit', async () => {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{}', { status: 429 })),
  );
  await expect(describePhoto(photo)).rejects.toThrow(/free Gemini limit/);
});

it('tries the next model when one is missing', async () => {
  const ok = JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"name":"Red saree"}' }] } }] });
  const f = vi
    .fn()
    .mockResolvedValueOnce(new Response('{}', { status: 404 }))
    .mockResolvedValueOnce(new Response(ok));
  vi.stubGlobal('fetch', f);
  expect(await describePhoto(photo)).toEqual({ name: 'Red saree' });
  expect(f).toHaveBeenCalledTimes(2);
});

describe('AI outfits and trips', () => {
  const piece = (id: string, category: Item['category'], over: Partial<Item> = {}): Item => ({
    id,
    name: id,
    category,
    kind: category,
    colour: '#112233',
    pattern: 'plain',
    fabric: '',
    seasons: ['summer'],
    occasions: ['casual'],
    favourite: false,
    inLaundry: false,
    worn: [],
    createdAt: '2026-01-01',
    ...over,
  });
  const items = [
    piece('washing', 'top', { inLaundry: true }),
    piece('shirt', 'top'),
    piece('jeans', 'bottom'),
    piece('gown', 'dress'),
    piece('tee', 'top'),
  ];

  it('numbers only pieces that can be worn', () => {
    const p = outfitPrompt(items, { occasion: 'casual', season: 'summer', said: '' });
    expect(p).toContain('1. shirt');
    expect(p).not.toContain('washing');
  });
  it('keeps complete looks made from owned pieces and drops the rest', () => {
    const reply =
      '```json\n{"looks":[{"pieces":[1,2,99],"why":"Easy"},{"pieces":[1]},{"pieces":[3,1,2]},{"pieces":[1,4,2]},{"pieces":"1"}]}\n```';
    expect(parseOutfits(reply, items)).toEqual([
      { itemIds: ['shirt', 'jeans'], why: 'Easy' },
      { itemIds: ['gown'], why: undefined },
      { itemIds: ['shirt', 'jeans'], why: undefined },
    ]);
    expect(parseOutfits('sorry', items)).toEqual([]);
  });
  it('reads a trip, ignoring days outside it', () => {
    const reply =
      '{"days":[{"day":2,"occasion":"dinner","pieces":[3]},{"day":1,"occasion":"nope","pieces":[1,2]},{"day":9,"pieces":[3]}],"extras":["umbrella","umbrella",4]}';
    expect(parseTrip(reply, items, 3)).toEqual({
      plan: [
        { day: 1, occasion: 'casual', itemIds: ['shirt', 'jeans'] },
        { day: 2, occasion: 'dinner', itemIds: ['gown'] },
      ],
      extras: ['umbrella'],
    });
    expect(parseTrip('{"days":[]}', items, 3)).toBeNull();
  });
});

describe('ironed shots', () => {
  const photo = new Blob(['photo'], { type: 'image/jpeg' });
  it('sends one request and returns the picture', async () => {
    const f = vi.fn(async () =>
      Response.json({
        steps: [
          { type: 'thought' },
          {
            type: 'model_output',
            content: [{ type: 'text' }, { type: 'image', mime_type: 'image/jpeg', data: btoa('ironed') }],
          },
        ],
      }),
    );
    vi.stubGlobal('fetch', f);
    expect(await (await ironedShot(photo)).text()).toBe('ironed');
    expect(f).toHaveBeenCalledTimes(1);
  });
  it.each([
    [429, 'billing'],
    [500, 'isn’t answering'],
    [200, 'didn’t return a picture'],
  ])('never retries a paid request (%i)', async (status, message) => {
    const f = vi.fn(async () => Response.json({}, { status }));
    vi.stubGlobal('fetch', f);
    await expect(ironedShot(photo)).rejects.toThrow(message);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
