import { W, H, gray, blur } from './rectify'
export const noGrid =
  'Не найдена регулярная сетка с широкой колонкой слева. Проверьте тип бланка и освещение.'
const broken = 'Линии сетки прерываются. Уберите блик или тень и переснимите лист.'
export type Grid = { xs: number[]; ys: number[] }
export function median(a: number[]) {
  return [...a].sort((a, b) => a - b)[Math.floor(a.length / 2)]
}
// Local contrast against a moving window makes the grid independent of
// paper colour and gradual changes in illumination.
export function threshold(g: Uint8Array) {
  const sums = new Uint32Array((W + 1) * (H + 1)),
    mask = new Uint8Array(g.length)
  for (let y = 0; y < H; y++) {
    let sum = 0
    for (let x = 0; x < W; x++) {
      sum += g[y * W + x]
      sums[(y + 1) * (W + 1) + x + 1] = sum + sums[y * (W + 1) + x + 1]
    }
  }
  for (let y = 0; y < H; y++) {
    const top = Math.max(0, y - 16),
      bottom = Math.min(H, y + 17)
    for (let x = 0; x < W; x++) {
      const l = Math.max(0, x - 16),
        r = Math.min(W, x + 17)
      const local =
        sums[bottom * (W + 1) + r] -
        sums[top * (W + 1) + r] -
        sums[bottom * (W + 1) + l] +
        sums[top * (W + 1) + l]
      mask[y * W + x] = Number((g[y * W + x] + 26) * (bottom - top) * (r - l) < local)
    }
  }
  return mask
}
function peaks(counts: Uint16Array, min: number) {
  const lines: number[] = []
  for (let i = 10; i < counts.length - 10; i++) {
    if (counts[i] < min) continue
    let sum = 0,
      weight = 0
    while (counts[i] >= min * 0.7) {
      sum += counts[i] * i
      weight += counts[i]
      i++
    }
    const next = Math.round(sum / weight)
    if (next - (lines.at(-1) ?? 0) > 10) lines.push(next)
  }
  return lines
}
const gaps = (a: number[]) => a.slice(1).map((v, i) => v - a[i])
function detect(mask: Uint8Array) {
  const xCounts = new Uint16Array(W)
  for (let k = 0; k < mask.length; k++) xCounts[k % W] += mask[k]
  const xs = peaks(xCounts, H * 0.19)
  if (xs.length < 6 || xs.length > 33) throw Error(noGrid)
  const spacing = gaps(xs),
    wide = Math.max(...spacing)
  const reverse = spacing.indexOf(wide) === spacing.length - 1
  const narrow = reverse ? spacing.slice(0, -1) : spacing.slice(1)
  const day = median(narrow)
  if (
    wide < Math.max(day * 1.8, 310) ||
    wide > W * 0.68 ||
    day < 45 ||
    narrow.some((n) => Math.abs(n - day) > day * 0.12)
  )
    throw Error(noGrid)
  const yCounts = new Uint16Array(H),
    left = xs[0],
    right = xs.at(-1)!
  if (right - left < W * 0.59) throw Error(noGrid)
  // Require rules spanning both the prescription and calendar columns.
  const divider = reverse ? xs.at(-2)! : xs[1]
  for (let y = 10; y < H - 10; y++) {
    let l = 0,
      r = 0
    for (let x = left; x < divider; x++) l += mask[y * W + x]
    for (let x = divider; x < right; x++) r += mask[y * W + x]
    if (l > (divider - left) * 0.35 && r > (right - divider) * 0.35) yCounts[y] = l + r
  }
  const lines = peaks(yCounts, (right - left) * 0.49)
  const ys = lines.filter(
    (y) =>
      xs.filter((x) => {
        for (let j = -5; j <= 5; j += 10)
          for (let i = -3; i <= 3; i++) if (mask[(y + j) * W + x + i]) return true
        return false
      }).length >=
      xs.length * 0.65,
  )
  if (ys.length < 5) throw Error(noGrid)
  if (reverse) return null
  const heights = gaps(ys),
    step = median(heights.slice(1))
  if (
    ys[0] < H * 0.09 ||
    ys.at(-1)! - ys[0] < H * 0.23 ||
    heights[0] < 40 ||
    heights[0] > 160 ||
    step < 32 ||
    step > 132
  )
    throw Error(noGrid)
  if (heights.slice(1).some((v) => v < step * 0.72 || v > step * 1.32)) throw Error(broken)
  return { xs, ys }
}
function validate({ xs, ys }: Grid, mask: Uint8Array, g: Uint8Array) {
  const sharpness: number[] = []
  function rule(start: number, stop: number, pos: number, horizontal: boolean) {
    const stride = horizontal ? W : 1
    let gap = 0,
      missing = 0
    for (let t = start; t <= stop; t++) {
      const k = horizontal ? pos * W + t : t * W + pos
      let present = false,
        min = 255,
        max = 0,
        gradient = 0
      for (let j = -5; j <= 5; j++) {
        const idx = k + j * stride
        if (mask[idx]) present = true
        const v = g[idx]
        min = Math.min(min, v)
        max = Math.max(max, v)
        gradient = Math.max(gradient, Math.abs(v - g[idx - stride]))
      }
      if (present) {
        gap = 0
        if (max - min > 40 && t % 9 === 0) sharpness.push(gradient / (max - min))
      } else {
        missing++
        if (++gap > 13) throw Error(broken)
      }
    }
    if (missing > (stop - start) * 0.04) throw Error(broken)
  }
  for (const y of ys) rule(xs[0], xs.at(-1)!, y, true)
  for (const x of xs) rule(ys[0], ys.at(-1)!, x, false)
  if (sharpness.length < 100 || median(sharpness) < 0.4) throw Error(blur)
  // Reject visible annotations or another structure in the writable cells.
  for (let j = 1; j < ys.length - 1; j++)
    for (let i = 0; i < xs.length - 1; i++) {
      let ink = 0
      for (let y = ys[j] + 6; y < ys[j + 1] - 5; y++)
        for (let x = xs[i] + 6; x < xs[i + 1] - 5; x++) ink += mask[y * W + x]
      if (ink > 22) throw Error('В строках есть текст, отметки или помехи. Используйте чистый бланк.')
    }
  // A cropped grid may still look periodic if an outer rule has disappeared.
  for (const x of xs)
    for (const y of [ys[0] - 10, ys.at(-1)! + 10]) {
      let ink = 0
      for (let j = -4; j <= 4; j++) for (let i = -2; i <= 2; i++) ink += mask[(y + j) * W + x + i] || 0
      if (ink >= 8) throw Error(broken)
    }
}
export function grid(image: ImageData) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const g = gray(image),
      mask = threshold(g)
    let edges = 0,
      soft = 0
    for (let y = 30; y < H - 30; y += 2)
      for (let x = 30; x < W - 30; x += 2) {
        const k = y * W + x
        if (Math.abs(g[k] - g[k + 1]) > 36) edges++
        if (Math.abs(g[k] - g[k + 5]) > 12) soft++
      }
    if (soft > 1500 && edges < soft * 0.025) throw Error(blur)
    const result = detect(mask)
    if (result) {
      validate(result, mask, g)
      return { ...result, mask, image }
    }
    const rotated = new ImageData(W, H)
    const dst = new Uint32Array(rotated.data.buffer),
      src = new Uint32Array(image.data.buffer)
    for (let i = 0; i < src.length; i++) dst[src.length - i - 1] = src[i]
    image = rotated
  }
  throw Error(noGrid)
}
