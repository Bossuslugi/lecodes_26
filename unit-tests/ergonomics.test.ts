import assert from "node:assert/strict"
import test from "node:test"
import { evaluateErgonomics } from "../src/domain/ergonomics.ts"
import { createPresetProjects } from "../src/domain/presets.ts"

test("All 3 starter room presets are collision-free and score >= 85/100", () => {
  const presets = createPresetProjects("ru")
  assert.equal(presets.length, 3)

  for (const project of presets) {
    const report = evaluateErgonomics(project)
    assert.equal(
      report.collisions.length,
      0,
      `Preset "${project.name}" should have 0 collisions, found ${JSON.stringify(report.collisions)}`,
    )
    assert.equal(
      report.doorBlockedIds.length,
      0,
      `Preset "${project.name}" should not block door, found ${JSON.stringify(report.doorBlockedIds)}`,
    )
    assert.equal(
      report.outOfBoundsIds.length,
      0,
      `Preset "${project.name}" should stay inside walls, found ${JSON.stringify(report.outOfBoundsIds)}`,
    )
    assert.ok(
      report.score >= 85,
      `Preset "${project.name}" expected score >= 85, got ${report.score} (${JSON.stringify(report.issues)})`,
    )
  }
})

test("Ergonomics detects collisions, door block, and penalizes score", () => {
  const studio = createPresetProjects("ru")[0]!
  const cleanReport = evaluateErgonomics(studio)

  // Move armchair directly on top of sofa and move tv_stand to block south door
  const broken = {
    ...studio,
    items: studio.items.map((item) => {
      if (item.id === "st-armchair") return { ...item, x: -1.68, z: -0.05 }
      if (item.id === "st-tv") return { ...item, x: -1.26, z: 1.65 }
      return item
    }),
  }

  const brokenReport = evaluateErgonomics(broken)
  assert.ok(brokenReport.collisions.length >= 1, "Expected at least 1 collision")
  assert.ok(brokenReport.doorBlockedIds.length >= 1, "Expected door blockage")
  assert.ok(brokenReport.score < cleanReport.score - 30, "Score should drop sharply on critical errors")
})
