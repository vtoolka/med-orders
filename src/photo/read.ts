import { W, canvas } from './rectify'
import { median, type Grid } from './grid'

export type Key = 'patient' | 'card' | 'date' | 'start' | 'doctor'
type Box = { x: number; y: number; w: number; h: number }
export type Fields = Partial<Record<Key, Box>>
type Raster = { pixels: Uint8Array; width: number }
const labels: Record<Key, string[]> = {
  patient: ['ФИО', 'Ф.И.О.', 'ФИО пациента', 'Пациент'],
  card: ['№ карты', 'Карта №', 'Номер карты'],
  date: ['Дата', 'Дата листа'],
  start: ['Начало курса', 'Начало назначений'],
  doctor: ['Врач'],
}
function bounds({ pixels, width }: Raster, x: number, y: number, right: number, bottom: number) {
  let l = right,
    r = x,
    t = bottom,
    b = y,
    count = 0
  for (let j = y; j < bottom; j++)
    for (let i = x; i < right; i++)
      if (pixels[j * width + i]) {
        l = Math.min(l, i)
        r = Math.max(r, i)
        t = Math.min(t, j)
        b = Math.max(b, j)
        count++
      }
  if (!count) return null
  return { x: l, y: t, w: r - l + 1, h: b - t + 1, count }
}
// A small closed vocabulary. Match the ink density of a tight box, not
// the field's approximate location or the order of the labels.
function sample({ pixels, width }: Raster, box: Box) {
  const { w, h, x, y } = box
  const columns = 48,
    rows = 14,
    values = new Float32Array(rows * columns)
  for (let j = 0; j < rows * 3; j++)
    for (let i = 0; i < columns * 3; i++) {
      const k =
        (y + Math.floor(((j + 0.5) * h) / (rows * 3))) * width +
        x +
        Math.floor(((i + 0.5) * w) / (columns * 3))
      values[Math.floor(j / 3) * columns + Math.floor(i / 3)] += pixels[k]
    }
  const norm = Math.sqrt(values.reduce((a, v) => a + v * v, 0)) || 1
  return { ratio: w / h, values: values.map((v) => v / norm) }
}
type Shape = ReturnType<typeof sample>
function score(a: Shape, b: Shape) {
  const diff = Math.abs(Math.log(a.ratio / b.ratio))
  if (diff > 0.27) return 0
  let dot = 0
  for (let i = 0; i < a.values.length; i++) dot += a.values[i] * b.values[i]
  return dot - 0.3 * diff
}
const cache = new Map<string, Shape[]>()
function templates(text: string) {
  if (!cache.has(text)) {
    const ctx = canvas(400, 44)
    const variants = ['Arial', 'bold Arial', 'Times New Roman', 'bold Times New Roman'].map((font) => {
      ctx.clearRect(0, 0, 400, 44)
      ctx.font = (font.startsWith('bold') ? 'bold ' : '') + '22px ' + font.replace('bold ', '')
      ctx.filter = text.length === 1 ? 'none' : 'blur(0.7px)'
      ctx.fillText(text, 3, 31)
      const data = ctx.getImageData(0, 0, 400, 44).data
      const raster = {
        pixels: Uint8Array.from({ length: 400 * 44 }, (_, i) =>
          Number(data[i * 4 + 3] > (text.length === 1 ? 80 : 32)),
        ),
        width: 400,
      }
      return sample(raster, bounds(raster, 0, 0, 400, 44)!)
    })
    cache.set(text, variants)
  }
  return cache.get(text)!
}
function best<T extends string>(s: Shape, options: Record<T, string[]>, minimum: number, margin: number) {
  const matches = (Object.keys(options) as T[])
    .map((key) => ({
      key,
      value: Math.max(...options[key].flatMap((text) => templates(text).map((t) => score(s, t)))),
    }))
    .sort((a, b) => b.value - a.value)
  if (matches[0].value >= minimum && matches[0].value - matches[1].value > margin) return matches[0].key
}
export function fields(mask: Uint8Array, top: number) {
  const found: Fields = {},
    seen = new Set<Key>()
  const raster = { pixels: mask, width: W }
  const choices = Object.fromEntries(
    Object.entries(labels).map(([k, v]) => [k, v.flatMap((t) => [t, t + ':'])]),
  ) as Record<Key, string[]>
  for (let y = 50; y < top - 10; y++)
    for (let x = 25; x < W - 25; x++) {
      if (!mask[y * W + x]) continue
      const left = x
      while (x < W && mask[y * W + x]) x++
      if (x - left < 190 || left < 75 || mask[(y - 1) * W + left + 50]) continue
      const space = bounds(raster, left + 5, y - 29, x - 5, y - 4)
      let start = left,
        empty = 0,
        printed = false
      while (start > 5 && start > left - 385) {
        start--
        const hit = bounds(raster, start, y - 32, start + 1, y)
        if (hit) {
          printed = true
          empty = 0
        } else if (++empty > (printed ? 18 : 38)) break
      }
      const label = bounds(raster, start, y - 32, left, y)
      if (!label || label.h < 10 || label.h > 30 || label.w < 30 || left - label.x - label.w > 38) continue
      const key = best(sample(raster, label), choices, 0.76, 0.065)
      if (!key) continue
      if (space && space.count > 20)
        throw Error('В поле шапки есть текст или помехи. Для фото нужен пустой бланк.')
      if (space && space.count > 4) continue
      if (seen.has(key)) {
        delete found[key]
        continue
      }
      seen.add(key)
      found[key] = { x: left + 6, y: y - 29, w: x - left - 12, h: 25 }
    }
  return found
}
const digits = Object.fromEntries(Array.from('0123456789', (d) => [d, [d]]))
const unsure =
  'В заголовке календаря уже есть печать. Даты не удалось прочитать однозначно. Нужна пустая сетка или последовательные даты ДД.ММ.'
function date(raster: Raster, box: Box) {
  const parts: Box[] = []
  for (let i = box.x; i < box.x + box.w;) {
    if (!bounds(raster, i, box.y, i + 1, box.y + box.h)) {
      i++
      continue
    }
    const l = i++
    while (i < box.x + box.w && bounds(raster, i, box.y, i + 1, box.y + box.h)) i++
    parts.push(bounds(raster, l, box.y, i, box.y + box.h)!)
  }
  if (parts.length !== 5 || parts[2].h > box.h * 0.4 || parts[2].y < box.y + 0.58 * box.h)
    throw Error(unsure)
  return parts
    .map((p, i) => {
      if (i === 2) return '.'
      const d = best(sample(raster, p), digits, 0.8, 0.019)
      if (!d || p.h < 0.75 * box.h) throw Error(unsure)
      return d
    })
    .join('')
}
export type Printed = { label: string; box: Box; paper: string }
export function header({ xs, ys }: Grid, mask: Uint8Array, image: ImageData) {
  const raster = { pixels: mask, width: W }
  const cells: Printed[] = []
  for (let i = 1; i < xs.length - 1; i++) {
    const box = bounds(raster, xs[i] + 5, ys[0] + 5, xs[i + 1] - 4, ys[1] - 4)
    if (!box || box.count < 4) continue
    if (
      box.h < 12 ||
      box.y <= ys[0] + 5 ||
      box.x <= xs[i] + 5 ||
      box.x + box.w >= xs[i + 1] - 5 ||
      box.y + box.h >= ys[1] - 5
    )
      throw Error(unsure)
    const label = date(raster, box)
    // Only a plain, light, uniform background can safely be reused for later dates.
    const channels = [0, 1, 2].map((ch) => {
      const samples: number[] = []
      for (let y = ys[0] + 6; y < ys[1] - 5; y += 2)
        for (let x = xs[i] + 6; x < xs[i + 1] - 5; x += 2) {
          if (x < box.x - 3 || x > box.x + box.w + 3 || y < box.y - 3 || y > box.y + box.h + 3)
            samples.push(image.data[4 * (y * W + x) + ch])
        }
      const v = median(samples)
      if (!v || v < 175 || samples.filter((s) => Math.abs(s - v) > 20).length > samples.length * 0.05)
        throw Error(unsure)
      return v
    })
    cells.push({ label, box, paper: 'rgb(' + channels.join(',') + ')' })
  }
  if (cells.length) {
    if (cells.length !== xs.length - 2) throw Error(unsure)
    const [d, m] = cells[0].label.split('.').map(Number)
    const consistent = [2000, 2001].some((year) =>
      cells.every((c, i) => {
        const day = new Date(Date.UTC(year, m - 1, d + i))
        return day.toISOString().slice(5, 10).split('-').reverse().join('.') === c.label
      }),
    )
    if (!consistent) throw Error(unsure)
  }
  return cells
}
