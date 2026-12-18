import { describe, expect, it } from 'vitest'
import {
  append,
  backup,
  basic,
  blank,
  calendar,
  dayOf,
  first,
  fresh,
  localDate,
  move,
  register,
  signature,
  snapshot,
  uid,
} from './model'
import { schedule } from './schedule'
import { plan } from './pages'

const order = { name: 'Условная запись', route: 'Способ А', times: 2, days: 4 }
const row = { ...order, id: uid() }
describe('Библиотека', () => {
  it('переиспользует запись по четырём полям и сохраняет порядок каждого набора', () => {
    const [a, b] = [uid(), uid()]
    let data = fresh()
    data.sets = [
      { id: a, name: 'Первый', items: [] },
      { id: b, name: 'Второй', items: [] },
    ]
    data = register(data, order, a)
    data = register(data, { ...order, name: '  Условная   запись ', route: 'Способ  А' }, b)
    expect(data.library).toHaveLength(1)
    expect(data.sets[0].items).toEqual(data.sets[1].items)
    data = register(data, { ...order, times: 1 }, a)
    data = register(data, { ...order, days: 1 }, a)
    data = register(data, { ...order, route: 'Способ Б' }, a)
    expect(data.library).toHaveLength(4)
    const reordered = move(data.sets[0].items, 0, 1)
    expect(reordered[1]).toEqual(data.sets[1].items[0])
    const result = append(append([], data.library), [order])
    expect(result).toHaveLength(4)
    expect(result[0].times).toBe(2)
    expect(result[0].id).not.toBe(data.library[0].id)
  })
  it('сохраняет снимок независимо от шаблона и редактирования листа', () => {
    const data = register(fresh(), order)
    const sheet = { ...blank(), date: '2020-02-29', rows: append([], data.library) }
    const saved = snapshot(sheet, data.layouts[0])
    data.library[0].days = 9
    data.layouts[0].heading = 'Другой'
    sheet.rows[0].name = 'Изменено'
    expect(signature(saved.sheet.rows[0])).toBe(signature(order))
    expect(saved.layout.heading).toBe('Лист назначений')
    expect(saved.sheet.date).toBe('2020-02-29')
  })
  it('проверяет версию, поля, дубли, ссылки и размеры при импорте', () => {
    const data = register(fresh(), order)
    const copy = JSON.parse(JSON.stringify(data))
    expect(backup.parse(copy)).toEqual(data)
    for (const change of [
      { version: 3 },
      { patient: 'тест' },
      { current: uid() },
      { library: [...data.library, ...data.library] },
      { sets: [{ id: uid(), name: 'Пусто', items: [uid()] }] },
      { layouts: [{ ...data.layouts[0], width: 1000 }] },
    ]) {
      expect(backup.safeParse({ ...copy, ...change }).success).toBe(false)
    }
  })
})
describe('Даты', () => {
  it('берёт местный день, включая границу года', () => {
    expect(localDate(new Date(2023, 11, 31, 23, 59))).toBe('2023-12-31')
    expect(localDate(new Date(2024, 0, 1, 0, 1))).toBe('2024-01-01')
  })
  it('учитывает первый день, високосный февраль и ручные изменения', () => {
    const sheet = { ...blank(), date: '2024-02-28' }
    const start = dayOf(sheet.date)
    expect(first(sheet, row)).toBe(start)
    expect(calendar(start + 1).label).toBe('29.02')
    expect(calendar(start + 2).label).toBe('01.03')
    expect(schedule(sheet, { ...row, days: 1 }).cells.has(start)).toBe(true)
    expect(schedule(sheet, { ...row, days: 1 }).cells.has(start + 1)).toBe(false)
    const other = { ...sheet, start: '2023-12-31' }
    expect(calendar(first(other, row) + 1).label).toBe('01.01')
    expect(first(other, { ...row, start: sheet.date })).toBe(start)
  })
  it('разбивает длинный курс без потери дат и повторяет заголовки', () => {
    const sheet = { ...blank(), date: '2023-12-31', rows: [{ ...row, days: 400 }] }
    const p = plan(sheet, basic())
    expect(p.pages.length).toBeGreaterThan(30)
    expect(p.pages.every((page) => page.dates.length === p.count)).toBe(true)
    const days = p.pages.flatMap((page) => page.days.filter((_, i) => page.bands[0].marks[i].length))
    expect(days).toEqual(Array.from({ length: 400 }, (_, i) => first(sheet) + i))
  })
  it('сохраняет ширину дня и переносит строки по высоте', () => {
    const l = basic()
    l.width = 155
    l.margin = 18
    l.columns.forEach((c) => {
      c.show = true
      c.width = 45
    })
    const rows = Array.from({ length: 50 }, (_, i) => ({ ...row, id: String(i), days: 1 }))
    const p = plan({ ...blank(), rows }, l)
    expect(p.dayWidth).toBeGreaterThanOrEqual(15)
    expect(p.pages.length).toBeGreaterThan(1)
    expect(p.pages.flatMap((a) => a.bands.map((b) => b.row).filter(Boolean))).toEqual(rows)
  })
})
it('при переносе по высоте не теряет часы плотного расписания и строки для руки', () => {
  const l = basic()
  l.margin = 18
  l.size = 13
  l.blankRows = 4
  const timed = { ...row, days: 2, times: 24, regimen: { kind: 'interval' as const, clock: '00:00' } }
  const sheet = { ...blank(), rows: [timed] }
  const p = plan(sheet, l)
  expect(p.pages.length).toBeGreaterThan(1)
  const bands = p.pages.flatMap((page) => page.bands)
  expect(bands.filter((b) => !b.row)).toHaveLength(4)
  for (const i of [0, 1]) {
    expect(bands.flatMap((b) => b.marks[i].flat())).toEqual(
      schedule(sheet, timed).cells.get(first(sheet) + i),
    )
  }
})
