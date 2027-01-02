import { showToday } from './chosenday'
import { go, type Tab } from './router'

/** The way between the main screens. At the bottom of a phone, at the top of anything wider. */
export function Nav({ on }: { on: Tab }) {
  return (
    <nav className="nav" aria-label="Main">
      <button aria-current={on === 'wardrobe' ? 'page' : undefined} onClick={() => go('')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 9.500V8.300c0-.7.4-1 1-1.400a2.100 2.100 0 1 0-3-2M12 9.500 3.300 15.700c-1 .8-.5 2.300.8 2.300h15.800c1.300 0 1.800-1.500.8-2.300Z" />
        </svg>
        Wardrobe
      </button>
      <button aria-current={on === 'outfits' ? 'page' : undefined} onClick={() => go('outfits')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3.500" y="4" width="7.500" height="9" rx="1.500" />
          <rect x="13.500" y="4" width="7" height="5.500" rx="1.500" />
          <rect x="13.500" y="12.500" width="7" height="7.500" rx="1.500" />
          <rect x="3.500" y="16" width="7.500" height="4" rx="1.500" />
        </svg>
        Outfits
      </button>
      <button aria-current={on === 'diary' ? 'page' : undefined} onClick={() => (showToday(), go('diary'))}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="4" y="5.500" width="16" height="14.500" rx="2.500" />
          <path d="M4 10h16M8.500 3v4M15.500 3v4M9 15l2.200 2.200L15.500 13" />
        </svg>
        Diary
      </button>
      <button aria-current={on === 'trips' ? 'page' : undefined} onClick={() => go('trips')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="6" y="8" width="12" height="11" rx="2" />
          <path d="M9.500 8V4.500h5V8M9.500 11.500v4M14.500 11.500v4M8.500 19v1.500M15.500 19v1.500" />
        </svg>
        Trips
      </button>
    </nav>
  )
}
