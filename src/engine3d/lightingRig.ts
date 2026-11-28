import type { TimeOfDay } from "../domain/types"
import type { BuiltFurnitureNode } from "./furnitureBuilder"
import type { BuiltRoomShell } from "./roomBuilder"

interface LightingPreset {
  sunDir: [number, number, number]
  sunColor: string
  sunIntensity: number
  envIntensity: number
  skyColor: string
  windowEmissive: string
  lampIntensity: number
  lampEmissive: string
  exposureComp: number
}

const PRESETS: Record<TimeOfDay, LightingPreset> = {
  morning: {
    sunDir: [-0.55, -0.62, 0.56],
    sunColor: "#FFE6C4",
    sunIntensity: 88000,
    envIntensity: 26000,
    skyColor: "#E8E3DA",
    windowEmissive: "#FFEBD2",
    lampIntensity: 220,
    lampEmissive: "#4A4136",
    exposureComp: 0.25,
  },
  noon: {
    sunDir: [-0.28, -0.88, 0.38],
    sunColor: "#FFFBF2",
    sunIntensity: 105000,
    envIntensity: 32000,
    skyColor: "#EAE7E0",
    windowEmissive: "#E2F2FF",
    lampIntensity: 80,
    lampEmissive: "#38322A",
    exposureComp: 0.15,
  },
  sunset: {
    sunDir: [0.68, -0.34, 0.65],
    sunColor: "#FF9F5A",
    sunIntensity: 52000,
    envIntensity: 13000,
    skyColor: "#2B2229",
    windowEmissive: "#FFB068",
    lampIntensity: 12000,
    lampEmissive: "#FFD08A",
    exposureComp: 0.35,
  },
  evening: {
    sunDir: [0.25, -0.75, -0.6],
    sunColor: "#6A8FD4",
    sunIntensity: 2600,
    envIntensity: 2600,
    skyColor: "#0F1420",
    windowEmissive: "#23395D",
    lampIntensity: 28000,
    lampEmissive: "#FFE09E",
    exposureComp: 0.32,
  },
}

export interface StudioLightingRig {
  sun: Light
  fillLight: Light
  apply(time: TimeOfDay, shell: BuiltRoomShell | null, items: readonly BuiltFurnitureNode[]): void
}

export const createLightingRig = (scene: Scene): StudioLightingRig => {
  const sun = Light.sun({
    direction: PRESETS.noon.sunDir,
    intensity: PRESETS.noon.sunIntensity,
    color: PRESETS.noon.sunColor,
    shadowsQuality: 2,
    shadowDistance: 16,
  })
  scene.add(sun)

  // Soft interior ceiling fill so shadowed wall corners stay readable and architectural
  const fillLight = Light.point({
    color: "#FFF4E4",
    intensity: 2600,
    range: 12,
  })
  fillLight.position = [0, 2.55, 0]
  scene.add(fillLight)

  const apply = (time: TimeOfDay, shell: BuiltRoomShell | null, items: readonly BuiltFurnitureNode[]): void => {
    const p = PRESETS[time]
    sun.direction = p.sunDir
    sun.color = p.sunColor
    sun.intensity = p.sunIntensity
    scene.environmentIntensity = p.envIntensity
    scene.skybox = p.skyColor
    scene.camera.exposureCompensation = p.exposureComp

    fillLight.intensity = time === "evening" ? 650 : time === "sunset" ? 1600 : 2100
    fillLight.color = time === "evening" ? "#8AA8DC" : "#FFF6EA"

    if (shell) {
      shell.windowPaneMat.uniforms.emissive =
        time === "evening"
          ? [0.07, 0.13, 0.26]
          : time === "sunset"
            ? [0.75, 0.42, 0.2]
            : time === "morning"
              ? [0.82, 0.72, 0.56]
              : [0.7, 0.8, 0.9]
      shell.windowPaneMat.color = p.windowEmissive
    }

    const lampOn = time === "evening" || time === "sunset"
    for (const node of items) {
      if (node.lampLight) {
        node.lampLight.intensity = lampOn ? p.lampIntensity : 0
      }
      if (node.lampShadeMat) {
        node.lampShadeMat.color = lampOn ? "#FFE7B8" : "#EFE1C8"
      }
      if (node.lampGlowNode) {
        node.lampGlowNode.visible = lampOn
      }
    }
  }

  return { sun, fillLight, apply }
}
