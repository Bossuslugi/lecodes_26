import type { ErgonomicsIssue, FurnitureKind, Language, RoomProject } from "../domain/types"
import { EN } from "./en"
import { RU, type TranslationKey } from "./ru"

export type { TranslationKey }

export const currentLanguage = signal<Language>("ru")

export const setLanguage = (lang: Language): void => {
  currentLanguage.value = lang
}

export const t = (key: TranslationKey, params?: Record<string, string | number>): string => {
  const dict = currentLanguage.value === "en" ? EN : RU
  let str: string = dict[key] ?? RU[key] ?? key
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      str = str.split(`{${k}}`).join(String(v))
    }
  }
  return str
}

export const kindName = (kind: FurnitureKind): string => t(`kind_${kind}` as TranslationKey)

export const formatIssueText = (issue: ErgonomicsIssue, project: RoomProject): string => {
  const names = issue.itemIds
    .map((id) => {
      const it = project.items.find((x) => x.id === id)
      return it ? kindName(it.kind) : id
    })
    .join(" ↔ ")

  return t(`issue_${issue.code}` as TranslationKey, {
    items: names,
    cm: issue.metricCm ?? 0,
    pct: issue.metricPct ?? 0,
  })
}
