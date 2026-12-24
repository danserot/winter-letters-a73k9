import { useEffect, useId, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { Garland } from '../Scene'

const columns = 3
const startingTiles = [4, 0, 2, 7, 1, 5, 6, 3, 8]
const sparkPositions = [10, 23, 37, 51, 65, 78, 91]
const dashInterval = 180
const lightUpTime = 320
type Destination = { x: number; y: number; hint: string; route: [number, number, number, number][] }

export function FamilyPuzzle({ picture, demo, revealUrl, reduced }: {
  picture: { url: string; alt: string }; demo: boolean; revealUrl?: string; reduced: boolean
}) {
  const [tiles, setTiles] = useState(startingTiles)
  const [selected, setSelected] = useState<number | null>(null)
  const [ratio, setRatio] = useState(0)
  const [failed, setFailed] = useState(false)
  const [destination, setDestination] = useState<Destination>()
  const [markerShown, setMarkerShown] = useState(false)
  const [revealFailed, setRevealFailed] = useState(false)
  const [revealAttempt, setRevealAttempt] = useState(0)
  const titleId = useId()
  const instructionsId = useId()
  const greeting = useRef<HTMLParagraphElement>(null)
  const solved = tiles.every((tile, index) => tile === index)

  useEffect(() => {
    if (solved) greeting.current?.focus({ preventScroll: true })
  }, [solved])

  useEffect(() => {
    if (!solved || !revealUrl) return
    const controller = new AbortController()
    const request = demo ? { signal: controller.signal } : {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tiles }),
      signal: controller.signal,
    }
    fetch(revealUrl, request).then(async (response) => {
      if (!response.ok) throw new Error('Destination unavailable')
      setDestination(await response.json() as Destination)
    }).catch(() => {
      if (!controller.signal.aborted) setRevealFailed(true)
    })
    return () => controller.abort()
  }, [solved, revealUrl, demo, tiles, revealAttempt])

  function choose(index: number) {
    if (selected === null) {
      setSelected(index)
      return
    }
    if (selected !== index) {
      setTiles((current) => {
        const next = [...current]
        next[selected] = current[index]
        next[index] = current[selected]
        return next
      })
    }
    setSelected(null)
  }

  return (
    <section className="np-puzzle" aria-labelledby={titleId}>
      <Garland lit={solved} />
      <h2 id={titleId}>{revealUrl ? 'Соберите карту' : demo ? 'Демонстрационный пазл' : 'Семейный пазл'}</h2>
      {!solved && !failed && <p id={instructionsId}>Выберите два кусочка, чтобы поменять их местами.</p>}
      {failed ? <p role="status">Пазл не загрузился. Обновите страницу, чтобы попробовать снова.</p> : (
        <div className="np-puzzle-photo" data-solved={solved}
          style={ratio ? { width: `min(100%, 32rem, ${65 * ratio}svh)` } : undefined}>
          <img src={picture.url} alt={solved ? picture.alt : ''} aria-hidden={!solved}
            onLoad={({ currentTarget }) => setRatio(currentTarget.naturalWidth / currentTarget.naturalHeight)}
            onError={() => setFailed(true)} />
          {ratio > 0 && !solved && (
            <div className="np-puzzle-grid" role="group" aria-labelledby={titleId} aria-describedby={instructionsId}
              style={{ '--puzzle-image': `url("${picture.url}")` } as CSSProperties}>
              {tiles.map((tile, index) => (
                <button key={index} type="button" aria-pressed={selected === index}
                  aria-label={`Кусочек ${tile + 1}, клетка ${index + 1}`}
                  style={{ backgroundPosition: `${tile % columns * 50}% ${Math.floor(tile / columns) * 50}%` }}
                  onClick={() => choose(index)} />
              ))}
            </div>
          )}
          {solved && <>
            {destination && <>
              <svg className="np-puzzle-route" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                {destination.route.map(([x1, y1, x2, y2], index) => (
                  <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} pathLength={1}
                    vectorEffect="non-scaling-stroke" style={{ animationDelay: `${lightUpTime + index * dashInterval}ms` }} />
                ))}
              </svg>
              <span className="np-puzzle-marker" aria-hidden="true" onAnimationEnd={() => setMarkerShown(true)} style={{
                left: `${destination.x}%`, top: `${destination.y}%`,
                animationDelay: `${lightUpTime + destination.route.length * dashInterval}ms`,
              }}>×</span>
            </>}
            <div className="np-puzzle-sparks" aria-hidden="true">
              {sparkPositions.map((x, index) => (
                <i key={x} style={{ left: `${x}%`, animationDelay: `${index * 0.07}s` }}>✦</i>
              ))}
            </div>
            {!revealUrl && <p className="np-puzzle-greeting" ref={greeting} tabIndex={-1}>С Новым годом!</p>}
          </>}
        </div>
      )}
      {solved && revealUrl && <div className="np-puzzle-destination">
        <p ref={greeting} tabIndex={-1}>С Новым годом!</p>
        <div role="status">{(markerShown || reduced) && destination?.hint}</div>
        {revealFailed && <button type="button" className="text-button" onClick={() => {
          setRevealFailed(false)
          setRevealAttempt((attempt) => attempt + 1)
        }}>Снова показать отметку</button>}
      </div>}
    </section>
  )
}
