import { BrandField } from './BrandField'
import type { Editable } from './db'
import {
  CATEGORIES, COLOURS, CONDITIONS, MATERIALS, OCCASIONS, PATTERNS, TYPES, WARMTH, isFilling,
  type Category, type Colour, type Condition, type Garment, type Material, type Occasion, type Pattern, type Warmth,
} from './model'
import { TagField } from './Tags'
import { Chips, toggle } from './ui'

/** Everything the outfit picker needs to know. Used when adding a garment and when editing one. */
export function Details({ g, save, saveTags }: { g: Garment; save: (change: Editable) => void; saveTags: (work: (names: string[]) => string[]) => void }) {
  return (
    <>
      <BrandField g={g} save={(brand) => save({ brand })} />
      <Chips
        label="Category"
        options={Object.entries(CATEGORIES) as [Category, string][]}
        chosen={g.category ? [g.category] : []}
        onToggle={(category) => save({ category })}
      />
      {g.category && (
        <Chips
          label="Type"
          options={Object.entries(TYPES[g.category])}
          chosen={g.type ? [g.type] : []}
          onToggle={(t) => save({ type: t === g.type ? null : t })}
        />
      )}
      <Chips
        swatches
        label="Colours"
        options={(Object.keys(COLOURS) as Colour[]).map((c) => [c, COLOURS[c][0]])}
        chosen={g.colours}
        onToggle={(c) => save({ colours: toggle(g.colours, c) })}
      />
      <Chips
        label="Pattern"
        options={Object.entries(PATTERNS) as [Pattern, string][]}
        chosen={g.pattern ? [g.pattern] : []}
        onToggle={(p) => save({ pattern: p === g.pattern ? null : p })}
      />
      <Chips
        label="Material"
        options={Object.entries(MATERIALS) as [Material, string][]}
        chosen={g.material ? [g.material] : []}
        onToggle={(m) => save({ material: m === g.material ? null : m })}
      />
      <Chips
        label="Occasions"
        options={Object.entries(OCCASIONS) as [Occasion, string][]}
        chosen={g.occasions}
        onToggle={(o) => save({ occasions: toggle(g.occasions, o) })}
      />
      <Chips
        label="Warmth"
        options={Object.entries(WARMTH) as [`${Warmth}`, string][]}
        chosen={g.warmth ? [`${g.warmth}`] : []}
        onToggle={(w) => save({ warmth: +w === g.warmth ? null : (+w as Warmth) })}
      />
      <Chips
        label="Condition"
        options={Object.entries(CONDITIONS) as [Condition, string][]}
        chosen={g.condition ? [g.condition] : []}
        onToggle={(c) => save({ condition: c === g.condition ? null : c })}
      />
      <TagField g={g} change={saveTags} />
      <label className="check">
        <input key={isFilling(g) ? 'waiting' : 'filled'} type="checkbox" defaultChecked={g.rain} onChange={(e) => save({ rain: e.target.checked })} />
        Good in the rain
      </label>
    </>
  )
}
