import { useCallback, useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { EnvelopeBack } from './EnvelopeBack'
import { Envelope, Garland, Mark, Scene } from './Scene'
import { ChapterSurprises, FinalScreenActions, LetterSheet } from './reading/ChapterReading'
import type { Chapter, ChapterContent, Schedule } from './types'

const preview = new URLSearchParams(location.search).get('preview')
const query = preview === null ? '' : `?preview=${encodeURIComponent(preview)}`
const archive = /^\/letters\/?$/.test(location.pathname)
const directId = Number(location.pathname.match(/^\/chapter\/([1-5])\/?$/)?.[1])
const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Qyzylorda', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit',
})
const shortDateFormat = new Intl.DateTimeFormat('ru-RU', {
  timeZone: 'Asia/Qyzylorda', day: 'numeric', month: 'long',
})
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')

function deliveryDate(value: string, dateOnly = false) {
  if (dateOnly) return shortDateFormat.format(new Date(value))
  return dateFormat.format(new Date(value)).replace(', ', ' в ')
}

function useReducedMotion() {
  const [reduced, setReduced] = useState(motionPreference.matches)
  useEffect(() => {
    const update = (event: MediaQueryListEvent) => setReduced(event.matches)
    motionPreference.addEventListener('change', update)
    setReduced(motionPreference.matches)
    return () => motionPreference.removeEventListener('change', update)
  }, [])

  return reduced
}

function Countdown({ to, now }: { to: string; now: number }) {
  const seconds = Math.max(0, Math.ceil((Date.parse(to) - now) / 1000))
  const days = Math.floor(seconds / 86400)
  const hours = Math.floor(seconds / 3600) % 24
  const minutes = Math.floor(seconds % 3600 / 60)
  return (
    <span className="countdown" role="timer" aria-label={`${days} д, ${hours} ч, ${minutes} мин, ${seconds % 60} с`}>
      {days > 0 && `${days} д `}
      {String(hours).padStart(2, '0')}<i>:</i>{String(minutes).padStart(2, '0')}<i>:</i>{String(seconds % 60).padStart(2, '0')}
    </span>
  )
}

function FamilyAccess({ onSuccess }: { onSuccess: () => Promise<void> }) {
  const [status, setStatus] = useState<'ready' | 'sending' | 'incorrect' | 'error'>('ready')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (status === 'sending') return
    const passcode = new FormData(event.currentTarget).get('passcode')
    setStatus('sending')
    try {
      const response = await fetch('/api/family/session', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passcode }),
      })
      if (response.status === 401) { setStatus('incorrect'); return }
      if (!response.ok) throw new Error('Login failed')
      await onSuccess()
      setStatus('ready')
    } catch {
      setStatus('error')
    }
  }

  return (
    <form className="family-access" onSubmit={submit}>
      <label htmlFor="family-code">Семейный код доступа</label>
      <div>
        <input id="family-code" name="passcode" type="password" autoComplete="current-password" required maxLength={256} />
        <button type="submit" className="secondary-button" disabled={status === 'sending'}>Войти</button>
      </div>
      {status === 'incorrect' && <p role="alert">Код не подошёл. Проверьте и попробуйте ещё раз.</p>}
      {status === 'error' && <p role="alert">Не удалось войти. Попробуйте чуть позже.</p>}
    </form>
  )
}

type PaperState = 'closed' | 'opening' | 'open'

function ChapterView({ chapter, schedule, now, next, reduced, refresh }: {
  chapter: Chapter; schedule: Schedule; now: number; next?: Chapter; reduced: boolean; refresh: () => Promise<void>
}) {
  const [content, setContent] = useState<ChapterContent>()
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [paper, setPaper] = useState<PaperState>('closed')
  const [requested, setRequested] = useState(false)
  const sheetRef = useRef<HTMLElement>(null)
  const open = useRef(false)
  const previous = useRef<HTMLButtonElement>(null)
  const riddleDialog = useRef<HTMLDialogElement>(null)
  const readingPosition = useRef<{ x: number; y: number; trigger: HTMLButtonElement }>(null)
  const sheetOpen = paper === 'open'
  const contentReady = Boolean(content)

  useEffect(() => {
    if (!chapter.available) return
    const controller = new AbortController()
    fetch(`/api/chapters/${chapter.id}${query}`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Letter unavailable')
        const data: ChapterContent = await response.json()
        setContent(data)
        setError(false)
      }).catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [chapter.available, chapter.id, schedule.familyAccess, attempt])

  useEffect(() => {
    if (!requested || !contentReady || !chapter.available || paper === 'open') return
    setPaper(reduced ? 'open' : 'opening')
  }, [requested, contentReady, chapter.available, reduced, paper])

  useEffect(() => {
    if (paper === 'opening') {
      const timer = window.setTimeout(() => setPaper('open'), 1100)
      return () => window.clearTimeout(timer)
    }
    if (paper === 'open') {
      window.scrollTo({ top: 0, behavior: 'instant' })
      sheetRef.current?.focus({ preventScroll: true })
    }
  }, [paper])

  function openLetter() {
    if (!chapter.available || open.current) return
    open.current = true
    setRequested(true)
  }

  function closeLetter() {
    setPaper('closed')
    setRequested(false)
    open.current = false
    window.scrollTo({ top: 0, behavior: 'instant' })
    requestAnimationFrame(() => previous.current?.focus())
  }

  function showRiddle(trigger: HTMLButtonElement) {
    const dialog = riddleDialog.current
    if (!chapter.available || !content?.riddle || !dialog || dialog.open) return
    readingPosition.current = { x: window.scrollX, y: window.scrollY, trigger }
    dialog.showModal()
    dialog.scrollTop = 0
    dialog.querySelector<HTMLElement>('#riddle-title')?.focus({ preventScroll: true })
  }

  function returnFromRiddle() {
    const position = readingPosition.current
    if (!position) return
    readingPosition.current = null
    position.trigger.focus({ preventScroll: true })
    window.scrollTo({ left: position.x, top: position.y, behavior: 'instant' })
  }

  const mediaLocked = Boolean(content?.mediaRequiresAccess && !schedule.familyAccess && !schedule.isPreview)
  const showFinal = chapter.id === 5 && content && chapter.available
  const upcoming = chapter.available ? next : chapter
  const delivered = schedule.chapters.filter((item) => item.available).length

  return (
    <>
      <main className={`chapter papermode-${paper}`} id="main">
        <div className="chapter-heading">
          <p className="overline"><span /> {chapter.available ? `Письмо ${String(chapter.id).padStart(2, '0')}` : 'Письмо в пути'} <span /></p>
          <h1>{chapter.title}</h1>
        </div>

        {!sheetOpen && <Garland lit={chapter.available} />}
        <div className="paper-stage">
          {!sheetOpen && <Envelope chapter={chapter.id} available={chapter.available && paper === 'closed'} onOpen={openLetter} />}
          {content && paper !== 'closed' && (
            <div className="paper-flight" inert={!sheetOpen}>
              <LetterSheet content={content} sheetRef={sheetRef} />
            </div>
          )}
        </div>

        {paper === 'closed' && (
          <div className="chapter-action">
            {chapter.available ? (
              showFinal ? (
                <>
                  {content.riddle && (
                    <button className="primary-button final-riddle-action" ref={previous} type="button" aria-haspopup="dialog"
                      onClick={(event) => showRiddle(event.currentTarget)}>Посмотреть оборот конверта</button>
                  )}
                  <FinalScreenActions content={content} onOpenLetter={openLetter} />
                </>
              ) :
                <button className="primary-button" ref={previous} type="button" onClick={openLetter} aria-busy={requested && !error}>
                  <Mark type="mail" />{requested && !error ? 'Готовим письмо…' : chapter.id === 5 ? 'Открыть финальное письмо' : 'Открыть письмо'}
                </button>
            ) : (
              <div className="locked-note"><Mark type="lock" />Откроется {deliveryDate(chapter.opensAt, chapter.id === 1)}</div>
            )}
            {error && <div className="action-error" role="alert">
              <p>Письмо пока не загрузилось.</p>
              <button className="text-button" type="button" onClick={() => { setError(false); setAttempt(attempt + 1) }}>Попробовать снова</button>
            </div>}
            {mediaLocked && (schedule.isRehearsal || chapter.id === 5) && <FamilyAccess onSuccess={refresh} />}
          </div>
        )}

        {sheetOpen && content && (
          <div className="after-letter">
            {content.riddle && (
              <div className="riddle-action">
                <button className="secondary-button" type="button" aria-haspopup="dialog"
                  onClick={(event) => showRiddle(event.currentTarget)}>Посмотреть оборот конверта</button>
              </div>
            )}
            <ChapterSurprises content={content} reduced={reduced} />
            {mediaLocked && <FamilyAccess onSuccess={refresh} />}
            <nav className="letter-nav" aria-label="Навигация после письма">
              <button type="button" className="text-button" onClick={closeLetter}>Вернуться к конверту</button>
              <a className="text-button" href={`/letters${query}`}>Все письма</a>
            </nav>
          </div>
        )}
        {chapter.available && content?.riddle && (
          <EnvelopeBack ref={riddleDialog} riddle={content.riddle} letterOpen={sheetOpen} onClose={returnFromRiddle} />
        )}
      </main>

      <footer className="postal-footer">
        <div className="progress-detail">
          <div className="progress-pips" aria-hidden="true">
            {schedule.chapters.map((item) => <i key={item.id} data-open={item.available} data-current={item.id === chapter.id} />)}
          </div>
          <span>Доставлено {delivered} из 5 писем</span>
        </div>
        {upcoming && (
          <div className="next-delivery">
            <span>{chapter.available ? 'До следующего письма' : 'До доставки'}<small>{deliveryDate(upcoming.opensAt, chapter.id === 1)}</small></span>
            <Countdown to={upcoming.opensAt} now={now} />
          </div>
        )}
      </footer>
    </>
  )
}

function LetterArchive({ schedule }: { schedule: Schedule }) {
  return (
    <main className="archive" id="main">
      <p className="overline"><span /> Декабрь 2026 <span /></p>
      <h1>Все письма</h1>
      <ol>
        {schedule.chapters.map((chapter) => (
          <li key={chapter.id}>
            <a className="archive-letter" href={`/chapter/${chapter.id}${query}`}>
              <span className="parcel-illustration"><Mark type={chapter.available ? 'mail' : 'lock'} /></span>
              <span className="archive-copy">
                <small>Глава {chapter.id} · <time dateTime={chapter.opensAt}>{deliveryDate(chapter.opensAt)}</time></small>
                <strong>{chapter.title}</strong>
              </span>
              <span className="archive-state">{chapter.available ? 'Доставлено' : 'В пути'}</span>
            </a>
          </li>
        ))}
      </ol>
    </main>
  )
}

export function App() {
  const [schedule, setSchedule] = useState<Schedule>()
  const [offline, setOffline] = useState(false)
  const [now, setNow] = useState(0)
  const clock = useRef({ time: 0, observed: 0 })
  const request = useRef(0)
  const reduced = useReducedMotion()

  const refresh = useCallback(async () => {
    const sequence = ++request.current
    try {
      const response = await fetch(`/api/schedule${query}`, { cache: 'no-store' })
      if (!response.ok) throw new Error('Schedule unavailable')
      const latest: Schedule = await response.json()
      if (sequence !== request.current) return
      if (latest.isPreview && clock.current.time) return
      if (!latest.isRehearsal) {
        clock.current = { time: Date.parse(latest.now), observed: performance.now() }
        setNow(clock.current.time)
      }
      setSchedule(latest)
      setOffline(false)
    } catch {
      if (sequence === request.current) setOffline(true)
    }
  }, [])

  useEffect(() => {
    if (schedule?.isRehearsal) return
    void refresh()
    const update = () => void refresh()
    window.addEventListener('focus', update)
    const sync = window.setInterval(update, 30_000)
    const tick = window.setInterval(() => {
      if (clock.current.time) setNow(clock.current.time + performance.now() - clock.current.observed)
    }, 500)
    return () => {
      window.clearInterval(sync)
      window.clearInterval(tick)
      window.removeEventListener('focus', update)
    }
  }, [refresh, schedule?.isRehearsal])

  const next = schedule?.chapters.find((item) => !item.available)
  useEffect(() => {
    if (!next || !schedule || schedule.isPreview) return
    const until = Date.parse(next.opensAt) - Date.parse(schedule.now)
    if (until > 30_000) return
    const timer = window.setTimeout(() => void refresh(), Math.max(500, until + 80))
    return () => window.clearTimeout(timer)
  }, [next, schedule, refresh])

  const chapter = schedule && (
    schedule.chapters.find((item) => item.id === directId) ??
    (schedule.isRehearsal ? undefined : schedule.chapters.filter((item) => item.available).at(-1)) ??
    schedule.chapters[0]
  )
  const scene = archive ? 1 : (chapter?.id ?? (directId || 1))

  return (
    <div className={`site theme-${scene}`} data-reduced={reduced}>
      <a className="skip-link" href="#main">К содержанию</a>
      <Scene chapter={scene} />
      <header className="site-header">
        <a className="brand" href={`/${query}`} aria-label="Почта Деда Мороза, главная">
          <span className="brand-mark"><Mark type="spark" /></span>
          <span>Почта<br />Деда Мороза</span>
        </a>
        <a className="archive-link" href={archive ? `/${query}` : `/letters${query}`}><Mark type="mail" />{archive ? 'На главную' : 'Все письма'}</a>
      </header>
      {schedule?.isPreview && (archive || preview !== '5') && (
        <aside className="preview-bar">
          <span>Предпросмотр</span>
          <label>Доставлено <select aria-label="Доставлено писем" value={preview || 1}
            onChange={(event) => { location.href = `${location.pathname}?preview=${event.target.value}` }}>
            {schedule.chapters.map((item) => <option key={item.id} value={item.id}>{item.id}</option>)}
          </select></label>
        </aside>
      )}
      {schedule && chapter ? (
        archive ? <LetterArchive schedule={schedule} /> :
          <ChapterView key={chapter.id} chapter={chapter} schedule={schedule} next={next} now={now} reduced={reduced} refresh={refresh} />
      ) : (
        <main id="main" className="loading">
          <p role="status">{offline ? 'Не удалось связаться с почтой.' : 'Проверяем почту…'}</p>
          {offline && <button className="primary-button" type="button" onClick={() => void refresh()}>Повторить</button>}
        </main>
      )}
    </div>
  )
}
