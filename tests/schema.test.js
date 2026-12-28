/* The file format's schema (quilt.v3.schema.json) and the shape types (Q.geo.SHAPE_TYPES) agree. tests/run-page.py gives
 * the page the parsed schema as window.QUILT_SCHEMA; the page cannot read the file itself. */
(function () {
  'use strict';

  const geo = Q.geo;
  // The names a map key or an id used as one may not take (§11.1): an object's prototype.
  const PROTOTYPE_NAMES = ['__proto__', 'constructor', 'prototype'];

  // What the schema holds for one size of a built-in type.
  function schemaForSize(size) {
    if (size.integer) return { type: 'integer', minimum: geo.MIN_SHAPE_COUNT, maximum: geo.MAX_SHAPE_COUNT, default: size.def };
    if (size.choices) return { type: 'number', enum: size.choices, default: size.def };
    return { $ref: '#/$defs/PositiveNumber', default: size.def };
  }

  test('schema: the shape types and their sizes match Q.geo.SHAPE_TYPES', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const shape = window.QUILT_SCHEMA.$defs.Shape;
    const branches = shape.oneOf.filter((branch) => branch.properties.type.const !== 'custom');
    const types = Object.keys(geo.SHAPE_TYPES);
    assert.deepEqual(branches.map((branch) => branch.properties.type.const), types, 'the types, in the table\'s order');

    branches.forEach((branch, i) => {
      const type = types[i], sizes = geo.SHAPE_TYPES[type].params, params = branch.properties.params;
      const keys = sizes.map((size) => size.key).sort();
      assert.deepEqual([...params.required].sort(), keys, `${type}: required sizes`);
      assert.deepEqual(Object.keys(params.properties).sort(), keys, `${type}: listed sizes`);
      assert.equal(params.additionalProperties, false, `${type}: no other sizes`);
      // A length's cap has a test of its own (the milestone 4 review, I2).
      const withoutCap = (size) => {
        const { maximum, ...rule } = params.properties[size.key];
        return size.integer || size.choices ? params.properties[size.key] : rule;
      };
      for (const size of sizes) assert.deepEqual(withoutCap(size), schemaForSize(size), `${type}.${size.key}`);
    });

    const count = /one of (\d+) built-in/.exec(shape.description);
    assert.ok(count, 'Shape.description names a count of built-in types');
    assert.equal(Number(count[1]), types.length, 'the count Shape.description gives');
  });

  test('schema: QuiltSettings.properties.bindingFabricId is the Identifier', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const field = window.QUILT_SCHEMA.$defs.QuiltSettings.properties.bindingFabricId;
    assert.ok(field, 'QuiltSettings lists bindingFabricId');
    assert.equal(field.$ref, '#/$defs/Identifier');
  });

  test('schema: QuiltSettings.properties.onHand maps up to 500 fabric ids to an amount and a bought-as unit', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const field = window.QUILT_SCHEMA.$defs.QuiltSettings.properties.onHand;
    assert.ok(field, 'QuiltSettings lists onHand');
    assert.deepEqual([field.type, field.maxProperties, field.propertyNames], ['object', 500, { $ref: '#/$defs/Identifier', not: { enum: PROTOTYPE_NAMES } }]);
    const entry = field.additionalProperties;
    assert.deepEqual([entry.type, [...entry.required].sort(), entry.additionalProperties], ['object', ['amount', 'unit'], false]);
    assert.deepEqual(entry.properties.amount, { type: 'number', minimum: 0, maximum: 1000 });
    const rules = Q.cutPlan.onHandRules;
    assert.deepEqual([rules.maxFabrics, rules.maxAmount], [500, 1000], 'the rules the app keeps them by');
    // The milestone 4 review, I1: a fabric's boughtAs keeps a unit this version does not know, but an amount on hand is
    // kept only in one it knows, so the amount's unit lists them and BoughtAs names them.
    assert.deepEqual(entry.properties.unit, { enum: rules.units }, 'the units the app keeps them in');
    const { BoughtAs } = window.QUILT_SCHEMA.$defs;
    assert.deepEqual([BoughtAs.type, BoughtAs.enum], ['string', undefined], 'any text');
    assert.deepEqual(rules.units.filter((unit) => !BoughtAs.description.includes(`'${unit}'`)), [], 'BoughtAs names each unit the app knows');
  });

  test('schema: QuiltSettings.properties.cutDone maps up to 2,000 row keys of at most 200 characters, each holding |, to a whole number from 1 to 1,000,000', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const field = window.QUILT_SCHEMA.$defs.QuiltSettings.properties.cutDone;
    assert.ok(field, 'QuiltSettings lists cutDone');
    assert.deepEqual([field.type, field.maxProperties], ['object', 2000]);
    assert.deepEqual(field.propertyNames, { type: 'string', maxLength: 200, pattern: '\\|' });
    assert.deepEqual(field.additionalProperties, { type: 'integer', minimum: 1, maximum: 1000000 });
    const rules = Q.cutPlan.tickRules;
    assert.deepEqual([rules.maxRows, rules.maxKeyLength, rules.maxCount, rules.keySeparator], [2000, 200, 1000000, '|'], 'the rules the app keeps them by');
  });

  // The sewing choice (D1.2)
  test('schema: QuiltSettings.properties.sewing names three choices and their values', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const field = window.QUILT_SCHEMA.$defs.QuiltSettings.properties.sewing;
    assert.ok(field, 'QuiltSettings lists sewing');
    assert.deepEqual([field.type, field.additionalProperties], ['object', false]);
    assert.deepEqual(field.properties, {
      triangles: { enum: ['cut', 'sew', 'sewAndTrim'] },
      triangleSquares: { enum: ['twoAtATime', 'fourAtATime', 'eightAtATime', 'oneAtATime'] },
      flyingGeese: { enum: ['fourAtATime', 'stitchAndFlip'] },
    });
    assert.deepEqual(Object.fromEntries(Object.entries(field.properties).map(([kind, { enum: values }]) => [kind, values])), Q.cutPlan.sewingRules,
      'the rules the app keeps them by');
  });
  // One at a time (after D3c). The schema's whole rule for sewing is an object of no other key, each key's value in its enum.
  test('schema: a quilt file sewing triangle squares one at a time meets the sewing rule, and its description names the way', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const field = window.QUILT_SCHEMA.$defs.QuiltSettings.properties.sewing;
    const meets = (sewing) => Object.entries(sewing).every(([kind, value]) => Object.prototype.hasOwnProperty.call(field.properties, kind) && field.properties[kind].enum.includes(value));
    assert.ok(meets({ triangles: 'sew', triangleSquares: 'oneAtATime' }), 'sew first, one at a time');
    assert.ok(meets({ triangleSquares: 'oneAtATime' }), 'cutting first, one at a time kept');
    assert.ok(!meets({ triangleSquares: 'threeAtATime' }), 'a way the schema does not list');
    assert.ok(field.description.includes('one at a time'), field.description);
  });

  // ---------------------------------------------------------------- linked blocks (D3a-2)
  // A schema entry without its description, which is prose.
  const ruleOf = (entry) => Object.fromEntries(Object.entries(entry).filter(([key]) => key !== 'description'));
  const IDENTIFIER = { $ref: '#/$defs/Identifier' };
  const OWN_IDENTIFIER = { ...IDENTIFIER, not: { enum: PROTOTYPE_NAMES } };

  test('schema: the file\'s blocks are a list of $defs.Block, up to 500', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const field = window.QUILT_SCHEMA.properties.blocks;
    assert.ok(field, 'the file lists blocks');
    assert.deepEqual(ruleOf(field), { type: 'array', maxItems: 500, items: { $ref: '#/$defs/Block' } });
    assert.equal(field.maxItems, Q.blocks.LIMITS.definitions, 'the cap the repair keeps to');
    assert.equal(window.QUILT_SCHEMA.$defs.QuiltSettings.properties.blocks, undefined, 'the quilt holds none');
  });

  test('schema: $defs.Block and $defs.BlockPart allow no other field', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const { Block, BlockPart } = window.QUILT_SCHEMA.$defs;
    assert.ok(Block && BlockPart, '$defs holds Block and BlockPart');
    const BLOCK_FIELDS = ['height', 'id', 'name', 'parts', 'width'];
    assert.deepEqual([Block.type, Block.additionalProperties, [...Block.required].sort(), Object.keys(Block.properties).sort()],
      ['object', false, BLOCK_FIELDS, ['construction', ...BLOCK_FIELDS]]);
    assert.deepEqual(ruleOf(Block.properties.construction), { $ref: '#/$defs/Construction' });
    const { LIMITS } = Q.blocks;
    assert.deepEqual(ruleOf(Block.properties.id), OWN_IDENTIFIER);
    assert.deepEqual(ruleOf(Block.properties.name), { type: 'string', minLength: 1, maxLength: LIMITS.nameLength, pattern: '\\S' });
    // The milestone 4 review, I2: a side can be cut.
    for (const side of ['width', 'height']) assert.deepEqual(ruleOf(Block.properties[side]), { $ref: '#/$defs/CuttableLength', maximum: LIMITS.side }, side);
    assert.deepEqual(ruleOf(Block.properties.parts), { type: 'array', minItems: 1, maxItems: LIMITS.parts, items: { $ref: '#/$defs/BlockPart' } });

    // A part carries its fabric and optional print placement.
    const PART_FIELDS = ['fabricId', 'flipX', 'flipY', 'id', 'rotation', 'scale', 'shapeId', 'x', 'y'];
    assert.deepEqual([BlockPart.type, BlockPart.additionalProperties, [...BlockPart.required].sort(), Object.keys(BlockPart.properties).sort()],
      ['object', false, PART_FIELDS, [...PART_FIELDS, 'fill', 'exactCut'].sort()]);
    const part = BlockPart.properties, piece = window.QUILT_SCHEMA.$defs.Piece.properties;
    assert.deepEqual([ruleOf(part.id), ruleOf(part.shapeId)], [OWN_IDENTIFIER, IDENTIFIER]);
    assert.deepEqual([ruleOf(part.fabricId), ruleOf(part.fill)], [ruleOf(piece.fabricId), ruleOf(piece.fill)], 'a piece\'s rules for fabric and print placement');
    for (const key of ['x', 'y']) assert.deepEqual(ruleOf(part[key]), { type: 'number', minimum: -100000, maximum: 100000 }, key);
    for (const key of ['flipX', 'flipY']) assert.deepEqual(ruleOf(part[key]), { type: 'integer', enum: [-1, 1] }, key);
    assert.deepEqual(ruleOf(part.scale), { $ref: '#/$defs/PositiveNumber', maximum: 1000 }, 'scale');
    assert.deepEqual(ruleOf(part.rotation), { type: 'number' }, 'rotation');
    for (const record of [part, piece]) assert.deepEqual(ruleOf(record.exactCut), { const: true });
    assert.deepEqual([piece.x.maximum, piece.scale.maximum], [Q.geo.MAX_COORDINATE, Q.geo.MAX_PIECE_SCALE], 'the limits a piece has, which the repair keeps a part to');
  });

  test('schema: a Format 3 file holds the design tree and derives the quilt size from its layout', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const { properties, required, additionalProperties, $defs } = window.QUILT_SCHEMA;
    assert.deepEqual([properties.version.const, properties.pieces, additionalProperties], [3, undefined, false], 'Format 3 with no flattened pieces');
    assert.deepEqual([...required].sort(), ['app', 'blocks', 'fabrics', 'layout', 'name', 'order', 'quilt', 'shapes', 'version']);
    assert.deepEqual([$defs.QuiltSettings.properties.width, $defs.QuiltSettings.properties.height], [undefined, undefined], 'no size on the quilt');
    assert.deepEqual([...$defs.Centre.required].sort(), ['grids', 'height', 'pieces', 'width']);
    assert.equal($defs.Piece.properties.block, undefined, 'a loose piece links to no block');
  });

  // D3a fix wave: the app reads every id in a quilt file by one rule, Q.geo's.
  test("schema: $defs.Identifier is the rule Q.geo reads every id by", () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const { pattern } = window.QUILT_SCHEMA.$defs.Identifier;
    assert.ok(Q.geo.IDENTIFIER instanceof RegExp, 'Q.geo gives the rule');
    assert.equal(Q.geo.IDENTIFIER.source, pattern);
    assert.deepEqual(['blk_9p', 'b12', 'x'.repeat(64), 'x'.repeat(65), 'b 1', '', 7].map(Q.geo.isIdentifier), [true, true, true, false, false, false, false]);
    assert.deepEqual(['__proto__', 'constructor', 'prototype', 'toString', 'b1'].map(Q.geo.isPrototypeName), [true, true, true, false, false]);
  });

  // ---------------------------------------------------------------- files against the schema (task 4.1)
  // The page has no JSON Schema validator, so schemaErrors reads the Draft 2020-12 keywords the schema uses and throws
  // on any other, so no rule is passed over in silence. unevaluatedProperties sees the properties that the keywords
  // beside it, and the subschemas at the same place that passed, evaluated, as the draft collects them.
  const SCHEMA_KEYWORDS = new Set([
    '$schema', '$id', '$defs', '$ref', 'title', 'description', 'default',
    'type', 'const', 'enum', 'minimum', 'maximum', 'exclusiveMinimum', 'exclusiveMaximum', 'minLength', 'maxLength', 'pattern',
    'prefixItems', 'items', 'minItems', 'maxItems', 'uniqueItems',
    'properties', 'required', 'additionalProperties', 'propertyNames', 'maxProperties', 'unevaluatedProperties',
    'allOf', 'anyOf', 'oneOf', 'not', 'if', 'then', 'else',
  ]);
  const SUBSCHEMA_MAPS = new Set(['$defs', 'properties']);
  const SUBSCHEMA_LISTS = new Set(['prefixItems', 'allOf', 'anyOf', 'oneOf']);
  const SUBSCHEMAS = new Set(['items', 'additionalProperties', 'propertyNames', 'unevaluatedProperties', 'not', 'if', 'then', 'else']);

  const hasOwn = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
  const JSON_TYPES = {
    null: (value) => value === null,
    boolean: (value) => typeof value === 'boolean',
    object: isObject,
    array: Array.isArray,
    number: (value) => typeof value === 'number',
    integer: Number.isInteger,
    string: (value) => typeof value === 'string',
  };
  // A JSON value as text with every object's keys sorted, so two equal values give the same text.
  const canonical = (value) => JSON.stringify(value, (key, v) => (isObject(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v));
  const isSameJson = (a, b) => canonical(a) === canonical(b);

  // Every keyword the schema and its subschemas use.
  function keywordsOf(schema, found = new Set()) {
    if (!isObject(schema)) return found;
    for (const [key, value] of Object.entries(schema)) {
      found.add(key);
      if (SUBSCHEMA_MAPS.has(key)) Object.values(value).forEach((sub) => keywordsOf(sub, found));
      else if (SUBSCHEMA_LISTS.has(key)) value.forEach((sub) => keywordsOf(sub, found));
      else if (SUBSCHEMAS.has(key)) keywordsOf(value, found);
    }
    return found;
  }

  // What `value` breaks of the schema `root`, one line each ("/layout/borders/0/own: ..."); none when it meets it.
  function schemaErrors(root, value) {
    const resolve = (ref) => {
      if (!ref.startsWith('#/')) throw new Error(`schemaErrors reads only refs within the schema: ${ref}`);
      return ref.slice(2).split('/').reduce((node, key) => node[key], root);
    };

    // { errors, evaluated }: what the value breaks, and the names of its properties this schema evaluated.
    function check(schema, value, at) {
      const errors = [], evaluated = new Set();
      if (schema === true) return { errors, evaluated };
      if (schema === false) return { errors: [`${at || '/'}: nothing may be here`], evaluated };
      const unknown = Object.keys(schema).filter((key) => !SCHEMA_KEYWORDS.has(key));
      if (unknown.length) throw new Error(`schemaErrors does not read ${unknown.join(', ')} (at ${at || '/'})`);
      const fail = (message) => errors.push(`${at || '/'}: ${message}`);
      const takeErrors = (result) => errors.push(...result.errors);
      const take = (result) => {
        takeErrors(result);
        result.evaluated.forEach((key) => evaluated.add(key));
      };
      checkValue(schema, value, fail);
      if (Array.isArray(value)) checkArray(schema, value, at, fail, takeErrors);
      if (isObject(value)) checkObject(schema, value, at, fail, takeErrors, evaluated);
      checkApplicators(schema, value, at, fail, take);
      if (isObject(value) && hasOwn(schema, 'unevaluatedProperties')) {
        for (const key of Object.keys(value).filter((k) => !evaluated.has(k))) takeErrors(check(schema.unevaluatedProperties, value[key], `${at}/${key}`));
      }
      return { errors, evaluated };
    }

    function checkValue(schema, value, fail) {
      if (hasOwn(schema, 'type')) {
        const types = [].concat(schema.type);
        if (!types.some((type) => JSON_TYPES[type](value))) fail(`not of type ${types.join(' or ')}`);
      }
      if (hasOwn(schema, 'const') && !isSameJson(value, schema.const)) fail(`not ${canonical(schema.const)}`);
      if (hasOwn(schema, 'enum') && !schema.enum.some((choice) => isSameJson(value, choice))) fail(`not one of ${canonical(schema.enum)}`);
      if (typeof value === 'number') {
        if (hasOwn(schema, 'minimum') && value < schema.minimum) fail(`under ${schema.minimum}`);
        if (hasOwn(schema, 'maximum') && value > schema.maximum) fail(`over ${schema.maximum}`);
        if (hasOwn(schema, 'exclusiveMinimum') && value <= schema.exclusiveMinimum) fail(`not over ${schema.exclusiveMinimum}`);
        if (hasOwn(schema, 'exclusiveMaximum') && value >= schema.exclusiveMaximum) fail(`not under ${schema.exclusiveMaximum}`);
      }
      if (typeof value === 'string') {
        const length = Array.from(value).length;
        if (hasOwn(schema, 'minLength') && length < schema.minLength) fail(`shorter than ${schema.minLength}`);
        if (hasOwn(schema, 'maxLength') && length > schema.maxLength) fail(`longer than ${schema.maxLength}`);
        if (hasOwn(schema, 'pattern') && !new RegExp(schema.pattern, 'u').test(value)) fail(`does not match ${schema.pattern}`);
      }
    }

    function checkArray(schema, value, at, fail, takeErrors) {
      const prefix = schema.prefixItems || [];
      value.forEach((item, i) => {
        const itemSchema = i < prefix.length ? prefix[i] : schema.items;
        if (itemSchema !== undefined) takeErrors(check(itemSchema, item, `${at}/${i}`));
      });
      if (hasOwn(schema, 'minItems') && value.length < schema.minItems) fail(`fewer than ${schema.minItems} items`);
      if (hasOwn(schema, 'maxItems') && value.length > schema.maxItems) fail(`more than ${schema.maxItems} items`);
      if (schema.uniqueItems === true && new Set(value.map(canonical)).size !== value.length) fail('an item repeats');
    }

    function checkObject(schema, value, at, fail, takeErrors, evaluated) {
      const keys = Object.keys(value), properties = schema.properties || {};
      for (const key of schema.required || []) if (!hasOwn(value, key)) fail(`${key} missing`);
      for (const key of keys) {
        const isListed = hasOwn(properties, key);
        if (isListed) takeErrors(check(properties[key], value[key], `${at}/${key}`));
        else if (hasOwn(schema, 'additionalProperties')) takeErrors(check(schema.additionalProperties, value[key], `${at}/${key}`));
        if (isListed || hasOwn(schema, 'additionalProperties')) evaluated.add(key);
        if (hasOwn(schema, 'propertyNames')) takeErrors(check(schema.propertyNames, key, `${at}/${key} (its name)`));
      }
      if (hasOwn(schema, 'maxProperties') && keys.length > schema.maxProperties) fail(`more than ${schema.maxProperties} properties`);
    }

    // The keywords that apply subschemas to the value itself: their annotations count for unevaluatedProperties when
    // they pass.
    function checkApplicators(schema, value, at, fail, take) {
      if (hasOwn(schema, '$ref')) take(check(resolve(schema.$ref), value, at));
      for (const sub of schema.allOf || []) take(check(sub, value, at));
      if (hasOwn(schema, 'anyOf')) {
        const passed = schema.anyOf.map((sub) => check(sub, value, at)).filter((result) => !result.errors.length);
        if (passed.length) passed.forEach(take);
        else fail('matches none of anyOf');
      }
      if (hasOwn(schema, 'oneOf')) {
        const passed = schema.oneOf.map((sub) => check(sub, value, at)).filter((result) => !result.errors.length);
        if (passed.length === 1) take(passed[0]);
        else fail(`matches ${passed.length} of oneOf, not 1`);
      }
      if (hasOwn(schema, 'not') && !check(schema.not, value, at).errors.length) fail('matches what not forbids');
      if (hasOwn(schema, 'if')) {
        const condition = check(schema.if, value, at);
        if (!condition.errors.length) {
          take(condition);
          if (hasOwn(schema, 'then')) take(check(schema.then, value, at));
        } else if (hasOwn(schema, 'else')) {
          take(check(schema.else, value, at));
        }
      }
    }

    return check(root, value, '').errors;
  }

  const errorsOf = (file) => schemaErrors(window.QUILT_SCHEMA, file);

  test('schema: exported linked instances and construction units match Format 3', () => {
    const file = JSON.parse(Q.store.exportProjectFile(fx.framedSampler(true)));
    assert.equal(file.version, 3);
    assert.ok(file.blocks.some((b) => b.construction?.across));
    assert.deepEqual(errorsOf(file), []);
    const { cells } = file.layout.centre.grids[0];
    delete cells[0].block;
    assert.ok(errorsOf(file).length);
  });
  const STRIPS = ['left', 'right', 'top', 'bottom'];

  test('schema: schemaErrors reads every keyword the schema uses', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    assert.deepEqual([...keywordsOf(window.QUILT_SCHEMA)].filter((key) => !SCHEMA_KEYWORDS.has(key)), []);
  });

  test('schema: every sample quilt meets the schema', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const files = Object.entries(Q.sampleQuiltFiles.files);
    assert.ok(files.length, 'the sample quilts are given');
    assert.deepEqual(files.map(([name, file]) => [name, errorsOf(file).slice(0, 3)]).filter(([, errors]) => errors.length), []);
  });

  // The store as these tests leave it: unlocked, a blank quilt (the export tests that follow read the page size from the
  // quilt held), and saved, so the next test's open does not meet a save half done.
  const storeTest = (name, fn) => test(name, async () => {
    try { fn(); } finally {
      Q.store.setLocked(false);
      Q.store.newProject(false);
      await Q.store.saveNow();
    }
  });

  test('schema: including corners and direction in a pieced border makes a round-trippable design', () => {
    const s = fx.framedSampler(true);
    const [main, accent, corner] = s.fabrics;
    const edit = Q.piecedBorders.change(s, { width: 4, style: 'sawtooth', direction: 'clockwise',
      fabricId: main.id, accentId: accent.id, cornerId: corner.id, replace: true }, Q.store.uid);
    assert.ok(edit.ok, edit.message);
    const file = JSON.parse(Q.store.exportProjectFile(Q.editCore.preview(s, edit)));
    assert.deepEqual(errorsOf(file), []);
    const [b] = file.layout.borders;
    b.mitred = true;
    assert.ok(errorsOf(file).length > 0);
    delete b.mitred;
    function rejected() {
      try { Q.store.readProjectFile(file); } catch (error) { return /pieced border/.test(error.message); }
      return false;
    }
    b.pattern.direction = 'left';
    assert.ok(errorsOf(file).length > 0);
    assert.ok(rejected());
    b.pattern.direction = 'clockwise';
    b.width = 3;
    assert.ok(rejected());
  });

  // The file the app saves after opening this one.
  function savedAfterOpening(file) {
    Q.store.importProjectFile(JSON.stringify(file));
    return JSON.parse(Q.store.exportProjectFile());
  }

  function assertImportRefused(file, message) {
    const before = Q.store.exportProjectFile();
    let error;
    try { Q.store.importProjectFile(JSON.stringify(file)); } catch (e) { error = e; }
    assert.ok(error instanceof Error && error.message.includes(message), error?.message || 'Expected a refusal');
    assert.equal(Q.store.exportProjectFile(), before);
  }

  storeTest('schema: every gate fixture, opened and saved again, meets the schema', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const fixtures = Object.entries(window.GATE_FIXTURES || {});
    assert.ok(fixtures.length, 'fixtures not given: run tests/run.sh');
    const failures = [];
    for (const [name, files] of fixtures) {
      for (const kind of ['start', 'saved'].filter((k) => hasOwn(files, k))) {
        const errors = errorsOf(savedAfterOpening(files[kind]));
        if (errors.length) failures.push([`${name} (${kind})`, errors.slice(0, 3)]);
      }
    }
    assert.deepEqual(failures, []);
  });

  storeTest('schema: a quilt with sashing or setting triangles and two borders, as the app saves it, meets the schema', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const fixtures = window.GATE_FIXTURES || {};
    assert.ok(fixtures.sashed && fixtures.onpoint, 'fixtures not given: run tests/run.sh');
    const S = () => Q.store.state;
    for (const [name, node] of [['sashed', 'sashing'], ['onpoint', 'triangles']]) {
      Q.store.importProjectFile(JSON.stringify(fixtures[name].saved));
      for (const width of [2, 1.5]) {
        assert.deepEqual(Q.quiltEdits.applyChange(Q.borders.addBorder(S(), { width, fabricId: S().fabrics[0].id }, Q.store.uid)), { applied: true }, `${name}: a ${width}″ border`);
      }
      const file = JSON.parse(Q.store.exportProjectFile());
      assert.ok(file.layout.centre.grids.some((grid) => grid[node]), `${name}: a grid with ${node}`);
      assert.deepEqual(file.layout.borders.map((border) => Object.keys(border.own)), [STRIPS, STRIPS], `${name}: two borders, each with its strips`);
      assert.deepEqual(errorsOf(file), [], name);
    }
  });

  // A small file holding one node of each kind, as the app writes them: a block grid laying a copy and a plain block,
  // with sashing; an on-point grid laying a copy and its corner triangles; a pieced grid; and a border.
  function schemaBase() {
    const copy = (rotation, id) => ({ kind: 'linked', block: 'blk', copy: { rotation, flipX: 1, flipY: 1 }, ids: { p1: id } });
    const noFill = { fabric: null, own: {} };
    return {
      app: 'quilt-designer', version: 3, name: 'Schema check', quilt: {}, locked: false,
      shapes: [{ id: 'sq3', name: 'Square 3', type: 'square', params: { size: 3 } }],
      fabrics: [{ id: 'navy', name: 'Navy', kind: 'color', color: '#22344f' }],
      blocks: [{ id: 'blk', name: 'Block', width: 3, height: 3,
        construction: { across: 1, units: [{ type: 'square', partIds: ['p1'] }] },
        parts: [{ id: 'p1', shapeId: 'sq3', x: 1.5, y: 1.5, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'navy' }] }],
      layout: {
        centre: { width: 20, height: 20, pieces: [], grids: [
          { id: 'g1', left: 0, top: 0, block: 'blk', arrangement: 'alternate', across: 2, down: 1,
            cells: [copy(0, 'c1'), { kind: 'plain', plain: { id: 'pl1' } }], plainFabric: null, triangles: null,
            sashing: { width: 1, fabric: null, cornerstones: true, cornerFabric: null, own: { 'u:r0:c0': { id: 's1' } } } },
          { id: 'g2', left: 0, top: 6, block: 'blk', arrangement: 'onPoint', across: 1, down: 1,
            cells: [copy(45, 'c2')], plainFabric: null, sashing: null,
            triangles: { ...noFill, own: { 'corner:topLeft': { id: 't1' }, 'corner:topRight': { id: 't2' }, 'corner:bottomRight': { id: 't3' }, 'corner:bottomLeft': { id: 't4' } } } },
          { id: 'g3', left: 10, top: 0, cellWidth: 3, cellHeight: 3, arrangement: 'pieced', across: 1, down: 1,
            cells: [{ kind: 'independent', pieces: [{ id: 'free', shapeId: 'sq3', x: 1.5, y: 1.5,
              rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'navy' }] }], plainFabric: null, triangles: null, sashing: null },
        ] },
        borders: [{ width: 2, fabric: 'navy', own: { left: { id: 'b1' }, right: { id: 'b2' }, top: { id: 'b3' }, bottom: { id: 'b4', fabricId: null } } }],
      },
      order: ['free', 'c1', 'pl1', 's1', 'c2', 't1', 't2', 't3', 't4', 'b1', 'b2', 'b3', 'b4'],
    };
  }

  // Each case is [what, change, 'meets' | 'fails']: the change made to a fresh base file, and whether the file then
  // meets the schema. One assertion shows every case.
  function assertSchemaVerdicts(cases) {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const verdictOf = (change) => {
      const file = schemaBase();
      change(file);
      return errorsOf(file).length ? 'fails' : 'meets';
    };
    assert.deepEqual(cases.map(([what, change]) => [what, verdictOf(change)]), cases.map(([what, , verdict]) => [what, verdict]));
  }

  const asWritten = () => {};
  const gridOf = (file, i) => file.layout.centre.grids[i];
  const sashingOf = (file) => gridOf(file, 0).sashing;
  const NO_SASHING_FIELDS = { width: 1, fabric: null, cornerstones: false, cornerFabric: null, own: {} };

  test('schema: a draft unit names the right number of distinct parts and a freeform block can omit construction', () => {
    const unit = (type, partIds) => (file) => { file.blocks[0].construction.units = [{ type, partIds }]; };
    assertSchemaVerdicts([
      ['square', unit('square', ['p1']), 'meets'],
      ['paired halves', unit('hst', ['p1', 'p2']), 'meets'],
      ['unpaired half', unit('hst', ['p1']), 'fails'],
      ['repeated ID', unit('hst', ['p1', 'p1']), 'fails'],
      ['hourglass', unit('qst', ['p1', 'p2', 'p3', 'p4']), 'meets'],
      ['incomplete hourglass', unit('qst', ['p1', 'p2', 'p3']), 'fails'],
      ['invalid ID', unit('square', ['two words']), 'fails'],
      ['unknown unit type', unit('other', ['p1']), 'fails'],
      ['empty construction', (f) => { f.blocks[0].construction.units = []; }, 'fails'],
      ['over the draft limit', (f) => { f.blocks[0].construction.across = Q.draftUnits.MAX_ACROSS + 1; }, 'fails'],
      ['freeform', (f) => { delete f.blocks[0].construction; }, 'meets'],
    ]);
  });

  test('schema: a compound block can sequence flying geese, split units and individual patches', () => {
    const compound = (type, partIds) => (file) => {
      file.blocks[0].construction = { units: [{ type, partIds }, { type: 'patch', partIds: ['p4'] }] };
    };
    assertSchemaVerdicts([
      ['flying geese', compound('geese', ['p1', 'p2', 'p3']), 'meets'],
      ['split unit', compound('split', ['p1', 'p2', 'p3']), 'meets'],
      ['missing side', compound('geese', ['p1', 'p2']), 'fails'],
      ['repeated side', compound('split', ['p1', 'p2', 'p2']), 'fails'],
      ['draft square in a compound sequence', compound('square', ['p1']), 'fails'],
      ['patch in a square grid', (f) => { f.blocks[0].construction.units[0].type = 'patch'; }, 'fails'],
    ]);
  });

  storeTest('schema: a missing unit part is refused and freeform blocks stay freeform on reopen', () => {
    const file = schemaBase(), source = file.blocks[0];
    source.construction.units[0].partIds[0] = 'absent';
    assertImportRefused(file, 'sewing unit');
    delete source.construction;
    const saved = savedAfterOpening(file);
    assert.ok(!Object.hasOwn(saved.blocks[0], 'construction'));
    assert.deepEqual(saved.blocks[0].parts, source.parts);
    assert.deepEqual(savedAfterOpening(saved), saved);
    assert.deepEqual(errorsOf(saved), []);
  });

  storeTest('schema: every linked copy needs a complete map of unique piece IDs', () => {
    for (const ids of [{}, { p1: 'c1' }, { p1: 'c2', extra: 'c3' }]) {
      const file = schemaBase();
      gridOf(file, 1).cells[0].ids = ids;
      assertImportRefused(file, 'invalid block placement');
    }
  });

  test('schema: an empty position is explicit and a conflicting cell is refused before import', () => {
    assertSchemaVerdicts([
      ['empty', (f) => { gridOf(f, 0).cells[0] = { kind: 'empty' }; }, 'meets'],
      ['no kind', (f) => { delete gridOf(f, 0).cells[0].kind; }, 'fails'],
      ['wrong kind', (f) => { gridOf(f, 0).cells[0].kind = 'plain'; }, 'fails'],
      ['empty with a patch', (f) => { gridOf(f, 0).cells[1].kind = 'empty'; }, 'fails'],
    ]);
    for (const [gridIndex, cellIndex] of [[0, 1], [2, 0]]) {
      const file = schemaBase();
      gridOf(file, gridIndex).cells[cellIndex].ids = {};
      let error;
      try { Q.store.readProjectFile(file); } catch (e) { error = e; }
      assert.ok(error instanceof Error, 'A plain or independent cell cannot carry linked IDs');
    }
  });

  test("schema: a border's own holds its four strips, left, right, top and bottom, and a border is under 500″ wide", () => {
    const border = (file) => file.layout.borders[0];
    assertSchemaVerdicts([
      ['as written', asWritten, 'meets'],
      ['a strip missing', (f) => { delete border(f).own.top; }, 'fails'],
      ['a fifth strip', (f) => { border(f).own.middle = { id: 'b5' }; }, 'fails'],
      ['a strip without its id', (f) => { border(f).own.left = { fabricId: 'navy' }; }, 'fails'],
      ['499.5″ wide', (f) => { border(f).width = 499.5; }, 'meets'],
      ['500″ wide', (f) => { border(f).width = 500; }, 'fails'],
    ]);
  });

  test("schema: a sashing's and setting triangles' own are keyed by the slots they lay", () => {
    const addSlot = (own, key) => (file) => { own(file)[key] = { id: 'x1' }; };
    const sashingOwn = (file) => sashingOf(file).own, trianglesOwn = (file) => gridOf(file, 1).triangles.own;
    assertSchemaVerdicts([
      ['as written', asWritten, 'meets'],
      ['a strip across, a:r0', addSlot(sashingOwn, 'a:r0'), 'meets'],
      ['a strip across with cornerstones, a:r1:c0', addSlot(sashingOwn, 'a:r1:c0'), 'meets'],
      // The milestone 4 review, I2: 100 blocks across or down leave gaps 0 to 98, and no grid lays a slot past them.
      ['the last cornerstone, k:r98:c98', addSlot(sashingOwn, 'k:r98:c98'), 'meets'],
      ['k:r0:c99, past the last gap', addSlot(sashingOwn, 'k:r0:c99'), 'fails'],
      ['k:r99:c0, past the last gap', addSlot(sashingOwn, 'k:r99:c0'), 'fails'],
      ['the last upright strip, u:r99:c98', addSlot(sashingOwn, 'u:r99:c98'), 'meets'],
      ['u:r0:c99, past the last gap', addSlot(sashingOwn, 'u:r0:c99'), 'fails'],
      ['u:r100:c0, past the last row', addSlot(sashingOwn, 'u:r100:c0'), 'fails'],
      ['the last strip across, a:r98', addSlot(sashingOwn, 'a:r98'), 'meets'],
      ['a:r99, past the last gap', addSlot(sashingOwn, 'a:r99'), 'fails'],
      ['the last strip across with cornerstones, a:r98:c99', addSlot(sashingOwn, 'a:r98:c99'), 'meets'],
      ['a:r99:c0, past the last gap', addSlot(sashingOwn, 'a:r99:c0'), 'fails'],
      ['a:r0:c100, past the last block', addSlot(sashingOwn, 'a:r0:c100'), 'fails'],
      ['u:r0, no column', addSlot(sashingOwn, 'u:r0'), 'fails'],
      ['a:r01, a leading zero', addSlot(sashingOwn, 'a:r01'), 'fails'],
      ['k:r0:c100, past the last gap', addSlot(sashingOwn, 'k:r0:c100'), 'fails'],
      ['left, a border\'s key', addSlot(sashingOwn, 'left'), 'fails'],
      ['a side triangle, side:left:12', addSlot(trianglesOwn, 'side:left:12'), 'meets'],
      ['the last side triangle, side:top:98', addSlot(trianglesOwn, 'side:top:98'), 'meets'],
      ['side:top:99, past the last gap', addSlot(trianglesOwn, 'side:top:99'), 'fails'],
      ['side:top:100', addSlot(trianglesOwn, 'side:top:100'), 'fails'],
      ['side:middle:0', addSlot(trianglesOwn, 'side:middle:0'), 'fails'],
      ['corner:top', addSlot(trianglesOwn, 'corner:top'), 'fails'],
    ]);
  });

  test('schema: pieced grids allow independent and plain patches while on-point grids reserve setting triangles', () => {
    assertSchemaVerdicts([
      ['as written', asWritten, 'meets'],
      ['an independent cell without any pieces', (f) => { gridOf(f, 2).cells[0].pieces = []; }, 'fails'],
      ['a pieced grid with sashing', (f) => { gridOf(f, 2).sashing = { ...NO_SASHING_FIELDS }; }, 'meets'],
      ['a block grid set pieced', (f) => { gridOf(f, 0).arrangement = 'pieced'; }, 'fails'],
      ['a pieced grid set straight', (f) => { gridOf(f, 2).arrangement = 'straight'; }, 'fails'],
      ['a pieced grid holding a copy', (f) => { gridOf(f, 2).cells = [{ kind: 'linked', block: 'blk', copy: { rotation: 0, flipX: 1, flipY: 1 }, ids: { p1: 'x1' } }]; }, 'fails'],
      ['a pieced grid holding a plain block', (f) => { gridOf(f, 2).cells = [{ kind: 'plain', plain: { id: 'x1' } }]; }, 'meets'],
      ['an on-point grid with sashing', (f) => { gridOf(f, 1).sashing = { ...NO_SASHING_FIELDS }; }, 'fails'],
      ['an on-point grid holding a plain block', (f) => { gridOf(f, 1).cells = [{ kind: 'plain', plain: { id: 'x1' } }]; }, 'fails'],
      ['an alternate grid with triangles', (f) => { gridOf(f, 0).triangles = { fabric: null, own: {} }; }, 'fails'],
      ['a pieced grid with triangles', (f) => { gridOf(f, 2).triangles = { fabric: null, own: {} }; }, 'fails'],
    ]);
  });

  test("schema: no grid is named centre, and no definition, part, copy's part key or amount on hand names an object's prototype", () => {
    // A key that names a prototype is an own key only as JSON.parse makes it.
    const withKey = (key, value) => JSON.parse(`{${JSON.stringify(key)}:${JSON.stringify(value)}}`);
    assertSchemaVerdicts([
      ['as written', asWritten, 'meets'],
      ['a grid named centre', (f) => { gridOf(f, 0).id = 'centre'; }, 'fails'],
      ['a grid named constructor', (f) => { gridOf(f, 0).id = 'constructor'; }, 'fails'],
      ['a definition named __proto__', (f) => { f.blocks[0].id = '__proto__'; }, 'fails'],
      ['a part named prototype', (f) => { f.blocks[0].parts[0].id = 'prototype'; }, 'fails'],
      ["a copy's part key __proto__", (f) => { gridOf(f, 0).cells[0].ids = withKey('__proto__', 'c1'); }, 'fails'],
      ['an amount on hand of navy', (f) => { f.quilt.onHand = withKey('navy', { amount: 1, unit: 'yard' }); }, 'meets'],
      ['an amount on hand of __proto__', (f) => { f.quilt.onHand = withKey('__proto__', { amount: 1, unit: 'yard' }); }, 'fails'],
    ]);
  });

  test('schema: image fabric dataUrl allows only raster base64 MIME types', () => {
    const withImage = (dataUrl) => (f) => {
      f.fabrics.push({ id: 'img1', name: 'Print', kind: 'image', dataUrl, imgW: 16, imgH: 16, widthIn: 4 });
    };
    assertSchemaVerdicts([
      ['image/png', withImage('data:image/png;base64,AAAA'), 'meets'],
      ['image/jpeg', withImage('data:image/jpeg;base64,AAAA'), 'meets'],
      ['image/webp', withImage('data:image/webp;base64,AAAA'), 'meets'],
      ['image/gif', withImage('data:image/gif;base64,AAAA'), 'meets'],
      ['image/svg+xml', withImage('data:image/svg+xml;base64,PHN2Zy8+'), 'fails'],
      ['text/html', withImage('data:text/html;base64,PGgxPnhzczwvaDE+'), 'fails'],
      ['empty data:,', withImage('data:,'), 'fails'],
      ['uppercase MIME', withImage('data:IMAGE/PNG;base64,AAAA'), 'fails'],
    ]);
  });

  storeTest('schema: non-object quilt, active MIME dataUrl, and uppercase raster MIME all save meeting the schema', () => {
    const b64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';
    assertSavedFilesMeetSchema([
      ['non-object quilt string', changed((f) => { f.quilt = 'corrupted'; })],
      ['svg fabric repaired to grey solid', changed((f) => {
        f.fabrics.push({ id: 'evil', name: 'Evil', kind: 'image', dataUrl: 'data:image/svg+xml;base64,PHN2Zy8+', imgW: 16, imgH: 16, widthIn: 4 });
      })],
      ['uppercase raster MIME normalized', changed((f) => {
        f.fabrics.push({ id: 'upper', name: 'Upper', kind: 'image', dataUrl: `DATA:IMAGE/PNG;BASE64,${b64}`, imgW: 1, imgH: 1, widthIn: 4 });
      })],
    ]);
  });

  test('schema: order names each piece once', () => {
    assertSchemaVerdicts([
      ['as written', asWritten, 'meets'],
      ['an id twice', (f) => { f.order.push(f.order[0]); }, 'fails'],
    ]);
  });

  test('schema: a structurally valid file still needs a complete drawing order and existing part shapes', () => {
    const { properties, $defs } = window.QUILT_SCHEMA;
    for (const field of [properties.order, $defs.BlockPart.properties.shapeId])
      assert.ok(/rejects the file/.test(field.description), field.description);
    const original = schemaBase();
    assert.deepEqual(errorsOf(original), []);
    assert.deepEqual(Q.store.readProjectFile(original).opened.tree.order, original.order);
    for (const [change, message] of [
      [file => file.order.pop(), 'drawing order'],
      [file => file.order.push('absent'), 'drawing order'],
      [file => { file.blocks[0].parts[0].shapeId = 'absent'; }, 'remove a block or its parts'],
    ]) {
      const file = structuredClone(original);
      change(file);
      assert.deepEqual(errorsOf(file), []);
      assertImportRefused(file, message);
    }
  });

  test('schema: slot keys must match the actual grid and reserved block IDs prevent opening', () => {
    const { Block, SashingSlots, TriangleSlots } = window.QUILT_SCHEMA.$defs;
    for (const field of [Block, SashingSlots, TriangleSlots])
      assert.ok(/rejects the file/.test(field.description), field.description);
    for (const change of [
      file => { sashingOf(file).own['u:r99:c98'] = { id: 'extra' }; },
      file => { delete sashingOf(file).own['u:r0:c0']; },
      file => { gridOf(file, 1).triangles.own['side:top:98'] = { id: 'extra' }; },
      file => { delete gridOf(file, 1).triangles.own['corner:topLeft']; },
    ]) {
      const file = schemaBase();
      change(file);
      assert.deepEqual(errorsOf(file), []);
      assertImportRefused(file, 'invalid block placement');
    }
    for (const id of PROTOTYPE_NAMES) {
      const file = schemaBase();
      file.blocks[0].id = id;
      for (const grid of file.layout.centre.grids.filter(g => g.block)) {
        grid.block = id;
        grid.cells[0].block = id;
      }
      assert.ok(errorsOf(file).length);
      assertImportRefused(file, 'remove a block or its parts');
    }
  });

  // ---------------------------------------------------------------- the milestone 4 review's fixes (task 4.5)
  const changed = (change) => {
    const file = schemaBase();
    change(file);
    return file;
  };
  const loosePiece = (over) => ({ id: 'lp', shapeId: 'sq3', x: 12, y: 12, rotation: 0, flipX: 1, flipY: 1, scale: 1, fabricId: 'navy', ...over });
  const withLoosePiece = (over) => (file) => {
    const piece = loosePiece(over);
    if (file.order.includes(piece.id)) piece.id += '_' + file.order.length;
    file.layout.centre.pieces.push(piece);
    file.order.push(piece.id);
  };
  // Each case is [what, file]. One assertion shows the errors of every case's file as the app saves it after opening it.
  function assertSavedFilesMeetSchema(cases) {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    assert.deepEqual(cases.map(([what, file]) => [what, errorsOf(savedAfterOpening(file)).slice(0, 3)]), cases.map(([what]) => [what, []]));
  }

  // I1: whatever a loose piece holds, the file the app saves after opening it meets the schema.
  storeTest('schema: a loose piece whose print placement is no object or has a zoom not above 0, or that holds a field the format lacks, is saved meeting the schema', () => {
    assertSavedFilesMeetSchema([
      ['fill null', changed(withLoosePiece({ fill: null }))],
      ['fill "bad"', changed(withLoosePiece({ fill: 'bad' }))],
      ['fill zoom -1', changed(withLoosePiece({ fill: { zoom: -1 } }))],
      ['fill zoom 0', changed(withLoosePiece({ fill: { zoom: 0, rotation: 30 } }))],
      ['a field the format lacks', changed(withLoosePiece({ note: 'mine' }))],
    ]);
  });

  // I1 and call 1 of the fix plan: every record but the quilt and a print placement drops the fields the format lacks.
  storeTest('schema: a field the format lacks on a shape, fabric, definition, part, grid, cell, copy, sashing, triangles, border or slot is dropped, and the file saved meets the schema', () => {
    const withNote = (record) => { record.note = 'mine'; };
    assertSavedFilesMeetSchema([
      ['a shape', changed((f) => withNote(f.shapes[0]))],
      ['a fabric', changed((f) => withNote(f.fabrics[0]))],
      ['a definition', changed((f) => withNote(f.blocks[0]))],
      ['a part', changed((f) => withNote(f.blocks[0].parts[0]))],
      ['a block grid', changed((f) => withNote(gridOf(f, 0)))],
      ['a pieced grid', changed((f) => withNote(gridOf(f, 2)))],
      ['a cell holding a copy', changed((f) => withNote(gridOf(f, 0).cells[0]))],
      ['its copy', changed((f) => withNote(gridOf(f, 0).cells[0].copy))],
      ['a cell holding a plain block', changed((f) => withNote(gridOf(f, 0).cells[1]))],
      ['a cell holding loose pieces', changed((f) => withNote(gridOf(f, 2).cells[0]))],
      ['the sashing', changed((f) => withNote(sashingOf(f)))],
      ['the setting triangles', changed((f) => withNote(gridOf(f, 1).triangles))],
      ['a border', changed((f) => withNote(f.layout.borders[0]))],
      ['a plain block', changed((f) => withNote(gridOf(f, 0).cells[1].plain))],
      ['a sashing slot', changed((f) => withNote(sashingOf(f).own['u:r0:c0']))],
      ['a triangle slot', changed((f) => withNote(gridOf(f, 1).triangles.own['corner:topLeft']))],
      ['a border slot', changed((f) => withNote(f.layout.borders[0].own.left))],
    ]);
  });

  // I1 and I2: a drawn shape has no sizes, a fabric's boughtAs is text, and the quilt's side can be cut.
  storeTest("schema: a drawn shape's sizes, a bought-as unit that is not text, and a quilt side that cannot be cut are repaired, and the file saved meets the schema", () => {
    assertSavedFilesMeetSchema([
      ['a drawn shape with sizes', changed((f) => { f.shapes.push({ id: 'drawn', name: 'Drawn', type: 'custom', params: { size: 3 }, points: [[0, 0], [2, 0], [1, 2]] }); })],
      ['a fabric bought as 5', changed((f) => { f.fabrics[0].boughtAs = 5; })],
      ['a centre 0.00004″ wide', changed((f) => { f.layout.centre.width = 0.00004; })],
    ]);
  });

  // Call 1 of the fix plan: the fields the format promises to keep are kept, and the schema allows them.
  storeTest('schema: a field the format lacks on the quilt or a print placement, and a bought-as unit this version does not know, are kept, and the file saved meets the schema', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const saved = savedAfterOpening(changed((f) => {
      f.quilt.futureSetting = { on: true };
      f.fabrics[0].boughtAs = 'bolt';
      withLoosePiece({ fill: { zoom: 2, futureField: 'x' } })(f);
    }));
    assert.deepEqual([saved.quilt.futureSetting, saved.fabrics[0].boughtAs, saved.layout.centre.pieces[0].fill], [{ on: true }, 'bolt', { zoom: 2, futureField: 'x' }]);
    assert.deepEqual(errorsOf(saved), []);
  });

  // I2: the schema refuses what the app cannot keep. A length that can be cut is at least 0.00005″: the app keeps
  // lengths to 0.0001″, and a thinner one rounds to 0.
  test('schema: a width or side that cannot be cut, a name of nothing but blank characters, and a square past ±100,000″ fail', () => {
    const border = (f) => f.layout.borders[0];
    assertSchemaVerdicts([
      ['as written', asWritten, 'meets'],
      ['a border 0.00005″ wide', (f) => { border(f).width = 0.00005; }, 'meets'],
      ['a border 0.00004″ wide', (f) => { border(f).width = 0.00004; }, 'fails'],
      ['sashing 0.00005″ wide', (f) => { sashingOf(f).width = 0.00005; }, 'meets'],
      ['sashing 0.00004″ wide', (f) => { sashingOf(f).width = 0.00004; }, 'fails'],
      ['a block 0.00005″ wide', (f) => { f.blocks[0].width = 0.00005; }, 'meets'],
      ['a block 0.00004″ wide', (f) => { f.blocks[0].width = 0.00004; }, 'fails'],
      ['a block 0.00004″ high', (f) => { f.blocks[0].height = 0.00004; }, 'fails'],
      ["a pieced grid's cell 0.00004″ wide", (f) => { gridOf(f, 2).cellWidth = 0.00004; }, 'fails'],
      ["a pieced grid's cell 0.00004″ high", (f) => { gridOf(f, 2).cellHeight = 0.00004; }, 'fails'],
      ['a centre 0.00005″ wide', (f) => { f.layout.centre.width = 0.00005; }, 'meets'],
      ['a centre 0.00004″ wide', (f) => { f.layout.centre.width = 0.00004; }, 'fails'],
      ['a centre 0.00004″ high', (f) => { f.layout.centre.height = 0.00004; }, 'fails'],
      ['the name "   "', (f) => { f.name = '   '; }, 'fails'],
      ['a name of tabs and line breaks', (f) => { f.name = '\t\n'; }, 'fails'],
      ['the name " a "', (f) => { f.name = ' a '; }, 'meets'],
      // The blank characters are JavaScript's, which String.prototype.trim removes: the app's rule for a name.
      ['a name of a no-break space U+FEFF', (f) => { f.name = '\ufeff'; }, 'fails'],
      ['a name of the separator U+001C', (f) => { f.name = '\u001c'; }, 'meets'],
      ['a name of the next line U+0085', (f) => { f.name = '\u0085'; }, 'meets'],
      ['a square 100,000″', (f) => { f.shapes[0].params.size = 100000; }, 'meets'],
      ['a square 150,000″', (f) => { f.shapes[0].params.size = 150000; }, 'fails'],
    ]);
  });

  // I2: a built-in shape's length size is capped at the largest number that still builds an outline within ±100,000″
  // (Q.geo.MAX_COORDINATE), the next number up building none. Every outline grows with each length, so the largest fit
  // has the shape's other lengths as small as a number goes, each count and choice tried: a size past its cap builds no
  // usable outline whatever the others are, and the open removes the shape, while one at it may be kept and saved
  // (task 4.5, A10: a cap to 0.0001″ refused a square of 100,000.00004″ the app keeps). A size that never takes the
  // outline out of range on its own (a drunkard's path's curve, which stops at its square) has no cap.
  test("schema: each built-in shape's length is capped where its outline leaves ±100,000″", () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const SMALLEST = Number.MIN_VALUE, HUGE = 1e12;
    // The next number up from a number above 0: doubles above 0 order as their bits.
    const nextUp = (value) => {
      const bits = new BigInt64Array(new Float64Array([value]).buffer);
      bits[0] += 1n;
      return new Float64Array(bits.buffer)[0];
    };
    const isUsable = (type, params) => geo.buildShape(type, params).every(([x, y]) => geo.isCoordinate(x) && geo.isCoordinate(y));
    const counts = Array.from({ length: geo.MAX_SHAPE_COUNT - geo.MIN_SHAPE_COUNT + 1 }, (_, i) => geo.MIN_SHAPE_COUNT + i);
    // Every set of the type's other sizes to try beside `key`: lengths at their smallest, each count and each choice.
    const othersOf = (sizes, key) => sizes.filter((size) => size.key !== key).reduce((sets, size) => {
      const values = size.integer ? counts : size.choices || [SMALLEST];
      return sets.flatMap((set) => values.map((value) => ({ ...set, [size.key]: value })));
    }, [{}]);
    const branches = new Map(window.QUILT_SCHEMA.$defs.Shape.oneOf.map((branch) => [branch.properties.type.const, branch]));
    const wrong = [];
    for (const [type, { params: sizes }] of Object.entries(geo.SHAPE_TYPES)) {
      for (const { key } of sizes.filter((size) => !size.integer && !size.choices)) {
        const others = othersOf(sizes, key);
        const fits = (value) => others.some((set) => isUsable(type, { ...set, [key]: value }));
        const cap = branches.get(type).properties.params.properties[key].maximum;
        const isRight = cap === undefined ? fits(HUGE) : fits(cap) && !fits(nextUp(cap));
        if (!isRight) wrong.push(`${type}.${key}: ${cap}`);
      }
    }
    assert.deepEqual(wrong, []);
  });

  // M11: an amount on hand counts only while it is whole in any unit but the yard, and in a unit the app knows.
  test('schema: an amount on hand is a whole number in any unit but the yard, and in a unit the app knows', () => {
    const onHand = (amount, unit) => (f) => { f.quilt.onHand = { navy: { amount, unit } }; };
    assertSchemaVerdicts([
      ['1.5 yards', onHand(1.5, 'yard'), 'meets'],
      ['2 charm squares', onHand(2, 'charm'), 'meets'],
      ['1.5 charm squares', onHand(1.5, 'charm'), 'fails'],
      ['1.5 fat quarters', onHand(1.5, 'fatQuarter'), 'fails'],
      ['2 bolts', onHand(2, 'bolt'), 'fails'],
    ]);
  });

  // M11 and M12: each rule here fails a case when it is taken out of the schema.
  test('schema: cell kinds are exclusive, block grids derive their dimensions and the border limit is enforced', () => {
    const borders = (count) => (f) => { f.layout.borders = Array.from({ length: count }, () => JSON.parse(JSON.stringify(f.layout.borders[0]))); };
    assertSchemaVerdicts([
      ['as written', asWritten, 'meets'],
      ['a cell holding a plain block and ids', (f) => { gridOf(f, 0).cells[1].ids = {}; }, 'fails'],
      ['a cell holding loose pieces and ids', (f) => { gridOf(f, 2).cells[0].ids = {}; }, 'fails'],
      ['a cell holding a plain block and loose pieces', (f) => { gridOf(f, 0).cells[1].pieces = []; }, 'fails'],
      ['a cell holding a copy and a plain block', (f) => { gridOf(f, 0).cells[0].plain = { id: 'x1' }; }, 'fails'],
      ['a block grid with a plain fabric', (f) => { gridOf(f, 0).plainFabric = 'navy'; }, 'meets'],
      ['a pieced grid with a plain fabric', (f) => { gridOf(f, 2).plainFabric = 'navy'; }, 'meets'],
      ['a block grid with a cell width', (f) => { gridOf(f, 0).cellWidth = 3; }, 'fails'],
      ['a block grid with a cell height', (f) => { gridOf(f, 0).cellHeight = 3; }, 'fails'],
      ['a border slot with a field the format lacks', (f) => { f.layout.borders[0].own.left.note = 'mine'; }, 'fails'],
      ['a sashing slot with a field the format lacks', (f) => { sashingOf(f).own['u:r0:c0'].note = 'mine'; }, 'fails'],
      ['20 borders', borders(20), 'meets'],
      ['21 borders', borders(21), 'fails'],
    ]);
  });

  storeTest('schema: the base file opens and saves twice with nothing repaired', () => {
    const file = schemaBase(), saved = savedAfterOpening(file);
    const treeOf = ({ shapes, fabrics, blocks, layout, order }) => ({ shapes, fabrics, blocks, layout, order });
    assert.equal(saved.version, 3);
    assert.deepEqual(treeOf(saved), treeOf(file));
    assert.deepEqual(savedAfterOpening(saved), saved);
    assert.deepEqual(Q.store.lastRepairs(), Q.store.NO_REPAIRS);
  });

  storeTest('schema: a saved quilt drops unknown block fields and refuses a definition too thin to cut', () => {
    assert.ok(window.GATE_FIXTURES, 'fixtures not given: run tests/run.sh');
    const straight = (change) => {
      const file = structuredClone(window.GATE_FIXTURES.straight.saved);
      change(file.blocks[0]);
      return file;
    };
    const tiny = straight((definition) => { definition.width = 0.00001; definition.height = 0.00001; });
    assertSavedFilesMeetSchema([
      ['a definition with a field the format lacks', straight((definition) => { definition.note = 'mine'; })],
      ['a part with a field the format lacks', straight((definition) => { definition.parts[0].note = 'mine'; })],
    ]);
    assertImportRefused(tiny, 'remove a block or its parts');
  });

  // Task 4.5, A10: what the app keeps, it saves meeting the schema.
  storeTest('schema: a piece without a shape or fabric, a square just inside ±100,000″, and a shape or fabric whose name is not text are saved meeting the schema', () => {
    const withoutOnLoosePiece = (key) => (f) => {
      withLoosePiece({})(f);
      delete f.layout.centre.pieces[f.layout.centre.pieces.length - 1][key];
    };
    const bigSquare = { id: 'big', name: 'Big', type: 'square', params: { size: 100000.00004 } };
    assertSavedFilesMeetSchema([
      ['a loose piece without a fabric', changed(withoutOnLoosePiece('fabricId'))],
      ['a loose piece without a shape', changed(withoutOnLoosePiece('shapeId'))],
      ['a square 100,000.00004″', changed((f) => { f.shapes.push(bigSquare); })],
      ['a shape whose name is a number', changed((f) => { f.shapes[0].name = 5; })],
      ['a shape without a name', changed((f) => { delete f.shapes[0].name; })],
      ['a fabric whose name is null', changed((f) => { f.fabrics[0].name = null; })],
      ['a fabric without a name', changed((f) => { delete f.fabrics[0].name; })],
    ]);
    const unnamed = savedAfterOpening(changed((f) => { f.shapes[0].name = 5; f.fabrics[0].name = null; }));
    assert.deepEqual([unnamed.shapes[0].name, unnamed.fabrics[0].name, Q.store.lastRepairs()], ['Shape', 'Fabric', Q.store.NO_REPAIRS], 'named as the app names them, uncounted');
    const pieces = savedAfterOpening(changed((f) => { withoutOnLoosePiece('fabricId')(f); withoutOnLoosePiece('shapeId')(f); })).layout.centre.pieces;
    assert.deepEqual(pieces.slice(-2).map((p) => [p.shapeId, p.fabricId]), [['sq3', null], [null, 'navy']], 'none is null');
  });

  // Task 4.5, A10, the coordinator's call (a), open to the user's overruling: a quilt setting out of range or of the
  // wrong type stays in the quilt as written, and the cutting guide clamps or replaces it when it runs (QUILT_FORMAT.md).
  // The saved file holds the value the guide uses, and a toggle true or false as the canvas reads it.
  storeTest('schema: a quilt setting out of range is kept in the quilt as written, and the saved file holds the value the app uses', () => {
    const settings = { fabricWidth: 500, seamAllowance: 50, wastePercent: 500, backingOverage: 500, showGrid: 'yes', seams: null };
    const saved = savedAfterOpening(changed((f) => { Object.assign(f.quilt, settings); }));
    const kept = Object.fromEntries(Object.keys(settings).map((key) => [key, Q.store.state.quilt[key]]));
    const used = Q.cutPlan.settings(settings);
    const guide = Object.fromEntries(Q.cutPlan.settingFields.filter(({ field }) => hasOwn(settings, field)).map(({ field, key }) => [field, used[key]]));
    const inFile = Object.fromEntries(Object.keys(settings).map((key) => [key, saved.quilt[key]]));
    assert.deepEqual(kept, settings, 'the quilt keeps them as written');
    assert.deepEqual(inFile, { ...guide, showGrid: true, seams: false }, 'the file holds what the guide and the canvas use');
    assert.deepEqual(errorsOf(saved), []);
  });

  test("schema: a quilt's settings hold no width, height or blocks, and keep a field this version does not know", () => {
    assertSchemaVerdicts([
      ['as written', asWritten, 'meets'],
      ['quilt.width', (f) => { f.quilt.width = 50; }, 'fails'],
      ['quilt.height', (f) => { f.quilt.height = 50; }, 'fails'],
      ['quilt.blocks', (f) => { f.quilt.blocks = []; }, 'fails'],
      ['a field this version does not know', (f) => { f.quilt.futureSetting = { on: true }; }, 'meets'],
    ]);
  });

  const flagCases = [[true, 'meets'], [false, 'meets'], ['yes', 'fails'], [1, 'fails']];
  for (const key of ['mitred', 'diagonalJoin']) {
    storeTest('schema: border ' + key + ' accepts booleans and exports only true', () => {
      const set = (value) => (file) => { file.layout.borders[0][key] = value; };
      assertSchemaVerdicts(flagCases.map(([value, verdict]) => [String(value), set(value), verdict]));
      for (const [value] of flagCases) {
        const saved = savedAfterOpening(changed(set(value)));
        const border = saved.layout.borders[0];
        assert.deepEqual(errorsOf(saved), [], 'saved ' + value);
        if (value === true) assert.equal(border[key], true, 'exports true');
        else assert.equal(hasOwn(border, key), false, 'omits ' + value);
      }
    });
  }

  storeTest('schema: binding grain and diagonal joins survive together only when selected', () => {
    assertSchemaVerdicts([
      ['straight', (f) => { f.quilt.bindingGrain = 'straight'; }, 'meets'],
      ['bias', (f) => { f.quilt.bindingGrain = 'bias'; }, 'meets'],
      ['crosswise', (f) => { f.quilt.bindingGrain = 'crosswise'; }, 'fails'],
    ]);
    for (const [diagonalJoin, bindingGrain] of [[true, 'bias'], [false, 'straight'], ['yes', 'crosswise']]) {
      const saved = savedAfterOpening(changed((file) => {
        file.layout.borders[0].diagonalJoin = diagonalJoin;
        file.quilt.bindingGrain = bindingGrain;
      }));
      assert.deepEqual(errorsOf(saved), [], bindingGrain);
      const border = saved.layout.borders[0];
      if (bindingGrain === 'bias') {
        assert.equal(border.diagonalJoin, true);
        assert.equal(saved.quilt.bindingGrain, 'bias');
      } else {
        assert.equal(hasOwn(border, 'diagonalJoin'), false, bindingGrain);
        assert.equal(hasOwn(saved.quilt, 'bindingGrain'), false, bindingGrain);
      }
    }
  });

  test('schema: a fabric directional flag is an optional boolean on solid and image fabrics', () => {
    const dataUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=';
    const image = { id: 'imgdir', name: 'Img', kind: 'image', dataUrl, imgW: 1, imgH: 1, widthIn: 6 };
    assertSchemaVerdicts(flagCases.flatMap(([directional, verdict]) => [
      ['solid ' + directional, (f) => { f.fabrics[0].directional = directional; }, verdict],
      ['image ' + directional, (f) => { f.fabrics.push({ ...image, directional }); }, verdict],
    ]));
  });

  // The task 4.5 review, M9: the fields the open keeps on each record are the fields the schema names for it, so a field
  // added to one and not the other is seen here, not dropped in silence. Compared as sets: the lists keep the file's
  // order, not the schema's.
  test('schema: the fields the open keeps on each record are the ones the schema names', () => {
    assert.ok(window.QUILT_SCHEMA, 'schema not given: run tests/run.sh');
    const { $defs } = window.QUILT_SCHEMA;
    const namesOf = (fields) => [...fields].sort();
    const propertiesOf = (...schemas) => namesOf(new Set(schemas.flatMap((schema) => Object.keys(schema.properties || {}))));
    const objectBranch = (schema) => schema.oneOf.find((branch) => branch.type === 'object');
    const kept = Q.store.recordFields, laid = Q.layoutChecks.recordFields;
    const cell = $defs.Cell, [copyCell, plainCell, piecesCell, emptyCell] = cell.oneOf;
    assert.deepEqual(cell.oneOf.map((branch) => branch.properties.kind.const), cell.properties.kind.enum);
    const pairs = [
      ['piece', kept.piece, propertiesOf($defs.Piece)],
      ['part', kept.piece, propertiesOf($defs.BlockPart)],
      ['definition', kept.definition, propertiesOf($defs.Block)],
      // A shape's fields lie on ShapeBase and on its type's branch (type, params, a drawn shape's points).
      ['shape', kept.shape, propertiesOf($defs.ShapeBase, ...$defs.Shape.oneOf)],
      ['colour fabric', kept.colorFabric, propertiesOf($defs.ColorFabric)],
      ['image fabric', kept.imageFabric, propertiesOf($defs.ImageFabric)],
      ['grid', laid.grid, propertiesOf($defs.Grid)],
      // Stored cells spell out the occupant and resolved block ID.
      ['any cell', ['kind', 'block', ...laid.copyCell, ...laid.plainCell, ...laid.piecesCell], propertiesOf(cell)],
      ['cell holding a copy', ['kind', 'block', ...laid.copyCell], namesOf(copyCell.required)],
      ['cell holding a plain block', ['kind', ...laid.plainCell], namesOf(plainCell.required)],
      ['cell holding loose pieces', ['kind', ...laid.piecesCell], namesOf(piecesCell.required)],
      ['empty cell', ['kind'], namesOf(emptyCell.required)],
      ['copy', laid.copy, propertiesOf(cell.properties.copy)],
      ['sashing', laid.sashing, propertiesOf(objectBranch($defs.Grid.properties.sashing))],
      ['setting triangles', laid.triangles, propertiesOf(objectBranch($defs.Grid.properties.triangles))],
      ['border', laid.border, propertiesOf($defs.Border)],
      ['slot entry', laid.slotEntry, propertiesOf($defs.SlotEntry)],
      ['plain block', laid.slotEntry, propertiesOf(cell.properties.plain)],
    ];
    assert.deepEqual(pairs.map(([what, fields]) => [what, namesOf(fields || [])]), pairs.map(([what, , named]) => [what, named]));
    assert.deepEqual([Object.isFrozen(kept), Object.isFrozen(laid)], [true, true], 'read only');
  });
})();
