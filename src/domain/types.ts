export type Language = "ru" | "en"

export type ThemeMode = "light" | "dark"

export type CurrencyCode = "RUB" | "USD" | "EUR"

export type AiMode = "auto" | "offline"

export type WallSide = "north" | "south" | "west" | "east"

export type RoomShape = "rect" | "l_left" | "l_right"

export type FloorStyle = "oak" | "walnut" | "concrete"

export type TimeOfDay = "morning" | "noon" | "sunset" | "evening"

export type CameraMode = "orbit" | "top" | "walk"

export type ArSessionMode = "diorama" | "item" | "tape"

export type FurnitureCategory = "living" | "bedroom" | "dining" | "work" | "storage" | "decor"

export type FurnitureKind =
  | "sofa"
  | "corner_sofa"
  | "armchair"
  | "bean_bag"
  | "ottoman"
  | "coffee_table"
  | "side_table"
  | "console_table"
  | "tv_stand"
  | "rug"
  | "bed_double"
  | "bed_single"
  | "nightstand"
  | "dresser"
  | "wardrobe"
  | "dining_table"
  | "dining_chair"
  | "kitchen_island"
  | "kitchen_unit"
  | "fridge"
  | "bar_stool"
  | "washing_machine"
  | "desk"
  | "office_chair"
  | "bookshelf"
  | "floor_lamp"
  | "plant"
  | "mirror_floor"

export interface WallOpening {
  wall: WallSide
  /** Normalized position along the wall, 0.15..0.85 */
  offset: number
  /** Width in meters */
  width: number
}

export interface RoomSpec {
  /** Room width along X axis in meters (2.2..9.0) */
  width: number
  /** Room depth along Z axis in meters (2.2..9.0) */
  depth: number
  /** Ceiling height along Y axis in meters (2.3..3.8) */
  height: number
  /** Optional non-rectangular architectural L-shape corner cutout */
  shape?: RoomShape
  wallColor: string
  floorStyle: FloorStyle
  door: WallOpening
  window: WallOpening
}

export interface FurnitureItem {
  id: string
  kind: FurnitureKind
  /** Center X in meters (room center = 0) */
  x: number
  /** Center Z in meters (room center = 0) */
  z: number
  /** Rotation around +Y axis in degrees (0..359). Front faces +Z at 0 deg. */
  rotationDeg: number
  /** Dimensions in meters */
  width: number
  depth: number
  height: number
  color: string
  accentColor: string
  /** Base price in RUB */
  priceRub: number
  /** If true, item is already owned and excluded from purchase budget */
  owned: boolean
}

export interface RoomProject {
  id: string
  name: string
  templateKey?: "studio" | "office" | "bedroom" | "custom"
  updatedAt: number
  room: RoomSpec
  items: FurnitureItem[]
  targetBudgetRub: number
}

export interface CatalogItemSpec {
  kind: FurnitureKind
  category: FurnitureCategory
  icon: string
  defaultWidth: number
  defaultDepth: number
  defaultHeight: number
  minWidth: number
  maxWidth: number
  minDepth: number
  maxDepth: number
  defaultColor: string
  defaultAccent: string
  swatches: readonly string[]
  defaultPriceRub: number
  /** True for floor-flat items like rugs that do not collide with furniture above them */
  isFloorDecor: boolean
  /** True for items that emit warm indoor light in evening mode */
  emitsLight: boolean
  /** Preferred wall-back placement for auto-layout */
  wallHugger: boolean
}

export type ErgonomicsSeverity = "error" | "warning" | "good"

export type ErgonomicsIssueCode =
  | "collision"
  | "out_of_bounds"
  | "door_blocked"
  | "narrow_passage"
  | "crowded_floor"
  | "desk_far_from_window"
  | "layout_balanced"

export interface ErgonomicsIssue {
  id: string
  code: ErgonomicsIssueCode
  severity: ErgonomicsSeverity
  itemIds: string[]
  /** Optional measured metric in cm or % for localized copy */
  metricCm?: number
  metricPct?: number
}

export interface CollisionPair {
  a: string
  b: string
}

export interface NarrowPassagePair {
  a: string
  b: string
  gapCm: number
}

export interface ErgonomicsReport {
  score: number
  freeFloorPct: number
  roomAreaSqm: number
  furnitureAreaSqm: number
  collisions: CollisionPair[]
  outOfBoundsIds: string[]
  doorBlockedIds: string[]
  narrowPassages: NarrowPassagePair[]
  deskDaylightGood: boolean | null
  issues: ErgonomicsIssue[]
  errorItemIds: string[]
  warningItemIds: string[]
}

export type OptimizationGoal = "spacious" | "focus" | "cozy" | "budget"

export interface ProposedPlacement {
  id: string
  x: number
  z: number
  rotationDeg: number
}

export interface PaletteSuggestion {
  wallColor: string
  floorStyle: FloorStyle
  accentHex: string
}

export interface AiOptimizationResult {
  engine: "lecodes-ai" | "on-device"
  goal: OptimizationGoal
  summary: string
  tips: string[]
  scoreBefore: number
  scoreAfter: number
  placements: ProposedPlacement[]
  /** When optimizing an empty room, AI generates a full curated furniture set ready to apply */
  generatedItems?: FurnitureItem[]
  palette?: PaletteSuggestion
  fallbackReason?: string
  movedCount?: number
  elapsedMs?: number
  customPrompt?: string
  rejected?: boolean
  rejectReason?: string
}

export interface AppSettings {
  language: Language
  themeMode: ThemeMode
  currency: CurrencyCode
  snapCm: 0 | 5 | 10
  aiMode: AiMode
}

export interface BudgetLine {
  itemId: string
  kind: FurnitureKind
  widthCm: number
  depthCm: number
  priceRub: number
  owned: boolean
  effectiveRub: number
}

export interface BudgetSummary {
  totalRub: number
  ownedCount: number
  buyCount: number
  targetRub: number
  remainingRub: number
  overBudget: boolean
  lines: BudgetLine[]
}
