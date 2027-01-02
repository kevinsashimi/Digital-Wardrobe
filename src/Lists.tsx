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

export function ListsBar({ on, counts }: { on: ListOf; counts: Partial<Record<ListOf, number>> }) {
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
      <SettingsButton />
    </header>
  )
}
