import { getCatalogSpec } from "./catalog"
import type { FurnitureItem, FurnitureKind, Language, RoomProject } from "./types"

const mkItem = (
  id: string,
  kind: FurnitureKind,
  x: number,
  z: number,
  rotationDeg = 0,
  overrides: Partial<FurnitureItem> = {},
): FurnitureItem => {
  const spec = getCatalogSpec(kind)
  return {
    id,
    kind,
    x,
    z,
    rotationDeg,
    width: spec.defaultWidth,
    depth: spec.defaultDepth,
    height: spec.defaultHeight,
    color: spec.defaultColor,
    accentColor: spec.defaultAccent,
    priceRub: spec.defaultPriceRub,
    owned: false,
    ...overrides,
  }
}

export const createPresetProjects = (lang: Language = "ru"): RoomProject[] => {
  const now = Date.now()
  return [
    {
      id: "preset-studio",
      name: lang === "ru" ? "Сканди-студия 18 м²" : "Scandi Studio 18 m²",
      templateKey: "studio",
      updatedAt: now,
      targetBudgetRub: 215000,
      room: {
        width: 4.5,
        depth: 4.0,
        height: 2.75,
        wallColor: "#EFECE4",
        floorStyle: "oak",
        window: { wall: "north", offset: 0.5, width: 1.8 },
        door: { wall: "south", offset: 0.22, width: 0.85 },
      },
      items: [
        mkItem("st-rug", "rug", -0.35, 0.05, 0, { width: 2.3, depth: 1.65 }),
        mkItem("st-sofa", "sofa", -1.68, -0.05, 90, { color: "#6B7C76" }),
        mkItem("st-coffee", "coffee_table", -0.45, -0.05, 90, { width: 1.0, depth: 0.56 }),
        mkItem("st-tv", "tv_stand", 1.94, -0.05, 270),
        mkItem("st-desk", "desk", 0.72, -1.56, 0, { width: 1.38, depth: 0.68 }),
        mkItem("st-chair", "office_chair", 0.72, -0.78, 180),
        mkItem("st-armchair", "armchair", 0.25, 1.38, 180, { color: "#C86D4B" }),
        mkItem("st-lamp", "floor_lamp", -1.85, -1.55, 0),
        mkItem("st-plant", "plant", 1.85, -1.58, 0),
      ],
    },
    {
      id: "preset-office",
      name: lang === "ru" ? "Кабинет разработчика 10.5 м²" : "Developer Office 10.5 m²",
      templateKey: "office",
      updatedAt: now - 60_000,
      targetBudgetRub: 120000,
      room: {
        width: 3.5,
        depth: 3.0,
        height: 2.7,
        wallColor: "#E4EAE6",
        floorStyle: "walnut",
        window: { wall: "north", offset: 0.52, width: 1.5 },
        door: { wall: "south", offset: 0.24, width: 0.8 },
      },
      items: [
        mkItem("of-rug", "rug", 0.15, 0.1, 0, { width: 1.85, depth: 1.35, color: "#D4CCBE" }),
        mkItem("of-desk", "desk", 0.05, -1.06, 0, { width: 1.58, depth: 0.72, color: "#7C5E44" }),
        mkItem("of-chair", "office_chair", 0.05, -0.26, 180),
        mkItem("of-shelf", "bookshelf", -1.48, -0.45, 90, { width: 1.0 }),
        mkItem("of-armchair", "armchair", 1.15, 0.88, 225, { color: "#527168" }),
        mkItem("of-lamp", "floor_lamp", 1.36, -1.12, 0),
        mkItem("of-plant", "plant", -1.36, -1.18, 0),
      ],
    },
    {
      id: "preset-bedroom",
      name: lang === "ru" ? "Уютная спальня 13.3 м²" : "Cozy Bedroom 13.3 m²",
      templateKey: "bedroom",
      updatedAt: now - 120_000,
      targetBudgetRub: 165000,
      room: {
        width: 3.8,
        depth: 3.5,
        height: 2.7,
        wallColor: "#EDE2DC",
        floorStyle: "oak",
        window: { wall: "east", offset: 0.5, width: 1.5 },
        door: { wall: "south", offset: 0.22, width: 0.82 },
      },
      items: [
        mkItem("bd-rug", "rug", -0.15, -0.2, 0, { width: 2.35, depth: 1.8, color: "#E0D6C6" }),
        mkItem("bd-bed", "bed_double", -0.15, -0.62, 0, { width: 1.68, depth: 2.08 }),
        mkItem("bd-ns1", "nightstand", -1.34, -1.42, 0),
        mkItem("bd-ns2", "nightstand", 1.04, -1.42, 0),
        mkItem("bd-wardrobe", "wardrobe", 0.75, 1.38, 180, { width: 1.55, depth: 0.58 }),
        mkItem("bd-lamp", "floor_lamp", 1.54, -1.38, 0),
        mkItem("bd-plant", "plant", 1.52, 0.25, 0),
      ],
    },
  ]
}

export const createEmptyRoomProject = (
  id: string,
  name: string,
  width: number,
  depth: number,
  height = 2.7,
  wallColor = "#EFECE4",
  floorStyle: RoomProject["room"]["floorStyle"] = "oak",
): RoomProject => ({
  id,
  name,
  templateKey: "custom",
  updatedAt: Date.now(),
  targetBudgetRub: 150000,
  room: {
    width,
    depth,
    height,
    wallColor,
    floorStyle,
    window: { wall: "north", offset: 0.5, width: Math.min(1.8, Math.max(0.9, +(width * 0.4).toFixed(2))) },
    door: { wall: "south", offset: 0.24, width: 0.85 },
  },
  items: [],
})
