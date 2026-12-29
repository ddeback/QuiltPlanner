// A recorded unit belongs to one placed copy. A freeform block prepared
// for a row or section also needs its own pieces until the blocks are joined.
export function unitMembership(state) {
  const byPiece = new Map();
  const blocks = new Map((state.blocks || []).map(b => [b.id, b]));
  for (const grid of state.layout?.centre?.grids || []) {
    for (const cell of grid.cells) {
      if (!cell.copy) continue;
      const definition = blocks.get(cell.block);
      if (!definition) continue;
      const plan = definition.construction;
      const units = plan?.core?.construction?.units ?? plan?.units;
      if (!units) {
        // On point there is no block-first row plan. An unrecorded half
        // can pair with a setting triangle in the diagonal layout.
        if (grid.arrangement !== 'onPoint') {
          for (const id of Object.values(cell.ids)) byPiece.set(id, cell);
        }
        continue;
      }
      // A residual patch is still eligible for a stitch-and-flip corner
      // inside this copy. A recorded compound unit owns its own seams.
      for (const unit of units) {
        const placement = unit.type === 'patch' ? cell : { cell, unit };
        for (const part of unit.partIds) byPiece.set(cell.ids[part], placement);
      }
    }
  }
  return byPiece;
}
