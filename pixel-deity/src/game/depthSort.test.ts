import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compareDepthItems,
  DEPTH_TIE_ORDER,
  getBoatSortY,
  getBuildingSortY,
  getFireSortY,
  getFloraSortY,
  getUnitSortY,
  type DepthSortable,
} from './depthSort.ts';

interface NamedItem extends DepthSortable {
  name: string;
}

function sortNames(items: NamedItem[]): string[] {
  return [...items].sort(compareDepthItems).map((i) => i.name);
}

test('unit behind tree renders before tree; unit in front renders after tree', () => {
  const treeY = getFloraSortY(10, 'oak');
  const order = sortNames([
    { name: 'unit_in_front', sortY: getUnitSortY(11.05), tieOrder: DEPTH_TIE_ORDER.unit, sortX: 5 },
    { name: 'oak_tree', sortY: treeY, tieOrder: DEPTH_TIE_ORDER.flora, sortX: 5.5 },
    { name: 'unit_behind', sortY: getUnitSortY(10.35), tieOrder: DEPTH_TIE_ORDER.unit, sortX: 5 },
  ]);
  assert.deepEqual(order, ['unit_behind', 'oak_tree', 'unit_in_front']);
});

test('trees, houses, fires, and units interleave accurately by ground baseline Y', () => {
  const order = sortNames([
    { name: 'front_tree', sortY: getFloraSortY(11, 'pine'), tieOrder: DEPTH_TIE_ORDER.flora, sortX: 8 },
    { name: 'unit_behind_house', sortY: getUnitSortY(10.2), tieOrder: DEPTH_TIE_ORDER.unit, sortX: 8 },
    { name: 'house', sortY: getBuildingSortY(10, 'house'), tieOrder: DEPTH_TIE_ORDER.building, sortX: 8 },
    { name: 'back_tree', sortY: getFloraSortY(9, 'oak'), tieOrder: DEPTH_TIE_ORDER.flora, sortX: 8 },
    { name: 'unit_front_of_house', sortY: getUnitSortY(11.1), tieOrder: DEPTH_TIE_ORDER.unit, sortX: 8 },
    { name: 'fire_at_house_tile', sortY: getFireSortY(10), tieOrder: DEPTH_TIE_ORDER.fire, sortX: 8 },
  ]);
  assert.deepEqual(order, [
    'back_tree',
    'unit_behind_house',
    'fire_at_house_tile',
    'house',
    'unit_front_of_house',
    'front_tree',
  ]);
});

test('flat port pier renders beneath adjacent boats and units at the same tile row', () => {
  const order = sortNames([
    { name: 'boat_at_pier', sortY: getBoatSortY(12.2), tieOrder: DEPTH_TIE_ORDER.boat, sortX: 4 },
    { name: 'port', sortY: getBuildingSortY(12, 'port'), tieOrder: DEPTH_TIE_ORDER.port, sortX: 4 },
    { name: 'unit_on_shore', sortY: getUnitSortY(12.6), tieOrder: DEPTH_TIE_ORDER.unit, sortX: 4 },
  ]);
  assert.deepEqual(order, ['port', 'boat_at_pier', 'unit_on_shore']);
});

test('exact sortY ties break deterministically by category then X coordinate', () => {
  const y = 10.9;
  const order = sortNames([
    { name: 'unit_right', sortY: y, tieOrder: DEPTH_TIE_ORDER.unit, sortX: 9 },
    { name: 'building', sortY: y, tieOrder: DEPTH_TIE_ORDER.building, sortX: 12 },
    { name: 'unit_left', sortY: y, tieOrder: DEPTH_TIE_ORDER.unit, sortX: 3 },
    { name: 'flora', sortY: y, tieOrder: DEPTH_TIE_ORDER.flora, sortX: 20 },
  ]);
  assert.deepEqual(order, ['flora', 'building', 'unit_left', 'unit_right']);
});
