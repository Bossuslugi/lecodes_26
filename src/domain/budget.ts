import type {
  BudgetLine,
  BudgetSummary,
  CurrencyCode,
  ErgonomicsReport,
  FurnitureKind,
  Language,
  RoomProject,
} from "./types"

const CURRENCY_RATE: Record<CurrencyCode, number> = {
  RUB: 1,
  USD: 0.011,
  EUR: 0.01,
}

export const formatMoney = (amountRub: number, currency: CurrencyCode): string => {
  const converted = Math.round(amountRub * CURRENCY_RATE[currency])
  const abs = Math.abs(converted)
  const grouped = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, " ")
  const sign = converted < 0 ? "-" : ""
  if (currency === "RUB") return `${sign}${grouped} ₽`
  if (currency === "USD") return `${sign}$${grouped}`
  return `${sign}€${grouped}`
}

export const calculateBudget = (project: RoomProject): BudgetSummary => {
  const lines: BudgetLine[] = project.items.map((item) => {
    const effectiveRub = item.owned ? 0 : Math.max(0, Math.round(item.priceRub))
    return {
      itemId: item.id,
      kind: item.kind,
      widthCm: Math.round(item.width * 100),
      depthCm: Math.round(item.depth * 100),
      priceRub: Math.max(0, Math.round(item.priceRub)),
      owned: item.owned,
      effectiveRub,
    }
  })

  const totalRub = lines.reduce((sum, l) => sum + l.effectiveRub, 0)
  const ownedCount = lines.filter((l) => l.owned).length
  const buyCount = lines.length - ownedCount
  const targetRub = Math.max(0, Math.round(project.targetBudgetRub))
  const remainingRub = targetRub - totalRub

  return {
    totalRub,
    ownedCount,
    buyCount,
    targetRub,
    remainingRub,
    overBudget: targetRub > 0 && totalRub > targetRub,
    lines,
  }
}

export const formatBudgetClipboardText = (
  project: RoomProject,
  summary: BudgetSummary,
  report: ErgonomicsReport,
  lang: Language,
  currency: CurrencyCode,
  nameOfKind: (kind: FurnitureKind) => string,
): string => {
  const wCm = Math.round(project.room.width * 100)
  const dCm = Math.round(project.room.depth * 100)
  const hCm = Math.round(project.room.height * 100)
  const header =
    lang === "ru"
      ? [
          `Planiro 3D — ${project.name}`,
          `Комната: ${wCm} × ${dCm} × ${hCm} см (${report.roomAreaSqm} м²)`,
          `Эргономика: ${report.score}/100 · Свободный пол: ${report.freeFloorPct}%`,
          "",
          "Спецификация мебели:",
        ]
      : [
          `Planiro 3D — ${project.name}`,
          `Room: ${wCm} × ${dCm} × ${hCm} cm (${report.roomAreaSqm} m²)`,
          `Ergonomics: ${report.score}/100 · Open floor: ${report.freeFloorPct}%`,
          "",
          "Furniture specification:",
        ]

  const rows = summary.lines.map((line, idx) => {
    const label = nameOfKind(line.kind)
    const price = line.owned
      ? lang === "ru"
        ? "уже есть (0)"
        : "owned (0)"
      : formatMoney(line.priceRub, currency)
    return `${idx + 1}. ${label} (${line.widthCm}×${line.depthCm} ${lang === "ru" ? "см" : "cm"}) — ${price}`
  })

  const totalLine =
    lang === "ru"
      ? `\nИтого к покупке: ${formatMoney(summary.totalRub, currency)} (бюджет: ${formatMoney(summary.targetRub, currency)})`
      : `\nTotal to buy: ${formatMoney(summary.totalRub, currency)} (budget: ${formatMoney(summary.targetRub, currency)})`

  return [...header, ...rows, totalLine].join("\n")
}
