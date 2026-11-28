import { getFloorTexture, getWallTexture } from "../canvas/textures"
import { getOpeningWorld, getRoomCutoutBounds } from "../domain/geometry"
import type { RoomSpec, WallSide } from "../domain/types"

export interface BuiltRoomShell {
  root: Node
  walls: Record<WallSide, Node>
  windowPaneMat: Material
  doorZoneMat: Material
  /** Smoothly lowers walls facing the orbit camera (dollhouse cutaway) or restores full height in walk mode. */
  updateCutaway(cameraPos: Vec3, fullHeight: boolean): void
}

const WALL_T = 0.12
const PLINTH_H = 0.08

export const buildRoomShell = (room: RoomSpec, doorBlocked: boolean): BuiltRoomShell => {
  const root = new Node()
  root.name = "room-shell"

  const W = room.width
  const D = room.depth
  const H = room.height
  const hw = W * 0.5
  const hd = D * 0.5

  // Floor slab with procedural Canvas PBR texture (oak / walnut / concrete)
  const floorMat = Material.lit({
    color: "#FFFFFF",
    map: getFloorTexture(room.floorStyle),
    roughness: room.floorStyle === "concrete" ? 0.85 : 0.62,
    metallic: 0.02,
  })
  const floor = Mesh.box({
    size: [W + WALL_T * 2, 0.08, D + WALL_T * 2],
    position: [0, -0.04, 0],
    material: floorMat,
    castShadows: false,
    receiveShadows: true,
  })
  root.add(floor)

  // Subtle exterior architectural plinth pad under the room (gives studio diorama feel)
  const padMat = Material.lit({ color: "#262B33", roughness: 0.9, metallic: 0.05 })
  const pad = Mesh.box({
    size: [W + WALL_T * 2 + 0.18, 0.04, D + WALL_T * 2 + 0.18],
    position: [0, -0.095, 0],
    material: padMat,
    castShadows: false,
    receiveShadows: true,
  })
  root.add(pad)

  const wallMat = Material.lit({
    color: room.wallColor,
    map: getWallTexture(),
    roughness: 0.9,
    metallic: 0.0,
  })
  const plinthMat = Material.lit({ color: "#D6CFC3", roughness: 0.72, metallic: 0.02 })
  const frameMat = Material.lit({ color: "#F7F5F0", roughness: 0.55, metallic: 0.05 })
  const doorWoodMat = Material.lit({ color: "#9C7552", roughness: 0.58, metallic: 0.04 })

  const windowPaneMat = Material.lit({
    color: "#DCEEFF",
    roughness: 0.18,
    metallic: 0.1,
    emissive: "#B8DCFF",
  })

  const buildWall = (side: WallSide): Node => {
    const wallNode = new Node()
    wallNode.name = `wall:${side}`

    const isHorizontal = side === "north" || side === "south"
    const span = isHorizontal ? W + WALL_T * 2 : D + WALL_T * 2
    const wx = side === "west" ? -hw - WALL_T * 0.5 : side === "east" ? hw + WALL_T * 0.5 : 0
    const wz = side === "north" ? -hd - WALL_T * 0.5 : side === "south" ? hd + WALL_T * 0.5 : 0

    // Main wall body (positioned inside wallNode so scaling Y or toggling lowers cleanly)
    const body = Mesh.box({
      size: isHorizontal ? [span, H, WALL_T] : [WALL_T, H, span],
      position: [wx, H * 0.5, wz],
      material: wallMat,
      castShadows: true,
      receiveShadows: true,
    })
    wallNode.add(body)

    // Architectural interior baseboard/plinth (stays visible on root even when wall cuts away)
    const plinthX = side === "west" ? -hw + 0.01 : side === "east" ? hw - 0.01 : 0
    const plinthZ = side === "north" ? -hd + 0.01 : side === "south" ? hd - 0.01 : 0
    const plinth = Mesh.box({
      size: isHorizontal ? [W, PLINTH_H, 0.02] : [0.02, PLINTH_H, D],
      position: [plinthX, PLINTH_H * 0.5, plinthZ],
      material: plinthMat,
      castShadows: false,
      receiveShadows: true,
    })
    root.add(plinth)

    // Window fixture on this wall
    if (room.window.wall === side) {
      const win = getOpeningWorld(room.window, room)
      const winH = Math.min(1.38, H * 0.52)
      const sillY = Math.min(0.85, H * 0.3)
      const winY = sillY + winH * 0.5
      const insetX = win.center.x + win.inward.x * 0.015
      const insetZ = win.center.z + win.inward.z * 0.015

      const pane = Mesh.box({
        size: isHorizontal ? [win.width, winH, 0.04] : [0.04, winH, win.width],
        position: [insetX, winY, insetZ],
        material: windowPaneMat,
        castShadows: false,
        receiveShadows: false,
      })
      wallNode.add(pane)

      // Window outer frame & center mullion
      const sill = Mesh.box({
        size: isHorizontal ? [win.width + 0.14, 0.05, 0.16] : [0.16, 0.05, win.width + 0.14],
        position: [win.center.x + win.inward.x * 0.05, sillY, win.center.z + win.inward.z * 0.05],
        material: frameMat,
        castShadows: true,
        receiveShadows: true,
      })
      wallNode.add(sill)

      const mullion = Mesh.box({
        size: isHorizontal ? [0.045, winH, 0.06] : [0.06, winH, 0.045],
        position: [win.center.x + win.inward.x * 0.025, winY, win.center.z + win.inward.z * 0.025],
        material: frameMat,
        castShadows: false,
      })
      wallNode.add(mullion)
    }

    // Door frame + panel on this wall
    if (room.door.wall === side) {
      const door = getOpeningWorld(room.door, room)
      const doorH = Math.min(2.08, H - 0.25)
      const panel = Mesh.box({
        size: isHorizontal ? [door.width, doorH, 0.05] : [0.05, doorH, door.width],
        position: [door.center.x + door.inward.x * 0.02, doorH * 0.5, door.center.z + door.inward.z * 0.02],
        material: doorWoodMat,
        castShadows: true,
        receiveShadows: true,
      })
      wallNode.add(panel)
    }

    root.add(wallNode)
    return wallNode
  }

  const walls: Record<WallSide, Node> = {
    north: buildWall("north"),
    south: buildWall("south"),
    west: buildWall("west"),
    east: buildWall("east"),
  }

  // Optional architectural structural corner shaft/alcove for L-shaped rooms
  const cutout = getRoomCutoutBounds(room)
  if (cutout) {
    const cw = cutout.maxX - cutout.minX
    const cd = cutout.maxZ - cutout.minZ
    const cx = (cutout.minX + cutout.maxX) * 0.5
    const cz = (cutout.minZ + cutout.maxZ) * 0.5
    const block = Mesh.box({
      size: [cw, H, cd],
      position: [cx, H * 0.5, cz],
      material: wallMat,
      castShadows: true,
      receiveShadows: true,
    })
    root.add(block)
    const blockPlinth = Mesh.box({
      size: [cw + 0.02, PLINTH_H, cd + 0.02],
      position: [cx, PLINTH_H * 0.5, cz],
      material: plinthMat,
      castShadows: false,
      receiveShadows: true,
    })
    root.add(blockPlinth)
  }

  // Translucent floor marker showing inward door opening clearance zone
  const door = getOpeningWorld(room.door, room)
  const doorZoneMat = Material.unlit({
    color: doorBlocked ? "#E5393566" : "#1D8A5638",
    transparent: true,
    doubleSided: true,
  })
  const isHorizDoor = door.wall === "north" || door.wall === "south"
  const zoneDepth = Math.max(0.75, door.width * 0.94)
  const zoneMesh = Mesh.box({
    size: isHorizDoor ? [door.width, 0.006, zoneDepth] : [zoneDepth, 0.006, door.width],
    position: [
      door.center.x + door.inward.x * (zoneDepth * 0.5),
      0.005,
      door.center.z + door.inward.z * (zoneDepth * 0.5),
    ],
    material: doorZoneMat,
    castShadows: false,
    receiveShadows: false,
    renderPriority: 5,
  })
  root.add(zoneMesh)

  const updateCutaway = (cameraPos: Vec3, fullHeight: boolean): void => {
    if (fullHeight) {
      walls.north.scale = [1, 1, 1]
      walls.south.scale = [1, 1, 1]
      walls.west.scale = [1, 1, 1]
      walls.east.scale = [1, 1, 1]
      return
    }
    const lowScale = 0.06
    walls.south.scale = [1, cameraPos.z > hd * 0.25 ? lowScale : 1, 1]
    walls.north.scale = [1, cameraPos.z < -hd * 0.25 ? lowScale : 1, 1]
    walls.east.scale = [1, cameraPos.x > hw * 0.25 ? lowScale : 1, 1]
    walls.west.scale = [1, cameraPos.x < -hw * 0.25 ? lowScale : 1, 1]
  }

  return {
    root,
    walls,
    windowPaneMat,
    doorZoneMat,
    updateCutaway,
  }
}
