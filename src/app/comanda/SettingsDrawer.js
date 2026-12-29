'use client'

import { useRef, useSyncExternalStore } from 'react'
import { Root as DialogRoot } from '@radix-ui/react-dialog'
import { Drawer } from 'vaul'

/* Înălțimile la care se oprește: doar pașii, setările pasului, tot ecranul */
export const PEEK = '152px'
export const HALF = '340px'
const FULL = 0.92
const SNAP_POINTS = [PEEK, HALF, FULL]

// Peste atâția pixeli lipsă din ecran, tastatura e deschisă
const KEYBOARD = 120
// Partea de jos a setărilor poate rămâne în spatele tastaturii: câmpurile sunt sus
const HIDDEN_BY_KEYBOARD = 90

function subscribeViewport(onChange) {
  window.visualViewport?.addEventListener('resize', onChange)
  return () => window.visualViewport?.removeEventListener('resize', onChange)
}

const keyboardHeight = () => {
  const missing = Math.round(window.innerHeight - (window.visualViewport?.height ?? window.innerHeight))
  return missing > KEYBOARD ? missing : 0
}

export function useKeyboardLift() {
  const keyboard = useSyncExternalStore(subscribeViewport, keyboardHeight, () => 0)
  return Math.max(0, keyboard - HIDDEN_BY_KEYBOARD)
}

/*
 * Setările, pe telefon. Nu e modal, ca tabloul din spate să poată fi atins, și nu se închide.
 * Fără Drawer.Portal: la navigare pagina rămâne în memorie, ascunsă, iar un portal ar rămâne vizibil.
 */
export default function SettingsDrawer({ open, snap, onSnapChange, lift, title, header, children }) {
  const pressedAt = useRef(0)

  // O atingere pe mâner trece la oprirea următoare; după ultima, o ia de la capăt.
  // Înlocuiește varianta din Vaul, care se declanșa și la finalul unei trageri rapide cu mouse-ul.
  function handleClick(event) {
    if (Math.abs(event.clientY - pressedAt.current) > 6) return
    onSnapChange(SNAP_POINTS[(SNAP_POINTS.indexOf(snap) + 1) % SNAP_POINTS.length])
  }

  return (
    <Drawer.Root
      open={open}
      modal={false}
      dismissible={false}
      handleOnly
      noBodyStyles
      repositionInputs={false}
      snapPoints={SNAP_POINTS}
      activeSnapPoint={snap}
      setActiveSnapPoint={onSnapChange}
      snapToSequentialPoint
    >
      {/*
        * Vaul 1.1 nu dă `modal` mai departe la Radix: fără acest DialogRoot, sertarul ar bloca
        * atingerile pe tot restul paginii și l-ar ascunde de cititoarele de ecran.
        */}
      <DialogRoot open={open} modal={false}>
        <Drawer.Content
          className="editor__drawer"
          aria-describedby={undefined}
          style={{ bottom: lift, '--hidden': snap === FULL ? '8dvh' : `calc(100dvh - ${snap})` }}
          onOpenAutoFocus={(event) => event.preventDefault()}
        >
          <Drawer.Handle
            className="editor__handle"
            onPointerDownCapture={(event) => {
              pressedAt.current = event.clientY
            }}
            onClick={handleClick}
          />
          <Drawer.Title className="editor__hiddenTitle">{title}</Drawer.Title>
          <div className="editor__drawerHeader">{header}</div>
          <div className="editor__drawerBody">{children}</div>
        </Drawer.Content>
      </DialogRoot>
    </Drawer.Root>
  )
}
