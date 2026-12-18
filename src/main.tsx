import { lazy, Suspense, useState, useMemo, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  ClipboardList,
  Layers,
  Palette,
  UserRound,
  History,
  NotebookTabs,
  BookOpen,
  Plus,
  FilePlus2,
  BookmarkPlus,
  Save,
  Printer,
  FileText,
  CircleHelp,
  Trash2,
  Pencil,
  Copy,
  ClipboardPlus,
  Download,
  Upload,
  ArrowLeft,
  Check,
  ClipboardCheck,
} from 'lucide-react'
import {
  type Sheet,
  type Row,
  type Settings,
  type Layout,
  type Archive,
  signature,
  append,
  basic,
  blank,
  uid,
  register,
  snapshot,
  russian,
  labels,
} from './model'
import { download, load, writeArchive, writeSettings, importSettings } from './storage'
import { Arrows, DateInput, Library, NameDialog, Modal, OrderForm, summary } from './Controls'
import { ShiftEditor, CancelEditor } from './ScheduleControls'
import { cancel, cancellation, replacement, isTimed, stamp } from './schedule'
import { Templates } from './Templates'
import { Design } from './Design'
import { plan } from './pages'
import { Preview } from './Preview'
import './style.css'
import './paper.css'

import type { Active } from './photo/types'

const PhotoTools = lazy(() => import('./photo/Tools'))
const flag = 'med-orders-photo-enabled'
const tabs = ['Лист', 'Шаблоны', 'Оформление']
function App({ initial }: { initial: Awaited<ReturnType<typeof load>> }) {
  const [experiment, enable] = useState(() => localStorage.getItem(flag) === 'on')
  const [photo, selectPhoto] = useState<Active>()
  function choose(value?: Active, preview = true) {
    selectPhoto(value)
    changeTab(value ? 0 : 2)
    show(!!value && preview && matchMedia('(max-width:800px)').matches)
  }
  const [data, setData] = useState(initial.data)
  const [archive, setArchive] = useState(initial.sheets)
  const [sheet, setSheet] = useState<Sheet>(blank)
  const [frozen, freeze] = useState<Layout>()
  const [stored, read] = useState<string>()
  const [tab, go] = useState(0)
  const [mobile, show] = useState(false)
  const [modal, open] = useState('')
  const [target, edit] = useState<Row>()
  const [pending, setPending] = useState<{ row: Row; instant: number }>()
  const [draft, setDraft] = useState<Row>()
  const [message, say] = useState('')
  const [failure, fail] = useState('')
  const timer = useRef<number>(undefined)
  const panel = useRef<HTMLDivElement>(null)
  const l = frozen ?? data.layouts.find((a) => a.id === data.current)!
  const signatureLine = photo?.signatureLine ?? l.signatureLine ?? true
  const dirty = useRef(false)
  function notify(s: string) {
    say(s)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => say(''), 3000)
  }
  function update(next: Settings) {
    setData(next)
    writeSettings(next)
      .then(() => fail(''))
      .catch(() => fail('Настройки не сохранены. Проверьте доступ к хранилищу и свободное место.'))
  }
  function patch(p: Partial<Sheet>) {
    dirty.current = true
    setSheet({ ...sheet, ...p })
  }
  function close() {
    open('')
    setPending(undefined)
    edit(undefined)
    setDraft(undefined)
  }
  function layoutChange(p: Partial<Layout>) {
    if (frozen) {
      freeze({ ...l, ...p })
      dirty.current = true
    } else update({ ...data, layouts: data.layouts.map((a) => (a === l ? { ...l, ...p } : a)) })
  }
  const [action, askName] = useState('')
  function manage(action: string) {
    if (action === 'Удалить макет') {
      if (confirm('Удалить текущий макет?')) {
        const layouts = data.layouts.filter((a) => a !== l)
        update({ ...data, layouts, current: layouts[0].id })
      }
      return
    }
    askName(action)
  }
  function saveName(name: string) {
    if (action === 'Переименовать') layoutChange({ name })
    else {
      const next = action === 'Создать макет' ? basic(name) : { ...l, name, id: uid() }
      freeze(undefined)
      update({ ...data, layouts: [...data.layouts, next], current: next.id })
    }
  }
  function changeTab(i: number) {
    go(i)
    panel.current?.scrollTo(0, 0)
  }
  async function replace(a?: Archive, copy = false) {
    if (a?.photo && !experiment) return
    if (dirty.current && !confirm('Заменить несохранённый лист?')) return
    if (a?.photo) {
      try {
        const { render } = await import('./photo/overlay')
        selectPhoto({ ...structuredClone(a.photo), render })
      } catch {
        alert('Не удалось загрузить фотобланк. Попробуйте открыть лист ещё раз.')
        return
      }
    } else if (a || stored) selectPhoto(undefined)
    setSheet(a ? structuredClone(a.sheet) : blank())
    freeze(a ? { blankRows: 0, ...structuredClone(a.layout) } : undefined)
    read(copy ? undefined : a?.id)
    dirty.current = copy
    changeTab(0)
    close()
    show(false)
  }
  async function persist(change: (a: Archive[]) => Archive[]) {
    try {
      setArchive(await writeArchive(change))
      return true
    } catch {
      alert('Не удалось сохранить изменения на устройстве. Проверьте свободное место.')
      return false
    }
  }
  function save() {
    const next = snapshot(
      sheet,
      { ...l, signatureLine },
      photo ? { form: photo.form, name: photo.name } : undefined,
    )
    void persist((list) => [next, ...list]).then((ok) => {
      if (ok) {
        dirty.current = false
        notify('Лист сохранён на этом устройстве')
      }
    })
  }
  const byId = (id: string) => data.library.find((a) => a.id === id)!
  const included = (id: string) => sheet.rows.some((r) => signature(r) === signature(byId(id)))
  function add(ids: string[]) {
    const rows = append(sheet.rows, ids.map(byId))
    if (rows.length > sheet.rows.length) patch({ rows })
  }
  function withRow(row: Row) {
    if (pending)
      return sheet.rows.flatMap((a) =>
        a.id === pending.row.id ? [cancel(sheet, a, pending.instant), row] : [a],
      )
    return target ? sheet.rows.map((a) => (a.id === row.id ? row : a)) : [...sheet.rows, row]
  }
  const live = draft ? { ...sheet, rows: withRow(draft) } : sheet
  const { p, error, custom } = useMemo(() => {
    try {
      if (photo) return { p: null, error: '', custom: photo.render(live, photo.form, signatureLine) }
      return { p: plan(live, l), error: '' }
    } catch (e) {
      return { p: null, error: String((e as Error).message) }
    }
  }, [live, l, photo, signatureLine])
  function resize(i: number, n: number) {
    if (!p) return
    if (!i) layoutChange({ width: Math.max(55, Math.min(155, n)) })
    else
      layoutChange({
        columns: l.columns.map((c) =>
          c === p.cols[i - 1] ? { ...c, width: Math.max(18, Math.min(45, n)) } : c,
        ),
      })
  }
  async function word() {
    if (!p) return
    try {
      const { docx } = await import('./word')
      download(await docx(l, p), 'Назначения ' + russian(sheet.date) + '.docx')
    } catch {
      alert('Не удалось создать Word. Проверьте настройки бланка.')
    }
  }
  const input = (key: keyof typeof labels) => {
    const f = l.fields.find((a) => a.key === key)!
    const label = photo ? labels[key] : f.label || labels[key]
    if (key === 'date' || key === 'start')
      return (
        <DateInput
          key={key}
          label={label}
          value={sheet[key] || sheet.date}
          change={(v) => patch({ [key]: v })}
          reset={key === 'start' && sheet.start ? () => patch({ start: undefined }) : undefined}
        />
      )
    return (
      <label key={key}>
        {label}
        <input
          autoComplete="off"
          maxLength={key === 'card' ? 30 : 90}
          placeholder={
            {
              doctor: 'Фамилия И. О.',
              patient: 'Фамилия Имя Отчество',
              card: 'Номер',
              payment: 'Укажите оплату',
              extra: 'Введите текст',
            }[key]
          }
          value={sheet[key]}
          onChange={(e) => patch({ [key]: e.target.value })}
        />
      </label>
    )
  }
  const visible: string[] = photo
    ? [...Object.keys(photo.form.fields), 'patient', 'card']
    : l.fields.filter((f) => f.show).map((f) => f.key)
  return (
    <div className={'app ' + (mobile ? 'view' : '')}>
      {action && (
        <NameDialog
          title={action}
          initial={
            action === 'Переименовать' ? l.name : action === 'Копировать макет' ? l.name + ' (копия)' : ''
          }
          taken={data.layouts.filter((a) => a !== l || action !== 'Переименовать').map((a) => a.name)}
          save={saveName}
          close={() => askName('')}
        />
      )}
      <header>
        <div className="brand">
          <span>
            <ClipboardCheck />
          </span>
          Втулка
        </div>
        <div className="product">Лист назначений</div>
        <button className="help" aria-label="Как пользоваться" onClick={() => open('Как пользоваться')}>
          <CircleHelp />
          <span>Как пользоваться</span>
        </button>
        {!photo && (
          <button className="outline word" disabled={!p} onClick={word}>
            <FileText />
            <span>Скачать </span>Word
          </button>
        )}
        <button className="primary" disabled={!p && !custom} onClick={() => window.print()}>
          <Printer />
          Печать / PDF
        </button>
      </header>
      <div className="switch">
        <button aria-pressed={!mobile} onClick={() => show(false)}>
          Редактор
        </button>
        <button aria-pressed={mobile} onClick={() => show(true)}>
          Лист
        </button>
      </div>
      <aside>
        {!stored && (
          <nav>
            {tabs.map((t, i) => {
              const Icon = [ClipboardList, Layers, Palette][i]
              return (
                <button key={t} aria-pressed={tab === i} onClick={() => changeTab(i)}>
                  <Icon />
                  {t}
                </button>
              )
            })}
          </nav>
        )}
        <div className="panel" ref={panel}>
          {failure && <p role="alert">{failure}</p>}
          {!stored && tab === 2 && (
            <label style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
              <input
                type="checkbox"
                checked={experiment}
                onChange={(e) => {
                  const on = e.target.checked
                  localStorage.setItem(flag, on ? 'on' : 'off')
                  enable(on)
                  if (!on) selectPhoto(undefined)
                }}
              />
              Импорт бланка с фото (эксперимент)
            </label>
          )}
          {experiment && !stored && (tab === 2 || (tab === 0 && photo)) && (
            <Suspense fallback={<p>Загрузка…</p>}>
              <PhotoTools key={tab} active={photo} choose={choose} compact={tab === 0} />
              {custom?.notice && <p className="notice mobile-photo-note">{custom.notice}</p>}
              {photo && error && (
                <p className="mobile-photo-note" role="alert">
                  {error}
                </p>
              )}
              <hr />
            </Suspense>
          )}
          {stored ? (
            <>
              <button className="link" onClick={() => open('Сохранённые листы')}>
                <ArrowLeft />
                Сохранённые листы
              </button>
              <h2>{sheet.patient || 'Без имени'}</h2>
              <p>
                {russian(sheet.date)} · {photo ? photo.name || 'Фотобланк' : l.name}
              </p>
              <p className="notice">
                Сохранённая версия. Чтобы изменить назначения или оформление, создайте копию. Записи,
                сделанные ручкой на бумаге, не восстанавливаются.
              </p>
              <button className="primary full" disabled={!p && !custom} onClick={() => window.print()}>
                <Printer />
                {photo ? 'Перепечатать без изменений' : 'Распечатать заново'}
              </button>
              <button
                className="outline full"
                onClick={() =>
                  replace(
                    archive.find((a) => a.id === stored),
                    true,
                  )
                }
              >
                <Copy />
                {photo ? 'Создать копию и исправить' : 'Создать копию'}
              </button>
            </>
          ) : tab === 0 ? (
            <>
              <div className="between section">
                <h2>
                  <UserRound />
                  Данные листа
                </h2>
                <button className="link" onClick={() => open('Сохранённые листы')}>
                  <History />
                  Сохранённые
                </button>
              </div>
              <div className="inputs" spellCheck={false}>
                {visible.includes('doctor') && input('doctor')}
                <div className="pair patient">
                  {visible.includes('patient') && input('patient')}
                  {visible.includes('card') && input('card')}
                </div>
                <div className="pair">
                  {input('date')}
                  {input('start')}
                </div>
                {visible.filter((k) => k === 'payment' || k === 'extra').map(input)}
              </div>
              <hr />
              <div className="between section">
                <h2>
                  <ClipboardList />
                  Назначения<span className="count">{sheet.rows.length}</span>
                </h2>
                <button
                  className="primary square"
                  title="Добавить вручную"
                  aria-label="Добавить вручную"
                  onClick={() => open('Новое назначение')}
                >
                  <Plus />
                </button>
              </div>
              <div className="pair sources">
                <button className="outline" onClick={() => open('Из набора')}>
                  <NotebookTabs />
                  Из набора
                </button>
                <button className="outline" onClick={() => open('Библиотека')}>
                  <BookOpen />
                  Библиотека
                </button>
              </div>
              {!sheet.rows.length ? (
                <div className="empty">
                  <div>
                    <ClipboardPlus />
                  </div>
                  <b>Пока нет назначений</b>
                  <small>
                    Выберите набор, откройте библиотеку
                    <br />
                    или нажмите «+» для ручного ввода
                  </small>
                </div>
              ) : (
                sheet.rows.map((o, i) => (
                  <div key={o.id} className="order">
                    <b>{o.name}</b>
                    <small>
                      {o.edits ? 'Исходно: ' : ''}
                      {summary(o)}
                      {o.startTime ? ' · не раньше ' + o.startTime : ''}
                      {o.start ? ' · с ' + russian(o.start) : ''}
                    </small>
                    {o.edits && <small>Время изменено, см. график</small>}
                    {o.cancelled !== undefined ? (
                      <strong className="cancelled">{cancellation(o, false)}</strong>
                    ) : (
                      <div className="between">
                        {isTimed(o) && (
                          <button
                            className="link"
                            onClick={() => {
                              edit(o)
                              open('График приёмов')
                            }}
                          >
                            График приёмов
                          </button>
                        )}
                        <button
                          className="link"
                          onClick={() => {
                            edit(o)
                            open('Отмена назначения')
                          }}
                        >
                          Отменить
                        </button>
                      </div>
                    )}
                    <div className="row">
                      <button
                        disabled={o.cancelled !== undefined}
                        title="Изменить в листе"
                        onClick={() => {
                          edit(o)
                          open('Изменить назначение')
                        }}
                      >
                        <Pencil />
                      </button>
                      <button
                        title="Сохранить в библиотеку"
                        disabled={data.library.some((a) => signature(a) === signature(o))}
                        onClick={() => {
                          update(register(data, o))
                          notify('Добавлено в библиотеку')
                        }}
                      >
                        <BookmarkPlus />
                      </button>
                      <Arrows i={i} items={sheet.rows} change={(rows) => patch({ rows })} />
                      <button
                        disabled={o.cancelled !== undefined}
                        title="Убрать из листа"
                        onClick={() => patch({ rows: sheet.rows.filter((a) => a !== o) })}
                      >
                        <Trash2 />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </>
          ) : tab === 1 ? (
            <Templates data={data} update={update} />
          ) : photo ? (
            <label style={{ flexDirection: 'row', alignItems: 'center' }}>
              <input
                type="checkbox"
                checked={signatureLine}
                onChange={(e) => selectPhoto({ ...photo, signatureLine: e.target.checked })}
              />
              Подпись при отмене
            </label>
          ) : (
            <Design
              l={l}
              data={data}
              detached={!!frozen}
              change={layoutChange}
              manage={manage}
              select={(current) => {
                freeze(undefined)
                update({ ...data, current })
              }}
            />
          )}
          {tab !== 0 && (
            <button className="link transfer" onClick={() => open('Перенос шаблонов')}>
              <Download />
              Импорт и экспорт
            </button>
          )}
        </div>
        <footer>
          {tab === 0 ? (
            <div className="row">
              {!stored && (
                <button className="save outline" disabled={!p && !custom} onClick={save}>
                  <Save />
                  Сохранить на этом устройстве
                </button>
              )}
              <button
                title="Чистый лист"
                aria-label="Чистый лист"
                className={stored ? 'outline full' : 'outline'}
                onClick={() => replace()}
              >
                <FilePlus2 />
                {stored && <span>Чистый лист</span>}
              </button>
            </div>
          ) : (
            <button className="primary full" onClick={() => changeTab(0)}>
              Вернуться к листу
            </button>
          )}
          <div className="between">
            <button className="link" onClick={() => open('О проекте')}>
              О проекте
            </button>
            <button className="link" onClick={() => open('Перенос шаблонов')}>
              Перенос шаблонов
            </button>
          </div>
        </footer>
      </aside>
      <Preview custom={custom} l={l} p={p} error={error} resize={tab === 2 ? resize : undefined} />
      {message && (
        <div className="toast" role="status">
          {message}
        </div>
      )}
      {modal && (
        <Modal title={modal} close={close}>
          {modal === 'Библиотека' || modal === 'Из набора' ? (
            <>
              {modal === 'Библиотека' ? (
                <Library data={data} used={included} pick={(id) => add([id])} />
              ) : data.sets.length ? (
                data.sets.map((g) => (
                  <div className="group" key={g.id}>
                    <div className="between">
                      <b>{g.name}</b>
                      <button
                        className="link"
                        disabled={g.items.every(included)}
                        onClick={() => add(g.items)}
                      >
                        Добавить весь набор
                      </button>
                    </div>
                    {!g.items.length && <small>Набор пуст</small>}
                    {g.items.map((id) => (
                      <div key={id} className="record">
                        <div>
                          <b>{byId(id).name}</b>
                          <small>{summary(byId(id))}</small>
                        </div>
                        <button
                          title={'Добавить: ' + byId(id).name}
                          disabled={included(id)}
                          onClick={() => add([id])}
                        >
                          {included(id) ? <Check /> : <Plus />}
                        </button>
                      </div>
                    ))}
                  </div>
                ))
              ) : (
                <p>Создайте первый набор в разделе «Шаблоны».</p>
              )}
              <div className="actions">
                <button
                  className="link"
                  onClick={() => {
                    close()
                    changeTab(1)
                  }}
                >
                  К шаблонам
                </button>
                <button className="primary" onClick={close}>
                  Готово
                </button>
              </div>
            </>
          ) : modal === 'Сохранённые листы' ? (
            <>
              {!archive.length && <p>Здесь появятся листы, которые вы сохраните на этом устройстве.</p>}
              {archive.map((a) => (
                <div className="record" key={a.id}>
                  <div>
                    <b>{a.sheet.patient || 'Без имени'}</b>
                    <small>
                      {russian(a.sheet.date)} · {a.sheet.card} ·{' '}
                      {a.photo ? 'Фото: ' + (a.photo.name || 'Без названия') : a.layout.name}
                      {a.photo && !experiment && <span> · Включите фотоимпорт в «Оформлении»</span>}
                    </small>
                  </div>
                  <button className="link" disabled={!!a.photo && !experiment} onClick={() => replace(a)}>
                    Открыть
                  </button>
                  <button
                    title="Создать копию"
                    disabled={!!a.photo && !experiment}
                    onClick={() => replace(a, true)}
                  >
                    <Copy />
                  </button>
                  <button
                    title="Удалить лист"
                    onClick={async () => {
                      if (
                        confirm('Удалить сохранённый лист?') &&
                        (await persist((list) => list.filter((b) => b.id !== a.id))) &&
                        a.id === stored
                      )
                        replace()
                    }}
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </>
          ) : modal === 'Как пользоваться' ? (
            <>
              <ol>
                <li>
                  В «Оформлении» настройте шапку, логотип и таблицу. Макеты сохраняются автоматически. Чтобы
                  изменить ширину, тяните границу колонки в заголовке.
                </li>
                <li>
                  В «Шаблонах» создайте наборы. Новые назначения из них сразу доступны в общей библиотеке.
                </li>
                <li>
                  Заполните лист. Добавьте набор, отдельные строки или нажмите «+». Изменения относятся
                  только к листу. Значок закладки сохраняет строку в библиотеку.
                </li>
                <li>
                  Первый день входит в курс. Для регулярных назначений выберите часы или интервал и
                  проверьте последний приём. «График приёмов» позволяет перенести один приём или сдвинуть
                  следующие. За пределами курса приёмы не печатаются.
                </li>
                <li>
                  Для разового назначения укажите время или событие. По требованию оставьте условия и
                  ограничения, если они есть. Часы в сетке показывают план. Фактическое время и отметки
                  вписывают вручную.
                </li>
                <li>
                  «Отменить» оставляет строку с датой и временем отмены. Если нужна замена, сохраните её
                  отдельной строкой. Подпись при отмене и число пустых строк настраиваются в «Оформлении».
                </li>
                <li>
                  Выберите «Печать / PDF» (А4, альбомная ориентация, масштаб 100%, без колонтитулов) или
                  скачайте редактируемый Word. В Word возможны отличия вёрстки.
                </li>
                <li>
                  Сохраняйте лист отдельно для повторной печати. Откройте его через «Сохранённые» или
                  создайте копию. В архив фотолиста входит изображение бланка. Его можно открыть при
                  включённом фотоимпорте, даже если пустой бланк удалён. Для фотолистов доступны печать и
                  PDF. Кнопка с листом и плюсом очищает форму.
                </li>
              </ol>
              <p>
                Данные остаются в том же браузере и профиле. На другом устройстве или в другом браузере они
                автоматически не появятся. Очистка данных сайта удалит их. На общем компьютере используйте
                отдельный профиль.
              </p>
              <p>
                Для переноса выберите «Перенос шаблонов», экспортируйте файл и импортируйте его в новом
                браузере. Сохранённые листы в файл не входят.
              </p>
              <button className="link" onClick={() => open('О проекте')}>
                О проекте
              </button>
            </>
          ) : modal === 'О проекте' ? (
            <>
              <p>
                «Втулка · Лист назначений» помогает врачу оформить собственный бланк и подготовить календарь
                назначений. Инструмент не подбирает лечение и не отправляет данные на сервер.
              </p>
              <a href="https://t.me/vtoolka_open" rel="noopener noreferrer" target="_blank">
                Канал «Втулка» в Telegram
              </a>
            </>
          ) : modal === 'Перенос шаблонов' ? (
            <>
              <p>Файл содержит макеты, логотипы, наборы и библиотеку. Данные листов не экспортируются.</p>
              <button
                className="outline full"
                onClick={() =>
                  download(new Blob([JSON.stringify(data)], { type: 'application/json' }), 'vtoolka.json')
                }
              >
                <Download />
                Экспорт в файл
              </button>
              <label className="upload">
                <Upload />
                Импорт из файла
                <input
                  type="file"
                  accept=".json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (!file) return
                    try {
                      const next = await importSettings(file)
                      if (
                        confirm(
                          'Заменить текущие макеты, наборы и библиотеку? Сохранённые листы останутся.',
                        )
                      ) {
                        await writeSettings(next)
                        setData(next)
                        fail('')
                        close()
                        notify('Шаблоны загружены')
                      }
                    } catch {
                      alert('Не удалось загрузить файл. Данные не изменены.')
                    }
                  }}
                />
              </label>
            </>
          ) : modal === 'График приёмов' && target ? (
            <ShiftEditor
              sheet={sheet}
              row={target}
              save={(next) => {
                patch({ rows: withRow(next) })
                close()
              }}
            />
          ) : modal === 'Отмена назначения' && target ? (
            <CancelEditor
              sheet={sheet}
              row={target}
              apply={(instant, swap) => {
                if (swap) {
                  setPending({ row: target, instant })
                  edit(replacement(target, instant))
                  open('Замена назначения')
                } else {
                  patch({ rows: withRow(cancel(sheet, target, instant)) })
                  close()
                }
              }}
            />
          ) : (
            <>
              {pending && (
                <p className="notice">
                  При сохранении «{pending.row.name}» будет отменено с {stamp(pending.instant)}. Проверьте
                  параметры и период новой строки.
                </p>
              )}
              <OrderForm
                notBefore={pending?.instant}
                start={sheet.start || sheet.date}
                item={target}
                draft={(o, specific) => setDraft({ ...o, ...specific, id: target?.id ?? 'new' })}
                save={(o, specific) => {
                  patch({ rows: withRow({ ...o, ...specific, id: target?.id ?? uid() }) })
                  close()
                }}
              />
            </>
          )}
        </Modal>
      )}
    </div>
  )
}
const root = createRoot(document.getElementById('root')!)
load()
  .then((initial) => root.render(<App initial={initial} />))
  .catch(() =>
    root.render(
      <p role="alert">
        Не удалось открыть локальное хранилище. Проверьте разрешения браузера и перезагрузите страницу.
      </p>,
    ),
  )
