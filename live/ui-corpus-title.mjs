// The title of a UI corpus test, and the pattern that finds one in node's report. Run as a script it prints that pattern
// (an extended regular expression, the recording's id its one group) for `.github/scripts/ui-corpus-issue.sh`. Not a check itself.
import { pathToFileURL } from 'node:url'

export const corpusTestTitle = (id) => `replays ${id} through mouse and keyboard to the engine driver's states`

const ID_MARK = '\0'
const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

export const corpusTitlePattern = () => corpusTestTitle(ID_MARK).split(ID_MARK).map(escapeRegex).join('(\\S+)')

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) console.log(corpusTitlePattern())
