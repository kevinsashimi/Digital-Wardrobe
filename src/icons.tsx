// Small drawings for occasions and the weather
import type { ReactNode } from 'react'
import type { EventName, Sky } from './events'

export const EVENT_ICON: Record<EventName, ReactNode> = {
  wedding: <><circle cx="8.5" cy="14.5" r="5" /><circle cx="15.5" cy="14.5" r="5" /><path d="M7 4.500h3L8.500 7Z" /></>,
  party: <path d="M4 20 9 8.500l6.500 6.500ZM12 4v2M17 7l1.500-1.500M18 12h2.500M14 8c2-1 1-3 3-4M16 10.500c1.500-2 3 0 4.500-2" />,
  dinner: <path d="M7.500 4v16M5 4v4.500a2.500 2.500 0 0 0 5 0V4M17 20V4c-2.500 1.500-3.500 5-3.500 9H17" />,
  date: <path d="M12 19.500 5 12.300a4.400 4.400 0 0 1 6.200-6.200l.8.8.8-.8a4.400 4.400 0 0 1 6.200 6.200Z" />,
  interview: <path d="M4 5h16v11H11l-4 4v-4H4ZM8 9h8M8 12h5" />,
  office: <><rect x="4" y="8" width="16" height="11" rx="2" /><path d="M9 8V6.500A1.500 1.500 0 0 1 10.500 5h3A1.500 1.500 0 0 1 15 6.500V8M4 13h16" /></>,
  family: <path d="M4 11.500 12 5l8 6.500V20H4ZM10 20v-5h4v5" />,
  festive: <path d="M9.500 5h5M12 2.500V5M6 11.500C6 7 9 5 12 5s6 2 6 6.500S15 18 12 18s-6-2-6-6.500ZM12 5v13M9 6c-1.500 3-1.500 8 0 11M15 6c1.500 3 1.500 8 0 11M12 18v3.500" />,
  funeral: <path d="M12 21v-9M12 12c-3.500-1-4.500-5-3-8.500 3.500 1 5 4.500 3 8.500ZM12 12c3.500-1 4.500-5 3-8.500M12 17c2.800 0 4.500-1.700 4.500-4M12 19c-2.800 0-4.500-1.700-4.500-4" />,
  outdoors: <path d="M2.500 19 9 7.500l4.200 7.200 2-3L21.500 19Z" />,
  beach: <path d="M4 12.500a8 8 0 0 1 16 0ZM12 12.500V20M12 4.500V3M3 20.500h18" />,
  travel: <><rect x="6" y="8" width="12" height="11" rx="2" /><path d="M9.500 8V4.500h5V8M9.500 11.500v4M14.500 11.500v4M8.500 19v1.500M15.500 19v1.500" /></>,
}
export const SKY_ICON: Record<Sky, ReactNode> = {
  hot: <><circle cx="12" cy="12" r="4.3" /><path d="M12 2.500v2.200M12 19.300v2.200M2.500 12h2.200M19.300 12h2.200M5.300 5.300l1.500 1.500M17.200 17.200l1.500 1.500M18.700 5.300l-1.500 1.500M6.800 17.200l-1.500 1.500" /></>,
  warm: <path d="M9 5.200V3M4.600 7 3 5.400M3 11H1M13.400 7 15 5.400M5.500 12.500a4 4 0 1 1 7.300-3M8 20h9.500a3.700 3.700 0 0 0 .5-7.400A5.500 5.500 0 0 0 7.600 14 3 3 0 0 0 8 20Z" />,
  cool: <path d="M3 9h11a2.700 2.700 0 1 0-2.600-3.500M3 13h15a2.700 2.700 0 1 1-2.600 3.500M3 17h7.500a2 2 0 1 1-1.900 2.600" />,
  cold: <path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 6.500l2.500-2M9.500 19.500l2.500-2 2.500 2M4 11l3-.8-.8-3M20 13l-3 .8.8 3M20 11l-3-.8.8-3M4 13l3 .8-.8 3" />,
}
export const RAIN = <path d="M7 14.500h10a3.600 3.600 0 0 0 .5-7.200A5.500 5.500 0 0 0 7 8.500a3 3 0 0 0 0 6ZM8.500 18l-1 2.500M12.500 18l-1 2.500M16.500 18l-1 2.500" />
export const Line = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 24 24" className="line" aria-hidden="true">
    {children}
  </svg>
)
