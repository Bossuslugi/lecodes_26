import type { FloorStyle, FurnitureKind, Language, OptimizationGoal, ProposedPlacement, WallSide } from "../domain/types"

export interface RoomAiRequest {
  language: Language
  goal: OptimizationGoal
  customPrompt?: string
  roomWidthM: number
  roomDepthM: number
  doorWall: WallSide
  windowWall: WallSide
  items: {
    id: string
    kind: string
    width: number
    depth: number
    x: number
    z: number
    rotationDeg: number
  }[]
}

export interface RoomAiServerResponse {
  summary: string
  tips: string[]
  wallColor: string
  floorStyle: FloorStyle
  accentHex: string
  placements: ProposedPlacement[]
}

export interface GenerateRoomAiRequest {
  language: Language
  prompt: string
  roomWidthM: number
  roomDepthM: number
  roomHeightM: number
  doorWall: WallSide
  windowWall: WallSide
  targetBudgetRub: number
}

export interface GeneratedFurnitureItemSpec {
  kind: FurnitureKind
  x: number
  z: number
  rotationDeg: number
  color?: string
}

export interface GenerateRoomAiServerResponse {
  roomName: string
  summary: string
  wallColor: string
  floorStyle: FloorStyle
  items: GeneratedFurnitureItemSpec[]
}

/**
 * LeCodes Server AI endpoint (`*.server.ts`).
 * Uses LeCodes built-in typed `ai.send<T>()` to critique and optimize the room's layout
 * strictly respecting room boundaries, door clearance, and natural window daylight.
 */
export async function analyzeAndOptimizeRoom(req: RoomAiRequest): Promise<RoomAiServerResponse> {
  const langPrompt = req.language === "ru" ? "Respond strictly in natural concise Russian." : "Respond strictly in concise English."
  const hw = +(req.roomWidthM * 0.5).toFixed(2)
  const hd = +(req.roomDepthM * 0.5).toFixed(2)

  const system = [
    "You are a senior architectural interior ergonomist.",
    "Room center is (0, 0). X goes from -width/2 to +width/2. Z goes from -depth/2 to +depth/2.",
    "North wall is z = -depth/2, South is z = +depth/2, West is x = -width/2, East is x = +width/2.",
    "Keep every furniture item completely inside walls, avoid overlaps (except rugs under furniture), keep at least 0.85m clear inside the door wall opening, and maintain >= 0.65m walkways.",
    "Return valid hex colors for wallColor and accentHex, and floorStyle one of 'oak' | 'walnut' | 'concrete'.",
    "Include every input item id in placements with clean x, z (meters) and rotationDeg (multiples of 45).",
    "If customPrompt is provided, prioritize the user's explicit wishes (e.g. desk by window, sofa facing TV, open center for yoga) while keeping zero overlaps and a clear door swing, and explicitly explain in summary how you fulfilled their request.",
    langPrompt,
  ].join(" ")

  const userPrompt = JSON.stringify({
    goal: req.goal,
    customPrompt: req.customPrompt?.trim() || undefined,
    bounds: { minX: -hw, maxX: hw, minZ: -hd, maxZ: hd },
    doorWall: req.doorWall,
    windowWall: req.windowWall,
    items: req.items,
  })

  const reply = await ai.send<RoomAiServerResponse>({
    system,
    text: userPrompt,
    maxTokens: 1200,
  })

  return reply.data
}

/**
 * LeCodes Server AI endpoint (`*.server.ts`): generates a complete new room from scratch
 * (name, wall/floor palette, curated furniture list from catalog, and ergonomic 3D layout)
 * based on user dimensions, budget, openings, and natural-language prompt.
 */
export async function generateRoomFromPrompt(
  req: GenerateRoomAiRequest,
): Promise<GenerateRoomAiServerResponse> {
  const langPrompt =
    req.language === "ru"
      ? "Write roomName (2-4 words) and summary (1-2 concise sentences) strictly in natural Russian."
      : "Write roomName (2-4 words) and summary (1-2 concise sentences) strictly in concise English."
  const hw = +(req.roomWidthM * 0.5).toFixed(2)
  const hd = +(req.roomDepthM * 0.5).toFixed(2)

  const system = [
    "You are a senior architectural interior designer generating a brand-new furnished 3D room from a client's brief and room dimensions.",
    "Room center is (0, 0). X goes from -width/2 to +width/2. Z goes from -depth/2 to +depth/2.",
    "North wall is z = -depth/2, South is z = +depth/2, West is x = -width/2, East is x = +width/2.",
    "Choose 4 to 8 furniture items strictly from these allowed kinds: sofa, corner_sofa, armchair, coffee_table, tv_stand, rug, bed_double, nightstand, wardrobe, desk, office_chair, bookshelf, floor_lamp, plant.",
    "Include 1 'floor_lamp' whenever budget allows so Evening lighting looks warm and atmospheric.",
    "Keep every item completely inside the walls with zero overlaps (rugs can sit under coffee_table/sofa/bed), keep at least 0.85m clear inside the doorWall opening, place desks near windowWall when possible, and respect targetBudgetRub.",
    "wallColor must be one of: #EFECE4, #E7E2D6, #E4EAE6, #E5E8EE, #EDE2DC, #D7DBE0. floorStyle must be 'oak' | 'walnut' | 'concrete'.",
    "rotationDeg must be a multiple of 45 (0 faces +Z, 90 faces +X, 180 faces -Z, 270 faces -X). Optional item color must be a tasteful hex color.",
    langPrompt,
  ].join(" ")

  const userPrompt = JSON.stringify({
    prompt: req.prompt.trim() || "Modern ergonomic studio room",
    bounds: { widthM: req.roomWidthM, depthM: req.roomDepthM, minX: -hw, maxX: hw, minZ: -hd, maxZ: hd },
    doorWall: req.doorWall,
    windowWall: req.windowWall,
    targetBudgetRub: req.targetBudgetRub,
  })

  const reply = await ai.send<GenerateRoomAiServerResponse>({
    system,
    text: userPrompt,
    maxTokens: 1400,
  })

  return reply.data
}
