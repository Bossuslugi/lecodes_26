import { importRoomFromBlueprintImage } from "../ai/advisorClient"
import { drawRoomThumbnail } from "../canvas/thumbnail"
import { calculateBudget, formatMoney } from "../domain/budget"
import { evaluateErgonomics } from "../domain/ergonomics"
import { createArUnsupportedModal, launchArSession } from "../engine3d/arStudio"
import { t } from "../i18n"
import {
  activeProjectIdSig,
  activeProjectSig,
  budgetSummarySig,
  createRoomProject,
  deleteProject,
  duplicateProject,
  ergonomicsReportSig,
  projectRevisionSig,
  projectsSig,
  selectProject,
  settingsSig,
} from "../state/store"
import { haptic } from "../theme/haptics"
import { colors, getScoreTone } from "../theme/tokens"
import { Card, MetricTile, PrimaryButton, SecondaryButton, SectionTitle, StatusBadge } from "./components"
import { ICONS } from "./icons"
import { createRoomWizard } from "./roomWizardModal"

export const createProjectsScreen = (opts: {
  onOpenStudio3D: (walkMode?: boolean) => void
}): UIScreen => {
  const wizard = createRoomWizard(() => opts.onOpenStudio3D(false))
  const arUnsupportedOpenSig = signal(false)
  const bpUploadingSig = signal(false)
  const arUnsupportedModal = createArUnsupportedModal(arUnsupportedOpenSig, () => opts.onOpenStudio3D(true))

  const handleQuickBlueprintImport = async (): Promise<void> => {
    if (bpUploadingSig.value) return
    try {
      const picked = await openFilePicker({ accept: "image/*", multiple: false })
      if (!picked) return
      bpUploadingSig.value = true
      haptic("selection")
      const res = await importRoomFromBlueprintImage(
        picked,
        settingsSig.value.language,
        activeProjectSig.value.targetBudgetRub,
      )
      if (res.rejected) {
        haptic("warning")
        toast(res.rejectReason || t("wizardAiErrorTitle"))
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
        targetBudgetRub: activeProjectSig.value.targetBudgetRub,
        items: res.items,
      })
      haptic("success")
      toast(
        t("importBlueprintToast", {
          w: res.roomWidthM.toFixed(1),
          d: res.roomDepthM.toFixed(1),
          n: res.items.length,
        }),
      )
      opts.onOpenStudio3D(false)
    } finally {
      bpUploadingSig.value = false
    }
  }

  // Live architectural preview canvas for the active project hero card
  const heroCanvas = new Canvas(340, 178, { pixelRatio: 2 })
  const refreshHeroCanvas = (): void => {
    drawRoomThumbnail(
      heroCanvas,
      activeProjectSig.value,
      ergonomicsReportSig.value,
      settingsSig.value.themeMode === "dark",
    )
  }
  refreshHeroCanvas()

  effect(() => {
    void projectRevisionSig.value
    void activeProjectIdSig.value
    void settingsSig.value.themeMode
    refreshHeroCanvas()
  })

  const screen = UIScreen(
    UIScrollable(
      UIColumn(
        // Studio Header
        UIRow(
          UIColumn(
            UIRow(
              UIBox(
                UIImage(ICONS.box).style({ width: 16, height: 16, tintColor: colors.accentText }),
              ).style({
                width: 28,
                height: 28,
                borderRadius: 9,
                bgColor: colors.accent,
                alignItems: "center",
                justifyContent: "center",
              }),
              UIText(() => t("appName")).style({
                color: colors.text,
                fontSize: 22,
                fontWeight: 800,
              }),
            ).style({ alignItems: "center", gap: 8 }),
            UIText(() => t("appTagline")).style({
              color: colors.textMuted,
              fontSize: 12,
              mt: 3,
            }),
          ).style({ flexGrow: 1 }),

          UIButton(
            UIRow(
              UIImage(ICONS.plus).style({ width: 15, height: 15, tintColor: colors.accentText }),
              UIText(() => t("newRoom")).style({ color: colors.accentText, fontSize: 12, fontWeight: 700 }),
            ).style({ alignItems: "center", gap: 5 }),
          )
            .named("projects-new-room-btn")
            .style({
              bgColor: colors.accent,
              borderRadius: 12,
              px: 12,
              py: 9,
              $pressed: { opacity: 0.82 },
            })
            .onClick(() => {
              haptic("selection")
              wizard.openCreate()
            }),
        ).style({ alignItems: "center", mb: 16 }),

        // HERO ACTIVE PROJECT CARD
        Card(
          UIRow(
            UIText(() => t("activeProject")).style({
              color: colors.accent,
              fontSize: 11,
              fontWeight: 800,
              letterSpacing: 0.8,
              flexGrow: 1,
            }),
            StatusBadge(
              () => `${t("ergonomicsShort")} ${ergonomicsReportSig.value.score}/100`,
              () => getScoreTone(ergonomicsReportSig.value.score).color,
              () => getScoreTone(ergonomicsReportSig.value.score).bg,
            ),
          ).style({ alignItems: "center", mb: 8 }),

          UIText(() => activeProjectSig.value.name)
            .named("active-project-title")
            .style({ color: colors.text, fontSize: 19, fontWeight: 700 }),
          UIText(() => {
            const p = activeProjectSig.value
            const w = Math.round(p.room.width * 100)
            const d = Math.round(p.room.depth * 100)
            return `${w} × ${d} ${t("cmUnit")} · ${t("areaSqm", { n: ergonomicsReportSig.value.roomAreaSqm })} · ${t("itemsCount", { n: p.items.length })}`
          }).style({ color: colors.textMuted, fontSize: 12, mt: 3, mb: 12 }),

          // Live Canvas 2D architectural thumbnail
          UIButton(
            UIImage(heroCanvas).style({
              width: "100%",
              height: 174,
              borderRadius: 14,
              objectFit: "cover",
            }),
          )
            .named("hero-open-3d-thumb")
            .style({
              borderColor: colors.border,
              borderWidth: 1,
              borderRadius: 14,
              overflow: "hidden",
              alignSelf: "stretch",
              $pressed: { opacity: 0.9 },
            })
            .onClick(() => {
              haptic("medium")
              opts.onOpenStudio3D(false)
            }),

          // 3 KPI tiles
          UIRow(
            MetricTile(
              () => t("freeFloorShort"),
              () => `${ergonomicsReportSig.value.freeFloorPct}%`,
            ),
            MetricTile(
              () => t("budgetShort"),
              () => formatMoney(budgetSummarySig.value.totalRub, settingsSig.value.currency),
              () => (budgetSummarySig.value.overBudget ? colors.danger : colors.text),
            ),
          ).style({ gap: 8, mt: 12, mb: 12 }),

          // Primary CTA: Open 3D Studio
          PrimaryButton(
            () => t("openStudio3D"),
            () => opts.onOpenStudio3D(false),
            { name: "projects-open-3d-btn", icon: ICONS.orbit, fullWidth: true },
          ),

          // Highlighted AI Room Generator & Blueprint Vision AI CTAs right on the main screen
          UIRow(
            UIButton(
              UIRow(
                UIImage(ICONS.sparkles).style({ width: 15, height: 15, tintColor: colors.accent }),
                UIText(() => t("generateRoomAiBtn")).style({
                  color: colors.accent,
                  fontSize: 12,
                  fontWeight: 700,
                }),
              ).style({ alignItems: "center", justifyContent: "center", gap: 6 }),
            )
              .named("projects-ai-room-btn")
              .style({
                flexGrow: 1,
                flexBasis: 0,
                bgColor: colors.accentSoft,
                borderColor: colors.accent,
                borderWidth: 1,
                borderRadius: 13,
                py: 12,
                px: 10,
                alignItems: "center",
                justifyContent: "center",
                $pressed: { opacity: 0.82 },
              })
              .onClick(() => {
                haptic("selection")
                wizard.openCreate()
              }),
            UIButton(
              UIRow(
                UIImage(ICONS.imagePlus).style({ width: 15, height: 15, tintColor: colors.accent }),
                UIText(() => (bpUploadingSig.value ? t("importBlueprintBusy") : t("importBlueprintBtn"))).style({
                  color: colors.accent,
                  fontSize: 12,
                  fontWeight: 700,
                }),
              ).style({ alignItems: "center", justifyContent: "center", gap: 6 }),
            )
              .named("projects-blueprint-ai-btn")
              .style({
                flexGrow: 1,
                flexBasis: 0,
                bgColor: colors.accentSoft,
                borderColor: colors.accent,
                borderWidth: 1,
                borderRadius: 13,
                py: 12,
                px: 10,
                alignItems: "center",
                justifyContent: "center",
                $pressed: { opacity: 0.82 },
              })
              .onClick(() => {
                void handleQuickBlueprintImport()
              }),
          ).style({ gap: 8, mt: 8, alignSelf: "stretch" }),

          // Secondary quick actions: AR Laser Tape + Room Settings
          UIRow(
            UIBox(
              SecondaryButton(
                () => t("openArTape"),
                () => {
                  void launchArSession("tape", {
                    onFallbackToGyro3D: () => opts.onOpenStudio3D(true),
                    onOpenUnsupportedModal: () => {
                      arUnsupportedOpenSig.value = true
                    },
                  })
                },
                { name: "projects-ar-tape-btn", icon: ICONS.ruler, fullWidth: true },
              ),
            ).style({ flexGrow: 1, flexBasis: 0 }),
            UIBox(
              SecondaryButton(
                () => t("editRoom"),
                () => wizard.openEdit(),
                { name: "projects-edit-room-btn", icon: ICONS.sliders, fullWidth: true },
              ),
            ).style({ flexGrow: 1, flexBasis: 0 }),
          ).style({ gap: 8, mt: 8 }),
        ).style({ mb: 20 }),

        // ALL PROJECTS & TEMPLATES LIST
        SectionTitle(() => t("myProjects")),

        UIColumn(() => {
          const list = projectsSig.value
          const cur = settingsSig.value.currency
          return list.map((project) => {
            const rep = evaluateErgonomics(project)
            const bud = calculateBudget(project)
            const tone = getScoreTone(rep.score)

            return UIButton(
              UIColumn(
                UIRow(
                  UIColumn(
                    UIText(project.name).style({
                      color: colors.text,
                      fontSize: 15,
                      fontWeight: 700,
                    }),
                    UIText(
                      `${Math.round(project.room.width * 100)}×${Math.round(project.room.depth * 100)} ${t("cmUnit")} · ${t("areaSqm", { n: rep.roomAreaSqm })} · ${t("itemsCount", { n: project.items.length })}`,
                    ).style({ color: colors.textMuted, fontSize: 12, mt: 3 }),
                  ).style({ flexGrow: 1, flexShrink: 1 }),
                  StatusBadge(
                    () => (activeProjectIdSig.value === project.id ? t("selectedBadge") : `${rep.score}/100`),
                    () => (activeProjectIdSig.value === project.id ? colors.accentText : tone.color),
                    () => (activeProjectIdSig.value === project.id ? colors.accent : tone.bg),
                  ),
                ).style({ alignItems: "center", gap: 8 }),

                UIRow(
                  UIText(`${t("budgetShort")}: ${formatMoney(bud.totalRub, cur)}`).style({
                    color: colors.textMuted,
                    fontSize: 12,
                    fontWeight: 600,
                    flexGrow: 1,
                  }),
                  UIButton(
                    UIImage(ICONS.copy).style({ width: 15, height: 15, tintColor: colors.textMuted }),
                  )
                    .named(`project-dup-${project.id}`)
                    .style({ width: 32, height: 32, p: 0, alignItems: "center", justifyContent: "center", borderRadius: 8, bgColor: colors.surfaceAlt })
                    .onClick(() => {
                      duplicateProject(project.id)
                      haptic("selection")
                    }),
                  list.length > 1
                    ? UIButton(
                        UIImage(ICONS.trash).style({ width: 15, height: 15, tintColor: colors.danger }),
                      )
                        .named(`project-del-${project.id}`)
                        .style({ width: 32, height: 32, p: 0, alignItems: "center", justifyContent: "center", borderRadius: 8, bgColor: colors.dangerSoft })
                        .onClick(() => {
                          if (deleteProject(project.id)) {
                            haptic("rigid")
                            toast(t("roomDeletedToast"))
                          }
                        })
                    : null,
                ).style({ alignItems: "center", alignSelf: "stretch", gap: 6, mt: 10 }),
              ).style({ alignSelf: "stretch" }),
            )
              .named(`project-card-${project.id}`)
              .style({
                flexDirection: "column",
                bgColor: colors.surface,
                borderColor: () => (activeProjectIdSig.value === project.id ? colors.accent : colors.border),
                borderWidth: () => (activeProjectIdSig.value === project.id ? 2 : 1),
                borderRadius: 16,
                p: 14,
                alignItems: "stretch",
                alignSelf: "stretch",
                $pressed: { opacity: 0.86 },
              })
              .onClick(() => {
                selectProject(project.id)
                haptic("selection")
              })
          })
        }).style({ gap: 10, mt: 10 }),
      ).style({
        pt: "comfort-top",
        pb: "comfort-bottom",
        px: 16,
      }),
    ).style({ flexGrow: 1 }),
  )
    .named("projects-screen")
    .style({ bgColor: colors.bg })
    .widgets(wizard.sheet, arUnsupportedModal)

  return screen
}
