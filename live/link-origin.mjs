// What `link-origin.live.mjs` reads of index.html's board. Penpa+'s own objects stay here, since a live file that opens the solve page may not
// read them (test/ui-boundary.test.mjs).
export const boardInPage = () => JSON.parse(JSON.stringify([pu.gridtype, pu.nx, pu.ny, pu.space, pu.centerlist, pu.pu_q.number, pu.mmode]))
