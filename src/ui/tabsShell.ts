import { openStudio3D } from "../engine3d/studioScene"
import { currentLanguage, t, type TranslationKey } from "../i18n"
import { haptic } from "../theme/haptics"
import { createBlueprintScreen } from "./blueprintScreen"
import { createCatalogScreen } from "./catalogScreen"
import { ICONS } from "./icons"
import { createProjectsScreen } from "./projectsScreen"
import { createSettingsScreen } from "./settingsScreen"

const TAB_LABEL_KEYS: readonly TranslationKey[] = [
  "tabProjects",
  "tabCatalog",
  "tabBlueprint",
  "tabSettings",
]

/**
 * Main 4-tab application shell using `UITabs(..., { bar: "system" })`.
 * On iOS 26+ renders the native Liquid Glass tab bar (`UIGlassTabBarNode`);
 * on Android, iOS < 26, Web and Headless falls back seamlessly to the themed drawn bar.
 */
export const createTabsShell = (): UITabs<"system"> => {
  let tabsRef: UITabs<"system"> | null = null

  const launchStudio = (walkMode = false): void => {
    openStudio3D({
      initialCamera: walkMode ? "walk" : "orbit",
      onJumpToBlueprint: () => {
        tabsRef?.select("blueprint")
      },
    })
  }

  const projectsScreen = createProjectsScreen({ onOpenStudio3D: launchStudio })
  const catalogScreen = createCatalogScreen({ onOpenStudio3D: () => launchStudio(false) })
  const blueprintScreen = createBlueprintScreen({ onOpenStudio3D: () => launchStudio(false) })
  const settingsScreen = createSettingsScreen()

  const tabs = UITabs(
    {
      projects: {
        label: t("tabProjects"),
        icon: ICONS.home,
        screen: projectsScreen,
      },
      catalog: {
        label: t("tabCatalog"),
        icon: ICONS.catalog,
        screen: catalogScreen,
      },
      blueprint: {
        label: t("tabBlueprint"),
        icon: ICONS.blueprint,
        screen: blueprintScreen,
      },
      settings: {
        label: t("tabSettings"),
        icon: ICONS.settings,
        screen: settingsScreen,
      },
    },
    { bar: "system" },
  )

  tabsRef = tabs
  tabs.named("planiro-shell")
  tabs.onSelect(() => {
    haptic("selection")
  })

  // Keep bottom tab labels synchronized when switching RU <-> EN live in Settings
  effect(() => {
    void currentLanguage.value
    const bar = tabs.bar as unknown as { children?: Array<{ children?: Array<{ type?: string; text?: string }> }> }
    if (!bar?.children) return
    bar.children.forEach((btn, idx) => {
      const key = TAB_LABEL_KEYS[idx]
      if (!key || !btn?.children) return
      const textNode = btn.children.find((ch) => ch?.type === "text")
      if (textNode) textNode.text = t(key)
    })
  })

  return tabs
}
