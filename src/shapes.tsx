// Simple drawings of basic clothes, for things that nobody has a photo of.
import type { ReactNode } from 'react'
import { COLOURS } from './model'
import type { Basic } from './buying'

const TORSO = 'M37 8 15 17 1 47l17 9 7-13v65h70V43l7 13 17-9-14-30L83 8c-6 10-40 10-46 0Z'
const LONG = 'M37 8 17 16C9 32 4 66 2 99l14 3 10-52v58h68V50l10 52 14-3c-2-33-7-67-15-83L83 8c-6 10-40 10-46 0Z'
const LEGS = 'M35 4h50l9 121H68L60 46l-8 79H26Z'
const twice = (one: ReactNode, [x, y]: [number, number]) => [<g key="a">{one}</g>, <g key="b" transform={`translate(${x} ${y})`}>{one}</g>]

/** Each is about 120 wide. `dark` and `light` are shades of its colour. */
const DRAWN: Record<string, (c: { main: string; dark: string; light: string }) => ReactNode> = {
  tshirt: ({ dark }) => <><path d={TORSO} /><path d="M37 8c6 10 40 10 46 0l-4-1.500c-6 7-32 7-38 0Z" fill={dark} /></>,
  polo: ({ dark, light }) => <><path d={TORSO} /><path d="M56 14h8v26h-8Z" fill={light} stroke={dark} /><path d="M40 5 36 9l16 14 8-8 8 8L84 9l-4-4c-8 7-32 7-40 0Z" fill={light} stroke={dark} /></>,
  shirt: ({ dark, light }) => <><path d={LONG} /><path d="M57 18h6v90h-6Z" fill={light} stroke={dark} strokeWidth=".6" /><path d="M41 4 36 9l15 16 9-10 9 10L84 9l-5-5c-8 7-30 7-38 0Z" fill={light} stroke={dark} /><path d="M60 30v66" stroke={dark} strokeWidth="2" strokeDasharray="1 14" /></>,
  sweater: ({ dark }) => <><path d={LONG} /><path d="M37 8c6 10 40 10 46 0l4 2c-7 14-47 14-54 0ZM26 100h68v8H26ZM2 92l15 3-1 7-14-3ZM118 92l-15 3 1 7 14-3Z" fill={dark} /></>,
  jacket: ({ dark, light }) => <><path d={LONG} /><path d="M38 3c8 5 36 5 44 0l2 11c-10 7-38 7-48 0ZM26 100h68v8H26Z" fill={dark} /><path d="M60 14v86" stroke={light} strokeWidth="2.500" /><path d="m36 70 12 5v17M84 70l-12 5v17" fill="none" stroke={dark} strokeWidth="1.500" /></>,
  blazer: ({ dark, light }) => <><path d="M40 8h40l-20 60Z" fill="#e9ebef" stroke="none" /><path d="M40 6 18 15C9 33 4 66 3 101l15 3 9-49 1 58h31V70L40 6ZM80 6l22 9c9 18 14 51 15 86l-15 3-9-49-1 58H61V70L80 6Z" /><path d="M40 6 27 26l9 6-5 6 28 34 1-4ZM80 6l13 20-9 6 5 6-28 34-1-4Z" fill={light} stroke={dark} /></>,
  jeans: ({ dark }) => <><path d={LEGS} /><path d="M35 4h50l.8 9H34.300Z" fill={dark} /><path d="M36 14c1 8 6 11 13 11M84 14c-1 8-6 11-13 11M60 13c5 6 5 14 1 20" fill="none" stroke="#d9a45b" /></>,
  chinos: ({ dark }) => <><path d={LEGS} /><path d="M35 4h50l.8 9H34.300Z" fill={dark} /><path d="M60 13v33M40 14l-5 13M80 14l5 13" fill="none" stroke={dark} /></>,
  trousers: ({ dark }) => <><path d={LEGS} /><path d="M35 4h50l.8 9H34.300Z" fill={dark} /><path d="M60 13v33M44 22c0 34-2 70-5 103M76 22c0 34 2 70 5 103" fill="none" stroke={dark} /></>,
  shorts: ({ dark }) => <g transform="translate(15 22)"><path d="M17 4h56l12 62H51l-6-27-6 27H5Z" /><path d="M17 4h56l1.600 8H15.400Z" fill={dark} /><path d="M45 12v27M22 13l-6 12M68 13l6 12" stroke={dark} /></g>,
  skirt: ({ dark }) => <g transform="translate(0 8)"><path d="M40 4h40l18 96c-22 7-54 7-76 0Z" /><path d="M40 4h40l1.500 9h-43Z" fill={dark} /><path d="M50 13 42 103M70 13l8 90M60 13v92" fill="none" stroke={dark} /></g>,
  trainers: ({ dark }) => <g transform="translate(0 18)">{twice(<><path d="M8 8c6 5 15 4 20-1l9-5c10 10 22 17 37 20 14 2 22 5 23 14v3H6C3 28 4 17 8 8Z" /><path d="M4 37h94c1 6-2 8-6 8H9c-4 0-5-3-5-8Z" fill="#fff" stroke="#b9c1cd" /><path d="m40 10 9-5M46 15l9-5M53 19l8-5M60 23l7-5" stroke={dark} strokeWidth="2" strokeLinecap="round" /></>, [14, 36])}</g>,
  loafers: ({ dark, light }) => <g transform="translate(0 20)">{twice(<><path d="M6 6c12 7 25 7 34 1 9 8 23 10 38 12 13 2 20 6 20 13H6C3 24 3 14 6 6Z" /><path d="M4 32h95v3c0 2-1 3-3 3H40l-2-2H26l-1 4H5Z" fill={dark} /><path d="M40 7c-3 8-1 13 3 17l17-6C52 15 45 12 40 7Z" fill={light} stroke={dark} /></>, [14, 34])}</g>,
}

export function Drawing({ basic }: { basic: Basic }) {
  const main = COLOURS[basic.colour][1]
  const mix = (with1: string, part: number) => `color-mix(in srgb, ${main}, ${with1} ${part}%)`
  // On white, something white needs a clearer outline.
  const dark = mix('#000', basic.colour === 'white' ? 22 : 30)
  return (
    <svg className="drawing" viewBox="-4 -2 128 130" aria-hidden="true" style={{ fill: main, stroke: dark }}>
      {DRAWN[basic.type]?.({ main, dark, light: mix('#fff', 24) })}
    </svg>
  )
}
