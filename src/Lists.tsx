// The top of the wardrobe: its three lists, side by side
import { beside } from './router'
import { SettingsButton } from './Outfits'
import { TestBadge } from './ui'

export type ListOf = 'items' | 'outfits' | 'wishlist'
const LISTS: [ListOf, string, string][] = [
  ['items', 'Items', ''],
  ['outfits', 'Outfits', 'outfits'],
  ['wishlist', 'Wishlist', 'wishlist'],
]

/** Opens the search of the list, and closes it again */
export interface Seeking {
  open: boolean
  toggle: () => void
}
export const Seek = ({ find }: { find?: Seeking }) =>
  find && (
    <button className="icon" aria-label="Search" aria-expanded={find.open} onClick={find.toggle}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="11" cy="11" r="6.500" />
        <path d="m16 16 4.500 4.500" />
      </svg>
    </button>
  )

export function ListsBar({ on, counts, find }: { on: ListOf; counts: Partial<Record<ListOf, number>>; /** In an empty wardrobe the way to the settings is here instead. */ find?: Seeking }) {
  return (
    <header className="bar lists">
      <h1 className="unseen">{on === 'items' ? 'Wardrobe' : LISTS.find(([k]) => k === on)![1]}</h1>
      <div className="switch" role="group" aria-label="What to show">
        {LISTS.map(([k, name, path]) => (
          <button key={k} aria-pressed={k === on} onClick={() => k !== on && beside(path)}>
            {name}
            {!!counts[k] && <small className="unseen"> {counts[k]}</small>}
          </button>
        ))}
      </div>
      <span className="space" />
      <TestBadge />
      {find || counts.items ? <Seek find={find} /> : (
        <SettingsButton />
      )}
    </header>
  )
}
