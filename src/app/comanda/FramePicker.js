'use client'

import { useEffect, useEffectEvent, useLayoutEffect, useRef } from 'react'
import Link from 'next/link'
import { frames } from './frames'

// O rotiță trimite zeci de evenimente; în pauza asta contează unul singur
const WHEEL_PAUSE = 450

/*
 * Primul ecran: modelele 3D, unul lângă altul. Aici sunt doar textele și derularea;
 * modelele se văd dedesubt, în Preview, care citește poziția din `scroller`.
 */
export default function FramePicker({ scroller, frameId, gone, hasPhoto, onBrowse, onPick }) {
  const index = frames.findIndex(({ id }) => id === frameId)

  function show(next) {
    const element = scroller.current
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    element.scrollTo({
      left: Math.min(frames.length - 1, Math.max(0, next)) * element.clientWidth,
      behavior: reduced ? 'instant' : 'smooth',
    })
  }

  function handleScroll({ currentTarget }) {
    if (gone || !currentTarget.clientWidth) return
    const nearest = frames[Math.round(currentTarget.scrollLeft / currentTarget.clientWidth)]
    if (nearest && nearest.id !== frameId) onBrowse(nearest.id)
  }

  const title = useRef(null)
  const wasGone = useRef(gone)

  // La întoarcerea pe pagină sau din editor, derularea arată tot rama aleasă
  const restore = useEffectEvent(() => {
    const element = scroller.current
    element.scrollTo({ left: index * element.clientWidth, behavior: 'instant' })
  })
  useLayoutEffect(() => {
    if (gone) {
      wasGone.current = true
      return
    }
    restore()
    if (wasGone.current) title.current.focus({ preventScroll: true })
    wasGone.current = false
  }, [gone])

  const stepBy = useEffectEvent((step) => show(index + step))

  // Săgețile merg de oriunde din pagină: pe ecranul ăsta nu au altceva de făcut
  useEffect(() => {
    if (gone) return
    function handleKeyDown(event) {
      const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
      if (!step || event.altKey || event.ctrlKey || event.metaKey) return
      event.preventDefault()
      stepBy(step)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [gone])

  // Rotița obișnuită, verticală, trece și ea la rama următoare
  useEffect(() => {
    const element = scroller.current
    let last = 0
    function handleWheel(event) {
      if (event.shiftKey || event.ctrlKey || Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return
      event.preventDefault()
      if (event.timeStamp - last < WHEEL_PAUSE) return
      last = event.timeStamp
      stepBy(Math.sign(event.deltaY))
    }
    element.addEventListener('wheel', handleWheel, { passive: false })
    return () => element.removeEventListener('wheel', handleWheel)
  }, [scroller])

  return (
    <section
      className={`picker${gone ? ' picker--gone' : ''}`}
      aria-labelledby="picker-title"
      inert={gone}
    >
      <Link className="picker__back" href="/">Înapoi la site</Link>
      <div className="picker__intro">
        <h1 id="picker-title" ref={title} tabIndex={-1}>Alege rama</h1>
        <p>{hasPhoto ? 'Vezi cum arată poza ta în fiecare.' : 'Apoi îți pui poza. Rama o poți schimba oricând.'}</p>
      </div>

      <div className="picker__view">
        <ul className="picker__slides" ref={scroller} onScroll={handleScroll}>
          {frames.map(({ id, name, text, price, size }) => (
            <li key={id}>
              {/* Atingerea modelului îl alege; de la tastatură, același lucru îl face butonul de jos */}
              <div className="picker__model" onClick={() => onPick(id)} />
              <h2>{name}</h2>
              <p>{text}</p>
              <p className="picker__facts"><strong>{price}</strong> <span>{size}</span></p>
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="picker__arrow"
          aria-label="Rama dinainte"
          disabled={index === 0}
          onClick={() => show(index - 1)}
        >
          <Arrow d="M15 5l-7 7 7 7" />
        </button>
        <button
          type="button"
          className="picker__arrow picker__arrow--next"
          aria-label="Rama următoare"
          disabled={index === frames.length - 1}
          onClick={() => show(index + 1)}
        >
          <Arrow d="M9 5l7 7-7 7" />
        </button>
      </div>

      <div className="picker__pick">
        <button type="button" className="button" onClick={() => onPick(frameId)}>
          Continuă cu {frames[index].name}
        </button>
        <p className="editor__hiddenTitle" aria-live="polite">{frames[index].name}, {index + 1} din {frames.length}</p>
      </div>
    </section>
  )
}

function Arrow({ d }) {
  return (
    <svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}
