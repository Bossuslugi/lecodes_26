import { haptic } from "../theme/haptics"
import { colors } from "../theme/tokens"
import type { IconSource } from "./icons"

export const Card = (...children: UINodeChild[]): UIColumn =>
  UIColumn(...children).style({
    bgColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 18,
    p: 16,
  })

export const SectionTitle = (text: string | (() => string), subtitle?: string | (() => string)): UIColumn =>
  UIColumn(
    UIText(text).style({
      color: colors.text,
      fontSize: 17,
      fontWeight: 700,
    }),
    subtitle
      ? UIText(subtitle).style({
          color: colors.textMuted,
          fontSize: 12,
          mt: 3,
        })
      : null,
  )

export const PrimaryButton = (
  label: string | (() => string),
  onClick: () => void,
  opts: { name?: string; icon?: IconSource; fullWidth?: boolean } = {},
): UIButton => {
  const btn = UIButton(
    UIRow(
      opts.icon ? UIImage(opts.icon).style({ width: 16, height: 16, tintColor: colors.accentText }) : null,
      UIText(label).style({ color: colors.accentText, fontSize: 14, fontWeight: 700 }),
    ).style({ alignItems: "center", justifyContent: "center", gap: 8 }),
  )
    .style({
      bgColor: colors.accent,
      borderRadius: 13,
      px: 16,
      py: 13,
      alignItems: "center",
      justifyContent: "center",
      ...(opts.fullWidth ? { alignSelf: "stretch" as const } : {}),
      $pressed: { opacity: 0.82 },
    })
    .onClick(() => {
      haptic("medium")
      onClick()
    })
  if (opts.name) btn.named(opts.name)
  return btn
}

export const SecondaryButton = (
  label: string | (() => string),
  onClick: () => void,
  opts: { name?: string; icon?: IconSource; fullWidth?: boolean; danger?: boolean } = {},
): UIButton => {
  const fg = opts.danger ? colors.danger : colors.text
  const bg = opts.danger ? colors.dangerSoft : colors.surfaceAlt
  const btn = UIButton(
    UIRow(
      opts.icon ? UIImage(opts.icon).style({ width: 15, height: 15, tintColor: fg }) : null,
      UIText(label).style({ color: fg, fontSize: 13, fontWeight: 600 }),
    ).style({ alignItems: "center", justifyContent: "center", gap: 6 }),
  )
    .style({
      bgColor: bg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      px: 14,
      py: 11,
      alignItems: "center",
      justifyContent: "center",
      ...(opts.fullWidth ? { alignSelf: "stretch" as const } : {}),
      $pressed: { opacity: 0.78 },
    })
    .onClick(() => {
      haptic("selection")
      onClick()
    })
  if (opts.name) btn.named(opts.name)
  return btn
}

export const StatusBadge = (
  label: string | (() => string),
  fg: string | (() => string),
  bg: string | (() => string),
): UIBox =>
  UIBox(
    UIText(label).style({
      color: fg,
      fontSize: 11,
      fontWeight: 700,
    }),
  ).style({
    bgColor: bg,
    borderRadius: 999,
    px: 10,
    py: 4,
    alignSelf: "flex-start",
  })

export const MetricTile = (
  label: string | (() => string),
  value: string | (() => string),
  accentColor?: string | (() => string),
): UIColumn =>
  UIColumn(
    UIText(value).style({
      color: accentColor ?? colors.text,
      fontSize: 17,
      fontWeight: 700,
    }),
    UIText(label).style({
      color: colors.textMuted,
      fontSize: 11,
      mt: 2,
    }),
  ).style({
    bgColor: colors.surfaceAlt,
    borderRadius: 12,
    px: 12,
    py: 10,
    flexGrow: 1,
    flexBasis: 0,
  })

/** Tactile stepper control (- / value / +) for precise mobile dimensions, rotation, and pricing. */
export const StepperRow = (opts: {
  label: string | (() => string)
  valueText: () => string
  onDec: () => void
  onInc: () => void
  decName?: string
  incName?: string
}): UIRow => {
  const decBtn = UIButton(
    UIImage(assetIcon("lucide:minus")).style({ width: 15, height: 15, tintColor: colors.text }),
  )
    .style({
      width: 34,
      height: 34,
      borderRadius: 10,
      bgColor: colors.surfaceAlt,
      borderColor: colors.border,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
      $pressed: { opacity: 0.72 },
    })
    .onClick(() => {
      haptic("tick")
      opts.onDec()
    })
  if (opts.decName) decBtn.named(opts.decName)

  const incBtn = UIButton(
    UIImage(assetIcon("lucide:plus")).style({ width: 15, height: 15, tintColor: colors.text }),
  )
    .style({
      width: 34,
      height: 34,
      borderRadius: 10,
      bgColor: colors.surfaceAlt,
      borderColor: colors.border,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
      $pressed: { opacity: 0.72 },
    })
    .onClick(() => {
      haptic("tick")
      opts.onInc()
    })
  if (opts.incName) incBtn.named(opts.incName)

  return UIRow(
    UIText(opts.label).style({
      color: colors.text,
      fontSize: 13,
      fontWeight: 600,
      flexGrow: 1,
    }),
    UIRow(
      decBtn,
      UIBox(
        UIText(opts.valueText).style({
          color: colors.text,
          fontSize: 13,
          fontWeight: 700,
          textAlign: "center",
        }),
      ).style({ minWidth: 74, alignItems: "center", justifyContent: "center" }),
      incBtn,
    ).style({ alignItems: "center", gap: 6 }),
  ).style({ alignItems: "center", alignSelf: "stretch", py: 4 })
}

export interface SegmentOption<T extends string | number> {
  value: T
  label: string | (() => string)
  name?: string
}

export const SegmentedControl = <T extends string | number>(
  options: readonly SegmentOption<T>[],
  getActive: () => T,
  onSelect: (value: T) => void,
): UIRow =>
  UIRow(
    ...options.map((opt) => {
      const btn = UIButton(
        UIText(opt.label).style({
          color: () => (getActive() === opt.value ? colors.accentText : colors.textMuted),
          fontSize: 12,
          fontWeight: 600,
          textAlign: "center",
        }),
      )
        .style({
          flexGrow: 1,
          flexBasis: 0,
          py: 8,
          px: 8,
          borderRadius: 9,
          alignItems: "center",
          justifyContent: "center",
          bgColor: () => (getActive() === opt.value ? colors.accent : "transparent"),
          $pressed: { opacity: 0.8 },
        })
        .onClick(() => {
          haptic("selection")
          onSelect(opt.value)
        })
      if (opt.name) btn.named(opt.name)
      return btn
    }),
  ).style({
    bgColor: colors.surfaceAlt,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    p: 3,
    gap: 3,
    alignSelf: "stretch",
  })

export const SheetHandle = (): UIBox =>
  UIBox().style({
    width: 38,
    height: 4,
    borderRadius: 99,
    bgColor: colors.border,
    alignSelf: "center",
    mb: 12,
  })
