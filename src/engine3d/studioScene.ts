import {
  clamp,
  pickItemByRay,
  rayIntersectsFloor,
  snapItemPosition,
} from "../domain/geometry"
import type { ArSessionMode, CameraMode, TimeOfDay } from "../domain/types"
import { kindName, t } from "../i18n"
import {
  activeProjectSig,
  beginUndoBatch,
  canRedoSig,
  canUndoSig,
  deleteFurnitureItem,
  duplicateFurnitureItem,
  ergonomicsReportSig,
  projectRevisionSig,
  redoAction,
  selectedItemIdSig,
  selectedItemSig,
  settingsSig,
  undoAction,
  updateFurnitureItem,
} from "../state/store"
import { haptic } from "../theme/haptics"
import { colors, getScoreTone } from "../theme/tokens"
import { createStudioSheets } from "../ui/studioSheets"
import { ICONS, type IconSource } from "../ui/icons"
import { createArUnsupportedModal, launchArSession } from "./arStudio"
import { buildFurnitureNode, type BuiltFurnitureNode } from "./furnitureBuilder"
import { createLightingRig, type StudioLightingRig } from "./lightingRig"
import { buildRoomShell, type BuiltRoomShell } from "./roomBuilder"

const TIME_ORDER: readonly TimeOfDay[] = ["morning", "noon", "sunset", "evening"]
const CAM_ORDER: readonly CameraMode[] = ["orbit", "top", "walk"]

export interface StudioLaunchOptions {
  initialCamera?: CameraMode
  onJumpToBlueprint: () => void
}

/**
 * Opens the full-screen PBR 3D Room Studio (`Scene` + floating native `scene.widgets`).
 * Lazily boots the 3D Filament engine via `prepare3D()` so cold app launch stays instant (`// gl: defer`).
 */
export const openStudio3D = (opts: StudioLaunchOptions): void => {
  prepare3D()

  const cameraModeSig = signal<CameraMode>(opts.initialCamera ?? "orbit")
  const timeOfDaySig = signal<TimeOfDay>("noon")
  const gyroActiveSig = signal(false)
  const arUnsupportedOpenSig = signal(false)

  const scene = new Scene({
    skybox: "#EAE7E0",
    environmentIntensity: 30000,
    antialias: 4,
  })

  const lightingRig: StudioLightingRig = createLightingRig(scene)
  let roomShell: BuiltRoomShell | null = null
  let builtItems: BuiltFurnitureNode[] = []
  let lastBuiltSignature = ""

  // Orbital & first-person camera parameters
  let orbitYaw = 0.68 // radians
  let orbitPitch = 0.68 // radians above horizontal
  let orbitDist = 7.4
  let orbitTargetX = 0
  let orbitTargetZ = 0
  let walkYaw = 0
  let walkPitch = -0.12

  const syncCamera = (): void => {
    const mode = cameraModeSig.value
    const proj = activeProjectSig.value
    const maxSpan = Math.max(proj.room.width, proj.room.depth)

    if (mode === "top") {
      scene.camera.fov = 45
      scene.camera.position = [orbitTargetX, Math.max(5.5, maxSpan * 1.55), orbitTargetZ + 0.08]
      scene.camera.lookAt([orbitTargetX, 0, orbitTargetZ])
      roomShell?.updateCutaway(scene.camera.position, false)
      return
    }

    if (mode === "walk") {
      scene.camera.fov = 68
      const eyeY = 1.62
      scene.camera.position = [orbitTargetX * 0.25, eyeY, orbitTargetZ * 0.25 + proj.room.depth * 0.16]
      if (gyroActiveSig.value && device.motion.enabled) {
        scene.camera.quaternion = device.motion.attitude
      } else {
        scene.camera.eulerAngles = [(walkPitch * 180) / Math.PI, (walkYaw * 180) / Math.PI, 0]
      }
      roomShell?.updateCutaway(scene.camera.position, true)
      return
    }

    // Orbit 3D dollhouse mode
    scene.camera.fov = 48
    const dist = clamp(orbitDist, 3.2, Math.max(10, maxSpan * 2.5))
    const cosP = Math.cos(orbitPitch)
    const cx = orbitTargetX + Math.sin(orbitYaw) * cosP * dist
    const cy = Math.max(0.8, Math.sin(orbitPitch) * dist)
    const cz = orbitTargetZ + Math.cos(orbitYaw) * cosP * dist
    scene.camera.position = [cx, cy, cz]
    scene.camera.lookAt([orbitTargetX, 0.45, orbitTargetZ])
    roomShell?.updateCutaway(scene.camera.position, false)
  }

  const updateSelectionHighlights = (): void => {
    const selId = selectedItemIdSig.value
    const report = ergonomicsReportSig.value
    const errSet = new Set(report.errorItemIds)
    for (const b of builtItems) {
      b.selectionRing.visible = b.itemId === selId
      b.errorRing.visible = errSet.has(b.itemId)
    }
    if (roomShell) {
      roomShell.doorZoneMat.color = report.doorBlockedIds.length > 0 ? "#E5393566" : "#1D8A5638"
    }
  }

  const rebuildSceneGeometry = (): void => {
    const project = activeProjectSig.value
    const report = ergonomicsReportSig.value
    const evening = timeOfDaySig.value === "evening"

    // Signature of structural / geometry-affecting properties (excludes pure position/rotation moves)
    const sig = JSON.stringify({
      r: project.room,
      items: project.items.map((i) => [i.id, i.kind, i.width, i.depth, i.height, i.color, i.accentColor]),
    })

    if (sig === lastBuiltSignature && roomShell) {
      // Fast-path: update transforms in place (60 fps smooth dragging!)
      const byId = new Map(project.items.map((i) => [i.id, i]))
      for (const b of builtItems) {
        const it = byId.get(b.itemId)
        if (!it) continue
        b.root.position = [it.x, 0, it.z]
        b.root.eulerAngles = [0, it.rotationDeg, 0]
      }
      updateSelectionHighlights()
      return
    }

    lastBuiltSignature = sig
    if (roomShell) {
      scene.remove(roomShell.root)
      roomShell.root.destroy()
      roomShell = null
    }
    for (const b of builtItems) {
      scene.remove(b.root)
      b.root.destroy()
    }
    builtItems = []

    roomShell = buildRoomShell(project.room, report.doorBlockedIds.length > 0)
    scene.add(roomShell.root)

    for (const item of project.items) {
      const built = buildFurnitureNode(item, evening)
      scene.add(built.root)
      builtItems.push(built)
    }

    lightingRig.apply(timeOfDaySig.value, roomShell, builtItems)
    updateSelectionHighlights()
    syncCamera()
  }

  // Per-frame loop for smooth gyro look in walk mode
  class GyroUpdateSystem extends System<"studioGyro", Scene> {
    protected override update(): void {
      if (cameraModeSig.value === "walk" && gyroActiveSig.value && device.motion.enabled) {
        scene.camera.quaternion = device.motion.attitude
      }
    }
  }
  scene.system(GyroUpdateSystem)

  const setCameraMode = (next: CameraMode): void => {
    cameraModeSig.value = next
    haptic("selection")
    if (next === "walk") {
      if (device.motion.available) {
        device.motion
          .start({ frame: "world", interval: 1 / 60 })
          .then((ok) => {
            gyroActiveSig.value = ok
            if (ok) device.motion.recenter()
          })
          .catch(() => {
            gyroActiveSig.value = false
          })
      } else {
        gyroActiveSig.value = false
      }
    } else {
      if (device.motion.enabled) device.motion.stop()
      gyroActiveSig.value = false
    }
    syncCamera()
  }

  // ---- Direct 3D Touch Interaction (Tap pick + Drag selected item on floor + Orbit/Pinch camera) ----
  let draggingItemId: string | null = null
  let dragOffsetX = 0
  let dragOffsetZ = 0
  let dragLastCollisionCount = 0
  let touchMovedPx = 0

  scene.addEventListener("touchstart", (ev) => {
    touchMovedPx = 0
    const mode = cameraModeSig.value
    if (mode === "walk") return

    // Check if the finger landed on the currently selected item -> drag directly on floor!
    const selId = selectedItemIdSig.value
    if (selId) {
      const ray = scene.camera.getRay(ev.clientX, ev.clientY)
      const hitItem = pickItemByRay(ray.origin, ray.dir, activeProjectSig.value.items)
      if (hitItem && hitItem.id === selId) {
        const floorPt = rayIntersectsFloor(ray.origin, ray.dir, 0)
        if (floorPt) {
          draggingItemId = selId
          dragOffsetX = hitItem.x - floorPt.x
          dragOffsetZ = hitItem.z - floorPt.z
          dragLastCollisionCount = ergonomicsReportSig.value.collisions.length
          beginUndoBatch()
          haptic("selection")

          ev.track({
            onMove(m) {
              touchMovedPx += Math.hypot(m.deltaX, m.deltaY)
              if (!draggingItemId) return
              const moveRay = scene.camera.getRay(m.clientX, m.clientY)
              const pt = rayIntersectsFloor(moveRay.origin, moveRay.dir, 0)
              const current = activeProjectSig.value.items.find((i) => i.id === draggingItemId)
              if (!pt || !current) return
              const snapped = snapItemPosition(
                pt.x + dragOffsetX,
                pt.z + dragOffsetZ,
                current,
                activeProjectSig.value.room,
                settingsSig.value.snapCm,
              )
              if (snapped.x !== current.x || snapped.z !== current.z) {
                updateFurnitureItem(current.id, { x: snapped.x, z: snapped.z }, false)
                const nextCols = ergonomicsReportSig.value.collisions.length
                if (nextCols > dragLastCollisionCount) haptic("warning")
                dragLastCollisionCount = nextCols
              }
            },
            onEnd() {
              draggingItemId = null
            },
          })
          return
        }
      }
    }
  })

  // Tap selection (fires on clean tap without drag)
  scene.addEventListener("click", (ev) => {
    if (touchMovedPx > 10 || cameraModeSig.value === "walk") return
    const ray = scene.camera.getRay(ev.clientX, ev.clientY)
    const hit = pickItemByRay(ray.origin, ray.dir, activeProjectSig.value.items)
    if (hit) {
      selectedItemIdSig.value = hit.id
      haptic("selection")
    } else {
      selectedItemIdSig.value = null
    }
  })

  // Multi-touch Orbit / Zoom / Walk look gesture
  const gestureHandle = trackGesture(scene, {
    onMove(g) {
      if (draggingItemId) return
      touchMovedPx += Math.hypot(g.deltaX, g.deltaY)
      const mode = cameraModeSig.value

      if (mode === "walk") {
        walkYaw -= g.deltaX * 0.0055
        walkPitch = clamp(walkPitch - g.deltaY * 0.004, -0.7, 0.7)
        syncCamera()
        return
      }

      if (g.pointers >= 2) {
        orbitDist = clamp(orbitDist / g.scale, 3.0, 14.0)
        // Subtle pan on 2-finger drag
        orbitTargetX = clamp(orbitTargetX - g.deltaX * 0.004, -2.5, 2.5)
        orbitTargetZ = clamp(orbitTargetZ - g.deltaY * 0.004, -2.5, 2.5)
      } else if (mode === "orbit") {
        orbitYaw -= g.deltaX * 0.0085
        orbitPitch = clamp(orbitPitch + g.deltaY * 0.0065, 0.22, 1.38)
      } else if (mode === "top") {
        orbitTargetX = clamp(orbitTargetX - g.deltaX * 0.008, -2.5, 2.5)
        orbitTargetZ = clamp(orbitTargetZ - g.deltaY * 0.008, -2.5, 2.5)
      }
      syncCamera()
    },
  })

  // ---- Sheets & AR launch wiring ----
  const handleLaunchAr = (mode: ArSessionMode): void => {
    void launchArSession(mode, {
      onFallbackToGyro3D: () => setCameraMode("walk"),
      onOpenUnsupportedModal: () => {
        arUnsupportedOpenSig.value = true
      },
    })
  }

  const sheets = createStudioSheets({
    onLaunchAr: handleLaunchAr,
    onFocusItem: (itemId) => {
      const it = activeProjectSig.value.items.find((x) => x.id === itemId)
      if (it) {
        selectedItemIdSig.value = it.id
        orbitTargetX = it.x * 0.45
        orbitTargetZ = it.z * 0.45
        syncCamera()
      }
    },
  })

  const arUnsupportedModal = createArUnsupportedModal(arUnsupportedOpenSig, () => setCameraMode("walk"))

  // ---- Floating Native 3D HUD (scene.widgets) ----
  const hudPillBtn = (
    icon: IconSource,
    label: () => string,
    onClick: () => void,
    name: string,
    accent = false,
  ): UIButton =>
    UIButton(
      UIColumn(
        UIImage(icon).style({ width: 17, height: 17, tintColor: "#FFFFFF" }),
        UIText(label).style({ color: "#FFFFFF", fontSize: 10, fontWeight: 600, mt: 3 }),
      ).style({ alignItems: "center", justifyContent: "center" }),
    )
      .named(name)
      .style({
        flexGrow: 1,
        flexBasis: 0,
        bgColor: accent ? colors.accent : "transparent",
        borderRadius: 12,
        py: 8,
        px: 4,
        alignItems: "center",
        pointerEvents: "all",
        $pressed: { opacity: 0.78 },
      })
      .onClick(() => {
        haptic("selection")
        onClick()
      })

  const nudgeSelected = (dx: number, dz: number): void => {
    const it = selectedItemSig.value
    if (!it) return
    const snapped = snapItemPosition(
      it.x + dx,
      it.z + dz,
      it,
      activeProjectSig.value.room,
      0,
    )
    updateFurnitureItem(it.id, { x: snapped.x, z: snapped.z }, true)
    haptic("tick")
  }

  const hud = UIWidget(
    UIColumn(
      // TOP HUD BAR
      UIRow(
        UIButton(
          UIImage(assetIcon("lucide:arrow-left")).style({ width: 18, height: 18, tintColor: "#FFFFFF" }),
        )
          .named("studio-back-btn")
          .style({
            width: 38,
            height: 38,
            p: 0,
            borderRadius: 99,
            bgColor: colors.hudBg,
            borderColor: colors.hudBorder,
            borderWidth: 1,
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "all",
            $pressed: { opacity: 0.78 },
          })
          .onClick(() => {
            haptic("selection")
            Router.pop()
          }),

        // Live Ergonomics Score Pill (taps open Audit Sheet)
        UIButton(
          UIRow(
            UIImage(assetIcon("lucide:shield-check")).style({
              width: 15,
              height: 15,
              tintColor: () => getScoreTone(ergonomicsReportSig.value.score).color,
            }),
            UIText(() => `${ergonomicsReportSig.value.score}/100`).style({
              color: "#FFFFFF",
              fontSize: 13,
              fontWeight: 700,
            }),
          ).style({ alignItems: "center", gap: 6 }),
        )
          .named("studio-score-pill")
          .style({
            bgColor: colors.hudBg,
            borderColor: colors.hudBorder,
            borderWidth: 1,
            borderRadius: 999,
            px: 12,
            py: 8,
            pointerEvents: "all",
            $pressed: { opacity: 0.78 },
          })
          .onClick(() => {
            haptic("selection")
            sheets.openAudit()
          }),

        UISpacer(),

        // Undo / Redo pills
        UIButton(
          UIImage(assetIcon("lucide:undo-2")).style({
            width: 16,
            height: 16,
            tintColor: () => (canUndoSig.value ? "#FFFFFF" : "#FFFFFF55"),
          }),
        )
          .named("studio-undo-btn")
          .style({
            width: 36,
            height: 36,
            p: 0,
            borderRadius: 99,
            bgColor: colors.hudBg,
            borderColor: colors.hudBorder,
            borderWidth: 1,
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "all",
          })
          .onClick(() => {
            if (undoAction()) haptic("tick")
          }),

        UIButton(
          UIImage(assetIcon("lucide:redo-2")).style({
            width: 16,
            height: 16,
            tintColor: () => (canRedoSig.value ? "#FFFFFF" : "#FFFFFF55"),
          }),
        )
          .named("studio-redo-btn")
          .style({
            width: 36,
            height: 36,
            p: 0,
            borderRadius: 99,
            bgColor: colors.hudBg,
            borderColor: colors.hudBorder,
            borderWidth: 1,
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "all",
          })
          .onClick(() => {
            if (redoAction()) haptic("tick")
          }),
      ).style({ alignItems: "center", gap: 8, alignSelf: "stretch" }),

      // SECOND TOP STRIP: Camera Mode + Time-of-Day Lighting Cycler
      UIRow(
        UIButton(
          UIRow(
            UIImage(assetIcon("lucide:orbit")).style({ width: 14, height: 14, tintColor: colors.accent }),
            UIText(() => t(`cam_${cameraModeSig.value}`)).style({
              color: "#FFFFFF",
              fontSize: 12,
              fontWeight: 600,
            }),
          ).style({ alignItems: "center", gap: 6 }),
        )
          .named("studio-camera-cycle")
          .style({
            bgColor: colors.hudBg,
            borderColor: colors.hudBorder,
            borderWidth: 1,
            borderRadius: 999,
            px: 12,
            py: 7,
            pointerEvents: "all",
            $pressed: { opacity: 0.8 },
          })
          .onClick(() => {
            const nextIdx = (CAM_ORDER.indexOf(cameraModeSig.value) + 1) % CAM_ORDER.length
            setCameraMode(CAM_ORDER[nextIdx]!)
          }),

        UIButton(
          UIRow(
            UIBox(() => [
              UIImage(
                timeOfDaySig.value === "evening"
                  ? ICONS.moon
                  : timeOfDaySig.value === "sunset"
                    ? ICONS.sunset
                    : ICONS.sun,
              ).style({ width: 14, height: 14, tintColor: "#FFCA6B" }),
            ]),
            UIText(() => t(`light_${timeOfDaySig.value}`)).style({
              color: "#FFFFFF",
              fontSize: 12,
              fontWeight: 600,
            }),
          ).style({ alignItems: "center", gap: 6 }),
        )
          .named("studio-light-cycle")
          .style({
            bgColor: colors.hudBg,
            borderColor: colors.hudBorder,
            borderWidth: 1,
            borderRadius: 999,
            px: 12,
            py: 7,
            pointerEvents: "all",
            $pressed: { opacity: 0.8 },
          })
          .onClick(() => {
            const nextIdx = (TIME_ORDER.indexOf(timeOfDaySig.value) + 1) % TIME_ORDER.length
            timeOfDaySig.value = TIME_ORDER[nextIdx]!
            lightingRig.apply(timeOfDaySig.value, roomShell, builtItems)
            haptic("selection")
          }),

        UISpacer(),

        // Recenter gyro button when in Walk mode
        UIBox(() => {
          if (cameraModeSig.value !== "walk") return []
          return [
            UIButton(
              UIText(() => (gyroActiveSig.value ? t("hudRecenter") : t("hudGyroTouch"))).style({
                color: "#FFFFFF",
                fontSize: 11,
                fontWeight: 700,
              }),
            )
              .named("studio-gyro-recenter")
              .style({
                bgColor: colors.accent,
                borderRadius: 999,
                px: 11,
                py: 7,
                pointerEvents: "all",
              })
              .onClick(() => {
                if (gyroActiveSig.value) device.motion.recenter()
                else {
                  walkYaw = 0
                  walkPitch = -0.1
                  syncCamera()
                }
                haptic("selection")
              }),
          ]
        }),
      ).style({ alignItems: "center", gap: 8, mt: 8, alignSelf: "stretch" }),

      UISpacer(),

      // CONTEXTUAL SELECTION BAR (when an item is tapped in 3D)
      UIColumn(() => {
        const sel = selectedItemSig.value
        if (!sel) {
          return [
            UIBox(
              UIText(() => (cameraModeSig.value === "walk" ? t("studioWalkHint") : t("studioHint"))).style({
                color: "#FFFFFFD6",
                fontSize: 11,
                textAlign: "center",
              }),
            ).style({
              bgColor: "#14171CB8",
              borderRadius: 999,
              px: 12,
              py: 5,
              alignSelf: "center",
              mb: 10,
            }),
          ]
        }

        const isErr = ergonomicsReportSig.value.errorItemIds.includes(sel.id)
        return [
          UIColumn(
            UIRow(
              UIColumn(
                UIText(() => kindName(sel.kind)).style({
                  color: "#FFFFFF",
                  fontSize: 13,
                  fontWeight: 700,
                }),
                UIText(
                  `${Math.round(sel.width * 100)}×${Math.round(sel.depth * 100)} ${t("cmUnit")} · ${Math.round(sel.rotationDeg)}°`,
                ).style({
                  color: isErr ? "#FF8080" : colors.hudMuted,
                  fontSize: 11,
                }),
              ).style({ flexGrow: 1 }),

              // Precision 15cm Nudge D-pad buttons for effortless fine alignment on small screens
              UIRow(
                ...(
                  [
                    [ICONS.arrowLeft, -0.15, 0],
                    [ICONS.arrowUp, 0, -0.15],
                    [ICONS.arrowDown, 0, 0.15],
                    [ICONS.arrowRight, 0.15, 0],
                  ] as const
                ).map(([ic, dx, dz]) =>
                  UIButton(UIImage(ic).style({ width: 13, height: 13, tintColor: "#FFFFFF" }))
                    .style({
                      width: 28,
                      height: 28,
                      borderRadius: 8,
                      bgColor: "#FFFFFF18",
                      alignItems: "center",
                      justifyContent: "center",
                      pointerEvents: "all",
                    })
                    .onClick(() => nudgeSelected(dx, dz)),
                ),
              ).style({ gap: 4 }),

              UIButton(UIImage(assetIcon("lucide:x")).style({ width: 15, height: 15, tintColor: "#FFFFFFAA" }))
                .style({ p: 6, ml: 4, pointerEvents: "all" })
                .onClick(() => {
                  selectedItemIdSig.value = null
                }),
            ).style({ alignItems: "center", mb: 8 }),

            UIRow(
              hudPillBtn(
                ICONS.rotateCw,
                () => t("selRotate"),
                () => {
                  updateFurnitureItem(sel.id, { rotationDeg: sel.rotationDeg + 45 })
                  haptic("tick")
                },
                "sel-rotate-btn",
              ),
              hudPillBtn(ICONS.sliders, () => t("selEdit"), () => sheets.openInspector(), "sel-edit-btn"),
              hudPillBtn(ICONS.scan, () => t("selAr11"), () => handleLaunchAr("item"), "sel-ar-btn"),
              hudPillBtn(
                ICONS.copy,
                () => t("selDuplicate"),
                () => {
                  duplicateFurnitureItem(sel.id)
                  haptic("medium")
                },
                "sel-dup-btn",
              ),
              hudPillBtn(
                ICONS.trash,
                () => t("selDelete"),
                () => {
                  deleteFurnitureItem(sel.id)
                  haptic("rigid")
                },
                "sel-del-btn",
              ),
            ).style({ gap: 4 }),
          ).style({
            bgColor: colors.hudBg,
            borderColor: isErr ? "#FF5A5A" : colors.hudBorder,
            borderWidth: 1,
            borderRadius: 16,
            p: 10,
            mb: 10,
            alignSelf: "stretch",
            pointerEvents: "all",
          }),
        ]
      }).style({ alignSelf: "stretch" }),

      // BOTTOM STUDIO DOCK
      UIRow(
        hudPillBtn(ICONS.plus, () => t("hudAdd"), () => sheets.openCatalog(), "hud-add-btn", true),
        hudPillBtn(ICONS.shieldCheck, () => t("hudAudit"), () => sheets.openAudit(), "hud-audit-btn"),
        hudPillBtn(ICONS.sparkles, () => t("hudAi"), () => sheets.openAi(), "hud-ai-btn"),
        hudPillBtn(ICONS.box, () => t("hudAr"), () => sheets.openArPicker(), "hud-ar-btn"),
        hudPillBtn(
          ICONS.blueprint,
          () => t("hudPlan"),
          () => {
            Router.pop()
            opts.onJumpToBlueprint()
          },
          "hud-plan-btn",
        ),
      ).style({
        bgColor: colors.hudBg,
        borderColor: colors.hudBorder,
        borderWidth: 1,
        borderRadius: 18,
        p: 6,
        gap: 4,
        alignSelf: "stretch",
        pointerEvents: "all",
      }),
    ).style({
      flexGrow: 1,
      pt: "comfort-top",
      pb: "comfort-bottom",
      px: 14,
      pointerEvents: "none",
    }),
  ).style({ top: 0, right: 0, bottom: 0, left: 0, pointerEvents: "none" })

  scene.widgets(hud, ...sheets.widgets, arUnsupportedModal)

  // Reactive sync between store & 3D scene
  const disposeSync = effect(() => {
    void projectRevisionSig.value
    void selectedItemIdSig.value
    rebuildSceneGeometry()
  })

  // Cleanup sensors and effects when leaving the 3D studio
  scene.onClose(() => {
    disposeSync()
    gestureHandle.remove()
    if (device.motion.enabled) device.motion.stop()
  })

  rebuildSceneGeometry()
  if (opts.initialCamera === "walk") {
    setCameraMode("walk")
  }
  Router.push(scene)
}
