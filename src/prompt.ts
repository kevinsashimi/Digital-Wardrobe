// Shared with the helper on the PC, so both ways of making a flat-lay ask for the same thing.
import prompts from '../shared/prompts.json'

export const FLATLAY_PROMPT = prompts.flatlay
export const DETAILS_PROMPT = prompts.details
export const ITEMS_PROMPT = prompts.items
export const WORN_PROMPT = prompts.worn
/** Said after the other two when a photo shows more than what is meant */
export const onlyText = (kind: 'only' | 'drawOnly', item?: string) => (item ? `\n\n${prompts[kind].replace('{item}', item)}` : '')
export const OUTFITS_PROMPT = prompts.outfits
export const MATCH_PROMPT = prompts.match
export const IN_ORDER_PROMPT = prompts.matchInOrder
