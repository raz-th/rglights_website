import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { frames } from './frames'
import { KEY_POSITION, createRoom, lightLevels } from './room'

/*
 * Scena 3D din editor. Nu știe nimic de React: primește rama, poza, textele și starea
 * aprins/stins, și desenează doar când se schimbă ceva.
 */

const START_ANGLE = -0.42
const START_TILT = 1.46
const MAX_ANGLE = 1.15
// Cât așteaptă, după ultima schimbare de mărime, până potrivește rezoluția (ms)
const SETTLE = 120
// La ce parte din înălțimea ramei privește camera
const TARGET = 0.48
// Sub mărimea asta de ecran, umbrele au nevoie de mai puțini pixeli
const SMALL_SCREEN = 860
// Peste atâtea milisecunde pe cadru, mișcarea se vede sacadat
const SLOW_FRAME = 24
const MIN_RATIO = 1.25
// La răsfoire încăperea se vede mereu de la aceeași depărtare, oricare ar fi rama din mijloc
const BROWSE_SIZE = new THREE.Vector3(2.6, 3, 0.6)

/* ---------- Forme ---------- */

function roundedRect(shape, x, y, w, h, r) {
  shape.moveTo(x + r, y)
  shape.lineTo(x + w - r, y)
  shape.quadraticCurveTo(x + w, y, x + w, y + r)
  shape.lineTo(x + w, y + h - r)
  shape.quadraticCurveTo(x + w, y + h, x + w - r, y + h)
  shape.lineTo(x + r, y + h)
  shape.quadraticCurveTo(x, y + h, x, y + h - r)
  shape.lineTo(x, y + r)
  shape.quadraticCurveTo(x, y, x + r, y)
  return shape
}

function extrude(shape, depth, bevel = 0.02) {
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: depth - bevel * 2,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelOffset: -bevel,
    bevelSegments: 3,
    curveSegments: 10,
  })
  geometry.translate(0, 0, bevel)
  return geometry
}

function heartPoints(width, height, count = 260) {
  const points = []
  for (let i = 0; i < count; i++) {
    const t = (i / count) * Math.PI * 2
    points.push(
      new THREE.Vector2(
        16 * Math.sin(t) ** 3,
        13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)
      )
    )
  }
  const box = new THREE.Box2().setFromPoints(points)
  const size = box.getSize(new THREE.Vector2())
  return points.map((p) => new THREE.Vector2((p.x / size.x) * width, ((p.y - box.min.y) / size.y) * height))
}

/* Contur interior la distanță constantă: păstrează doar punctele care nu trec de partea cealaltă */
function insetOutline(points, distance) {
  const count = points.length
  const inner = []
  for (let i = 0; i < count; i++) {
    const before = points[(i - 1 + count) % count]
    const after = points[(i + 1) % count]
    const dx = after.x - before.x
    const dy = after.y - before.y
    const length = Math.hypot(dx, dy)
    if (length < 1e-6) continue
    // punctele merg în sensul acelor de ceasornic, deci interiorul e în dreapta
    const p = new THREE.Vector2(
      points[i].x + (dy / length) * distance,
      points[i].y - (dx / length) * distance
    )
    if (points.every((q) => q.distanceTo(p) > distance * 0.985)) inner.push(p)
  }
  return inner
}

/* Întinde textura pe toată cutia care încadrează forma */
function fitUv(geometry) {
  geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  const position = geometry.attributes.position
  const uv = geometry.attributes.uv
  for (let i = 0; i < position.count; i++) {
    uv.setXY(i, (position.getX(i) - min.x) / (max.x - min.x), (position.getY(i) - min.y) / (max.y - min.y))
  }
  return geometry
}

/* ---------- Texte ---------- */

function drawText(aspect, font, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = Math.round(1024 / aspect)
  const context = canvas.getContext('2d')
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  draw(context, canvas.width, canvas.height, font)
  return canvas
}

function fitFont(context, text, maxWidth, size, font) {
  context.font = `italic 600 ${size}px ${font}`
  const width = context.measureText(text).width
  if (width > maxWidth) context.font = `italic 600 ${Math.floor((size * maxWidth) / width)}px ${font}`
}

function wrap(context, text, maxWidth) {
  const lines = []
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = lines[lines.length - 1]
    if (last && context.measureText(`${last} ${word}`).width <= maxWidth) lines[lines.length - 1] = `${last} ${word}`
    else lines.push(word)
  }
  return lines
}

/* ---------- Scena ---------- */

export function createScene(canvas, { font, reducedMotion, onPhotoGesture }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  // Umbrele se recalculează doar când se mișcă ceva care le schimbă, nu și cât se mută poza
  renderer.shadowMap.autoUpdate = false
  let shadowsDirty = true
  const small = Math.min(window.innerWidth, window.innerHeight) <= SMALL_SCREEN
  const anisotropy = Math.min(small ? 4 : 16, renderer.capabilities.getMaxAnisotropy())
  renderer.toneMapping = THREE.ACESFilmicToneMapping

  const scene = new THREE.Scene()
  // Ce e în spatele tabloului se pierde treptat în întuneric
  scene.fog = new THREE.Fog('#17110D', 1, 100)
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100)

  const ambient = new THREE.HemisphereLight('#FFF4E6', '#6B5140', 1.6)
  const key = new THREE.DirectionalLight('#FFE8CF', 1.9)
  key.position.copy(KEY_POSITION)
  key.castShadow = true
  key.shadow.mapSize.set(small ? 1024 : 2048, small ? 512 : 1024)
  key.shadow.radius = small ? 3 : 6
  key.shadow.bias = -0.0005
  key.shadow.normalBias = 0.02
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 5, bottom: -3, near: 1, far: 20 })
  // Lumina caldă care cade din tablou pe suport și pe masă
  const glow = new THREE.PointLight('#FFB35C', 0, 9, 1.6)
  glow.position.set(0, 1.3, 1.5)
  scene.add(ambient, key, glow)

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(18, 12), new THREE.ShadowMaterial({ opacity: 0.38 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  scene.add(floor)
  const room = createRoom({ anisotropy, small })
  // Imaginea încăperii, în spatele canvasului cu tabloul
  const backdrop = document.createElement('canvas')
  canvas.before(backdrop)

  const controls = new OrbitControls(camera, canvas)
  controls.enablePan = false
  controls.enableZoom = false
  controls.enableDamping = !reducedMotion
  controls.minAzimuthAngle = -MAX_ANGLE
  controls.maxAzimuthAngle = MAX_ANGLE
  controls.minPolarAngle = 1.05
  controls.maxPolarAngle = 1.54

  // Câte un model pentru fiecare ramă: { id, group, size, photo, photoMaterial, inks, slots, texts }
  const models = []
  let active = null
  // Modelul în construcție, completat de photoMesh și textMesh
  let building = null
  /*
   * Răsfoirea ramelor: `progress` e poziția în șir (1.5 = la jumătate între a doua și a treia),
   * iar `apart` cât s-au îndepărtat celelalte modele de cel ales (1 = nu se mai văd).
   */
  let browsing = false
  let progress = 0
  let apart = 1
  const modelSize = new THREE.Vector3(1, 1, 1)
  let roomView = null
  let width = 1
  let height = 1
  // Cât din canvas e acoperit de alte elemente; tabloul se așază în spațiul rămas
  const inset = { top: 0, bottom: 0 }
  let insetTarget = null
  let lit = 1
  let litTarget = 1
  let turnTarget = null
  let disposed = false
  let request = 0

  const invalidate = () => {
    if (!disposed && !request) request = requestAnimationFrame(tick)
  }

  function applyLight() {
    // La răsfoire, tabloul din mijloc e aprins, iar vecinii abia luminează
    models.forEach(({ photoMaterial }, i) => {
      const own = lit * (1 - 0.8 * Math.min(1, Math.abs(i - progress)))
      photoMaterial.emissiveIntensity = own
      photoMaterial.color.setScalar(0.8 * (1 - own))
    })
    const levels = lightLevels(lit)
    ambient.intensity = levels.ambient
    key.intensity = levels.key
    glow.intensity = levels.glow
  }

  /* Dacă telefonul nu ține pasul, scade rezoluția în trepte, nu fluiditatea */
  let lastFrame = 0
  let slowFrames = 0
  function watchSpeed(now) {
    const took = now - lastFrame
    lastFrame = now
    // pauzele lungi sunt între mișcări, nu cadre lente
    if (took > 200) return
    slowFrames = Math.max(0, slowFrames + (took > SLOW_FRAME ? 1 : -1))
    const ratio = renderer.getPixelRatio()
    if (slowFrames < 12 || ratio <= MIN_RATIO) return
    slowFrames = 0
    renderer.setPixelRatio(Math.max(MIN_RATIO, ratio - 0.25))
  }

  let sized = false
  let nextSize = null
  let settleAt = 0
  function tick(now) {
    request = 0
    if (disposed) return
    watchSpeed(now)
    let moving = false
    if (nextSize) {
      setView(...nextSize)
      nextSize = null
      settleAt = now + SETTLE
    }
    if (settleAt) {
      if (now >= settleAt) setSize(width, height)
      else moving = true
    }
    if (lit !== litTarget) {
      const step = reducedMotion ? 1 : 0.06
      lit = Math.abs(litTarget - lit) <= step ? litTarget : lit + Math.sign(litTarget - lit) * step
      applyLight()
      moving = true
    }
    if (turnTarget !== null) {
      const now = controls.getAzimuthalAngle()
      const next = reducedMotion || Math.abs(turnTarget - now) < 0.01 ? turnTarget : now + (turnTarget - now) * 0.16
      setAngle(next)
      if (next === turnTarget) turnTarget = null
      // vecinii stau în dreapta și în stânga camerei, deci se mută odată cu ea
      if (apart < 1) arrange()
      moving = true
    }
    if (browsing) {
      const tilt = controls.getPolarAngle()
      if (apart > 0 || Math.abs(tilt - START_TILT) > 0.001) {
        apart = reducedMotion ? 0 : Math.max(0, apart - 0.035)
        const gap = START_TILT - tilt
        setAngle(controls.getAzimuthalAngle(), reducedMotion || Math.abs(gap) < 0.005 ? START_TILT : tilt + gap * 0.16)
        arrange()
        moving = true
      }
    }
    if (!browsing && active && (apart < 1 || progress !== models.indexOf(active))) {
      const goal = models.indexOf(active)
      apart = reducedMotion ? 1 : Math.min(1, apart + 0.03)
      progress = reducedMotion || Math.abs(goal - progress) < 0.002 ? goal : progress + (goal - progress) * 0.18
      applyLight()
      arrange()
      moving = true
    }
    if (insetTarget && (inset.top !== insetTarget.top || inset.bottom !== insetTarget.bottom)) {
      for (const side of ['top', 'bottom']) {
        const gap = insetTarget[side] - inset[side]
        inset[side] = reducedMotion || Math.abs(gap) < 0.5 ? insetTarget[side] : inset[side] + gap * 0.18
      }
      arrange()
      moving = true
    }
    // cu amortizare, update() întoarce true cât timp camera încă se mișcă
    if (controls.update()) moving = true
    if (draw()) moving = true
    if (moving) invalidate()
  }

  function setAngle(angle, tilt) {
    const offset = camera.position.clone().sub(controls.target)
    const spherical = new THREE.Spherical().setFromVector3(offset)
    spherical.theta = angle
    if (tilt !== undefined) spherical.phi = tilt
    camera.position.copy(controls.target).add(offset.setFromSpherical(spherical))
  }

  controls.addEventListener('change', invalidate)
  const stopTurning = () => {
    turnTarget = null
  }
  controls.addEventListener('start', stopTurning)

  /* ---------- Modele ---------- */

  const material = (color, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness })

  function mesh(geometry, mat) {
    const object = new THREE.Mesh(geometry, mat)
    object.castShadow = true
    object.receiveShadow = true
    return object
  }

  /* Fotografia: alb în relief când e stins, luminată din interior când e aprins */
  function photoMesh(geometry) {
    building.photoMaterial = new THREE.MeshStandardMaterial({
      color: '#FFFFFF',
      roughness: 0.85,
      emissive: '#FFFFFF',
      emissiveIntensity: 0,
      toneMapped: false,
    })
    building.photo = new THREE.Mesh(geometry, building.photoMaterial)
    return building.photo
  }

  function textMesh(slot, width, height) {
    const mat = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.7 })
    const object = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat)
    building.inks[slot] = mat
    building.slots[slot] = width / height
    return object
  }

  const builders = {
    clasic() {
      const group = new THREE.Group()
      const [w, h, d] = [1.54, 3.12, 0.42]
      const [pw, ph] = [1.33, 1.33 / 0.54]
      const black = material('#15120F', 0.45)
      const shape = roundedRect(new THREE.Shape(), -w / 2, 0, w, h, 0.05)
      const top = h - 0.1
      shape.holes.push(roundedRect(new THREE.Path(), -pw / 2, top - ph, pw, ph, 0.015))
      const front = mesh(extrude(shape, 0.12), black)
      front.position.z = d - 0.12
      const body = mesh(new RoundedBoxGeometry(w - 0.02, h - 0.02, d - 0.09, 3, 0.03), black)
      body.position.set(0, h / 2, (d - 0.09) / 2)
      const photo = photoMesh(new THREE.PlaneGeometry(pw + 0.02, ph + 0.02))
      photo.position.set(0, top - ph / 2, d - 0.05)
      group.add(front, body, photo)
      return group
    },

    polaroid() {
      const group = new THREE.Group()
      const [w, h, side] = [2.3, 2.72, 1.98]
      const base = mesh(new RoundedBoxGeometry(2.85, 0.42, 0.95, 4, 0.05), material('#6B3E1D', 0.7))
      base.position.y = 0.21
      const card = new THREE.Group()
      const paper = material('#D9D2C7', 0.8)
      const shape = roundedRect(new THREE.Shape(), -w / 2, 0, w, h, 0.08)
      const top = h - 0.17
      shape.holes.push(roundedRect(new THREE.Path(), -side / 2, top - side, side, side, 0.03))
      const front = mesh(extrude(shape, 0.07), paper)
      front.position.z = 0.05
      const back = mesh(extrude(roundedRect(new THREE.Shape(), -w / 2, 0, w, h, 0.08), 0.06, 0.015), paper)
      const photo = photoMesh(new THREE.PlaneGeometry(side + 0.02, side + 0.02))
      photo.position.set(0, top - side / 2, 0.085)
      const label = textMesh('mesaj', 2, 0.46)
      label.position.set(0, 0.35, 0.123)
      card.add(front, back, photo, label)
      card.position.set(0, 0.36, 0)
      card.rotation.set(-0.06, 0, -0.07)
      group.add(base, card)
      return group
    },

    carte() {
      const group = new THREE.Group()
      const [w, h] = [1.5, 2.5]
      const base = mesh(new RoundedBoxGeometry(2.4, 0.3, 0.95, 4, 0.05), material('#8A5A2A', 0.7))
      base.position.y = 0.15
      group.add(base)
      const paper = material('#E3DCD0', 0.85)
      const cover = material('#7D1420', 0.55)
      const half = (direction) => {
        const page = new THREE.Group()
        const boards = mesh(new RoundedBoxGeometry(w + 0.1, h + 0.14, 0.08, 3, 0.02), cover)
        boards.position.set((direction * (w + 0.14)) / 2, h / 2, -0.04)
        page.add(boards)
        page.position.set(0, 0.36, 0)
        // Marginile din afară vin spre privitor, ca la o carte deschisă
        page.rotation.y = -direction * 0.14
        group.add(page)
        return page
      }

      const left = half(-1)
      const leftPages = mesh(new RoundedBoxGeometry(w, h, 0.16, 3, 0.02), paper)
      leftPages.position.set(-w / 2, h / 2, 0.08)
      const title = textMesh('carte', 1.3, 2)
      title.position.set(-w / 2, h / 2, 0.163)
      left.add(leftPages, title)

      const right = half(1)
      const [pw, ph] = [1.24, 1.24 / 0.61]
      const shape = roundedRect(new THREE.Shape(), 0, 0, w, h, 0.02)
      const x = (w - pw) / 2
      shape.holes.push(roundedRect(new THREE.Path(), x, (h - ph) / 2, pw, ph, 0.01))
      const frame = mesh(extrude(shape, 0.06, 0.012), paper)
      frame.position.z = 0.1
      const block = mesh(new RoundedBoxGeometry(w, h, 0.11, 3, 0.02), paper)
      block.position.set(w / 2, h / 2, 0.055)
      const photo = photoMesh(new THREE.PlaneGeometry(pw + 0.02, ph + 0.02))
      photo.position.set(w / 2, h / 2, 0.125)
      right.add(frame, block, photo)
      return group
    },

    inima() {
      const group = new THREE.Group()
      const base = mesh(new RoundedBoxGeometry(1.5, 0.48, 0.85, 4, 0.06), material('#15110F', 0.5))
      base.position.y = 0.24
      const outer = heartPoints(3, 2.5)
      const inner = insetOutline(outer, 0.14)
      const red = material('#8E0F1C', 0.5)
      const shape = new THREE.Shape(outer)
      shape.holes.push(new THREE.Path(inner))
      const heart = new THREE.Group()
      const border = mesh(extrude(shape, 0.36, 0.015), red)
      const back = mesh(extrude(new THREE.Shape(outer), 0.1, 0.015), red)
      const photo = photoMesh(fitUv(new THREE.ShapeGeometry(new THREE.Shape(inner))))
      photo.position.z = 0.29
      heart.add(border, back, photo)
      heart.position.set(0, 0.3, -0.18)
      group.add(base, heart)
      return group
    },
  }

  function buildModels() {
    for (const { id, fields } of frames) {
      const texts = Object.fromEntries(fields.map((field) => [field.id, field.example]))
      building = { id, inks: {}, slots: {}, texts }
      building.group = builders[id]()
      building.size = new THREE.Box3().setFromObject(building.group).getSize(new THREE.Vector3())
      paintTexts(building)
      scene.add(building.group)
      models.push(building)
    }
    building = null
  }

  function disposeModels() {
    for (const { group } of models) {
      group.traverse((object) => {
        if (!object.isMesh) return
        object.geometry.dispose()
        object.material.map?.dispose()
        object.material.emissiveMap?.dispose()
        object.material.dispose()
      })
    }
  }

  function setTexture(mat, slot, source) {
    mat[slot]?.dispose()
    const texture = new THREE.CanvasTexture(source)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = anisotropy
    // shaderul se schimbă doar la prima textură
    if (!mat[slot]) mat.needsUpdate = true
    mat[slot] = texture
    // trimisă la placa video acum, nu în mijlocul unei mișcări
    renderer.initTexture(texture)
  }

  function paintTexts({ inks, slots, texts }) {
    if (inks.mesaj) {
      setTexture(inks.mesaj, 'map', drawText(slots.mesaj, font, (context, w, h) => {
        const text = texts.mesaj ?? ''
        context.fillStyle = '#1B1613'
        fitFont(context, text, w * 0.94, h * 0.6, font)
        context.fillText(text, w / 2, h / 2)
      }))
    }
    if (inks.carte) {
      setTexture(inks.carte, 'map', drawText(slots.carte, font, (context, w, h) => {
        const size = 150
        context.fillStyle = '#1B1613'
        context.font = `italic 600 ${size}px ${font}`
        const lines = wrap(context, texts.titlu ?? '', w * 0.94).slice(0, 4)
        const longest = lines.reduce((a, b) => (context.measureText(a).width > context.measureText(b).width ? a : b), '')
        fitFont(context, longest, w * 0.94, size, font)
        lines.forEach((line, i) => context.fillText(line, w / 2, h * 0.32 + (i - (lines.length - 1) / 2) * size * 1.2))
        context.fillStyle = '#8E0F1C'
        fitFont(context, texts.data ?? '', w * 0.9, 104, font)
        context.fillText(texts.data ?? '', w / 2, h * 0.66)
        context.fillStyle = '#A59D92'
        ;[0.86, 0.68, 0.5].forEach((share, i) => context.fillRect((w * (1 - share)) / 2, h * (0.78 + i * 0.065), w * share, 9))
      }))
    }
  }

  /* Așază modelele în șir și camera la depărtarea la care cel din mijloc încape întreg */
  function arrange() {
    shadowsDirty = true
    const before = models[Math.floor(progress)]
    const after = models[Math.ceil(progress)]
    modelSize.lerpVectors(before.size, after.size, progress % 1)

    const free = Math.max(0.2, (height - inset.top - inset.bottom) / height)
    const tangent = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))
    const distanceFor = (size) =>
      Math.max(size.y / 2 / (tangent * free), size.x / 2 / (tangent * camera.aspect)) * (1.15 + apart * 0.17) + size.z
    const distance = distanceFor(modelSize)
    const roomSize = BROWSE_SIZE.clone().lerp(modelSize, apart)
    roomView = { distance: distanceFor(roomSize), target: roomSize.y * TARGET }
    const direction = camera.position.clone().sub(controls.target).setLength(distance)
    controls.target.set(0, modelSize.y * TARGET, 0)
    camera.position.copy(controls.target).add(direction)
    scene.fog.near = distance
    scene.fog.far = distance + 11
    camera.setViewOffset(width, height, 0, (inset.bottom - inset.top) / 2, width, height)

    // Vecinii stau la marginea ecranului, oricât de lat ar fi, pe direcția dreapta a camerei
    const edge = distance * tangent * camera.aspect
    const spacing = Math.max(3.3, edge * 0.95) * (1 + apart * 1.5)
    const azimuth = Math.atan2(direction.x, direction.z)
    models.forEach(({ group }, i) => {
      const offset = i - progress
      group.visible = Math.abs(offset) < 0.001 || (apart < 1 && Math.abs(offset) < 2)
      group.position.set(Math.cos(azimuth) * offset * spacing, 0, -Math.sin(azimuth) * offset * spacing)
      group.rotation.y = -offset * 0.5
    })
  }

  /*
   * Camera se rotește în jurul tabloului, iar lumina vine după ea. Încăperea stă pe loc pe ecran:
   * pare că se întoarce tabloul pe masă, iar planta și cărțile nu ajung niciodată în fața lui.
   */
  let lightAngle = null
  function turnLight() {
    const angle = controls.getAzimuthalAngle()
    if (Math.abs(angle - (lightAngle ?? 99)) < 0.0001) return
    lightAngle = angle
    shadowsDirty = true
    key.position.copy(KEY_POSITION).applyAxisAngle(camera.up, angle)
  }

  function renderFrames() {
    renderer.shadowMap.needsUpdate = shadowsDirty
    shadowsDirty = false
    renderer.render(scene, camera)
  }

  /*
   * Încăperea e partea scumpă și aproape nemișcată. Cât se schimbă, e desenată la fiecare cadru, sub tablou;
   * când stă, rămâne ca imagine pe canvasul din spate și se redesenează doar tabloul cu umbra lui.
   * Întoarce true dacă imaginea încă nu e făcută și mai trebuie un cadru.
   */
  let roomState = ''
  let roomSaved = false
  function draw() {
    turnLight()
    const view = { ...roomView, tilt: controls.getPolarAngle(), fov: camera.fov, aspect: camera.aspect, width, height, shift: (inset.bottom - inset.top) / 2 }
    const state = [...Object.values(view), lit, renderer.getPixelRatio(), room.version].map((value) => value.toFixed(4)).join()
    if (state !== roomState) {
      roomState = state
      roomSaved = false
      room.render(renderer, view, lit)
      renderer.autoClear = false
      renderer.clearDepth()
      renderFrames()
      renderer.autoClear = true
      return true
    }
    if (!roomSaved) {
      room.render(renderer, view, lit)
      backdrop.width = canvas.width
      backdrop.height = canvas.height
      backdrop.getContext('2d').drawImage(canvas, 0, 0)
      roomSaved = true
    }
    renderFrames()
    return false
  }

  function setView(nextWidth, nextHeight) {
    width = nextWidth
    height = nextHeight
    camera.aspect = width / height
    arrange()
  }

  /*
   * Schimbarea rezoluției canvasului e scumpă. Cât se animă lățimea, se schimbă doar cadrul camerei,
   * iar CSS-ul întinde imaginea la loc; rezoluția potrivită vine o singură dată, la sfârșit.
   */
  function setSize(nextWidth, nextHeight) {
    settleAt = 0
    roomState = ''
    renderer.setSize(nextWidth, nextHeight, false)
    setView(nextWidth, nextHeight)
  }

  /* ---------- Poza mutată cu degetele ---------- */

  let editing = false
  const pointers = new Map()
  let gesture = null
  let gestureRequest = 0

  // Unde se vede poza pe ecran, în pixeli
  function photoRect() {
    const { photo } = active
    photo.updateWorldMatrix(true, false)
    camera.updateMatrixWorld()
    const { min, max } = photo.geometry.boundingBox ?? (photo.geometry.computeBoundingBox(), photo.geometry.boundingBox)
    const project = (x, y) => {
      const p = photo.localToWorld(new THREE.Vector3(x, y, 0)).project(camera)
      return new THREE.Vector2(((p.x + 1) / 2) * width, ((1 - p.y) / 2) * height)
    }
    const midX = (min.x + max.x) / 2
    const midY = (min.y + max.y) / 2
    return {
      center: project(midX, midY),
      width: project(min.x, midY).distanceTo(project(max.x, midY)),
      height: project(midX, min.y).distanceTo(project(midX, max.y)),
    }
  }

  function measurePointers() {
    const [a, b] = [...pointers.values()]
    if (!a) return null
    if (!b) return { x: a.x, y: a.y, spread: 0 }
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, spread: Math.hypot(a.x - b.x, a.y - b.y) }
  }

  function sendGesture(from, to, scale) {
    if (!active) return
    const rect = photoRect()
    const toFrame = (p) => ({
      x: (p.x - rect.center.x) / rect.width + 0.5,
      y: (p.y - rect.center.y) / rect.height + 0.5,
    })
    onPhotoGesture({ from: toFrame(from), to: toFrame(to), scale })
  }

  function flushGesture() {
    gestureRequest = 0
    const now = measurePointers()
    if (!gesture || !now) return
    sendGesture(gesture, now, gesture.spread && now.spread ? now.spread / gesture.spread : 1)
    gesture = now
  }

  const pointOf = (event) => {
    const box = canvas.getBoundingClientRect()
    return { x: event.clientX - box.left, y: event.clientY - box.top }
  }

  function onPointerDown(event) {
    // degetele vin prin evenimentele de atingere, mai jos
    if (!editing || event.pointerType === 'touch' || event.button !== 0) return
    pointers.clear()
    pointers.set(event.pointerId, pointOf(event))
    canvas.setPointerCapture(event.pointerId)
    gesture = measurePointers()
  }

  function onPointerMove(event) {
    if (!pointers.has(event.pointerId)) return
    pointers.set(event.pointerId, pointOf(event))
    // cel mult o actualizare pe cadru, oricât de des vin evenimentele
    if (!gestureRequest) gestureRequest = requestAnimationFrame(flushGesture)
  }

  function onPointerEnd(event) {
    if (!pointers.has(event.pointerId)) return
    if (gestureRequest) {
      cancelAnimationFrame(gestureRequest)
      flushGesture()
    }
    pointers.delete(event.pointerId)
    // degetul rămas continuă de unde e, fără salt
    gesture = measurePointers()
  }

  /*
   * Degetele: fiecare eveniment spune ce degete sunt acum pe poză, deci nu poate rămâne unul uitat.
   * preventDefault din prima atingere oprește și zoom-ul, și derularea paginii, inclusiv pe iPhone.
   */
  function onTouch(event) {
    if (!editing) return
    if (event.cancelable) event.preventDefault()
    const moved = event.type === 'touchmove'
    if (!moved && gestureRequest) {
      cancelAnimationFrame(gestureRequest)
      flushGesture()
    }
    pointers.clear()
    for (const touch of [...event.targetTouches].slice(0, 2)) pointers.set(touch.identifier, pointOf(touch))
    if (!moved || !gesture) gesture = measurePointers()
    else if (!gestureRequest) gestureRequest = requestAnimationFrame(flushGesture)
  }

  function onWheel(event) {
    if (!editing) return
    event.preventDefault()
    const point = pointOf(event)
    sendGesture(point, point, Math.exp(-event.deltaY * 0.0015))
  }

  canvas.addEventListener('pointerdown', onPointerDown)
  canvas.addEventListener('pointermove', onPointerMove)
  canvas.addEventListener('pointerup', onPointerEnd)
  canvas.addEventListener('pointercancel', onPointerEnd)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  for (const name of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
    canvas.addEventListener(name, onTouch, { passive: false })
  }

  buildModels()
  camera.position.setFromSphericalCoords(1, START_TILT, START_ANGLE)
  applyLight()
  arrange()

  // Poza întreagă, folosită cât e mutată; texturile cărora le ține locul așteaptă în `framed`, pe model
  let whole = null

  const findModel = (id) => models.find((model) => model.id === id)

  return {
    /* Aduce modelele din încăpere; tabloul merge și fără ele */
    async loadRoom(onStep) {
      await room.load((share) => {
        if (disposed) return
        invalidate()
        onStep(share)
      })
      if (disposed) return
      // Un cadru cu toate ramele, cât ține ecranul de încărcare: altfel prima răsfoire se poticnește
      const shown = models.map(({ group }) => group.visible)
      const setAll = (visible, culled) => models.forEach(({ group }, i) => {
        group.visible = visible ?? shown[i]
        group.traverse((object) => {
          object.frustumCulled = culled
        })
      })
      setAll(true, false)
      renderFrames()
      setAll(null, true)
      shadowsDirty = true
    },
    setFrame(id) {
      if (disposed || active?.id === id) return
      active = findModel(id)
      // la răsfoire, poziția vine din derulare
      if (!browsing) {
        progress = models.indexOf(active)
        applyLight()
        arrange()
      }
      invalidate()
    },
    /* Arată toate ramele în șir, la poziția dată */
    browse(position) {
      if (disposed) return
      if (!browsing) {
        browsing = true
        turnTarget = START_ANGLE
      }
      progress = THREE.MathUtils.clamp(position, 0, models.length - 1)
      applyLight()
      arrange()
      invalidate()
    },
    /* Rămâne doar rama activă; celelalte ies din cadru */
    stopBrowsing() {
      if (disposed || !browsing) return
      browsing = false
      invalidate()
    },
    setPhoto(textures, id = active.id) {
      if (disposed) return
      const model = findModel(id)
      const { photoMaterial } = model
      // poza întreagă e comună și rămâne pregătită pentru mișcarea următoare
      if (whole && photoMaterial.map === whole.map) {
        Object.assign(photoMaterial, model.framed)
        model.framed = null
      }
      setTexture(photoMaterial, 'emissiveMap', textures.lit)
      setTexture(photoMaterial, 'map', textures.unlit)
      invalidate()
    },
    /* Pregătește poza întreagă, trimisă din timp la placa video ca prima mișcare să nu se poticnească */
    setWhole(textures) {
      if (disposed) return
      const next = {}
      setTexture(next, 'emissiveMap', textures.lit)
      setTexture(next, 'map', textures.unlit)
      const holder = whole && models.find(({ photoMaterial }) => photoMaterial.map === whole.map)
      if (holder) {
        next.map.repeat.copy(whole.map.repeat)
        next.map.offset.copy(whole.map.offset)
        next.emissiveMap.repeat.copy(whole.map.repeat)
        next.emissiveMap.offset.copy(whole.map.offset)
        Object.assign(holder.photoMaterial, { map: next.map, emissiveMap: next.emissiveMap })
      }
      whole?.map.dispose()
      whole?.emissiveMap.dispose()
      whole = next
    },
    /* Arată partea dată din poza întreagă; întoarce false dacă nu e pregătită */
    movePhoto({ repeat, offset }) {
      if (disposed || !whole) return false
      const { photoMaterial } = active
      if (photoMaterial.map !== whole.map) {
        active.framed = { map: photoMaterial.map, emissiveMap: photoMaterial.emissiveMap }
        photoMaterial.map = whole.map
        photoMaterial.emissiveMap = whole.emissiveMap
      }
      for (const texture of [whole.map, whole.emissiveMap]) {
        texture.repeat.set(...repeat)
        texture.offset.set(...offset)
      }
      invalidate()
      return true
    },
    setTexts(next) {
      if (disposed) return
      active.texts = next
      paintTexts(active)
      invalidate()
    },
    setLit(on) {
      if (disposed) return
      litTarget = on ? 1 : 0
      invalidate()
    },
    /* Întoarce tabloul spre privitor */
    face(angle = START_ANGLE * 0.6) {
      if (disposed) return
      turnTarget = angle
      invalidate()
    },
    turn(amount) {
      if (disposed) return
      const from = turnTarget ?? controls.getAzimuthalAngle()
      turnTarget = THREE.MathUtils.clamp(from + amount, -MAX_ANGLE, MAX_ANGLE)
      invalidate()
    },
    /* Mărimea nouă se aplică la cadrul următor, ca pe durata animației să se deseneze o dată pe cadru */
    resize(nextWidth, nextHeight) {
      if (disposed || !nextWidth || !nextHeight) return
      // prima mărime e pusă direct: restul scenei se așază după ea
      if (!sized) setSize(nextWidth, nextHeight)
      else nextSize = [nextWidth, nextHeight]
      sized = true
      invalidate()
    },
    setInset(next) {
      if (disposed) return
      // prima așezare e directă, fără să alunece
      if (!insetTarget) {
        Object.assign(inset, next)
        arrange()
      }
      insetTarget = next
      invalidate()
    },
    /* Cât timp se editează poza, degetele o mută pe ea, nu rotesc tabloul */
    setEditing(on) {
      if (disposed) return
      editing = on
      controls.enabled = !on
      pointers.clear()
      gesture = null
    },
    /* Imagine pătrată, din față, cu fundal: încadrarea se vede clar oricum ar fi rotit tabloul */
    snapshot(background) {
      const saved = { position: camera.position.clone(), width, height, ...inset, ratio: renderer.getPixelRatio() }
      renderer.setPixelRatio(1)
      Object.assign(inset, { top: 0, bottom: 0 })
      setAngle(0)
      setSize(1200, 1200)
      camera.lookAt(controls.target)
      turnLight()
      renderFrames()
      const image = document.createElement('canvas')
      image.width = canvas.width
      image.height = canvas.height
      const context = image.getContext('2d')
      context.fillStyle = background
      context.fillRect(0, 0, image.width, image.height)
      context.drawImage(canvas, 0, 0)
      renderer.setPixelRatio(saved.ratio)
      Object.assign(inset, { top: saved.top, bottom: saved.bottom })
      camera.position.copy(saved.position)
      setSize(saved.width, saved.height)
      camera.lookAt(controls.target)
      draw()
      invalidate()
      return new Promise((resolve) => image.toBlob(resolve, 'image/png'))
    },
    dispose() {
      disposed = true
      cancelAnimationFrame(request)
      cancelAnimationFrame(gestureRequest)
      controls.dispose()
      disposeModels()
      for (const textures of [whole, ...models.map(({ framed }) => framed)]) {
        textures?.map?.dispose()
        textures?.emissiveMap?.dispose()
      }
      room.dispose()
      backdrop.remove()
      floor.geometry.dispose()
      floor.material.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
