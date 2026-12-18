import { useEffect, useRef, useState } from 'react'
import { createStore, del, set, values } from 'idb-keyval'
import { Camera, ImagePlus, Save, Trash2 } from 'lucide-react'
import { NameDialog } from '../Controls'
import { uid } from '../model'
import { render } from './overlay'
import type { Active, Saved } from './types'

const store = createStore('med-orders-photo-v1', 'forms')
type Props = { active?: Active; choose: (value?: Active, preview?: boolean) => void; compact?: boolean }
export default function Tools({ active, choose, compact }: Props) {
  const [saved, list] = useState<Saved[]>([])
  const [busy, wait] = useState(false)
  const [error, report] = useState('')
  const [naming, name] = useState(false)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    values<Saved>(store)
      .then(list)
      .catch(() => report('Не удалось прочитать фото из хранилища браузера.'))
    return () => {
      mounted.current = false
    }
  }, [])
  async function upload(file: File) {
    report('')
    wait(true)
    try {
      const { scan } = await import('./scan')
      const form = await scan(file)
      if (mounted.current) choose({ form, render })
    } catch (e) {
      report(
        (e instanceof Error ? e.message : 'Не удалось распознать фото.') +
          ' Переснимите бланк или вернитесь в обычный редактор.',
      )
    } finally {
      wait(false)
    }
  }
  async function save(title: string) {
    if (!active) return
    const item = { ...active.form, id: uid(), name: title }
    try {
      await set(item.id, item, store)
      list([...saved, item])
      choose({ form: item, name: title, render }, false)
    } catch {
      report('Не удалось сохранить бланк. Проверьте свободное место на устройстве.')
    }
  }
  async function remove(item: Saved) {
    if (!confirm('Удалить бланк «' + item.name + '» с этого устройства?')) return
    try {
      await del(item.id, store)
      list(saved.filter((s) => s.id !== item.id))
      if (item.name === active?.name) choose()
    } catch {
      report('Не удалось удалить бланк.')
    }
  }
  return (
    <section>
      {!compact && (
        <>
          <p className="hint">
            Только пустой альбомный А4 без данных пациента и рукописных отметок. Снимите все четыре угла на
            контрастном фоне. Обработка на устройстве.
          </p>
          {[true, false].map((camera) => (
            <label className="upload full" key={String(camera)}>
              {camera ? (
                <>
                  <Camera />
                  Сфотографировать бланк
                </>
              ) : (
                <>
                  <ImagePlus />
                  Выбрать готовое фото
                </>
              )}
              <input
                type="file"
                accept="image/*"
                capture={camera ? 'environment' : undefined}
                disabled={busy}
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  e.target.value = ''
                  if (file) void upload(file)
                }}
              />
            </label>
          ))}
          {busy && <p role="status">Проверяю края листа и сетку…</p>}
          {saved.map((item) => (
            <div className="record" key={item.id}>
              <button
                className="grow"
                disabled={busy || active?.name === item.name}
                onClick={() => choose({ form: item, name: item.name, render })}
              >
                {item.name}
              </button>
              <button title={'Удалить бланк ' + item.name} onClick={() => remove(item)}>
                <Trash2 />
              </button>
            </div>
          ))}
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {active && (
        <>
          <strong>{active.name || 'Бланк с фото'}</strong>
          <small>
            Строк: {active.form.ys.length - 2} · Дней: {active.form.xs.length - 2} · Печать / PDF
          </small>
          {!active.name && (
            <button className="outline full" onClick={() => name(true)}>
              <Save />
              Сохранить пустой бланк
            </button>
          )}
        </>
      )}
      {(active || error) && (
        <button
          className="link"
          onClick={() => {
            report('')
            choose()
          }}
        >
          В обычный редактор
        </button>
      )}
      {naming && (
        <NameDialog
          title="Сохранить пустой бланк"
          taken={saved.map((i) => i.name)}
          save={save}
          close={() => name(false)}
        />
      )}
    </section>
  )
}
