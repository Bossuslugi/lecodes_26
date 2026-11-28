import type { ThemeMode } from "../domain/types"

const LIGHT_PALETTE = {
  bg: "#F6F4EF",
  surface: "#FFFFFF",
  surfaceAlt: "#ECE8DF",
  border: "#DFD9CD",
  text: "#17191C",
  textMuted: "#646972",
  accent: "#D95D39",
  accentSoft: "#FBEAE4",
  accentText: "#FFFFFF",
  success: "#1D8A56",
  successSoft: "#E5F5EC",
  warning: "#C97A10",
  warningSoft: "#FDF3E1",
  danger: "#C93636",
  dangerSoft: "#FCE8E8",
  hudBg: "#14171CE3",
  hudBorder: "#FFFFFF24",
  hudText: "#FFFFFF",
  hudMuted: "#C2C8D1",
  colorScheme: "light" as const,
}

const DARK_PALETTE = {
  bg: "#12151A",
  surface: "#1B2028",
  surfaceAlt: "#242B35",
  border: "#303846",
  text: "#F3F1EC",
  textMuted: "#9BA3AF",
  accent: "#EE6C45",
  accentSoft: "#3B241E",
  accentText: "#FFFFFF",
  success: "#2FB474",
  successSoft: "#183326",
  warning: "#E89B2D",
  warningSoft: "#382B16",
  danger: "#EE5A5A",
  dangerSoft: "#3B1C1E",
  hudBg: "#111419E6",
  hudBorder: "#FFFFFF28",
  hudText: "#FFFFFF",
  hudMuted: "#C2C8D1",
  colorScheme: "dark" as const,
}

export const colors = theme({
  ...LIGHT_PALETTE,
  "comfort-top": 12,
  "comfort-bottom": 16,
  "comfort-left": 16,
  "comfort-right": 16,
})

export const applyThemeMode = (mode: ThemeMode): void => {
  const palette = mode === "dark" ? DARK_PALETTE : LIGHT_PALETTE
  theme(palette)
}

export const getScoreTone = (score: number): { color: string; bg: string } => {
  if (score >= 80) return { color: colors.success, bg: colors.successSoft }
  if (score >= 55) return { color: colors.warning, bg: colors.warningSoft }
  return { color: colors.danger, bg: colors.dangerSoft }
}
