import { showToday } from './chosenday'
import { go, type Tab } from './router'

/** The way between the main screens. At the bottom of a phone, and at the side of anything wider. */
export function Nav({ on }: { on: Tab }) {
  return (
    <nav className="nav" aria-label="Main">
      <b aria-hidden="true">W</b>
      <button aria-current={on === 'today' ? 'page' : undefined} onClick={() => go('today')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4.200" />
          <path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.600 5.600 7 7M17 17l1.400 1.400M18.400 5.600 17 7M7 17l-1.400 1.400" />
        </svg>
        Today
      </button>
      <button aria-current={on === 'wardrobe' ? 'page' : undefined} onClick={() => go('')}>
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 9.500V8.300c0-.7.4-1 1-1.400a2.100 2.100 0 1 0-3-2M12 9.500 3.300 15.700c-1 .8-.5 2.300.8 2.300h15.800c1.300 0 1.800-1.500.8-2.300Z" />
        </svg>
        Wardrobe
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
