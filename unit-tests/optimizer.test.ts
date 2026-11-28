import assert from "node:assert/strict"
import test from "node:test"
import { evaluateErgonomics } from "../src/domain/ergonomics.ts"
import { optimizeRoomLayout, sanitizeAiPlacements } from "../src/domain/layoutOptimizer.ts"
import { createPresetProjects } from "../src/domain/presets.ts"

test("On-device optimizer resolves intentional collisions and improves ergonomic score", () => {
  const studio = createPresetProjects("ru")[0]!
  // Pile multiple items right in the middle and in front of the door
  const messy = {
    ...studio,
    items: studio.items.map((item, idx) =>
      item.kind === "rug"
        ? item
        : {
            ...item,
            x: idx % 2 === 0 ? -0.2 : -1.2,
            z: idx % 2 === 0 ? 0.1 : 1.5,
          },
    ),
  }

  const before = evaluateErgonomics(messy)
  assert.ok(before.collisions.length > 0, "Messy test room must start with collisions")

  const result = optimizeRoomLayout(messy, "spacious", "ru")
  assert.equal(result.engine, "on-device")
  assert.equal(result.placements.length, messy.items.length)
  assert.ok(result.scoreAfter > before.score, `Expected score to improve (${before.score} -> ${result.scoreAfter})`)

  const applied = {
    ...messy,
    items: messy.items.map((it) => {
      const p = result.placements.find((pl) => pl.id === it.id)!
      return { ...it, x: p.x, z: p.z, rotationDeg: p.rotationDeg }
    }),
  }
  const after = evaluateErgonomics(applied)
  assert.equal(after.collisions.length, 0, "Optimized room should have 0 collisions")
  assert.equal(after.doorBlockedIds.length, 0, "Optimized room should keep door clear")
})

test("sanitizeAiPlacements clamps out-of-bounds AI coordinates safely", () => {
  const office = createPresetProjects("en")[1]!
  const badAi = office.items.map((item) => ({
    id: item.id,
    x: 99,
    z: -42,
    rotationDeg: 373,
  }))
  const sanitized = sanitizeAiPlacements(office, badAi)
  assert.equal(sanitized.length, office.items.length)
  for (const p of sanitized) {
    assert.ok(Math.abs(p.x) <= office.room.width * 0.5)
    assert.ok(Math.abs(p.z) <= office.room.depth * 0.5)
    assert.ok(p.rotationDeg >= 0 && p.rotationDeg < 360)
  }
})
