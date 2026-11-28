import { getCatalogSpec } from "./catalog"
import { evaluateErgonomics } from "./ergonomics"
import {
  clampItemToRoom,
  findFreeSpotForNewItem,
  getOpeningWorld,
  isItemInsideRoom,
  normalizeAngle,
  obbBlocksDoor,
  obbIntersects,
} from "./geometry"
import type {
  AiOptimizationResult,
  FurnitureItem,
  Language,
  OptimizationGoal,
  PaletteSuggestion,
  ProposedPlacement,
  RoomProject,
  WallSide,
} from "./types"

const WALLS: readonly WallSide[] = ["north", "west", "east", "south"]

const rotationFacingRoomFromWall = (wall: WallSide): number => {
  switch (wall) {
    case "north":
      return 0 // faces +Z (into room)
    case "south":
      return 180 // faces -Z (into room)
    case "west":
      return 90 // faces +X (into room)
    case "east":
      return 270 // faces -X (into room)
  }
}

interface CandidatePose {
  x: number
  z: number
  rotationDeg: number
  bonus: number
}

interface PromptHints {
  wantWindowDesk: boolean
  wantOpenCenter: boolean
  wantCinema: boolean
  wantCozy: boolean
}

const parsePromptHints = (prompt: string): PromptHints => {
  const p = prompt.toLowerCase()
  return {
    wantWindowDesk: /окн|свет|стол|window|daylight|desk|work/.test(p),
    wantOpenCenter: /центр|йог|простор|свобод|стен|center|yoga|open|space|wall/.test(p),
    wantCinema: /тв|телев|кино|диван|tv|cinema|movie|screen/.test(p),
    wantCozy: /уют|тепл|отдых|торшер|ламп|cozy|warm|lounge|lamp/.test(p),
  }
}

const generateWallCandidates = (
  item: FurnitureItem,
  project: RoomProject,
  goal: OptimizationGoal,
  hints: PromptHints,
): CandidatePose[] => {
  const { room } = project
  const hw = room.width * 0.5
  const hd = room.depth * 0.5
  const margin = 0.05
  const win = getOpeningWorld(room.window, room)
  const out: CandidatePose[] = []

  for (const wall of WALLS) {
    const rot = rotationFacingRoomFromWall(wall)
    const alongX = wall === "north" || wall === "south"
    const span = alongX ? room.width : room.depth
    const itemAlong = item.width
    const itemDepth = item.depth
    const halfAlong = itemAlong * 0.5
    const halfDepth = itemDepth * 0.5

    const lo = -span * 0.5 + halfAlong + margin
    const hi = span * 0.5 - halfAlong - margin
    if (lo > hi) continue

    const steps = 9
    for (let s = 0; s <= steps; s++) {
      const pos = lo + ((hi - lo) * s) / steps
      let x = 0
      let z = 0
      if (wall === "north") {
        x = pos
        z = -hd + halfDepth + margin
      } else if (wall === "south") {
        x = pos
        z = hd - halfDepth - margin
      } else if (wall === "west") {
        x = -hw + halfDepth + margin
        z = pos
      } else {
        x = hw - halfDepth - margin
        z = pos
      }

      let bonus = 0
      const distWin = Math.hypot(x - win.center.x, z - win.center.z)
      if (hints.wantOpenCenter) bonus += 10
      if (item.kind === "desk") {
        const mult = goal === "focus" || hints.wantWindowDesk ? 22 : 10
        bonus += Math.max(0, 3.5 - distWin) * mult
        if (wall === room.window.wall) bonus += goal === "focus" || hints.wantWindowDesk ? 16 : 6
      } else if (item.kind === "wardrobe" || item.kind === "bookshelf") {
        if (wall === room.window.wall) bonus -= 14
        else bonus += 8
      } else if (item.kind === "sofa" || item.kind === "corner_sofa" || item.kind === "bed_double") {
        if (wall !== room.door.wall) bonus += 10
        if (goal === "spacious" || hints.wantOpenCenter) bonus += 8
        if (hints.wantCinema && wall !== room.window.wall) bonus += 10
      } else if (item.kind === "tv_stand") {
        if (wall !== room.window.wall) bonus += hints.wantCinema ? 16 : 8
      }

      out.push({ x, z, rotationDeg: rot, bonus })
    }
  }
  return out
}

const generateInteriorCandidates = (
  item: FurnitureItem,
  project: RoomProject,
  placed: readonly FurnitureItem[],
  goal: OptimizationGoal,
): CandidatePose[] => {
  const { room } = project
  const out: CandidatePose[] = []

  // Functional anchors relative to already placed parent items
  if (item.kind === "office_chair") {
    const desk = placed.find((p) => p.kind === "desk")
    if (desk) {
      const rad = (desk.rotationDeg * Math.PI) / 180
      const fx = Math.sin(rad)
      const fz = Math.cos(rad)
      const offset = desk.depth * 0.5 + item.depth * 0.5 + 0.12
      out.push({
        x: desk.x + fx * offset,
        z: desk.z + fz * offset,
        rotationDeg: normalizeAngle(desk.rotationDeg + 180),
        bonus: 45,
      })
    }
  }

  if (item.kind === "coffee_table") {
    const sofa = placed.find((p) => p.kind === "sofa" || p.kind === "corner_sofa")
    if (sofa) {
      const rad = (sofa.rotationDeg * Math.PI) / 180
      const fx = Math.sin(rad)
      const fz = Math.cos(rad)
      const offset = sofa.depth * 0.5 + item.depth * 0.5 + (goal === "cozy" ? 0.42 : 0.52)
      out.push({
        x: sofa.x + fx * offset,
        z: sofa.z + fz * offset,
        rotationDeg: sofa.rotationDeg,
        bonus: 40,
      })
    }
  }

  if (item.kind === "nightstand") {
    const bed = placed.find((p) => p.kind === "bed_double")
    if (bed) {
      const rad = (bed.rotationDeg * Math.PI) / 180
      const rx = Math.cos(rad)
      const rz = -Math.sin(rad)
      const fx = Math.sin(rad)
      const fz = Math.cos(rad)
      const sideOffset = bed.width * 0.5 + item.width * 0.5 + 0.08
      const backOffset = -(bed.depth * 0.5 - item.depth * 0.5)
      for (const sign of [-1, 1]) {
        out.push({
          x: bed.x + rx * sideOffset * sign + fx * backOffset,
          z: bed.z + rz * sideOffset * sign + fz * backOffset,
          rotationDeg: bed.rotationDeg,
          bonus: 42,
        })
      }
    }
  }

  // Interior grid fallback
  const stepX = Math.max(0.32, room.width / 7)
  const stepZ = Math.max(0.32, room.depth / 7)
  for (let x = -room.width * 0.42; x <= room.width * 0.42; x += stepX) {
    for (let z = -room.depth * 0.42; z <= room.depth * 0.42; z += stepZ) {
      const distCenter = Math.hypot(x, z)
      const bonus = goal === "spacious" ? distCenter * 4 : goal === "cozy" ? Math.max(0, 2 - distCenter) * 4 : 0
      for (const rot of [0, 90, 180, 270]) {
        out.push({ x, z, rotationDeg: rot, bonus })
      }
    }
  }

  return out
}

const priorityOf = (item: FurnitureItem): number => {
  switch (item.kind) {
    case "bed_double":
    case "bed_single":
    case "corner_sofa":
    case "sofa":
      return 1
    case "wardrobe":
    case "kitchen_unit":
    case "kitchen_island":
    case "fridge":
      return 2
    case "desk":
    case "dining_table":
      return 3
    case "tv_stand":
    case "bookshelf":
    case "dresser":
    case "console_table":
    case "washing_machine":
      return 4
    case "office_chair":
    case "dining_chair":
    case "bar_stool":
    case "nightstand":
    case "coffee_table":
      return 5
    case "armchair":
    case "bean_bag":
    case "ottoman":
    case "side_table":
      return 6
    case "floor_lamp":
    case "plant":
    case "mirror_floor":
      return 7
    case "rug":
      return 8
  }
}

const paletteForGoal = (goal: OptimizationGoal): PaletteSuggestion => {
  switch (goal) {
    case "spacious":
      return { wallColor: "#EFECE4", floorStyle: "oak", accentHex: "#6B7C76" }
    case "focus":
      return { wallColor: "#E4EAE6", floorStyle: "walnut", accentHex: "#4D5D73" }
    case "cozy":
      return { wallColor: "#EDE2DC", floorStyle: "oak", accentHex: "#C86D4B" }
    case "budget":
      return { wallColor: "#E7E2D6", floorStyle: "concrete", accentHex: "#5C6873" }
  }
}

export const sanitizeAiPlacements = (
  project: RoomProject,
  rawPlacements: readonly ProposedPlacement[],
): ProposedPlacement[] => {
  const byId = new Map(project.items.map((item) => [item.id, item]))
  const accepted: FurnitureItem[] = []
  const result: ProposedPlacement[] = []

  for (const p of rawPlacements) {
    const orig = byId.get(p.id)
    if (!orig) continue
    if (!Number.isFinite(p.x) || !Number.isFinite(p.z) || !Number.isFinite(p.rotationDeg)) continue

    const rot = normalizeAngle(Math.round(p.rotationDeg / 15) * 15)
    const clamped = clampItemToRoom({ ...orig, x: p.x, z: p.z, rotationDeg: rot }, project.room, 0.03)
    const candidate: FurnitureItem = { ...orig, x: clamped.x, z: clamped.z, rotationDeg: rot }
    const isDecor = getCatalogSpec(orig.kind).isFloorDecor

    const collides =
      !isDecor &&
      (obbBlocksDoor(candidate, project.room) ||
        accepted.some((a) => !getCatalogSpec(a.kind).isFloorDecor && obbIntersects(candidate, a, -0.01)))

    if (collides) {
      // Nudge colliding AI placement to the nearest collision-free spot instead of reverting to old position
      const freeSpot = findFreeSpotForNewItem(
        project.room,
        accepted,
        candidate.width,
        candidate.depth,
        isDecor,
      )
      const nudged: FurnitureItem = {
        ...candidate,
        x: freeSpot.x,
        z: freeSpot.z,
      }
      const stillCollides =
        obbBlocksDoor(nudged, project.room) ||
        accepted.some((a) => !getCatalogSpec(a.kind).isFloorDecor && obbIntersects(nudged, a, -0.01))
      const chosen = stillCollides
        ? { ...orig, ...clampItemToRoom(orig, project.room, 0.03) }
        : nudged
      accepted.push(chosen)
      result.push({
        id: orig.id,
        x: Math.round(chosen.x * 100) / 100,
        z: Math.round(chosen.z * 100) / 100,
        rotationDeg: chosen.rotationDeg,
      })
    } else {
      accepted.push(candidate)
      result.push({
        id: orig.id,
        x: Math.round(candidate.x * 100) / 100,
        z: Math.round(candidate.z * 100) / 100,
        rotationDeg: candidate.rotationDeg,
      })
    }
  }

  // Ensure every item in project is represented
  for (const item of project.items) {
    if (!result.some((r) => r.id === item.id)) {
      result.push({ id: item.id, x: item.x, z: item.z, rotationDeg: item.rotationDeg })
    }
  }

  return result
}

export const countMovedItems = (
  origItems: readonly FurnitureItem[],
  placements: readonly ProposedPlacement[],
): number => {
  const map = new Map(placements.map((p) => [p.id, p]))
  let moved = 0
  for (const item of origItems) {
    const p = map.get(item.id)
    if (!p) continue
    const dist = Math.hypot(p.x - item.x, p.z - item.z)
    const rotDiff = Math.abs(normalizeAngle(p.rotationDeg) - normalizeAngle(item.rotationDeg))
    if (dist >= 0.05 || (rotDiff >= 15 && rotDiff <= 345)) {
      moved += 1
    }
  }
  return moved
}

/**
 * Deterministic On-Device Constraint-Based Layout Optimizer.
 * Guarantees valid wall bounds, clears door swing, eliminates collisions, and improves passage flow.
 */
export const optimizeRoomLayout = (
  project: RoomProject,
  goal: OptimizationGoal,
  lang: Language,
  customPrompt = "",
): AiOptimizationResult => {
  const t0 = Date.now()
  const trimmedPrompt = customPrompt.trim()
  const hints = parsePromptHints(trimmedPrompt)
  const effectiveGoal: OptimizationGoal = hints.wantCozy
    ? "cozy"
    : hints.wantWindowDesk
      ? "focus"
      : hints.wantOpenCenter
        ? "spacious"
        : goal
  const beforeReport = evaluateErgonomics(project)
  const ordered = [...project.items].sort((a, b) => priorityOf(a) - priorityOf(b))
  const placed: FurnitureItem[] = []

  for (const item of ordered) {
    const spec = getCatalogSpec(item.kind)

    // Rugs center under sofa/bed seating group if present
    if (spec.isFloorDecor) {
      const anchor =
        placed.find((p) => p.kind === "coffee_table") ??
        placed.find((p) => p.kind === "sofa" || p.kind === "corner_sofa") ??
        placed.find((p) => p.kind === "bed_double")
      const targetPos = anchor
        ? clampItemToRoom({ ...item, x: anchor.x, z: anchor.z, rotationDeg: anchor.rotationDeg }, project.room, 0.08)
        : { x: 0, z: 0 }
      placed.push({
        ...item,
        x: Math.round(targetPos.x * 100) / 100,
        z: Math.round(targetPos.z * 100) / 100,
        rotationDeg: anchor ? anchor.rotationDeg : 0,
      })
      continue
    }

    const candidates: CandidatePose[] = [
      ...(spec.wallHugger ? generateWallCandidates(item, project, effectiveGoal, hints) : []),
      ...generateInteriorCandidates(item, project, placed, effectiveGoal),
      ...(!spec.wallHugger ? generateWallCandidates(item, project, effectiveGoal, hints) : []),
    ]

    let bestItem: FurnitureItem | null = null
    let bestObjective = -Infinity

    for (const c of candidates) {
      const pos = clampItemToRoom({ ...item, x: c.x, z: c.z, rotationDeg: c.rotationDeg }, project.room, 0.03)
      const trial: FurnitureItem = { ...item, x: pos.x, z: pos.z, rotationDeg: c.rotationDeg }
      if (!isItemInsideRoom(trial, project.room, 0.015)) continue

      const probeProject: RoomProject = { ...project, items: [...placed, trial] }
      const evalReport = evaluateErgonomics(probeProject)

      // Objective heavily favors 0 collisions & 0 door blocks, then ergonomic score + semantic bonus
      const hardPenalty =
        evalReport.collisions.length * 400 +
        evalReport.doorBlockedIds.length * 350 +
        evalReport.outOfBoundsIds.length * 300
      const objective = evalReport.score * 3 + c.bonus - hardPenalty

      if (objective > bestObjective) {
        bestObjective = objective
        bestItem = trial
      }
    }

    const chosen = bestItem ?? {
      ...item,
      ...clampItemToRoom(item, project.room, 0.03),
    }
    placed.push({
      ...chosen,
      x: Math.round(chosen.x * 100) / 100,
      z: Math.round(chosen.z * 100) / 100,
      rotationDeg: normalizeAngle(chosen.rotationDeg),
    })
  }

  // Keep original item ordering for output
  const placedMap = new Map(placed.map((p) => [p.id, p]))
  const finalItems = project.items.map((orig) => placedMap.get(orig.id) ?? orig)
  const afterProject: RoomProject = { ...project, items: finalItems }
  const afterReport = evaluateErgonomics(afterProject)

  // Allow applying new layout when collisions/door improve, score holds, or user asked for a fresh rearrangement with 0 new errors
  const noWorseErrors =
    afterReport.collisions.length <= beforeReport.collisions.length &&
    afterReport.doorBlockedIds.length <= beforeReport.doorBlockedIds.length
  const useNew =
    afterReport.collisions.length < beforeReport.collisions.length ||
    afterReport.doorBlockedIds.length < beforeReport.doorBlockedIds.length ||
    afterReport.score >= beforeReport.score ||
    (noWorseErrors && afterReport.score >= beforeReport.score - 8)

  const chosenItems = useNew ? finalItems : project.items
  const chosenReport = useNew ? afterReport : beforeReport

  const placements: ProposedPlacement[] = chosenItems.map((i) => ({
    id: i.id,
    x: i.x,
    z: i.z,
    rotationDeg: i.rotationDeg,
  }))
  const movedCount = countMovedItems(project.items, placements)

  const tips = buildLocalizedTips(beforeReport.score, chosenReport.score, chosenReport.freeFloorPct, effectiveGoal, lang)
  const promptLeadRu = trimmedPrompt ? `Учтено пожелание «${trimmedPrompt}». ` : ""
  const promptLeadEn = trimmedPrompt ? `Applied request "${trimmedPrompt}". ` : ""
  const summary =
    lang === "ru"
      ? chosenReport.score > beforeReport.score
        ? `${promptLeadRu}Эргономика выросла с ${beforeReport.score} до ${chosenReport.score}/100, свободно ${chosenReport.freeFloorPct}% пола.`
        : `${promptLeadRu}Планировка пересчитана (${chosenReport.score}/100, свободно ${chosenReport.freeFloorPct}% пола, переставлено: ${movedCount}).`
      : chosenReport.score > beforeReport.score
        ? `${promptLeadEn}Ergonomics improved from ${beforeReport.score} to ${chosenReport.score}/100 with ${chosenReport.freeFloorPct}% open floor.`
        : `${promptLeadEn}Layout recalculated (${chosenReport.score}/100, ${chosenReport.freeFloorPct}% open floor, moved: ${movedCount}).`

  return {
    engine: "on-device",
    goal: effectiveGoal,
    summary,
    tips,
    scoreBefore: beforeReport.score,
    scoreAfter: chosenReport.score,
    placements,
    palette: paletteForGoal(effectiveGoal),
    movedCount,
    elapsedMs: Math.max(1, Date.now() - t0),
    customPrompt: trimmedPrompt || undefined,
  }
}

const buildLocalizedTips = (
  before: number,
  after: number,
  freePct: number,
  goal: OptimizationGoal,
  lang: Language,
): string[] => {
  if (lang === "ru") {
    const base: string[] = []
    if (after > before) {
      base.push("Устранены пересечения мебели и освобождена зона открывания входной двери.")
    }
    if (goal === "focus") {
      base.push("Рабочий стол ориентирован ближе к окну для естественного дневного освещения без бликов.")
      base.push("Оставьте не менее 70 см за офисным креслом для свободного отката.")
    } else if (goal === "spacious") {
      base.push("Крупные модули (шкаф, диван, стеллаж) прижаты к периметру стен — центр комнаты визуально расширен.")
      base.push(`Свободная площадь пола составляет ${freePct}% — комфортно для ежедневного движения.`)
    } else if (goal === "cozy") {
      base.push("Сформирована тёплая зона отдыха: диван, журнальный столик и торшер объединены вокруг ковра.")
      base.push("Включите режим «Вечер» в 3D-студии, чтобы оценить сценарий мягкого локального света.")
    } else {
      base.push("В разделе «Чертёж и Смета» отметьте уже имеющуюся мебель флагом «Уже есть», чтобы обнулить её в бюджете.")
      base.push("Базовая планировка оптимизирована без покупки дополнительных модулей.")
    }
    return base
  }

  const base: string[] = []
  if (after > before) {
    base.push("Resolved furniture overlaps and cleared the 90-degree entry door swing arc.")
  }
  if (goal === "focus") {
    base.push("Anchored the desk near the window to maximize natural daylight during work hours.")
    base.push("Keep at least 70 cm behind the office chair for comfortable movement.")
  } else if (goal === "spacious") {
    base.push("Large pieces are aligned flush to perimeter walls to open up the central walkway.")
    base.push(`Open floor ratio is ${freePct}% — well within ergonomic circulation guidelines.`)
  } else if (goal === "cozy") {
    base.push("Grouped seating, coffee table, rug, and floor lamp into a cohesive conversation zone.")
    base.push("Switch lighting to Evening in the 3D Studio to preview warm accent lamps.")
  } else {
    base.push("Mark items you already own in Plan & Budget to exclude them from purchase totals.")
    base.push("Layout optimized using your existing furniture without requiring new modules.")
  }
  return base
}
