import { useState } from 'react'
import { dayOf, first, russian, type Row, type Sheet } from './model'
import { at, day, duration, isoDay, schedule, shift, stamp, time, type Schedule } from './schedule'
export function DateInput({
  label,
  value,
  change,
  reset,
}: {
  label: string
  value: string
  change: (v: string) => void
  reset?: () => void
}) {
  return (
    <label>
      {label}
      <span className="calendar" data-date={russian(value)}>
        <input
          type="date"
          min="1900-01-01"
          max="9900-12-31"
          value={value}
          onChange={(e) => {
            if (e.target.value && e.target.validity.valid) change(e.target.value)
          }}
        />
      </span>
      {reset && (
        <button type="button" className="link" onClick={reset}>
          Как в листе
        </button>
      )}
    </label>
  )
}

export const validClock = (v: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(v)
export function Clock({
  label,
  value,
  change,
  optional = false,
}: {
  label: string
  value: string
  change: (s: string) => void
  optional?: boolean
}) {
  return (
    <label>
      {label}
      <input
        type="text"
        inputMode="text"
        required={!optional}
        placeholder="ЧЧ:ММ"
        maxLength={5}
        pattern="([01][0-9]|2[0-3]):[0-5][0-9]"
        title="24 часа, ЧЧ:ММ"
        value={value}
        onChange={(e) => change(e.target.value)}
      />
    </label>
  )
}
export function Timeline({ plan, select }: { plan: Schedule; select?: (i: number) => void }) {
  const [limit, more] = useState(60)
  const last = plan.events.findLast((e) => !e.outside)
  const end = russian(isoDay(day(plan.end) - 1))
  return (
    <div className="timeline">
      <strong>По {end} включительно</strong>
      <small>
        {last ? 'Последний приём: ' + stamp(last.at) : 'В выбранном периоде нет приёмов с часами.'}
      </small>
      {plan.events.length > 0 && (
        <div className="visits" tabIndex={0}>
          {plan.events.slice(0, limit).map((e, i) => (
            <div key={e.base} className="between">
              <span>
                {stamp(e.at)} {e.outside ? ' · вне курса' : e.base !== e.at ? ' · перенос' : ''}
              </span>
              {select && (
                <button type="button" className="link" onClick={() => select(i)}>
                  Изменить
                </button>
              )}
            </div>
          ))}
          {limit < plan.events.length && (
            <button type="button" className="link" onClick={() => more(limit + 100)}>
              Показать ещё
            </button>
          )}
        </div>
      )}
    </div>
  )
}
export function ShiftEditor({ sheet, row, save }: { sheet: Sheet; row: Row; save: (o: Row) => void }) {
  const current = schedule(sheet, row)
  const [index, choose] = useState<number>()
  const [date, setDate] = useState('')
  const [clock, setClock] = useState('')
  const [tail, all] = useState(false)
  const [limit, more] = useState(60)
  if (index === undefined)
    return (
      <>
        <p>{row.name}</p>
        <Timeline
          plan={current}
          select={(i) => {
            const e = current.events[i]
            choose(i)
            setDate(isoDay(day(e.at)))
            setClock(time(e.at))
            all(false)
            more(60)
          }}
        />
      </>
    )
  let change,
    problem = ''
  try {
    if (!validClock(clock)) throw Error('Введите время в формате ЧЧ:ММ.')
    change = shift(sheet, row, index, at(date, clock), tail)
  } catch (e) {
    problem = (e as Error).message
  }
  const updates = change?.after.events.slice(index, tail ? undefined : index + 1) ?? []
  const outside = updates.filter((e) => e.outside)
  const changedDates = updates.filter((e, i) => day(e.at) !== day(current.events[index + i].at)).length
  return (
    <div className="inputs">
      <button className="link" onClick={() => choose(undefined)}>
        К расписанию
      </button>
      <strong>
        {row.name} · {stamp(current.events[index].at)}
      </strong>
      <div className="pair">
        <DateInput label="Новая дата" value={date} change={setDate} />
        <Clock label="Новое время" value={clock} change={setClock} />
      </div>
      <div className="shift-mode">
        {['Только этот', 'Сдвинуть этот и следующие'].map((label, i) => (
          <button key={label} aria-pressed={tail === !!i} onClick={() => all(!!i)}>
            {label}
          </button>
        ))}
      </div>
      {problem ? (
        <p role="alert">{problem}</p>
      ) : (
        change && (
          <>
            <div className="timeline">
              <b>До и после</b>
              {tail && (
                <small>
                  Приёмов: {updates.length}. Со сменой даты: {changedDates}.
                </small>
              )}
              <div className="visits" tabIndex={0}>
                {updates.slice(0, limit).map((e, i) => {
                  const old = current.events[index + i]
                  return (
                    <div key={e.base}>
                      {stamp(old.at)} → {stamp(e.at)}
                      {day(old.at) !== day(e.at) && <small>Меняется дата</small>}
                      {e.outside && <strong> Вне курса</strong>}
                    </div>
                  )
                })}
                {limit < updates.length && (
                  <button className="link" onClick={() => more(limit + 100)}>
                    Показать ещё
                  </button>
                )}
              </div>
              {[index, index + 1].map((n, i) => {
                const prev = current.events[n - 1],
                  next = current.events[n]
                if (!prev || !next) return null
                const after = change.after.events
                return (
                  <small key={n}>
                    {i ? 'До следующего' : 'От предыдущего'}: {duration(next.at - prev.at)} →{' '}
                    {duration(after[n].at - after[n - 1].at)}
                  </small>
                )
              })}
            </div>
            {outside.length > 0 && (
              <p role="alert">
                За пределами курса: {outside.length}. Первый за границей курса: {stamp(outside[0].at)}. Эти
                приёмы не попадут в печать. Курс не продлится.
              </p>
            )}
            <button
              className="primary"
              disabled={change.after.events[index].at === current.events[index].at}
              onClick={() => save(change.next)}
            >
              {outside.length ? 'Применить без продления курса' : 'Применить перенос'}
            </button>
          </>
        )
      )}
    </div>
  )
}
export function CancelEditor({
  sheet,
  row,
  apply,
}: {
  sheet: Sheet
  row: Row
  apply: (instant: number, replace: boolean) => void
}) {
  const [date, setDate] = useState(isoDay(first(sheet, row)))
  const [clock, setClock] = useState('')
  const valid = !!date && Number.isFinite(dayOf(date)) && validClock(clock)
  return (
    <div className="inputs">
      <strong>{row.name}</strong>
      <div className="pair">
        <DateInput label="Дата отмены" value={date} change={setDate} />
        <Clock label="Время отмены" value={clock} change={setClock} />
      </div>
      <small>
        Строка останется в листе. Приёмы с указанного момента больше не планируются. Без точных часов
        сохраняется вся дата отмены.
      </small>
      <button className="primary" disabled={!valid} onClick={() => apply(at(date, clock), false)}>
        Отменить назначение
      </button>
      <button className="outline" disabled={!valid} onClick={() => apply(at(date, clock), true)}>
        Отменить и добавить замену
      </button>
    </div>
  )
}
