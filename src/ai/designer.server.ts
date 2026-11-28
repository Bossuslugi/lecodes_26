import type { FloorStyle, FurnitureKind, Language, OptimizationGoal, ProposedPlacement, RoomShape, WallSide } from "../domain/types"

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
  rejected?: boolean
  rejectReason?: string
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
  accentColor?: string
}

export interface GenerateRoomAiServerResponse {
  rejected?: boolean
  rejectReason?: string
  roomName: string
  summary: string
  roomWidthM?: number
  roomDepthM?: number
  shape?: RoomShape
  wallColor: string
  floorStyle: FloorStyle
  items: GeneratedFurnitureItemSpec[]
}

export interface BlueprintAiServerResponse {
  rejected?: boolean
  rejectReason?: string
  roomName: string
  summary: string
  roomWidthM: number
  roomDepthM: number
  roomHeightM: number
  shape?: RoomShape
  doorWall: WallSide
  windowWall: WallSide
  wallColor: string
  floorStyle: FloorStyle
  items: GeneratedFurnitureItemSpec[]
}

const ALL_28_KINDS =
  "sofa, corner_sofa, armchair, bean_bag, ottoman, coffee_table, side_table, console_table, tv_stand, rug, bed_double, bed_single, nightstand, dresser, wardrobe, dining_table, dining_chair, kitchen_island, kitchen_unit, fridge, bar_stool, washing_machine, desk, office_chair, bookshelf, floor_lamp, plant, mirror_floor"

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
    "Keep every furniture item completely inside walls with at least 0.08m gap between solid items (except rugs under furniture), keep at least 0.85m clear inside the door wall opening, and maintain >= 0.65m walkways.",
    "Propose a genuinely refreshed, improved arrangement: actively move and rotate key furniture pieces to new valid coordinates matching the goal and customPrompt rather than echoing the exact input positions.",
    "Return valid hex colors for wallColor and accentHex matching the requested style (e.g. loft brick #8C4A3A + concrete floor for loft, warm alabaster #EFECE4 + oak for scandi, dark graphite #2A2F3A for modern dark), and floorStyle one of 'oak' | 'walnut' | 'concrete'.",
    "Include every input item id in placements with clean x, z (meters) and rotationDeg (multiples of 45).",
    "If customPrompt is provided, FIRST check whether it relates to interior design, room layout, furniture, lighting, or style. If it is clearly off-topic (e.g. programming code, algorithms like quicksort, math homework, recipes, unrelated chat), set rejected: true, explain politely in rejectReason that Planiro 3D only helps with room design & ergonomics, and return placements: []. Otherwise set rejected: false, prioritize the user's explicit wishes while keeping zero overlaps and a clear door swing, and explain in summary how you fulfilled their request.",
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
    "FIRST validate the user's prompt: if it is NOT about interior design, room layout, apartment planning, furniture, or room style (for example: writing code/algorithms like quicksort, math problems, recipes, essays, politics, or gibberish), set rejected: true, write a polite explanation in rejectReason saying Planiro 3D only designs rooms and interiors, and return items: []. Otherwise set rejected: false.",
    "If the prompt explicitly mentions an area or dimensions (e.g. '12м', '12 м²', '3x4', '20 кв.м'), set roomWidthM and roomDepthM to match that area (e.g. 12m² -> 4.0 x 3.0m) and place all items inside THOSE bounds! If the prompt mentions an L-shaped room ('Г-образная', 'L-shape'), set shape: 'l_left' or 'l_right', else 'rect'.",
    `Choose 4 to 9 furniture items strictly from these 28 allowed kinds: ${ALL_28_KINDS}.`,
    "Include 1 'floor_lamp' whenever budget allows so Evening lighting looks warm and atmospheric.",
    "Keep every item completely inside the walls with zero overlaps (rugs can sit under coffee_table/sofa/bed), keep at least 0.85m clear inside the doorWall opening, place desks near windowWall when possible, and respect targetBudgetRub.",
    "Make the requested interior style IMMEDIATELY recognizable through wallColor (any tasteful hex #RRGGBB!), floorStyle ('oak' | 'walnut' | 'concrete'), and furniture color/accentColor:",
    "- Loft / Industrial: raw brick terracotta (#8C4A3A) or industrial charcoal concrete (#4A4F57) walls, 'concrete' floor, cognac leather sofa (#9E5233), matte black/charcoal shelving & tables (#2B2E34), warm amber lamp (#D9A05B).",
    "- Scandi / Minimal: warm alabaster (#EFECE4) walls, 'oak' floor, muted sage/sand textiles (#7A8B82, #CFC6B8).",
    "- Dark Modern / Gamer / Cyberpunk: deep graphite/midnight (#242A36) walls, 'concrete' or 'walnut' floor, dark charcoal furniture (#2D313B) with vivid accents (#7C5CFF, #E05A47, #2EC4B6).",
    "- Cozy / Japandi: warm clay/sand (#DDD0BC) walls, 'walnut' or 'oak' floor, warm terracotta/olive tones.",
    "- Classic / Luxury: deep emerald (#2E4740) or warm taupe (#C9BEB0) walls, 'walnut' floor, cream/velvet/brass tones.",
    "rotationDeg must be a multiple of 45 (0 faces +Z, 90 faces +X, 180 faces -Z, 270 faces -X). Always provide explicit hex color and accentColor for every item matching the requested style.",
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

/**
 * LeCodes Multimodal Vision AI endpoint (`*.server.ts`):
 * Reads an uploaded developer floorplan / architectural blueprint photo (`File`),
 * extracts room dimensions, door & window walls, and builds a matching 3D furnished model.
 */
export async function importRoomFromBlueprint(
  blueprint: File,
  language: Language,
  targetBudgetRub: number,
  notes?: string,
): Promise<BlueprintAiServerResponse> {
  const langPrompt =
    language === "ru"
      ? "Write roomName (2-4 words), summary (1-2 sentences describing what was recognized on the blueprint), and rejectReason strictly in natural Russian."
      : "Write roomName (2-4 words), summary (1-2 sentences describing what was recognized on the blueprint), and rejectReason strictly in concise English."

  const system = [
    "You are a senior architectural vision engineer converting a developer floorplan / room blueprint image into a parametric 3D room model.",
    "FIRST verify the uploaded image is actually a floorplan, room blueprint, apartment layout, or room sketch. If the image is clearly NOT a room plan/blueprint (e.g. a selfie, meme, cat, code screenshot, random photo), set rejected: true, explain politely in rejectReason that a floorplan/blueprint image is required, and return items: []. Otherwise set rejected: false.",
    "Read room dimensions in meters from any visible numbers/proportions (clamp roomWidthM and roomDepthM to 2.2..9.0, roomHeightM to 2.5..3.4; if multiple rooms appear, model the primary/largest living room or studio room).",
    "Identify doorWall and windowWall ('north' | 'south' | 'west' | 'east', where top of image = north, bottom = south, left = west, right = east).",
    "Room center is (0, 0). X goes from -roomWidthM/2 to +roomWidthM/2, Z goes from -roomDepthM/2 to +roomDepthM/2.",
    `Reconstruct visible furniture on the plan (or furnish cleanly if the blueprint is empty) using 4 to 9 items strictly from these 28 allowed kinds: ${ALL_28_KINDS}.`,
    "Include 1 'floor_lamp' when appropriate, ensure zero overlaps (except rugs under sofa/table/bed), keep 0.85m clear inside doorWall, and set tasteful hex wallColor, floorStyle ('oak'|'walnut'|'concrete'), and item color/accentColor.",
    langPrompt,
  ].join(" ")

  const userText = JSON.stringify({
    targetBudgetRub,
    notes: notes?.trim() || undefined,
    instruction: "Analyze this floorplan image and generate the matching 3D room JSON.",
  })

  const reply = await ai.send<BlueprintAiServerResponse>({
    system,
    text: userText,
    images: [blueprint],
    maxTokens: 1600,
  })

  return reply.data
}
