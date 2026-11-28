import { formatMoney } from "../domain/budget"
import { CATALOG_CATEGORIES, FURNITURE_CATALOG } from "../domain/catalog"
import type { FurnitureCategory } from "../domain/types"
import { kindName, t } from "../i18n"
import { activeProjectSig, addFurnitureToActiveRoom, projectRevisionSig, settingsSig } from "../state/store"
import { haptic } from "../theme/haptics"
import { colors } from "../theme/tokens"
import { SectionTitle } from "./components"
import { furnitureIcon, ICONS } from "./icons"

export const createCatalogScreen = (opts: { onOpenStudio3D: () => void }): UIScreen => {
  const activeCatSig = signal<"all" | FurnitureCategory>("all")

  return UIScreen(
    UIColumn(
      // Header
      UIColumn(
        SectionTitle(() => t("catalogTitle"), () => t("catalogSubtitle")),
        UIScrollable(
          UIRow(
            ...(["all", ...CATALOG_CATEGORIES] as const).map((cat) =>
              UIButton(
                UIText(() => (cat === "all" ? t("catAll") : t(`cat_${cat}` as any))).style({
                  color: () => (activeCatSig.value === cat ? colors.accentText : colors.textMuted),
                  fontSize: 12,
                  fontWeight: 600,
                }),
              )
                .named(`catalog-filter-${cat}`)
                .style({
                  bgColor: () => (activeCatSig.value === cat ? colors.accent : colors.surface),
                  borderColor: () => (activeCatSig.value === cat ? colors.accent : colors.border),
                  borderWidth: 1,
                  borderRadius: 999,
                  px: 13,
                  py: 8,
                  $pressed: { opacity: 0.8 },
                })
                .onClick(() => {
                  activeCatSig.value = cat
                  haptic("selection")
                }),
            ),
          ).style({ gap: 8 }),
        ).style({ scrollDirection: "horizontal", showScrollbar: false, mt: 12 }),
      ).style({
        pt: "comfort-top",
        px: 16,
        pb: 10,
      }),

      // Furniture list
      UIScrollable(
        UIColumn(() => {
          void projectRevisionSig.value
          const cat = activeCatSig.value
          const cur = settingsSig.value.currency
          const proj = activeProjectSig.value
          const items =
            cat === "all" ? FURNITURE_CATALOG : FURNITURE_CATALOG.filter((s) => s.category === cat)

          return items.map((spec) => {
            const getCount = (): number => {
              void projectRevisionSig.value
              return activeProjectSig.value.items.filter((i) => i.kind === spec.kind).length
            }
            return UIRow(
              UIBox(
                UIImage(furnitureIcon(spec.kind)).style({ width: 22, height: 22, tintColor: spec.defaultColor }),
              ).style({
                width: 48,
                height: 48,
                borderRadius: 14,
                bgColor: colors.surfaceAlt,
                alignItems: "center",
                justifyContent: "center",
              }),
              UIColumn(
                UIText(() => kindName(spec.kind)).style({
                  color: colors.text,
                  fontSize: 15,
                  fontWeight: 700,
                }),
                UIRow(
                  UIText(
                    `${Math.round(spec.defaultWidth * 100)}×${Math.round(spec.defaultDepth * 100)} ${t("cmUnit")}`,
                  ).style({ color: colors.textMuted, fontSize: 12 }),
                  UIBox(
                    UIText(() => `×${getCount()}`).style({
                      color: colors.success,
                      fontSize: 11,
                      fontWeight: 700,
                    }),
                  ).style({
                    display: () => (getCount() > 0 ? "flex" : "none"),
                    bgColor: colors.successSoft,
                    borderRadius: 999,
                    px: 8,
                    py: 2,
                  }),
                ).style({ alignItems: "center", gap: 6, mt: 3 }),
                UIRow(
                  UIText(formatMoney(spec.defaultPriceRub, cur)).style({
                    color: colors.text,
                    fontSize: 13,
                    fontWeight: 700,
                  }),
                  UIRow(
                    ...spec.swatches.slice(0, 4).map((hex) =>
                      UIBox().style({
                        width: 11,
                        height: 11,
                        borderRadius: 99,
                        bgColor: hex,
                        borderColor: colors.border,
                        borderWidth: 1,
                      }),
                    ),
                  ).style({ gap: 4, ml: 8 }),
                ).style({ alignItems: "center", mt: 5 }),
              ).style({ flexGrow: 1, flexShrink: 1, minWidth: 0 }),

              UIButton(
                UIRow(
                  UIImage(ICONS.plus).style({ width: 14, height: 14, tintColor: colors.accentText }),
                  UIText(() => t("addToRoom")).style({
                    color: colors.accentText,
                    fontSize: 12,
                    fontWeight: 700,
                  }),
                ).style({ alignItems: "center", gap: 4 }),
              )
                .named(`catalog-add-${spec.kind}`)
                .style({
                  bgColor: colors.accent,
                  borderRadius: 11,
                  px: 12,
                  py: 9,
                  $pressed: { opacity: 0.8 },
                })
                .onClick(() => {
                  addFurnitureToActiveRoom(spec.kind)
                  haptic("medium")
                  toast(t("addedToRoomToast", { name: kindName(spec.kind) }))
                }),
            ).style({
              alignItems: "center",
              gap: 12,
              bgColor: colors.surface,
              borderColor: colors.border,
              borderWidth: 1,
              borderRadius: 16,
              p: 12,
            })
          })
        }).style({
          gap: 10,
          px: 16,
          pt: 4,
          pb: "comfort-bottom",
        }),
      ).style({ flexGrow: 1 }),
    ).style({ flexGrow: 1 }),
  )
    .named("catalog-screen")
    .style({ bgColor: colors.bg })
}
