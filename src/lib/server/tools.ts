import type { McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { colourName } from '../colour';
import { stamp, type StoredItem } from '../db';
import type { Remote } from '../drive';
import type { Wardrobe } from '../merge';
import { outfits, planTrip } from '../stylist';
import { CATEGORIES, OCCASIONS, SEASONS } from '../types';
import { costPerWear, duplicates, gaps, isActive, search, unworn } from '../wardrobe';

const id = z.string().min(1).max(100);
const ids = z.array(id).min(1).max(30);
const day = z.iso.date().describe('YYYY-MM-DD, in the person’s own time zone');
const occasion = z.enum(OCCASIONS);
const season = z.enum(SEASONS);
const words = z.string().trim().min(1).max(80);

/** A problem the AI can explain or fix, such as a wrong id. */
class ToolError extends Error {}

const brief = (i: StoredItem) => ({
  id: i.id, name: i.name, category: i.category, kind: i.kind, colour: colourName(i.colour), pattern: i.pattern, fabric: i.fabric, seasons: i.seasons, occasions: i.occasions,
  favourite: i.favourite, in_laundry: i.inLaundry, times_worn: i.worn.length, last_worn: i.worn.at(-1) ?? null, ...(i.price !== undefined && { price: i.price }), ...(i.unsorted && { needs_details: true }), ...(i.deletedAt && { in_bin: true }),
});

export function addTools(server: McpServer, drive: Remote) {
  const read = async () => {
    const found = await drive.read();
    if (!found) throw new ToolError('This account has no wardrobe yet. Open Everworn, go to Settings and connect Google Drive first.');
    return found;
  };
  /** Applies a change to the latest wardrobe, starting over if another device saved in between. */
  const change = async <T>(work: (w: Wardrobe) => T) => {
    for (let n = 0; n < 5; n++) {
      const { wardrobe, revision } = await read();
      const result = work(wardrobe);
      if (await drive.write(wardrobe, revision)) return result;
    }
    throw new ToolError('Another device is saving right now. Try again in a moment.');
  };
  const pick = (w: Wardrobe, wanted: string[]) =>
    [...new Set(wanted)].map((x) => {
      const item = w.items.find((i) => i.id === x);
      if (!item) throw new ToolError(`No piece has the id ${x}. Use search_wardrobe to find the right id.`);
      return item;
    });
  const owned = (w: Wardrobe, wanted: string[]) =>
    pick(w, wanted).map((i) => {
      if (!isActive(i)) throw new ToolError(`${i.name} is in the bin. Restore it first.`);
      return i;
    });
  const touch = (r: { updatedAt?: string }) => { r.updatedAt = stamp(r.updatedAt); };
  const newRecord = () => ({ id: crypto.randomUUID(), updatedAt: stamp() });

  const reply = (data: unknown) => ({ content: [{ type: 'text' as const, text: JSON.stringify(data) }] });
  const safely = <A>(work: (a: A) => Promise<{ content: ({ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string })[] }>) => async (a: A) => {
    try {
      return await work(a);
    } catch (e) {
      return { content: [{ type: 'text' as const, text: (e as Error).message }], isError: true };
    }
  };
  const look = { readOnlyHint: true, openWorldHint: false };
  const edit = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false };
  const make = { ...edit, idempotentHint: false };

  server.registerTool('search_wardrobe', {
    title: 'Search the wardrobe',
    description: 'Finds pieces the person owns. Leave everything out to list them all. Returns ids that the other tools need.',
    inputSchema: z.object({ query: z.string().max(100).optional().describe('Words from the name, colour, fabric or type'), category: z.enum(CATEGORIES).optional(), occasion: occasion.optional(), season: season.optional(), favourites: z.boolean().optional(), needs_details: z.boolean().optional().describe('Only pieces still waiting to be named and tagged'), in_bin: z.boolean().optional(), offset: z.number().int().min(0).default(0) }),
    annotations: look,
  }, safely(async ({ needs_details, in_bin, offset, ...f }) => {
    const { wardrobe } = await read();
    const all = in_bin ? wardrobe.items.filter((i) => !isActive(i)) : (search(wardrobe.items, f) as StoredItem[]);
    const found = needs_details ? all.filter((i) => i.unsorted) : all;
    return reply({ total: found.length, pieces: found.slice(offset, offset + 100).map(brief), ...(found.length > offset + 100 && { next_offset: offset + 100 }) });
  }));

  server.registerTool('see_piece', {
    title: 'See a piece',
    description: 'Shows the photo and details of one piece. Use it before naming or tagging a piece that needs details.',
    inputSchema: z.object({ id }),
    annotations: look,
  }, safely(async ({ id }) => {
    const [item] = pick((await read()).wardrobe, [id]);
    const file = (await drive.photos()).get(id)?.cutout;
    const text = { type: 'text' as const, text: JSON.stringify(brief(item)) };
    if (!file) return { content: [text] };
    const photo = await drive.download(file);
    return { content: [text, { type: 'image' as const, data: Buffer.from(await photo.arrayBuffer()).toString('base64'), mimeType: photo.type }] };
  }));

  server.registerTool('update_piece', {
    title: 'Edit a piece',
    description: 'Changes the name, tags, favourite or laundry status of one piece. Only send what should change. Don’t use brand names in the name.',
    inputSchema: z.object({ id, name: words.optional(), category: z.enum(CATEGORIES).optional(), kind: words.optional().describe('One or two words, such as shirt or saree'), colour: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional().describe('Main colour as #rrggbb'), pattern: words.optional(), fabric: words.optional(), seasons: z.array(season).min(1).optional(), occasions: z.array(occasion).min(1).optional(), price: z.number().min(0).max(1e9).optional(), favourite: z.boolean().optional(), in_laundry: z.boolean().optional() }),
    annotations: edit,
  }, safely(async ({ id, in_laundry, colour, ...fields }) => reply(await change((w) => {
    const [item] = owned(w, [id]);
    Object.assign(item, JSON.parse(JSON.stringify(fields)), colour && { colour: colour.toLowerCase() }, in_laundry !== undefined && { inLaundry: in_laundry });
    if (item.unsorted && item.seasons.length && item.occasions.length) delete item.unsorted;
    touch(item);
    return brief(item);
  }))));

  server.registerTool('mark_worn', {
    title: 'Record a wear',
    description: 'Records that pieces were worn on a day, or removes that record.',
    inputSchema: z.object({ ids, date: day, undo: z.boolean().default(false) }),
    annotations: edit,
  }, safely(async ({ ids, date, undo }) => reply(await change((w) => owned(w, ids).map((i) => {
    i.worn = undo ? i.worn.filter((d) => d !== date) : [...new Set([...i.worn, date])].sort();
    touch(i);
    return { name: i.name, times_worn: i.worn.length };
  })))));

  server.registerTool('move_to_bin', {
    title: 'Move pieces to the bin',
    description: 'Puts pieces in the bin, where the person can still get them back. Ask them first.',
    inputSchema: z.object({ ids }),
    annotations: { ...edit, destructiveHint: true },
  }, safely(async ({ ids }) => reply(await change((w) => owned(w, ids).map((i) => { i.deletedAt = new Date().toISOString(); touch(i); return i.name; })))));

  server.registerTool('restore_from_bin', {
    title: 'Restore pieces from the bin',
    description: 'Puts pieces from the bin back in the wardrobe.',
    inputSchema: z.object({ ids }),
    annotations: edit,
  }, safely(async ({ ids }) => reply(await change((w) => pick(w, ids).map((i) => { delete i.deletedAt; touch(i); return i.name; })))));

  server.registerTool('suggest_outfits', {
    title: 'Suggest outfits',
    description: 'Makes complete looks from clean pieces that suit the occasion and season, best colour match first. You can also build your own look from search_wardrobe.',
    inputSchema: z.object({ occasion, season, limit: z.number().int().min(1).max(10).default(3) }),
    annotations: look,
  }, safely(async ({ limit, ...b }) => {
    const { items } = (await read()).wardrobe;
    const looks = outfits(items, b, limit).map((o) => o.itemIds.map((x) => ({ id: x, name: items.find((i) => i.id === x)!.name })));
    return reply(looks.length ? { looks } : { looks, note: 'No complete look fits. It needs a top and bottoms, or a dress, tagged with this occasion and season and not in the laundry.' });
  }));

  server.registerTool('save_look', {
    title: 'Save a look',
    description: 'Saves a set of pieces as a named look.',
    inputSchema: z.object({ name: words, ids }),
    annotations: make,
  }, safely(async ({ name, ids }) => reply(await change((w) => {
    const saved = { ...newRecord(), name, itemIds: owned(w, ids).map((i) => i.id), createdAt: new Date().toISOString() };
    w.looks.push(saved);
    return { id: saved.id, name };
  }))));

  server.registerTool('plan_day', {
    title: 'Plan a day',
    description: 'Puts an outfit on the calendar for one day, replacing any plan already there.',
    inputSchema: z.object({ date: day, ids, note: words.optional() }),
    annotations: edit,
  }, safely(async ({ date, ids, note }) => reply(await change((w) => {
    const pieces = owned(w, ids);
    const old = w.plans.find((p) => p.id === date);
    const last = w.gone.find((g) => g.id === date)?.at;
    w.plans = [...w.plans.filter((p) => p !== old), { id: date, itemIds: pieces.map((i) => i.id), ...(note && { note }), updatedAt: stamp(old?.updatedAt ?? last) }];
    return { date, pieces: pieces.map((i) => i.name) };
  }))));

  server.registerTool('plan_trip', {
    title: 'Plan a trip',
    description: 'Creates a trip with a look for each day and one packing list. Everworn chooses the looks unless you give them in `days_plan`.',
    inputSchema: z.object({ destination: words, start: day, days: z.number().int().min(1).max(21), season, occasions: z.array(occasion).min(1), days_plan: z.array(z.object({ day: z.number().int().min(1).max(21), occasion, ids })).max(21).optional(), extras: z.array(words).max(20).optional().describe('Things to bring that aren’t in the wardrobe') }),
    annotations: make,
  }, safely(async ({ destination, start, days, season, occasions, days_plan, extras }) => reply(await change((w) => {
    const plan = days_plan?.length
      ? [...new Map(days_plan.filter((d) => d.day <= days).map((d) => [d.day, { day: d.day, occasion: d.occasion, itemIds: owned(w, d.ids).map((i) => i.id) }])).values()].sort((a, b) => a.day - b.day)
      : planTrip(w.items, { days, season, occasions }).days;
    if (!plan.length) throw new ToolError('No complete look fits these plans, so there is nothing to pack yet.');
    w.trips.push({ ...newRecord(), destination, start, days, season, occasions: [...new Set(occasions)], plan, packed: [], ...(extras?.length && { extras: [...new Set(extras)] }) });
    const name = (x: string) => w.items.find((i) => i.id === x)?.name;
    return { days: plan.map((d) => ({ day: d.day, occasion: d.occasion, pieces: d.itemIds.map(name) })), packing: [...new Set(plan.flatMap((d) => d.itemIds))].map(name), extras };
  }))));

  server.registerTool('list_plans', {
    title: 'List looks, plans and trips',
    description: 'Lists saved looks, planned days and trips.',
    inputSchema: z.object({}),
    annotations: look,
  }, safely(async () => {
    const { items, looks, plans, trips } = (await read()).wardrobe;
    const named = (list: string[]) => list.map((x) => items.find((i) => i.id === x)?.name ?? 'a sample or removed piece');
    return reply({ looks: looks.map((l) => ({ id: l.id, name: l.name, pieces: named(l.itemIds) })), days: plans.map((p) => ({ date: p.id, pieces: named(p.itemIds) })), trips: trips.map((t) => ({ destination: t.destination, start: t.start, days: t.days, looks: t.plan.map((d) => ({ day: d.day, occasion: d.occasion, pieces: named(d.itemIds) })), extras: t.extras ?? [] })) });
  }));

  server.registerTool('wardrobe_insights', {
    title: 'Wardrobe insights',
    description: 'Finds near-duplicates, pieces not worn for 90 days, what is missing for each occasion, and the cost of each wear.',
    inputSchema: z.object({ today: day }),
    annotations: look,
  }, safely(async ({ today }) => {
    const items = (await read()).wardrobe.items.filter((i) => isActive(i) && !i.unsorted);
    return reply({
      near_duplicates: duplicates(items).map((p) => p.map((i) => ({ id: i.id, name: i.name }))),
      not_worn_for_90_days: unworn(items, today).map((i) => ({ id: i.id, name: i.name })),
      missing: gaps(items),
      cost_per_wear: items.filter((i) => i.price !== undefined && i.worn.length).map((i) => ({ name: i.name, cost: Math.round(costPerWear(i)!) })).sort((a, b) => b.cost - a.cost).slice(0, 20),
    });
  }));
}
