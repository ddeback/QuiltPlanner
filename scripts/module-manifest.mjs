// Script order for GitHub Pages, offline use and tests. Node loads the domain,
// cutting and editor groups without a DOM. Browser tests also load 'browser'
// modules. Only the application loads 'app' modules, which need its full DOM.
const groups = [
  ['domain', [
    'markup',
    'shape-labels',
    'geometry',
    'samples',
    'sample-quilt-files',
    'measurements',
    'cut-measures',
    'cut-triangles',
    'cut-templates',
    'cut-recipes',
  ]],
  ['browser', ['colour-picker']],
  ['domain', [
    'cut-plan',
    'border-pattern',
    'yardage',
    'quilt-checks',
    'record-checks',
    'block-math',
    'laying',
    'layout',
    'edge-fit',
    'production-cuts',
    'mixed-grids',
    'layout-checks',
    'fabric-assets',
    'project-history',
    'project-files',
    'project-persistence',
    'store',
  ]],
  ['browser', ['storage-status', 'print-area', 'export']],
  ['domain', [
    'edit-core',
    'patch-library',
    'blocks',
    'borders',
    'pieced-borders',
    'resize-design',
    'quilt-edits',
    'sample-quilts',
    'block-library',
    'block-layouts',
    'square-cubes',
    'saved-blocks',
    'grid-edits',
    'block-draft',
    'target-size',
    'feature-block',
  ]],
  ['cutting', [
    'guide-fields',
    'guide-materials',
    'template-plan',
    'cut-allocation',
    'border-assembly',
    'section-assembly',
    'assembly-plan',
    'production',
    'cutting-svg',
    'sewing-instructions',
    'cutting-templates',
    'allocation-views',
    'draft-assembly',
    'assembly-views',
    'cutting-views',
    'cutting-page',
    'cutting-charts',
  ]],
  ['browser', ['ui']],
  ['editor', ['paste-preview', 'editor-stage', 'editor']],
  ['app', ['builder']],
  ['browser', ['pattern-import', 'cutting-guide', 'quilt-tools']],
  ['app', [
    'sample-picker',
    'block-picker',
    'layout-dialog',
    'arrange-blocks',
    'block-studio',
    'target-dialog',
    'feature-dialog',
    'border-dialog',
    'inspector',
    'app',
  ]],
];
const modulesFor = (...kinds) => groups.flatMap(([kind, names]) => kinds.includes(kind) ? names : []);

export const DOMAIN_MODULES = modulesFor('domain');
export const CUTTING_PAGE_MODULES = modulesFor('cutting');
export const EDITOR_MODULES = modulesFor('editor');
export const TEST_MODULES = modulesFor('domain', 'cutting', 'editor', 'browser');
export const APP_MODULES = groups.flatMap(([, names]) => names);

for (const [kind] of groups) {
  if (!['domain', 'cutting', 'editor', 'browser', 'app'].includes(kind)) throw new Error('Unknown module group ' + kind);
}
if (new Set(APP_MODULES).size !== APP_MODULES.length) throw new Error('Duplicate module in scripts/module-manifest.mjs');
