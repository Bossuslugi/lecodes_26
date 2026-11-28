import { getCatalogSpec } from "../domain/catalog"
import type { ArSessionMode, FurnitureItem } from "../domain/types"
import { kindName, t } from "../i18n"
import { activeProjectSig, selectedItemSig, updateActiveRoomSpec } from "../state/store"
import { haptic } from "../theme/haptics"
import { colors } from "../theme/tokens"
import { buildFurnitureNode } from "./furnitureBuilder"
import { buildRoomShell } from "./roomBuilder"

export interface ArLaunchCallbacks {
  onFallbackToGyro3D: () => void
  onOpenUnsupportedModal: () => void
}

const buildTapePin = (color: string): Node => {
  const n = new Node()
  const mat = Material.unlit({ color })
  const base = Mesh.cylinder({ radius: 0.025, edges: 16, scale: [1, 0.012, 1], position: [0, 0.006, 0], material: mat })
  const head = Mesh.sphere({ radius: 0.022, widthSegments: 12, heightSegments: 10, position: [0, 0.055, 0], material: mat })
  const stem = Mesh.cylinder({ radius: 0.006, edges: 12, scale: [1, 0.05, 1], position: [0, 0.028, 0], material: mat })
  n.add(base, stem, head)
  return n
}

/**
 * Launch native ARKit / ARCore session (`ARScene`) in one of three practical product modes:
 * - "diorama": 1:10 tabletop 3D miniature of the entire active room (perfect for desk demos!)
 * - "item":    1:1 true physical scale placement of the selected furniture piece on the real floor
 * - "tape":    AR Laser Tape Measure (tap Point A -> Point B -> apply cm directly to room width/depth)
 */
export const launchArSession = async (
  mode: ArSessionMode,
  callbacks: ArLaunchCallbacks,
): Promise<void> => {
  if (!ARScene.supported) {
    haptic("warning")
    callbacks.onOpenUnsupportedModal()
    return
  }

  try {
    prepare3D()
  } catch {
    callbacks.onOpenUnsupportedModal()
    return
  }

  const project = activeProjectSig.value
  const nonDecorFallback = project.items.find((i) => !getCatalogSpec(i.kind).isFloorDecor) ?? project.items[0] ?? null
  const targetItem: FurnitureItem | null =
    mode === "item" ? (selectedItemSig.value ?? nonDecorFallback) : null

  const arScene = new ARScene({
    mode: "world",
    rootDistance: mode === "diorama" ? 0.75 : 1.5,
    environmentIntensity: 22000,
  })
  arScene.showPlanes = true

  // Shadows disabled in AR to keep 60fps camera tracking smooth on mobile GPUs
  const sun = Light.sun({
    direction: [-0.35, -0.85, 0.4],
    intensity: 85000,
    color: "#FFFBF2",
    shadowsQuality: 0,
  })
  arScene.add(sun)

  const placedSig = signal(false)
  const planesFoundSig = signal(0)
  const tapeDistMSig = signal<number | null>(null)
  const tapeStepSig = signal<0 | 1 | 2>(0)

  let activeAnchor: Anchor | null = null
  let controlsHandle: { remove(): void } | null = null
  let contentNode: Node | null = null
  let tapePointA: Vec3 | null = null
  let tapePinA: Node | null = null
  let tapePinB: Node | null = null
  let tapeBar: Mesh | null = null

  const clearPlaced = (): void => {
    controlsHandle?.remove()
    controlsHandle = null
    activeAnchor?.remove()
    activeAnchor = null
    contentNode = null
    if (tapePinA) {
      arScene.remove(tapePinA)
      tapePinA = null
    }
    if (tapePinB) {
      arScene.remove(tapePinB)
      tapePinB = null
    }
    if (tapeBar) {
      arScene.remove(tapeBar)
      tapeBar = null
    }
    tapePointA = null
    tapeStepSig.value = 0
    tapeDistMSig.value = null
    placedSig.value = false
  }

  const placeContentAtPose = (pose: ARPoseLike): void => {
    clearPlaced()
    const anchor = arScene.anchor(pose)
    activeAnchor = anchor
    const holder = new Node()

    if (mode === "diorama") {
      const shell = buildRoomShell(project.room, false)
      // Lower front walls slightly for tabletop architectural inspection
      shell.walls.south.scale = [1, 0.14, 1]
      shell.walls.east.scale = [1, 0.14, 1]
      holder.add(shell.root)
      for (const item of project.items) {
        const built = buildFurnitureNode(item, false, true)
        holder.add(built.root)
      }
      holder.scale = 0.1 // 1:10 architectural scale model
      anchor.add(holder)
      controlsHandle = arScene.addControls(holder, { minScale: 0.04, maxScale: 0.32 })
    } else if (mode === "item" && targetItem) {
      const built = buildFurnitureNode({ ...targetItem, x: 0, z: 0, rotationDeg: 0 }, false, true)
      holder.add(built.root)
      holder.scale = 1.0 // True 1:1 physical metres
      anchor.add(holder)
      controlsHandle = arScene.addControls(holder, { minScale: 0.7, maxScale: 1.3 })
    }

    contentNode = holder
    placedSig.value = true
    arScene.showPlanes = false
    haptic("medium")
  }

  const handleTapeTap = (point: Vec3): void => {
    if (tapeStepSig.value === 2) {
      clearPlaced()
    }
    if (tapeStepSig.value === 0) {
      tapePointA = point
      tapePinA = buildTapePin("#EE6C45")
      tapePinA.position = point
      arScene.add(tapePinA)
      tapeStepSig.value = 1
      haptic("selection")
      return
    }
    if (tapeStepSig.value === 1 && tapePointA) {
      const pB = point
      tapePinB = buildTapePin("#2FB474")
      tapePinB.position = pB
      arScene.add(tapePinB)

      const dist = tapePointA.distanceTo(pB)
      tapeDistMSig.value = dist
      const mid = new Vec3(
        (tapePointA.x + pB.x) * 0.5,
        (tapePointA.y + pB.y) * 0.5 + 0.02,
        (tapePointA.z + pB.z) * 0.5,
      )
      const dx = pB.x - tapePointA.x
      const dz = pB.z - tapePointA.z
      const yawDeg = (Math.atan2(dx, dz) * 180) / Math.PI
      const barMat = Material.unlit({ color: "#EE6C45" })
      tapeBar = Mesh.box({
        size: [0.014, 0.014, Math.max(0.02, dist)],
        position: mid,
        eulerAngles: [0, yawDeg, 0],
        material: barMat,
      })
      arScene.add(tapeBar)
      tapeStepSig.value = 2
      haptic("success")
    }
  }

  let hitTestBusy = false

  const placeInFrontFallback = (): void => {
    const firstPlane = arScene.planes[0]
    if (firstPlane) {
      placeContentAtPose({
        position: firstPlane.center,
        rotation: [0, 0, 0, 1],
      })
      return
    }
    // Instant world-space fallback right in front of the viewer if plane detection hasn't locked yet
    const camPos = arScene.camera.position
    const dist = mode === "diorama" ? 0.85 : 1.7
    const floorY = camPos.y - (mode === "diorama" ? 0.35 : 0.95)
    placeContentAtPose({
      position: new Vec3(camPos.x, floorY, camPos.z - dist),
      rotation: [0, 0, 0, 1],
    })
  }

  arScene.addEventListener("plane", () => {
    const count = arScene.planes.length
    if (count !== planesFoundSig.value) {
      planesFoundSig.value = count
    }
  })

  // Tap on camera surface triggers AR hitTest for placement or tape points
  arScene.addEventListener("click", (ev) => {
    if (hitTestBusy) return
    if (mode !== "tape" && placedSig.value) return
    hitTestBusy = true
    arScene
      .hitTest(ev.clientX, ev.clientY, "any")
      .then((hits) => {
        const hit = hits[0]
        if (!hit) {
          if (mode !== "tape") {
            placeInFrontFallback()
          }
          return
        }
        if (mode === "tape") {
          handleTapeTap(hit.pose.position)
        } else {
          placeContentAtPose(hit.pose)
        }
      })
      .catch(() => {
        if (mode !== "tape") placeInFrontFallback()
      })
      .finally(() => {
        hitTestBusy = false
      })
  })

  // Floating native AR HUD over camera feed
  const statusText = computed(() => {
    if (mode === "tape") {
      if (tapeStepSig.value === 0) return t("arHintTapeA")
      if (tapeStepSig.value === 1) return t("arHintTapeB")
      const dist = tapeDistMSig.value ?? 0
      return t("arTapeDistance", { cm: Math.round(dist * 100), m: dist.toFixed(2) })
    }
    if (placedSig.value) return t("arHintPlaced")
    if (planesFoundSig.value === 0) return t("arHintScanning")
    if (mode === "diorama") return t("arHintPlaceDiorama")
    return t("arHintPlaceItem", { name: targetItem ? kindName(targetItem.kind) : "" })
  })

  const modeBadgeLabel =
    mode === "diorama"
      ? t("arModeDioramaTitle")
      : mode === "item"
        ? targetItem
          ? `${kindName(targetItem.kind)} · ${Math.round(targetItem.width * 100)}×${Math.round(targetItem.depth * 100)} ${t("cmUnit")}`
          : t("arModeItemTitle")
        : t("arModeTapeTitle")

  const arHud = UIWidget(
    UIColumn(
      // Top bar
      UIRow(
        UIButton(
          UIRow(
            UIImage(assetIcon("lucide:arrow-left")).style({ width: 16, height: 16, tintColor: "#FFFFFF" }),
            UIText(() => t("arBackTo3D")).style({ color: "#FFFFFF", fontSize: 13, fontWeight: 600 }),
          ).style({ alignItems: "center", gap: 6 }),
        )
          .named("ar-close-btn")
          .style({
            bgColor: colors.hudBg,
            borderColor: colors.hudBorder,
            borderWidth: 1,
            borderRadius: 999,
            px: 14,
            py: 9,
            pointerEvents: "all",
            $pressed: { opacity: 0.78 },
          })
          .onClick(() => {
            haptic("selection")
            Router.pop()
          }),
        UISpacer(),
        UIBox(
          UIText(modeBadgeLabel).style({ color: "#FFFFFF", fontSize: 12, fontWeight: 700 }),
        ).style({
          bgColor: colors.hudBg,
          borderColor: colors.hudBorder,
          borderWidth: 1,
          borderRadius: 999,
          px: 12,
          py: 8,
        }),
      ).style({ alignItems: "center", alignSelf: "stretch" }),

      UISpacer(),

      // Bottom guidance & controls
      UIColumn(
        UIBox(
          UIText(() => statusText.value).style({
            color: "#FFFFFF",
            fontSize: 13,
            fontWeight: 600,
            textAlign: "center",
          }),
        ).style({
          bgColor: colors.hudBg,
          borderColor: colors.hudBorder,
          borderWidth: 1,
          borderRadius: 14,
          px: 16,
          py: 10,
          alignSelf: "center",
        }),

        // Action row (Reset / Apply Tape Dimension)
        UIRow(() => {
          const btns: UINodeChild[] = []
          if (mode === "tape" && tapeStepSig.value === 2 && tapeDistMSig.value !== null) {
            const clampedM = Math.max(2.2, Math.min(9.0, Math.round(tapeDistMSig.value * 20) / 20))
            const cmVal = Math.round(clampedM * 100)
            btns.push(
              UIButton(UIText(() => t("arApplyWidth")).style({ color: "#FFFFFF", fontSize: 13, fontWeight: 700 }))
                .named("ar-tape-apply-width")
                .style({
                  bgColor: colors.accent,
                  borderRadius: 12,
                  px: 14,
                  py: 11,
                  pointerEvents: "all",
                  $pressed: { opacity: 0.8 },
                })
                .onClick(() => {
                  updateActiveRoomSpec({ width: clampedM })
                  haptic("success")
                  toast(t("arMeasurementApplied", { cm: cmVal }))
                  Router.pop()
                }),
              UIButton(UIText(() => t("arApplyDepth")).style({ color: "#FFFFFF", fontSize: 13, fontWeight: 700 }))
                .named("ar-tape-apply-depth")
                .style({
                  bgColor: colors.success,
                  borderRadius: 12,
                  px: 14,
                  py: 11,
                  pointerEvents: "all",
                  $pressed: { opacity: 0.8 },
                })
                .onClick(() => {
                  updateActiveRoomSpec({ depth: clampedM })
                  haptic("success")
                  toast(t("arMeasurementApplied", { cm: cmVal }))
                  Router.pop()
                }),
            )
          }
          if (mode !== "tape" && !placedSig.value) {
            btns.push(
              UIButton(UIText(() => t("arPlaceHereBtn")).style({ color: "#FFFFFF", fontSize: 13, fontWeight: 700 }))
                .named("ar-place-here-btn")
                .style({
                  bgColor: colors.accent,
                  borderRadius: 12,
                  px: 16,
                  py: 11,
                  pointerEvents: "all",
                  $pressed: { opacity: 0.8 },
                })
                .onClick(() => {
                  placeInFrontFallback()
                }),
            )
          }
          if (placedSig.value || tapeStepSig.value > 0) {
            btns.push(
              UIButton(UIText(() => t("arReset")).style({ color: "#FFFFFF", fontSize: 13, fontWeight: 600 }))
                .named("ar-reset-btn")
                .style({
                  bgColor: colors.hudBg,
                  borderColor: colors.hudBorder,
                  borderWidth: 1,
                  borderRadius: 12,
                  px: 14,
                  py: 11,
                  pointerEvents: "all",
                  $pressed: { opacity: 0.8 },
                })
                .onClick(() => {
                  clearPlaced()
                  arScene.showPlanes = true
                  haptic("selection")
                }),
            )
          }
          return btns
        }).style({ justifyContent: "center", gap: 10, mt: 10 }),
      ).style({ alignItems: "center", alignSelf: "stretch" }),
    ).style({
      flexGrow: 1,
      pt: "comfort-top",
      pb: "comfort-bottom",
      px: 16,
      pointerEvents: "none",
    }),
  ).style({ top: 0, right: 0, bottom: 0, left: 0, pointerEvents: "none" })

  arScene.widgets(arHud)

  arScene.addEventListener("end", () => {
    clearPlaced()
  })

  try {
    // Pass AR open options before Router.push calls _prepare()
    await arScene.open({
      planes: "horizontal",
      followLight: true,
      autoFocus: true,
    })
    void contentNode
  } catch {
    clearPlaced()
    haptic("warning")
    callbacks.onOpenUnsupportedModal()
  }
}

export const createArUnsupportedModal = (
  openSig: Signal<boolean>,
  onOpenGyro3D: () => void,
): UIModal =>
  UIModal(
    UIColumn(
      UIRow(
        UIBox(
          UIImage(assetIcon("lucide:box")).style({ width: 22, height: 22, tintColor: colors.accent }),
        ).style({
          width: 44,
          height: 44,
          borderRadius: 12,
          bgColor: colors.accentSoft,
          alignItems: "center",
          justifyContent: "center",
        }),
        UIColumn(
          UIText(() => t("arUnsupportedTitle")).style({
            color: colors.text,
            fontSize: 17,
            fontWeight: 700,
          }),
        ).style({ flexGrow: 1, flexShrink: 1 }),
      ).style({ alignItems: "center", gap: 12 }),

      UIText(() => t("arUnsupportedBody")).style({
        color: colors.textMuted,
        fontSize: 13,
        lineHeight: 20,
        mt: 12,
      }),

      UIButton(
        UIRow(
          UIImage(assetIcon("lucide:compass")).style({ width: 16, height: 16, tintColor: "#FFFFFF" }),
          UIText(() => t("arFallbackGyroBtn")).style({ color: "#FFFFFF", fontSize: 14, fontWeight: 700 }),
        ).style({ alignItems: "center", justifyContent: "center", gap: 8 }),
      )
        .named("ar-fallback-gyro-btn")
        .style({
          bgColor: colors.accent,
          borderRadius: 12,
          py: 13,
          px: 16,
          mt: 18,
          alignSelf: "stretch",
          alignItems: "center",
          $pressed: { opacity: 0.82 },
        })
        .onClick(() => {
          openSig.value = false
          haptic("selection")
          onOpenGyro3D()
        }),

      UIButton(UIText(() => t("close")).style({ color: colors.textMuted, fontSize: 14, fontWeight: 600 }))
        .named("ar-fallback-close-btn")
        .style({
          bgColor: colors.surfaceAlt,
          borderRadius: 12,
          py: 11,
          mt: 8,
          alignSelf: "stretch",
          alignItems: "center",
          $pressed: { opacity: 0.8 },
        })
        .onClick(() => {
          openSig.value = false
        }),
    ).style({
      bgColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 20,
      p: 20,
    }),
  )
    .style({ left: 20, right: 20 })
    .bindShow(openSig)
    .onDismiss(() => {
      openSig.value = false
    })
