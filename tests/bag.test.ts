import assert from 'node:assert/strict';
import { test } from 'node:test';
import { carried } from '../src/game/bag.ts';
import { FOODS } from '../src/game/farm.ts';
import { Homestead, newHomestead } from '../src/game/homestead.ts';
import { TREE_KINDS } from '../src/game/woods.ts';
import { WHEELS } from '../src/game/save.ts';
import { hasIcon } from '../src/ui/bag.ts';
import { scatter, Solids } from '../src/world/scatter.ts';
import { buildTerrain, Ground } from '../src/world/terrain.ts';

const plants = scatter(new Ground(buildTerrain()));
const make = (): Homestead => new Homestead(plants, new Solids(), newHomestead());

test('a new game carries nothing, and everything gathered shows up once with its count', () => {
  const stead = make();
  assert.deepEqual(carried(stead, { carried: [], bag: [] }), []);
  stead.axe = true;
  stead.angling.rods = true;
  for (const k of ['wood', 'cane', 'vine', 'rope'] as const) stead.stores[k] = 3;
  for (const k of TREE_KINDS) stead.grove.seedlings[k] = 2;
  for (const f of FOODS) stead.farm.larder[f] = 5;
  const list = carried(stead, { carried: [...WHEELS], bag: ['oil', 'panel', 'windlass'] });
  assert.equal(list.length, 2 + 4 + TREE_KINDS.length + FOODS.length + WHEELS.length + 3);
  assert.equal(new Set(list.map((c) => c.id)).size, list.length);
  for (const c of list) {
    assert.ok(hasIcon(c.icon), `no picture for ${c.icon}`);
    assert.ok(c.name && c.name.length < 17, c.name);
  }
  assert.equal(list.find((c) => c.id === 'wood')!.many, 3);
  stead.stores.wood = 0;
  assert.ok(!carried(stead, { carried: [], bag: [] }).some((c) => c.id === 'wood'));
});
