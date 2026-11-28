import { getCatalogSpec } from "./catalog"
import {
  getOpeningWorld,
  getRoomFloorAreaSqm,
  isItemInsideRoom,
  obbBlocksDoor,
  obbDistance,
  obbIntersects,
} from "./geometry"
import type {
  CollisionPair,
  ErgonomicsIssue,
  ErgonomicsReport,
  FurnitureItem,
  FurnitureKind,
  NarrowPassagePair,
  RoomProject,
} from "./types"

const MIN_PASSAGE_M = 0.6

/**
 * Functional furniture pairs that naturally stand close together in real interiors
 * (e.g., chair tucked at a desk, nightstands beside a bed, coffee table in front of a sofa).
 */
const isFunctionalPair = (a: FurnitureKind, b: FurnitureKind): boolean => {
  const pair = (x: FurnitureKind, y: FurnitureKind) => (a === x && b === y) || (a === y && b === x)
  if (pair("desk", "office_chair")) return true
  if (pair("bed_double", "nightstand") || pair("bed_single", "nightstand")) return true
  if (pair("dining_table", "dining_chair")) return true
  if (pair("sofa", "coffee_table") || pair("corner_sofa", "coffee_table")) return true
  if (pair("sofa", "side_table") || pair("armchair", "side_table")) return true
  if (pair("armchair", "coffee_table") || pair("armchair", "ottoman")) return true
  if (a === "floor_lamp" || b === "floor_lamp") return true
  if (a === "plant" || b === "plant") return true
  return false
}

export const evaluateErgonomics = (project: RoomProject): ErgonomicsReport => {
  const { room, items } = project
  const roomAreaSqm = getRoomFloorAreaSqm(room)
  const solidItems = items.filter((item) => !getCatalogSpec(item.kind).isFloorDecor)

  const collisions: CollisionPair[] = []
  const outOfBoundsIds: string[] = []
  const doorBlockedIds: string[] = []
  const narrowPassages: NarrowPassagePair[] = []
  const issues: ErgonomicsIssue[] = []

  const errorSet = new Set<string>()
  const warningSet = new Set<string>()

  let solidFootprintArea = 0
  for (const item of solidItems) {
    solidFootprintArea += item.width * item.depth

    if (!isItemInsideRoom(item, room, 0.025)) {
      outOfBoundsIds.push(item.id)
      errorSet.add(item.id)
      issues.push({
        id: `oob-${item.id}`,
        code: "out_of_bounds",
        severity: "error",
        itemIds: [item.id],
      })
    }

    if (obbBlocksDoor(item, room)) {
      doorBlockedIds.push(item.id)
      errorSet.add(item.id)
      issues.push({
        id: `door-${item.id}`,
        code: "door_blocked",
        severity: "error",
        itemIds: [item.id],
      })
    }
  }

  for (let i = 0; i < solidItems.length; i++) {
    for (let j = i + 1; j < solidItems.length; j++) {
      const a = solidItems[i]!
      const b = solidItems[j]!
      if (obbIntersects(a, b, -0.015)) {
        collisions.push({ a: a.id, b: b.id })
        errorSet.add(a.id)
        errorSet.add(b.id)
        issues.push({
          id: `col-${a.id}-${b.id}`,
          code: "collision",
          severity: "error",
          itemIds: [a.id, b.id],
        })
        continue
      }

      if (!isFunctionalPair(a.kind, b.kind)) {
        const gap = obbDistance(a, b)
        if (gap > 0.005 && gap < MIN_PASSAGE_M) {
          const gapCm = Math.round(gap * 100)
          narrowPassages.push({ a: a.id, b: b.id, gapCm })
          warningSet.add(a.id)
          warningSet.add(b.id)
          issues.push({
            id: `gap-${a.id}-${b.id}`,
            code: "narrow_passage",
            severity: "warning",
            itemIds: [a.id, b.id],
            metricCm: gapCm,
          })
        }
      }
    }
  }

  const freeFloorPct = Math.max(0, Math.min(100, Math.round(((roomAreaSqm - solidFootprintArea) / roomAreaSqm) * 100)))
  if (solidItems.length > 0 && freeFloorPct < 38) {
    issues.push({
      id: "crowded-floor",
      code: "crowded_floor",
      severity: "warning",
      itemIds: [],
      metricPct: freeFloorPct,
    })
  }

  // Evaluate natural daylight access for desk(s)
  const desks = solidItems.filter((i) => i.kind === "desk")
  let deskDaylightGood: boolean | null = null
  if (desks.length > 0) {
    const win = getOpeningWorld(room.window, room)
    const minDist = Math.min(...desks.map((d) => Math.hypot(d.x - win.center.x, d.z - win.center.z)))
    deskDaylightGood = minDist <= Math.max(2.1, Math.min(room.width, room.depth) * 0.58)
    if (!deskDaylightGood) {
      const farDesk = desks[0]!
      warningSet.add(farDesk.id)
      issues.push({
        id: `daylight-${farDesk.id}`,
        code: "desk_far_from_window",
        severity: "warning",
        itemIds: [farDesk.id],
        metricCm: Math.round(minDist * 100),
      })
    }
  }

  // Deterministic ergonomic score (0..100)
  let score = 100
  score -= collisions.length * 22
  score -= outOfBoundsIds.length * 18
  score -= doorBlockedIds.length * 20
  score -= Math.min(28, narrowPassages.length * 7)
  if (solidItems.length > 0 && freeFloorPct < 38) score -= 10
  if (deskDaylightGood === false) score -= 5

  score = Math.max(0, Math.min(100, Math.round(score)))

  if (issues.length === 0) {
    issues.push({
      id: "layout-balanced",
      code: "layout_balanced",
      severity: "good",
      itemIds: [],
      metricPct: freeFloorPct,
    })
  } else {
    const order = { error: 0, warning: 1, good: 2 }
    issues.sort((x, y) => order[x.severity] - order[y.severity])
  }

  return {
    score,
    freeFloorPct,
    roomAreaSqm: Math.round(roomAreaSqm * 10) / 10,
    furnitureAreaSqm: Math.round(solidFootprintArea * 10) / 10,
    collisions,
    outOfBoundsIds,
    doorBlockedIds,
    narrowPassages,
    deskDaylightGood,
    issues,
    errorItemIds: [...errorSet],
    warningItemIds: [...warningSet].filter((id) => !errorSet.has(id)),
  }
}
