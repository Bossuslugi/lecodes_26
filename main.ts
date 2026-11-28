// Planiro 3D — Smart 3D & AR Room Architect built on LeCodes SDK
// Entry point (import-free LeCodes globals: Router, UIScreen, Scene, ARScene, Canvas, signal, theme, ...)

import { initAppState } from "./src/state/store"
import { createTabsShell } from "./src/ui/tabsShell"

initAppState()

const shell = createTabsShell()
Router.init(shell)
