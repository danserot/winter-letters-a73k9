import { useId, useRef, useState } from 'react'
import type { Ref } from 'react'
import type { ChapterContent } from '../types'
import { FamilyPuzzle } from './FamilyPuzzle'
import './chapter-reading.css'

type LetterSheetProps = {
  content: ChapterContent
  sheetRef?: Ref<HTMLElement>
}

type SurpriseProps = {
  content: ChapterContent
}

export function LetterSheet({ content, sheetRef }: LetterSheetProps) {
  const greetingId = useId()
  const [greeting, ...paragraphs] = content.letter.paragraphs

  return (
    <article
      className="np-letter"
      ref={sheetRef}
      tabIndex={-1}
      aria-labelledby={greetingId}
    >
      <div className="np-letter-ornaments" aria-hidden="true">
        <span>❄</span><span>❄</span><span>✦</span><span>✦</span>
      </div>
      <header className="np-posthead">
        <span>Северный полюс</span>
        <time dateTime={content.opensAt}>{new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Qyzylorda' }).format(new Date(content.opensAt))}</time>
      </header>
      <div className="np-letter-copy">
        <h1 id={greetingId}>{greeting || 'Маме и папе'}</h1>
        {paragraphs.map((paragraph, index) => (
          <p key={index}>{paragraph}</p>
        ))}
      </div>
      <div className="np-letter-flourish" aria-hidden="true">✧</div>
    </article>
  )
}

function ChapterIllustration({ picture }: { picture: NonNullable<ChapterContent['illustration']> }) {
  const [failed, setFailed] = useState(false)
  if (failed) return null

  return (
    <figure className="np-picture-card">
      <img src={picture.url} alt={picture.alt} loading="lazy" onError={() => setFailed(true)} />
    </figure>
  )
}

function FamilyGallery({ photos, album, demo }: {
  photos: NonNullable<ChapterContent['photos']>
  album?: ChapterContent['album']
  demo: boolean
}) {
  const [index, setIndex] = useState(0)
  const [failedPhotos, setFailedPhotos] = useState<string[]>([])
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  const viewer = useRef<HTMLDialogElement>(null)
  const swipeEnd = useRef(0)
  const [enlarged, setEnlarged] = useState(false)
  const titleId = useId()
  const viewerTitle = useId()
  const displayPhotos = photos.filter(({ url }) => !failedPhotos.includes(url))
  const selectedIndex = Math.min(index, displayPhotos.length - 1)
  const photo = displayPhotos[selectedIndex]
  if (!photo) return null

  function move(step: -1 | 1) {
    const length = displayPhotos.length
    setIndex((current) => (Math.min(current, length - 1) + step + length) % length)
  }

  return (
    <section className="np-gallery" aria-labelledby={titleId}>
      {album && <p className="np-album-label">Семейный альбом</p>}
      <h2 id={titleId}>{album?.title || (demo ? 'Демонстрационная галерея' : 'Семейные фотографии')}</h2>
      <figure
        className="np-photo"
        onTouchStart={(event) => {
          const touch = event.touches[0]
          swipeStart.current = touch && event.touches.length === 1
            ? { x: touch.clientX, y: touch.clientY }
            : null
        }}
        onTouchCancel={() => { swipeStart.current = null }}
        onTouchEnd={(event) => {
          const start = swipeStart.current
          swipeStart.current = null
          const touch = event.changedTouches[0]
          if (!start || !touch || displayPhotos.length < 2) return

          const dx = touch.clientX - start.x
          const dy = touch.clientY - start.y
          if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.25) {
            swipeEnd.current = event.timeStamp
            move(dx < 0 ? 1 : -1)
          }
        }}
      >
        <button className="np-photo-frame" type="button" aria-haspopup="dialog"
          aria-label={`Увеличить фотографию ${selectedIndex + 1}${photo.alt ? `. ${photo.alt}` : ''}`}
          onClick={(event) => {
            if (event.detail > 0 && swipeEnd.current && event.timeStamp - swipeEnd.current < 350) return
            viewer.current?.showModal()
            setEnlarged(true)
          }}>
          <img
            key={photo.url}
            src={photo.url}
            alt={photo.alt}
            draggable={false}
            loading="lazy"
            onError={() => setFailedPhotos((failed) => [...failed, photo.url])}
          />
          <span className="np-photo-enlarge" aria-hidden="true">↗</span>
        </button>
      </figure>
      {displayPhotos.length > 1 && (
        <div
          className="np-gallery-controls"
          onKeyDown={(event) => {
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
            event.preventDefault()
            move(event.key === 'ArrowLeft' ? -1 : 1)
          }}
        >
          <button type="button" aria-label="Предыдущая фотография" onClick={() => move(-1)}>
            <span aria-hidden="true">‹</span>
          </button>
          <p aria-live="polite" aria-atomic="true">
            <span className="np-sr-only">Фотография </span>{selectedIndex + 1} из {displayPhotos.length}
          </p>
          <button type="button" aria-label="Следующая фотография" onClick={() => move(1)}>
            <span aria-hidden="true">›</span>
          </button>
        </div>
      )}
      <dialog className="np-photo-viewer" ref={viewer} aria-labelledby={viewerTitle}
        onClose={() => setEnlarged(false)}>
        <div className="np-photo-viewer-header">
          <span id={viewerTitle}>Фотография {selectedIndex + 1} из {displayPhotos.length}</span>
          <form method="dialog"><button type="submit" autoFocus>Закрыть</button></form>
        </div>
        {enlarged && <figure className="np-photo">
          <img src={photo.url} alt={photo.alt} />
        </figure>}
      </dialog>
    </section>
  )
}

export function ChapterSurprises({ content, reduced }: SurpriseProps & { reduced: boolean }) {
  const isReview = content.demo && new URLSearchParams(window.location.search).get('preview') === '5'
  const photos = content.photos ?? []
  const puzzlePhoto = content.id === 5 ? content.puzzle ?? photos[0] : undefined
  return (
    <div className="np-chapter-surprises">
      {content.illustration && <ChapterIllustration key={content.illustration.url} picture={content.illustration} />}
      {content.id !== 5 && !isReview && photos.length > 0 && (
        <FamilyGallery photos={photos} album={content.album} demo={content.demo} />
      )}
      {puzzlePhoto && <FamilyPuzzle key={puzzlePhoto.url} picture={puzzlePhoto}
        revealUrl={content.puzzle?.revealUrl} demo={content.demo} reduced={reduced} />}
    </div>
  )
}

export function FinalScreenActions({
  content,
  onOpenLetter,
}: SurpriseProps & { onOpenLetter: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [started, setStarted] = useState(false)
  const [failedUrl, setFailedUrl] = useState<string>()
  const [playHint, setPlayHint] = useState(false)
  const isReview = content.demo && new URLSearchParams(window.location.search).get('preview') === '5'
  const video = !isReview && content.video?.url !== failedUrl ? content.video : undefined

  function startVideo() {
    const video = videoRef.current
    if (!video) return

    video.hidden = false
    setStarted(true)
    void video.play().catch(() => setPlayHint(true))
    requestAnimationFrame(() => {
      video.focus({ preventScroll: true })
      video.scrollIntoView({ block: 'nearest' })
    })
  }

  return (
    <section className="np-final-actions" aria-label="Финальная доставка">
      {video && (
        <>
          {!started && (
            <button className="np-final-button" type="button" onClick={startVideo}>
              {content.demo ? 'Смотреть демонстрационное видео' : 'Смотреть семейное видео'}
            </button>
          )}
          <video
            ref={videoRef}
            className="np-family-video"
            aria-label={content.demo ? 'Демонстрационное видео' : 'Семейное видео'}
            hidden={!started}
            controls
            playsInline
            muted={content.demo}
            preload="none"
            onPlay={() => setPlayHint(false)}
            onError={() => setFailedUrl(video.url)}
          >
            <source src={video.url} type={video.type} onError={() => setFailedUrl(video.url)} />
          </video>
          {started && playHint && (
            <p className="np-media-note" role="status">Нажмите кнопку воспроизведения в плеере.</p>
          )}
        </>
      )}
      <button
        className="np-final-button"
        data-secondary={Boolean(video) && !started}
        type="button"
        onClick={() => {
          videoRef.current?.pause()
          onOpenLetter()
        }}
      >
        Открыть финальное письмо
      </button>
    </section>
  )
}
