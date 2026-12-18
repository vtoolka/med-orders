import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowUp, ArrowDown, X, Search, Plus, Check } from 'lucide-react'
import {
  russian,
  blank,
  clean,
  move,
  orderSchema,
  template,
  type Settings,
  type Order,
  type Row,
} from './model'
import { summary, schedule, DAY, duration, isoDay, day } from './schedule'
import { Clock, Timeline, validClock, DateInput } from './ScheduleControls'
export { summary, DateInput }

export function Modal({
  title,
  children,
  close,
}: {
  title: string
  children: ReactNode
  close: () => void
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} aria-label={title} onCancel={close}>
      <div className="between">
        <h2>{title}</h2>
        <button onClick={close} title="Закрыть">
          <X />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Arrows<T>({ items, i, change }: { items: T[]; i: number; change: (a: T[]) => void }) {
  return (
    <>
      <button disabled={!i} title="Выше" onClick={() => change(move(items, i, -1))}>
        <ArrowUp />
      </button>
      <button disabled={i === items.length - 1} title="Ниже" onClick={() => change(move(items, i, 1))}>
        <ArrowDown />
      </button>
    </>
  )
}
export function OrderForm({
  item,
  save,
  draft,
  start,
  notBefore,
  usage,
  copy,
}: {
  item?: Partial<Row>
  save: (o: Order, specific: Partial<Row>) => void
  draft?: (o: Order, specific: Partial<Row>) => void
  start?: string
  notBefore?: number
  usage?: string[]
  copy?: () => void
}) {
  const [name, setName] = useState(item?.name ?? '')
  const [route, setRoute] = useState(item?.route ?? '')
  const [times, setTimes] = useState(String(item?.times ?? ''))
  const [days, setDays] = useState(String(item?.days ?? ''))
  const [date, setDate] = useState(item?.start)
  const r = item?.regimen
  const [mode, modeChange] = useState(
    r?.kind === 'prn' ? 'prn' : r?.kind === 'event' || r?.kind === 'once' ? 'once' : 'regular',
  )
  const [kind, typeChange] = useState<string>(
    r?.kind === 'fixed' || r?.kind === 'interval' ? r.kind : 'plain',
  )
  const [clocks, updateClocks] = useState(r?.kind === 'fixed' ? r.clocks : [])
  const [clock, changeClock] = useState(r?.kind === 'once' || r?.kind === 'interval' ? r.clock : '')
  const [from, changeFrom] = useState(item?.startTime ?? '')
  const [eventMode, byEvent] = useState(r?.kind === 'event')
  const [event, eventChange] = useState(r?.kind === 'event' ? r.event : '')
  const [condition, setCondition] = useState(r?.kind === 'prn' ? r.condition : '')
  const [minimum, setMinimum] = useState(r?.kind === 'prn' ? r.minimum : '')
  const [maximum, setMaximum] = useState(r?.kind === 'prn' ? String(r.maximum ?? '') : '')
  const regular = mode === 'regular',
    once = mode === 'once'
  const fixed = regular && kind === 'fixed',
    interval = regular && kind === 'interval'
  const count = Number(times)
  const dateValue = date || start
  const [error, setError] = useState(false)
  const draftRef = useRef(draft)
  const candidate = useMemo(() => {
    const regimen =
      mode === 'prn'
        ? { kind: 'prn', condition, minimum, maximum: maximum ? Number(maximum) : undefined }
        : mode === 'once'
          ? eventMode
            ? { kind: 'event', event }
            : { kind: 'once', clock }
          : kind === 'fixed'
            ? { kind, clocks: clocks.slice(0, count) }
            : kind === 'interval'
              ? { kind, clock }
              : undefined
    const result = orderSchema.safeParse({
      name: clean(name),
      route: clean(route),
      times: mode === 'regular' ? count : undefined,
      days: mode === 'once' ? 1 : Number(days),
      regimen,
    })
    if (!result.success || (fixed && from && !validClock(from))) return
    const o = template(result.data)
    const reset =
      !!item?.edits &&
      (JSON.stringify(item.regimen) !== JSON.stringify(o.regimen) ||
        item.times !== o.times ||
        item.days !== o.days ||
        date !== item.start ||
        (item.startTime ?? '') !== from)
    const specific = {
      start: date,
      startTime: fixed && from ? from : undefined,
      edits: reset ? undefined : item?.edits,
    }
    const row = { ...o, ...specific, id: 'preview' }
    const plan = start ? schedule({ ...blank(), date: start }, row) : undefined
    return { o, specific, plan, reset }
  }, [
    name,
    route,
    mode,
    kind,
    condition,
    minimum,
    maximum,
    eventMode,
    event,
    clock,
    clocks,
    count,
    days,
    from,
    fixed,
    item,
    date,
    start,
  ])
  useEffect(() => {
    if (candidate) draftRef.current?.(candidate.o, candidate.specific)
  }, [candidate])
  const inexact = interval && count > 0 && DAY % count !== 0
  const timed = interval || fixed || (once && !eventMode)
  const early =
    notBefore !== undefined &&
    candidate?.plan &&
    (timed ? candidate.plan.events[0]?.at < notBefore : day(candidate.plan.start) < day(notBefore))
  const empty = timed && candidate?.plan && !candidate.plan.cells.size
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        if (!candidate || empty || early) {
          setError(true)
          return
        }
        if (
          candidate.reset &&
          !confirm('Схема изменилась. Сбросить индивидуальные переносы и применить новый график?')
        )
          return
        save(candidate.o, candidate.specific)
      }}
    >
      {usage?.length ? (
        <p className="notice">
          Изменения затронут наборы: {usage.join(', ')}. Для другого варианта создайте копию.
        </p>
      ) : null}
      <label>
        Название
        <input
          autoFocus
          required
          maxLength={450}
          placeholder="Укажите дозировку при необходимости"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </label>
      <label>
        Путь введения
        <input
          maxLength={80}
          placeholder="Необязательно"
          value={route}
          onChange={(e) => setRoute(e.target.value)}
        />
      </label>
      <label>
        Режим назначения
        <select aria-label="Режим назначения" value={mode} onChange={(e) => modeChange(e.target.value)}>
          <option value="regular">По расписанию</option>
          <option value="prn">По требованию</option>
          <option value="once">Однократно</option>
        </select>
      </label>
      {mode === 'prn' && (
        <>
          <label>
            При каком условии
            <input maxLength={180} value={condition} onChange={(e) => setCondition(e.target.value)} />
          </label>
          <div className="pair">
            <label>
              Минимальный интервал
              <input maxLength={180} value={minimum} onChange={(e) => setMinimum(e.target.value)} />
            </label>
            <label>
              Максимум раз в сутки
              <input
                type="number"
                min={1}
                max={999}
                value={maximum}
                onChange={(e) => setMaximum(e.target.value)}
              />
            </label>
          </div>
        </>
      )}
      {!once && (
        <div className="pair">
          {regular && (
            <label>
              Кратность в день
              <input
                required
                type="number"
                min={1}
                max={24}
                value={times}
                onChange={(e) => setTimes(e.target.value)}
              />
            </label>
          )}
          <label>
            Курс в днях
            <input
              required
              type="number"
              min={1}
              max={3660}
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
          </label>
        </div>
      )}
      {regular && (
        <label>
          Расписание
          <select aria-label="Расписание" value={kind} onChange={(e) => typeChange(e.target.value)}>
            <option value="plain">Без часов</option>
            <option value="fixed">В заданные часы</option>
            <option value="interval">Через равные интервалы</option>
          </select>
        </label>
      )}
      {fixed && (
        <div className="clock-grid">
          {Array.from({ length: Math.min(24, Math.max(0, count)) }, (_, i) => (
            <Clock
              key={i}
              label={'Приём ' + (i + 1)}
              value={clocks[i] ?? ''}
              change={(v) => {
                const next = [...clocks]
                next[i] = v
                updateClocks(next)
              }}
            />
          ))}
        </div>
      )}
      {interval && (
        <p className="notice">
          {inexact
            ? 'Нет точного интервала в минутах. Выберите «В заданные часы».'
            : count > 0
              ? 'Интервал: ' + duration(DAY / count) + '. Первый день может быть неполным.'
              : 'Укажите кратность для расчёта интервала.'}
        </p>
      )}
      {once && (
        <label>
          Когда
          <select
            aria-label="Когда"
            value={eventMode ? 'event' : 'clock'}
            onChange={(e) => byEvent(e.target.value === 'event')}
          >
            <option value="clock">В указанное время</option>
            <option value="event">По событию</option>
          </select>
        </label>
      )}
      {once && eventMode && (
        <label>
          Событие
          <input required maxLength={180} value={event} onChange={(e) => eventChange(e.target.value)} />
        </label>
      )}
      <div className="pair">
        {dateValue && (
          <DateInput
            label={
              interval ? 'Дата первого приёма' : once && eventMode ? 'Дата в сетке' : 'Начало назначения'
            }
            value={dateValue}
            change={setDate}
            reset={date ? () => setDate(undefined) : undefined}
          />
        )}
        {(interval || (once && !eventMode)) && (
          <Clock label={interval ? 'Первый приём' : 'Время приёма'} value={clock} change={changeClock} />
        )}
        {fixed && start && (
          <Clock optional label="Не раньше в первый день" value={from} change={changeFrom} />
        )}
      </div>
      {candidate?.plan &&
        (timed ? (
          <Timeline plan={candidate.plan} />
        ) : (
          <small>Последняя дата: {russian(isoDay(day(candidate.plan.end) - 1))}</small>
        ))}
      {candidate?.reset && <small>При смене схемы понадобится подтвердить сброс переносов.</small>}
      {early && <p role="alert">Замена начинается до отмены. Исправьте дату или время старта.</p>}
      {empty && <p role="alert">Нет приёмов в этом периоде. Проверьте старт и курс.</p>}
      {error && !candidate && (
        <p role="alert">Проверьте название, числа и время. Часы не должны повторяться.</p>
      )}
      <div className="actions">
        {copy && (
          <button type="button" className="outline" onClick={copy}>
            Создать копию
          </button>
        )}
        <button className="primary" disabled={!!empty || !!early || inexact}>
          Сохранить
        </button>
      </div>
    </form>
  )
}
export function Library({
  data,
  pick,
  used,
  edit,
}: {
  data: Settings
  pick?: (id: string) => void
  used?: (id: string) => boolean
  edit?: (id: string) => ReactNode
}) {
  const [query, setQuery] = useState('')
  const list = data.library.filter((o) =>
    (o.name + ' ' + o.route).toLowerCase().includes(clean(query).toLowerCase()),
  )
  return (
    <>
      <div className="search">
        <Search />
        <input
          type="search"
          aria-label="Поиск по библиотеке"
          placeholder="Поиск по библиотеке"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      {!list.length && (
        <p className="hint">
          {data.library.length
            ? 'Ничего не найдено'
            : 'Здесь появятся отдельные назначения и записи из наборов.'}
        </p>
      )}
      {list.map((o) => (
        <div className="record" key={o.id}>
          <div>
            <b>{o.name}</b>
            <small>{summary(o)}</small>
          </div>
          {edit?.(o.id)}
          {pick && (
            <button
              className="outline"
              disabled={used?.(o.id)}
              title={'Добавить: ' + o.name}
              onClick={() => pick(o.id)}
            >
              {used?.(o.id) ? <Check /> : <Plus />}
            </button>
          )}
        </div>
      ))}
    </>
  )
}

export function NameDialog({
  title,
  initial = '',
  taken,
  save,
  close,
}: {
  title: string
  initial?: string
  taken: string[]
  save: (name: string) => void
  close: () => void
}) {
  const [name, set] = useState(initial.slice(0, 70))
  const duplicate = taken.includes(clean(name))
  return (
    <Modal title={title} close={close}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (clean(name) && !duplicate) {
            save(clean(name))
            close()
          }
        }}
      >
        <label>
          Название
          <input required autoFocus maxLength={70} value={name} onChange={(e) => set(e.target.value)} />
        </label>
        {duplicate && <small role="alert">Название уже используется</small>}
        <div className="actions">
          <button className="outline" type="button" onClick={close}>
            Отмена
          </button>
          <button disabled={!clean(name) || duplicate} className="primary">
            Сохранить
          </button>
        </div>
      </form>
    </Modal>
  )
}
