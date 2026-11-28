import type { FloorStyle, Language, OptimizationGoal, ProposedPlacement } from "../domain/types"

export interface RoomAiRequest {
  language: Language
  goal: OptimizationGoal
  customPrompt?: string
  roomWidthM: number
  roomDepthM: number
  doorWall: "north" | "south" | "west" | "east"
  windowWall: "north" | "south" | "west" | "east"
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
