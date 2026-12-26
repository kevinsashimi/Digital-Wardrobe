// The two requests the app makes to OpenAI, straight from this device with the owner's own key.
import {
  CATEGORIES, COLOURS, OCCASIONS, PATTERNS,
  type Category, type Colour, type Detail, type Garment, type Occasion, type Pattern, type Warmth,
} from './model'
import { FLATLAY_PROMPT } from './prompt'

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
  required: ['is_clothing', 'name', 'category', 'colours', 'pattern', 'warmth', 'occasions', 'rain'],
  properties: {
    is_clothing: { type: 'boolean' },
    name: { type: 'string' },
    category: { type: 'string', enum: keys(CATEGORIES) },
    colours: { type: 'array', items: { type: 'string', enum: keys(COLOURS) } },
    pattern: { type: 'string', enum: keys(PATTERNS) },
    warmth: { type: 'integer', enum: [1, 2, 3] },
    occasions: { type: 'array', items: { type: 'string', enum: keys(OCCASIONS) } },
    rain: { type: 'boolean' },
  },
}

const DETAILS_PROMPT = `This photo shows one item from a personal wardrobe. Describe the main garment, shoes or accessory only. Ignore the background, hanger, surface and any person.
- is_clothing: false if there is no garment, footwear or wearable accessory. Then give your best guess for the rest.
- name: 2 to 4 plain words in British English, such as "Navy striped tee". No brand unless it is clearly readable.
- category: onepieces are dresses and jumpsuits. outerwear is worn over other clothes, such as jackets and coats. accessories include bags, hats, belts and scarves.
- colours: the 1 to 3 main colours of the item, largest area first. Allow for dim or warm lighting, and look carefully at black against navy.
- pattern: graphic means a printed picture, logo or text that stands out.
- warmth: 1 light, for hot days. 2 medium. 3 warm, for cold days.
- occasions: every one it suits. work is a business-casual office. smart is dinners and formal events. sport is exercise.
- rain: true only if it would keep the wearer dry or is not harmed by rain.`

export interface Seen {
  isClothing: boolean
  details: Pick<Garment, Detail>
  dollars: number
}

export async function seeDetails(photo: Blob, key: string): Promise<Seen> {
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
              { type: 'input_text', text: DETAILS_PROMPT },
              { type: 'input_image', image_url: await dataUrl(photo), detail: 'high' },
            ],
          },
        ],
        text: { format: { type: 'json_schema', name: 'garment', strict: true, schema: SCHEMA } },
      }),
    },
    90,
  )
  // An answer can hold more than one message, so take the last that fits.
  const texts: string[] = (body.output ?? []).flatMap((o: any) =>
    o.type === 'message' ? (o.content ?? []).filter((c: any) => c.type === 'output_text').map((c: any) => c.text) : [],
  )
  for (const text of texts.reverse()) {
    const seen = tidy(text)
    if (seen) return { ...seen, dollars: cost('details', body.usage) }
  }
  throw new AiError('other', 'OpenAI could not describe this photo.')
}

/** Keeps only values the app knows, whatever came back. */
function tidy(text: string): Omit<Seen, 'dollars'> | null {
  try {
    const a = JSON.parse(text)
    const list = <K extends string>(v: unknown, known: K[]) =>
      Array.isArray(v) ? [...new Set(v)].filter((x): x is K => known.includes(x as K)) : []
    if (!keys(CATEGORIES).includes(a.category)) return null
    return {
      isClothing: a.is_clothing !== false,
      details: {
        name: String(a.name ?? '').trim().slice(0, 80),
        category: a.category as Category,
        colours: list<Colour>(a.colours, keys(COLOURS)).slice(0, 3),
        pattern: keys(PATTERNS).includes(a.pattern) ? (a.pattern as Pattern) : null,
        warmth: [1, 2, 3].includes(a.warmth) ? (a.warmth as Warmth) : null,
        occasions: list<Occasion>(a.occasions, keys(OCCASIONS)),
        rain: a.rain === true,
      },
    }
  } catch {
    return null
  }
}

export async function drawFlatlay(photo: Blob, key: string): Promise<{ picture: Blob; dollars: number }> {
  const form = new FormData()
  form.append('model', FLATLAY_MODEL)
  form.append('image[]', photo, 'garment.jpg')
  form.append('prompt', FLATLAY_PROMPT)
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
