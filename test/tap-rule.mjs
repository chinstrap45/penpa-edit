// Where a finger's tap in a square cell lands (#1214), as the ruling words it: the cell is split in 4 by 4 quarters; the middle 2 by 2
// is the cell, one in a corner is that corner, the rest is the nearest edge, and what the tool cannot mark goes to the nearest it can.

// What a tool's tap can mark.
export const PLACES = { cell: ['cell'], edge: ['edge'], corner: ['corner'], cellOrEdge: ['cell', 'edge'], cornerOrEdge: ['corner', 'edge'], every: ['cell', 'edge', 'corner'] }

// Places in a cell, in cells from its centre, some in every quarter and none as near to one edge as to another.
export const SAMPLES = [-0.45, -0.3, -0.2, 0.05, 0.2, 0.35].flatMap((x) => [-0.4, -0.28, -0.15, 0.1, 0.22, 0.42].map((y) => [x, y]))

const QUARTER = 0.25
// `places` are those the tool can mark, of `cell`, `edge` and `corner`. Returns the landing as `x,y` in cells from the cell's centre.
export function tapLanding ([x, y], places) {
  const [isOutX, isOutY] = [Math.abs(x) > QUARTER, Math.abs(y) > QUARTER]
  const side = (at) => Math.sign(at) * 0.5
  if (places.includes('corner') && ((isOutX && isOutY) || places.length === 1)) {
    return [side(x), side(y)].join()
  }
  if (places.includes('cell') && !(places.includes('edge') && (isOutX || isOutY))) {
    return '0,0'
  }
  return (Math.abs(x) > Math.abs(y) ? [side(x), 0] : [0, side(y)]).join()
}

// The Drag rule (#1220): what a finger's drag of two cells draws from each place of SAMPLES, with no kind drawn before.
const PATH_SUBMODES = ['thermo', 'nobulbthermo', 'arrows', 'direction', 'squareframe']
export const LINE_TOOLS = {
  cell: ['line/1', 'line/2', 'line/3', 'line/5', ...['pen', 'pendash', 'penarrow', 'linex', 'linedir', 'lineox', 'tents', 'akari', 'yajilin', 'rassisillai', 'hashi'].map((submode) => `combi/${submode}`),
    ...PATH_SUBMODES.map((submode) => `special/${submode}`)],
  corner: ['lineE/1', 'lineE/2', 'lineE/3', 'lineE/6', 'combi/edgex', 'combi/edgexoi']
}
// Their line also stops at the middle of an edge, so where the drag ends counts.
const HALVED = ['line/5', 'lineE/6']
// Their second drag edits the path, lays another, or makes a bridge double.
export const isClearedByASecondDrag = (tool) => !tool.startsWith('special/') && tool !== 'combi/hashi'

const LENGTH = 2
const along = ([x, y], [across, down], far) => [x + across * far, y + down * far]

// Draw and Draw dashed draw along the grid lines where the finger's way is nearer to those than to the cells' centres. On a drag as long as
// its segments each end counts the squared distance from the corner or the centre, and the way between that from the grid line or the row.
export const CELL_OR_CORNER_TOOLS = ['combi/pen', 'combi/pendash']
const FINGER_REACH = 0.7
const nearestCorner = (from) => from.map((at) => Math.sign(at) * 0.5)
const squared = (offs) => offs.reduce((sum, off) => sum + off ** 2, 0)
function edgeLead (from, [across]) {
  const beside = from[across ? 1 : 0]
  const misfit = (start) => 2 * squared(from.map((at, axis) => at - start[axis])) + squared([beside - start[across ? 1 : 0]])
  return misfit([0, 0]) - misfit(nearestCorner(from))
}
const isAtCorner = (tool, from, direction) => LINE_TOOLS.corner.includes(tool) || (CELL_OR_CORNER_TOOLS.includes(tool) && edgeLead(from, direction) > 0)

// The places of SAMPLES a tool's drag is tried from. Where the two kinds are nearly as near, what the drag drew first stays.
const CLOSE_CALL = 0.1
export const dragSamples = (tool, direction) => SAMPLES.filter((from) => !CELL_OR_CORNER_TOOLS.includes(tool) || Math.abs(edgeLead(from, direction)) > CLOSE_CALL)

// The places a finger passes, in cells from the centre of the cell it starts in; `step` is board-touch.js's.
export function dragPlaces (tool, from, direction, step = 0.25) {
  const end = !HALVED.includes(tool) ? from : LINE_TOOLS.corner.includes(tool) ? nearestCorner(from) : [0, 0]
  return Array.from({ length: Math.round(LENGTH / step) + 1 }, (_, i) => {
    const part = i * step / LENGTH
    return along(from.map((at, axis) => at * (1 - part) + end[axis] * part), direction, i * step)
  })
}

// The board after it: each segment, or the one path, as its `feature` and its points in cells from that centre.
export function lineDrawn (tool, from, direction) {
  const [mode, submode] = tool.split('/')
  const isEdge = isAtCorner(tool, from, direction)
  const start = isEdge ? nearestCorner(from) : [0, 0]
  const length = HALVED.includes(tool) ? 0.5 : 1
  // A pen's last segment waits for a finger that started short of its corner.
  const reach = LENGTH + direction.reduce((sum, way, axis) => sum + way * (from[axis] - start[axis]), 0)
  const segments = CELL_OR_CORNER_TOOLS.includes(tool) ? Math.floor(reach + 1 - FINGER_REACH) : LENGTH / length
  const points = Array.from({ length: segments + 1 }, (_, i) => along(start, direction, i * length).join())
  if (mode === 'special') return [`${submode} ${points.join(' ')}`]
  const feature = isEdge ? 'lineE' : 'line'
  // Draw arrows also lays an arrowhead on each edge its line crosses.
  const heads = submode === 'penarrow' ? Array.from({ length: LENGTH }, (_, i) => `symbol ${along(start, direction, i + 0.5).join()}`) : []
  return [...points.slice(1).map((point, i) => `${feature} ${[points[i], point].sort().join(' ')}`), ...heads].sort()
}
