import { formatMoney } from "../domain/budget"
import { getCatalogSpec } from "../domain/catalog"
import { getOpeningWorld, getRoomCutoutBounds, rotateLocalXZ } from "../domain/geometry"
import type {
  BudgetSummary,
  CurrencyCode,
  ErgonomicsReport,
  FurnitureItem,
  FurnitureKind,
  Language,
  RoomProject,
} from "../domain/types"

export interface BlueprintRenderOptions {
  width?: number
  height?: number
  pixelRatio?: number
  dark?: boolean
  selectedItemId?: string | null
  lang: Language
  currency: CurrencyCode
  nameOfKind: (kind: FurnitureKind) => string
}

const drawRotatedItem = (
  c: Canvas,
  item: FurnitureItem,
  toX: (wx: number) => number,
  toY: (wz: number) => number,
  scale: number,
  status: "normal" | "selected" | "warning" | "error",
  label: string,
  dark: boolean,
): void => {
  const cx = toX(item.x)
  const cy = toY(item.z)
  const wPx = item.width * scale
  const dPx = item.depth * scale
  const spec = getCatalogSpec(item.kind)

  c.save()
  c.translate(cx, cy)
  // World +X is right, +Z is down; right-handed +Y rotation maps +Z toward +X (clockwise-negative in canvas)
  c.rotate((-item.rotationDeg * Math.PI) / 180)

  const x0 = -wPx * 0.5
  const y0 = -dPx * 0.5
  const r = Math.min(6, wPx * 0.14, dPx * 0.14)

  if (spec.isFloorDecor) {
    c.fillStyle = dark ? "rgba(221, 211, 193, 0.16)" : "rgba(182, 162, 134, 0.22)"
    c.strokeStyle = dark ? "rgba(221, 211, 193, 0.45)" : "rgba(130, 112, 90, 0.48)"
    c.lineWidth = 1.5
    c.setLineDash([6, 4])
    c.beginPath().roundRect(x0, y0, wPx, dPx, 3).fill().stroke()
    c.setLineDash([])
  } else {
    c.fillStyle =
      status === "error"
        ? "rgba(201, 54, 54, 0.28)"
        : status === "warning"
          ? "rgba(201, 122, 16, 0.24)"
          : status === "selected"
            ? "rgba(217, 93, 57, 0.24)"
            : item.color + (dark ? "CC" : "D8")
    c.beginPath().roundRect(x0, y0, wPx, dPx, r).fill()

    c.strokeStyle =
      status === "error"
        ? "#D93838"
        : status === "warning"
          ? "#D48212"
          : status === "selected"
            ? "#D95D39"
            : dark
              ? "#E6E1D6"
              : "#23262B"
    c.lineWidth = status === "selected" || status === "error" ? 2.6 : 1.5
    c.beginPath().roundRect(x0, y0, wPx, dPx, r).stroke()

    // Architectural front-direction tick (+Z edge)
    c.strokeStyle = status === "error" ? "#FF6B6B" : dark ? "rgba(255,255,255,0.65)" : "rgba(23,25,28,0.55)"
    c.lineWidth = 2
    const tickW = Math.min(18, wPx * 0.34)
    c.beginPath()
      .moveTo(-tickW * 0.5, dPx * 0.5 - 4)
      .lineTo(tickW * 0.5, dPx * 0.5 - 4)
      .stroke()
  }

  c.restore()

  // Crisp upright label & dimensions (in cm)
  if (!spec.isFloorDecor && Math.max(wPx, dPx) >= 34) {
    const shortName = label.length > 13 ? label.slice(0, 12) + "…" : label
    const dims = `${Math.round(item.width * 100)}×${Math.round(item.depth * 100)}`
    c.fillStyle = dark ? "#FFFFFF" : "#15181C"
    c.textAlign = "center"
    c.textBaseline = "middle"
    c.font = "bold 11px sans-serif"
    c.fillText(shortName, cx, cy - 6)
    c.fillStyle = dark ? "rgba(255,255,255,0.78)" : "rgba(23,25,28,0.72)"
    c.font = "10px sans-serif"
    c.fillText(dims, cx, cy + 7)
  }
}

/**
 * Draw a complete architectural 2D floor plan onto a LeCodes `Canvas`.
 * Reusable for live preview in `UIImage(canvas)` AND PNG export via `canvas.toFile()`.
 */
export const drawBlueprintToCanvas = (
  canvas: Canvas,
  project: RoomProject,
  report: ErgonomicsReport,
  budget: BudgetSummary,
  opts: BlueprintRenderOptions,
): Canvas => {
  const W = opts.width ?? canvas.width
  const H = opts.height ?? canvas.height
  const dark = !!opts.dark
  const cm = opts.lang === "ru" ? "см" : "cm"
  const sqm = opts.lang === "ru" ? "м²" : "m²"

  canvas.reset()
  canvas.resize(W, H)

  // Background paper
  const bg = dark ? "#161A21" : "#FAF8F3"
  const cardBg = dark ? "#1E242E" : "#FFFFFF"
  const ink = dark ? "#F2EFE9" : "#17191C"
  const muted = dark ? "#9BA3AF" : "#646972"
  const gridColor = dark ? "rgba(255,255,255,0.06)" : "rgba(23,25,28,0.065)"
  const wallStroke = dark ? "#EAE4D8" : "#1D2025"

  canvas.fillStyle = bg
  canvas.fillRect(0, 0, W, H)

  // Subtle drafting border
  canvas.strokeStyle = dark ? "rgba(255,255,255,0.10)" : "rgba(23,25,28,0.12)"
  canvas.lineWidth = 1.5
  canvas.strokeRect(12, 12, W - 24, H - 24)

  // Header strip
  const headerH = 66
  canvas.fillStyle = ink
  canvas.textAlign = "left"
  canvas.textBaseline = "top"
  canvas.font = "bold 20px sans-serif"
  canvas.fillText(project.name, 28, 24)

  const wCm = Math.round(project.room.width * 100)
  const dCm = Math.round(project.room.depth * 100)
  const hCm = Math.round(project.room.height * 100)
  canvas.fillStyle = muted
  canvas.font = "12px sans-serif"
  canvas.fillText(
    `${wCm} × ${dCm} × ${hCm} ${cm}  ·  ${report.roomAreaSqm} ${sqm}  ·  ${project.items.length} ${opts.lang === "ru" ? "предм." : "items"}`,
    28,
    50,
  )

  // Score badge (top-right)
  const scoreColor = report.score >= 80 ? "#1D8A56" : report.score >= 55 ? "#C97A10" : "#C93636"
  const badgeW = 136
  const badgeH = 38
  const badgeX = W - 28 - badgeW
  const badgeY = 24
  canvas.fillStyle = scoreColor + "22"
  canvas.beginPath().roundRect(badgeX, badgeY, badgeW, badgeH, 10).fill()
  canvas.strokeStyle = scoreColor
  canvas.lineWidth = 1.5
  canvas.beginPath().roundRect(badgeX, badgeY, badgeW, badgeH, 10).stroke()
  canvas.fillStyle = scoreColor
  canvas.textAlign = "center"
  canvas.textBaseline = "middle"
  canvas.font = "bold 14px sans-serif"
  canvas.fillText(
    `${opts.lang === "ru" ? "Эргономика" : "Score"} ${report.score}/100`,
    badgeX + badgeW * 0.5,
    badgeY + badgeH * 0.5,
  )

  // Drawing viewport bounds
  const footerH = 74
  const padX = 76
  const padTop = headerH + 34
  const padBottom = footerH + 32
  const availW = Math.max(120, W - padX * 2)
  const availH = Math.max(120, H - padTop - padBottom)
  const scale = Math.min(availW / project.room.width, availH / project.room.depth)

  const roomPxW = project.room.width * scale
  const roomPxH = project.room.depth * scale
  const roomLeft = (W - roomPxW) * 0.5
  const roomTop = padTop + (availH - roomPxH) * 0.5
  const toX = (wx: number) => roomLeft + (wx + project.room.width * 0.5) * scale
  const toY = (wz: number) => roomTop + (wz + project.room.depth * 0.5) * scale

  // Room interior fill
  canvas.fillStyle = cardBg
  canvas.fillRect(roomLeft, roomTop, roomPxW, roomPxH)

  // 50 cm drafting grid inside room
  canvas.strokeStyle = gridColor
  canvas.lineWidth = 1
  for (let x = 0.5; x < project.room.width; x += 0.5) {
    const px = roomLeft + x * scale
    canvas.beginPath().moveTo(px, roomTop).lineTo(px, roomTop + roomPxH).stroke()
  }
  for (let z = 0.5; z < project.room.depth; z += 0.5) {
    const py = roomTop + z * scale
    canvas.beginPath().moveTo(roomLeft, py).lineTo(roomLeft + roomPxW, py).stroke()
  }

  // Optional L-shaped structural corner cutout
  const cutout = getRoomCutoutBounds(project.room)
  if (cutout) {
    const cx0 = toX(cutout.minX)
    const cy0 = toY(cutout.minZ)
    const cwPx = (cutout.maxX - cutout.minX) * scale
    const cdPx = (cutout.maxZ - cutout.minZ) * scale
    canvas.fillStyle = bg
    canvas.fillRect(cx0, cy0, cwPx, cdPx)
    canvas.strokeStyle = dark ? "rgba(255,255,255,0.16)" : "rgba(23,25,28,0.18)"
    canvas.lineWidth = 1
    for (let d = -cdPx; d < cwPx + cdPx; d += 10) {
      const x1 = Math.max(cx0, cx0 + d)
      const y1 = Math.max(cy0, cy0 - d)
      const x2 = Math.min(cx0 + cwPx, cx0 + d + cdPx)
      const y2 = Math.min(cy0 + cdPx, cy0 + cdPx - (x2 - (cx0 + d) - cdPx) * 0)
      void y2
      const sx1 = Math.max(cx0, cx0 + d)
      const sy1 = cy0 + Math.max(0, -d)
      const sx2 = Math.min(cx0 + cwPx, cx0 + d + cdPx)
      const sy2 = cy0 + Math.min(cdPx, cwPx - d)
      if (sx2 > sx1 && sy2 > sy1) {
        canvas.beginPath().moveTo(sx1, sy1).lineTo(sx2, sy2).stroke()
      }
      void x1
      void y1
      void x2
    }
    canvas.strokeStyle = wallStroke
    canvas.lineWidth = 3
    canvas.strokeRect(cx0, cy0, cwPx, cdPx)
  }

  // Door swing clearance arc
  const door = getOpeningWorld(project.room.door, project.room)
  const doorR = door.width * scale
  const hingeWx = door.center.x - door.tangent.x * (door.width * 0.5)
  const hingeWz = door.center.z - door.tangent.z * (door.width * 0.5)
  const hx = toX(hingeWx)
  const hy = toY(hingeWz)
  const closedAng = Math.atan2(door.tangent.z, door.tangent.x)
  const openAng = Math.atan2(door.inward.z, door.inward.x)
  let delta = openAng - closedAng
  while (delta > Math.PI) delta -= Math.PI * 2
  while (delta < -Math.PI) delta += Math.PI * 2
  const anticlockwise = delta < 0

  canvas.fillStyle = report.doorBlockedIds.length > 0 ? "rgba(201, 54, 54, 0.16)" : "rgba(29, 138, 86, 0.10)"
  canvas.beginPath()
    .moveTo(hx, hy)
    .arc(hx, hy, doorR, closedAng, openAng, anticlockwise)
    .closePath()
    .fill()
  canvas.strokeStyle = report.doorBlockedIds.length > 0 ? "#D93838" : "#1D8A56"
  canvas.lineWidth = 1.6
  canvas.setLineDash([5, 4])
  canvas.beginPath().arc(hx, hy, doorR, closedAng, openAng, anticlockwise).stroke()
  canvas.setLineDash([])
  // Door leaf line
  canvas.lineWidth = 3
  canvas.beginPath()
    .moveTo(hx, hy)
    .lineTo(hx + Math.cos(openAng) * doorR, hy + Math.sin(openAng) * doorR)
    .stroke()

  // Draw rugs first, then solid items
  const errorSet = new Set(report.errorItemIds)
  const warningSet = new Set(report.warningItemIds)
  const rugs = project.items.filter((i) => getCatalogSpec(i.kind).isFloorDecor)
  const solids = project.items.filter((i) => !getCatalogSpec(i.kind).isFloorDecor)

  for (const item of [...rugs, ...solids]) {
    const status = errorSet.has(item.id)
      ? "error"
      : warningSet.has(item.id)
        ? "warning"
        : item.id === opts.selectedItemId
          ? "selected"
          : "normal"
    drawRotatedItem(canvas, item, toX, toY, scale, status, opts.nameOfKind(item.kind), dark)
  }

  // Narrow passage warning lines
  for (const gap of report.narrowPassages) {
    const a = project.items.find((i) => i.id === gap.a)
    const b = project.items.find((i) => i.id === gap.b)
    if (!a || !b) continue
    const ax = toX(a.x)
    const ay = toY(a.z)
    const bx = toX(b.x)
    const by = toY(b.z)
    canvas.strokeStyle = "#D48212"
    canvas.lineWidth = 1.8
    canvas.setLineDash([4, 3])
    canvas.beginPath().moveTo(ax, ay).lineTo(bx, by).stroke()
    canvas.setLineDash([])
    const mx = (ax + bx) * 0.5
    const my = (ay + by) * 0.5
    canvas.fillStyle = "#D48212"
    canvas.beginPath().roundRect(mx - 22, my - 9, 44, 18, 5).fill()
    canvas.fillStyle = "#FFFFFF"
    canvas.textAlign = "center"
    canvas.textBaseline = "middle"
    canvas.font = "bold 10px sans-serif"
    canvas.fillText(`${gap.gapCm}${cm}`, mx, my)
  }

  // Outer walls
  canvas.strokeStyle = wallStroke
  canvas.lineWidth = 5
  canvas.strokeRect(roomLeft, roomTop, roomPxW, roomPxH)

  // Window architectural double-line highlight
  const win = getOpeningWorld(project.room.window, project.room)
  const w0x = toX(win.center.x - win.tangent.x * (win.width * 0.5))
  const w0y = toY(win.center.z - win.tangent.z * (win.width * 0.5))
  const w1x = toX(win.center.x + win.tangent.x * (win.width * 0.5))
  const w1y = toY(win.center.z + win.tangent.z * (win.width * 0.5))
  canvas.strokeStyle = "#4A90E2"
  canvas.lineWidth = 6
  canvas.beginPath().moveTo(w0x, w0y).lineTo(w1x, w1y).stroke()
  canvas.strokeStyle = "#D9ECFF"
  canvas.lineWidth = 2
  canvas.beginPath().moveTo(w0x, w0y).lineTo(w1x, w1y).stroke()

  // Door wall opening gap
  const d0x = toX(door.center.x - door.tangent.x * (door.width * 0.5))
  const d0y = toY(door.center.z - door.tangent.z * (door.width * 0.5))
  const d1x = toX(door.center.x + door.tangent.x * (door.width * 0.5))
  const d1y = toY(door.center.z + door.tangent.z * (door.width * 0.5))
  canvas.strokeStyle = bg
  canvas.lineWidth = 7
  canvas.beginPath().moveTo(d0x, d0y).lineTo(d1x, d1y).stroke()

  // Architectural dimension callouts (top width, left depth)
  const dimY = roomTop - 18
  canvas.strokeStyle = muted
  canvas.lineWidth = 1.2
  canvas.beginPath()
    .moveTo(roomLeft, dimY)
    .lineTo(roomLeft + roomPxW, dimY)
    .moveTo(roomLeft, dimY - 5)
    .lineTo(roomLeft, dimY + 5)
    .moveTo(roomLeft + roomPxW, dimY - 5)
    .lineTo(roomLeft + roomPxW, dimY + 5)
    .stroke()
  canvas.fillStyle = ink
  canvas.textAlign = "center"
  canvas.textBaseline = "bottom"
  canvas.font = "bold 12px sans-serif"
  canvas.fillText(`${wCm} ${cm}`, roomLeft + roomPxW * 0.5, dimY - 3)

  const dimX = roomLeft - 18
  canvas.beginPath()
    .moveTo(dimX, roomTop)
    .lineTo(dimX, roomTop + roomPxH)
    .moveTo(dimX - 5, roomTop)
    .lineTo(dimX + 5, roomTop)
    .moveTo(dimX - 5, roomTop + roomPxH)
    .lineTo(dimX + 5, roomTop + roomPxH)
    .stroke()
  canvas.save()
  canvas.translate(dimX - 10, roomTop + roomPxH * 0.5)
  canvas.rotate(-Math.PI * 0.5)
  canvas.textAlign = "center"
  canvas.textBaseline = "middle"
  canvas.fillText(`${dCm} ${cm}`, 0, 0)
  canvas.restore()

  // Daylight icon indicator outside window
  const sunX = toX(win.center.x - win.inward.x * 0.25)
  const sunY = toY(win.center.z - win.inward.z * 0.25)
  const clampSunX = Math.max(30, Math.min(W - 30, sunX))
  const clampSunY = Math.max(headerH + 10, Math.min(H - footerH - 10, sunY))
  canvas.fillStyle = "#E59A2B"
  canvas.beginPath().arc(clampSunX, clampSunY, 4.5, 0, Math.PI * 2).fill()

  // Footer summary strip
  const footY = H - footerH + 8
  canvas.strokeStyle = dark ? "rgba(255,255,255,0.10)" : "rgba(23,25,28,0.10)"
  canvas.lineWidth = 1
  canvas.beginPath().moveTo(24, footY - 8).lineTo(W - 24, footY - 8).stroke()

  canvas.textAlign = "left"
  canvas.textBaseline = "top"
  canvas.fillStyle = muted
  canvas.font = "11px sans-serif"
  canvas.fillText(
    opts.lang === "ru"
      ? `Свободный пол: ${report.freeFloorPct}%   ·   Коллизии: ${report.collisions.length}   ·   Узкие проходы: ${report.narrowPassages.length}`
      : `Open floor: ${report.freeFloorPct}%   ·   Collisions: ${report.collisions.length}   ·   Tight gaps: ${report.narrowPassages.length}`,
    28,
    footY,
  )

  canvas.fillStyle = ink
  canvas.font = "bold 14px sans-serif"
  canvas.fillText(
    `${opts.lang === "ru" ? "Смета к покупке:" : "Purchase budget:"} ${formatMoney(budget.totalRub, opts.currency)}`,
    28,
    footY + 20,
  )

  // Brand watermark (bottom right)
  canvas.textAlign = "right"
  canvas.fillStyle = "#D95D39"
  canvas.font = "bold 13px sans-serif"
  canvas.fillText("PLANIRO 3D", W - 28, footY + 6)
  canvas.fillStyle = muted
  canvas.font = "10px sans-serif"
  canvas.fillText("Built on LeCodes", W - 28, footY + 24)

  // Keep rotateLocalXZ referenced cleanly in case of future annotations
  void rotateLocalXZ

  canvas.update()
  return canvas
}

export const createBlueprintExportFile = async (
  project: RoomProject,
  report: ErgonomicsReport,
  budget: BudgetSummary,
  opts: BlueprintRenderOptions,
): Promise<File> => {
  const c = new Canvas(1080, 860, { pixelRatio: 2 })
  drawBlueprintToCanvas(c, project, report, budget, { ...opts, width: 1080, height: 860 })
  const safeName = project.name.toLowerCase().replace(/[^a-z0-9а-яё]+/gi, "-").replace(/^-|-$/g, "") || "room"
  return c.toFile(`planiro-${safeName}.png`, "image/png")
}
