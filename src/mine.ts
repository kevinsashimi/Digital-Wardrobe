// The owner's profile on the screens that suggest something
import { myProfile } from './db'
import type { Tilt } from './match'
import { useStored } from './store'
import type { Taste } from './taste'
import { byWear, type History } from './worn'

/** The profile, or undefined while it is being read. Without one, all of it is empty. */
export const useProfile = () => useStored(myProfile)

/** What suits the owner, together with what was worn lately. For suggest() and those built on it. */
export const leaning = (h: History, taste: Taste): { tilt: Tilt; allow: Taste['allow'] } => {
  const worn = byWear(h)
  return { tilt: (items) => worn(items) + taste.rate(items), allow: taste.allow }
}
