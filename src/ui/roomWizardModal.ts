import { generateRoomWithAi, importRoomFromBlueprintImage } from "../ai/advisorClient"
import { WALL_PALETTE } from "../domain/catalog"
import type { FloorStyle, RoomShape, WallSide } from "../domain/types"
import { t } from "../i18n"
import { activeProjectSig, createRoomProject, settingsSig, updateActiveRoomSpec } from "../state/store"
import { haptic } from "../theme/haptics"
import { colors } from "../theme/tokens"
import { PrimaryButton, SecondaryButton, SegmentedControl, SheetHandle, StepperRow } from "./components"
import { ICONS } from "./icons"

export interface RoomWizardController {
  sheet: UIBottomSheet
  openCreate(): void
  openEdit(): void
}

export const createRoomWizard = (onOpenStudio3D: () => void): RoomWizardController => {
  const openSig = signal(false)
  const modeSig = signal<"create" | "edit">("create")

  // Plain strings (not signals) for text inputs so typing never triggers reactive layout rebuilds / keyboard lag
  let nameText = ""
  let aiBriefText = ""

  const widthCmSig = signal(420)
  const depthCmSig = signal(380)
  const heightCmSig = signal(270)
  const shapeSig = signal<RoomShape>("rect")
  const budgetRubSig = signal(160000)
  const wallColorSig = signal<string>(WALL_PALETTE[0]!)
  const floorStyleSig = signal<FloorStyle>("oak")
  const windowWallSig = signal<WallSide>("north")
  const windowOffsetSig = signal<number>(0.5)
  const doorWallSig = signal<WallSide>("south")
  const doorOffsetSig = signal<number>(0.25)
  const aiBusySig = signal(false)
  const bpBusySig = signal(false)
  const aiErrorSig = signal<string | null>(null)

  const nameInput = UIInput()
    .named("wizard-room-name")
    .style({
      bgColor: colors.surfaceAlt,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      px: 14,
      py: 11,
      color: colors.text,
      fontSize: 14,
      placeholder: t("roomNamePlaceholder"),
      placeholderColor: colors.textMuted,
      alignSelf: "stretch",
    })
    .onChange((val) => {
      nameText = val
    })

  const aiBriefInput = UIInput()
    .named("wizard-ai-brief")
    .style({
      bgColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 11,
      px: 12,
      py: 10,
      color: colors.text,
      fontSize: 13,
      placeholder: t("wizardAiPlaceholder"),
      placeholderColor: colors.textMuted,
      alignSelf: "stretch",
      mb: 8,
    })
    .onChange((val) => {
      aiBriefText = val
      if (aiErrorSig.value) aiErrorSig.value = null
    })

  const openCreate = (): void => {
    modeSig.value = "create"
    const defName = t("roomNamePlaceholder").replace(/^Например,\s*|^e\.g\.,\s*/i, "")
    nameText = defName
    nameInput.value = defName
    widthCmSig.value = 420
    depthCmSig.value = 380
    heightCmSig.value = 270
    shapeSig.value = "rect"
    budgetRubSig.value = 160000
    wallColorSig.value = WALL_PALETTE[0]!
    floorStyleSig.value = "oak"
    windowWallSig.value = "north"
    windowOffsetSig.value = 0.5
    doorWallSig.value = "south"
    doorOffsetSig.value = 0.25
    aiBriefText = ""
    aiBriefInput.value = ""
    aiBusySig.value = false
    bpBusySig.value = false
    aiErrorSig.value = null
    openSig.value = true
  }

  const openEdit = (): void => {
    const p = activeProjectSig.value
    modeSig.value = "edit"
    nameText = p.name
    nameInput.value = p.name
    widthCmSig.value = Math.round(p.room.width * 100)
    depthCmSig.value = Math.round(p.room.depth * 100)
    heightCmSig.value = Math.round(p.room.height * 100)
    shapeSig.value = p.room.shape ?? "rect"
    budgetRubSig.value = p.targetBudgetRub
    wallColorSig.value = p.room.wallColor
    floorStyleSig.value = p.room.floorStyle
    windowWallSig.value = p.room.window.wall
    windowOffsetSig.value = p.room.window.offset < 0.38 ? 0.25 : p.room.window.offset > 0.62 ? 0.75 : 0.5
    doorWallSig.value = p.room.door.wall
    doorOffsetSig.value = p.room.door.offset < 0.38 ? 0.25 : p.room.door.offset > 0.62 ? 0.75 : 0.5
    aiErrorSig.value = null
    openSig.value = true
  }

  const submitWithAi = async (): Promise<void> => {
    if (aiBusySig.value || bpBusySig.value) return
    aiBusySig.value = true
    aiErrorSig.value = null
    haptic("selection")
    try {
      const width = Math.max(2.2, Math.min(9.0, widthCmSig.value / 100))
      const depth = Math.max(2.2, Math.min(9.0, depthCmSig.value / 100))
      const height = Math.max(2.3, Math.min(3.8, heightCmSig.value / 100))
      const res = await generateRoomWithAi(
        {
          language: settingsSig.value.language,
          prompt: aiBriefText.trim() || nameText.trim() || t("wizardAiChipBedroom"),
          roomWidthM: width,
          roomDepthM: depth,
          roomHeightM: height,
          doorWall: doorWallSig.value,
          windowWall: windowWallSig.value,
          targetBudgetRub: budgetRubSig.value,
        },
        settingsSig.value.aiMode,
      )
      if (res.rejected) {
        aiErrorSig.value = res.rejectReason || t("wizardAiErrorTitle")
        haptic("warning")
        return
      }
      const chosenShape = shapeSig.value !== "rect" ? shapeSig.value : (res.shape ?? "rect")
      createRoomProject({
        name: res.roomName,
        width: res.roomWidthM ?? width,
        depth: res.roomDepthM ?? depth,
        height,
        shape: chosenShape,
        wallColor: res.wallColor,
        floorStyle: res.floorStyle,
        doorWall: doorWallSig.value,
        doorOffset: doorOffsetSig.value,
        windowWall: windowWallSig.value,
        windowOffset: windowOffsetSig.value,
        targetBudgetRub: budgetRubSig.value,
        items: res.items,
      })
      openSig.value = false
      haptic("success")
      const sec = (res.elapsedMs / 1000).toFixed(res.elapsedMs >= 1000 ? 1 : 2)
      toast(
        res.engine === "lecodes-ai"
          ? t("wizardAiToastCloud", { n: res.items.length, s: sec })
          : t("wizardAiToastLocal", { n: res.items.length }),
      )
      onOpenStudio3D()
    } finally {
      aiBusySig.value = false
    }
  }

  const submitBlueprintUpload = async (): Promise<void> => {
    if (aiBusySig.value || bpBusySig.value) return
    aiErrorSig.value = null
    try {
      const picked = await openFilePicker({ accept: "image/*", multiple: false })
      if (!picked) return
      bpBusySig.value = true
      haptic("selection")
      const res = await importRoomFromBlueprintImage(
        picked,
        settingsSig.value.language,
        budgetRubSig.value,
        aiBriefText.trim() || undefined,
      )
      if (res.rejected) {
        aiErrorSig.value = res.rejectReason || t("wizardAiErrorTitle")
        haptic("warning")
        return
      }
      createRoomProject({
        name: res.roomName,
        width: res.roomWidthM,
        depth: res.roomDepthM,
        height: res.roomHeightM,
        wallColor: res.wallColor,
        floorStyle: res.floorStyle,
        doorWall: res.doorWall,
        windowWall: res.windowWall,
        targetBudgetRub: budgetRubSig.value,
        items: res.items,
      })
      openSig.value = false
      haptic("success")
      toast(
        t("importBlueprintToast", {
          w: res.roomWidthM.toFixed(1),
          d: res.roomDepthM.toFixed(1),
          n: res.items.length,
        }),
      )
      onOpenStudio3D()
    } finally {
      bpBusySig.value = false
    }
  }

  const submit = (): void => {
    const params = {
      name: nameText.trim() || "Planiro Room",
      width: Math.max(2.2, Math.min(9.0, widthCmSig.value / 100)),
      depth: Math.max(2.2, Math.min(9.0, depthCmSig.value / 100)),
      height: Math.max(2.3, Math.min(3.8, heightCmSig.value / 100)),
      shape: shapeSig.value,
      wallColor: wallColorSig.value,
      floorStyle: floorStyleSig.value,
      doorWall: doorWallSig.value,
      doorOffset: doorOffsetSig.value,
      windowWall: windowWallSig.value,
      windowOffset: windowOffsetSig.value,
      targetBudgetRub: budgetRubSig.value,
    }
    if (modeSig.value === "create") {
      createRoomProject(params)
      openSig.value = false
      haptic("success")
      toast(t("roomCreatedToast"))
      onOpenStudio3D()
    } else {
      updateActiveRoomSpec(params)
      openSig.value = false
      haptic("success")
      toast(t("roomUpdatedToast"))
    }
  }

  const sheet = UIBottomSheet(
    UIColumn(
      SheetHandle(),
      UIRow(
        UIText(() => (modeSig.value === "create" ? t("wizardTitleNew") : t("wizardTitleEdit"))).style({
          color: colors.text,
          fontSize: 18,
          fontWeight: 700,
          flexGrow: 1,
        }),
        UIButton(UIImage(assetIcon("lucide:x")).style({ width: 18, height: 18, tintColor: colors.textMuted }))
          .named("wizard-close")
          .style({ p: 6, borderRadius: 99, bgColor: colors.surfaceAlt })
          .onClick(() => {
            openSig.value = false
          }),
      ).style({ alignItems: "center", mb: 12 }),

      UIScrollable(
        UIColumn(
          // Static AI Room Generator card (toggled via display so UIInput never recreates while typing!)
          UIColumn(
            UIText(() => t("wizardAiTitle")).style({
              color: colors.accent,
              fontSize: 14,
              fontWeight: 800,
            }),
            UIText(() => t("wizardAiSubtitle")).style({
              color: colors.textMuted,
              fontSize: 12,
              lineHeight: 17,
              mt: 3,
              mb: 10,
            }),
            aiBriefInput,
            UIRow(
              ...(
                [
                  { key: "wizardAiChipBedroom" as const, name: "wizard-ai-chip-bedroom" },
                  { key: "wizardAiChipLiving" as const, name: "wizard-ai-chip-living" },
                  { key: "wizardAiChipOffice" as const, name: "wizard-ai-chip-office" },
                ] as const
              ).map((chip) =>
                UIButton(
                  UIText(() => t(chip.key)).style({
                    color: colors.text,
                    fontSize: 11,
                    fontWeight: 600,
                  }),
                )
                  .named(chip.name)
                  .style({
                    bgColor: colors.surface,
                    borderColor: colors.border,
                    borderWidth: 1,
                    borderRadius: 999,
                    px: 9,
                    py: 5,
                    $pressed: { opacity: 0.78 },
                  })
                  .onClick(() => {
                    const text = t(chip.key)
                    aiBriefText = text
                    aiBriefInput.value = text
                    aiErrorSig.value = null
                    haptic("selection")
                  }),
              ),
            ).style({ gap: 6, mb: 10 }),

            // Guardrail rejection / error banner
            UIColumn(() => {
              const err = aiErrorSig.value
              if (!err) return []
              return [
                UIRow(
                  UIImage(ICONS.alertTriangle).style({ width: 16, height: 16, tintColor: colors.warning, flexShrink: 0, mt: 1 }),
                  UIText(err).style({
                    color: colors.text,
                    fontSize: 12,
                    lineHeight: 17,
                    flexGrow: 1,
                    flexShrink: 1,
                  }),
                ).style({
                  bgColor: colors.warningSoft,
                  borderColor: colors.warning,
                  borderWidth: 1,
                  borderRadius: 10,
                  p: 10,
                  gap: 8,
                  mb: 10,
                  alignItems: "flex-start",
                }),
              ]
            }),

            PrimaryButton(
              () => (aiBusySig.value ? t("wizardAiGenerating") : t("wizardAiBtn")),
              () => {
                void submitWithAi()
              },
              { icon: ICONS.sparkles, fullWidth: true, name: "wizard-ai-generate-btn" },
            ),
            UIBox(
              SecondaryButton(
                () => (bpBusySig.value ? t("importBlueprintBusy") : t("wizardBlueprintBtn")),
                () => {
                  void submitBlueprintUpload()
                },
                { icon: ICONS.imagePlus, fullWidth: true, name: "wizard-blueprint-upload-btn" },
              ),
            ).style({ mt: 8 }),
          ).style({
            display: () => (modeSig.value === "create" ? "flex" : "none"),
            bgColor: colors.accentSoft,
            borderColor: colors.accent,
            borderWidth: 1,
            borderRadius: 15,
            p: 13,
            mb: 14,
          }),

          // Quick room size presets
          UIRow(
            ...[
              { label: () => t("presetQuickSmall"), w: 350, d: 300 },
              { label: () => t("presetQuickMedium"), w: 450, d: 400 },
              { label: () => t("presetQuickLarge"), w: 500, d: 450 },
            ].map((p, idx) =>
              UIButton(
                UIText(p.label).style({
                  color: colors.text,
                  fontSize: 11,
                  fontWeight: 600,
                  textAlign: "center",
                }),
              )
                .named(`wizard-preset-${idx}`)
                .style({
                  flexGrow: 1,
                  flexBasis: 0,
                  bgColor: colors.surfaceAlt,
                  borderColor: colors.border,
                  borderWidth: 1,
                  borderRadius: 10,
                  py: 8,
                  px: 6,
                  alignItems: "center",
                  $pressed: { opacity: 0.78 },
                })
                .onClick(() => {
                  widthCmSig.value = p.w
                  depthCmSig.value = p.d
                  haptic("selection")
                }),
            ),
          ).style({ gap: 8, mb: 14 }),

          UIText(() => t("roomNameLabel")).style({ color: colors.textMuted, fontSize: 12, fontWeight: 600, mb: 6 }),
          nameInput,

          UIColumn(
            StepperRow({
              label: () => t("roomWidthLabel"),
              valueText: () => `${widthCmSig.value} ${t("cmUnit")}`,
              onDec: () => {
                widthCmSig.value = Math.max(220, widthCmSig.value - 20)
              },
              onInc: () => {
                widthCmSig.value = Math.min(900, widthCmSig.value + 20)
              },
              decName: "wizard-w-dec",
              incName: "wizard-w-inc",
            }),
            StepperRow({
              label: () => t("roomDepthLabel"),
              valueText: () => `${depthCmSig.value} ${t("cmUnit")}`,
              onDec: () => {
                depthCmSig.value = Math.max(220, depthCmSig.value - 20)
              },
              onInc: () => {
                depthCmSig.value = Math.min(900, depthCmSig.value + 20)
              },
              decName: "wizard-d-dec",
              incName: "wizard-d-inc",
            }),
            StepperRow({
              label: () => t("roomHeightLabel"),
              valueText: () => `${heightCmSig.value} ${t("cmUnit")}`,
              onDec: () => {
                heightCmSig.value = Math.max(230, heightCmSig.value - 10)
              },
              onInc: () => {
                heightCmSig.value = Math.min(380, heightCmSig.value + 10)
              },
            }),
            StepperRow({
              label: () => t("roomBudgetLabel"),
              valueText: () => `${Math.round(budgetRubSig.value / 1000)}k ₽`,
              onDec: () => {
                budgetRubSig.value = Math.max(20000, budgetRubSig.value - 15000)
              },
              onInc: () => {
                budgetRubSig.value = Math.min(2000000, budgetRubSig.value + 15000)
              },
            }),
          ).style({ mt: 12, gap: 4 }),

          // Room shape selector (rectangular vs L-shaped corner cutout)
          UIText(() => t("roomShapeLabel")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mt: 14,
            mb: 6,
          }),
          SegmentedControl<RoomShape>(
            [
              { value: "rect", label: () => t("shapeRect") },
              { value: "l_left", label: () => t("shapeLLeft") },
              { value: "l_right", label: () => t("shapeLRight") },
            ],
            () => shapeSig.value,
            (v) => {
              shapeSig.value = v
            },
          ),

          // Scrollable Wall color swatches
          UIText(() => t("wallColorLabel")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mt: 14,
            mb: 8,
          }),
          UIScrollable(
            UIRow(
              ...WALL_PALETTE.map((hex) =>
                UIButton(UIBox().style({ width: 1, height: 1 }))
                  .style({
                    width: 34,
                    height: 34,
                    borderRadius: 99,
                    bgColor: hex,
                    borderColor: () => (wallColorSig.value === hex ? colors.accent : colors.border),
                    borderWidth: () => (wallColorSig.value === hex ? 3 : 1),
                    flexShrink: 0,
                  })
                  .onClick(() => {
                    wallColorSig.value = hex
                    haptic("selection")
                  }),
              ),
            ).style({ gap: 10, pr: 8 }),
          ).style({ scrollDirection: "horizontal", showScrollbar: false }),

          // Flooring selector
          UIText(() => t("floorStyleLabel")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mt: 14,
            mb: 6,
          }),
          SegmentedControl<FloorStyle>(
            [
              { value: "oak", label: () => t("floorOak") },
              { value: "walnut", label: () => t("floorWalnut") },
              { value: "concrete", label: () => t("floorConcrete") },
            ],
            () => floorStyleSig.value,
            (v) => {
              floorStyleSig.value = v
            },
          ),

          // Window wall & position along wall
          UIText(() => t("windowWallLabel")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mt: 14,
            mb: 6,
          }),
          SegmentedControl<WallSide>(
            [
              { value: "north", label: () => t("wallNorth") },
              { value: "east", label: () => t("wallEast") },
              { value: "south", label: () => t("wallSouth") },
              { value: "west", label: () => t("wallWest") },
            ],
            () => windowWallSig.value,
            (v) => {
              windowWallSig.value = v
            },
          ),
          UIBox(
            SegmentedControl<number>(
              [
                { value: 0.25, label: () => t("posLeft") },
                { value: 0.5, label: () => t("posCenter") },
                { value: 0.75, label: () => t("posRight") },
              ],
              () => windowOffsetSig.value,
              (v) => {
                windowOffsetSig.value = v
              },
            ),
          ).style({ mt: 6 }),

          // Door wall & position along wall
          UIText(() => t("doorWallLabel")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mt: 12,
            mb: 6,
          }),
          SegmentedControl<WallSide>(
            [
              { value: "north", label: () => t("wallNorth") },
              { value: "east", label: () => t("wallEast") },
              { value: "south", label: () => t("wallSouth") },
              { value: "west", label: () => t("wallWest") },
            ],
            () => doorWallSig.value,
            (v) => {
              doorWallSig.value = v
            },
          ),
          UIBox(
            SegmentedControl<number>(
              [
                { value: 0.25, label: () => t("posLeft") },
                { value: 0.5, label: () => t("posCenter") },
                { value: 0.75, label: () => t("posRight") },
              ],
              () => doorOffsetSig.value,
              (v) => {
                doorOffsetSig.value = v
              },
            ),
          ).style({ mt: 6 }),

          UIRow(
            SecondaryButton(() => t("cancel"), () => {
              openSig.value = false
            }, { name: "wizard-cancel-btn" }),
            UIBox(
              PrimaryButton(
                () => (modeSig.value === "create" ? t("createAndOpen3D") : t("saveChanges")),
                submit,
                { name: "wizard-submit-btn", fullWidth: true },
              ),
            ).style({ flexGrow: 1 }),
          ).style({ gap: 10, mt: 18, pb: 12 }),
        ).style({ pb: 12 }),
      ).style({ flexGrow: 1, maxHeight: 540 }),
    ).style({
      bgColor: colors.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      px: 18,
      pt: 12,
      pb: "comfort-bottom",
      maxHeight: "88%",
    }),
  )
    .bindShow(openSig)
    .onDismiss(() => {
      openSig.value = false
    })

  return { sheet, openCreate, openEdit }
}
