import { FOOD_NAMES, FOODS, type Food } from './farm.ts';
import type { Homestead } from './homestead.ts';
import { WHEELS, type Thing } from './save.ts';
import type { Story } from './story.ts';
import { TREE_KINDS, type TreeKind } from './woods.ts';

/** One thing in the row along the top: what it is, what to call it, and how many there are. 0 stands for something you simply have. */
export interface Carried { id: string; icon: string; name: string; many: number; kind: 'tool' | 'stuff' | 'plant' | 'food' | 'find' }

const TREE_LABEL: Record<TreeKind, string> = { pine: 'Pine', oak: 'Oak', birch: 'Birch', palm: 'Palm', bamboo: 'Bamboo', banana: 'Banana', mango: 'Mango', flame: 'Flame tree', treefern: 'Tree fern' };
const FOOD_LABEL: Partial<Record<Food, string>> = { wheat: 'Wheat', milk: 'Milk', flour: 'Flour', fish: 'Fish' };
const FIND_LABEL: Record<Thing, string> = { oil: 'Lamp oil', panel: 'Lens glass', windlass: 'Windlass' };
const title = (s: string): string => s[0]!.toUpperCase() + s.slice(1);

/** Everything you have with you or laid by, in an order that never changes, so that the eye learns where to look. */
export function carried(stead: Homestead, story: Pick<Story, 'carried' | 'bag'>): Carried[] {
  const list: Carried[] = [];
  const add = (kind: Carried['kind'], id: string, name: string, many: number, icon = id): void => void list.push({ id, icon, name, many, kind });
  const { stores, grove, farm, angling } = stead;
  if (stead.axe) add('tool', 'axe', 'Axe', 0);
  if (angling.rods) add('tool', 'rod', 'Rods', 2);
  for (const [id, name] of [['wood', 'Logs'], ['cane', 'Bamboo'], ['vine', 'Vine'], ['rope', 'Rope']] as const) if (stores[id] > 0) add('stuff', id, name, stores[id]);
  for (const k of TREE_KINDS) if (grove.seedlings[k] > 0) add('plant', `young-${k}`, `Young ${TREE_LABEL[k].toLowerCase()}`, grove.seedlings[k], k === 'palm' || k === 'banana' || k === 'treefern' ? 'frond' : k === 'bamboo' ? 'shoot' : 'sprout');
  for (const f of FOODS) if (farm.larder[f] > 0) add('food', f, FOOD_LABEL[f] ?? title(FOOD_NAMES[f][farm.larder[f] === 1 ? 0 : 1]), farm.larder[f]);
  for (const teeth of WHEELS) if (story.carried.includes(teeth)) add('find', `wheel-${teeth}`, `Wheel of ${teeth}`, 0, 'wheel');
  for (const t of story.bag) add('find', t, FIND_LABEL[t], 0);
  return list;
}
