import { runHybridRoomOptimization } from "../ai/advisorClient"
import { formatMoney } from "../domain/budget"
import { CATALOG_CATEGORIES, FURNITURE_CATALOG, getCatalogSpec } from "../domain/catalog"
import type { AiOptimizationResult, ArSessionMode, FurnitureCategory, OptimizationGoal } from "../domain/types"
import { formatIssueText, kindName, t } from "../i18n"
import {
  activeProjectSig,
  addFurnitureToActiveRoom,
  applyGeneratedItemsToActiveRoom,
  applyOptimizedPlacements,
  applyPaletteSuggestion,
  deleteFurnitureItem,
  duplicateFurnitureItem,
  ergonomicsReportSig,
  selectedItemIdSig,
  selectedItemSig,
  settingsSig,
  updateFurnitureItem,
} from "../state/store"
import { haptic } from "../theme/haptics"
import { colors, getScoreTone } from "../theme/tokens"
import { MetricTile, PrimaryButton, SecondaryButton, SheetHandle, StatusBadge, StepperRow } from "./components"
import { furnitureIcon, ICONS } from "./icons"

export interface StudioSheetsBundle {
  widgets: UIWidget[]
  openCatalog(): void
  openInspector(): void
  openAudit(): void
  openAi(): void
  openArPicker(): void
  closeAll(): void
}

export const createStudioSheets = (opts: {
  onLaunchAr: (mode: ArSessionMode) => void
  onFocusItem: (itemId: string) => void
}): StudioSheetsBundle => {
  const catalogOpen = signal(false)
  const inspectorOpen = signal(false)
  const auditOpen = signal(false)
  const aiOpen = signal(false)
  const arPickerOpen = signal(false)

  const activeCategorySig = signal<"all" | FurnitureCategory>("all")

  // AI sheet state (plain string for input so mobile keyboard never lags or loses focus)
  const aiGoalSig = signal<OptimizationGoal>("spacious")
  let aiPromptText = ""
  const aiLoadingSig = signal(false)
  const aiResultSig = signal<AiOptimizationResult | null>(null)
  const aiPromptInput = UIInput()
    .named("ai-custom-prompt")
    .style({
      bgColor: colors.surfaceAlt,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 11,
      px: 12,
      py: 10,
      color: colors.text,
      fontSize: 13,
      placeholder: t("aiCustomPlaceholder"),
      placeholderColor: colors.textMuted,
      alignSelf: "stretch",
      mb: 8,
    })
    .onChange((val) => {
      aiPromptText = val
    })

  const closeAll = (): void => {
    catalogOpen.value = false
    inspectorOpen.value = false
    auditOpen.value = false
    aiOpen.value = false
    arPickerOpen.value = false
  }

  // ---- 1. Catalog Sheet (add furniture right inside 3D studio) ----
  const catalogSheet = UIBottomSheet(
    UIColumn(
      SheetHandle(),
      UIRow(
        UIText(() => t("catalogTitle")).style({ color: colors.text, fontSize: 18, fontWeight: 700, flexGrow: 1 }),
        UIButton(UIImage(assetIcon("lucide:x")).style({ width: 18, height: 18, tintColor: colors.textMuted }))
          .named("studio-catalog-close")
          .style({ width: 32, height: 32, p: 0, alignItems: "center", justifyContent: "center", borderRadius: 99, bgColor: colors.surfaceAlt })
          .onClick(() => {
            catalogOpen.value = false
          }),
      ).style({ alignItems: "center", mb: 10 }),

      // Category chips
      UIScrollable(
        UIRow(
          ...(["all", ...CATALOG_CATEGORIES] as const).map((cat) =>
            UIButton(
              UIText(() => (cat === "all" ? t("catAll") : t(`cat_${cat}` as any))).style({
                color: () => (activeCategorySig.value === cat ? colors.accentText : colors.textMuted),
                fontSize: 12,
                fontWeight: 600,
              }),
            )
              .style({
                bgColor: () => (activeCategorySig.value === cat ? colors.accent : colors.surfaceAlt),
                borderRadius: 999,
                px: 12,
                py: 7,
              })
              .onClick(() => {
                activeCategorySig.value = cat
                haptic("selection")
              }),
          ),
        ).style({ gap: 8 }),
      ).style({ scrollDirection: "horizontal", mb: 12 }),

      UIScrollable(
        UIColumn(() => {
          const cat = activeCategorySig.value
          const cur = settingsSig.value.currency
          const filtered =
            cat === "all" ? FURNITURE_CATALOG : FURNITURE_CATALOG.filter((spec) => spec.category === cat)
          return filtered.map((spec) =>
            UIRow(
              UIBox(
                UIImage(furnitureIcon(spec.kind)).style({ width: 20, height: 20, tintColor: spec.defaultColor }),
              ).style({
                width: 42,
                height: 42,
                borderRadius: 12,
                bgColor: colors.surfaceAlt,
                alignItems: "center",
                justifyContent: "center",
              }),
              UIColumn(
                UIText(() => kindName(spec.kind)).style({ color: colors.text, fontSize: 14, fontWeight: 700 }),
                UIText(
                  `${Math.round(spec.defaultWidth * 100)}×${Math.round(spec.defaultDepth * 100)} ${t("cmUnit")} · ${formatMoney(spec.defaultPriceRub, cur)}`,
                ).style({ color: colors.textMuted, fontSize: 12, mt: 2 }),
              ).style({ flexGrow: 1, flexShrink: 1 }),
              UIButton(UIText(() => t("addToRoom")).style({ color: colors.accentText, fontSize: 12, fontWeight: 700 }))
                .named(`studio-add-${spec.kind}`)
                .style({
                  bgColor: colors.accent,
                  borderRadius: 10,
                  px: 12,
                  py: 8,
                  $pressed: { opacity: 0.8 },
                })
                .onClick(() => {
                  const added = addFurnitureToActiveRoom(spec.kind)
                  haptic("medium")
                  toast(t("addedToRoomToast", { name: kindName(spec.kind) }))
                  catalogOpen.value = false
                  opts.onFocusItem(added.id)
                }),
            ).style({
              alignItems: "center",
              gap: 12,
              p: 10,
              borderRadius: 14,
              bgColor: colors.surface,
              borderColor: colors.border,
              borderWidth: 1,
            }),
          )
        }).style({ gap: 8, pb: 12 }),
      ).style({ maxHeight: 420 }),
    ).style({
      bgColor: colors.bg,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      px: 16,
      pt: 12,
      pb: "comfort-bottom",
    }),
  )
    .bindShow(catalogOpen)
    .onDismiss(() => {
      catalogOpen.value = false
    })

  // ---- 2. Item Inspector Sheet (dimensions, color, rotation, price, owned, AR 1:1) ----
  const inspectorSheet = UIBottomSheet(
    UIColumn(() => {
      const item = selectedItemSig.value
      if (!item) return []
      const spec = getCatalogSpec(item.kind)
      const cur = settingsSig.value.currency
      return [
        SheetHandle(),
        UIRow(
          UIColumn(
            UIText(() => kindName(item.kind)).style({ color: colors.text, fontSize: 18, fontWeight: 700 }),
            UIText(
              `${Math.round(item.width * 100)} × ${Math.round(item.depth * 100)} × ${Math.round(item.height * 100)} ${t("cmUnit")}`,
            ).style({ color: colors.textMuted, fontSize: 12, mt: 2 }),
          ).style({ flexGrow: 1 }),
          UIButton(UIImage(assetIcon("lucide:x")).style({ width: 18, height: 18, tintColor: colors.textMuted }))
            .style({ p: 6, borderRadius: 99, bgColor: colors.surfaceAlt })
            .onClick(() => {
              inspectorOpen.value = false
            }),
        ).style({ alignItems: "center", mb: 12 }),

        StepperRow({
          label: () => t("widthCm"),
          valueText: () => `${Math.round((selectedItemSig.value?.width ?? item.width) * 100)} ${t("cmUnit")}`,
          onDec: () => {
            const curItem = selectedItemSig.value
            if (!curItem) return
            updateFurnitureItem(curItem.id, { width: Math.max(spec.minWidth, +(curItem.width - 0.1).toFixed(2)) })
          },
          onInc: () => {
            const curItem = selectedItemSig.value
            if (!curItem) return
            updateFurnitureItem(curItem.id, { width: Math.min(spec.maxWidth, +(curItem.width + 0.1).toFixed(2)) })
          },
        }),
        StepperRow({
          label: () => t("depthCm"),
          valueText: () => `${Math.round((selectedItemSig.value?.depth ?? item.depth) * 100)} ${t("cmUnit")}`,
          onDec: () => {
            const curItem = selectedItemSig.value
            if (!curItem) return
            updateFurnitureItem(curItem.id, { depth: Math.max(spec.minDepth, +(curItem.depth - 0.1).toFixed(2)) })
          },
          onInc: () => {
            const curItem = selectedItemSig.value
            if (!curItem) return
            updateFurnitureItem(curItem.id, { depth: Math.min(spec.maxDepth, +(curItem.depth + 0.1).toFixed(2)) })
          },
        }),
        StepperRow({
          label: () => t("rotationLabel"),
          valueText: () => `${Math.round(selectedItemSig.value?.rotationDeg ?? item.rotationDeg)}°`,
          onDec: () => {
            const curItem = selectedItemSig.value
            if (!curItem) return
            updateFurnitureItem(curItem.id, { rotationDeg: curItem.rotationDeg - 45 })
          },
          onInc: () => {
            const curItem = selectedItemSig.value
            if (!curItem) return
            updateFurnitureItem(curItem.id, { rotationDeg: curItem.rotationDeg + 45 })
          },
        }),
        StepperRow({
          label: () => t("priceLabel"),
          valueText: () => formatMoney(selectedItemSig.value?.priceRub ?? item.priceRub, cur),
          onDec: () => {
            const curItem = selectedItemSig.value
            if (!curItem) return
            updateFurnitureItem(curItem.id, { priceRub: Math.max(0, curItem.priceRub - 2500) })
          },
          onInc: () => {
            const curItem = selectedItemSig.value
            if (!curItem) return
            updateFurnitureItem(curItem.id, { priceRub: curItem.priceRub + 2500 })
          },
        }),

        // Owned toggle
        UIButton(
          UIRow(
            UIImage(item.owned ? ICONS.checkSquare : ICONS.square).style({
              width: 17,
              height: 17,
              tintColor: item.owned ? colors.success : colors.textMuted,
            }),
            UIText(() => t("ownedToggle")).style({ color: colors.text, fontSize: 13, fontWeight: 600 }),
          ).style({ alignItems: "center", gap: 8 }),
        )
          .style({
            bgColor: item.owned ? colors.successSoft : colors.surfaceAlt,
            borderRadius: 11,
            px: 12,
            py: 10,
            mt: 8,
            alignSelf: "stretch",
          })
          .onClick(() => {
            updateFurnitureItem(item.id, { owned: !item.owned })
            haptic("selection")
          }),

        // Swatches
        UIText(() => t("colorLabel")).style({
          color: colors.textMuted,
          fontSize: 12,
          fontWeight: 600,
          mt: 14,
          mb: 8,
        }),
        UIRow(
          ...spec.swatches.map((hex) =>
            UIButton(UIBox().style({ width: 1, height: 1 }))
              .style({
                width: 34,
                height: 34,
                borderRadius: 99,
                bgColor: hex,
                borderColor: item.color === hex ? colors.accent : colors.border,
                borderWidth: item.color === hex ? 3 : 1,
              })
              .onClick(() => {
                updateFurnitureItem(item.id, { color: hex })
                haptic("selection")
              }),
          ),
        ).style({ gap: 10 }),

        // Action row
        UIRow(
          SecondaryButton(
            () => t("selAr11"),
            () => {
              inspectorOpen.value = false
              opts.onLaunchAr("item")
            },
            { icon: assetIcon("lucide:scan") },
          ),
          SecondaryButton(
            () => t("selDuplicate"),
            () => {
              duplicateFurnitureItem(item.id)
              haptic("medium")
            },
            { icon: assetIcon("lucide:copy") },
          ),
          SecondaryButton(
            () => t("selDelete"),
            () => {
              inspectorOpen.value = false
              deleteFurnitureItem(item.id)
              haptic("rigid")
            },
            { icon: assetIcon("lucide:trash-2"), danger: true },
          ),
        ).style({ gap: 8, mt: 16 }),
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
    .bindShow(inspectorOpen)
    .onDismiss(() => {
      inspectorOpen.value = false
    })

  // ---- 3. Ergonomics Audit Sheet ----
  const auditSheet = UIBottomSheet(
    UIColumn(() => {
      const report = ergonomicsReportSig.value
      const project = activeProjectSig.value
      const tone = getScoreTone(report.score)
      const daylightVal =
        report.deskDaylightGood === null
          ? t("auditDaylightNa")
          : report.deskDaylightGood
            ? t("auditDaylightGood")
            : t("auditDaylightWeak")

      return [
        SheetHandle(),
        UIRow(
          UIColumn(
            UIText(() => t("auditTitle")).style({ color: colors.text, fontSize: 18, fontWeight: 700 }),
            UIText(() => t("auditTapHint")).style({ color: colors.textMuted, fontSize: 12, mt: 2 }),
          ).style({ flexGrow: 1 }),
          StatusBadge(`${report.score}/100`, tone.color, tone.bg),
        ).style({ alignItems: "center", mb: 14 }),

        UIRow(
          MetricTile(() => t("auditOpenFloor"), `${report.freeFloorPct}%`),
          MetricTile(
            () => t("auditCollisions"),
            `${report.collisions.length + report.doorBlockedIds.length}`,
            report.collisions.length + report.doorBlockedIds.length > 0 ? colors.danger : colors.success,
          ),
          MetricTile(
            () => t("auditPassages"),
            `${report.narrowPassages.length}`,
            report.narrowPassages.length > 0 ? colors.warning : colors.success,
          ),
        ).style({ gap: 8, mb: 10 }),

        UIRow(
          UIText(() => t("auditDaylight")).style({ color: colors.textMuted, fontSize: 12, fontWeight: 600, flexGrow: 1 }),
          UIText(daylightVal).style({
            color: report.deskDaylightGood === false ? colors.warning : colors.success,
            fontSize: 12,
            fontWeight: 700,
          }),
        ).style({
          bgColor: colors.surfaceAlt,
          borderRadius: 10,
          px: 12,
          py: 8,
          mb: 12,
        }),

        UIScrollable(
          UIColumn(
            ...report.issues.map((issue) => {
              const fg =
                issue.severity === "error"
                  ? colors.danger
                  : issue.severity === "warning"
                    ? colors.warning
                    : colors.success
              const bg =
                issue.severity === "error"
                  ? colors.dangerSoft
                  : issue.severity === "warning"
                    ? colors.warningSoft
                    : colors.successSoft
              const iconSrc =
                issue.severity === "error"
                  ? ICONS.alertCircle
                  : issue.severity === "warning"
                    ? ICONS.alertTriangle
                    : ICONS.checkCircle

              return UIButton(
                UIRow(
                  UIImage(iconSrc).style({ width: 18, height: 18, tintColor: fg, flexShrink: 0, mt: 1 }),
                  UIText(formatIssueText(issue, project)).style({
                    color: colors.text,
                    fontSize: 13,
                    lineHeight: 19,
                    flexGrow: 1,
                    flexShrink: 1,
                    minWidth: 0,
                  }),
                ).style({ alignItems: "flex-start", gap: 10, width: "100%" }),
              )
                .style({
                  flexDirection: "column",
                  bgColor: bg,
                  borderRadius: 12,
                  p: 12,
                  alignItems: "stretch",
                  alignSelf: "stretch",
                  $pressed: { opacity: 0.8 },
                })
                .onClick(() => {
                  const firstId = issue.itemIds[0]
                  if (firstId) {
                    selectedItemIdSig.value = firstId
                    auditOpen.value = false
                    haptic("selection")
                    opts.onFocusItem(firstId)
                  }
                })
            }),
          ).style({ gap: 8 }),
        ).style({ maxHeight: 240 }),

        UIBox(
          PrimaryButton(
            () => t("auditFixWithAi"),
            () => {
              auditOpen.value = false
              aiOpen.value = true
            },
            { icon: assetIcon("lucide:sparkles"), fullWidth: true, name: "audit-fix-ai-btn" },
          ),
        ).style({ mt: 14 }),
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
    .bindShow(auditOpen)
    .onDismiss(() => {
      auditOpen.value = false
    })

  // ---- 4. Hybrid AI Interior Architect Sheet ----
  const runAi = async (): Promise<void> => {
    if (aiLoadingSig.value) return
    aiLoadingSig.value = true
    haptic("selection")
    try {
      const res = await runHybridRoomOptimization(
        activeProjectSig.value,
        aiGoalSig.value,
        settingsSig.value.language,
        settingsSig.value.aiMode,
        aiPromptText,
      )
      aiResultSig.value = res
      if (res.rejected) {
        haptic("warning")
      } else {
        haptic("success")
        toast(res.engine === "lecodes-ai" ? t("aiDoneCloudToast") : t("aiDoneLocalToast"))
      }
    } finally {
      aiLoadingSig.value = false
    }
  }

  const aiSheet = UIBottomSheet(
    UIColumn(
      SheetHandle(),
      UIRow(
        UIColumn(
          UIText(() => t("aiTitle")).style({ color: colors.text, fontSize: 18, fontWeight: 700 }),
          UIText(() => t("aiSubtitle")).style({ color: colors.textMuted, fontSize: 12, mt: 2 }),
        ).style({ flexGrow: 1, flexShrink: 1 }),
        UIButton(UIImage(assetIcon("lucide:x")).style({ width: 18, height: 18, tintColor: colors.textMuted }))
          .style({ width: 32, height: 32, p: 0, alignItems: "center", justifyContent: "center", borderRadius: 99, bgColor: colors.surfaceAlt })
          .onClick(() => {
            aiOpen.value = false
          }),
      ).style({ alignItems: "center", gap: 8, mb: 12 }),

      UIScrollable(
        UIColumn(
          // 4 Goal pills (2x2)
          UIColumn(
            UIRow(
              ...(["spacious", "focus"] as const).map((g) =>
                UIButton(
                  UIText(() => t(`goal_${g}`)).style({
                    color: () => (aiGoalSig.value === g ? colors.accentText : colors.text),
                    fontSize: 12,
                    fontWeight: 600,
                    textAlign: "center",
                  }),
                )
                  .named(`ai-goal-${g}`)
                  .style({
                    flexGrow: 1,
                    flexBasis: 0,
                    bgColor: () => (aiGoalSig.value === g ? colors.accent : colors.surfaceAlt),
                    borderColor: colors.border,
                    borderWidth: 1,
                    borderRadius: 11,
                    py: 10,
                    px: 8,
                    alignItems: "center",
                  })
                  .onClick(() => {
                    aiGoalSig.value = g
                    haptic("selection")
                  }),
              ),
            ).style({ gap: 8 }),
            UIRow(
              ...(["cozy", "budget"] as const).map((g) =>
                UIButton(
                  UIText(() => t(`goal_${g}`)).style({
                    color: () => (aiGoalSig.value === g ? colors.accentText : colors.text),
                    fontSize: 12,
                    fontWeight: 600,
                    textAlign: "center",
                  }),
                )
                  .named(`ai-goal-${g}`)
                  .style({
                    flexGrow: 1,
                    flexBasis: 0,
                    bgColor: () => (aiGoalSig.value === g ? colors.accent : colors.surfaceAlt),
                    borderColor: colors.border,
                    borderWidth: 1,
                    borderRadius: 11,
                    py: 10,
                    px: 8,
                    alignItems: "center",
                  })
                  .onClick(() => {
                    aiGoalSig.value = g
                    haptic("selection")
                  }),
              ),
            ).style({ gap: 8 }),
          ).style({ gap: 8, mb: 12 }),

          // Free-text AI wish input + quick-fill chips
          UIText(() => t("aiCustomLabel")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mb: 6,
          }),
          aiPromptInput,
          UIRow(
            ...(
              [
                { key: "aiChipWindow" as const, name: "ai-chip-window" },
                { key: "aiChipCenter" as const, name: "ai-chip-center" },
                { key: "aiChipCinema" as const, name: "ai-chip-cinema" },
              ] as const
            ).map((chip) =>
              UIButton(
                UIText(() => t(chip.key)).style({
                  color: colors.textMuted,
                  fontSize: 11,
                  fontWeight: 600,
                }),
              )
                .named(chip.name)
                .style({
                  bgColor: colors.surfaceAlt,
                  borderColor: colors.border,
                  borderWidth: 1,
                  borderRadius: 999,
                  px: 10,
                  py: 5,
                  $pressed: { opacity: 0.75 },
                })
                .onClick(() => {
                  const text = t(chip.key)
                  aiPromptText = text
                  aiPromptInput.value = text
                  haptic("selection")
                }),
            ),
          ).style({ gap: 6, mb: 12 }),

          PrimaryButton(
            () => (aiLoadingSig.value ? t("aiRunning") : t("aiRunBtn")),
            () => {
              void runAi()
            },
            { icon: assetIcon("lucide:sparkles"), fullWidth: true, name: "ai-run-btn" },
          ),

          UIColumn(() => {
            const res = aiResultSig.value
            if (!res) return []
            if (res.rejected) {
              return [
                UIRow(
                  UIImage(ICONS.alertTriangle).style({ width: 17, height: 17, tintColor: colors.warning, flexShrink: 0, mt: 1 }),
                  UIText(res.rejectReason || res.summary).style({
                    color: colors.text,
                    fontSize: 13,
                    lineHeight: 19,
                    flexGrow: 1,
                    flexShrink: 1,
                  }),
                ).style({
                  bgColor: colors.warningSoft,
                  borderColor: colors.warning,
                  borderWidth: 1,
                  borderRadius: 12,
                  p: 12,
                  gap: 8,
                  mt: 14,
                  alignItems: "flex-start",
                }),
              ]
            }
            const sec = res.elapsedMs !== undefined ? ` · ${(res.elapsedMs / 1000).toFixed(res.elapsedMs >= 1000 ? 1 : 2)}s` : ""
            const engineLabel =
              (res.engine === "lecodes-ai" ? t("aiEngineLeCodes") : t("aiEngineOnDevice")) + sec
            const engineFg = res.engine === "lecodes-ai" ? colors.accent : colors.success
            const engineBg = res.engine === "lecodes-ai" ? colors.accentSoft : colors.successSoft
            return [
              UIRow(
                StatusBadge(engineLabel, engineFg, engineBg),
                UISpacer(),
                StatusBadge(
                  t("aiScoreDelta", { before: res.scoreBefore, after: res.scoreAfter }),
                  colors.success,
                  colors.successSoft,
                ),
              ).style({ alignItems: "center", mt: 14, mb: 6 }),

              UIRow(
                res.movedCount !== undefined
                  ? StatusBadge(
                      t("aiMovedCount", { n: res.movedCount }),
                      colors.text,
                      colors.surfaceAlt,
                    )
                  : null,
                res.fallbackReason
                  ? UIText(t("aiFallbackNote", { reason: res.fallbackReason.slice(0, 42) })).style({
                      color: colors.textMuted,
                      fontSize: 11,
                      flexShrink: 1,
                    })
                  : null,
              ).style({ alignItems: "center", gap: 8, mb: 8 }),

              UIText(res.summary).style({ color: colors.text, fontSize: 13, fontWeight: 600, lineHeight: 19 }),

              UIColumn(
                ...res.tips.map((tip) =>
                  UIRow(
                    UIText("•").style({ color: colors.accent, fontSize: 14, fontWeight: 700 }),
                    UIText(tip).style({ color: colors.textMuted, fontSize: 12, lineHeight: 18, flexGrow: 1, flexShrink: 1 }),
                  ).style({ gap: 6, alignItems: "flex-start" }),
                ),
              ).style({ gap: 5, mt: 8, mb: 14 }),

              UIRow(
                UIBox(
                  PrimaryButton(
                    () => t("aiApplyLayout"),
                    () => {
                      if (res.generatedItems && res.generatedItems.length > 0) {
                        applyGeneratedItemsToActiveRoom(res.generatedItems, res.palette)
                      } else {
                        applyOptimizedPlacements(res.placements)
                        // If user asked for a style/color change in prompt, apply wall/floor palette together in one tap
                        if (
                          res.palette &&
                          res.customPrompt &&
                          /лофт|стил|цвет|стен|пол|тёмн|темн|светл|сканд|кирпич|бетон|уют|loft|style|color|wall|floor|dark|cozy/i.test(
                            res.customPrompt,
                          )
                        ) {
                          applyPaletteSuggestion(res.palette)
                        }
                      }
                      haptic("success")
                      toast(t("aiAppliedToast"))
                      aiOpen.value = false
                    },
                    { fullWidth: true, name: "ai-apply-layout-btn" },
                  ),
                ).style({ flexGrow: 1 }),
              ),
              res.palette
                ? UIBox(
                    SecondaryButton(
                      () => t("aiApplyPalette"),
                      () => {
                        if (res.palette) {
                          applyPaletteSuggestion(res.palette)
                          haptic("success")
                          toast(t("aiPaletteToast"))
                        }
                      },
                      { fullWidth: true, name: "ai-apply-palette-btn" },
                    ),
                  ).style({ mt: 8 })
                : null,
            ]
          }).style({ pb: 8 }),
        ),
      ).style({ maxHeight: 520 }),
    ).style({
      bgColor: colors.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      px: 18,
      pt: 12,
      pb: "comfort-bottom",
    }),
  )
    .bindShow(aiOpen)
    .onDismiss(() => {
      aiOpen.value = false
    })

  // ---- 5. AR Mode Picker Sheet ----
  const arPickerSheet = UIBottomSheet(
    UIColumn(
      SheetHandle(),
      UIText(() => t("arTitle")).style({ color: colors.text, fontSize: 18, fontWeight: 700 }),
      UIText(() => t("arSubtitle")).style({ color: colors.textMuted, fontSize: 12, mt: 3, mb: 14 }),
      ...(
        [
          {
            mode: "diorama" as const,
            icon: ICONS.box,
            title: () => t("arModeDioramaTitle"),
            desc: () => t("arModeDioramaDesc"),
          },
          {
            mode: "item" as const,
            icon: ICONS.sofa,
            title: () => t("arModeItemTitle"),
            desc: () => t("arModeItemDesc"),
          },
          {
            mode: "tape" as const,
            icon: ICONS.ruler,
            title: () => t("arModeTapeTitle"),
            desc: () => t("arModeTapeDesc"),
          },
        ] as const
      ).map((opt) =>
        UIButton(
          UIRow(
            UIBox(
              UIImage(opt.icon).style({ width: 20, height: 20, tintColor: colors.accent }),
            ).style({
              width: 44,
              height: 44,
              borderRadius: 12,
              bgColor: colors.accentSoft,
              alignItems: "center",
              justifyContent: "center",
            }),
            UIColumn(
              UIText(opt.title).style({ color: colors.text, fontSize: 14, fontWeight: 700 }),
              UIText(opt.desc).style({ color: colors.textMuted, fontSize: 12, mt: 2, lineHeight: 17 }),
            ).style({ flexGrow: 1, flexShrink: 1 }),
            UIImage(assetIcon("lucide:chevron-right")).style({ width: 16, height: 16, tintColor: colors.textMuted }),
          ).style({ alignItems: "center", gap: 12 }),
        )
          .named(`ar-mode-${opt.mode}`)
          .style({
            flexDirection: "column",
            bgColor: colors.surfaceAlt,
            borderColor: colors.border,
            borderWidth: 1,
            borderRadius: 14,
            p: 12,
            mb: 10,
            alignItems: "stretch",
            alignSelf: "stretch",
            $pressed: { opacity: 0.8 },
          })
          .onClick(() => {
            arPickerOpen.value = false
            haptic("medium")
            opts.onLaunchAr(opt.mode)
          }),
      ),
    ).style({
      bgColor: colors.surface,
      borderTopLeftRadius: 22,
      borderTopRightRadius: 22,
      px: 18,
      pt: 12,
      pb: "comfort-bottom",
    }),
  )
    .bindShow(arPickerOpen)
    .onDismiss(() => {
      arPickerOpen.value = false
    })

  return {
    widgets: [catalogSheet, inspectorSheet, auditSheet, aiSheet, arPickerSheet],
    openCatalog: () => {
      closeAll()
      catalogOpen.value = true
    },
    openInspector: () => {
      closeAll()
      inspectorOpen.value = true
    },
    openAudit: () => {
      closeAll()
      auditOpen.value = true
    },
    openAi: () => {
      closeAll()
      aiOpen.value = true
    },
    openArPicker: () => {
      closeAll()
      arPickerOpen.value = true
    },
    closeAll,
  }
}
