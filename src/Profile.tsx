// What the owner says about themselves, with an outfit from their own wardrobe that shows what it does.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Board } from './Board'
import { liveGarments, saveProfile } from './db'
import { missingText } from './Idea'
import { slotOf, suggest } from './match'
import { useProfile } from './mine'
import { CATEGORIES, COLOURS, TYPES, type Category, type Colour, type Garment } from './model'
import { back, go } from './router'
import { useStored } from './store'
import { CLIMATES, FEELS, GENDERS, LIKES, STYLES, WORK, guides, isStyle, summary, tasteOf, told, tooStrict, type Profile, type Style } from './taste'
import { Waiting } from './Trouble'
import { Bar, Chance, Chips, Tick, toggle } from './ui'

const Next = () => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    <path d="m9.500 5 7 7-7 7" />
  </svg>
)

/** The way in, at the top of Settings */
export function ProfileCard() {
  const p = useProfile()
  if (!p) return null
  const name = p.name.trim()
  return (
    <button className="profile-card" onClick={() => go('profile')}>
      <span className="face" aria-hidden="true">
        {name ? (
          [...name][0].toLocaleUpperCase()
        ) : (
          <svg viewBox="0 0 24 24" className="line">
            <circle cx="12" cy="8.500" r="3.800" />
            <path d="M4.500 20c.6-4 3.600-6 7.500-6s6.900 2 7.500 6" />
          </svg>
        )}
      </span>
      <span>
        <b>{name || 'Profile'}</b>
        <small>{summary(p) || (name ? 'Your profile' : 'Your climate, style and colours, for ideas that suit you better')}</small>
      </span>
      <Next />
    </button>
  )
}

export function ProfileScreen() {
  const stored = useProfile()
  const all = useStored(liveGarments)
  const leave = () => back('settings')
  useEffect(() => {
    scrollTo(0, 0)
  }, [!stored || !all])
  if (!stored || !all) return <Waiting title="Profile" onBack={leave} />
  return <Page stored={stored} all={all} onBack={leave} />
}

const COLOUR_ORDER: Colour[] = ['white', 'cream', 'beige', 'brown', 'grey', 'black', 'navy', 'blue', 'lightblue', 'green', 'olive', 'yellow', 'orange', 'red', 'burgundy', 'pink', 'purple', 'metallic']

function Page({ stored, all, onBack }: { stored: Profile; all: Garment[]; onBack: () => void }) {
  // Changed here first, so that typing never waits for the storage.
  const [p, setP] = useState(stored)
  const now = useRef(p)
  const [turn, setTurn] = useState(0)
  const [open, setOpen] = useState<Category | null>(null)
  const change = (part: Partial<Profile>, show = 0) => {
    now.current = { ...now.current, ...part }
    setP(now.current)
    setTurn(show)
    saveProfile(now.current).catch(() => {})
  }
  const one = <F extends 'gender' | 'climate' | 'feel' | 'patterns' | 'work'>(field: F, options: Record<NonNullable<Profile[F]>, string>, label: string, text?: string) => (
    <Question text={text}>
      <Chips
        label={label}
        options={Object.entries(options) as [NonNullable<Profile[F]>, string][]}
        chosen={p[field] ? [p[field] as NonNullable<Profile[F]>] : []}
        onToggle={(k) => change({ [field]: p[field] === k ? null : k })}
      />
    </Question>
  )
  const pots = (field: 'love' | 'avoid', label: string) => {
    const other = field === 'love' ? 'avoid' : 'love'
    return (
      <fieldset className={field === 'love' ? 'pots liked' : 'pots avoided'}>
        <legend>{label}</legend>
        <div>
          {COLOUR_ORDER.map((c) => (
            <button key={c} type="button" aria-pressed={p[field].includes(c)} onClick={() => change({ [field]: toggle(p[field], c), [other]: p[other].filter((x) => x !== c) })}>
              <i style={{ background: COLOURS[c][1] }}>
                {field === 'love' ? (
                  <Tick />
                ) : (
                  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
                    <path d="m7 7 10 10M17 7 7 17" />
                  </svg>
                )}
              </i>
              {COLOURS[c][0]}
            </button>
          ))}
        </div>
      </fieldset>
    )
  }
  return (
    <>
      <Bar title="Profile" onBack={onBack} />
      <main className="profile">
        <Example p={p} all={all} turn={turn} onTurn={() => setTurn(turn + 1)} />
        <div className="prefs">
          <p>Everything is optional. Tap a choice again to clear it.</p>
          <section>
            <h2>About you</h2>
            <label className="field">
              Name
              <input defaultValue={stored.name} maxLength={30} autoComplete="off" enterKeyHint="done" placeholder="What the app calls you" onChange={(e) => change({ name: e.target.value }, turn)} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
            </label>
            {one('gender', GENDERS, 'Gender', `For dress codes when the AI dresses you${__CHANNEL__ === 'test' ? ', and for which sample items you see' : ''}.`)}
          </section>
          <section>
            <h2>Climate</h2>
            {one('climate', CLIMATES, 'Where you live')}
            {one('feel', FEELS, 'You easily feel')}
          </section>
          <section>
            <h2>Style</h2>
            <Question text="Choose as many as you like. More styles give you more variety.">
              <Chips
                label="Your styles"
                options={Object.entries(STYLES) as [Style, string][]}
                chosen={p.styles}
                onToggle={(s) => {
                  const styles = toggle(p.styles, s)
                  change({ styles }, styles.includes(s) ? turnOf(styles, s) : 0)
                }}
              />
            </Question>
            {one('patterns', LIKES, 'Patterns')}
            {one('work', WORK, 'Dress code at work', 'For the occasions Work and Office.')}
          </section>
          <section>
            <h2>Colours</h2>
            {pots('love', 'Colours you like')}
            {pots('avoid', 'Colours to avoid')}
          </section>
          <section>
            <h2>Never suggest</h2>
            <p>They stay in your wardrobe, and you can still choose them yourself.</p>
            <div className="folds">
              {(Object.keys(CATEGORIES) as Category[]).map((c) => {
                const types = Object.entries(TYPES[c]).filter(([t]) => t !== 'other')
                const out = types.filter(([t]) => p.never.includes(t))
                return (
                  <div key={c}>
                    <button aria-expanded={open === c} onClick={() => setOpen(open === c ? null : c)}>
                      <b>{CATEGORIES[c]}</b>
                      <small>{out.length === types.length ? 'All' : out.map(([, name]) => name).join(', ')}</small>
                      <Next />
                    </button>
                    {open === c && <Chips label={`Never suggest these ${CATEGORIES[c].toLowerCase()}`} options={types} chosen={p.never} onToggle={(t) => change({ never: toggle(p.never, t) })} />}
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      </main>
    </>
  )
}

const Question = ({ text, children }: { text?: string; children: ReactNode }) => (
  <div className="question">
    {children}
    {text && <p>{text}</p>}
  </div>
)

// --- The example ----------------------------------------------------------------------------------------

const LOOKS: Style[] = ['minimal', 'colourful']
/** The styles come in two kinds, how dressy and how colourful. An example has one of each. */
const kinds = (styles: Style[]) => [styles.filter((s) => !LOOKS.includes(s)), styles.filter((s) => LOOKS.includes(s))]
const turnOf = (styles: Style[], s: Style) => Math.max(0, kinds(styles).find((k) => k.includes(s))!.indexOf(s))

/** One chosen style after the other, so that each of them can be seen. The one just tapped comes first. */
function Example({ p, all, turn, onTurn }: { p: Profile; all: Garment[]; turn: number; onTurn: () => void }) {
  const [seed] = useState(() => Math.floor(Math.random() * 1e6))
  const { name: _, updated: __, ...counts } = p
  const { idea, styles } = useMemo(() => {
    const [levels, looks] = kinds(p.styles)
    const round = Math.max(1, levels.length, looks.length)
    const styles = [levels[turn % (levels.length || 1)], looks[turn % (looks.length || 1)]].filter(Boolean)
    const taste = tasteOf({ ...p, styles })
    const ideas = guides(p) ? suggest(all, { seed, count: 6, tilt: taste.rate, allow: taste.allow }) : []
    const right = ideas.filter((o) => styles.every((s) => isStyle(s, o.items)))
    const list = right.length ? right : ideas
    return { idea: list[Math.floor(turn / round) % (list.length || 1)], styles }
  }, [JSON.stringify(counts), all, turn, seed])
  const says = idea ? [...(missingText(idea)?.split(/(?<=\.) /) ?? []), ...told(p, idea.items, styles)].map((s) => s.replace(/\.$/, '')) : []
  const few = !suggestable(all)
  return (
    <section className="example" aria-label="An example for you" aria-live="polite">
      {idea ? (
        <Board items={idea.items} />
      ) : (
        <span className="board nothing">
          <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
            <path d="M12 9.500V8.300c0-.7.4-1 1-1.400a2.100 2.100 0 1 0-3-2M12 9.500 3.300 15.700c-1 .8-.5 2.300.8 2.300h15.800c1.300 0 1.800-1.500.8-2.300Z" />
          </svg>
        </span>
      )}
      <div>
        <b>{idea ? 'An example for you' : guides(p) && !few ? 'No outfit is left' : 'Your example appears here'}</b>
        {idea ? (
          <>
            <ul>
              {(says.length ? says : ['A little of everything']).slice(0, 4).map((s) => (
                <li key={s}>{s}</li>
              ))}
            </ul>
            <button className="link" onClick={onTurn}>
              <Chance />
              Another example
            </button>
          </>
        ) : (
          <p>
            {few
              ? 'Add a few tops, bottoms and shoes to your wardrobe to see an outfit that fits.'
              : guides(p)
                ? `Your wardrobe has nothing that fits all of this.${tooStrict(all, tasteOf(p)) ? ' Allow a few more colours or types.' : ''}`
                : 'Choose a climate, style or colour to see an outfit that fits.'}
          </p>
        )}
      </div>
    </section>
  )
}
const suggestable = (all: Garment[]) => {
  const has = (s: string) => all.some((g) => slotOf(g) === s)
  return has('piece') || (has('top') && has('bottom'))
}

/** Where ideas would be, when the profile leaves none */
export const TooStrict = () => (
  <>
    <p>Your profile leaves out so much that no outfit is left.</p>
    <button className="btn" onClick={() => go('profile')}>
      Change your profile
    </button>
  </>
)
