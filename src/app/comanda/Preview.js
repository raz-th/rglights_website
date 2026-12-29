'use client'

import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { DRAFT_SIDE, renderPhoto, renderPlaceholder } from './photo'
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
  browsing, scroller, frame, photo, crop, texts, lit, onLitChange, facing, editing, onPhotoGesture, coveredTop, coveredBottom, snapshotRef, onProgress, onReady,
}) {
  const holder = useRef(null)
  const [scene, setScene] = useState(null)
  const [failed, setFailed] = useState(false)
  const handleGesture = useEffectEvent(onPhotoGesture)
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
  const isShown = useEffectEvent((id) => id === frame.id)
  useEffect(() => {
    if (!scene || !browsing) return
    if (!photo) {
      const font = titleFontOf(holder.current)
      for (const { id, aspect } of frames) scene.setPhoto(renderPlaceholder(aspect, font), id)
      return
    }
    // Rama din mijloc are deja poza clară; celelalte o primesc după ce se termină mișcarea
    const others = frames.filter(({ id }) => !isShown(id))
    for (const { id, aspect } of others) scene.setPhoto(renderPhoto(photo.canvas, aspect, crop, DRAFT_SIDE), id)
    const timer = setTimeout(() => {
      for (const { id, aspect } of others) scene.setPhoto(renderPhoto(photo.canvas, aspect, crop), id)
    }, 900)
    return () => clearTimeout(timer)
  }, [scene, browsing, photo, crop])

  useEffect(() => {
    if (!scene || browsing) return
    if (!photo) {
      scene.setPhoto(renderPlaceholder(frame.aspect, titleFontOf(holder.current)), frame.id)
      return
    }
    // Ciornă rapidă cât timp se mișcă poza, apoi varianta clară
    scene.setPhoto(renderPhoto(photo.canvas, frame.aspect, crop, DRAFT_SIDE))
    const timer = setTimeout(() => scene.setPhoto(renderPhoto(photo.canvas, frame.aspect, crop)), 140)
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
