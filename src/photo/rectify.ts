// Work in a fixed A4 coordinate system (6 pixels per mm).
export const W = 1782,
  H = 1260
export type Point = { x: number; y: number }
const length = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y)
const cross = (a: Point, b: Point, c: Point) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)
const cropped = 'Не видны все края листа. Оставьте вокруг него полоску контрастного фона.'
const oblique = 'Не удалось подтвердить форму А4. Снимите лист ровнее, без изгибов.'
export const blur = 'Снимок смазан или слишком мелкий. Наведите резкость на линии таблицы.'
export function gray(image: ImageData) {
  const a = image.data,
    pixels = new Uint8Array(a.length / 4)
  for (let i = 0; i < pixels.length; i++)
    pixels[i] = (a[4 * i] * 77 + a[4 * i + 1] * 150 + a[4 * i + 2] * 29) >> 8
  return pixels
}
function percentile(hist: Uint32Array, fraction: number) {
  let goal = hist.reduce((a, b) => a + b, 0) * fraction
  for (let i = 0; i < 256; i++) if ((goal -= hist[i]) <= 0) return i
  return 255
}
// Isolate the largest bright connected surface. Sample the perimeter separately
// so the table, logo and fine rules don't determine the paper threshold.
function boundary(image: ImageData) {
  const { width: w, height: h } = image,
    g = gray(image)
  const bg = new Uint32Array(256),
    all = new Uint32Array(256)
  const mask = new Uint8Array(g.length)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = g[y * w + x]
      all[c]++
      if (x < 3 || y < 3 || x >= w - 3 || y >= h - 3) bg[c]++
    }
  const desk = percentile(bg, 0.5),
    paper = percentile(all, 0.79)
  if (paper - desk < 26 || paper < 115) throw Error(cropped)
  const cut = desk + (paper - desk) * 0.54
  // Smooth narrow printed borders before component labelling.
  for (let i = w + 1; i < g.length - w - 1; i++) {
    if (i % w < 1 || i % w === w - 1) continue
    if (g[i] * 2 + g[i - 1] + g[i + 1] + g[i - w] + g[i + w] > cut * 6) mask[i] = 1
  }
  let best = 0,
    outline: Point[] = []
  const todo = new Int32Array(mask.length)
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    let head = 0,
      tail = 1
    mask[i] = 0
    todo[0] = i
    const edge: Point[] = []
    while (head < tail) {
      const pos = todo[head++]
      let border = false
      for (const k of [pos - 1, pos + 1, pos - w, pos + w]) {
        if (mask[k] === 1) {
          todo[tail++] = k
          mask[k] = 2
        } else if (!mask[k]) border = true
      }
      if (border) edge.push({ x: pos % w, y: Math.floor(pos / w) })
    }
    if (tail > best) {
      best = tail
      outline = edge
    }
  }
  if (best < g.length * 0.24 || outline.some((p) => p.x < 3 || p.x >= w - 3 || p.y < 3 || p.y >= h - 3))
    throw Error(cropped)
  return outline
}
type Line = { a: number; b: number; c: number }
// Fit each side with a shrinking inlier band. A straight, unbroken side is
// required, so a cut corner cannot simply become the fourth page corner.
function fit(points: Point[], p: Point, q: Point) {
  const d = length(p, q),
    vx = (q.x - p.x) / d,
    vy = (q.y - p.y) / d
  const candidates = points
    .map(({ x, y }) => ({ u: (x - p.x) * vx + (y - p.y) * vy, v: (y - p.y) * vx - (x - p.x) * vy }))
    .filter(({ u }) => u > 1 && u < d - 1)
  let m = 0,
    b = 0
  for (const band of [5, 2, 1.35]) {
    let x = 0,
      y = 0,
      xx = 0,
      xy = 0,
      n = 0
    const occupied = new Set<number>()
    for (const { u, v } of candidates)
      if (Math.abs(v - u * m - b) < band) {
        x += u
        y += v
        xx += u * u
        xy += u * v
        n++
        occupied.add(Math.floor((24 * u) / d))
      }
    if (occupied.size < 23 || n < 0.58 * d) throw Error(cropped)
    m = (n * xy - x * y) / (n * xx - x * x)
    b = (y - m * x) / n
  }
  const a = -vy - m * vx,
    normal = vx - m * vy
  return { a, b: normal, c: b + a * p.x + normal * p.y - 0.45 }
}
function intersect(u: Line, v: Line) {
  const det = u.a * v.b - u.b * v.a
  if (det < 0.55) throw Error(oblique)
  return { x: (u.c * v.b - v.c * u.b) / det, y: (u.a * v.c - v.a * u.c) / det }
}
export function corners(image: ImageData) {
  const pts = boundary(image)
  const max = (score: (p: Point) => number) => pts.reduce((p, q) => (score(q) > score(p) ? q : p))
  const p = max((t) => length(t, { x: image.width / 2, y: image.height / 2 }))
  const r = max((t) => length(t, p))
  const quad = [p, max((t) => -cross(p, r, t)), r, max((t) => cross(p, r, t))]
  const sides = quad.map((t, i) => fit(pts, t, quad[(i + 1) % 4]))
  const result = sides.map((s, i) => intersect(sides[(i + 3) % 4], s))
  const widths = result.map((t, i) => length(t, result[(i + 1) % 4]))
  if (widths[0] + widths[2] < widths[1] + widths[3]) {
    result.push(result.shift()!)
    widths.push(widths.shift()!)
  }
  const [a, b, c, d] = widths,
    ratio = (a + c) / (b + d)
  if (ratio < 1.17 || ratio > 1.72 || Math.max(a / c, c / a, b / d, d / b) > 1.55) throw Error(oblique)
  return result
}
// Inverse sampling: map the unit square onto the detected quadrilateral.
// Each output pixel is interpolated from its four neighbours in the photo.
export function rectify(image: ImageData, [a, b, c, d]: Point[]) {
  const dx = a.x - b.x + c.x - d.x,
    dy = a.y - b.y + c.y - d.y
  const det = cross(c, b, d)
  const g = (dx * (d.y - c.y) - dy * (d.x - c.x)) / det
  const h = (dy * (b.x - c.x) - dx * (b.y - c.y)) / det
  const xx = b.x * (1 + g) - a.x,
    xy = d.x * (1 + h) - a.x,
    yx = b.y * (1 + g) - a.y,
    yy = d.y * (1 + h) - a.y
  const dst = new ImageData(W, H),
    src = image.data
  for (let y = 0; y < H; y++) {
    const v = (y + 0.5) / H
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W,
        z = 1 + u * g + v * h
      const sx = (u * xx + v * xy + a.x) / z,
        sy = (u * yx + v * yy + a.y) / z
      const i = Math.floor(sx),
        j = Math.floor(sy),
        fx = sx - i,
        fy = sy - j
      if (i < 0 || j < 0 || i + 1 >= image.width || j + 1 >= image.height) throw Error(cropped)
      const k = (j * image.width + i) * 4,
        t = k + image.width * 4,
        out = (y * W + x) * 4
      for (let ch = 0; ch < 3; ch++)
        dst.data[out + ch] =
          (src[k + ch] * (1 - fx) + src[k + 4 + ch] * fx) * (1 - fy) +
          (src[t + ch] * (1 - fx) + src[t + 4 + ch] * fx) * fy
      dst.data[out + 3] = 255
    }
  }
  return dst
}
export function canvas(w: number, h: number) {
  const el = document.createElement('canvas')
  el.width = w
  el.height = h
  return el.getContext('2d', { willReadFrequently: true })!
}
export async function straighten(file: File) {
  if (!file.type.startsWith('image/') || file.type === 'image/svg+xml')
    throw Error('Выберите фотографию в формате JPEG, PNG или WebP.')
  const bitmap = await createImageBitmap(file).catch(() => {
    throw Error('Не удалось открыть фото. Попробуйте JPEG или PNG.')
  })
  try {
    const longest = Math.max(bitmap.width, bitmap.height)
    if (longest < 950) throw Error(blur)
    const read = (size: number) => {
      const scale = Math.min(size / longest, 1)
      const w = Math.round(bitmap.width * scale),
        h = Math.round(bitmap.height * scale)
      const ctx = canvas(w, h)
      ctx.drawImage(bitmap, 0, 0, w, h)
      return ctx.getImageData(0, 0, w, h)
    }
    const small = read(850)
    const quad = corners(small)
    const src = read(3000)
    const points = quad.map((p) => ({
      x: ((p.x + 0.5) * src.width) / small.width - 0.5,
      y: ((p.y + 0.5) * src.height) / small.height - 0.5,
    }))
    if (length(points[0], points[1]) < 870) throw Error(blur)
    return rectify(src, points)
  } finally {
    bitmap.close()
  }
}
