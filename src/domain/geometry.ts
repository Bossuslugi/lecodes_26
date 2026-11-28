import { getCatalogSpec } from "./catalog"
import type { FurnitureItem, RoomSpec, WallOpening, WallSide } from "./types"

export interface Vec2D {
  x: number
  z: number
}

export interface Vec3D {
  x: number
  y: number
  z: number
}

export interface Bounds2D {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
}

const DEG2RAD = Math.PI / 180

export const normalizeAngle = (deg: number): number => {
  const m = ((deg % 360) + 360) % 360
  return m === 360 ? 0 : m
}

export const clamp = (v: number, lo: number, hi: number): number =>
  v < lo ? lo : v > hi ? hi : v

/**
 * Rotate a local XZ point around +Y by rotationDeg (matches LeCodes right-handed Quat/eulerAngles).
 * Local +Z (front) turns toward +X at +90 deg.
 */
export const rotateLocalXZ = (lx: number, lz: number, rotationDeg: number): Vec2D => {
  const r = rotationDeg * DEG2RAD
  const c = Math.cos(r)
  const s = Math.sin(r)
  return {
    x: lx * c + lz * s,
    z: -lx * s + lz * c,
  }
}

/** Inverse rotation: world offset (dx, dz) → item local space. */
export const worldToLocalXZ = (dx: number, dz: number, rotationDeg: number): Vec2D => {
  const r = rotationDeg * DEG2RAD
  const c = Math.cos(r)
  const s = Math.sin(r)
  return {
    x: dx * c - dz * s,
    z: dx * s + dz * c,
  }
}

/** 4 world-space XZ corners of an item's oriented bounding box. */
export const getObbCorners = (item: Pick<FurnitureItem, "x" | "z" | "width" | "depth" | "rotationDeg">): Vec2D[] => {
  const hw = item.width * 0.5
  const hd = item.depth * 0.5
  const locals: [number, number][] = [
    [-hw, -hd],
    [hw, -hd],
    [hw, hd],
    [-hw, hd],
  ]
  return locals.map(([lx, lz]) => {
    const r = rotateLocalXZ(lx, lz, item.rotationDeg)
    return { x: item.x + r.x, z: item.z + r.z }
  })
}

/** World-space AABB enclosing a rotated OBB. */
export const getItemWorldBounds = (item: Pick<FurnitureItem, "x" | "z" | "width" | "depth" | "rotationDeg">): Bounds2D => {
  const corners = getObbCorners(item)
  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  for (const p of corners) {
    if (p.x < minX) minX = p.x
    if (p.x > maxX) maxX = p.x
    if (p.z < minZ) minZ = p.z
    if (p.z > maxZ) maxZ = p.z
  }
  return { minX, maxX, minZ, maxZ }
}

const getObbAxes = (corners: readonly Vec2D[]): Vec2D[] => {
  const e0x = corners[1]!.x - corners[0]!.x
  const e0z = corners[1]!.z - corners[0]!.z
  const l0 = Math.hypot(e0x, e0z) || 1
  const e1x = corners[3]!.x - corners[0]!.x
  const e1z = corners[3]!.z - corners[0]!.z
  const l1 = Math.hypot(e1x, e1z) || 1
  return [
    { x: e0x / l0, z: e0z / l0 },
    { x: e1x / l1, z: e1z / l1 },
  ]
}

const projectCorners = (corners: readonly Vec2D[], axis: Vec2D): [number, number] => {
  let min = Infinity
  let max = -Infinity
  for (const p of corners) {
    const d = p.x * axis.x + p.z * axis.z
    if (d < min) min = d
    if (d > max) max = d
  }
  return [min, max]
}

/**
 * Exact 2D OBB vs OBB intersection using Separating Axis Theorem (SAT).
 * Positive `margin` expands both boxes; negative `margin` (default -0.015 m) allows flush contact.
 */
export const obbIntersects = (
  a: Pick<FurnitureItem, "x" | "z" | "width" | "depth" | "rotationDeg">,
  b: Pick<FurnitureItem, "x" | "z" | "width" | "depth" | "rotationDeg">,
  margin = -0.015,
): boolean => {
  const ca = getObbCorners(a)
  const cb = getObbCorners(b)
  const axes = [...getObbAxes(ca), ...getObbAxes(cb)]
  for (const axis of axes) {
    const [aMin, aMax] = projectCorners(ca, axis)
    const [bMin, bMax] = projectCorners(cb, axis)
    if (aMax + margin <= bMin || bMax + margin <= aMin) return false
  }
  return true
}

const pointToSegmentDist = (p: Vec2D, s0: Vec2D, s1: Vec2D): number => {
  const vx = s1.x - s0.x
  const vz = s1.z - s0.z
  const lenSq = vx * vx + vz * vz
  if (lenSq < 1e-10) return Math.hypot(p.x - s0.x, p.z - s0.z)
  const t = clamp(((p.x - s0.x) * vx + (p.z - s0.z) * vz) / lenSq, 0, 1)
  return Math.hypot(p.x - (s0.x + t * vx), p.z - (s0.z + t * vz))
}

/** Minimum Euclidean gap between two 2D OBBs in meters (0 if intersecting). */
export const obbDistance = (
  a: Pick<FurnitureItem, "x" | "z" | "width" | "depth" | "rotationDeg">,
  b: Pick<FurnitureItem, "x" | "z" | "width" | "depth" | "rotationDeg">,
): number => {
  if (obbIntersects(a, b, 0)) return 0
  const ca = getObbCorners(a)
  const cb = getObbCorners(b)
  let best = Infinity
  for (let i = 0; i < 4; i++) {
    const a0 = ca[i]!
    const a1 = ca[(i + 1) % 4]!
    const b0 = cb[i]!
    const b1 = cb[(i + 1) % 4]!
    for (let j = 0; j < 4; j++) {
      const d1 = pointToSegmentDist(cb[j]!, a0, a1)
      if (d1 < best) best = d1
      const d2 = pointToSegmentDist(ca[j]!, b0, b1)
      if (d2 < best) best = d2
    }
  }
  return best
}

/** Optional structural corner cutout bounds for L-shaped non-rectangular rooms. */
export const getRoomCutoutBounds = (
  room: Pick<RoomSpec, "width" | "depth" | "shape">,
): Bounds2D | null => {
  if (!room.shape || room.shape === "rect") return null
  const hw = room.width * 0.5
  const hd = room.depth * 0.5
  const cw = room.width * 0.36
  const cd = room.depth * 0.36
  if (room.shape === "l_left") {
    return { minX: -hw, maxX: -hw + cw, minZ: -hd, maxZ: -hd + cd }
  }
  return { minX: hw - cw, maxX: hw, minZ: -hd, maxZ: -hd + cd }
}

/** Exact usable floor area in m², accounting for L-shape corner cutout when present. */
export const getRoomFloorAreaSqm = (room: Pick<RoomSpec, "width" | "depth" | "shape">): number => {
  const full = room.width * room.depth
  const c = getRoomCutoutBounds(room)
  if (!c) return Math.max(0.5, full)
  return Math.max(0.5, full - (c.maxX - c.minX) * (c.maxZ - c.minZ))
}

/** True if all 4 corners of the rotated OBB lie within room wall bounds (and outside any L-shape cutout). */
export const isItemInsideRoom = (
  item: Pick<FurnitureItem, "x" | "z" | "width" | "depth" | "rotationDeg">,
  room: Pick<RoomSpec, "width" | "depth" | "shape">,
  tolerance = 0.02,
): boolean => {
  const b = getItemWorldBounds(item)
  const hw = room.width * 0.5 + tolerance
  const hd = room.depth * 0.5 + tolerance
  if (!(b.minX >= -hw && b.maxX <= hw && b.minZ >= -hd && b.maxZ <= hd)) return false

  const cutout = getRoomCutoutBounds(room)
  if (cutout) {
    const cutBox = {
      x: (cutout.minX + cutout.maxX) * 0.5,
      z: (cutout.minZ + cutout.maxZ) * 0.5,
      width: cutout.maxX - cutout.minX,
      depth: cutout.maxZ - cutout.minZ,
      rotationDeg: 0,
    }
    if (obbIntersects(item, cutBox, -tolerance)) return false
  }
  return true
}

/** Shift item center minimally so its rotated footprint remains inside the room walls and outside L-cutout. */
export const clampItemToRoom = (
  item: Pick<FurnitureItem, "x" | "z" | "width" | "depth" | "rotationDeg">,
  room: Pick<RoomSpec, "width" | "depth" | "shape">,
  wallPadding = 0.02,
): Vec2D => {
  const b = getItemWorldBounds(item)
  const halfSpanX = (b.maxX - b.minX) * 0.5
  const halfSpanZ = (b.maxZ - b.minZ) * 0.5
  const maxX = Math.max(0, room.width * 0.5 - halfSpanX - wallPadding)
  const maxZ = Math.max(0, room.depth * 0.5 - halfSpanZ - wallPadding)
  let cx = clamp(item.x, -maxX, maxX)
  let cz = clamp(item.z, -maxZ, maxZ)

  const cutout = getRoomCutoutBounds(room)
  if (cutout) {
    const overlapX = cx - halfSpanX < cutout.maxX + wallPadding && cx + halfSpanX > cutout.minX - wallPadding
    const overlapZ = cz - halfSpanZ < cutout.maxZ + wallPadding && cz + halfSpanZ > cutout.minZ - wallPadding
    if (overlapX && overlapZ) {
      const pushZ = cutout.maxZ + wallPadding + halfSpanZ
      const pushX =
        room.shape === "l_left"
          ? cutout.maxX + wallPadding + halfSpanX
          : cutout.minX - wallPadding - halfSpanX
      const dz = Math.abs(pushZ - cz)
      const dx = Math.abs(pushX - cx)
      if (dx < dz && Math.abs(pushX) <= maxX) {
        cx = pushX
      } else {
        cz = clamp(pushZ, -maxZ, maxZ)
      }
    }
  }

  return { x: cx, z: cz }
}

/** Snap coordinates to grid (snapCm) and magnetically to nearby walls (<= 10 cm). */
export const snapItemPosition = (
  x: number,
  z: number,
  item: Pick<FurnitureItem, "width" | "depth" | "rotationDeg">,
  room: Pick<RoomSpec, "width" | "depth">,
  snapCm: 0 | 5 | 10,
): Vec2D => {
  let sx = x
  let sz = z
  if (snapCm > 0) {
    const step = snapCm / 100
    sx = Math.round(sx / step) * step
    sz = Math.round(sz / step) * step
  }

  const probe = { ...item, x: sx, z: sz }
  const b = getItemWorldBounds(probe)
  const halfSpanX = (b.maxX - b.minX) * 0.5
  const halfSpanZ = (b.maxZ - b.minZ) * 0.5
  const hw = room.width * 0.5
  const hd = room.depth * 0.5
  const wallGap = 0.02
  const magnet = 0.11

  const leftEdge = sx - halfSpanX
  const rightEdge = sx + halfSpanX
  const topEdge = sz - halfSpanZ
  const bottomEdge = sz + halfSpanZ

  if (Math.abs(leftEdge - (-hw + wallGap)) <= magnet) sx = -hw + wallGap + halfSpanX
  else if (Math.abs(rightEdge - (hw - wallGap)) <= magnet) sx = hw - wallGap - halfSpanX

  if (Math.abs(topEdge - (-hd + wallGap)) <= magnet) sz = -hd + wallGap + halfSpanZ
  else if (Math.abs(bottomEdge - (hd - wallGap)) <= magnet) sz = hd - wallGap - halfSpanZ

  const clamped = clampItemToRoom({ ...item, x: sx, z: sz }, room, wallGap)
  return {
    x: Math.round(clamped.x * 1000) / 1000,
    z: Math.round(clamped.z * 1000) / 1000,
  }
}

export interface OpeningWorld {
  center: Vec2D
  inward: Vec2D
  tangent: Vec2D
  width: number
  wall: WallSide
}

/** World-space position and inward normal of a door or window opening (avoiding L-shape corner cutout). */
export const getOpeningWorld = (
  opening: WallOpening,
  room: Pick<RoomSpec, "width" | "depth" | "shape">,
): OpeningWorld => {
  const hw = room.width * 0.5
  const hd = room.depth * 0.5
  let t = clamp(opening.offset, 0.15, 0.85)
  if (room.shape === "l_left") {
    if (opening.wall === "north" || opening.wall === "west") t = Math.max(t, 0.58)
  } else if (room.shape === "l_right") {
    if (opening.wall === "north") t = Math.min(t, 0.42)
    else if (opening.wall === "east") t = Math.max(t, 0.58)
  }
  switch (opening.wall) {
    case "north":
      return {
        center: { x: -hw + t * room.width, z: -hd },
        inward: { x: 0, z: 1 },
        tangent: { x: 1, z: 0 },
        width: opening.width,
        wall: opening.wall,
      }
    case "south":
      return {
        center: { x: -hw + t * room.width, z: hd },
        inward: { x: 0, z: -1 },
        tangent: { x: 1, z: 0 },
        width: opening.width,
        wall: opening.wall,
      }
    case "west":
      return {
        center: { x: -hw, z: -hd + t * room.depth },
        inward: { x: 1, z: 0 },
        tangent: { x: 0, z: 1 },
        width: opening.width,
        wall: opening.wall,
      }
    case "east":
      return {
        center: { x: hw, z: -hd + t * room.depth },
        inward: { x: -1, z: 0 },
        tangent: { x: 0, z: 1 },
        width: opening.width,
        wall: opening.wall,
      }
  }
}

/** Bounding OBB representing the inward 90-degree clearance zone of the room door. */
export const getDoorClearanceObb = (
  room: Pick<RoomSpec, "width" | "depth" | "door">,
): Pick<FurnitureItem, "x" | "z" | "width" | "depth" | "rotationDeg"> => {
  const o = getOpeningWorld(room.door, room)
  const clearanceDepth = Math.max(0.75, o.width * 0.96)
  const clearanceWidth = o.width * 1.04
  const cx = o.center.x + o.inward.x * (clearanceDepth * 0.5)
  const cz = o.center.z + o.inward.z * (clearanceDepth * 0.5)
  const isHorizontalWall = o.wall === "north" || o.wall === "south"
  return {
    x: cx,
    z: cz,
    width: isHorizontalWall ? clearanceWidth : clearanceDepth,
    depth: isHorizontalWall ? clearanceDepth : clearanceWidth,
    rotationDeg: 0,
  }
}

/** True if a solid furniture item blocks the room door's inward opening arc. */
export const obbBlocksDoor = (
  item: FurnitureItem,
  room: Pick<RoomSpec, "width" | "depth" | "door">,
): boolean => {
  if (getCatalogSpec(item.kind).isFloorDecor) return false
  const zone = getDoorClearanceObb(room)
  return obbIntersects(item, zone, -0.02)
}

/** Intersect a 3D ray with the horizontal floor plane y = planeY. */
export const rayIntersectsFloor = (origin: Vec3D, dir: Vec3D, planeY = 0): Vec2D | null => {
  if (Math.abs(dir.y) < 1e-5) return null
  const t = (planeY - origin.y) / dir.y
  if (t < 0 || t > 120) return null
  return {
    x: origin.x + dir.x * t,
    z: origin.z + dir.z * t,
  }
}

/** Analytic 3D Ray vs Furniture OBB slab intersection (returns hit distance t or null). */
export const rayIntersectsItem3D = (origin: Vec3D, dir: Vec3D, item: FurnitureItem): number | null => {
  const lo = worldToLocalXZ(origin.x - item.x, origin.z - item.z, item.rotationDeg)
  const ld = worldToLocalXZ(dir.x, dir.z, item.rotationDeg)

  const minX = -item.width * 0.5
  const maxX = item.width * 0.5
  const minY = 0
  const maxY = Math.max(0.14, item.height)
  const minZ = -item.depth * 0.5
  const maxZ = item.depth * 0.5

  const slab = (o: number, d: number, loB: number, hiB: number): [number, number] | null => {
    if (Math.abs(d) < 1e-7) return o >= loB && o <= hiB ? [-Infinity, Infinity] : null
    let t0 = (loB - o) / d
    let t1 = (hiB - o) / d
    if (t0 > t1) {
      const tmp = t0
      t0 = t1
      t1 = tmp
    }
    return [t0, t1]
  }

  const sx = slab(lo.x, ld.x, minX, maxX)
  const sy = slab(origin.y, dir.y, minY, maxY)
  const sz = slab(lo.z, ld.z, minZ, maxZ)
  if (!sx || !sy || !sz) return null

  const tMin = Math.max(sx[0], sy[0], sz[0])
  const tMax = Math.min(sx[1], sy[1], sz[1])
  if (tMax < 0 || tMin > tMax) return null
  return tMin >= 0 ? tMin : tMax
}

/** Pick closest furniture item hit by a 3D ray (preferring non-rug items if both hit). */
export const pickItemByRay = (origin: Vec3D, dir: Vec3D, items: readonly FurnitureItem[]): FurnitureItem | null => {
  let bestSolid: { item: FurnitureItem; t: number } | null = null
  let bestDecor: { item: FurnitureItem; t: number } | null = null
  for (const item of items) {
    const t = rayIntersectsItem3D(origin, dir, item)
    if (t === null) continue
    const isDecor = getCatalogSpec(item.kind).isFloorDecor
    if (isDecor) {
      if (!bestDecor || t < bestDecor.t) bestDecor = { item, t }
    } else {
      if (!bestSolid || t < bestSolid.t) bestSolid = { item, t }
    }
  }
  return bestSolid?.item ?? bestDecor?.item ?? null
}

/** Find a clean collision-free starting position when adding a new catalog piece to a room. */
export const findFreeSpotForNewItem = (
  room: RoomSpec,
  existing: readonly FurnitureItem[],
  width: number,
  depth: number,
  isFloorDecor: boolean,
): { x: number; z: number; rotationDeg: number } => {
  const solids = existing.filter((i) => !getCatalogSpec(i.kind).isFloorDecor)
  const step = 0.25
  const hw = Math.max(0.1, room.width * 0.5 - width * 0.5 - 0.06)
  const hd = Math.max(0.1, room.depth * 0.5 - depth * 0.5 - 0.06)

  const candidates: { x: number; z: number; rotationDeg: number; score: number }[] = []
  for (let x = -hw; x <= hw + 0.01; x += step) {
    for (let z = -hd; z <= hd + 0.01; z += step) {
      const probe: FurnitureItem = {
        id: "__probe",
        kind: isFloorDecor ? "rug" : "armchair",
        x,
        z,
        rotationDeg: 0,
        width,
        depth,
        height: 0.8,
        color: "#888",
        accentColor: "#888",
        priceRub: 0,
        owned: false,
      }
      if (!isItemInsideRoom(probe, room, 0.01)) continue
      if (!isFloorDecor && obbBlocksDoor(probe, room)) continue
      if (!isFloorDecor && solids.some((s) => obbIntersects(probe, s, 0.04))) continue
      const distCenter = Math.hypot(x, z)
      candidates.push({ x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, rotationDeg: 0, score: distCenter })
    }
  }

  if (candidates.length > 0) {
    candidates.sort((a, b) => a.score - b.score)
    const best = candidates[0]!
    return { x: best.x, z: best.z, rotationDeg: best.rotationDeg }
  }

  return { x: 0, z: 0, rotationDeg: 0 }
}
