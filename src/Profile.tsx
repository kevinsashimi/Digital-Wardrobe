// What the owner says about themselves. The ideas in the rest of the app follow it.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { saveProfile } from './db'
import { useProfile } from './mine'
import { CATEGORIES, COLOURS, TYPES, type Category, type Colour } from './model'
import { back, go } from './router'
import { CLIMATES, FEELS, GENDERS, LIKES, STYLES, WORK, summary, type Profile, type Style } from './taste'
import { Waiting } from './Trouble'
import { Bar, Chips, Tick, toggle } from './ui'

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
  const leave = () => back('settings')
  useEffect(() => {
    scrollTo(0, 0)
  }, [!stored])
  if (!stored) return <Waiting title="Profile" onBack={leave} />
  return <Page stored={stored} onBack={leave} />
}

const COLOUR_ORDER: Colour[] = ['white', 'cream', 'beige', 'brown', 'grey', 'black', 'navy', 'blue', 'lightblue', 'green', 'olive', 'yellow', 'orange', 'red', 'burgundy', 'pink', 'purple', 'metallic']

function Page({ stored, onBack }: { stored: Profile; onBack: () => void }) {
  // Changed here first, so that typing never waits for the storage.
  const [p, setP] = useState(stored)
  const now = useRef(p)
  const [open, setOpen] = useState<Category | null>(null)
  const change = (part: Partial<Profile>) => {
    now.current = { ...now.current, ...part }
    setP(now.current)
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
        <div className="prefs">
          <p>Your choices shape the outfits the app suggests to you. All of them are optional. Tap one again to clear it.</p>
          <section>
            <h2>About you</h2>
            <label className="field">
              Name
              <input defaultValue={stored.name} maxLength={30} autoComplete="off" enterKeyHint="done" placeholder="What the app calls you" onChange={(e) => change({ name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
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
                onToggle={(s) => change({ styles: toggle(p.styles, s) })}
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

/** Where ideas would be, when the profile leaves none */
export const TooStrict = () => (
  <>
    <p>Your profile leaves out so much that no outfit is left.</p>
    <button className="btn" onClick={() => go('profile')}>
      Change your profile
    </button>
  </>
)
