// Tier C's puzzles, each opened by the link its kept recording was made on, and Akari. Not a check itself.
import { AKARI_SOLVE } from '../page.mjs'
import { readRecording } from '../recordings.mjs'
import { TIER_C_FOLDER } from '../tier-c.mjs'
import { TIER_C_PUZZLES } from '../tier-c-puzzles.mjs'

export async function uiFuzzPuzzles () {
  const tierC = await Promise.all(TIER_C_PUZZLES.map(async (name) => ({ name, source: (await readRecording(`${TIER_C_FOLDER}/${name}`)).header.source })))
  return [...tierC, { name: 'akari', source: AKARI_SOLVE }]
}
