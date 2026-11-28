import type { AiMode, CurrencyCode, Language, ThemeMode } from "../domain/types"
import { t } from "../i18n"
import { restoreDemoProjects, settingsSig, updateSettings } from "../state/store"
import { haptic } from "../theme/haptics"
import { colors } from "../theme/tokens"
import { Card, SecondaryButton, SectionTitle, SegmentedControl, StatusBadge } from "./components"
import { ICONS } from "./icons"

const diagRow = (
  label: () => string,
  value: () => string,
  ok: () => boolean,
): UIRow =>
  UIRow(
    UIText(label).style({ color: colors.textMuted, fontSize: 13, flexGrow: 1 }),
    StatusBadge(
      value,
      () => (ok() ? colors.success : colors.warning),
      () => (ok() ? colors.successSoft : colors.warningSoft),
    ),
  ).style({ alignItems: "center", py: 5 })

export const createSettingsScreen = (): UIScreen =>
  UIScreen(
    UIScrollable(
      UIColumn(
        SectionTitle(() => t("settingsTitle")),

        Card(
          // Language RU / EN
          UIText(() => t("settingsLanguage")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mb: 6,
          }),
          SegmentedControl<Language>(
            [
              { value: "ru", label: "Русский", name: "settings-lang-ru" },
              { value: "en", label: "English", name: "settings-lang-en" },
            ],
            () => settingsSig.value.language,
            (language) => updateSettings({ language }),
          ),

          // Theme Light / Dark
          UIText(() => t("settingsTheme")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mt: 14,
            mb: 6,
          }),
          SegmentedControl<ThemeMode>(
            [
              { value: "light", label: () => t("themeLight"), name: "settings-theme-light" },
              { value: "dark", label: () => t("themeDark"), name: "settings-theme-dark" },
            ],
            () => settingsSig.value.themeMode,
            (themeMode) => updateSettings({ themeMode }),
          ),

          // Currency
          UIText(() => t("settingsCurrency")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mt: 14,
            mb: 6,
          }),
          SegmentedControl<CurrencyCode>(
            [
              { value: "RUB", label: "₽ RUB", name: "settings-cur-rub" },
              { value: "USD", label: "$ USD", name: "settings-cur-usd" },
              { value: "EUR", label: "€ EUR", name: "settings-cur-eur" },
            ],
            () => settingsSig.value.currency,
            (currency) => updateSettings({ currency }),
          ),

          // Grid Snap
          UIText(() => t("settingsGridSnap")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mt: 14,
            mb: 6,
          }),
          SegmentedControl<0 | 5 | 10>(
            [
              { value: 0, label: () => t("snapOff") },
              { value: 5, label: () => `5 ${t("cmUnit")}` },
              { value: 10, label: () => `10 ${t("cmUnit")}` },
            ],
            () => settingsSig.value.snapCm,
            (snapCm) => updateSettings({ snapCm }),
          ),

          // Hybrid AI Mode
          UIText(() => t("settingsAiMode")).style({
            color: colors.textMuted,
            fontSize: 12,
            fontWeight: 600,
            mt: 14,
            mb: 6,
          }),
          SegmentedControl<AiMode>(
            [
              { value: "auto", label: () => t("aiModeAuto") },
              { value: "offline", label: () => t("aiModeOffline") },
            ],
            () => settingsSig.value.aiMode,
            (aiMode) => updateSettings({ aiMode }),
          ),
        ).style({ mt: 12, mb: 16 }),

        // Restore demo projects button
        SecondaryButton(
          () => t("settingsResetDemo"),
          () => {
            restoreDemoProjects()
            haptic("success")
            toast(t("settingsResetDone"))
          },
          { name: "settings-reset-demo-btn", icon: ICONS.refresh, fullWidth: true },
        ),

        // LeCodes Runtime Diagnostics Card
        Card(
          UIRow(
            UIImage(ICONS.cpu).style({ width: 17, height: 17, tintColor: colors.accent }),
            UIText(() => t("diagnosticsTitle")).style({
              color: colors.text,
              fontSize: 15,
              fontWeight: 700,
            }),
          ).style({ alignItems: "center", gap: 8, mb: 10 }),

          diagRow(
            () => t("diagPlatform"),
            () => String(device.platform || "unknown"),
            () => true,
          ),
          diagRow(
            () => t("diagAr"),
            () => (ARScene.supported && device.platform !== "web" ? t("yes") : t("fallbackActive")),
            () => ARScene.supported && device.platform !== "web",
          ),
          diagRow(
            () => t("diagMotion"),
            () => (device.motion.available ? t("yes") : t("fallbackActive")),
            () => device.motion.available,
          ),
          diagRow(
            () => t("diagGlassTab"),
            () => (UIGlassTabBarNode.supported ? t("yes") : t("fallbackActive")),
            () => UIGlassTabBarNode.supported,
          ),
          diagRow(
            () => t("diagOnline"),
            () => (online.value ? t("yes") : t("no")),
            () => online.value,
          ),
        ).style({ mt: 16 }),
      ).style({
        pt: "comfort-top",
        pb: "comfort-bottom",
        px: 16,
      }),
    ).style({ flexGrow: 1 }),
  )
    .named("settings-screen")
    .style({ bgColor: colors.bg })
