import { createBlueprintExportFile, drawBlueprintToCanvas } from "../canvas/blueprint"
import { formatBudgetClipboardText, formatMoney } from "../domain/budget"
import { kindName, t } from "../i18n"
import {
  activeProjectIdSig,
  activeProjectSig,
  budgetSummarySig,
  deleteFurnitureItem,
  ergonomicsReportSig,
  projectRevisionSig,
  selectedItemIdSig,
  settingsSig,
  updateFurnitureItem,
} from "../state/store"
import { haptic } from "../theme/haptics"
import { colors, getScoreTone } from "../theme/tokens"
import { Card, MetricTile, PrimaryButton, SecondaryButton, SectionTitle, SheetHandle, StatusBadge, StepperRow } from "./components"
import { furnitureIcon, ICONS } from "./icons"

export const createBlueprintScreen = (opts: { onOpenStudio3D: () => void }): UIScreen => {
  const editingItemIdSig = signal<string | null>(null)
  const exportingSig = signal(false)

  // Live architectural blueprint Canvas
  const bpCanvas = new Canvas(680, 540, { pixelRatio: 2 })

  const redrawBlueprint = (): void => {
    drawBlueprintToCanvas(
      bpCanvas,
      activeProjectSig.value,
      ergonomicsReportSig.value,
      budgetSummarySig.value,
      {
        width: 680,
        height: 540,
        dark: settingsSig.value.themeMode === "dark",
        selectedItemId: selectedItemIdSig.value,
        lang: settingsSig.value.language,
        currency: settingsSig.value.currency,
        nameOfKind: kindName,
      },
    )
  }
  redrawBlueprint()

  effect(() => {
    void projectRevisionSig.value
    void activeProjectIdSig.value
    void selectedItemIdSig.value
    void settingsSig.value
    redrawBlueprint()
  })

  const handleSharePng = async (): Promise<void> => {
    if (exportingSig.value) return
    exportingSig.value = true
    try {
      const file = await createBlueprintExportFile(
        activeProjectSig.value,
        ergonomicsReportSig.value,
        budgetSummarySig.value,
        {
          dark: settingsSig.value.themeMode === "dark",
          lang: settingsSig.value.language,
          currency: settingsSig.value.currency,
          nameOfKind: kindName,
        },
      )
      const caption = formatBudgetClipboardText(
        activeProjectSig.value,
        budgetSummarySig.value,
        ergonomicsReportSig.value,
        settingsSig.value.language,
        settingsSig.value.currency,
        kindName,
      )
      share(file, caption)
      haptic("success")
      toast(t("exportSharedToast"))
    } catch {
      haptic("warning")
    } finally {
      exportingSig.value = false
    }
  }

  const handleCopySpec = (): void => {
    const text = formatBudgetClipboardText(
      activeProjectSig.value,
      budgetSummarySig.value,
      ergonomicsReportSig.value,
      settingsSig.value.language,
      settingsSig.value.currency,
      kindName,
    )
    clipboard.write(text)
    haptic("success")
    toast(t("exportCopiedToast"))
  }

  // Inline budget item edit sheet
  const priceSheet = UIBottomSheet(
    UIColumn(() => {
      const id = editingItemIdSig.value
      const item = id ? activeProjectSig.value.items.find((i) => i.id === id) : null
      if (!item) return []
      const cur = settingsSig.value.currency
      return [
        SheetHandle(),
        UIRow(
          UIColumn(
            UIText(() => kindName(item.kind)).style({ color: colors.text, fontSize: 18, fontWeight: 700 }),
            UIText(`${Math.round(item.width * 100)}×${Math.round(item.depth * 100)} ${t("cmUnit")}`).style({
              color: colors.textMuted,
              fontSize: 12,
              mt: 2,
            }),
          ).style({ flexGrow: 1 }),
          UIButton(UIImage(ICONS.x).style({ width: 18, height: 18, tintColor: colors.textMuted }))
            .style({ p: 6, borderRadius: 99, bgColor: colors.surfaceAlt })
            .onClick(() => {
              editingItemIdSig.value = null
            }),
        ).style({ alignItems: "center", mb: 12 }),

        StepperRow({
          label: () => t("priceLabel"),
          valueText: () => formatMoney(item.priceRub, cur),
          onDec: () => updateFurnitureItem(item.id, { priceRub: Math.max(0, item.priceRub - 2500) }),
          onInc: () => updateFurnitureItem(item.id, { priceRub: item.priceRub + 2500 }),
          decName: "plan-price-dec",
          incName: "plan-price-inc",
        }),

        UIButton(
          UIRow(
            UIImage(item.owned ? ICONS.checkSquare : ICONS.square).style({
              width: 18,
              height: 18,
              tintColor: item.owned ? colors.success : colors.textMuted,
            }),
            UIText(() => t("ownedToggle")).style({ color: colors.text, fontSize: 13, fontWeight: 600 }),
          ).style({ alignItems: "center", gap: 8 }),
        )
          .named("plan-owned-toggle")
          .style({
            bgColor: item.owned ? colors.successSoft : colors.surfaceAlt,
            borderRadius: 12,
            px: 14,
            py: 12,
            mt: 10,
            alignSelf: "stretch",
          })
          .onClick(() => {
            updateFurnitureItem(item.id, { owned: !item.owned })
            haptic("selection")
          }),

        UIRow(
          SecondaryButton(
            () => t("selDelete"),
            () => {
              deleteFurnitureItem(item.id)
              editingItemIdSig.value = null
              haptic("rigid")
            },
            { icon: ICONS.trash, danger: true },
          ),
          UIBox(
            PrimaryButton(() => t("done"), () => {
              editingItemIdSig.value = null
            }, { fullWidth: true }),
          ).style({ flexGrow: 1 }),
        ).style({ gap: 10, mt: 16 }),
      ]
    }).style({
      bgColor: colors.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      px: 18,
      pt: 12,
      pb: "comfort-bottom",
    }),
  )
    .bindShow(() => editingItemIdSig.value !== null)
    .onDismiss(() => {
      editingItemIdSig.value = null
    })

  return UIScreen(
    UIScrollable(
      UIColumn(
        UIRow(
          UIColumn(
            SectionTitle(() => t("planTitle"), () => t("planSubtitle")),
          ).style({ flexGrow: 1, flexShrink: 1 }),
          StatusBadge(
            () => `${ergonomicsReportSig.value.score}/100`,
            () => getScoreTone(ergonomicsReportSig.value.score).color,
            () => getScoreTone(ergonomicsReportSig.value.score).bg,
          ),
        ).style({ alignItems: "center", gap: 8, mb: 14 }),

        // High-DPI Blueprint Preview Card
        Card(
          UIImage(bpCanvas)
            .named("blueprint-canvas-preview")
            .style({
              width: "100%",
              height: 280,
              borderRadius: 12,
              objectFit: "contain",
            }),

          UIRow(
            UIBox(
              PrimaryButton(
                () => t("sharePngBtn"),
                () => {
                  void handleSharePng()
                },
                { name: "plan-share-png-btn", icon: ICONS.share, fullWidth: true },
              ),
            ).style({ flexGrow: 1, flexBasis: 0 }),
            UIBox(
              SecondaryButton(
                () => t("copySpecBtn"),
                handleCopySpec,
                { name: "plan-copy-spec-btn", icon: ICONS.clipboard, fullWidth: true },
              ),
            ).style({ flexGrow: 1, flexBasis: 0 }),
          ).style({ gap: 8, mt: 12 }),

          UIBox(
            SecondaryButton(() => t("open3DQuickBtn"), opts.onOpenStudio3D, {
              name: "plan-open-3d-btn",
              icon: ICONS.orbit,
              fullWidth: true,
            }),
          ).style({ mt: 8 }),
        ).style({ mb: 16 }),

        // Budget Summary Card
        Card(
          UIText(() => t("budgetSummaryTitle")).style({
            color: colors.text,
            fontSize: 16,
            fontWeight: 700,
            mb: 10,
          }),
          UIRow(
            MetricTile(
              () => t("budgetTotalLabel"),
              () => formatMoney(budgetSummarySig.value.totalRub, settingsSig.value.currency),
              () => (budgetSummarySig.value.overBudget ? colors.danger : colors.accent),
            ),
            MetricTile(
              () => t("budgetTargetLabel"),
              () => formatMoney(budgetSummarySig.value.targetRub, settingsSig.value.currency),
            ),
          ).style({ gap: 8 }),
          UIRow(
            UIText(() =>
              budgetSummarySig.value.overBudget ? t("budgetOverLabel") : t("budgetRemainingLabel"),
            ).style({ color: colors.textMuted, fontSize: 12, fontWeight: 600, flexGrow: 1 }),
            UIText(() =>
              formatMoney(Math.abs(budgetSummarySig.value.remainingRub), settingsSig.value.currency),
            ).style({
              color: () => (budgetSummarySig.value.overBudget ? colors.danger : colors.success),
              fontSize: 13,
              fontWeight: 700,
            }),
          ).style({
            bgColor: () => (budgetSummarySig.value.overBudget ? colors.dangerSoft : colors.successSoft),
            borderRadius: 10,
            px: 12,
            py: 9,
            mt: 10,
          }),
        ).style({ mb: 16 }),

        // Specification List
        SectionTitle(() => t("specListTitle"), () => t("specTapToEdit")),

        UIColumn(() => {
          const summary = budgetSummarySig.value
          const cur = settingsSig.value.currency
          if (summary.lines.length === 0) {
            return [
              Card(
                UIText(() => t("emptyRoomHint")).style({
                  color: colors.textMuted,
                  fontSize: 13,
                  lineHeight: 20,
                  textAlign: "center",
                }),
              ),
            ]
          }

          return summary.lines.map((line) =>
            UIButton(
              UIRow(
                UIBox(
                  UIImage(furnitureIcon(line.kind)).style({ width: 18, height: 18, tintColor: colors.accent }),
                ).style({
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  bgColor: colors.surfaceAlt,
                  alignItems: "center",
                  justifyContent: "center",
                }),
                UIColumn(
                  UIText(() => kindName(line.kind)).style({ color: colors.text, fontSize: 14, fontWeight: 700 }),
                  UIText(`${line.widthCm} × ${line.depthCm} ${t("cmUnit")}`).style({
                    color: colors.textMuted,
                    fontSize: 12,
                    mt: 2,
                  }),
                ).style({ flexGrow: 1, flexShrink: 1 }),
                line.owned
                  ? StatusBadge(t("ownedBadge"), colors.success, colors.successSoft)
                  : UIText(formatMoney(line.priceRub, cur)).style({
                      color: colors.text,
                      fontSize: 14,
                      fontWeight: 700,
                    }),
              ).style({ alignItems: "center", alignSelf: "stretch", gap: 10 }),
            )
              .named(`spec-row-${line.itemId}`)
              .style({
                flexDirection: "column",
                bgColor: colors.surface,
                borderColor: colors.border,
                borderWidth: 1,
                borderRadius: 14,
                p: 12,
                alignItems: "stretch",
                alignSelf: "stretch",
                $pressed: { opacity: 0.82 },
              })
              .onClick(() => {
                editingItemIdSig.value = line.itemId
                haptic("selection")
              }),
          )
        }).style({ gap: 8, mt: 10 }),
      ).style({
        pt: "comfort-top",
        pb: "comfort-bottom",
        px: 16,
      }),
    ).style({ flexGrow: 1 }),
  )
    .named("blueprint-screen")
    .style({ bgColor: colors.bg })
    .widgets(priceSheet)
}
