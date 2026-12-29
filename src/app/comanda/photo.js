/* Pregătirea fotografiei: încadrare și cele două înfățișări ale tabloului, aprins și stins. */

const LONG_SIDE = 900
export const DRAFT_SIDE = 420
const WHOLE_SIDE = 1280
export const MAX_ZOOM = 3
const MAX_SOURCE = 2400

export async function loadPhoto(file) {
  const bitmap = await createImageBitmap(file)
  const ratio = Math.min(1, MAX_SOURCE / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * ratio))
  canvas.height = Math.max(1, Math.round(bitmap.height * ratio))
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const smallest = Math.min(bitmap.width, bitmap.height)
  bitmap.close()
  return { canvas, name: file.name, smallest }
}

function sizeFor(aspect, side = LONG_SIDE) {
  return aspect >= 1 ? [side, Math.round(side / aspect)] : [Math.round(side * aspect), side]
}

/* De câte ori e poza mai mare decât rama, pe fiecare axă, la mărirea dată */
export function coverSize(photo, aspect, zoom) {
  const ratio = photo.width / photo.height
  return {
    x: Math.max(1, ratio / aspect) * zoom,
    y: Math.max(1, aspect / ratio) * zoom,
  }
}

/*
 * Aplică un gest: punctul din poză aflat sub `from` ajunge sub `to`, mărit de `scale` ori.
 * Coordonatele sunt fracțiuni din ramă, cu 0,0 în stânga sus.
 */
export function adjustCrop(photo, aspect, crop, { from, to, scale }) {
  const zoom = Math.min(MAX_ZOOM, Math.max(1, crop.zoom * scale))
  const before = coverSize(photo, aspect, crop.zoom)
  const after = coverSize(photo, aspect, zoom)
  const next = { zoom }
  for (const axis of ['x', 'y']) {
    const offset = ((1 - before[axis]) * (1 + crop[axis])) / 2
    const point = (from[axis] - offset) / before[axis]
    const room = after[axis] - 1
    const moved = Math.min(0, Math.max(-room, to[axis] - point * after[axis]))
    next[axis] = room > 0.005 ? (-2 * moved) / room - 1 : 0
  }
  return next
}

function makeCanvas(width, height) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

/* crop: zoom 1..3, x și y între -1 și 1 (0 = centrat) */
function drawCropped(photo, aspect, crop, side) {
  const [width, height] = sizeFor(aspect, side)
  const canvas = makeCanvas(width, height)
  const context = canvas.getContext('2d', { willReadFrequently: true })
  const scale = Math.max(width / photo.width, height / photo.height) * crop.zoom
  const w = photo.width * scale
  const h = photo.height * scale
  // fundal alb: zonele transparente dintr-un PNG ar ieși altfel negre
  context.fillStyle = '#fff'
  context.fillRect(0, 0, width, height)
  context.drawImage(photo, ((width - w) * (1 + crop.x)) / 2, ((height - h) * (1 + crop.y)) / 2, w, h)
  return canvas
}

// De la umbră la lumină, ca în fotografiile cu tabloul aprins
const WARM = [
  [0, 46, 27, 9],
  [0.3, 112, 74, 34],
  [0.6, 196, 150, 96],
  [0.85, 243, 217, 176],
  [1, 255, 246, 226],
]

const warmTable = (() => {
  const table = new Uint8Array(256 * 3)
  for (let i = 0; i < 256; i++) {
    const t = i / 255
    let k = 1
    while (WARM[k][0] < t) k++
    const [a, b] = [WARM[k - 1], WARM[k]]
    const f = (t - a[0]) / (b[0] - a[0])
    for (let c = 0; c < 3; c++) table[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * f
  }
  return table
})()

function luminance(data, wanted) {
  const count = data.length / 4
  const gray = new Float32Array(count)
  const histogram = new Uint32Array(256)
  for (let i = 0; i < count; i++) {
    const value = data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114
    gray[i] = value
    histogram[Math.min(255, Math.round(value))]++
  }
  // Întinde contrastul, ignorând 1% din fiecare capăt
  const cut = count * 0.01
  let low = 0
  let high = 255
  for (let sum = histogram[0]; sum < cut && low < 254; sum += histogram[++low]);
  for (let sum = histogram[255]; sum < cut && high > low + 1; sum += histogram[--high]);
  const levels = wanted ?? { low, range: Math.max(40, high - low) }
  for (let i = 0; i < count; i++) gray[i] = Math.min(255, Math.max(0, ((gray[i] - levels.low) / levels.range) * 255))
  return { gray, levels }
}

/* Din canvasul cu poza face cele două înfățișări. `grain` e distanța, în pixeli, la care se citește relieful. */
function develop(lit, grain, wanted) {
  const { width, height } = lit
  const context = lit.getContext('2d')
  const litPixels = context.getImageData(0, 0, width, height)
  const unlit = makeCanvas(width, height)
  const unlitContext = unlit.getContext('2d')
  const unlitPixels = unlitContext.createImageData(width, height)
  const { gray, levels } = luminance(litPixels.data, wanted)

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      const tone = Math.round(gray[i]) * 3
      const p = i * 4
      litPixels.data[p] = warmTable[tone]
      litPixels.data[p + 1] = warmTable[tone + 1]
      litPixels.data[p + 2] = warmTable[tone + 2]
      // Stins: relief alb, luminat dintr-o parte, cu o urmă din tonurile pozei
      const next = Math.min(height - 1, y + grain) * width + Math.min(width - 1, x + grain)
      const relief = Math.max(-38, Math.min(20, (gray[i] - gray[next]) * 0.45))
      const white = 222 + relief + (gray[i] - 128) * 0.07
      unlitPixels.data[p] = white
      unlitPixels.data[p + 1] = white - 3
      unlitPixels.data[p + 2] = white - 8
      unlitPixels.data[p + 3] = 255
    }
  }
  context.putImageData(litPixels, 0, 0)
  unlitContext.putImageData(unlitPixels, 0, 0)
  return { lit, unlit, levels }
}

/* Poza încadrată, la calitatea finală. `levels` spune cum i-a fost întins contrastul. */
export function renderPhoto(photo, aspect, crop, side) {
  return develop(drawCropped(photo, aspect, crop, side), 2)
}

/*
 * Poza întreagă, pentru cât timp e mutată: se prelucrează o dată, apoi placa video doar o deplasează.
 * Primește contrastul variantei încadrate, ca trecerea de la una la alta să nu se vadă.
 */
export function renderWhole(photo, levels) {
  const scale = Math.min(1, WHOLE_SIDE / Math.max(photo.width, photo.height))
  const canvas = makeCanvas(Math.max(1, Math.round(photo.width * scale)), Math.max(1, Math.round(photo.height * scale)))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(photo, 0, 0, canvas.width, canvas.height)
  return develop(canvas, 2, levels)
}

/* Ce parte din poza întreagă se vede în ramă, în coordonate de textură (v crește în sus) */
export function cropView(photo, aspect, crop) {
  const cover = coverSize(photo, aspect, crop.zoom)
  const left = ((1 - cover.x) * (1 + crop.x)) / 2
  const top = ((1 - cover.y) * (1 + crop.y)) / 2
  return {
    repeat: [1 / cover.x, 1 / cover.y],
    offset: [-left / cover.x, 1 - (1 - top) / cover.y],
  }
}

/* Cât timp nu există o poză, rama arată unde va sta */
export function renderPlaceholder(aspect, font) {
  const [width, height] = sizeFor(aspect)
  const draw = (background, ink) => {
    const canvas = makeCanvas(width, height)
    const context = canvas.getContext('2d')
    context.fillStyle = background(context)
    context.fillRect(0, 0, width, height)
    context.fillStyle = ink
    context.font = `500 ${Math.round(Math.min(width, height) * 0.13)}px ${font}`
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.fillText('Poza ta', width / 2, height * 0.46)
    return canvas
  }
  return {
    lit: draw((context) => {
      const glow = context.createRadialGradient(width / 2, height * 0.45, 0, width / 2, height * 0.45, LONG_SIDE * 0.7)
      glow.addColorStop(0, '#FFF0D2')
      glow.addColorStop(1, '#C48F55')
      return glow
    }, '#6B431C'),
    unlit: draw(() => '#DEDBD6', '#A8A197'),
  }
}
