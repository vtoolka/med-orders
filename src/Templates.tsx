import { Pencil, Trash2, Plus, LibraryBig } from 'lucide-react'
import { useState } from 'react'
import { Arrows, Library, NameDialog, Modal, OrderForm, summary } from './Controls'
import { register, signature, uid, type Settings, type Order } from './model'

type Props = { data: Settings; update: (d: Settings) => void }
export function Templates({ data, update }: Props) {
  const [group, open] = useState<string>()
  const [edit, setEdit] = useState<{ id?: string; group?: string; item?: Order }>()
  const [picker, pick] = useState(false)
  const active = data.sets.find((s) => s.id === group)
  const byId = (id: string) => data.library.find((o) => o.id === id)!
  function setItems(items: string[]) {
    update({ ...data, sets: data.sets.map((s) => (s === active ? { ...s, items } : s)) })
  }
  const [naming, rename] = useState<string>()
  function saveName(name: string) {
    const id = naming
    const key = id || uid()
    update({
      ...data,
      sets: id
        ? data.sets.map((s) => (s.id === id ? { ...s, name } : s))
        : [...data.sets, { id: key, name, items: [] }],
    })
    open(key)
  }
  return (
    <>
      {naming !== undefined && (
        <NameDialog
          title={naming ? 'Название набора' : 'Набор для операции'}
          initial={data.sets.find((s) => s.id === naming)?.name}
          taken={data.sets.filter((s) => s.id !== naming).map((s) => s.name)}
          save={saveName}
          close={() => rename(undefined)}
        />
      )}
      <h2>Наборы для операций</h2>
      <button className="primary full" onClick={() => rename('')}>
        <Plus />
        Набор для операции
      </button>
      {!data.sets.length && (
        <p className="hint">Объединяйте назначения в наборы, чтобы добавлять их на лист вместе.</p>
      )}
      {data.sets.map((s) => (
        <div className="group" key={s.id}>
          <div className="row">
            <button
              className="grow"
              aria-expanded={s === active}
              onClick={() => open(s === active ? undefined : s.id)}
            >
              {s.name}
              <span className="count">{s.items.length}</span>
            </button>
            <button title="Название набора" onClick={() => rename(s.id)}>
              <Pencil />
            </button>
            <button
              title="Удалить набор"
              onClick={() => {
                if (confirm('Удалить набор? Назначения останутся в библиотеке.'))
                  update({ ...data, sets: data.sets.filter((a) => a !== s) })
              }}
            >
              <Trash2 />
            </button>
          </div>
          {s === active && (
            <>
              {s.items.map((id, i) => (
                <div className="record" key={id}>
                  <div>
                    <b>{byId(id).name}</b>
                    <small>{summary(byId(id))}</small>
                  </div>
                  <Arrows items={s.items} i={i} change={setItems} />
                  <button
                    title="Убрать из набора"
                    onClick={() => setItems(s.items.filter((k) => k !== id))}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
              <div className="row">
                <button className="link" onClick={() => setEdit({ group: s.id })}>
                  <Plus />
                  Новое в наборе
                </button>
                <button className="link" onClick={() => pick(true)}>
                  <LibraryBig />
                  Из библиотеки
                </button>
              </div>
            </>
          )}
        </div>
      ))}
      <hr />
      <h2>Общая библиотека</h2>
      <button className="outline full" onClick={() => setEdit({})}>
        <Plus />
        Отдельное назначение
      </button>
      <Library
        data={data}
        edit={(id) => (
          <>
            <button title="Изменить запись" onClick={() => setEdit({ id, item: byId(id) })}>
              <Pencil />
            </button>
            <button
              title="Удалить из библиотеки"
              onClick={() => {
                const names = data.sets.filter((s) => s.items.includes(id)).map((s) => s.name)
                if (
                  confirm(
                    'Удалить запись из библиотеки' +
                      (names.length ? ' и наборов: ' + names.join(', ') : '') +
                      '?',
                  )
                )
                  update({
                    ...data,
                    library: data.library.filter((i) => i.id !== id),
                    sets: data.sets.map((s) => ({ ...s, items: s.items.filter((k) => k !== id) })),
                  })
              }}
            >
              <Trash2 />
            </button>
          </>
        )}
      />
      {picker && active && (
        <Modal title="Из библиотеки" close={() => pick(false)}>
          <Library
            data={data}
            used={(id) => active.items.includes(id)}
            pick={(id) => setItems([...active.items, id])}
          />
          <button className="primary full" onClick={() => pick(false)}>
            Готово
          </button>
        </Modal>
      )}
      {edit && (
        <Modal
          title={edit.id ? 'Изменить запись' : edit.group ? 'Новое в наборе' : 'Отдельное назначение'}
          close={() => setEdit(undefined)}
        >
          <OrderForm
            key={edit.id || 'new'}
            item={edit.item}
            usage={data.sets.filter((s) => s.items.includes(edit.id!)).map((s) => s.name)}
            copy={edit.id ? () => setEdit({ item: edit.item }) : undefined}
            save={(o) => {
              const same = data.library.find((a) => signature(a) === signature(o) && a.id !== edit.id)
              if (same && !edit.group) return alert('Такое назначение уже есть в библиотеке.')
              if (edit.id)
                update({
                  ...data,
                  library: data.library.map((a) => (a.id === edit.id ? { ...o, id: a.id } : a)),
                })
              else update(register(data, o, edit.group))
              setEdit(undefined)
            }}
          />
        </Modal>
      )}
    </>
  )
}
