import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'

/*
 * Camera din jurul tabloului: masa, planta și cărțile din public/modele, plus peretele și
 * luminițele făcute aici. Privitorul e spre +z, iar blatul mesei e la y = 0.
 * E o scenă separată de cea cu tabloul, ca să poată fi desenată o dată și păstrată ca imagine.
 */

export const KEY_POSITION = new THREE.Vector3(-3.5, 6, 5)
const DARK = '#17110D'

/* Aceleași lumini pentru încăpere și pentru tablou; lit: 0 = stins, 1 = aprins */
export const lightLevels = (lit) => ({ ambient: 1.3 - lit * 0.6, key: 1.9 - lit, glow: lit * 7 })

const PROPS = [
  { file: 'masa', position: [0, 0, 1], turn: 0 },
  // edge: pe ecran îngust, obiectul se trage spre centru până la partea asta din lățimea vizibilă
  { file: 'planta', position: [-2.35, 0, -1.35], turn: 0.4, edge: 0.8 },
  { file: 'carti_cana', position: [2.25, 0, -1.25], turn: -0.35, edge: 0.78 },
]

// Două șiruri de luminițe, ca o ghirlandă lăsată pe perete
const LIGHTS = [
  [-3.9, 2.5], [-2.9, 2.95], [-1.7, 2.7], [-0.6, 3.05], [0.7, 2.75], [1.8, 2.5], [2.9, 2.6], [4.1, 2.95],
  [-4.6, 1.35], [-3.3, 1.5], [-1.9, 1.8], [-0.5, 1.6], [0.9, 1.35], [2.1, 1.55], [3.3, 1.75], [4.6, 1.5],
]

/* Peretele: mai cald în spatele tabloului, aproape negru spre margini */
function wallTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const context = canvas.getContext('2d')
  const light = context.createRadialGradient(128, 128, 0, 128, 128, 128)
  light.addColorStop(0, '#8A5A3A')
  light.addColorStop(0.45, '#573723')
  light.addColorStop(1, '#2A1B12')
  context.fillStyle = light
  context.fillRect(0, 0, 256, 256)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function lightTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 64
  const context = canvas.getContext('2d')
  const disc = context.createRadialGradient(32, 32, 0, 32, 32, 32)
  disc.addColorStop(0, '#FFEBD2')
  disc.addColorStop(0.5, '#FFDDB8')
  disc.addColorStop(0.68, 'rgb(240 160 90 / 0.55)')
  disc.addColorStop(1, 'rgb(240 150 80 / 0)')
  context.fillStyle = disc
  context.fillRect(0, 0, 64, 64)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

export function createRoom({ anisotropy, small }) {
  const group = new THREE.Scene()
  group.background = new THREE.Color(DARK)
  // Ce e în spatele tabloului se pierde treptat în întuneric
  group.fog = new THREE.Fog(DARK, 1, 100)
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 100)

  const ambient = new THREE.HemisphereLight('#FFF4E6', '#6B5140')
  const key = new THREE.DirectionalLight('#FFE8CF')
  key.position.copy(KEY_POSITION)
  key.castShadow = true
  key.shadow.mapSize.set(small ? 1024 : 2048, small ? 512 : 1024)
  key.shadow.radius = small ? 3 : 6
  key.shadow.bias = -0.0005
  key.shadow.normalBias = 0.02
  Object.assign(key.shadow.camera, { left: -8, right: 8, top: 5, bottom: -3, near: 1, far: 20 })
  // Lumina tabloului pe masă
  const glow = new THREE.PointLight('#FFB35C', 0, 9, 1.6)
  glow.position.set(0, 1.3, 1.5)
  group.add(ambient, key, glow)

  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 24),
    new THREE.MeshLambertMaterial({ map: wallTexture() })
  )
  wall.position.set(0, 1.6, -3.4)
  group.add(wall)

  const lights = new THREE.Points(
    new THREE.BufferGeometry().setFromPoints(LIGHTS.map(([x, y]) => new THREE.Vector3(x, y, -3.2))),
    new THREE.PointsMaterial({ map: lightTexture(), size: 1.05, transparent: true, depthWrite: false, fog: false, toneMapped: false })
  )
  group.add(lights)

  const movable = []
  let version = 0
  let shadowState = ''
  let disposed = false

  /* distance: cât de departe e camera; slope: jumătate din lățimea vizibilă la depărtarea 1 */
  function place(distance, slope) {
    for (const { prop, position: [x, , z], edge } of movable) {
      const half = (distance - z) * slope
      prop.position.x = Math.sign(x) * Math.min(Math.abs(x), half * edge)
    }
  }

  function disposeObject(root) {
    root.traverse((object) => {
      object.geometry?.dispose()
      if (!object.material) return
      object.material.map?.dispose()
      object.material.normalMap?.dispose()
      object.material.dispose()
    })
  }

  /* onStep e chemat după fiecare model, și dacă a lipsit: camera merge și fără el */
  async function load(onStep) {
    const loader = new GLTFLoader()
    await Promise.all(PROPS.map(async ({ file, position, turn, edge }) => {
      const prop = await loader.loadAsync(`/modele/${file}.glb`).then(
        (model) => model.scene,
        (error) => console.warn(`Modelul ${file} nu s-a încărcat`, error)
      )
      if (!prop) {
        onStep(1 / PROPS.length)
        return
      }
      if (disposed) {
        disposeObject(prop)
        return
      }
      prop.position.set(...position)
      prop.rotation.y = turn
      prop.traverse((object) => {
        if (!object.isMesh) return
        object.castShadow = file !== 'masa'
        object.receiveShadow = true
        // Material mat, fără luciu: se calculează mult mai repede, iar în penumbră arată la fel
        const { color, map, normalMap, side, vertexColors } = object.material
        object.material.dispose()
        object.material = new THREE.MeshLambertMaterial({ color, map, normalMap, side, vertexColors })
        if (map) map.anisotropy = anisotropy
        // lemnul e gri în textură; aici ia tonul cald al camerei
        if (file === 'masa') object.material.color.set('#FFDCBC').multiplyScalar(1.2)
      })
      // blatul ajunge până la perete, iar marginea din față rămâne în afara cadrului
      if (file === 'masa') prop.scale.z = 1.4
      if (edge) movable.push({ prop, position, edge })
      group.add(prop)
      version++
      onStep(1 / PROPS.length)
    }))
  }

  return {
    load,
    /* Crește când apare ceva nou în încăpere */
    get version() {
      return version
    },
    render(renderer, { distance, target, tilt, fov, aspect, width, height, shift }, lit) {
      const levels = lightLevels(lit)
      ambient.intensity = levels.ambient
      key.intensity = levels.key
      glow.intensity = levels.glow
      group.fog.near = distance
      group.fog.far = distance + 11
      place(distance, Math.tan(THREE.MathUtils.degToRad(fov / 2)) * aspect)
      camera.fov = fov
      camera.aspect = aspect
      camera.position.setFromSphericalCoords(distance, tilt, 0)
      camera.position.y += target
      camera.lookAt(0, target, 0)
      camera.setViewOffset(width, height, 0, shift, width, height)
      // Umbrele depind doar de locul obiectelor, nu și de cameră
      const state = [version, ...movable.map(({ prop }) => prop.position.x.toFixed(3))].join()
      renderer.shadowMap.needsUpdate = state !== shadowState
      shadowState = state
      renderer.render(group, camera)
    },
    dispose() {
      disposed = true
      disposeObject(group)
    },
  }
}
