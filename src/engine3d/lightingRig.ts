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
    sunColor: "#FFAD6E",
    sunIntensity: 68000,
    envIntensity: 17000,
    skyColor: "#2B262B",
    windowEmissive: "#FFB878",
    lampIntensity: 2800,
    lampEmissive: "#FFD094",
    exposureComp: 0.45,
  },
  evening: {
    sunDir: [0.25, -0.75, -0.6],
    sunColor: "#7FA1D9",
    sunIntensity: 14000,
    envIntensity: 8500,
    skyColor: "#141822",
    windowEmissive: "#2D4266",
    lampIntensity: 6200,
    lampEmissive: "#FFE0AE",
    exposureComp: 0.85,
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

    fillLight.intensity = time === "evening" ? 3800 : time === "sunset" ? 2800 : 2100
    fillLight.color = time === "evening" ? "#FFD9A6" : "#FFF6EA"

    if (shell) {
      shell.windowPaneMat.uniforms.emissive = [0.7, 0.8, 0.9]
      shell.windowPaneMat.color = p.windowEmissive
    }

    for (const node of items) {
      if (node.lampLight) {
        node.lampLight.intensity = p.lampIntensity
      }
      if (node.lampShadeMat) {
        node.lampShadeMat.color = time === "evening" || time === "sunset" ? "#FFF0D6" : "#EFE1C8"
      }
    }
  }

  return { sun, fillLight, apply }
}
