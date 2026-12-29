import './landingPage.css'
import Image, { getImageProps } from 'next/image'
import Link from 'next/link'
import Header from './Header'
import { site, details } from './config'
import { frames } from './comanda/frames'

const heroAlt = 'Tablou luminos aprins, cu ramă neagră, pe o masă de lemn: portretul unui cuplu, în tonuri calde'

// Două fotografii diferite, nu două mărimi: browserul o descarcă doar pe cea potrivită ecranului
const { props: heroDesktop } = getImageProps({
  src: '/hero_img.png',
  alt: heroAlt,
  width: 1080,
  height: 1350,
  sizes: '55vw',
  loading: 'eager',
  fetchPriority: 'high',
})
const { props: heroMobile } = getImageProps({
  src: '/hero_mobil.png',
  alt: heroAlt,
  width: 1080,
  height: 2160,
  sizes: '(max-width: 520px) 100vw, 55vw',
})

const models = [
  {
    id: 'polaroid',
    name: 'Polaroid',
    size: 'tall',
    src: '/hero_img2.png',
    alt: 'Tablou în formă de polaroid, aprins, pe suport de lemn. Sub fotografie scrie „noi doi, 2026”',
    text: 'Fotografia, cu câteva cuvinte scrise dedesubt.',
  },
  {
    id: 'carte',
    name: 'Carte',
    size: 'medium',
    src: '/hero_img3.png',
    alt: 'Tablou în formă de carte deschisă: în stânga titlul „Povestea noastră” și o dată, în dreapta fotografia aprinsă',
    text: 'Un titlu și o dată în stânga, fotografia în dreapta.',
  },
  {
    id: 'inima',
    name: 'Inimă',
    size: 'short',
    src: '/hero_img4.png',
    alt: 'Tablou în formă de inimă, aprins, cu margine roșie și suport negru',
    text: 'Două chipuri apropiate, într-un contur roșu.',
  },
]

export default function Home() {
  return (
    <div className="landingPage">
      <Header />

      <main id="sus">
        <section className="landingPage__hero">
          <div className="landingPage__content">
            <h1 className="landingPage__title">Fotografia ta, transformată în lumină</h1>
            <p className="landingPage__subtitle">Realizăm la comandă tablouri luminoase personalizate: clasic, polaroid, carte sau inimă.</p>
            {/* <div className="landingPage__actions">
              <a className="button" href="#comanda">Comandă un tablou</a>
              <a className="landingPage__textLink" href="#poza">Ce poză se potrivește?</a>
            </div> */}
          </div>
          <div className="landingPage__image">
            <picture>
              <source
                media="(max-width: 960px)"
                srcSet={heroMobile.srcSet}
                sizes={heroMobile.sizes}
                width={1080}
                height={2160}
              />
              <img {...heroDesktop} alt={heroAlt} />
            </picture>
            <div className="notch">
              <Link className="landingPage__cornerCta" href="/comanda">Comandă acum</Link>
            </div>
          </div>
          <div className="landingPage__otherImages">
            <Image
              src="/hero_img2.png"
              alt="Polaroid luminos pe suport de lemn, cu fotografia unui cuplu"
              width={150}
              height={150}
              sizes="(max-width: 960px) 100vw, 45vw"
            />
            <Image
              src="/hero_img3.png"
              alt="Carte luminoasă deschisă, cu fotografia unui cuplu pe pagina din dreapta"
              width={150}
              height={150}
              sizes="(max-width: 960px) 100vw, 45vw"
            />
            <Image
              src="/hero_img4.png"
              alt="Inimă luminoasă cu margine roșie, cu fotografia unui cuplu"
              width={150}
              height={150}
              sizes="(max-width: 960px) 100vw, 45vw"
            />
          </div>
        </section>

        <div className="landingPage__paper">
          <section className="landingPage__models" id="modele">
            <h2>Alege forma</h2>
            <div className="landingPage__modelsIntro">
              <p>Tabloul clasic are o ramă neagră, simplă. Aceeași fotografie poate deveni și polaroid, carte sau inimă.</p>
              <Link className="landingPage__outlineCta" href="/comanda">Comandă un model</Link>
            </div>
            {models.map(({ id, name, size, src, alt, text }) => (
              <figure className={`landingPage__model landingPage__model--${size}`} key={name}>
                <div className="landingPage__modelImage">
                  <Image src={src} alt={alt} width={1080} height={1350} sizes="(max-width: 520px) 100vw, 40vw" />
                  <h3 className="notch notch--label">{name}</h3>
                </div>
                <figcaption>
                  {text}{' '}
                  <Link href={`/comanda?rama=${id}`} aria-label={`Încearcă rama ${name} cu poza ta`}>Încearcă cu poza ta</Link>
                </figcaption>
              </figure>
            ))}
          </section>

         

          <section className="landingPage__states" id="stins-aprins">
            <h2>Același tablou, de două ori</h2>
            <figure className="landingPage__state landingPage__state--off">
              {/* TODO: înlocuiește cu o fotografie reală a tabloului stins */}
              <div className="landingPage__frame landingPage__placeholder">
                [FOTO: tabloul stins]
                <span className="notch notch--label">Stins</span>
              </div>
              <figcaption>
                Ziua e un relief alb și discret. Poza se ghicește abia când te apropii.
              </figcaption>
            </figure>
            <figure className="landingPage__state landingPage__state--on">
              <div className="landingPage__frame">
                <div className="landingPage__crop">
                  <Image
                    src="/hero_img.png"
                    alt="Detaliu din tabloul aprins: cele două chipuri se văd clar în lumina caldă"
                    width={1080}
                    height={1350}
                    sizes="1080px"
                  />
                </div>
                <span className="notch notch--label">Aprins</span>
              </div>
              <figcaption>
                Seara, lumina trece prin relief și chipurile apar, cu umbre cu tot.
              </figcaption>
            </figure>
          </section>

          <section className="landingPage__photo" id="poza">
            <div className="landingPage__photoIntro">
              <h2>Ce poză alegi</h2>
              <p>În tablou culorile dispar și rămân lumina și umbra. De asta o poză simplă, cu chipuri clare, iese adesea mai bine decât una spectaculoasă.</p>
            </div>
            <dl className="landingPage__tips">
              <div>
                <dt>Chipuri aproape</dt>
                <dd>Una, două sau trei persoane, de la umeri în sus. Fețele mici, din depărtare, pierd detalii.</dd>
              </div>
              <div>
                <dt>Lumină pe față</dt>
                <dd>Lângă un geam sau afară, la umbră. Evită pozele făcute cu soarele în spate.</dd>
              </div>
              <div>
                <dt>Fișierul original</dt>
                <dd>Direct din galerie, nu captură de ecran. Pe WhatsApp, trimite poza ca document, ca să nu fie comprimată.</dd>
              </div>
            </dl>
          </section>

          <section className="landingPage__order" id="cum-comanzi">
            <div>
              <h2>Cum comanzi</h2>
              <ol className="landingPage__steps">
                <li>
                  <h3>Alegi rama</h3>
                  <p>Clasică, polaroid, carte sau inimă.</p>
                </li>
                <li>
                  <h3>Pui poza</h3>
                  <p>Vezi imediat, în 3D, cum arată tabloul stins și aprins.</p>
                </li>
                <li>
                  <h3>Ne trimiți comanda</h3>
                  <p>Pe WhatsApp, împreună cu poza originală.</p>
                </li>
                <li>
                  <h3>Îl facem și îl primești</h3>
                  <p>Special pentru tine. Îl pui la locul lui și îl aprinzi.</p>
                </li>
              </ol>
            </div>
            <div className="landingPage__details">
              <h3>Pe scurt</h3>
              <ul className="landingPage__prices">
                {frames.map(({ id, name, size, price }) => (
                  <li key={id}>
                    <strong>{name}</strong>
                    <span className="landingPage__price">{price}</span>
                    <span className="landingPage__size">{size}</span>
                  </li>
                ))}
              </ul>
              <h4>La toate ramele</h4>
              <dl>
                {details.map(({ label, value }) => (
                  <div key={label}>
                    <dt>{label}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          <section className="landingPage__final" id="comanda">
            <h2>Pe cine vrei să vezi când aprinzi lumina?</h2>
            <div>
              <p>Alegi rama, pui poza și vezi pe loc, în 3D, cum iese.</p>
              <Link className="button" href="/comanda">Creează tabloul</Link>
            </div>
          </section>
        </div>
      </main>

      <footer className="landingPage__footer">
        <p>{site.brand}, tablouri luminoase la comandă</p>
        <a href="#sus">Înapoi sus</a>
      </footer>
    </div>
  )
}
