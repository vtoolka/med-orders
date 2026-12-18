import { it, expect } from 'vitest'
import {
  append,
  backup,
  blank,
  dayOf,
  fresh,
  register,
  signature,
  snapshot,
  template,
  type Row,
} from './model'
import { at, cancel, regime, schedule, shift, stamp } from './schedule'
const sheet = { ...blank(), date: '2024-02-28' }
const row: Row = {
  id: 'row',
  name: 'Пример',
  route: '',
  days: 2,
  times: 4,
  regimen: { kind: 'interval', clock: '12:00' },
}
const start = dayOf(sheet.date)
it('считает от полудня, без добора и продления курса', () => {
  const p = schedule(sheet, row)
  expect(p.cells.get(start)).toEqual(['12:00', '18:00'])
  expect(p.cells.get(start + 1)).toEqual(['00:00', '06:00', '12:00', '18:00'])
  expect(stamp(p.events.at(-1)!.at)).toBe('29.02.2024 18:00')
  expect(p.cells.has(start + 2)).toBe(false)
  expect(() => template({ ...row, times: 7 })).toThrow()
})
it('сохраняет часы при переходе года и отсекает ранние часы', () => {
  const p = schedule(
    { ...sheet, date: '2024-12-31' },
    { ...row, times: 2, regimen: { kind: 'fixed', clocks: ['20:00', '08:00'] }, startTime: '12:00' },
  )
  expect(p.events.map((e) => stamp(e.at))).toEqual([
    '31.12.2024 20:00',
    '01.01.2025 08:00',
    '01.01.2025 20:00',
  ])
})
it('переносит один или хвост, показывает выход за конец, блокирует совпадение', () => {
  const to = at('2024-02-29', '01:00')
  expect(() => shift(sheet, row, 1, to, false)).toThrow()
  expect(() => shift(sheet, row, 1, at('2024-02-29', '00:00'), false)).toThrow()
  const one = shift(sheet, row, 1, at(sheet.date, '19:30'), false)
  expect(one.after.cells.get(start)).toEqual(['12:00', '19:30'])
  expect(one.after.events[2]).toEqual(one.before.events[2])
  const tail = shift(sheet, row, 1, to, true)
  expect(tail.after.cells.get(start)).toEqual(['12:00'])
  expect(tail.after.cells.get(start + 1)).toEqual(['01:00', '07:00', '13:00', '19:00'])
  expect(tail.after.events.at(-1)?.outside).toBe(true)
  expect(tail.after.cells.has(start + 2)).toBe(false)
  expect(row.edits).toBeUndefined()
})
it('по требованию оставляет место для записи времени, однократно не повторяется', () => {
  const prn: Row = { ...row, times: undefined, regimen: { kind: 'prn', condition: 'условие', minimum: '' } }
  expect(regime(prn)).toBe('По требованию · условие')
  expect(regime({ ...prn, regimen: { kind: 'prn', minimum: '', condition: '', maximum: 3 } })).toBe(
    'По требованию, до 3 раз в сутки',
  )
  expect(schedule(sheet, prn).events).toEqual([])
  expect(schedule(sheet, prn).cells.get(start)).toEqual(['____'])
  const once: Row = { ...prn, days: 1, regimen: { kind: 'once', clock: '16:35' } }
  expect(schedule(sheet, once).events).toHaveLength(1)
  const event = schedule(sheet, { ...once, regimen: { kind: 'event', event: 'перед проверкой' } })
  expect(event.events).toHaveLength(0)
  expect([...event.cells.values()]).toEqual([['']])
})
it('отмена включает границу по времени, без часов сохраняет весь день', () => {
  const when = at(sheet.date, '18:00')
  const old = cancel(sheet, row, when)
  expect(old.name).toBe(row.name)
  expect([...schedule(sheet, old).cells.values()]).toEqual([['12:00']])
  expect([...schedule(sheet, { ...old, regimen: undefined }).cells.values()]).toEqual([['', '', '', '']])
})
it('разделяет варианты библиотеки и изолирует архив и личные правки', () => {
  const patient = cancel(
    sheet,
    shift(sheet, row, 1, at(sheet.date, '19:00'), false).next,
    at('2024-02-29', '06:00'),
  )
  let data = register(fresh(), patient)
  expect(data.library[0]).not.toHaveProperty('edits')
  expect(data.library[0]).not.toHaveProperty('start')
  expect(data.library[0]).not.toHaveProperty('cancelled')
  const fixed: Row = { ...row, regimen: { kind: 'fixed', clocks: ['00:00', '06:00', '12:00', '18:00'] } }
  data = register(data, fixed)
  expect(data.library).toHaveLength(2)
  expect(append([], [row, fixed, row])).toHaveLength(2)
  expect(signature(patient)).toBe(signature(row))
  expect(backup.parse(JSON.parse(JSON.stringify(data)))).toEqual(data)
  const saved = snapshot({ ...sheet, rows: [patient] }, data.layouts[0])
  patient.edits = {}
  expect(schedule(saved.sheet, saved.sheet.rows[0]).cells.get(start)).toEqual(['12:00', '19:00'])
})
it('читает JSON и листы до появления расписания', () => {
  const data = register(fresh(), { name: 'Старая запись', route: '', times: 3, days: 1 })
  delete data.layouts[0].blankRows
  delete data.layouts[0].signatureLine
  const old = backup.parse(JSON.parse(JSON.stringify(data)))
  expect(schedule(sheet, old.library[0]).cells.get(start)).toEqual(['', '', ''])
})

it('нормализует условия и различает схемы внутри наборов', () => {
  const base = { ...row, times: undefined }
  const prn: Row = {
    ...base,
    regimen: { kind: 'prn', condition: 'при  проверке', minimum: '6 ч', maximum: 3 },
  }
  const other: Row = {
    ...base,
    regimen: { kind: 'prn', condition: 'при проверке', minimum: '6 ч', maximum: 2 },
  }
  const first: Row = { ...base, days: 1, regimen: { kind: 'event', event: 'после проверки' } }
  const data = fresh()
  data.sets = [
    { name: 'А', id: crypto.randomUUID(), items: [] },
    { name: 'Б', id: crypto.randomUUID(), items: [] },
  ]
  const a = register(register(data, prn, data.sets[0].id), first, data.sets[0].id)
  const b = register(register(a, prn, data.sets[1].id), other, data.sets[1].id)
  const restored = backup.parse(JSON.parse(JSON.stringify(b)))
  expect(restored.library).toHaveLength(3)
  expect(restored.sets[0].items[0]).toBe(restored.sets[1].items[0])
  expect(
    append(
      [],
      restored.sets.flatMap((set) => set.items.map((id) => restored.library.find((r) => r.id === id)!)),
    ),
  ).toHaveLength(3)
  expect(regime(restored.library[0])).toContain('при проверке')
})
it('отклоняет повреждённые часы и данные пациента внутри файла шаблонов', () => {
  const data = register(fresh(), row)
  const saved = data.library[0]
  for (const patch of [
    { start: '2020-03-12' },
    { edits: {} },
    { cancelled: 5 },
    { times: 7 },
    { regimen: { kind: 'once', clock: '25:00' } },
    { regimen: { kind: 'fixed', clocks: ['10:00', '10:00'] } },
  ]) {
    expect(backup.safeParse({ ...data, library: [{ ...saved, ...patch }] }).success).toBe(false)
  }
})
it('повторная печать старого макета удерживает выбранный резерв строк', () => {
  const data = fresh()
  delete data.layouts[0].blankRows
  const saved = snapshot({ ...sheet, rows: [row] }, data.layouts[0])
  expect(saved.layout.blankRows).toBe(3)
})
