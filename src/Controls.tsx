import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowUp, ArrowDown, X, Search, Plus, Check } from 'lucide-react'
import { russian, frequency, clean, move, orderSchema, type Settings, type Order, type Row } from './model'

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
export function summary(o: Order) {
  return [o.route, frequency(o.times), o.days + ' дн.'].filter(Boolean).join(' · ')
}
export function OrderForm({
  item,
  save,
  draft,
  start,
  usage,
  copy,
}: {
  item?: Partial<Row>
  save: (o: Order, date?: string) => void
  draft?: (o: Order, date?: string) => void
  start?: string
  usage?: string[]
  copy?: () => void
}) {
  const [name, setName] = useState(item?.name ?? '')
  const [route, setRoute] = useState(item?.route ?? '')
  const [times, setTimes] = useState(String(item?.times ?? ''))
  const [days, setDays] = useState(String(item?.days ?? ''))
  const [date, setDate] = useState(item?.start)
  const [error, setError] = useState(false)
  const draftRef = useRef(draft)
  useEffect(() => {
    const result = orderSchema.safeParse({
      name,
      route,
      times: Number(times) || 1,
      days: Number(days) || 1,
    })
    if (result.success) draftRef.current?.(result.data, date)
  }, [name, route, times, days, date])
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const result = orderSchema.safeParse({
          name: clean(name),
          route: clean(route),
          times: Number(times),
          days: Number(days),
        })
        if (!result.success) {
          setError(true)
          return
        }
        save(result.data, date)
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
      <div className="pair">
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
      {start && (
        <DateInput
          label="Начало назначения"
          value={date || start}
          change={setDate}
          reset={date ? () => setDate(undefined) : undefined}
        />
      )}
      {error && <p role="alert">Проверьте название и числа</p>}
      <div className="actions">
        {copy && (
          <button type="button" className="outline" onClick={copy}>
            Создать копию
          </button>
        )}
        <button className="primary">Сохранить</button>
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
