'use client'

import { useSyncExternalStore } from 'react'
import Link from 'next/link'
import { site } from './config'

// După atâția pixeli butonul din colțul imaginii a ieșit din ecran și meniul are loc în centru
const SCROLL_THRESHOLD = 80

function subscribe(onChange) {
  window.addEventListener('scroll', onChange, { passive: true })
  return () => window.removeEventListener('scroll', onChange)
}

const isScrolled = () => window.scrollY > SCROLL_THRESHOLD
const isScrolledOnServer = () => false

export default function Header() {
  const scrolled = useSyncExternalStore(subscribe, isScrolled, isScrolledOnServer)

  return (
    <header className={`landingPage__header${scrolled ? ' landingPage__header--centered' : ''}`}>
      <a className="landingPage__brand" href="#sus" aria-label={`${site.brand}, sus`}>RG</a>
      <nav className="landingPage__nav" aria-label="Navigare principală">
        <a href="#modele">Modele</a>
        <a href="#poza">Ce poză alegi</a>
        <a href="#cum-comanzi">Cum comanzi</a>
      </nav>
      {/* Doar pe mobil, unde butonul din colțul imaginii nu e în primul ecran */}
      <Link className="landingPage__headerCta" href="/comanda">Comandă</Link>
    </header>
  )
}
