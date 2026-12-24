import type { CSSProperties } from 'react'

const flakes = Array.from({ length: 30 }, (_, i) => ({
  left: `${(i * 37.17) % 100}%`,
  '--size': `${2 + (i % 3)}px`,
  '--speed': `${13 + (i * 7) % 22}s`,
  '--delay': `-${(i * 13) % 30}s`,
  '--opacity': (0.27 + i % 5 * 0.11).toFixed(2),
} as CSSProperties))

export function Scene({ chapter }: { chapter: number }) {
  return (
    <div className={`scene scene--${chapter}`} aria-hidden="true">
      <div className="scene-art" style={{ '--landscape': `url('/scenes/chapter-${chapter}.webp')` } as CSSProperties} />
      <div className="scene-shade" />
      {chapter === 1 && <div className="lantern-path"><i /></div>}
      <div className="snow">{flakes.map((style, index) => <i style={style} key={index} />)}</div>
    </div>
  )
}

export function Mark({ type }: { type: 'mail' | 'lock' | 'spark' }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.45" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {type === 'mail' && <><rect x="3" y="5.5" width="18" height="13" rx="2" /><path d="m4 7 8 6 8-6" /></>}
      {type === 'lock' && <><rect x="6" y="10.5" width="12" height="10" rx="2" /><path d="M8.5 10.5V7a3.5 3.5 0 0 1 7 0v3.5M12 14.5v2" /></>}
      {type === 'spark' && <path d="M12 2v20M2 12h20M5 5l14 14M5 19 19 5" />}
    </svg>
  )
}

const bulbs = Array.from({ length: 11 }, (_, index) => {
  const t = (index + 0.5) / 11
  return { x: 360 * t, y: 3 + 70 * t * (1 - t), tilt: (0.5 - t) * 26 }
})

export function Garland({ lit }: { lit: boolean }) {
  return (
    <svg className="garland" viewBox="0 0 360 38" aria-hidden="true" data-lit={lit}>
      <path className="garland-cord" d="M0 3 Q180 38 360 3" />
      {bulbs.map(({ x, y, tilt }) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${tilt})`}>
          <path className="garland-socket" d="M0 0v3m-1.6.8h3.2" />
          <ellipse className="garland-bulb" cy="7" rx="2.2" ry="3.3" />
        </g>
      ))}
    </svg>
  )
}

export function Envelope({ chapter, available, onOpen }: { chapter: number; available: boolean; onOpen: () => void }) {
  return (
    <div className="envelope">
      <div className="envelope-back" />
      <div className="envelope-front" />
      <div className="envelope-edge" />
      <div className="envelope-flap"><span /></div>
      <div className="envelope-address">
        <span className="envelope-to">Маме и папе</span>
        <span className="envelope-number">Глава {chapter} из 5</span>
      </div>
      <div className="envelope-seal" aria-hidden="true"><span>✦</span><span>✦</span><span>✦</span></div>
      {chapter === 1 && <div className="holding-mitten"><i /></div>}
      {available && <button className="envelope-tap" type="button" tabIndex={-1} onClick={onOpen} aria-label="Открыть конверт" />}
    </div>
  )
}
