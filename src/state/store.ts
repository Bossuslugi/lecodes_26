import { calculateBudget } from "../domain/budget"
import { getCatalogSpec } from "../domain/catalog"
import { evaluateErgonomics } from "../domain/ergonomics"
import { clampItemToRoom, findFreeSpotForNewItem, normalizeAngle } from "../domain/geometry"
import { createEmptyRoomProject, createPresetProjects } from "../domain/presets"
import type {
  AppSettings,
  BudgetSummary,
  ErgonomicsReport,
  FurnitureItem,
  FurnitureKind,
  PaletteSuggestion,
  ProposedPlacement,
  RoomProject,
  RoomSpec,
} from "../domain/types"
import { setLanguage } from "../i18n"
import { applyThemeMode } from "../theme/tokens"

const STORAGE_KEY = "planiro_3d_state_v1"
const MAX_HISTORY = 30

interface PersistedState {
  version: 1
  projects: RoomProject[]
  activeProjectId: string
  settings: AppSettings
}

const DEFAULT_SETTINGS: AppSettings = {
  language: "ru",
  themeMode: "light",
  currency: "RUB",
  snapCm: 10,
  aiMode: "auto",
}

const cloneProjects = (list: readonly RoomProject[]): RoomProject[] =>
  list.map((p) => ({
    ...p,
    room: {
      ...p.room,
      door: { ...p.room.door },
      window: { ...p.room.window },
    },
    items: p.items.map((it) => ({ ...it })),
  }))

const cloneProject = (p: RoomProject): RoomProject => cloneProjects([p])[0]!

const loadPersisted = (): PersistedState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedState>
      if (parsed && Array.isArray(parsed.projects) && parsed.projects.length > 0) {
        const settings: AppSettings = {
          ...DEFAULT_SETTINGS,
          ...(parsed.settings ?? {}),
        }
        const activeId = parsed.projects.some((p) => p.id === parsed.activeProjectId)
          ? (parsed.activeProjectId as string)
          : parsed.projects[0]!.id
        return {
          version: 1,
          projects: parsed.projects,
          activeProjectId: activeId,
          settings,
        }
      }
    }
  } catch {
    // Corrupted storage or unavailable host -> fall back cleanly to curated presets
  }
  const presets = createPresetProjects("ru")
  return {
    version: 1,
    projects: presets,
    activeProjectId: presets[0]!.id,
    settings: { ...DEFAULT_SETTINGS },
  }
}

const initial = loadPersisted()

export const projectsSig = signal<RoomProject[]>(initial.projects)
export const activeProjectIdSig = signal<string>(initial.activeProjectId)
export const selectedItemIdSig = signal<string | null>(null)
export const settingsSig = signal<AppSettings>(initial.settings)

/** Incremented on every room/item mutation so 3D scenes & Canvas blueprints know when to sync. */
export const projectRevisionSig = signal<number>(1)

const undoStackSig = signal<RoomProject[]>([])
const redoStackSig = signal<RoomProject[]>([])

export const canUndoSig = computed(() => undoStackSig.value.length > 0)
export const canRedoSig = computed(() => redoStackSig.value.length > 0)

export const activeProjectSig = computed<RoomProject>(() => {
  const list = projectsSig.value
  return list.find((p) => p.id === activeProjectIdSig.value) ?? list[0]!
})

export const selectedItemSig = computed<FurnitureItem | null>(() => {
  const id = selectedItemIdSig.value
  if (!id) return null
  return activeProjectSig.value.items.find((i) => i.id === id) ?? null
})

export const ergonomicsReportSig = computed<ErgonomicsReport>(() =>
  evaluateErgonomics(activeProjectSig.value),
)

export const budgetSummarySig = computed<BudgetSummary>(() =>
  calculateBudget(activeProjectSig.value),
)

const persistNow = (): void => {
  try {
    const payload: PersistedState = {
      version: 1,
      projects: projectsSig.value,
      activeProjectId: activeProjectIdSig.value,
      settings: settingsSig.value,
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // Ignore storage quota errors
  }
}

export const initAppState = (): void => {
  const s = settingsSig.value
  setLanguage(s.language)
  applyThemeMode(s.themeMode)
}

const commitActiveProject = (nextProject: RoomProject, recordUndo = true): void => {
  const prev = activeProjectSig.value
  if (recordUndo) {
    const nextUndo = [...undoStackSig.value, cloneProject(prev)].slice(-MAX_HISTORY)
    undoStackSig.value = nextUndo
    redoStackSig.value = []
  }
  const updated: RoomProject = { ...nextProject, updatedAt: Date.now() }
  projectsSig.value = projectsSig.value.map((p) => (p.id === updated.id ? updated : p))
  projectRevisionSig.value = projectRevisionSig.value + 1
  persistNow()
}

export const selectProject = (projectId: string): void => {
  if (!projectsSig.value.some((p) => p.id === projectId)) return
  activeProjectIdSig.value = projectId
  selectedItemIdSig.value = null
  undoStackSig.value = []
  redoStackSig.value = []
  projectRevisionSig.value = projectRevisionSig.value + 1
  persistNow()
}

export const createRoomProject = (params: {
  name: string
  width: number
  depth: number
  height: number
  shape?: RoomSpec["shape"]
  wallColor: string
  floorStyle: RoomSpec["floorStyle"]
  doorWall: RoomSpec["door"]["wall"]
  doorOffset?: number
  windowWall: RoomSpec["window"]["wall"]
  windowOffset?: number
  targetBudgetRub: number
  items?: FurnitureItem[]
}): RoomProject => {
  const id = `room-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`
  const project = createEmptyRoomProject(
    id,
    params.name.trim() || "Planiro Room",
    params.width,
    params.depth,
    params.height,
    params.wallColor,
    params.floorStyle,
  )
  project.room.shape = params.shape ?? "rect"
  project.room.door.wall = params.doorWall
  if (params.doorOffset !== undefined) project.room.door.offset = params.doorOffset
  project.room.window.wall = params.windowWall
  if (params.windowOffset !== undefined) project.room.window.offset = params.windowOffset
  project.targetBudgetRub = Math.max(10000, Math.round(params.targetBudgetRub))
  if (params.items && params.items.length > 0) {
    project.items = params.items.map((it) => ({ ...it }))
  }

  projectsSig.value = [project, ...projectsSig.value]
  activeProjectIdSig.value = project.id
  selectedItemIdSig.value = null
  undoStackSig.value = []
  redoStackSig.value = []
  projectRevisionSig.value = projectRevisionSig.value + 1
  persistNow()
  return project
}

export const updateActiveRoomSpec = (params: {
  name?: string
  width?: number
  depth?: number
  height?: number
  shape?: RoomSpec["shape"]
  wallColor?: string
  floorStyle?: RoomSpec["floorStyle"]
  doorWall?: RoomSpec["door"]["wall"]
  doorOffset?: number
  windowWall?: RoomSpec["window"]["wall"]
  windowOffset?: number
  targetBudgetRub?: number
}): void => {
  const cur = cloneProject(activeProjectSig.value)
  if (params.name !== undefined && params.name.trim()) cur.name = params.name.trim()
  if (params.width !== undefined) cur.room.width = Math.max(2.2, Math.min(9.0, params.width))
  if (params.depth !== undefined) cur.room.depth = Math.max(2.2, Math.min(9.0, params.depth))
  if (params.height !== undefined) cur.room.height = Math.max(2.3, Math.min(3.8, params.height))
  if (params.shape !== undefined) cur.room.shape = params.shape
  if (params.wallColor !== undefined) cur.room.wallColor = params.wallColor
  if (params.floorStyle !== undefined) cur.room.floorStyle = params.floorStyle
  if (params.doorWall !== undefined) cur.room.door.wall = params.doorWall
  if (params.doorOffset !== undefined) cur.room.door.offset = Math.max(0.15, Math.min(0.85, params.doorOffset))
  if (params.windowWall !== undefined) cur.room.window.wall = params.windowWall
  if (params.windowOffset !== undefined) cur.room.window.offset = Math.max(0.15, Math.min(0.85, params.windowOffset))
  if (params.targetBudgetRub !== undefined) cur.targetBudgetRub = Math.max(10000, Math.round(params.targetBudgetRub))

  // Keep existing items inside new room bounds (and resolve any collision caused by L-cutout or shrink)
  const placed: FurnitureItem[] = []
  cur.items = cur.items.map((item) => {
    const pos = clampItemToRoom(item, cur.room, 0.03)
    let candidate: FurnitureItem = {
      ...item,
      x: Math.round(pos.x * 100) / 100,
      z: Math.round(pos.z * 100) / 100,
    }
    const isDecor = getCatalogSpec(item.kind).isFloorDecor
    if (!isDecor && placed.length > 0) {
      const collidesPrev = placed.some(
        (p) => !getCatalogSpec(p.kind).isFloorDecor && Math.hypot(p.x - candidate.x, p.z - candidate.z) < 0.45,
      )
      if (collidesPrev) {
        const spot = findFreeSpotForNewItem(cur.room, placed, candidate.width, candidate.depth, false)
        candidate = { ...candidate, x: spot.x, z: spot.z }
      }
    }
    placed.push(candidate)
    return candidate
  })
  commitActiveProject(cur, true)
}

export const duplicateProject = (projectId: string): void => {
  const src = projectsSig.value.find((p) => p.id === projectId)
  if (!src) return
  const copy = cloneProject(src)
  copy.id = `room-${Date.now().toString(36)}`
  copy.name = `${src.name} (2)`
  copy.templateKey = "custom"
  copy.updatedAt = Date.now()
  copy.items = copy.items.map((it, idx) => ({ ...it, id: `${copy.id}-i${idx}` }))
  projectsSig.value = [copy, ...projectsSig.value]
  selectProject(copy.id)
}

export const deleteProject = (projectId: string): boolean => {
  if (projectsSig.value.length <= 1) return false
  const remaining = projectsSig.value.filter((p) => p.id !== projectId)
  projectsSig.value = remaining
  if (activeProjectIdSig.value === projectId) {
    activeProjectIdSig.value = remaining[0]!.id
    selectedItemIdSig.value = null
    undoStackSig.value = []
    redoStackSig.value = []
  }
  projectRevisionSig.value = projectRevisionSig.value + 1
  persistNow()
  return true
}

export const addFurnitureToActiveRoom = (kind: FurnitureKind): FurnitureItem => {
  const cur = cloneProject(activeProjectSig.value)
  const spec = getCatalogSpec(kind)
  const spot = findFreeSpotForNewItem(cur.room, cur.items, spec.defaultWidth, spec.defaultDepth, spec.isFloorDecor)
  const item: FurnitureItem = {
    id: `it-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
    kind,
    x: spot.x,
    z: spot.z,
    rotationDeg: spot.rotationDeg,
    width: spec.defaultWidth,
    depth: spec.defaultDepth,
    height: spec.defaultHeight,
    color: spec.defaultColor,
    accentColor: spec.defaultAccent,
    priceRub: spec.defaultPriceRub,
    owned: false,
  }
  cur.items.push(item)
  commitActiveProject(cur, true)
  selectedItemIdSig.value = item.id
  return item
}

export const updateFurnitureItem = (
  itemId: string,
  patch: Partial<FurnitureItem>,
  recordUndo = true,
): void => {
  const cur = cloneProject(activeProjectSig.value)
  const idx = cur.items.findIndex((i) => i.id === itemId)
  if (idx < 0) return
  const next: FurnitureItem = {
    ...cur.items[idx]!,
    ...patch,
  }
  next.rotationDeg = normalizeAngle(next.rotationDeg)
  const clamped = clampItemToRoom(next, cur.room, 0.02)
  next.x = Math.round(clamped.x * 1000) / 1000
  next.z = Math.round(clamped.z * 1000) / 1000
  cur.items[idx] = next
  commitActiveProject(cur, recordUndo)
}

/** Snapshot current project to undo stack before a continuous drag gesture begins. */
export const beginUndoBatch = (): void => {
  const prev = activeProjectSig.value
  undoStackSig.value = [...undoStackSig.value, cloneProject(prev)].slice(-MAX_HISTORY)
  redoStackSig.value = []
}

export const duplicateFurnitureItem = (itemId: string): FurnitureItem | null => {
  const cur = cloneProject(activeProjectSig.value)
  const src = cur.items.find((i) => i.id === itemId)
  if (!src) return null
  const spec = getCatalogSpec(src.kind)
  const spot = findFreeSpotForNewItem(cur.room, cur.items, src.width, src.depth, spec.isFloorDecor)
  const copy: FurnitureItem = {
    ...src,
    id: `it-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`,
    x: spot.x,
    z: spot.z,
  }
  cur.items.push(copy)
  commitActiveProject(cur, true)
  selectedItemIdSig.value = copy.id
  return copy
}

export const deleteFurnitureItem = (itemId: string): void => {
  const cur = cloneProject(activeProjectSig.value)
  cur.items = cur.items.filter((i) => i.id !== itemId)
  if (selectedItemIdSig.value === itemId) selectedItemIdSig.value = null
  commitActiveProject(cur, true)
}

export const applyOptimizedPlacements = (
  placements: readonly ProposedPlacement[],
  palette?: PaletteSuggestion,
): void => {
  const cur = cloneProject(activeProjectSig.value)
  const map = new Map(placements.map((p) => [p.id, p]))
  cur.items = cur.items.map((item) => {
    const next = map.get(item.id)
    if (!next) return item
    const clamped = clampItemToRoom({ ...item, x: next.x, z: next.z, rotationDeg: next.rotationDeg }, cur.room, 0.02)
    return {
      ...item,
      x: Math.round(clamped.x * 100) / 100,
      z: Math.round(clamped.z * 100) / 100,
      rotationDeg: normalizeAngle(next.rotationDeg),
    }
  })
  if (palette) {
    cur.room.wallColor = palette.wallColor
    cur.room.floorStyle = palette.floorStyle
  }
  commitActiveProject(cur, true)
}

export const applyGeneratedItemsToActiveRoom = (
  items: readonly FurnitureItem[],
  palette?: PaletteSuggestion,
): void => {
  const cur = cloneProject(activeProjectSig.value)
  cur.items = items.map((item) => {
    const clamped = clampItemToRoom(item, cur.room, 0.02)
    return {
      ...item,
      x: Math.round(clamped.x * 100) / 100,
      z: Math.round(clamped.z * 100) / 100,
      rotationDeg: normalizeAngle(item.rotationDeg),
    }
  })
  if (palette) {
    cur.room.wallColor = palette.wallColor
    cur.room.floorStyle = palette.floorStyle
  }
  selectedItemIdSig.value = null
  commitActiveProject(cur, true)
}

export const applyPaletteSuggestion = (palette: PaletteSuggestion): void => {
  const cur = cloneProject(activeProjectSig.value)
  cur.room.wallColor = palette.wallColor
  cur.room.floorStyle = palette.floorStyle
  commitActiveProject(cur, true)
}

export const undoAction = (): boolean => {
  const stack = undoStackSig.value
  if (stack.length === 0) return false
  const prev = stack[stack.length - 1]!
  const cur = cloneProject(activeProjectSig.value)
  undoStackSig.value = stack.slice(0, -1)
  redoStackSig.value = [...redoStackSig.value, cur].slice(-MAX_HISTORY)
  projectsSig.value = projectsSig.value.map((p) => (p.id === prev.id ? prev : p))
  if (selectedItemIdSig.value && !prev.items.some((i) => i.id === selectedItemIdSig.value)) {
    selectedItemIdSig.value = null
  }
  projectRevisionSig.value = projectRevisionSig.value + 1
  persistNow()
  return true
}

export const redoAction = (): boolean => {
  const stack = redoStackSig.value
  if (stack.length === 0) return false
  const next = stack[stack.length - 1]!
  const cur = cloneProject(activeProjectSig.value)
  redoStackSig.value = stack.slice(0, -1)
  undoStackSig.value = [...undoStackSig.value, cur].slice(-MAX_HISTORY)
  projectsSig.value = projectsSig.value.map((p) => (p.id === next.id ? next : p))
  projectRevisionSig.value = projectRevisionSig.value + 1
  persistNow()
  return true
}

export const updateSettings = (patch: Partial<AppSettings>): void => {
  const next: AppSettings = { ...settingsSig.value, ...patch }
  settingsSig.value = next
  if (patch.language) setLanguage(patch.language)
  if (patch.themeMode) applyThemeMode(patch.themeMode)
  persistNow()
}

export const restoreDemoProjects = (): void => {
  const presets = createPresetProjects(settingsSig.value.language)
  const custom = projectsSig.value.filter((p) => p.templateKey === "custom")
  projectsSig.value = [...presets, ...custom]
  activeProjectIdSig.value = presets[0]!.id
  selectedItemIdSig.value = null
  undoStackSig.value = []
  redoStackSig.value = []
  projectRevisionSig.value = projectRevisionSig.value + 1
  persistNow()
}
