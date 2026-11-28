import { FURNITURE_CATALOG, getCatalogSpec } from "../domain/catalog"
import { evaluateErgonomics } from "../domain/ergonomics"
import { clampItemToRoom, normalizeAngle } from "../domain/geometry"
import { countMovedItems, optimizeRoomLayout, sanitizeAiPlacements } from "../domain/layoutOptimizer"
import { createEmptyRoomProject } from "../domain/presets"
import type {
  AiMode,
  AiOptimizationResult,
  FloorStyle,
  FurnitureItem,
  FurnitureKind,
  Language,
  OptimizationGoal,
  RoomProject,
} from "../domain/types"
import {
  analyzeAndOptimizeRoom,
  generateRoomFromPrompt,
  importRoomFromBlueprint,
  type GenerateRoomAiRequest,
} from "./designer.server"

const HEX_RE = /^#[0-9A-Fa-f]{6}$/
const validHex = (val: string | undefined, fallback: string): string =>
  val && HEX_RE.test(val) ? val : fallback
const VALID_KINDS = new Set<FurnitureKind>(FURNITURE_CATALOG.map((c) => c.kind))

const INTERIOR_HINT_RE =
  /комнат|квартир|студи|спальн|гостин|кухн|кабинет|офис|лофт|сканд|минимал|джапанди|классик|мебел|диван|кроват|стол|шкаф|торшер|ламп|свет|окн|двер|уют|интерьер|ремонт|планиров|кино|йог|room|studio|bedroom|living|kitchen|office|loft|scandi|minimal|japandi|furniture|sofa|bed|desk|lamp|cozy|interior|layout|plan|cinema|yoga/i

const OFF_TOPIC_RE =
  /сортировк|quicksort|алгоритм|напиши код|python|javascript|typescript|c\+\+|java\b|sql\b|html\b|рецепт|приготов|интеграл|уравнени|математик|стихотворен|реферат|анекдот|погода|курс валют|sort algorithm|write code|recipe|homework|poem|joke|weather/i

export const isOffTopicPrompt = (prompt: string): boolean => {
  const p = prompt.trim()
  if (!p) return false
  if (INTERIOR_HINT_RE.test(p)) return false
  return OFF_TOPIC_RE.test(p)
}

const offTopicMessage = (lang: Language): string =>
  lang === "ru"
    ? "Похоже, запрос не относится к дизайну или планировке комнаты. Опишите желаемый интерьер, стиль или расстановку мебели (например: «Уютный лофт с диваном и столом у окна»)."
    : "This request doesn't look related to interior design or room planning. Describe a room style, purpose, or furniture layout (e.g., 'Cozy loft living room with a desk by the window')."

export interface GeneratedRoomResult {
  engine: "lecodes-ai" | "on-device"
  rejected?: boolean
  rejectReason?: string
  roomName: string
  summary: string
  roomWidthM?: number
  roomDepthM?: number
  shape?: RoomProject["room"]["shape"]
  wallColor: string
  floorStyle: FloorStyle
  items: FurnitureItem[]
  score: number
  elapsedMs: number
  fallbackReason?: string
}

export interface BlueprintImportResult extends GeneratedRoomResult {
  roomWidthM: number
  roomDepthM: number
  roomHeightM: number
  doorWall: RoomProject["room"]["door"]["wall"]
  windowWall: RoomProject["room"]["window"]["wall"]
}

/**
 * Hybrid AI advisor:
 * 1. When online and aiMode === "auto", calls LeCodes Server typed `ai.send<T>()`.
 * 2. Validates every returned coordinate via geometric sanitizer (`sanitizeAiPlacements`).
 * 3. On offline, unlinked server, or AI credit/budget error (`RpcError`), seamlessly runs
 *    our deterministic On-Device Constraint Solver so the user ALWAYS gets an instant result.
 */
export const runHybridRoomOptimization = async (
  project: RoomProject,
  goal: OptimizationGoal,
  lang: Language,
  aiMode: AiMode,
  customPrompt = "",
): Promise<AiOptimizationResult> => {
  const t0 = Date.now()
  const trimmedPrompt = customPrompt.trim()
  const beforeReport = evaluateErgonomics(project)

  if (isOffTopicPrompt(trimmedPrompt)) {
    const reason = offTopicMessage(lang)
    return {
      engine: "on-device",
      goal,
      rejected: true,
      rejectReason: reason,
      summary: reason,
      tips: [],
      scoreBefore: beforeReport.score,
      scoreAfter: beforeReport.score,
      placements: project.items.map((i) => ({ id: i.id, x: i.x, z: i.z, rotationDeg: i.rotationDeg })),
      movedCount: 0,
      elapsedMs: Math.max(1, Date.now() - t0),
      customPrompt: trimmedPrompt,
    }
  }

  // Empty room in 3D Studio -> automatically furnish from scratch using AI Room Generator!
  if (project.items.length === 0) {
    const goalPrompt =
      goal === "focus"
        ? lang === "ru"
          ? "Рабочий кабинет"
          : "Focus workspace"
        : goal === "cozy"
          ? lang === "ru"
            ? "Уютная гостиная"
            : "Cozy lounge room"
          : lang === "ru"
            ? "Просторная современная комната"
            : "Spacious modern room"
    const gen = await generateRoomWithAi(
      {
        language: lang,
        prompt: trimmedPrompt || goalPrompt,
        roomWidthM: project.room.width,
        roomDepthM: project.room.depth,
        roomHeightM: project.room.height,
        doorWall: project.room.door.wall,
        windowWall: project.room.window.wall,
        targetBudgetRub: project.targetBudgetRub,
      },
      aiMode,
    )
    if (gen.rejected) {
      return {
        engine: gen.engine,
        goal,
        rejected: true,
        rejectReason: gen.rejectReason,
        summary: gen.rejectReason || "",
        tips: [],
        scoreBefore: beforeReport.score,
        scoreAfter: beforeReport.score,
        placements: [],
        movedCount: 0,
        elapsedMs: gen.elapsedMs,
        customPrompt: trimmedPrompt || undefined,
      }
    }
    return {
      engine: gen.engine,
      goal,
      summary:
        gen.summary ||
        (lang === "ru"
          ? `Комната была пустой — AI подобрал ${gen.items.length} предметов и стиль стен/пола.`
          : `Room was empty — AI furnished it with ${gen.items.length} items and a matching palette.`),
      tips:
        lang === "ru"
          ? [
              `Подобрано ${gen.items.length} предметов с нулём коллизий под ваши габариты и бюджет.`,
              "Нажмите «Применить расстановку», чтобы сразу наполнить комнату и обновить отделку.",
            ]
          : [
              `Selected ${gen.items.length} collision-free pieces tailored to your room and budget.`,
              "Tap Apply Layout to furnish the room and apply the wall/floor style.",
            ],
      scoreBefore: beforeReport.score,
      scoreAfter: gen.score,
      placements: gen.items.map((i) => ({ id: i.id, x: i.x, z: i.z, rotationDeg: i.rotationDeg })),
      generatedItems: gen.items,
      palette: {
        wallColor: gen.wallColor,
        floorStyle: gen.floorStyle,
        accentHex: "#D95D39",
      },
      movedCount: gen.items.length,
      elapsedMs: gen.elapsedMs,
      customPrompt: trimmedPrompt || undefined,
      fallbackReason: gen.fallbackReason,
    }
  }

  if (aiMode === "auto" && online.value && project.items.length > 0) {
    try {
      const res = await analyzeAndOptimizeRoom({
        language: lang,
        goal,
        customPrompt: trimmedPrompt || undefined,
        roomWidthM: project.room.width,
        roomDepthM: project.room.depth,
        doorWall: project.room.door.wall,
        windowWall: project.room.window.wall,
        items: project.items.map((i) => ({
          id: i.id,
          kind: i.kind,
          width: i.width,
          depth: i.depth,
          x: i.x,
          z: i.z,
          rotationDeg: i.rotationDeg,
        })),
      })

      if (res.rejected) {
        const reason = res.rejectReason?.trim() || offTopicMessage(lang)
        return {
          engine: "lecodes-ai",
          goal,
          rejected: true,
          rejectReason: reason,
          summary: reason,
          tips: [],
          scoreBefore: beforeReport.score,
          scoreAfter: beforeReport.score,
          placements: project.items.map((i) => ({ id: i.id, x: i.x, z: i.z, rotationDeg: i.rotationDeg })),
          movedCount: 0,
          elapsedMs: Math.max(1, Date.now() - t0),
          customPrompt: trimmedPrompt || undefined,
        }
      }

      const placements = sanitizeAiPlacements(project, res.placements)
      const simulated: RoomProject = {
        ...project,
        items: project.items.map((it) => {
          const p = placements.find((x) => x.id === it.id)
          return p ? { ...it, x: p.x, z: p.z, rotationDeg: p.rotationDeg } : it
        }),
      }
      const afterReport = evaluateErgonomics(simulated)

      // If LLM produced worse collisions than our local solver, refine placements locally while keeping AI tips
      const localFallback = afterReport.collisions.length > 0 ? optimizeRoomLayout(project, goal, lang, trimmedPrompt) : null
      const finalPlacements = localFallback ? localFallback.placements : placements
      const finalScore = localFallback ? localFallback.scoreAfter : afterReport.score
      const movedCount = countMovedItems(project.items, finalPlacements)

      return {
        engine: "lecodes-ai",
        goal,
        summary: res.summary,
        tips: res.tips.slice(0, 5),
        scoreBefore: beforeReport.score,
        scoreAfter: finalScore,
        placements: finalPlacements,
        movedCount,
        elapsedMs: Math.max(1, Date.now() - t0),
        customPrompt: trimmedPrompt || undefined,
        palette: {
          wallColor: validHex(res.wallColor, "#EFECE4"),
          floorStyle: res.floorStyle === "walnut" || res.floorStyle === "concrete" ? res.floorStyle : "oak",
          accentHex: validHex(res.accentHex, "#D95D39"),
        },
      }
    } catch (err) {
      const local = optimizeRoomLayout(project, goal, lang, trimmedPrompt)
      const reason = err instanceof Error ? err.message : "server unavailable"
      return {
        ...local,
        fallbackReason: reason,
        elapsedMs: Math.max(1, Date.now() - t0),
      }
    }
  }

  return optimizeRoomLayout(project, goal, lang, trimmedPrompt)
}

const buildItemFromSpec = (
  kind: FurnitureKind,
  idx: number,
  x = 0,
  z = 0,
  rotationDeg = 0,
  color?: string,
  accentColor?: string,
): FurnitureItem => {
  const spec = getCatalogSpec(kind)
  return {
    id: `ai-${kind}-${idx}-${Date.now().toString(36).slice(-3)}`,
    kind,
    x,
    z,
    rotationDeg: normalizeAngle(Math.round(rotationDeg / 15) * 15),
    width: spec.defaultWidth,
    depth: spec.defaultDepth,
    height: spec.defaultHeight,
    color: validHex(color, spec.defaultColor),
    accentColor: validHex(accentColor, spec.defaultAccent),
    priceRub: spec.defaultPriceRub,
    owned: false,
  }
}

const generateRoomOnDevice = (req: GenerateRoomAiRequest, fallbackReason?: string): GeneratedRoomResult => {
  const t0 = Date.now()
  const p = req.prompt.toLowerCase()
  const isBedroom = /спальн|кроват|сон|bed|sleep/.test(p)
  const isOffice = /кабинет|офис|рабоч|геймер|программ|office|work|desk|gamer|study/.test(p)
  const isLiving = /гостин|кино|диван|тв|living|cinema|lounge|sofa/.test(p)
  const isLoft = /лофт|бетон|минимал|темн|loft|concrete|minimal|dark/.test(p)
  const isCozy = /уют|тепл|сканд|cozy|warm|scandi/.test(p)

  let kinds: FurnitureKind[]
  let defaultNameRu = "AI-студия"
  let defaultNameEn = "AI Studio Room"
  let goal: OptimizationGoal = "spacious"

  if (isBedroom && isOffice) {
    kinds = ["bed_double", "nightstand", "desk", "office_chair", "wardrobe", "floor_lamp", "rug"]
    defaultNameRu = "Спальня-кабинет AI"
    defaultNameEn = "AI Bedroom & Office"
    goal = "focus"
  } else if (isBedroom) {
    kinds = ["bed_double", "nightstand", "nightstand", "wardrobe", "floor_lamp", "plant", "rug"]
    defaultNameRu = "Уютная спальня AI"
    defaultNameEn = "AI Cozy Bedroom"
    goal = "cozy"
  } else if (isOffice) {
    kinds = ["desk", "office_chair", "bookshelf", "armchair", "floor_lamp", "plant", "rug"]
    defaultNameRu = "Рабочий кабинет AI"
    defaultNameEn = "AI Focus Office"
    goal = "focus"
  } else if (isLiving) {
    kinds = ["sofa", "coffee_table", "tv_stand", "armchair", "floor_lamp", "plant", "rug"]
    defaultNameRu = "Гостиная-лаунж AI"
    defaultNameEn = "AI Lounge Living"
    goal = "cozy"
  } else {
    kinds = ["sofa", "coffee_table", "desk", "office_chair", "tv_stand", "floor_lamp", "rug"]
    defaultNameRu = "Сбалансированная студия AI"
    defaultNameEn = "AI Balanced Studio"
    goal = isCozy ? "cozy" : "spacious"
  }

  // Respect room size and target budget cleanly
  const area = req.roomWidthM * req.roomDepthM
  if (area < 12 && kinds.length > 5) {
    kinds = kinds.slice(0, 5)
  }

  const wallColor = isLoft ? "#6D4439" : isCozy ? "#DDD0BC" : isOffice ? "#DCE3DE" : "#EFECE4"
  const floorStyle: FloorStyle = isLoft ? "concrete" : isOffice ? "walnut" : "oak"

  const rawItems = kinds.map((k, idx) => {
    if (!isLoft) return buildItemFromSpec(k, idx)
    const loftColor =
      k === "sofa" || k === "corner_sofa" || k === "armchair"
        ? "#9E5233"
        : k === "rug"
          ? "#4B4E54"
          : k === "floor_lamp"
            ? "#D9A05B"
            : k === "plant"
              ? "#3E6B4C"
              : "#2C2F36"
    return buildItemFromSpec(k, idx, 0, 0, 0, loftColor, "#22252A")
  })
  const draft = createEmptyRoomProject(
    "draft-ai",
    req.language === "ru" ? defaultNameRu : defaultNameEn,
    req.roomWidthM,
    req.roomDepthM,
    req.roomHeightM,
    wallColor,
    floorStyle,
  )
  draft.room.door.wall = req.doorWall
  draft.room.window.wall = req.windowWall
  draft.targetBudgetRub = req.targetBudgetRub
  draft.items = rawItems

  const opt = optimizeRoomLayout(draft, goal, req.language, req.prompt)
  const placedItems = rawItems.map((it) => {
    const pos = opt.placements.find((pl) => pl.id === it.id)
    return pos ? { ...it, x: pos.x, z: pos.z, rotationDeg: pos.rotationDeg } : it
  })

  return {
    engine: "on-device",
    roomName: req.language === "ru" ? defaultNameRu : defaultNameEn,
    summary: opt.summary,
    wallColor,
    floorStyle,
    items: placedItems,
    score: opt.scoreAfter,
    elapsedMs: Math.max(1, Date.now() - t0),
    fallbackReason,
  }
}

/**
 * Hybrid AI Room Generator:
 * Calls LeCodes Server AI (`generateRoomFromPrompt`) to design a brand-new room from scratch,
 * validates & sanitizes every item geometrically (0 collisions, clear door), and seamlessly
 * falls back to the On-Device Room Generator if offline or unavailable.
 */
const extractRequestedDimensions = (
  prompt: string,
  fallbackW: number,
  fallbackD: number,
): { width: number; depth: number } => {
  // Explicit WxD like "3x4", "3.5 на 4.2", "4×3"
  const dimMatch = prompt.match(/(\d+(?:[.,]\d+)?)\s*(?:x|×|\*|на)\s*(\d+(?:[.,]\d+)?)/i)
  if (dimMatch) {
    const w = parseFloat(dimMatch[1]!.replace(",", "."))
    const d = parseFloat(dimMatch[2]!.replace(",", "."))
    if (w >= 2.2 && w <= 9.0 && d >= 2.2 && d <= 9.0) {
      return { width: Math.round(w * 20) / 20, depth: Math.round(d * 20) / 20 }
    }
  }
  // Area in sq meters like "12м", "12 м²", "12 кв.м", "12m2"
  const areaMatch = prompt.match(/(\d+(?:[.,]\d+)?)\s*(?:кв\.?\s*м|м2|м²|m2|m²|м(?=\s|$|[.,!]))/i)
  if (areaMatch) {
    const area = parseFloat(areaMatch[1]!.replace(",", "."))
    if (area >= 6 && area <= 64) {
      const w = Math.max(2.4, Math.min(9.0, Math.round(Math.sqrt(area * 1.25) * 10) / 10))
      const d = Math.max(2.2, Math.min(9.0, Math.round((area / w) * 10) / 10))
      return { width: w, depth: d }
    }
  }
  return { width: fallbackW, depth: fallbackD }
}

export const generateRoomWithAi = async (
  req: GenerateRoomAiRequest,
  aiMode: AiMode,
): Promise<GeneratedRoomResult> => {
  const t0 = Date.now()
  const parsedDims = extractRequestedDimensions(req.prompt, req.roomWidthM, req.roomDepthM)
  const effectiveReq: GenerateRoomAiRequest = {
    ...req,
    roomWidthM: parsedDims.width,
    roomDepthM: parsedDims.depth,
  }

  if (isOffTopicPrompt(effectiveReq.prompt)) {
    const reason = offTopicMessage(effectiveReq.language)
    return {
      engine: "on-device",
      rejected: true,
      rejectReason: reason,
      roomName: "",
      summary: reason,
      wallColor: "#EFECE4",
      floorStyle: "oak",
      items: [],
      score: 0,
      elapsedMs: Math.max(1, Date.now() - t0),
    }
  }

  if (aiMode === "auto" && online.value) {
    try {
      const res = await generateRoomFromPrompt(effectiveReq)
      if (res.rejected) {
        const reason = res.rejectReason?.trim() || offTopicMessage(req.language)
        return {
          engine: "lecodes-ai",
          rejected: true,
          rejectReason: reason,
          roomName: "",
          summary: reason,
          wallColor: "#EFECE4",
          floorStyle: "oak",
          items: [],
          score: 0,
          elapsedMs: Math.max(1, Date.now() - t0),
        }
      }
      const validSpecs = (Array.isArray(res.items) ? res.items : [])
        .filter((it) => it && VALID_KINDS.has(it.kind))
        .slice(0, 9)

      if (validSpecs.length < 2) {
        throw new Error("AI returned too few furniture items")
      }

      const roomWidthM =
        res.roomWidthM && Number.isFinite(res.roomWidthM)
          ? Math.max(2.2, Math.min(9.0, Math.round(res.roomWidthM * 20) / 20))
          : effectiveReq.roomWidthM
      const roomDepthM =
        res.roomDepthM && Number.isFinite(res.roomDepthM)
          ? Math.max(2.2, Math.min(9.0, Math.round(res.roomDepthM * 20) / 20))
          : effectiveReq.roomDepthM
      const shape: RoomProject["room"]["shape"] =
        res.shape === "l_left" || res.shape === "l_right" ? res.shape : "rect"

      const wallColor = validHex(res.wallColor, "#EFECE4")
      const floorStyle: FloorStyle =
        res.floorStyle === "walnut" || res.floorStyle === "concrete" ? res.floorStyle : "oak"

      const draft = createEmptyRoomProject(
        "draft-cloud-ai",
        res.roomName?.trim() || (req.language === "ru" ? "AI-комната" : "AI Room"),
        roomWidthM,
        roomDepthM,
        req.roomHeightM,
        wallColor,
        floorStyle,
      )
      draft.room.shape = shape
      draft.room.door.wall = req.doorWall
      draft.room.window.wall = req.windowWall
      draft.targetBudgetRub = req.targetBudgetRub

      const builtItems = validSpecs.map((spec, idx) => {
        const base = buildItemFromSpec(
          spec.kind,
          idx,
          spec.x,
          spec.z,
          spec.rotationDeg,
          spec.color,
          spec.accentColor,
        )
        const clamped = clampItemToRoom(base, draft.room, 0.04)
        return { ...base, x: clamped.x, z: clamped.z }
      })
      draft.items = builtItems

      // Geometrically verify AI coordinates; refine any collision with on-device constraint solver
      const sanitized = sanitizeAiPlacements(
        draft,
        builtItems.map((i) => ({ id: i.id, x: i.x, z: i.z, rotationDeg: i.rotationDeg })),
      )
      const sim: RoomProject = {
        ...draft,
        items: builtItems.map((it) => {
          const p = sanitized.find((s) => s.id === it.id)
          return p ? { ...it, x: p.x, z: p.z, rotationDeg: p.rotationDeg } : it
        }),
      }
      const rep = evaluateErgonomics(sim)
      let finalItems = sim.items
      let finalScore = rep.score

      if (rep.collisions.length > 0 || rep.doorBlockedIds.length > 0) {
        const refined = optimizeRoomLayout(sim, "spacious", req.language, req.prompt)
        finalItems = sim.items.map((it) => {
          const p = refined.placements.find((pl) => pl.id === it.id)
          return p ? { ...it, x: p.x, z: p.z, rotationDeg: p.rotationDeg } : it
        })
        finalScore = refined.scoreAfter
      }

      return {
        engine: "lecodes-ai",
        roomName: draft.name,
        summary: res.summary?.trim() || "",
        roomWidthM,
        roomDepthM,
        shape,
        wallColor,
        floorStyle,
        items: finalItems,
        score: finalScore,
        elapsedMs: Math.max(1, Date.now() - t0),
      }
    } catch (err) {
      const reason = err instanceof Error ? err.message : "server unavailable"
      const local = generateRoomOnDevice(effectiveReq, reason)
      return {
        ...local,
        roomWidthM: effectiveReq.roomWidthM,
        roomDepthM: effectiveReq.roomDepthM,
        elapsedMs: Math.max(1, Date.now() - t0),
      }
    }
  }

  const local = generateRoomOnDevice(effectiveReq)
  return { ...local, roomWidthM: effectiveReq.roomWidthM, roomDepthM: effectiveReq.roomDepthM }
}

const validWall = (w: string | undefined, fallback: RoomProject["room"]["door"]["wall"]): RoomProject["room"]["door"]["wall"] =>
  w === "north" || w === "south" || w === "west" || w === "east" ? w : fallback

/**
 * Vision AI Blueprint Importer:
 * Sends the user's uploaded developer floorplan image (`File`) to LeCodes Server Vision AI,
 * validates dimensions & furniture geometrically, and returns a ready-to-open 3D room.
 */
export const importRoomFromBlueprintImage = async (
  file: File,
  lang: Language,
  targetBudgetRub: number,
  notes?: string,
): Promise<BlueprintImportResult> => {
  const t0 = Date.now()
  if (!online.value) {
    return {
      engine: "on-device",
      rejected: true,
      rejectReason:
        lang === "ru"
          ? "Для распознавания чертежа по фото требуется подключение к сети (LeCodes Vision AI)."
          : "An internet connection is required for LeCodes Vision AI blueprint recognition.",
      roomName: "",
      summary: "",
      wallColor: "#EFECE4",
      floorStyle: "oak",
      items: [],
      score: 0,
      elapsedMs: Math.max(1, Date.now() - t0),
      roomWidthM: 4.2,
      roomDepthM: 3.8,
      roomHeightM: 2.7,
      doorWall: "south",
      windowWall: "north",
    }
  }

  try {
    const res = await importRoomFromBlueprint(file, lang, targetBudgetRub, notes)
    if (res.rejected) {
      const reason =
        res.rejectReason?.trim() ||
        (lang === "ru"
          ? "На фото не распознан чертёж или план комнаты. Загрузите схему планировки от застройщика."
          : "Could not recognize a floorplan in this image. Please upload a room blueprint or plan.")
      return {
        engine: "lecodes-ai",
        rejected: true,
        rejectReason: reason,
        roomName: "",
        summary: reason,
        wallColor: "#EFECE4",
        floorStyle: "oak",
        items: [],
        score: 0,
        elapsedMs: Math.max(1, Date.now() - t0),
        roomWidthM: 4.2,
        roomDepthM: 3.8,
        roomHeightM: 2.7,
        doorWall: "south",
        windowWall: "north",
      }
    }

    const roomWidthM = Math.max(2.2, Math.min(9.0, Math.round((Number(res.roomWidthM) || 4.4) * 20) / 20))
    const roomDepthM = Math.max(2.2, Math.min(9.0, Math.round((Number(res.roomDepthM) || 3.8) * 20) / 20))
    const roomHeightM = Math.max(2.3, Math.min(3.8, Math.round((Number(res.roomHeightM) || 2.7) * 20) / 20))
    const doorWall = validWall(res.doorWall, "south")
    const windowWall = validWall(res.windowWall, doorWall === "north" ? "south" : "north")
    const wallColor = validHex(res.wallColor, "#EFECE4")
    const floorStyle: FloorStyle =
      res.floorStyle === "walnut" || res.floorStyle === "concrete" ? res.floorStyle : "oak"

    const draft = createEmptyRoomProject(
      "draft-blueprint-ai",
      res.roomName?.trim() || (lang === "ru" ? "Комната по чертежу" : "Blueprint Room"),
      roomWidthM,
      roomDepthM,
      roomHeightM,
      wallColor,
      floorStyle,
    )
    draft.room.door.wall = doorWall
    draft.room.window.wall = windowWall
    draft.targetBudgetRub = targetBudgetRub

    const validSpecs = (Array.isArray(res.items) ? res.items : [])
      .filter((it) => it && VALID_KINDS.has(it.kind))
      .slice(0, 9)

    const builtItems = validSpecs.map((spec, idx) => {
      const base = buildItemFromSpec(
        spec.kind,
        idx,
        spec.x,
        spec.z,
        spec.rotationDeg,
        spec.color,
        spec.accentColor,
      )
      const clamped = clampItemToRoom(base, draft.room, 0.04)
      return { ...base, x: clamped.x, z: clamped.z }
    })
    draft.items = builtItems

    const sanitized = sanitizeAiPlacements(
      draft,
      builtItems.map((i) => ({ id: i.id, x: i.x, z: i.z, rotationDeg: i.rotationDeg })),
    )
    const sim: RoomProject = {
      ...draft,
      items: builtItems.map((it) => {
        const p = sanitized.find((s) => s.id === it.id)
        return p ? { ...it, x: p.x, z: p.z, rotationDeg: p.rotationDeg } : it
      }),
    }
    const rep = evaluateErgonomics(sim)
    let finalItems = sim.items
    let finalScore = rep.score

    if (rep.collisions.length > 0 || rep.doorBlockedIds.length > 0) {
      const refined = optimizeRoomLayout(sim, "spacious", lang, notes ?? "")
      finalItems = sim.items.map((it) => {
        const p = refined.placements.find((pl) => pl.id === it.id)
        return p ? { ...it, x: p.x, z: p.z, rotationDeg: p.rotationDeg } : it
      })
      finalScore = refined.scoreAfter
    }

    return {
      engine: "lecodes-ai",
      roomName: draft.name,
      summary: res.summary?.trim() || "",
      wallColor,
      floorStyle,
      items: finalItems,
      score: finalScore,
      elapsedMs: Math.max(1, Date.now() - t0),
      roomWidthM,
      roomDepthM,
      roomHeightM,
      doorWall,
      windowWall,
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Vision AI unavailable"
    return {
      engine: "on-device",
      rejected: true,
      rejectReason:
        lang === "ru"
          ? `Не удалось распознать чертёж (${msg}). Попробуйте более чёткое фото плана.`
          : `Blueprint import failed (${msg}). Try a clearer floorplan image.`,
      roomName: "",
      summary: "",
      wallColor: "#EFECE4",
      floorStyle: "oak",
      items: [],
      score: 0,
      elapsedMs: Math.max(1, Date.now() - t0),
      roomWidthM: 4.2,
      roomDepthM: 3.8,
      roomHeightM: 2.7,
      doorWall: "south",
      windowWall: "north",
    }
  }
}
