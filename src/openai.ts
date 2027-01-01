// The two requests the app makes to OpenAI, straight from this device with the owner's own key.
import {
  CATEGORIES, COLOURS, MATERIALS, OCCASIONS, PATTERNS, TYPES, VIEWS, nameCase, typeIn,
  type Colour, type Detail, type Found, type FoundItem, type Garment, type Occasion, type View, type Warmth,
} from './model'
import { isOnline } from './pretend'
import { DETAILS_PROMPT, FLATLAY_PROMPT, IN_ORDER_PROMPT, ITEMS_PROMPT, MATCH_PROMPT, OUTFITS_PROMPT, WORN_PROMPT, onlyText } from './prompt'

const API = 'https://api.openai.com/v1'
export const DETAILS_MODEL = 'gpt-6-luna'
export const FLATLAY_MODEL = 'gpt-image-2.6-sunburst'

/** Dollars per million tokens, as listed in December 2026. Only used for the estimate in Settings. */
const PRICE = { details: { in: 0.1, out: 0.5 }, flatlay: { in: 8, out: 30 } }

export type Trouble =
  | 'key' // the key is wrong or was removed
  | 'credit' // nothing left to spend
  | 'access' // the account or key may not use this model
  | 'busy' // worth trying again shortly
  | 'network' // no answer: it may or may not have arrived
  | 'other'

export class AiError extends Error {
  kind: Trouble
  constructor(kind: Trouble, message: string) {
    super(message)
    this.kind = kind
  }
}

async function ask(path: string, key: string, init: RequestInit, seconds: number) {
  let res: Response
  let body: any
  if (!isOnline()) throw new AiError('network', 'OpenAI did not answer.')
  try {
    res = await fetch(`${API}/${path}`, {
      ...init,
      headers: { ...init.headers, authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(seconds * 1000),
    })
    body = await res.json().catch(() => null)
  } catch {
    throw new AiError('network', 'OpenAI did not answer.')
  }
  if (res.ok && body) return body
  throw explainRefusal(res.status, body?.error)
}

function explainRefusal(status: number, e?: { code?: string; type?: string; message?: string }): AiError {
  const code = `${e?.code ?? ''} ${e?.type ?? ''}`
  if (status === 401) return new AiError('key', 'OpenAI did not accept the key. Check it in Settings.')
  if (/insufficient_quota|billing/.test(code))
    return new AiError('credit', 'Your OpenAI account has no credit left, or has reached its limit.')
  if (status === 403 && /verif/i.test(e?.message ?? ''))
    return new AiError('access', 'OpenAI wants you to verify your organisation before it makes pictures. Do that in your OpenAI account settings. It can take a while to take effect.')
  if (status === 403 || status === 404)
    return new AiError('access', `This key may not use a model the app needs. OpenAI says: ${e?.message ?? status}`)
  if (status === 429 || status >= 500) return new AiError('busy', 'OpenAI is busy.')
  if (/moderation|safety/.test(code)) return new AiError('other', 'OpenAI declined this picture.')
  return new AiError('other', `OpenAI says: ${e?.message ?? `error ${status}`}`)
}

/** Checks a key without spending anything. */
export async function testKey(key: string) {
  try {
    await ask('models', key, {}, 20)
  } catch (e) {
    // A key limited to certain requests may not list models, but can still be good for the app.
    if (!(e instanceof AiError && e.kind === 'access')) throw e
  }
}

const cost = (kind: keyof typeof PRICE, usage?: { input_tokens?: number; output_tokens?: number }) =>
  ((usage?.input_tokens ?? 0) * PRICE[kind].in + (usage?.output_tokens ?? 0) * PRICE[kind].out) / 1e6

const keys = <K extends string>(o: Record<K, unknown>) => Object.keys(o) as K[]

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['is_clothing', 'view', 'name', 'category', 'type', 'colours', 'pattern', 'material', 'warmth', 'occasions', 'rain', 'items'],
  properties: {
    is_clothing: { type: 'boolean' },
    view: { type: 'string', enum: keys(VIEWS) },
    name: { type: 'string' },
    category: { type: 'string', enum: keys(CATEGORIES) },
    type: { type: 'string', enum: [...new Set(Object.values(TYPES).flatMap(keys))] },
    colours: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['colour', 'share'],
        properties: { colour: { type: 'string', enum: keys(COLOURS) }, share: { type: 'number' } },
      },
    },
    pattern: { type: 'string', enum: keys(PATTERNS) },
    material: { type: 'string', enum: keys(MATERIALS) },
    warmth: { type: 'integer', enum: [1, 2, 3] },
    occasions: { type: 'array', items: { type: 'string', enum: keys(OCCASIONS) } },
    rain: { type: 'boolean' },
    items: { type: 'integer' },
  },
}

export interface Seen {
  isClothing: boolean
  /** The photo shows more than one thing that could be an item */
  several: boolean
  view: View
  details: Pick<Garment, Detail>
  dollars: number
}

const SEVERAL = {
  type: 'object',
  additionalProperties: false,
  required: ['worn', 'occasions', 'items'],
  properties: {
    worn: { type: 'boolean' },
    occasions: { type: 'array', items: { type: 'string', enum: keys(OCCASIONS) } },
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'category', 'type', 'colour', 'pattern', 'box', 'on'],
        properties: {
          name: { type: 'string' },
          category: SCHEMA.properties.category,
          type: SCHEMA.properties.type,
          colour: { type: 'string', enum: keys(COLOURS) },
          pattern: SCHEMA.properties.pattern,
          box: { type: 'array', items: { type: 'number' } },
          on: { type: ['integer', 'null'] },
        },
      },
    },
  },
}

/** Asks about one photo, and answers with the texts that came back. */
async function askAbout(photo: Blob, key: string, text: string, name: string, schema: object) {
  const body = await ask(
    'responses',
    key,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: DETAILS_MODEL,
        store: false,
        reasoning: { effort: 'low' },
        input: [
          {
            role: 'user',
            content: [
              { type: 'input_text', text },
              { type: 'input_image', image_url: await dataUrl(photo), detail: 'high' },
            ],
          },
        ],
        text: { format: { type: 'json_schema', name, strict: true, schema } },
      }),
    },
    90,
  )
  return { texts: textsOf(body), dollars: cost('details', body.usage) }
}

/** `only` names the thing that is meant, when the photo shows more. */
export async function seeDetails(photo: Blob, key: string, only?: string): Promise<Seen> {
  const { texts, dollars } = await askAbout(photo, key, DETAILS_PROMPT + onlyText('only', only), 'garment', SCHEMA)
  for (const text of texts) {
    const seen = tidy(text)
    if (seen) return { ...seen, dollars }
  }
  throw new AiError('other', 'OpenAI could not describe this photo.')
}

/** Every separate thing in a photo that shows several */
export async function findItems(photo: Blob, key: string): Promise<{ found: Omit<Found, 'then'>; dollars: number }> {
  const { texts, dollars } = await askAbout(photo, key, ITEMS_PROMPT, 'items', SEVERAL)
  for (const text of texts) {
    const found = readFound(text)
    if (found) return { found, dollars }
  }
  throw new AiError('other', 'OpenAI could not tell the items in this photo apart.')
}

/** An answer can hold more than one message. The last comes first. */
const textsOf = (body: any): string[] =>
  (body.output ?? [])
    .flatMap((o: any) => (o.type === 'message' ? (o.content ?? []).filter((c: any) => c.type === 'output_text').map((c: any) => c.text) : []))
    .reverse()

/** Asks for outfits from a list of items. Whoever calls this checks the answer. */
export async function dressMe(wish: { event: string; weather: string; items: string[]; about?: string }, key: string): Promise<{ answer: unknown; dollars: number }> {
  const list = wish.items.map((item, i) => `${i + 1}. ${item}`).join('\n')
  const outfit = {
    type: 'object',
    additionalProperties: false,
    required: ['items', 'why'],
    properties: { items: { type: 'array', items: { type: 'integer' } }, why: { type: 'string' } },
  }
  const body = await ask(
    'responses',
    key,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: DETAILS_MODEL,
        store: false,
        reasoning: { effort: 'low' },
        input: `${OUTFITS_PROMPT}\n\nEvent: ${wish.event}\nWeather: ${wish.weather}${wish.about ? `\nThe wearer: ${wish.about}` : ''}\nItems:\n${list}`,
        text: {
          format: {
            type: 'json_schema',
            name: 'outfits',
            strict: true,
            schema: { type: 'object', additionalProperties: false, required: ['outfits'], properties: { outfits: { type: 'array', items: outfit } } },
          },
        },
      }),
    },
    90,
  )
  for (const text of textsOf(body)) {
    try {
      const answer = JSON.parse(text)
      if (answer?.outfits) return { answer, dollars: cost('details', body.usage) }
    } catch {
      // Not the message with the answer
    }
  }
  throw new AiError('other', 'OpenAI could not put an outfit together.')
}

/** Asks which photos of a numbered overview show the same item. Whoever calls this checks the answer. */
export async function matchPhotos(picture: Blob, count: number, ordered: boolean, key: string): Promise<{ answer: unknown; dollars: number }> {
  const object = (properties: Record<string, unknown>) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties })
  const item = object({
    photos: { type: 'array', items: object({ n: { type: 'integer' }, view: { type: 'string', enum: ['front', 'back', 'other'] } }) },
    sure: { type: 'boolean' },
    category: { type: 'string', enum: keys(CATEGORIES) },
    colour: { type: 'string', enum: keys(COLOURS) },
    name: { type: 'string' },
  })
  const body = await ask(
    'responses',
    key,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        model: DETAILS_MODEL,
        store: false,
        reasoning: { effort: 'low' },
        input: [
          {
            role: 'user',
            content: [
              { type: 'input_text', text: `${MATCH_PROMPT}${ordered ? `\n${IN_ORDER_PROMPT}` : ''}\nThere are ${count} photos.` },
              { type: 'input_image', image_url: await dataUrl(picture), detail: 'high' },
            ],
          },
        ],
        text: { format: { type: 'json_schema', name: 'matches', strict: true, schema: object({ items: { type: 'array', items: item } }) } },
      }),
    },
    150,
  )
  for (const text of textsOf(body)) {
    try {
      const answer = JSON.parse(text)
      if (answer?.items) return { answer, dollars: cost('details', body.usage) }
    } catch {
      // Not the message with the answer
    }
  }
  throw new AiError('other', 'OpenAI could not compare the photos.')
}

const WORN = {
  type: 'object',
  additionalProperties: false,
  required: ['rows'],
  properties: {
    rows: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['n', 'is', 'sure', 'also'],
        properties: { n: { type: 'integer' }, is: { type: ['string', 'null'] }, sure: { type: 'boolean' }, also: { type: 'array', items: { type: 'string' } } },
      },
    },
  },
}
/** Asks which of the owner's things are worn. Whoever calls this checks the answer. */
export async function findWorn(picture: Blob, key: string): Promise<{ answer: unknown; dollars: number }> {
  const { texts, dollars } = await askAbout(picture, key, WORN_PROMPT, 'worn', WORN)
  for (const text of texts) {
    try {
      const answer = JSON.parse(text)
      if (answer?.rows) return { answer, dollars }
    } catch {
      // Not the message with the answer
    }
  }
  throw new AiError('other', 'OpenAI could not compare this photo with your wardrobe.')
}

const plain = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^a-z]/g, '')

/** Besides the largest colour, only those that cover more than this percentage of the item count. */
const MIN_SHARE = 30

function mainColours(found: unknown): Colour[] {
  if (!Array.isArray(found)) return []
  const shares = new Map<Colour, number>()
  for (const f of found) {
    // A helper on the PC that has not been updated yet sends names without shares.
    const colour = plain(typeof f === 'string' ? f : f?.colour) as Colour
    const share = typeof f === 'string' ? 100 - shares.size : Number(f?.share)
    if (Object.hasOwn(COLOURS, colour) && share > 0) shares.set(colour, (shares.get(colour) ?? 0) + share)
  }
  // Some answers give fractions of one.
  const whole = Math.max(0, ...shares.values()) <= 1 ? 100 : 1
  return [...shares]
    .sort((a, b) => b[1] - a[1])
    .filter(([, share], i) => i === 0 || share * whole > MIN_SHARE)
    .map(([colour]) => colour)
}

/** Keeps only values the app knows, whatever came back. Also used for answers from the PC. */
export function tidy(text: string): Omit<Seen, 'dollars'> | null {
  try {
    const a = JSON.parse(text)
    // The PC's answers are free text, so "Light blue" and "colour-block" are understood too.
    const one = <K extends string>(v: unknown, known: Record<K, unknown>) => {
      const k = plain(v) as K
      return Object.hasOwn(known, k) ? k : null
    }
    const category = one(a.category, CATEGORIES)
    if (!category) return null
    return {
      isClothing: a.is_clothing !== false,
      several: a.is_clothing !== false && Number(a.items) > 1,
      view: a.is_clothing !== false && Object.hasOwn(VIEWS, a.view) ? (a.view as View) : 'other',
      details: {
        name: nameCase(String(a.name ?? '').trim().slice(0, 80)),
        category,
        type: typeIn(category, a.type),
        colours: mainColours(a.colours),
        pattern: one(a.pattern, PATTERNS),
        material: one(a.material, MATERIALS),
        warmth: [1, 2, 3].includes(a.warmth) ? (a.warmth as Warmth) : null,
        occasions: Array.isArray(a.occasions) ? [...new Set(a.occasions.flatMap((o: unknown) => one(o, OCCASIONS) ?? []))] as Occasion[] : [],
        rain: a.rain === true,
      },
    }
  } catch {
    return null
  }
}

/** Nobody lays out more than this for one photo, and each costs a flat-lay. */
const MOST_FOUND = 20
/** Takes what can be used from an answer about several things. null if it is not one at all. */
export function readFound(text: string): Omit<Found, 'then'> | null {
  try {
    const a = JSON.parse(text)
    if (!Array.isArray(a.items)) return null
    const one = <K extends string>(v: unknown, known: Record<K, unknown>) => {
      const k = plain(v) as K
      return Object.hasOwn(known, k) ? k : null
    }
    const places: number[] = [] // where each that can be used was in the answer
    const items = a.items.slice(0, MOST_FOUND).flatMap((i: any, place: number): FoundItem[] => {
      const category = one(i?.category, CATEGORIES)
      const sides: number[] = Array.isArray(i?.box) ? i.box.map((n: unknown) => Math.min(100, Math.max(0, Number(n)))) : []
      if (!category || sides.length !== 4 || !sides.every(Number.isFinite)) return []
      const [left, top, right, bottom] = sides
      if (right - left < 1 || bottom - top < 1) return []
      const name = nameCase(String(i.name ?? '').trim().slice(0, 80))
      places.push(place)
      return [{ name: name || 'New Item', category, type: typeIn(category, i.type), colour: one(i.colour, COLOURS), pattern: one(i.pattern, PATTERNS), box: [left, top, right, bottom] }]
    })
    // What is attached to something else belongs to that: a keyring to its bag.
    const on = items.map((_: FoundItem, n: number) => places.indexOf(Number(a.items[places[n]].on ?? 0) - 1))
    items.forEach((i: FoundItem, n: number) => {
      if (on[n] >= 0 && on[n] !== n && on[on[n]] < 0) i.on = on[n]
    })
    return { items, worn: a.worn === true, occasions: Array.isArray(a.occasions) ? [...new Set(a.occasions.flatMap((o: unknown) => one(o, OCCASIONS) ?? []))] as Occasion[] : [] }
  } catch {
    return null
  }
}

export async function drawFlatlay(photo: Blob, key: string, only?: string): Promise<{ picture: Blob; dollars: number }> {
  const form = new FormData()
  form.append('model', FLATLAY_MODEL)
  form.append('image[]', photo, 'garment.jpg')
  form.append('prompt', FLATLAY_PROMPT + onlyText('drawOnly', only))
  form.append('size', '1024x1536')
  form.append('quality', 'medium')
  form.append('background', 'opaque')
  form.append('output_format', 'jpeg')
  form.append('output_compression', '92')
  const body = await ask('images/edits', key, { method: 'POST', body: form }, 300)
  const b64 = body.data?.[0]?.b64_json
  if (!b64) throw new AiError('other', 'OpenAI sent no picture.')
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))
  return { picture: new Blob([bytes], { type: 'image/jpeg' }), dollars: cost('flatlay', body.usage) }
}

const dataUrl = (blob: Blob) =>
  new Promise<string>((yes, no) => {
    const r = new FileReader()
    r.onload = () => yes(r.result as string)
    r.onerror = () => no(new AiError('other', 'The photo could not be read.'))
    r.readAsDataURL(blob)
  })
