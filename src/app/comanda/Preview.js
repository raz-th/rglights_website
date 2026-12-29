'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { DRAFT_SIDE, adjustCrop, cropView, renderPhoto, renderPlaceholder, renderWhole } from './photo'
import { frames, shade } from './frames'

// Pe net foarte lent, tabloul apare după atâta timp și fără încăpere; ea vine când e gata
const ROOM_WAIT = 8000
// Codul și ramele sunt prima parte din încărcare, modelele din încăpere restul
const SCENE_SHARE = 0.4

/*
 * Tabloul în 3D. Ține scena la zi cu alegerile din editor.
 * Cât timp `browsing`, arată toate ramele în șir, după derularea din `scroller` (vezi FramePicker).
 * `covered` spune câți pixeli sunt acoperiți sus și jos, iar `editing` dacă degetele mută poza.
 */
export default function Preview({
  browsing, scroller, frame, photo, crop, texts, lit, onLitChange, facing, editing, onCropChange, coveredTop, coveredBottom, snapshotRef, onProgress, onReady,
}) {
  const holder = useRef(null)
  const [scene, setScene] = useState(null)
  const [failed, setFailed] = useState(false)
  // Ce poză și ce încadrare are deja fiecare ramă, ca să nu fie prelucrate degeaba a doua oară
  const drawn = useRef(new Map())

  /*
   * Mutarea pozei merge direct în scenă, fără React: `live` e încadrarea de sub deget,
   * iar editorul o află când degetul se oprește.
   */
  const live = useRef(crop)
  const commit = useRef(0)
  const handleGesture = useEffectEvent((gesture) => {
    live.current = adjustCrop(photo.canvas, frame.aspect, live.current, gesture)
    drawn.current.delete(frame.id)
    const shown = scene?.movePhoto(cropView(photo.canvas, frame.aspect, live.current))
    clearTimeout(commit.current)
    const send = () => {
      commit.current = 0
      onCropChange(live.current)
    }
    // fără poza întreagă pregătită, mișcarea trece prin editor, ca la cursoare
    if (shown) commit.current = setTimeout(send, 120)
    else send()
  })
  useEffect(() => {
    if (!commit.current) live.current = crop
  }, [crop])
  useEffect(() => () => {
    clearTimeout(commit.current)
    commit.current = 0
  }, [])

  const isDrawn = (id) => {
    const last = drawn.current.get(id)
    return last?.scene === scene && last.photo === photo && last.crop === crop
  }
  const draw = ({ id, aspect }) => {
    const result = renderPhoto(photo.canvas, aspect, crop)
    scene.setPhoto(result, id)
    drawn.current.set(id, { scene, photo, crop, levels: result.levels })
  }
  const drawPlaceholder = ({ id, aspect }) => {
    if (isDrawn(id)) return
    scene.setPhoto(renderPlaceholder(aspect, titleFontOf(holder.current)), id)
    drawn.current.set(id, { scene, photo, crop })
  }

  // Fundalul pozei salvate: simplu, ca marginile ramei să se vadă clar
  const backdrop = shade(frame.backdrop, lit ? 0.6 : 1)

  useEffect(() => {
    const element = holder.current
    const canvas = document.createElement('canvas')
    let created = null
    let observer = null
    let cancelled = false

    async function start() {
      const font = getComputedStyle(element).getPropertyValue('--font-product').trim() || 'serif'
      const [{ createScene }] = await Promise.all([
        import('./scene'),
        // Textul de pe tablou e desenat pe canvas, deci fontul trebuie să fie deja încărcat
        document.fonts.load(`italic 600 40px ${font}`, 'Aăș').catch(() => {}),
      ])
      if (cancelled) return
      element.append(canvas)
      created = createScene(canvas, {
        font,
        reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        onPhotoGesture: (gesture) => handleGesture(gesture),
      })
      created.resize(element.clientWidth, element.clientHeight)
      observer = new ResizeObserver(() => created.resize(element.clientWidth, element.clientHeight))
      observer.observe(element)
      let progress = SCENE_SHARE
      onProgress(progress)
      const room = created.loadRoom((share) => {
        progress += share * (1 - SCENE_SHARE)
        onProgress(progress)
      })
      await Promise.race([room, new Promise((resolve) => setTimeout(resolve, ROOM_WAIT))])
      if (!cancelled) setScene(created)
    }

    start().catch((error) => {
      console.error(error)
      canvas.remove()
      if (cancelled) return
      setFailed(true)
      onReady(true)
    })

    return () => {
      cancelled = true
      observer?.disconnect()
      created?.dispose()
      canvas.remove()
      setScene(null)
      // la întoarcerea pe pagină, scena se construiește din nou
      onProgress(0)
      onReady(false)
    }
  }, [onProgress, onReady])

  // Ecranul de încărcare pleacă abia după primul cadru complet, ca să nu se vadă cum apar piesele
  useEffect(() => {
    if (!scene) return
    let request = requestAnimationFrame(() => {
      request = requestAnimationFrame(() => onReady(true))
    })
    return () => cancelAnimationFrame(request)
  }, [scene, onReady])

  useEffect(() => {
    scene?.setFrame(frame.id)
  }, [scene, frame.id])

  useEffect(() => {
    if (!scene || !browsing) return
    const list = scroller.current
    const stageElement = holder.current
    const space = list.querySelector('.picker__model')

    // La plecarea de pe pagină elementele rămân ascunse, cu lățimea 0
    const follow = () => {
      if (list.clientWidth) scene.browse(list.scrollLeft / list.clientWidth)
    }
    // Modelele se așază exact în locul lăsat liber de texte
    const fit = () => {
      if (!list.clientWidth) return
      const stage = stageElement.getBoundingClientRect()
      const box = space.getBoundingClientRect()
      scene.setInset({ top: box.top - stage.top, bottom: stage.bottom - box.bottom })
      follow()
    }
    const observer = new ResizeObserver(fit)
    observer.observe(space)
    observer.observe(stageElement)
    list.addEventListener('scroll', follow, { passive: true })
    fit()
    return () => {
      observer.disconnect()
      list.removeEventListener('scroll', follow)
      scene.stopBrowsing()
    }
  }, [scene, browsing, scroller])

  // La răsfoire, poza (sau locul ei) apare pe toate ramele
  const showOnAll = useEffectEvent(() => {
    if (!photo) {
      frames.forEach(drawPlaceholder)
      return []
    }
    const missing = frames.filter(({ id }) => !isDrawn(id))
    for (const { id, aspect } of missing) scene.setPhoto(renderPhoto(photo.canvas, aspect, crop, DRAFT_SIDE), id)
    // varianta clară vine după ce se termină mișcarea, câte o ramă pe rând
    return missing.map((item, i) => setTimeout(() => draw(item), 900 + i * 200))
  })
  useEffect(() => {
    if (!scene || !browsing) return
    const timers = showOnAll()
    return () => timers.forEach(clearTimeout)
  }, [scene, browsing, photo, crop])

  const wholeOf = useRef(null)
  const prepareWhole = useEffectEvent((levels) => {
    const last = wholeOf.current
    const same = last?.scene === scene && last.photo === photo &&
      Math.abs(last.levels.low - levels.low) < 4 && Math.abs(last.levels.range - levels.range) < 4
    if (same) return
    scene.setWhole(renderWhole(photo.canvas, levels))
    wholeOf.current = { scene, photo, levels }
  })
  const showCrop = useEffectEvent(() => {
    if (!photo) {
      drawPlaceholder(frame)
      return
    }
    if (!isDrawn(frame.id)) {
      const moved = wholeOf.current?.scene === scene && wholeOf.current.photo === photo &&
        scene.movePhoto(cropView(photo.canvas, frame.aspect, live.current))
      if (!moved) scene.setPhoto(renderPhoto(photo.canvas, frame.aspect, crop, DRAFT_SIDE), frame.id)
    }
    return setTimeout(() => {
      // degetul s-a mișcat între timp: varianta clară se face după ce se oprește
      if (commit.current) return
      if (!isDrawn(frame.id)) draw(frame)
      prepareWhole(drawn.current.get(frame.id).levels)
    }, 180)
  })
  useEffect(() => {
    if (!scene || browsing) return
    const timer = showCrop()
    return () => clearTimeout(timer)
  }, [scene, browsing, photo, frame, crop])

  useEffect(() => {
    scene?.setTexts(texts)
  }, [scene, texts])

  useEffect(() => {
    scene?.setLit(lit)
  }, [scene, lit])

  // La fiecare pas după alegerea ramei, tabloul se întoarce cu fața
  useEffect(() => {
    // aproape din față când se editează poza, ca ea să urmeze exact degetul
    if (facing) scene?.face(editing ? -0.1 : undefined)
  }, [scene, facing, editing])

  useEffect(() => {
    scene?.setEditing(editing)
  }, [scene, editing])

  useEffect(() => {
    if (!browsing) scene?.setInset({ top: coveredTop, bottom: coveredBottom })
  }, [scene, browsing, coveredTop, coveredBottom])

  useEffect(() => {
    snapshotRef.current = scene ? () => scene.snapshot(backdrop) : null
  }, [scene, backdrop, snapshotRef])

  return (
    <section
      className={`editor__stage${editing ? ' editor__stage--editing' : ''}${browsing ? ' editor__stage--browsing' : ''}`}
      style={{ '--covered': `${coveredBottom}px` }}
      aria-label="Previzualizare"
      inert={browsing}
    >
      <div
        className="editor__canvas"
        ref={holder}
        role="img"
        aria-label={`Model 3D: rama ${frame.name}, ${photo ? 'cu poza ta' : 'fără poză încă'}, ${lit ? 'aprins' : 'stins'}`}
      />
      {failed && (
        <p className="editor__stageNote" role="alert">
          Browserul nu poate afișa modelul 3D. Poți continua comanda și fără el.
        </p>
      )}

      <div className="notch">
        <div className="editor__light" role="group" aria-label="Lumina tabloului">
          <button type="button" aria-pressed={!lit} onClick={() => onLitChange(false)}>Stins</button>
          <button type="button" aria-pressed={lit} onClick={() => onLitChange(true)}>Aprins</button>
        </div>
      </div>

      {scene && (
        <div className="editor__turn">
          <button type="button" aria-label="Rotește spre stânga" onClick={() => scene.turn(-0.45)}>
            <Chevron d="M15 5l-7 7 7 7" />
          </button>
          <button type="button" aria-label="Rotește spre dreapta" onClick={() => scene.turn(0.45)}>
            <Chevron d="M9 5l7 7-7 7" />
          </button>
          {editing ? (
            <>
              <span className="editor__forTouch">Mută poza cu degetul, mărește-o cu două</span>
              <span className="editor__forMouse">Trage de poză ca s-o muți, rotița o mărește</span>
            </>
          ) : (
            <span className="editor__forMouse">Trage de tablou ca să-l rotești</span>
          )}
        </div>
      )}
    </section>
  )
}

const titleFontOf = (element) => getComputedStyle(element).getPropertyValue('--font-title').trim() || 'serif'

function Chevron({ d }) {
  return (
    <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
      <path d={d} />
    </svg>
  )
}
