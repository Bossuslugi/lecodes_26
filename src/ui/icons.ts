import type { FurnitureKind } from "../domain/types"

/**
 * Central compile-time icon registry.
 * Every `assetIcon("lucide:...")` call uses a string literal as required by LeCodes' compile macro,
 * inlining crisp offline SVGs directly into the bundle with zero runtime network requests.
 */
export const ICONS = {
  // Navigation & tabs
  home: assetIcon("lucide:layout-grid"),
  catalog: assetIcon("lucide:armchair"),
  blueprint: assetIcon("lucide:file-spreadsheet"),
  settings: assetIcon("lucide:settings"),

  // Arrows & controls
  arrowLeft: assetIcon("lucide:arrow-left"),
  arrowUp: assetIcon("lucide:arrow-up"),
  arrowDown: assetIcon("lucide:arrow-down"),
  arrowRight: assetIcon("lucide:arrow-right"),
  chevronRight: assetIcon("lucide:chevron-right"),
  plus: assetIcon("lucide:plus"),
  minus: assetIcon("lucide:minus"),
  x: assetIcon("lucide:x"),
  undo: assetIcon("lucide:undo-2"),
  redo: assetIcon("lucide:redo-2"),
  rotateCw: assetIcon("lucide:rotate-cw"),
  copy: assetIcon("lucide:copy"),
  trash: assetIcon("lucide:trash-2"),
  sliders: assetIcon("lucide:sliders-horizontal"),
  share: assetIcon("lucide:share-2"),
  clipboard: assetIcon("lucide:clipboard-copy"),

  // 3D / AR / Lighting / Status
  box: assetIcon("lucide:box"),
  orbit: assetIcon("lucide:orbit"),
  compass: assetIcon("lucide:compass"),
  scan: assetIcon("lucide:scan"),
  ruler: assetIcon("lucide:ruler"),
  sparkles: assetIcon("lucide:sparkles"),
  shieldCheck: assetIcon("lucide:shield-check"),
  sun: assetIcon("lucide:sun"),
  sunset: assetIcon("lucide:sunset"),
  moon: assetIcon("lucide:moon"),
  alertCircle: assetIcon("lucide:circle-alert"),
  alertTriangle: assetIcon("lucide:triangle-alert"),
  checkCircle: assetIcon("lucide:circle-check"),
  checkSquare: assetIcon("lucide:square-check"),
  square: assetIcon("lucide:square"),
  refresh: assetIcon("lucide:rotate-ccw"),
  cpu: assetIcon("lucide:cpu"),

  // Furniture kinds
  sofa: assetIcon("lucide:sofa"),
  armchair: assetIcon("lucide:armchair"),
  table: assetIcon("lucide:table"),
  tv: assetIcon("lucide:tv"),
  bedDouble: assetIcon("lucide:bed-double"),
  bedSingle: assetIcon("lucide:bed-single"),
  doorClosed: assetIcon("lucide:door-closed"),
  monitor: assetIcon("lucide:monitor"),
  user: assetIcon("lucide:user"),
  library: assetIcon("lucide:library"),
  lampFloor: assetIcon("lucide:lamp-floor"),
  sprout: assetIcon("lucide:sprout"),
  utensils: assetIcon("lucide:utensils"),
  imagePlus: assetIcon("lucide:image-plus"),
  upload: assetIcon("lucide:upload"),
} as const

export type IconSource = (typeof ICONS)[keyof typeof ICONS]

export const furnitureIcon = (kind: FurnitureKind): IconSource => {
  switch (kind) {
    case "sofa":
    case "corner_sofa":
      return ICONS.sofa
    case "armchair":
    case "bean_bag":
    case "dining_chair":
      return ICONS.armchair
    case "ottoman":
    case "nightstand":
    case "dresser":
    case "fridge":
    case "washing_machine":
      return ICONS.box
    case "coffee_table":
    case "side_table":
    case "console_table":
    case "kitchen_island":
      return ICONS.table
    case "dining_table":
    case "kitchen_unit":
      return ICONS.utensils
    case "tv_stand":
      return ICONS.tv
    case "rug":
    case "mirror_floor":
      return ICONS.square
    case "bed_double":
      return ICONS.bedDouble
    case "bed_single":
      return ICONS.bedSingle
    case "wardrobe":
      return ICONS.doorClosed
    case "desk":
      return ICONS.monitor
    case "office_chair":
    case "bar_stool":
      return ICONS.user
    case "bookshelf":
      return ICONS.library
    case "floor_lamp":
      return ICONS.lampFloor
    case "plant":
      return ICONS.sprout
  }
}
