import type { FloorStyle } from "../domain/types"

const floorCache = new Map<FloorStyle, Canvas>()
let wallTextureCache: Canvas | null = null
let fabricTextureCache: Canvas | null = null
let rugTextureCache: Canvas | null = null

/** Deterministic pseudo-random helper for crisp procedural grain (zero external images). */
const hash = (n: number): number => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453123
  return x - Math.floor(x)
}

/** Procedural 256×256 architectural floor texture baked via LeCodes Canvas for 3D Material.lit(). */
export const getFloorTexture = (style: FloorStyle): Canvas => {
  const cached = floorCache.get(style)
  if (cached) return cached

  const size = 256
  const c = new Canvas(size, size, { pixelRatio: 1 })

  if (style === "concrete") {
    c.fillStyle = "#CFCBC3"
    c.fillRect(0, 0, size, size)
    // Subtle architectural micro-cement tiles + mineral grain
    for (let i = 0; i < 420; i++) {
      const x = hash(i * 3) * size
      const y = hash(i * 3 + 1) * size
      const r = 1 + hash(i * 3 + 2) * 3.5
      c.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.08)" : "rgba(55,60,68,0.07)"
      c.beginPath().arc(x, y, r, 0, Math.PI * 2).fill()
    }
    c.strokeStyle = "rgba(85,82,76,0.22)"
    c.lineWidth = 1.5
    for (let p = 64; p < size; p += 64) {
      c.beginPath().moveTo(p, 0).lineTo(p, size).stroke()
      c.beginPath().moveTo(0, p).lineTo(size, p).stroke()
    }
  } else {
    const isWalnut = style === "walnut"
    const baseColors = isWalnut
      ? ["#7A5A42", "#6F503A", "#86644A", "#684B36", "#7F5E45"]
      : ["#D7BE9C", "#CEB38F", "#DFC8A8", "#C8AC86", "#D2B896"]
    const seamColor = isWalnut ? "rgba(42,28,18,0.42)" : "rgba(122,94,64,0.28)"

    const rows = 8
    const rowH = size / rows
    for (let row = 0; row < rows; row++) {
      const y = row * rowH
      const offset = (row % 2) * 64 + Math.floor(hash(row + 11) * 28)
      const plankW = 128
      for (let col = -1; col <= 2; col++) {
        const x = col * plankW + offset - 64
        const ci = Math.floor(hash(row * 17 + col * 31 + 7) * baseColors.length)
        c.fillStyle = baseColors[ci]!
        c.fillRect(x, y, plankW, rowH)

        // Fine wood grain lines
        c.strokeStyle = isWalnut ? "rgba(255,235,210,0.06)" : "rgba(110,80,48,0.08)"
        c.lineWidth = 1
        for (let g = 0; g < 4; g++) {
          const gy = y + 4 + g * (rowH / 4.4)
          c.beginPath().moveTo(x + 2, gy).lineTo(x + plankW - 2, gy + (hash(row * 13 + g) - 0.5) * 3).stroke()
        }

        c.strokeStyle = seamColor
        c.lineWidth = 1.2
        c.strokeRect(x, y, plankW, rowH)
      }
    }
  }

  floorCache.set(style, c)
  return c
}

/** Subtle matte Venetian plaster texture (neutral white so Material.lit color tints it cleanly). */
export const getWallTexture = (): Canvas => {
  if (wallTextureCache) return wallTextureCache
  const size = 128
  const c = new Canvas(size, size, { pixelRatio: 1 })
  c.fillStyle = "#FBFBF9"
  c.fillRect(0, 0, size, size)
  for (let i = 0; i < 220; i++) {
    const x = hash(i * 5) * size
    const y = hash(i * 5 + 1) * size
    const w = 6 + hash(i * 5 + 2) * 18
    const h = 3 + hash(i * 5 + 3) * 10
    c.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.18)" : "rgba(120,115,105,0.045)"
    c.fillRect(x, y, w, h)
  }
  wallTextureCache = c
  return c
}

/** Woven neutral linen upholstery texture (multiplies with item tint in Material.lit). */
export const getFabricTexture = (): Canvas => {
  if (fabricTextureCache) return fabricTextureCache
  const size = 128
  const c = new Canvas(size, size, { pixelRatio: 1 })
  c.fillStyle = "#F4F2EE"
  c.fillRect(0, 0, size, size)
  c.strokeStyle = "rgba(80,75,70,0.09)"
  c.lineWidth = 1
  for (let i = 0; i < size; i += 4) {
    c.beginPath().moveTo(i, 0).lineTo(i, size).stroke()
    c.beginPath().moveTo(0, i).lineTo(size, i).stroke()
  }
  fabricTextureCache = c
  return c
}

/** Minimalist Scandinavian geometric rug texture (neutral, tinted by rug color). */
export const getRugTexture = (): Canvas => {
  if (rugTextureCache) return rugTextureCache
  const size = 256
  const c = new Canvas(size, size, { pixelRatio: 1 })
  c.fillStyle = "#F5F2EB"
  c.fillRect(0, 0, size, size)

  // Woven horizontal ribs
  c.strokeStyle = "rgba(110,98,82,0.08)"
  c.lineWidth = 1
  for (let y = 0; y < size; y += 5) {
    c.beginPath().moveTo(0, y).lineTo(size, y).stroke()
  }

  // Geometric border + architectural diamond motif
  c.strokeStyle = "rgba(90,78,64,0.28)"
  c.lineWidth = 5
  c.strokeRect(18, 18, size - 36, size - 36)

  c.lineWidth = 3
  c.beginPath()
    .moveTo(size * 0.5, 42)
    .lineTo(size - 42, size * 0.5)
    .lineTo(size * 0.5, size - 42)
    .lineTo(42, size * 0.5)
    .closePath()
    .stroke()

  c.strokeStyle = "rgba(90,78,64,0.18)"
  c.lineWidth = 2
  c.beginPath()
    .moveTo(42, 42)
    .lineTo(size - 42, size - 42)
    .moveTo(size - 42, 42)
    .lineTo(42, size - 42)
    .stroke()

  rugTextureCache = c
  return c
}
