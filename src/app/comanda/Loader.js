import Link from 'next/link'

/*
 * Ecranul de încărcare: un tablou care se luminează pe măsură ce sosesc modelele.
 * `progress` merge de la 0 la 1; la `ready` ecranul se stinge peste scena deja desenată.
 */
export default function Loader({ progress = 0, ready = false }) {
  return (
    <div className={`loader${ready ? ' loader--ready' : ''}`} style={{ '--progress': progress }} inert={ready}>
      <Link className="picker__back" href="/">Înapoi la site</Link>
      <div className="loader__frame" aria-hidden="true"><span>RG</span></div>
      <p id="loader-text">Se aprinde tabloul…</p>
      <div
        className="loader__bar"
        role="progressbar"
        aria-labelledby="loader-text"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress * 100)}
      />
    </div>
  )
}
