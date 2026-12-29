import { Suspense } from 'react'
import { Libre_Bodoni } from 'next/font/google'
import '../landingPage.css'
import './comanda.css'
import Editor from './Editor'
import Loader from './Loader'
import { site } from '../config'

// Litera cursivă de pe polaroid și de pe carte, apropiată de cea din fotografiile de produs
const productFont = Libre_Bodoni({
  variable: '--font-product',
  subsets: ['latin', 'latin-ext'],
  style: 'italic',
})

export const metadata = {
  title: `Creează-ți tabloul | ${site.brand}`,
  description: 'Alegi rama, pui poza și vezi pe loc, în 3D, cum arată tabloul tău stins și aprins.',
}

export default function OrderPage() {
  return (
    <main className={`landingPage editor ${productFont.variable}`}>
      <Suspense fallback={<Loader />}>
        <Editor />
      </Suspense>
    </main>
  )
}
