import { getFabricTexture, getRugTexture } from "../canvas/textures"
import { getCatalogSpec } from "../domain/catalog"
import type { FurnitureItem } from "../domain/types"

export interface BuiltFurnitureNode {
  root: Node
  itemId: string
  selectionRing: Node
  errorRing: Node
  lampLight?: Light
  lampShadeMat?: Material
  lampGlowNode?: Node
}

// Cache immutable PBR materials by key to avoid redundant GPU shader/material allocations across room rebuilds & AR
const materialCache = new Map<string, Material>()

const cachedMat = (key: string, factory: () => Material): Material => {
  let mat = materialCache.get(key)
  if (!mat) {
    mat = factory()
    materialCache.set(key, mat)
  }
  return mat
}

const woodMat = (color: string, roughness = 0.62): Material =>
  cachedMat(`wood:${color}:${roughness}`, () => Material.lit({ color, roughness, metallic: 0.04 }))

const metalMat = (color: string, roughness = 0.34): Material =>
  cachedMat(`metal:${color}:${roughness}`, () => Material.lit({ color, roughness, metallic: 0.78 }))

const fabricMat = (color: string): Material =>
  cachedMat(`fabric:${color}`, () => Material.lit({ color, map: getFabricTexture(), roughness: 0.88, metallic: 0.0 }))

const addBox = (
  parent: Node,
  size: [number, number, number],
  pos: [number, number, number],
  material: Material,
  shadows = true,
): Mesh => {
  const m = Mesh.box({
    size,
    position: pos,
    material,
    castShadows: shadows,
    receiveShadows: true,
  })
  parent.add(m)
  return m
}

const addCyl = (
  parent: Node,
  radius: number,
  height: number,
  pos: [number, number, number],
  material: Material,
  shadows = true,
  radiusBottom = radius,
): Mesh => {
  const m = Mesh.cylinder({
    radiusTop: radius,
    radiusBottom,
    edges: 16,
    scale: [1, height, 1],
    position: pos,
    material,
    castShadows: shadows,
    receiveShadows: true,
  })
  parent.add(m)
  return m
}

const buildRing = (w: number, d: number, color: string, y: number): Node => {
  const ring = new Node()
  const mat = Material.unlit({ color, transparent: true, doubleSided: true })
  const pad = 0.045
  const thick = 0.032
  const rw = w + pad * 2
  const rd = d + pad * 2
  const parts: [number, number, number, number][] = [
    [rw, thick, 0, -rd * 0.5],
    [rw, thick, 0, rd * 0.5],
    [thick, rd, -rw * 0.5, 0],
    [thick, rd, rw * 0.5, 0],
  ]
  for (const [sx, sz, px, pz] of parts) {
    const bar = Mesh.box({
      size: [sx, 0.008, sz],
      position: [px, y, pz],
      material: mat,
      castShadows: false,
      receiveShadows: false,
      renderPriority: 6,
    })
    ring.add(bar)
  }
  return ring
}

/**
 * Construct a high-craft parametric procedural PBR 3D furniture model for any of the 14 catalog kinds.
 * All dimensions strictly match item.width (X), item.height (Y), item.depth (Z), with floor at Y = 0
 * and front facing +Z.
 */
export const buildFurnitureNode = (
  item: FurnitureItem,
  eveningMode: boolean,
  disableShadows = false,
): BuiltFurnitureNode => {
  const root = new Node()
  root.name = `furn:${item.id}`
  root.position = [item.x, 0, item.z]
  root.eulerAngles = [0, item.rotationDeg, 0]

  const W = item.width
  const D = item.depth
  const H = item.height
  const mainFabric = fabricMat(item.color)
  const accentFabric = fabricMat(item.accentColor)
  const mainWood = woodMat(item.color)
  const darkWood = woodMat("#4E3B2C", 0.58)
  const darkMetal = metalMat(item.accentColor || "#2A2E35", 0.36)
  const lightMetal = metalMat("#C9B28B", 0.28)
  const cast = !disableShadows

  let lampLight: Light | undefined
  let lampShadeMat: Material | undefined
  let lampGlowNode: Node | undefined

  switch (item.kind) {
    case "sofa": {
      const legH = 0.14
      const seatH = 0.28
      const armW = Math.min(0.18, W * 0.1)
      const backT = Math.min(0.22, D * 0.24)
      // 4 tapered legs
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(root, 0.025, legH, [sx * (W * 0.5 - 0.1), legH * 0.5, sz * (D * 0.5 - 0.1)], darkWood)
        }
      }
      // Base frame + seat cushions (3 segments)
      addBox(root, [W - 0.02, 0.1, D - 0.02], [0, legH + 0.05, 0], mainFabric)
      const innerW = W - armW * 2
      const segW = innerW / 3 - 0.015
      for (let i = -1; i <= 1; i++) {
        addBox(root, [segW, seatH - 0.08, D - backT - 0.04], [i * (innerW / 3), legH + 0.1 + (seatH - 0.08) * 0.5, backT * 0.45], mainFabric)
      }
      // Backrest + armrests
      const backH = H - legH - 0.06
      addBox(root, [W, backH, backT], [0, legH + 0.06 + backH * 0.5, -D * 0.5 + backT * 0.5], mainFabric)
      const armH = H * 0.62 - legH
      for (const sx of [-1, 1]) {
        addBox(root, [armW, armH, D], [sx * (W * 0.5 - armW * 0.5), legH + 0.06 + armH * 0.5, 0], mainFabric)
      }
      // Accent throw pillows
      for (const sx of [-1, 1]) {
        const pillow = Mesh.box({
          size: [0.34, 0.3, 0.12],
          position: [sx * (innerW * 0.34), legH + seatH + 0.14, -D * 0.5 + backT + 0.08],
          eulerAngles: [-12, sx * -16, 0],
          material: accentFabric,
          castShadows: true,
          receiveShadows: true,
        })
        root.add(pillow)
      }
      break
    }

    case "corner_sofa": {
      const legH = 0.13
      const mainD = Math.min(0.92, D * 0.58)
      const chaiseW = Math.min(0.92, W * 0.38)
      const backT = 0.2
      const armW = 0.16
      // Main sofa run along back (-Z)
      addBox(root, [W, 0.32, mainD], [0, legH + 0.16, -D * 0.5 + mainD * 0.5], mainFabric)
      addBox(root, [W, H - legH - 0.1, backT], [0, legH + 0.1 + (H - legH - 0.1) * 0.5, -D * 0.5 + backT * 0.5], mainFabric)
      // L-chaise wing on left (-X)
      const chaiseLen = D - mainD
      addBox(root, [chaiseW, 0.32, chaiseLen + 0.04], [-W * 0.5 + chaiseW * 0.5, legH + 0.16, D * 0.5 - chaiseLen * 0.5], mainFabric)
      // Side armrests
      addBox(root, [armW, H * 0.48, D], [-W * 0.5 + armW * 0.5, legH + H * 0.24, 0], mainFabric)
      addBox(root, [armW, H * 0.48, mainD], [W * 0.5 - armW * 0.5, legH + H * 0.24, -D * 0.5 + mainD * 0.5], mainFabric)
      // Legs
      for (const [lx, lz] of [
        [-W * 0.5 + 0.1, -D * 0.5 + 0.1],
        [W * 0.5 - 0.1, -D * 0.5 + 0.1],
        [-W * 0.5 + 0.1, D * 0.5 - 0.1],
        [-W * 0.5 + chaiseW - 0.1, D * 0.5 - 0.1],
        [W * 0.5 - 0.1, -D * 0.5 + mainD - 0.1],
      ]) {
        addCyl(root, 0.025, legH, [lx, legH * 0.5, lz], darkWood)
      }
      // Throw pillows
      for (const px of [-W * 0.32, 0.12, W * 0.32]) {
        addBox(root, [0.32, 0.28, 0.12], [px, legH + 0.44, -D * 0.5 + backT + 0.08], accentFabric)
      }
      break
    }

    case "armchair": {
      const legH = 0.18
      const armW = 0.12
      const backT = 0.16
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(root, 0.022, legH, [sx * (W * 0.5 - 0.09), legH * 0.5, sz * (D * 0.5 - 0.09)], darkWood)
        }
      }
      addBox(root, [W - 0.04, 0.22, D - 0.04], [0, legH + 0.11, 0], mainFabric)
      addBox(root, [W, H - legH - 0.08, backT], [0, legH + 0.08 + (H - legH - 0.08) * 0.5, -D * 0.5 + backT * 0.5], mainFabric)
      for (const sx of [-1, 1]) {
        addBox(root, [armW, H * 0.44, D - 0.04], [sx * (W * 0.5 - armW * 0.5), legH + 0.08 + H * 0.22, 0.02], mainFabric)
      }
      addBox(root, [W * 0.44, 0.24, 0.11], [0, legH + 0.34, -D * 0.5 + backT + 0.08], accentFabric)
      break
    }

    case "coffee_table": {
      const topT = 0.045
      addBox(root, [W, topT, D], [0, H - topT * 0.5, 0], mainWood)
      // Lower architectural shelf
      addBox(root, [W * 0.86, 0.025, D * 0.78], [0, H * 0.34, 0], mainWood)
      // 4 sleek metal legs
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(root, 0.018, H - topT, [sx * (W * 0.5 - 0.07), (H - topT) * 0.5, sz * (D * 0.5 - 0.07)], darkMetal)
        }
      }
      // Small ceramic tray / coffee table book detail
      addBox(root, [Math.min(0.26, W * 0.28), 0.028, Math.min(0.19, D * 0.32)], [W * 0.16, H + 0.014, 0], fabricMat("#E9E2D4"))
      break
    }

    case "tv_stand": {
      const legH = 0.14
      const bodyH = H - legH
      addBox(root, [W, bodyH, D], [0, legH + bodyH * 0.5, 0], mainWood)
      // Recessed dark media bay
      addBox(root, [W * 0.38, bodyH * 0.44, 0.03], [0, legH + bodyH * 0.52, D * 0.5 - 0.005], darkMetal, false)
      // Legs
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(root, 0.02, legH, [sx * (W * 0.5 - 0.1), legH * 0.5, sz * (D * 0.5 - 0.07)], darkMetal)
        }
      }
      // Sleek flatscreen TV sitting on stand
      const tvW = Math.min(W * 0.78, 1.24)
      const tvH = tvW * 0.56
      const tvMat = Material.lit({ color: "#15181F", roughness: 0.14, metallic: 0.22, emissive: eveningMode ? "#1A2942" : "#000000" })
      addBox(root, [0.36, 0.025, 0.18], [0, H + 0.012, -0.02], darkMetal)
      addBox(root, [0.06, 0.1, 0.04], [0, H + 0.07, -0.03], darkMetal)
      addBox(root, [tvW, tvH, 0.038], [0, H + 0.1 + tvH * 0.5, -0.02], tvMat)
      break
    }

    case "rug": {
      const rugMat = Material.lit({
        color: item.color,
        map: getRugTexture(),
        roughness: 0.96,
        metallic: 0.0,
      })
      addBox(root, [W, 0.014, D], [0, 0.007, 0], rugMat, false)
      break
    }

    case "bed_double": {
      const legH = 0.12
      const baseH = 0.22
      const matH = 0.22
      const headT = 0.12
      // Platform frame
      addBox(root, [W, baseH, D], [0, legH + baseH * 0.5, 0], mainWood)
      // Headboard at -Z
      addBox(root, [W + 0.04, H - legH, headT], [0, legH + (H - legH) * 0.5, -D * 0.5 + headT * 0.5], mainFabric)
      // Crisp white mattress
      const mattressMat = fabricMat("#F4F2EC")
      addBox(root, [W - 0.08, matH, D - headT - 0.06], [0, legH + baseH + matH * 0.5 - 0.03, headT * 0.5], mattressMat)
      // Folded colored duvet cover over lower 65% of bed
      const duvetLen = (D - headT) * 0.66
      addBox(root, [W - 0.04, matH * 0.72, duvetLen], [0, legH + baseH + matH * 0.56, D * 0.5 - duvetLen * 0.5 - 0.02], accentFabric)
      // Two sleeping pillows
      const pilW = (W - 0.26) * 0.48
      for (const sx of [-1, 1]) {
        addBox(root, [pilW, 0.14, 0.36], [sx * (pilW * 0.54), legH + baseH + matH + 0.03, -D * 0.5 + headT + 0.25], mattressMat)
      }
      // Legs
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(root, 0.025, legH, [sx * (W * 0.5 - 0.09), legH * 0.5, sz * (D * 0.5 - 0.09)], darkWood)
        }
      }
      break
    }

    case "nightstand": {
      const legH = 0.14
      const bodyH = H - legH
      addBox(root, [W, bodyH, D], [0, legH + bodyH * 0.5, 0], mainWood)
      // Two drawer fronts + brass handles
      const drawerH = bodyH * 0.44
      for (const dy of [legH + bodyH * 0.26, legH + bodyH * 0.74]) {
        addBox(root, [W - 0.04, drawerH - 0.02, 0.018], [0, dy, D * 0.5 + 0.004], mainWood, false)
        addBox(root, [W * 0.26, 0.016, 0.02], [0, dy, D * 0.5 + 0.02], lightMetal, false)
      }
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(root, 0.016, legH, [sx * (W * 0.5 - 0.05), legH * 0.5, sz * (D * 0.5 - 0.05)], darkMetal)
        }
      }
      break
    }

    case "wardrobe": {
      const plinthH = 0.09
      const bodyH = H - plinthH
      addBox(root, [W - 0.03, plinthH, D - 0.03], [0, plinthH * 0.5, 0], darkWood)
      addBox(root, [W, bodyH, D], [0, plinthH + bodyH * 0.5, 0], mainWood)
      // Vertical door seam & architectural vertical bar handles
      const doors = W >= 1.8 ? 3 : 2
      const doorW = W / doors
      for (let i = 1; i < doors; i++) {
        const sx = -W * 0.5 + i * doorW
        addBox(root, [0.012, bodyH - 0.04, 0.015], [sx, plinthH + bodyH * 0.5, D * 0.5 + 0.002], darkMetal, false)
      }
      for (const hx of [-0.07, 0.07]) {
        addBox(root, [0.016, 0.34, 0.028], [hx, plinthH + bodyH * 0.48, D * 0.5 + 0.016], lightMetal, false)
      }
      break
    }

    case "desk": {
      const topT = 0.04
      addBox(root, [W, topT, D], [0, H - topT * 0.5, 0], mainWood)
      // Side architectural steel frame legs
      for (const sx of [-1, 1]) {
        const lx = sx * (W * 0.5 - 0.06)
        addBox(root, [0.04, H - topT, 0.04], [lx, (H - topT) * 0.5, -D * 0.5 + 0.06], darkMetal)
        addBox(root, [0.04, H - topT, 0.04], [lx, (H - topT) * 0.5, D * 0.5 - 0.06], darkMetal)
        addBox(root, [0.035, 0.035, D - 0.12], [lx, 0.05, 0], darkMetal)
      }
      // Wide developer monitor + stand + keyboard (facing +Z towards user)
      const monW = Math.min(0.66, W * 0.48)
      const monH = 0.36
      const scrMat = Material.lit({
        color: "#1B2330",
        roughness: 0.15,
        metallic: 0.25,
        emissive: eveningMode ? "#3B6CA8" : "#1E3352",
      })
      addBox(root, [0.22, 0.016, 0.15], [0, H + 0.008, -D * 0.22], darkMetal)
      addBox(root, [0.045, 0.15, 0.035], [0, H + 0.09, -D * 0.25], darkMetal)
      addBox(root, [monW, monH, 0.028], [0, H + 0.15 + monH * 0.5, -D * 0.21], scrMat)
      // Compact keyboard + notebook
      addBox(root, [0.34, 0.014, 0.12], [0, H + 0.007, D * 0.12], darkMetal, false)
      addBox(root, [0.18, 0.018, 0.24], [W * 0.32, H + 0.009, D * 0.05], fabricMat("#E5DDD0"), false)
      break
    }

    case "office_chair": {
      const seatY = 0.46
      // Base cylinder + 5-star cross feet
      addCyl(root, 0.03, seatY - 0.08, [0, (seatY - 0.08) * 0.5 + 0.06, 0], darkMetal)
      for (let a = 0; a < 5; a++) {
        const ang = (a * 360) / 5
        const arm = Mesh.box({
          size: [0.04, 0.035, W * 0.48],
          position: [0, 0.055, 0],
          eulerAngles: [0, ang, 0],
          material: darkMetal,
          castShadows: true,
        })
        root.add(arm)
      }
      // Seat cushion + backrest + armrests
      addBox(root, [W * 0.78, 0.08, D * 0.78], [0, seatY, 0], mainFabric)
      const backH = H - seatY
      addBox(root, [W * 0.72, backH, 0.07], [0, seatY + backH * 0.5, -D * 0.34], mainFabric)
      for (const sx of [-1, 1]) {
        addBox(root, [0.05, 0.2, 0.04], [sx * (W * 0.42), seatY + 0.1, 0], darkMetal)
        addBox(root, [0.06, 0.035, D * 0.55], [sx * (W * 0.42), seatY + 0.2, 0.02], darkMetal)
      }
      break
    }

    case "bookshelf": {
      const sideT = 0.03
      addBox(root, [sideT, H, D], [-W * 0.5 + sideT * 0.5, H * 0.5, 0], darkMetal)
      addBox(root, [sideT, H, D], [W * 0.5 - sideT * 0.5, H * 0.5, 0], darkMetal)
      const shelves = 5
      const bookColors = ["#C86D4B", "#4D6A62", "#3B4D66", "#D9B98B", "#8C5442"]
      for (let i = 0; i < shelves; i++) {
        const sy = 0.12 + ((H - 0.16) * i) / (shelves - 1)
        addBox(root, [W - sideT, 0.028, D - 0.01], [0, sy, 0], mainWood)
        if (i < shelves - 1) {
          // Architectural books cluster per shelf
          const bx = i % 2 === 0 ? -W * 0.2 : W * 0.16
          for (let b = 0; b < 3; b++) {
            const bh = 0.18 + ((i + b) % 3) * 0.035
            addBox(
              root,
              [0.042, bh, D * 0.68],
              [bx + b * 0.052, sy + 0.014 + bh * 0.5, 0],
              fabricMat(bookColors[(i * 2 + b) % bookColors.length]!),
            )
          }
        }
      }
      break
    }

    case "floor_lamp": {
      const baseR = Math.min(W, D) * 0.42
      const shadeR = Math.min(W, D) * 0.46
      const shadeH = 0.32
      addCyl(root, baseR, 0.035, [0, 0.018, 0], darkMetal, cast)
      addCyl(root, 0.016, H - shadeH * 0.8, [0, (H - shadeH * 0.8) * 0.5, 0], lightMetal, cast)
      lampShadeMat = Material.lit({
        color: item.color,
        roughness: 0.72,
        metallic: 0.0,
        emissive: eveningMode ? "#FFB84D" : "#2A241C",
      })
      addCyl(root, shadeR, shadeH, [0, H - shadeH * 0.5, 0], lampShadeMat, false)

      // Unlit warm glow group (bulb + glowing shade shell + soft floor light pool) toggled in sunset/evening
      lampGlowNode = new Node()
      const bulbMat = Material.unlit({ color: "#FFF7D6" })
      const bulb = Mesh.sphere({
        radius: shadeR * 0.36,
        widthSegments: 12,
        heightSegments: 10,
        position: [0, H - shadeH * 0.52, 0],
        material: bulbMat,
        castShadows: false,
        receiveShadows: false,
      })
      const shadeGlowMat = Material.unlit({ color: "#FFD078CC", transparent: true, doubleSided: true })
      const shadeGlow = Mesh.cylinder({
        radiusTop: shadeR * 1.04,
        radiusBottom: shadeR * 1.08,
        edges: 18,
        scale: [1, shadeH * 1.02, 1],
        position: [0, H - shadeH * 0.5, 0],
        material: shadeGlowMat,
        castShadows: false,
        receiveShadows: false,
      })
      const floorPoolMat = Material.unlit({ color: "#FFB74D42", transparent: true, doubleSided: true })
      const floorPool = Mesh.cylinder({
        radiusTop: 0.92,
        radiusBottom: 0.92,
        edges: 24,
        scale: [1, 0.004, 1],
        position: [0, 0.015, 0],
        material: floorPoolMat,
        castShadows: false,
        receiveShadows: false,
      })
      lampGlowNode.add(bulb, shadeGlow, floorPool)
      lampGlowNode.visible = eveningMode
      root.add(lampGlowNode)

      // High-output warm Filament point light so surrounding walls/sofa visibly catch warm light
      lampLight = Light.point({
        color: "#FFAE45",
        intensity: eveningMode ? 28000 : 0,
        range: 8.5,
      })
      lampLight.position = [0, H - shadeH * 0.38, 0]
      root.add(lampLight)
      break
    }

    case "plant": {
      const potH = H * 0.34
      const potR = Math.min(W, D) * 0.34
      const potMat = Material.lit({ color: item.accentColor || "#C77D59", roughness: 0.72, metallic: 0.02 })
      const soilMat = Material.lit({ color: "#3B2E24", roughness: 0.95 })
      const leafMat = Material.lit({ color: item.color, roughness: 0.76, metallic: 0.02 })
      const leafDark = Material.lit({ color: "#2F563C", roughness: 0.8, metallic: 0.02 })

      addCyl(root, potR, potH, [0, potH * 0.5, 0], potMat, true, potR * 0.74)
      addCyl(root, potR * 0.88, 0.04, [0, potH - 0.015, 0], soilMat, false)
      // Organic botanical canopy clusters
      const canopyY = potH + (H - potH) * 0.42
      const rMain = Math.min(W, D) * 0.36
      const offsets: [number, number, number, number, boolean][] = [
        [0, canopyY + 0.06, 0, rMain, false],
        [rMain * 0.55, canopyY - 0.05, rMain * 0.3, rMain * 0.78, true],
        [-rMain * 0.52, canopyY - 0.02, -rMain * 0.35, rMain * 0.8, false],
        [rMain * 0.15, canopyY + 0.18, -rMain * 0.38, rMain * 0.72, true],
        [-rMain * 0.25, canopyY + 0.14, rMain * 0.45, rMain * 0.7, false],
      ]
      for (const [ox, oy, oz, rad, dark] of offsets) {
        const sp = Mesh.sphere({
          radius: rad,
          widthSegments: 14,
          heightSegments: 10,
          position: [ox, oy, oz],
          material: dark ? leafDark : leafMat,
          castShadows: cast,
          receiveShadows: true,
        })
        root.add(sp)
      }
      break
    }

    case "ottoman": {
      const legH = 0.08
      const bodyH = H - legH
      addCyl(root, Math.min(W, D) * 0.48, bodyH, [0, legH + bodyH * 0.5, 0], mainFabric, cast)
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(root, 0.02, legH, [sx * (W * 0.28), legH * 0.5, sz * (D * 0.28)], darkWood, cast)
        }
      }
      break
    }

    case "side_table": {
      const topT = 0.035
      addCyl(root, Math.min(W, D) * 0.49, topT, [0, H - topT * 0.5, 0], mainWood, cast)
      addCyl(root, 0.022, H - topT - 0.03, [0, (H - topT) * 0.5, 0], darkMetal, cast)
      addCyl(root, Math.min(W, D) * 0.34, 0.025, [0, 0.013, 0], darkMetal, cast)
      break
    }

    case "bed_single": {
      const legH = 0.14
      const baseH = 0.2
      const matH = 0.2
      const headT = 0.1
      addBox(root, [W, baseH, D], [0, legH + baseH * 0.5, 0], mainWood, cast)
      addBox(root, [W + 0.03, H - legH, headT], [0, legH + (H - legH) * 0.5, -D * 0.5 + headT * 0.5], mainFabric, cast)
      const mattressMat = fabricMat("#F4F2EC")
      addBox(root, [W - 0.07, matH, D - headT - 0.06], [0, legH + baseH + matH * 0.5 - 0.02, headT * 0.5], mattressMat, cast)
      const duvetLen = (D - headT) * 0.65
      addBox(root, [W - 0.04, matH * 0.72, duvetLen], [0, legH + baseH + matH * 0.55, D * 0.5 - duvetLen * 0.5 - 0.02], accentFabric, cast)
      addBox(root, [W * 0.68, 0.13, 0.34], [0, legH + baseH + matH + 0.03, -D * 0.5 + headT + 0.24], mattressMat, cast)
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(root, 0.022, legH, [sx * (W * 0.5 - 0.08), legH * 0.5, sz * (D * 0.5 - 0.08)], darkWood, cast)
        }
      }
      break
    }

    case "dresser": {
      const legH = 0.14
      const bodyH = H - legH
      addBox(root, [W, bodyH, D], [0, legH + bodyH * 0.5, 0], mainWood, cast)
      const rows = 3
      const rowH = bodyH / rows
      for (let i = 0; i < rows; i++) {
        const dy = legH + rowH * (i + 0.5)
        addBox(root, [W - 0.05, rowH - 0.025, 0.018], [0, dy, D * 0.5 + 0.004], mainWood, false)
        addBox(root, [W * 0.22, 0.016, 0.022], [0, dy, D * 0.5 + 0.02], lightMetal, false)
      }
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(root, 0.018, legH, [sx * (W * 0.5 - 0.08), legH * 0.5, sz * (D * 0.5 - 0.06)], darkMetal, cast)
        }
      }
      break
    }

    case "dining_table": {
      const topT = 0.045
      addBox(root, [W, topT, D], [0, H - topT * 0.5, 0], mainWood, cast)
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(
            root,
            [0.055, H - topT, 0.055],
            [sx * (W * 0.5 - 0.1), (H - topT) * 0.5, sz * (D * 0.5 - 0.09)],
            darkMetal,
            cast,
          )
        }
      }
      break
    }

    case "dining_chair": {
      const seatY = 0.45
      addBox(root, [W * 0.88, 0.055, D * 0.86], [0, seatY, 0], mainFabric, cast)
      const backH = H - seatY
      addBox(root, [W * 0.84, backH, 0.055], [0, seatY + backH * 0.5, -D * 0.4], mainFabric, cast)
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addCyl(root, 0.016, seatY, [sx * (W * 0.38), seatY * 0.5, sz * (D * 0.36)], darkWood, cast)
        }
      }
      break
    }

    case "kitchen_island": {
      const topT = 0.05
      const baseH = H - topT
      const counterMat = cachedMat(`stone:${item.accentColor || "#E8E3DA"}`, () =>
        Material.lit({ color: item.accentColor || "#E8E3DA", roughness: 0.28, metallic: 0.05 }),
      )
      addBox(root, [W - 0.08, baseH, D - 0.14], [0, baseH * 0.5, -0.05], mainWood, cast)
      addBox(root, [W, topT, D], [0, H - topT * 0.5, 0], counterMat, cast)
      // Subtle cabinet door handles on front
      for (const hx of [-W * 0.25, W * 0.25]) {
        addBox(root, [0.16, 0.016, 0.02], [hx, baseH * 0.72, D * 0.5 - 0.06], lightMetal, false)
      }
      break
    }

    case "mirror_floor": {
      const frameT = 0.045
      const glassMat = cachedMat("mirror:glass", () =>
        Material.lit({ color: "#DCE6EE", roughness: 0.08, metallic: 0.9 }),
      )
      const panel = new Node()
      panel.position = [0, H * 0.5, 0]
      panel.eulerAngles = [-8, 0, 0]
      addBox(panel, [W, H, 0.035], [0, 0, 0], mainWood, cast)
      addBox(panel, [W - frameT * 2, H - frameT * 2, 0.015], [0, 0, 0.018], glassMat, false)
      root.add(panel)
      // Back support stand
      addBox(root, [W * 0.5, H * 0.55, 0.025], [0, H * 0.28, -D * 0.32], darkMetal, false)
      break
    }

    case "bean_bag": {
      const r = Math.min(W, D) * 0.46
      const body = Mesh.sphere({
        radius: r,
        widthSegments: 16,
        heightSegments: 12,
        scale: [1, (H * 0.65) / r, 1],
        position: [0, H * 0.34, 0],
        material: mainFabric,
        castShadows: cast,
        receiveShadows: true,
      })
      const back = Mesh.sphere({
        radius: r * 0.65,
        widthSegments: 14,
        heightSegments: 10,
        position: [0, H * 0.62, -r * 0.34],
        material: mainFabric,
        castShadows: cast,
        receiveShadows: true,
      })
      root.add(body, back)
      break
    }

    case "console_table": {
      const topT = 0.04
      addBox(root, [W, topT, D], [0, H - topT * 0.5, 0], mainWood, cast)
      addBox(root, [W * 0.92, 0.024, D * 0.8], [0, H * 0.25, 0], mainWood, cast)
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          addBox(
            root,
            [0.032, H - topT, 0.032],
            [sx * (W * 0.5 - 0.05), (H - topT) * 0.5, sz * (D * 0.5 - 0.05)],
            darkMetal,
            cast,
          )
        }
      }
      break
    }

    case "kitchen_unit": {
      const counterY = 0.9
      const counterT = 0.045
      const counterMat = cachedMat(`stone:${item.accentColor || "#E8E3DA"}`, () =>
        Material.lit({ color: item.accentColor || "#E8E3DA", roughness: 0.28, metallic: 0.05 }),
      )
      // Lower cabinets + countertop
      addBox(root, [W, counterY - counterT, D], [0, (counterY - counterT) * 0.5, 0], mainWood, cast)
      addBox(root, [W + 0.02, counterT, D + 0.02], [0, counterY - counterT * 0.5, 0.01], counterMat, cast)
      // Induction cooktop (left) + stainless sink (right)
      addBox(root, [W * 0.32, 0.014, D * 0.68], [-W * 0.24, counterY + 0.007, 0], darkMetal, false)
      addBox(root, [W * 0.28, 0.012, D * 0.6], [W * 0.24, counterY + 0.006, 0], metalMat("#B8C0C8", 0.22), false)
      // Upper wall cabinets
      const upperH = Math.min(0.68, H - counterY - 0.55)
      if (upperH > 0.25) {
        addBox(root, [W, upperH, D * 0.56], [0, H - upperH * 0.5, -D * 0.22], mainWood, cast)
      }
      break
    }

    case "fridge": {
      const mat = cachedMat(`fridge:${item.color}`, () =>
        Material.lit({ color: item.color, roughness: 0.28, metallic: 0.42 }),
      )
      addBox(root, [W, H, D], [0, H * 0.5, 0], mat, cast)
      // Freezer split seam + vertical handle
      addBox(root, [W + 0.006, 0.012, 0.01], [0, H * 0.34, D * 0.5 + 0.002], darkMetal, false)
      addBox(root, [0.02, H * 0.36, 0.032], [W * 0.38, H * 0.64, D * 0.5 + 0.016], darkMetal, false)
      break
    }

    case "bar_stool": {
      const seatY = H - 0.05
      addCyl(root, Math.min(W, D) * 0.46, 0.06, [0, seatY, 0], mainFabric, cast)
      addCyl(root, 0.025, seatY - 0.04, [0, (seatY - 0.04) * 0.5 + 0.02, 0], darkMetal, cast)
      addCyl(root, Math.min(W, D) * 0.38, 0.025, [0, 0.013, 0], darkMetal, cast)
      addCyl(root, Math.min(W, D) * 0.32, 0.018, [0, seatY * 0.38, 0], lightMetal, false)
      break
    }

    case "washing_machine": {
      const bodyMat = cachedMat(`appliance:${item.color}`, () =>
        Material.lit({ color: item.color, roughness: 0.32, metallic: 0.12 }),
      )
      addBox(root, [W, H, D], [0, H * 0.5, 0], bodyMat, cast)
      // Front drum door ring
      const drum = Mesh.cylinder({
        radiusTop: W * 0.32,
        radiusBottom: W * 0.32,
        edges: 20,
        scale: [1, 0.04, 1],
        position: [0, H * 0.46, D * 0.5 + 0.015],
        eulerAngles: [90, 0, 0],
        material: darkMetal,
        castShadows: false,
      })
      root.add(drum)
      // Control strip on top front
      addBox(root, [W * 0.88, H * 0.14, 0.015], [0, H * 0.88, D * 0.5 + 0.005], darkMetal, false)
      break
    }
  }

  const isDecor = getCatalogSpec(item.kind).isFloorDecor
  const ringY = isDecor ? 0.022 : 0.016
  const selectionRing = buildRing(W, D, "#EE6C45DD", ringY)
  selectionRing.visible = false
  root.add(selectionRing)

  const errorRing = buildRing(W, D, "#E53935EE", ringY + 0.004)
  errorRing.visible = false
  root.add(errorRing)

  return {
    root,
    itemId: item.id,
    selectionRing,
    errorRing,
    lampLight,
    lampShadeMat,
    lampGlowNode,
  }
}
