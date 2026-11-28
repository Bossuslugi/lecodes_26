import assert from "node:assert/strict"
import test from "node:test"
import {
  clampItemToRoom,
  findFreeSpotForNewItem,
  getObbCorners,
  getOpeningWorld,
  getRoomCutoutBounds,
  getRoomFloorAreaSqm,
  isItemInsideRoom,
  obbBlocksDoor,
  obbDistance,
  obbIntersects,
  pickItemByRay,
  rayIntersectsFloor,
  snapItemPosition,
} from "../src/domain/geometry.ts"
import { FURNITURE_CATALOG, getCatalogSpec } from "../src/domain/catalog.ts"
import type { FurnitureItem, RoomSpec } from "../src/domain/types.ts"

const sampleRoom: RoomSpec = {
  width: 4.0,
  depth: 4.0,
  height: 2.7,
  wallColor: "#EFECE4",
  floorStyle: "oak",
  window: { wall: "north", offset: 0.5, width: 1.6 },
  door: { wall: "south", offset: 0.25, width: 0.85 },
}

const mkBox = (id: string, x: number, z: number, width: number, depth: number, rotationDeg = 0): FurnitureItem => ({
  id,
  kind: "sofa",
  x,
  z,
  rotationDeg,
  width,
  depth,
  height: 0.8,
  color: "#666",
  accentColor: "#999",
  priceRub: 10000,
  owned: false,
})

test("OBB SAT detects axis-aligned and rotated overlaps accurately", () => {
  const a = mkBox("a", 0, 0, 2.0, 1.0, 0)
  const bOverlap = mkBox("b", 0.9, 0, 1.0, 1.0, 0)
  const bTouch = mkBox("c", 1.5, 0, 1.0, 1.0, 0) // flush edge-to-edge
  const bRotOverlap = mkBox("d", 1.25, 0.25, 1.0, 1.0, 45)

  assert.equal(obbIntersects(a, bOverlap), true)
  assert.equal(obbIntersects(a, bTouch), false)
  assert.equal(obbIntersects(a, bRotOverlap), true)
})

test("OBB minimum gap distance matches analytical distance", () => {
  const a = mkBox("a", -1, 0, 1.0, 1.0, 0)
  const b = mkBox("b", 0.5, 0, 1.0, 1.0, 0) // gap = 0.5 m
  const gap = obbDistance(a, b)
  assert.ok(Math.abs(gap - 0.5) < 1e-4, `Expected ~0.5m gap, got ${gap}`)
})

test("Wall containment and clamping keep rotated OBB inside room", () => {
  const outside = mkBox("out", 1.85, 0, 1.2, 0.8, 45)
  assert.equal(isItemInsideRoom(outside, sampleRoom), false)

  const clamped = clampItemToRoom(outside, sampleRoom)
  const inside = { ...outside, x: clamped.x, z: clamped.z }
  assert.equal(isItemInsideRoom(inside, sampleRoom), true)
  assert.equal(getObbCorners(inside).length, 4)
})

test("Door swing clearance detects blocking solid items and ignores rugs", () => {
  // Door on south wall (z=+2), offset=0.25 → x = -2 + 0.25*4 = -1.0
  const blocker = mkBox("blk", -1.0, 1.55, 0.8, 0.6, 0)
  const farItem = mkBox("far", 1.2, -1.2, 0.8, 0.6, 0)
  const rug: FurnitureItem = { ...blocker, id: "rug", kind: "rug", height: 0.02 }

  assert.equal(obbBlocksDoor(blocker, sampleRoom), true)
  assert.equal(obbBlocksDoor(farItem, sampleRoom), false)
  assert.equal(obbBlocksDoor(rug, sampleRoom), false)
})

test("Magnetic wall snap aligns near-wall item flush and respects 10cm grid", () => {
  const item = mkBox("s", -1.52, 0.13, 0.8, 0.8, 0)
  const snapped = snapItemPosition(item.x, item.z, item, sampleRoom, 10)
  // Left wall is at x = -2.0; half-width 0.4 + wallGap 0.02 → expected -1.58
  assert.ok(Math.abs(snapped.x - -1.58) < 0.02, `Expected wall snap near -1.58, got ${snapped.x}`)
  assert.ok(Math.abs(snapped.z - 0.1) < 0.02, `Expected 10cm grid snap near 0.1, got ${snapped.z}`)
})

test("3D raycasting hits floor plane and picks solid item over underlying rug", () => {
  const floorHit = rayIntersectsFloor({ x: 0, y: 4, z: 4 }, { x: 0, y: -1, z: -1 })
  assert.ok(floorHit)
  assert.ok(Math.abs(floorHit.x) < 1e-4 && Math.abs(floorHit.z) < 1e-4)

  const rug: FurnitureItem = { ...mkBox("rug", 0, 0, 2.2, 1.6, 0), kind: "rug", height: 0.02 }
  const table = mkBox("table", 0, 0, 1.0, 0.6, 0)
  const picked = pickItemByRay({ x: 0, y: 5, z: 0 }, { x: 0, y: -1, z: 0 }, [rug, table])
  assert.equal(picked?.id, "table")
})

test("findFreeSpotForNewItem finds non-colliding placement inside room", () => {
  const existing = [mkBox("center", 0, 0, 1.5, 1.0, 0)]
  const spot = findFreeSpotForNewItem(sampleRoom, existing, 0.8, 0.8, false)
  const placed = mkBox("new", spot.x, spot.z, 0.8, 0.8, spot.rotationDeg)
  assert.equal(isItemInsideRoom(placed, sampleRoom), true)
  assert.equal(obbIntersects(placed, existing[0]!), false)
  assert.equal(obbBlocksDoor(placed, sampleRoom), false)
})

test("L-shaped room subtracts cutout area, rejects cutout placement, and shifts openings safely", () => {
  const lRoom: RoomSpec = {
    ...sampleRoom,
    shape: "l_left",
    window: { wall: "north", offset: 0.25, width: 1.4 },
  }
  const cutout = getRoomCutoutBounds(lRoom)
  assert.ok(cutout, "L-left room must have a cutout")
  const area = getRoomFloorAreaSqm(lRoom)
  assert.ok(area < 16 && area > 12, `Expected L-room area ~13.9m², got ${area}`)

  // Item inside NW cutout must be flagged outside and clamped cleanly out of cutout
  const inCutout = mkBox("cut", -1.5, -1.5, 0.8, 0.8, 0)
  assert.equal(isItemInsideRoom(inCutout, lRoom), false)
  const fixed = clampItemToRoom(inCutout, lRoom)
  assert.equal(isItemInsideRoom({ ...inCutout, x: fixed.x, z: fixed.z }, lRoom), true)

  // Window on north wall with offset 0.25 must shift right of cutout (> 0)
  const win = getOpeningWorld(lRoom.window, lRoom)
  assert.ok(win.center.x > 0, `Expected window shifted clear of NW cutout, got x=${win.center.x}`)
})

test("Catalog contains all 28 parametric furniture models with valid bounds and swatches", () => {
  assert.equal(FURNITURE_CATALOG.length, 28)
  for (const spec of FURNITURE_CATALOG) {
    assert.equal(getCatalogSpec(spec.kind).kind, spec.kind)
    assert.ok(spec.defaultWidth >= spec.minWidth && spec.defaultWidth <= spec.maxWidth)
    assert.ok(spec.defaultDepth >= spec.minDepth && spec.defaultDepth <= spec.maxDepth)
    assert.ok(spec.swatches.length >= 3)
  }
})
