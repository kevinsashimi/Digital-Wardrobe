// The details of an item, each in a row of its own. A tap changes just that one.
import { useRef, useState, type ReactNode } from 'react'
import { BrandField } from './BrandField'
import { changeTags, editGarment } from './db'
import { AskAi } from './ItemWork'
import { CATEGORIES, COLOURS, CONDITIONS, MATERIALS, OCCASIONS, PATTERNS, TYPES, WARMTH, title, type Category, type Colour, type Condition, type Garment, type Material, type Occasion, type Pattern, type Warmth } from './model'
import { isSample } from './samples'
import { Sheet } from './Sheet'
import { TagField } from './Tags'
import { Chips, Swatch, toggle } from './ui'

const Go = () => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    <path d="m9.500 5 7 7-7 7" />
  </svg>
)

export function DetailRows({ g }: { g: Garment }) {
  const [open, setOpen] = useState<string | null>(null)
  /** Back in the category it had, an item has the type it had. */
  const before = useRef<Pick<Garment, 'category' | 'type'>>(g)
  const save = (change: Parameters<typeof editGarment>[1]) => editGarment(g.id, change)
  const names = <K extends string>(all: Record<K, string>) => Object.entries(all) as [K, string][]
  const type = g.category && (
    <Chips label="Type" options={Object.entries(TYPES[g.category])} chosen={g.type ? [g.type] : []} onToggle={(t) => save({ type: t === g.type ? null : t })} />
  )
  /** Name, what it is now, and how it is changed */
  const rows: [name: string, now: ReactNode, change: ReactNode][] = [
    ['Name', title(g), (
      <input key="name" data-focus aria-label="Name" defaultValue={g.name} placeholder={title({ ...g, name: '' })} maxLength={80} autoComplete="off" enterKeyHint="done" onChange={(e) => save({ name: e.target.value.trim() })} onKeyDown={(e) => e.key === 'Enter' && setOpen(null)} />
    )],
    ['Category', g.category && CATEGORIES[g.category], (
      <>
        <Chips label="Category" options={names(CATEGORIES)} chosen={g.category ? [g.category] : []} onToggle={(category: Category) => save({ category, ...(category === before.current.category && g.category !== category && { type: before.current.type }) })} />
        {type && <h3>Type</h3>}
        {type}
      </>
    )],
    ...(type ? [['Type', g.type && TYPES[g.category!][g.type], type] as [string, ReactNode, ReactNode]] : []),
    [g.colours.length > 1 ? 'Colours' : 'Colour', g.colours.length > 0 && g.colours.map((c) => (
      <span key={c}>
        <Swatch colour={c} />
        {COLOURS[c][0]}
      </span>
    )), <Chips swatches label="Colours" options={(Object.keys(COLOURS) as Colour[]).map((c) => [c, COLOURS[c][0]])} chosen={g.colours} onToggle={(c) => save({ colours: toggle(g.colours, c) })} />],
    ['Pattern', g.pattern && PATTERNS[g.pattern], <Chips label="Pattern" options={names(PATTERNS)} chosen={g.pattern ? [g.pattern] : []} onToggle={(p: Pattern) => save({ pattern: p === g.pattern ? null : p })} />],
    ['Material', g.material && MATERIALS[g.material], <Chips label="Material" options={names(MATERIALS)} chosen={g.material ? [g.material] : []} onToggle={(m: Material) => save({ material: m === g.material ? null : m })} />],
    [g.occasions.length > 1 ? 'Occasions' : 'Occasion', g.occasions.map((o) => OCCASIONS[o]).join(', '), <Chips label="Occasions" options={names(OCCASIONS)} chosen={g.occasions} onToggle={(o: Occasion) => save({ occasions: toggle(g.occasions, o) })} />],
    ['Warmth', g.warmth && WARMTH[g.warmth], <Chips label="Warmth" options={Object.entries(WARMTH) as [`${Warmth}`, string][]} chosen={g.warmth ? [`${g.warmth}`] : []} onToggle={(w) => save({ warmth: +w === g.warmth ? null : (+w as Warmth) })} />],
    ['Condition', g.condition && CONDITIONS[g.condition], <Chips label="Condition" options={names(CONDITIONS)} chosen={g.condition ? [g.condition] : []} onToggle={(c: Condition) => save({ condition: c === g.condition ? null : c })} />],
    ['Brand', g.brand.trim(), <BrandField g={g} save={(brand) => save({ brand })} />],
    [g.tags.length === 1 ? 'Tag' : 'Tags', g.tags.join(', '), <TagField g={g} change={(work) => changeTags(g.id, work)} />],
  ]
  const now = rows.find(([name]) => name === open || name === `${open}s` || `${name}s` === open)
  return (
    <section className="details-of" aria-label="Details">
      <h2>Details</h2>
      <div className="rows">
        {rows.map(([name, is]) => (
          <button key={name} onClick={() => ((before.current = g), setOpen(name))}>
            <span>{name}</span>
            <em>{is || 'Not set'}</em>
            <Go />
          </button>
        ))}
        <button role="switch" aria-checked={g.rain} onClick={() => save({ rain: !g.rain })}>
          <span>Good in the rain</span>
          <i className="tg" />
        </button>
        {!isSample(g.id) && !g.wish && (
          <p>
            <span>Added</span>
            <em>{new Date(g.created).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })}</em>
          </p>
        )}
      </div>
      <AskAi g={g} />
      {now && (
        <Sheet label={now[0]} className="change" onClose={() => setOpen(null)}>
          <h2>{now[0]}</h2>
          <p>Saved as you {now[0] === 'Name' || now[0] === 'Brand' ? 'type' : 'tap'}.</p>
          {now[2]}
          <button className="btn main" onClick={() => setOpen(null)}>
            Done
          </button>
        </Sheet>
      )}
    </section>
  )
}
