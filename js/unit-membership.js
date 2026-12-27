// A repeated unit belongs to one placed copy. Never join its triangles to
// another copy solely because their edges happen to overlap on the canvas.
export function unitMembership(state) {
  const byPiece = new Map();
  const blocks = new Map((state.blocks || []).map(b => [b.id, b]));
  for (const grid of state.layout?.centre?.grids || []) {
    for (const cell of grid.cells) {
      if (!cell.copy) continue;
      const definition = blocks.get(cell.block);
      const plan = definition?.construction;
      const units = plan?.core?.construction?.units ?? plan?.units;
      // A residual patch is still eligible for a stitch-and-flip corner
      // inside this copy. A recorded compound unit owns its own seams.
      for (const unit of units || []) {
        const placement = unit.type === 'patch' ? cell : { cell, unit };
        for (const part of unit.partIds) byPiece.set(cell.ids[part], placement);
      }
    }
  }
  return byPiece;
}
