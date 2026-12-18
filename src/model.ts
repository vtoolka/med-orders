import type { Form } from './photo/types'
import { z } from 'zod'

export const uid = () => crypto.randomUUID() as string
export const clean = (value: string) => value.trim().replace(/\s+/gu, ' ')
const integer = (min: number, max: number) => z.number().int().min(min).max(max)
const title = z.string().max(70)
const required = title.refine((s) => !!clean(s))
const color = z.string().regex(/^#[a-fA-F0-9]{6}$/)
const id = z.uuid()
export const fonts = [
  'Arial',
  'Georgia',
  'Verdana',
  'Times New Roman',
  'Trebuchet MS',
  'Courier New',
] as const
export const labels = {
  doctor: 'Врач',
  date: 'Дата листа',
  start: 'Начало курса',
  patient: 'ФИО пациента',
  card: '№ карты',
  payment: 'Оплата',
  extra: 'Примечание',
}
export const isLeft = (key: string) => ['doctor', 'date', 'start'].includes(key)
export const frequency = (times: number) =>
  times + ([2, 3, 4, 22, 23, 24].includes(times) ? ' раза' : ' раз') + ' в день'
export const columnNames = { route: 'Путь введения', times: 'Раз в день', days: 'Дней' }
const fieldKeys = Object.keys(labels) as (keyof typeof labels)[]
const columnKeys = Object.keys(columnNames) as (keyof typeof columnNames)[]
const unique = (keys: string[]) => new Set(keys).size === keys.length
const visible = { label: title, show: z.boolean() }
const logoSchema = z
  .string()
  .max(2500000)
  .regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/)
const layoutSchema = z.strictObject({
  id,
  name: required,
  heading: title,
  left: title,
  clinic: title,
  info: z.string().max(140),
  contact: z.string().max(140),
  logo: logoSchema.or(z.literal('')),
  logoSize: integer(10, 32),
  position: z.enum(['Слева', 'Справа', 'По центру']),
  style: z.enum(['Компактная', 'С полосой', 'С разделителем']),
  headFont: z.enum(fonts),
  font: z.enum(fonts),
  headSize: integer(14, 26),
  size: integer(8, 13),
  primary: color,
  accent: color,
  line: color,
  weight: integer(1, 6),
  height: integer(8, 20),
  blankRows: integer(0, 30).optional(),
  signatureLine: z.boolean().optional(),
  margin: integer(6, 18),
  width: integer(55, 155),
  fields: z
    .array(z.strictObject({ ...visible, key: z.enum(fieldKeys) }))
    .length(fieldKeys.length)
    .refine((a) => unique(a.map((f) => f.key))),
  columns: z
    .array(z.strictObject({ ...visible, key: z.enum(columnKeys), width: integer(18, 45) }))
    .length(columnKeys.length)
    .refine((a) => unique(a.map((f) => f.key))),
})
export type Layout = z.infer<typeof layoutSchema>
export function basic(name = 'Базовый', key = uid()): Layout {
  return {
    id: key,
    name,
    heading: 'Лист назначений',
    left: 'Назначения',
    clinic: '',
    info: '',
    contact: '',
    logo: '',
    logoSize: 18,
    position: 'Слева',
    style: 'С разделителем',
    headFont: 'Arial',
    font: 'Arial',
    headSize: 20,
    size: 10,
    primary: '#225bb5',
    accent: '#e4efff',
    line: '#98aecb',
    weight: 2,
    height: 11,
    blankRows: 3,
    signatureLine: true,
    margin: 12,
    width: 103,
    fields: fieldKeys.map((key) => ({
      key,
      label: labels[key],
      show: !['payment', 'extra'].includes(key),
    })),
    columns: columnKeys.map((key) => ({
      key,
      label: columnNames[key],
      show: false,
      width: key === 'route' ? 34 : 22,
    })),
  }
}
const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/)
const instructions = z.string().max(180)
const regimen = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('fixed'), clocks: z.array(clock).min(1).max(24).refine(unique) }),
  z.strictObject({ kind: z.literal('interval'), clock }),
  z.strictObject({
    kind: z.literal('prn'),
    condition: instructions,
    minimum: instructions,
    maximum: integer(1, 999).optional(),
  }),
  z.strictObject({ kind: z.literal('once'), clock }),
  z.strictObject({ kind: z.literal('event'), event: instructions.refine((s) => !!clean(s)) }),
])
const orderFields = z.strictObject({
  name: z
    .string()
    .max(450)
    .refine((s) => !!clean(s)),
  route: z.string().max(80),
  times: integer(1, 24).optional(),
  regimen: regimen.optional(),
  days: integer(1, 3660),
})
export type Order = z.infer<typeof orderFields>
function valid(o: Order) {
  const r = o.regimen
  if (r?.kind === 'once' || r?.kind === 'event') return o.days === 1 && o.times === undefined
  if (r?.kind === 'prn') return o.times === undefined
  if (!o.times) return false
  if (r?.kind === 'interval') return 1440 % o.times === 0
  return !r || r.clocks.length === o.times
}
export const orderSchema = orderFields.refine(valid)
export type Row = Order & {
  id: string
  start?: string
  startTime?: string
  // Original minute within the course -> new minute within the course.
  edits?: Record<number, number>
  cancelled?: number
}
export type Sheet = {
  date: string
  start?: string
  doctor: string
  patient: string
  card: string
  payment: string
  extra: string
  rows: Row[]
}
export type Archive = { id: string; sheet: Sheet; layout: Layout; photo?: { form: Form; name?: string } }
export const backup = z
  .strictObject({
    version: z.literal(1),
    current: id,
    layouts: z.array(layoutSchema).min(1),
    library: z.array(orderFields.extend({ id }).refine(valid)),
    sets: z.array(z.strictObject({ id, name: required, items: z.array(id).refine(unique) })),
  })
  .refine((d) => {
    const ids = new Set(d.library.map((i) => i.id))
    return (
      d.layouts.some((l) => l.id === d.current) &&
      [d.layouts, d.library, d.sets].every((list) => unique(list.map((i) => i.id))) &&
      unique(d.library.map(signature)) &&
      d.sets.every((s) => s.items.every((k) => ids.has(k)))
    )
  })
export type Settings = z.infer<typeof backup>
export function fresh(): Settings {
  const layout = basic()
  return { version: 1, current: layout.id, layouts: [layout], sets: [], library: [] }
}
// The allowlist keeps patient dates, shifts and cancellations out of template backups.
function normalized({ name, route, times, days, regimen }: Order): Order {
  const result: Order = { name: clean(name), route: clean(route), days }
  if (times !== undefined) result.times = times
  if (regimen) {
    const r = structuredClone(regimen)
    if (r.kind === 'fixed') r.clocks.sort()
    if (r.kind === 'event') r.event = clean(r.event)
    if (r.kind === 'prn') {
      r.condition = clean(r.condition)
      r.minimum = clean(r.minimum)
    }
    result.regimen = r
  }
  return result
}
export function template(o: Order) {
  return orderSchema.parse(normalized(o))
}
export function signature(o: Order) {
  return JSON.stringify(normalized(o))
}
export function register(data: Settings, o: Order, setId?: string) {
  const existing = data.library.find((i) => signature(i) === signature(o))
  const item = existing ?? { ...template(o), id: uid() }
  return {
    ...data,
    library: existing ? data.library : [...data.library, item],
    sets: data.sets.map((s) =>
      s.id === setId && !s.items.includes(item.id) ? { ...s, items: [...s.items, item.id] } : s,
    ),
  }
}
export function append(rows: Row[], items: Order[]) {
  const seen = new Set(rows.map(signature))
  const next = [...rows]
  for (const item of items) {
    const key = signature(item)
    if (!seen.has(key)) {
      next.push({ ...template(item), id: uid() })
      seen.add(key)
    }
  }
  return next
}
export function move<T>(items: T[], index: number, by: number) {
  const list = [...items]
  list.splice(index + by, 0, ...list.splice(index, 1))
  return list
}
export function localDate(now = new Date()) {
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
}
export function blank(): Sheet {
  return { doctor: '', date: localDate(), patient: '', card: '', payment: '', extra: '', rows: [] }
}
export function snapshot(sheet: Sheet, layout: Layout, photo?: Archive['photo']): Archive {
  return structuredClone({
    id: uid(),
    sheet,
    layout: { ...layout, blankRows: layout.blankRows ?? 3 },
    photo,
  })
}
export function dayOf(date: string) {
  return Date.parse(date + 'T00:00:00Z') / 86400000
}
export function first(sheet: Sheet, row?: Row) {
  return dayOf(row?.start || sheet.start || sheet.date)
}
export function russian(date: string) {
  return date.split('-').reverse().join('.')
}
export function calendar(day: number) {
  const d = new Date(day * 86400000)
  return {
    year: d.getUTCFullYear(),
    label: russian(d.toISOString().slice(0, 10)).slice(0, 5),
    weekday: ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][d.getUTCDay()],
  }
}
