'use client'

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import FramePicker from './FramePicker'
import Loader from './Loader'
import Preview from './Preview'
import { findFrame } from './frames'
import SettingsDrawer, { PEEK, HALF, useKeyboardLift } from './SettingsDrawer'
import { MAX_ZOOM, coverSize, loadPhoto } from './photo'
import { site, details, powerOptions } from '../config'

const CENTERED = { zoom: 1, x: 0, y: 0 }
// Sub atâția pixeli pe latura scurtă, chipurile pot ieși neclare
const SMALL_PHOTO = 800

const stepNames = { rama: 'Rama', poza: 'Poza', text: 'Textul', comanda: 'Comanda' }

// Telefon sau tabletă în picioare: tabloul pe tot ecranul, setările în sertar. Aceeași regulă e în comanda.css.
const COMPACT = '(max-width: 600px), (max-width: 860px) and (orientation: portrait)'

function subscribeCompact(onChange) {
  const query = window.matchMedia(COMPACT)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

/*
 * Două degete măresc poza, nu pagina. `touch-action` din CSS nu ajunge pe Safari, așa că gestul
 * e oprit și aici. Evenimentele de tip pointer, după care se mută poza, vin în continuare.
 */
function usePageZoomLock() {
  useEffect(() => {
    const block = (event) => {
      if (event.cancelable) event.preventDefault()
    }
    const blockPinch = (event) => {
      if (event.touches.length > 1) block(event)
    }
    // ciupitul pe touchpad vine ca rotiță cu Ctrl
    const blockWheel = (event) => {
      if (event.ctrlKey) block(event)
    }
    const listeners = [
      ['touchstart', blockPinch],
      ['touchmove', blockPinch],
      ['gesturestart', block],
      ['gesturechange', block],
      ['wheel', blockWheel],
    ]
    // capture: ajunge aici înaintea oricărui element care ar opri propagarea
    const options = { passive: false, capture: true }
    for (const [name, listener] of listeners) document.addEventListener(name, listener, options)
    return () => {
      for (const [name, listener] of listeners) document.removeEventListener(name, listener, options)
    }
  }, [])
}

export default function Editor() {
  usePageZoomLock()
  const compact = useSyncExternalStore(subscribeCompact, () => window.matchMedia(COMPACT).matches, () => false)
  const [snap, setSnap] = useState(HALF)
  const lift = useKeyboardLift()
  const requested = useSearchParams().get('rama')
  const [lastRequested, setLastRequested] = useState(requested)
  const [frameId, setFrameId] = useState(findFrame(requested)?.id ?? 'clasic')
  // Cine vine de pe un link cu rama aleasă intră direct în editor
  const [picked, setPicked] = useState(Boolean(findFrame(requested)))
  const [step, setStep] = useState('poza')
  const [photo, setPhoto] = useState(null)
  const [photoError, setPhotoError] = useState('')
  const [loading, setLoading] = useState(false)
  const [crop, setCrop] = useState(CENTERED)
  const [values, setValues] = useState({})
  const [power, setPower] = useState('')
  const [lit, setLit] = useState(true)
  const [progress, setProgress] = useState(0)
  const [ready, setReady] = useState(false)
  const snapshotRef = useRef(null)
  const scroller = useRef(null)
  const heading = useRef(null)
  const moved = useRef(false)

  // Pagina rămâne în memorie la navigare: un link nou cu altă ramă trebuie să aibă efect
  if (requested !== lastRequested) {
    setLastRequested(requested)
    if (findFrame(requested)) {
      setFrameId(requested)
      setPicked(true)
      setStep('poza')
    }
  }

  const frame = findFrame(frameId)
  const steps = ['rama', 'poza', ...(frame.fields.length ? ['text'] : []), 'comanda']
  const index = steps.indexOf(step)
  const beforeText = step === 'poza'

  // Până la pasul cu textul, rama arată un exemplu; de acolo, exact ce ai scris
  const texts = useMemo(
    () => Object.fromEntries(
      frame.fields.map(({ id, example }) => [id, values[id] ?? (beforeText ? example : '')])
    ),
    [frame, values, beforeText]
  )

  useEffect(() => {
    if (moved.current) {
      heading.current?.focus({ preventScroll: true })
      heading.current?.scrollIntoView({ block: 'nearest' })
    }
    moved.current = false
  }, [step])

  function goTo(next) {
    // Rama se alege în carusel, nu în panou
    if (next === 'rama') {
      setPicked(false)
      setStep('poza')
      return
    }
    moved.current = true
    setStep(next)
    // Cu poza aleasă, sertarul se dă la o parte ca s-o poți potrivi cu degetele
    setSnap(next === 'poza' && photo ? PEEK : HALF)
  }

  function pickFrame(id) {
    setFrameId(id)
    setPicked(true)
    goTo('poza')
  }

  async function choosePhoto(file) {
    if (!file) return
    setPhotoError('')
    setLoading(true)
    try {
      setPhoto(await loadPhoto(file))
      setCrop(CENTERED)
      setSnap(PEEK)
    } catch {
      setPhotoError('Nu am putut deschide fișierul. Încearcă o poză JPG, PNG sau WebP.')
    } finally {
      setLoading(false)
    }
  }

  const canOpen = (name) => name !== 'comanda' || Boolean(photo)
  const next = steps[index + 1]

  const editing = picked && step === 'poza' && Boolean(photo)
  // Sertarul deschis de tot acoperă oricum tabloul: îl păstrăm așezat ca la jumătate
  const drawerHeight = parseInt(snap === PEEK ? PEEK : HALF, 10)

  const stepList = (
    <nav aria-label="Pașii comenzii">
      <ol className="editor__steps">
        {steps.map((name, i) => (
          <li key={name}>
            <button
              type="button"
              aria-current={name === step ? 'step' : undefined}
              disabled={!canOpen(name)}
              onClick={() => goTo(name)}
            >
              <span aria-hidden="true">{i + 1}</span> {stepNames[name]}
            </button>
          </li>
        ))}
      </ol>
    </nav>
  )

  const nextButton = next && (
    <div className="editor__next">
      <button className="button" type="button" disabled={!canOpen(next)} onClick={() => goTo(next)}>
        {!canOpen(next) && 'Adaugă întâi o poză'}
        {canOpen(next) && next === 'text' && 'Continuă cu textul'}
        {canOpen(next) && next === 'comanda' && 'Vezi comanda'}
      </button>
    </div>
  )

  const stepContent = (
    <div className="editor__step">
      {step === 'poza' && (
        <>
          <h2 ref={heading} tabIndex={-1}>Pune poza</h2>
          <PhotoPicker photo={photo} loading={loading} error={photoError} onChoose={choosePhoto} />
          {photo && (
            <CropControls photo={photo.canvas} aspect={frame.aspect} crop={crop} onChange={setCrop} />
          )}
          {photo && photo.smallest < SMALL_PHOTO && (
            <p className="editor__hint">Poza are rezoluție mică, iar chipurile pot ieși neclare. Dacă ai originalul în galerie, folosește-l pe acela.</p>
          )}
          {!photo && <p className="editor__hint">Merg cel mai bine chipurile apropiate, cu lumină pe față. Poza rămâne în browserul tău până ne-o trimiți.</p>}
        </>
      )}

      {step === 'text' && (
        <>
          <h2 ref={heading} tabIndex={-1}>Scrie textul</h2>
          {frame.fields.map(({ id, label, example, max }) => (
            <label key={id} className="editor__field">
              <span>{label}</span>
              <input
                type="text"
                maxLength={max}
                placeholder={`de exemplu: ${example}`}
                value={values[id] ?? ''}
                onChange={(event) => setValues({ ...values, [id]: event.target.value })}
              />
            </label>
          ))}
          <p className="editor__hint">Poți lăsa gol, dacă nu vrei text.</p>
        </>
      )}

      {step === 'comanda' && photo && (
        <OrderStep
          heading={heading}
          frame={frame}
          photo={photo}
          texts={texts}
          power={power}
          onPowerChange={setPower}
          snapshotRef={snapshotRef}
        />
      )}
    </div>
  )

  return (
    <>
      <Loader progress={progress} ready={ready} />
      {/* Sub ecranul de încărcare nu se poate ajunge cu tastatura */}
      <div className="editor__content" inert={!ready}>
        <FramePicker
          scroller={scroller}
          frameId={frameId}
          gone={picked}
          hasPhoto={Boolean(photo)}
          onBrowse={setFrameId}
          onPick={pickFrame}
        />

        <Preview
          browsing={!picked}
          scroller={scroller}
          frame={frame}
          photo={photo}
          crop={crop}
          texts={texts}
          lit={lit}
          onLitChange={setLit}
          facing={picked ? step : null}
          editing={editing}
          onCropChange={setCrop}
          coveredTop={compact ? 64 : 0}
          coveredBottom={compact ? drawerHeight + lift : 0}
          snapshotRef={snapshotRef}
          onProgress={setProgress}
          onReady={setReady}
        />

        {compact && (
          <>
            {picked && <Link className="editor__back" href="/">Înapoi la site</Link>}
            <SettingsDrawer
              open={picked}
              snap={snap}
              onSnapChange={setSnap}
              lift={lift}
              title="Creează-ți tabloul"
              header={<>{stepList}{nextButton}</>}
            >
              {stepContent}
            </SettingsDrawer>
          </>
        )}

        {picked && !compact && (
          <div className="editor__panel">
            <div className="editor__top">
              <Link className="landingPage__brand" href="/" aria-label={`${site.brand}, pagina principală`}>RG</Link>
              <Link className="landingPage__textLink" href="/">Înapoi la site</Link>
            </div>
            <h1 className="editor__title">Creează-ți tabloul</h1>
            {stepList}
            {stepContent}
            {nextButton}
          </div>
        )}
      </div>
    </>
  )
}

function PhotoPicker({ photo, loading, error, onChoose }) {
  const [over, setOver] = useState(false)

  return (
    <>
      <label
        className={`editor__drop${over ? ' editor__drop--over' : ''}`}
        onDragOver={(event) => {
          event.preventDefault()
          setOver(true)
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault()
          setOver(false)
          onChoose(event.dataTransfer.files[0])
        }}
      >
        <input
          type="file"
          accept="image/*"
          onChange={(event) => {
            onChoose(event.target.files[0])
            // altfel aceeași poză nu mai poate fi aleasă a doua oară
            event.target.value = ''
          }}
        />
        <strong>{loading ? 'Se deschide poza…' : photo ? 'Schimbă poza' : 'Alege o poză'}</strong>
        <span>{photo ? photo.name : 'sau trage-o aici'}</span>
      </label>
      {error && <p className="editor__error" role="alert">{error}</p>}
    </>
  )
}

function CropControls({ photo, aspect, crop, onChange }) {
  // Pe o axă fără surplus de imagine, mutarea nu ar avea efect
  const size = coverSize(photo, aspect, crop.zoom)
  const slider = (name, label, min, max, enabled = true) => (
    <label className="editor__slider">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step="0.01"
        value={crop[name]}
        disabled={!enabled}
        onChange={(event) => onChange({ ...crop, [name]: Number(event.target.value) })}
      />
    </label>
  )

  return (
    <fieldset className="editor__crop">
      <legend>Încadrare</legend>
      {slider('zoom', 'Mărire', 1, MAX_ZOOM)}
      {slider('x', 'Stânga, dreapta', -1, 1, size.x > 1.005)}
      {slider('y', 'Sus, jos', -1, 1, size.y > 1.005)}
      <button type="button" className="editor__reset" onClick={() => onChange(CENTERED)}>Recentrează</button>
    </fieldset>
  )
}

function OrderStep({ heading, frame, photo, texts, power, onPowerChange, snapshotRef }) {
  const [powerError, setPowerError] = useState(false)
  const powerField = useRef(null)
  const [saveError, setSaveError] = useState(false)
  const rows = [
    { label: 'Rama', value: frame.name },
    { label: 'Dimensiuni', value: frame.size },
    ...frame.fields.map(({ id, label }) => ({ label, value: texts[id].trim() || 'fără text' })),
  ]
  const message = [
    'Bună! Vreau să comand un tablou luminos.',
    ...rows.map(({ label, value }) => `${label}: ${value}`),
    `Alimentare: ${power}`,
    `Preț: ${frame.price}`,
    'Trimit aici previzualizarea și poza originală.',
  ].join('\n')

  function checkPower(event) {
    if (power) return
    event.preventDefault()
    setPowerError(true)
    powerField.current.querySelector('input').focus()
  }

  async function savePreview() {
    const blob = await snapshotRef.current?.()
    setSaveError(!blob)
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `tablou-${frame.id}.png`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return (
    <>
      <h2 ref={heading} tabIndex={-1}>Comanda ta</h2>
      <dl className="editor__summary">
        {[...rows, { label: 'Poza', value: photo.name }].map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
        <div className="editor__price">
          <dt>Preț</dt>
          <dd>{frame.price}</dd>
        </div>
      </dl>
      <fieldset className="editor__power" ref={powerField} aria-describedby={powerError ? 'alimentare-lipsa' : undefined}>
        <legend>Cum vrei să fie alimentat?</legend>
        {powerOptions.map((option) => (
          <label key={option}>
            <input
              type="radio"
              name="alimentare"
              value={option}
              checked={power === option}
              onChange={() => {
                onPowerChange(option)
                setPowerError(false)
              }}
            />
            {option}
          </label>
        ))}
        {powerError && <p className="editor__error" id="alimentare-lipsa" role="alert">Alege întâi alimentarea.</p>}
      </fieldset>
      <p>Salvează previzualizarea, apoi trimite-o pe WhatsApp împreună cu poza originală. Așa știm exact cum o vrei încadrată.</p>
      <div className="editor__send">
        <button className="landingPage__outlineCta" type="button" onClick={savePreview}>Salvează previzualizarea</button>
        {site.whatsapp ? (
          <a
            className="button"
            href={`https://wa.me/${site.whatsapp}?text=${encodeURIComponent(message)}`}
            target="_blank"
            rel="noopener noreferrer"
            onClick={checkPower}
          >
            Trimite comanda pe WhatsApp
          </a>
        ) : (
          <>
            {/* TODO: completează site.whatsapp în config.js */}
            <button className="button" type="button" disabled aria-describedby="whatsapp-lipsa">
              Trimite comanda pe WhatsApp
            </button>
            <p className="editor__hint" id="whatsapp-lipsa">În curând: [NUMĂR WHATSAPP]</p>
          </>
        )}
      </div>
      {saveError && <p className="editor__error" role="alert">Previzualizarea nu e disponibilă. Trimite-ne doar poza și alegem împreună încadrarea.</p>}
      <h3 className="editor__detailsTitle">Bine de știut</h3>
      <dl className="editor__summary">
        {details.filter(({ atOrder }) => !atOrder).map(({ label, value }) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}
