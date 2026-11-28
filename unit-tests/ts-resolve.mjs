import { existsSync } from "node:fs"
import { registerHooks } from "node:module"
import { fileURLToPath, pathToFileURL } from "node:url"
import { dirname, resolve } from "node:path"

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      (specifier.startsWith("./") || specifier.startsWith("../")) &&
      !specifier.endsWith(".ts") &&
      !specifier.endsWith(".js") &&
      !specifier.endsWith(".mjs") &&
      context.parentURL
    ) {
      const parentDir = dirname(fileURLToPath(context.parentURL))
      const tsPath = resolve(parentDir, `${specifier}.ts`)
      if (existsSync(tsPath)) {
        return { url: pathToFileURL(tsPath).href, shortCircuit: true }
      }
      const indexTsPath = resolve(parentDir, specifier, "index.ts")
      if (existsSync(indexTsPath)) {
        return { url: pathToFileURL(indexTsPath).href, shortCircuit: true }
      }
    }
    return nextResolve(specifier, context)
  },
})
