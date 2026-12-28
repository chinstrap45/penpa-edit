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
