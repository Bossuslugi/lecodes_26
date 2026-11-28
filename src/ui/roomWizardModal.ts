import { WALL_PALETTE } from "../domain/catalog"
import type { FloorStyle, WallSide } from "../domain/types"
import { t } from "../i18n"
import { activeProjectSig, createRoomProject, updateActiveRoomSpec } from "../state/store"
import { haptic } from "../theme/haptics"
import { colors } from "../theme/tokens"
import { PrimaryButton, SecondaryButton, SegmentedControl, SheetHandle, StepperRow } from "./components"

export interface RoomWizardController {
  sheet: UIBottomSheet
  openCreate(): void
  openEdit(): void
}

export const createRoomWizard = (onOpenStudio3D: () => void): RoomWizardController => {
  const openSig = signal(false)
  const modeSig = signal<"create" | "edit">("create")

  const nameSig = signal("")
  const widthCmSig = signal(420)
  const depthCmSig = signal(380)
  const heightCmSig = signal(270)
  const budgetRubSig = signal(160000)
  const wallColorSig = signal<string>(WALL_PALETTE[0]!)
  const floorStyleSig = signal<FloorStyle>("oak")
  const windowWallSig = signal<WallSide>("north")
  const doorWallSig = signal<WallSide>("south")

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
      nameSig.value = val
    })

  const openCreate = (): void => {
    modeSig.value = "create"
    const defName = t("roomNamePlaceholder").replace(/^Например,\s*|^e\.g\.,\s*/i, "")
    nameSig.value = defName
    nameInput.value = defName
    widthCmSig.value = 420
    depthCmSig.value = 380
    heightCmSig.value = 270
    budgetRubSig.value = 160000
    wallColorSig.value = WALL_PALETTE[0]!
    floorStyleSig.value = "oak"
    windowWallSig.value = "north"
    doorWallSig.value = "south"
    openSig.value = true
  }

  const openEdit = (): void => {
    const p = activeProjectSig.value
    modeSig.value = "edit"
    nameSig.value = p.name
    nameInput.value = p.name
    widthCmSig.value = Math.round(p.room.width * 100)
    depthCmSig.value = Math.round(p.room.depth * 100)
    heightCmSig.value = Math.round(p.room.height * 100)
    budgetRubSig.value = p.targetBudgetRub
    wallColorSig.value = p.room.wallColor
    floorStyleSig.value = p.room.floorStyle
    windowWallSig.value = p.room.window.wall
    doorWallSig.value = p.room.door.wall
    openSig.value = true
  }

  const submit = (): void => {
    const params = {
      name: nameSig.value.trim() || "Planiro Room",
      width: Math.max(2.2, Math.min(9.0, widthCmSig.value / 100)),
      depth: Math.max(2.2, Math.min(9.0, depthCmSig.value / 100)),
      height: Math.max(2.3, Math.min(3.8, heightCmSig.value / 100)),
      wallColor: wallColorSig.value,
      floorStyle: floorStyleSig.value,
      doorWall: doorWallSig.value,
      windowWall: windowWallSig.value,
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

          // Wall color swatches
          UIText(() => t("wallColorLabel")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mt: 14,
            mb: 8,
          }),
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
                })
                .onClick(() => {
                  wallColorSig.value = hex
                  haptic("selection")
                }),
            ),
          ).style({ gap: 10 }),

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

          // Window & Door walls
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
