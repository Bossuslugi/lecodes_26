import { evaluateErgonomics } from "../domain/ergonomics"
import { optimizeRoomLayout, sanitizeAiPlacements } from "../domain/layoutOptimizer"
import type { AiMode, AiOptimizationResult, Language, OptimizationGoal, RoomProject } from "../domain/types"
import { analyzeAndOptimizeRoom } from "./designer.server"

const ALLOWED_WALLS = new Set(["#EFECE4", "#E7E2D6", "#E4EAE6", "#E5E8EE", "#EDE2DC", "#D7DBE0"])

/**
 * Hybrid AI advisor:
 * 1. When online and aiMode === "auto", calls LeCodes Server typed `ai.send<T>()`.
 * 2. Validates every returned coordinate via geometric sanitizer (`sanitizeAiPlacements`).
 * 3. On offline, unlinked server, or AI credit/budget error (`RpcError`), seamlessly runs
 *    our deterministic On-Device Constraint Solver so the user ALWAYS gets an instant result.
 */
export const runHybridRoomOptimization = async (
  project: RoomProject,
  goal: OptimizationGoal,
  lang: Language,
  aiMode: AiMode,
): Promise<AiOptimizationResult> => {
  const beforeReport = evaluateErgonomics(project)

  if (aiMode === "auto" && online.value && project.items.length > 0) {
    try {
      const res = await analyzeAndOptimizeRoom({
        language: lang,
        goal,
        roomWidthM: project.room.width,
        roomDepthM: project.room.depth,
        doorWall: project.room.door.wall,
        windowWall: project.room.window.wall,
        items: project.items.map((i) => ({
          id: i.id,
          kind: i.kind,
          width: i.width,
          depth: i.depth,
          x: i.x,
          z: i.z,
          rotationDeg: i.rotationDeg,
        })),
      })

      const placements = sanitizeAiPlacements(project, res.placements)
      const simulated: RoomProject = {
        ...project,
        items: project.items.map((it) => {
          const p = placements.find((x) => x.id === it.id)
          return p ? { ...it, x: p.x, z: p.z, rotationDeg: p.rotationDeg } : it
        }),
      }
      const afterReport = evaluateErgonomics(simulated)

      // If LLM produced worse collisions than our local solver, refine placements locally while keeping AI tips
      const localFallback = afterReport.collisions.length > 0 ? optimizeRoomLayout(project, goal, lang) : null
      const finalPlacements = localFallback ? localFallback.placements : placements
      const finalScore = localFallback ? localFallback.scoreAfter : afterReport.score

      return {
        engine: "lecodes-ai",
        goal,
        summary: res.summary,
        tips: res.tips.slice(0, 5),
        scoreBefore: beforeReport.score,
        scoreAfter: finalScore,
        placements: finalPlacements,
        palette: {
          wallColor: ALLOWED_WALLS.has(res.wallColor) ? res.wallColor : "#EFECE4",
          floorStyle: res.floorStyle === "walnut" || res.floorStyle === "concrete" ? res.floorStyle : "oak",
          accentHex: /^#[0-9A-Fa-f]{6}$/.test(res.accentHex) ? res.accentHex : "#D95D39",
        },
      }
    } catch (err) {
      const local = optimizeRoomLayout(project, goal, lang)
      const reason = err instanceof Error ? err.message : "server unavailable"
      return { ...local, fallbackReason: reason }
    }
  }

  return optimizeRoomLayout(project, goal, lang)
}
