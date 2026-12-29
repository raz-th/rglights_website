/*
 * Ramele din editor. `aspect` e lățimea / înălțimea zonei în care intră fotografia,
 * iar `backdrop` e fundalul din fotografiile de produs.
 */
export const frames = [
  {
    id: 'clasic',
    name: 'Clasic',
    text: 'Ramă neagră, simplă.',
    aspect: 0.54,
    backdrop: '#4A3221',
    fields: [],
  },
  {
    id: 'polaroid',
    name: 'Polaroid',
    text: 'Câteva cuvinte sub poză.',
    aspect: 1,
    backdrop: '#2F4A45',
    fields: [{ id: 'mesaj', label: 'Textul de sub poză', example: 'noi doi, 2026', max: 22 }],
  },
  {
    id: 'carte',
    name: 'Carte',
    text: 'Titlu și dată lângă poză.',
    aspect: 0.61,
    backdrop: '#7A5530',
    fields: [
      { id: 'titlu', label: 'Titlul', example: 'Povestea noastră', max: 32 },
      { id: 'data', label: 'Data', example: '14.02.2026', max: 14 },
    ],
  },
  {
    id: 'inima',
    name: 'Inimă',
    text: 'Cu margine roșie.',
    aspect: 1.17,
    backdrop: '#8A5848',
    fields: [],
  },
]

export const findFrame = (id) => frames.find((frame) => frame.id === id)

/* Închide o culoare hex: 1 = neschimbată, 0 = negru */
export function shade(hex, amount) {
  const channels = [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * amount))
  return `rgb(${channels.join(' ')})`
}
