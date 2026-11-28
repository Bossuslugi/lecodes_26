import { getCatalogSpec } from "../domain/catalog"
import { getOpeningWorld, getRoomCutoutBounds } from "../domain/geometry"
import type { ErgonomicsReport, RoomProject } from "../domain/types"

/** Render a crisp compact floor-plan thumbnail for Project Cards (zero static assets). */
export const drawRoomThumbnail = (
  canvas: Canvas,
  project: RoomProject,
  report: ErgonomicsReport,
  dark: boolean,
): Canvas => {
  const W = canvas.width
  const H = canvas.height
  canvas.reset()

  const bg = dark ? "#1A2029" : "#F3EFE6"
  const floor = dark ? "#242C38" : "#FFFFFF"
  const wall = dark ? "#DCE0E6" : "#22262C"
  const grid = dark ? "rgba(255,255,255,0.06)" : "rgba(23,25,28,0.06)"

  canvas.fillStyle = bg
  canvas.fillRect(0, 0, W, H)

  const pad = 18
  const scale = Math.min((W - pad * 2) / project.room.width, (H - pad * 2) / project.room.depth)
  const rw = project.room.width * scale
  const rh = project.room.depth * scale
  const left = (W - rw) * 0.5
  const top = (H - rh) * 0.5
  const toX = (wx: number) => left + (wx + project.room.width * 0.5) * scale
  const toY = (wz: number) => top + (wz + project.room.depth * 0.5) * scale

  canvas.fillStyle = floor
  canvas.fillRect(left, top, rw, rh)

  canvas.strokeStyle = grid
  canvas.lineWidth = 1
  for (let x = 1; x < project.room.width; x += 1) {
    const px = left + x * scale
    canvas.beginPath().moveTo(px, top).lineTo(px, top + rh).stroke()
  }
  for (let z = 1; z < project.room.depth; z += 1) {
    const py = top + z * scale
    canvas.beginPath().moveTo(left, py).lineTo(left + rw, py).stroke()
  }

  const errSet = new Set(report.errorItemIds)
  const rugs = project.items.filter((i) => getCatalogSpec(i.kind).isFloorDecor)
  const solids = project.items.filter((i) => !getCatalogSpec(i.kind).isFloorDecor)

  for (const item of [...rugs, ...solids]) {
    const spec = getCatalogSpec(item.kind)
    canvas.save()
    canvas.translate(toX(item.x), toY(item.z))
    canvas.rotate((-item.rotationDeg * Math.PI) / 180)
    const w = item.width * scale
    const d = item.depth * scale
    if (spec.isFloorDecor) {
      canvas.fillStyle = dark ? "rgba(214,200,180,0.18)" : "rgba(188,170,145,0.26)"
      canvas.beginPath().roundRect(-w * 0.5, -d * 0.5, w, d, 2).fill()
    } else {
      canvas.fillStyle = errSet.has(item.id) ? "#D93838" : item.color
      canvas.beginPath().roundRect(-w * 0.5, -d * 0.5, w, d, 3).fill()
      canvas.strokeStyle = dark ? "rgba(255,255,255,0.35)" : "rgba(23,25,28,0.35)"
      canvas.lineWidth = 1
      canvas.beginPath().roundRect(-w * 0.5, -d * 0.5, w, d, 3).stroke()
    }
    canvas.restore()
  }

  canvas.strokeStyle = wall
  canvas.lineWidth = 3
  canvas.strokeRect(left, top, rw, rh)

  // L-shaped structural corner cutout
  const cutout = getRoomCutoutBounds(project.room)
  if (cutout) {
    const cx0 = toX(cutout.minX)
    const cy0 = toY(cutout.minZ)
    const cwPx = (cutout.maxX - cutout.minX) * scale
    const cdPx = (cutout.maxZ - cutout.minZ) * scale
    canvas.fillStyle = bg
    canvas.fillRect(cx0, cy0, cwPx, cdPx)
    canvas.strokeStyle = wall
    canvas.lineWidth = 2.5
    canvas.strokeRect(cx0, cy0, cwPx, cdPx)
  }

  // Window accent
  const win = getOpeningWorld(project.room.window, project.room)
  canvas.strokeStyle = "#4A90E2"
  canvas.lineWidth = 4
  canvas.beginPath()
    .moveTo(toX(win.center.x - win.tangent.x * win.width * 0.5), toY(win.center.z - win.tangent.z * win.width * 0.5))
    .lineTo(toX(win.center.x + win.tangent.x * win.width * 0.5), toY(win.center.z + win.tangent.z * win.width * 0.5))
    .stroke()

  canvas.update()
  return canvas
}
