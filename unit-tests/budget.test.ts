import assert from "node:assert/strict"
import test from "node:test"
import { calculateBudget, formatBudgetClipboardText, formatMoney } from "../src/domain/budget.ts"
import { evaluateErgonomics } from "../src/domain/ergonomics.ts"
import { createPresetProjects } from "../src/domain/presets.ts"

test("Budget calculation excludes owned items and detects over-budget state", () => {
  const studio = createPresetProjects("ru")[0]!
  const full = calculateBudget(studio)
  assert.ok(full.totalRub > 0)
  assert.equal(full.ownedCount, 0)
  assert.equal(full.buyCount, studio.items.length)

  const sofaPrice = studio.items.find((i) => i.kind === "sofa")!.priceRub
  const withOwned = {
    ...studio,
    targetBudgetRub: 50000,
    items: studio.items.map((i) => (i.kind === "sofa" ? { ...i, owned: true } : i)),
  }
  const updated = calculateBudget(withOwned)
  assert.equal(updated.totalRub, full.totalRub - sofaPrice)
  assert.equal(updated.ownedCount, 1)
  assert.equal(updated.overBudget, true)
})

test("Currency formatting and clipboard export render cleanly in RU and EN", () => {
  assert.equal(formatMoney(54900, "RUB"), "54 900 ₽")
  assert.equal(formatMoney(100000, "USD"), "$1 100")
  assert.equal(formatMoney(100000, "EUR"), "€1 000")

  const project = createPresetProjects("en")[1]!
  const summary = calculateBudget(project)
  const report = evaluateErgonomics(project)
  const txt = formatBudgetClipboardText(project, summary, report, "en", "USD", (k) => k)
  assert.ok(txt.includes("Planiro 3D"))
  assert.ok(txt.includes("Ergonomics:"))
  assert.ok(txt.includes("$"))
})
