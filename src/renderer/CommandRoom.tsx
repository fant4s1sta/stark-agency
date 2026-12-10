import { useEffect, useRef, type CSSProperties } from 'react'
import { agents, roleLabels, roleState, type Agent, type Task } from './mission'
import './command-room.css'

const WIDTH = 536
const HEIGHT = 252
const TILE = 32
const RISE = 12
const project = (x: number, y: number, z = 0): Point => [215 + (x - y) * TILE, 50 + (x + y) * RISE - z]
type Point = [number, number]
type Paint = [string, string, string]
type Plane = 'x' | 'y'

// Every location is in deck tiles. These anchors also position the keyboard-accessible controls.
const posts: Record<Agent['id'], Point> = {
  lead: [4.8, 2.95],
  architect: [1.6, 2.9],
  frontend: [3.45, 1.2],
  backend: [6.8, 1.0],
  qa: [8.1, 3.0],
  review: [6.9, 5.05],
  delivery: [2.0, 5.15],
}

function drawRoom(c: CanvasRenderingContext2D, active: Set<string>) {
  const ink: Paint = ['#294247', '#142a32', '#101f2a']
  const dark: Paint = ['#39575a', '#244047', '#1d343e']
  const alloy: Paint = ['#82988a', '#516d68', '#39595a']
  const brass: Paint = ['#e8c37f', '#ba8a4d', '#805f43']
  const glow: Paint = ['#c2f3ca', '#7bddbd', '#509b91']
  const deckX = 9.15
  const deckY = 6.05
  function poly(points: Point[], color: string) {
    c.fillStyle = color
    c.beginPath()
    for (const [i, [x, y]] of points.entries()) {
      if (i === 0) c.moveTo(Math.round(x), Math.round(y))
      else c.lineTo(Math.round(x), Math.round(y))
    }
    c.closePath()
    c.fill()
  }
  function box(x: number, y: number, w: number, d: number, bottom: number, height: number, colors: Paint) {
    const z = bottom + height
    const a = project(x, y, z),
      b = project(x + w, y, z)
    const e = project(x + w, y + d, z),
      f = project(x, y + d, z)
    poly([f, e, project(x + w, y + d, bottom), project(x, y + d, bottom)], colors[1])
    poly([b, e, project(x + w, y + d, bottom), project(x + w, y, bottom)], colors[2])
    poly([a, b, e, f], colors[0])
  }
  function flat(x: number, y: number, w: number, d: number, z: number, color: string) {
    poly([project(x, y, z), project(x + w, y, z), project(x + w, y + d, z), project(x, y + d, z)], color)
  }

  // Paint onto the actual vertical faces of the isometric equipment.
  function face(x: number, y: number, top: number, plane: Plane, paint: () => void) {
    const [px, py] = project(x, y, top)
    c.save()
    c.transform(plane === 'x' ? 1 : -1, RISE / TILE, 0, 1, px, py)
    paint()
    c.restore()
  }
  function rect(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }

  function radar(w: number, h: number) {
    rect(0, 0, w, h, '#103b40')
    for (let v = 4; v < w; v += 7) rect(v, 0, 1, h, '#20434a')
    for (let v = 4; v < h; v += 5) rect(0, v, w, 1, '#20434a')
    // Discrete cells make a topographic scan on the room's primary display.
    const terrain = [
      '000110000000000',
      '011111100011100',
      '111111001111110',
      '001110001110011',
      '000110000100000',
      '000010000010010',
    ]
    terrain.forEach((row, j) =>
      [...row].forEach((cell, i) => {
        if (cell === '1') rect(6 + i * 3, 4 + j * 2, 3, 2, (i + j) % 4 ? '#79b29b' : '#b0d7aa')
      }),
    )
    rect(13, 8, 3, 2, '#f1ce83')
    rect(39, 10, 3, 2, '#f1ce83')
    rect(w - 12, 3, 9, 2, '#a3d6b3')
    for (let i = 0; i < 4; i++) rect(w - 12, 8 + i * 3, 4 + ((i * 3) % 6), 1, '#568e81')
  }
  function trace(w: number, h: number, color: string, seed: number) {
    rect(0, 0, w, h, '#173039')
    rect(1, 1, w - 2, 1, '#305654')
    for (let i = 0; i < w - 3; i += 3) {
      const n = 2 + Math.abs(Math.sin((i + seed) * 0.28)) * (h - 5)
      rect(2 + i, h - Math.floor(n) - 1, 2, Math.floor(n), color)
    }
  }

  c.clearRect(0, 0, WIDTH, HEIGHT)
  // Bevelled floating foundation. Recessed ports and corner footings expose its depth.
  box(-0.12, -0.08, deckX + 0.3, deckY + 0.3, -12, 4, ['#233539', '#12262c', '#0b1c24'])
  box(-0.1, -0.07, deckX + 0.24, deckY + 0.23, -8, 8, ink)
  for (let i = 0.35; i < deckX - 0.2; i += 0.85) {
    box(i, deckY + 0.1, 0.55, 0.07, -6, 3, dark)
    box(i + 0.06, deckY + 0.17, 0.16, 0.02, -5, 1.6, glow)
  }
  for (let j = 0.25; j < deckY - 0.2; j += 0.78) {
    box(deckX + 0.1, j, 0.05, 0.46, -7, 4, dark)
    box(deckX + 0.14, j + 0.1, 0.03, 0.18, -5, 1.5, brass)
  }
  box(-0.03, -0.03, deckX + 0.1, deckY + 0.1, -1, 3, alloy)
  const tiles = ['#647e75', '#698278', '#668076', '#6e867b', '#6b8379']
  for (let y = 0; y < deckY; y += 0.8) {
    for (let x = 0; x < deckX; x += 0.8) {
      const i = Math.round(x / 0.8),
        j = Math.round(y / 0.8)
      const w = Math.min(0.78, deckX - x - 0.01),
        d = Math.min(0.78, deckY - y - 0.01)
      flat(x + 0.01, y + 0.01, w, d, 2, tiles[(i * 7 + j * 3) % tiles.length])
      if ((i + j) % 3 === 0 && w > 0.2 && d > 0.2) flat(x + 0.07, y + 0.07, 0.06, 0.06, 2, '#4e6862')
    }
  }
  // Walkway, inlaid cable channels and bright dots where the channels turn.
  flat(0.5, 3.9, 8.32, 0.3, 2, '#566f65')
  flat(3.05, 0.42, 0.13, 5.28, 2, '#455f5b')
  flat(3.07, 0.43, 0.038, 5.24, 2, '#a3b08b')
  flat(0.48, 3.98, 8.3, 0.11, 2, '#405e58')
  flat(0.5, 4.0, 8.26, 0.046, 2, '#c0b786')
  for (let x = 1.4; x < 8.7; x += 1.2) flat(x, 4.0, 0.11, 0.07, 2, '#fae2aa')

  // Enclosed rear corner, with an equipment wall and a shallower bank of lockers.
  box(0, 0, deckX - 0.1, 0.24, 2, 29, ['#849688', '#4e6966', '#314b50'])
  box(0, 0, 0.22, deckY - 0.22, 2, 24, ['#96a395', '#446460', '#4e716c'])
  box(0.03, 0.01, deckX - 0.14, 0.26, 30, 2, alloy)
  box(0.02, 0.03, 0.24, deckY - 0.27, 25, 2, alloy)
  for (let x = 0.27; x < 9; x += 1.12) box(x, 0.22, 0.045, 0.05, 2, 28, dark)
  for (let y = 0.55; y < 5.8; y += 1.1) box(0.2, y, 0.08, 0.05, 2, 23, dark)
  box(0.07, 0.12, 0.28, 0.29, 2, 36, ink)
  box(0.08, 0.14, 0.27, 0.28, 37, 2, brass)

  // Operations wall with a framed tactical display, exposed overhead conduit, and server racks.
  box(0.7, 0.23, 2.36, 0.15, 8, 29, ink)
  box(0.69, 0.25, 2.37, 0.14, 36, 2, alloy)
  face(0.79, 0.39, 34, 'x', () => radar(68, 21))
  box(0.83, 0.32, 2.12, 0.14, 8, 2, alloy)
  // A row of inset light strips catches the chamfer above the planning screen.
  for (let i = 0; i < 3; i++) box(0.83 + i * 0.69, 0.37, 0.48, 0.04, 36, 1.5, glow)
  box(3.26, 0.22, 2.32, 0.28, 6, 21, dark)
  face(3.34, 0.51, 25, 'x', () => {
    trace(31, 12, '#73ac96', 3)
    rect(34, 0, 33, 12, '#244149')
    for (let row = 0; row < 4; row++) {
      rect(37, 2 + row * 2, 7, 1, '#dbc18b')
      rect(46, 2 + row * 2, 8 + ((row * 5) % 10), 1, '#76a99d')
    }
  })
  box(3.11, 0.17, 2.62, 0.17, 30, 3, ink)
  for (let x = 3.3; x < 5.6; x += 0.48) box(x, 0.24, 0.09, 0.15, 30, 4, alloy)
  for (let i = 0; i < 4; i++) {
    const x = 5.92 + i * 0.64
    box(x, 0.1, 0.57, 0.4, 2, 34, ink)
    face(x + 0.035, 0.51, 33, 'x', () => {
      for (let row = 0; row < 5; row++) {
        rect(0, 1 + row * 5, 15, 4, '#304b4d')
        rect(2, 2 + row * 5, 7, 1, '#648276')
        rect(11, 2 + row * 5, 2, 1, (row + i) % 3 ? '#83d3ae' : '#f7cc7f')
      }
    })
    box(x + 0.06, 0.15, 0.44, 0.25, 36, 1, dark)
  }
  // A raised ventilation housing gives the racks a stepped roofline.
  box(6.72, 0.16, 1.3, 0.29, 36, 4, dark)
  for (let k = 0; k < 8; k++) flat(6.8 + k * 0.14, 0.19, 0.035, 0.2, 40, '#7d9689')
  // Locker bank along the other wall, plus a slotted intake and amber work light.
  box(0.12, 0.8, 0.38, 1.35, 2, 24, dark)
  face(0.51, 0.9, 23, 'y', () => {
    for (let row = 0; row < 5; row++) rect(1, 1 + row * 3, 34, 1, '#789584')
  })
  box(0.14, 2.35, 0.29, 1.95, 5, 19, ink)
  face(0.44, 2.41, 22, 'y', () => {
    for (let i = 0; i < 3; i++) {
      rect(i * 20, 0, 18, 16, '#54736c')
      rect(i * 20 + 2, 2, 13, 1, '#9eaa8e')
      rect(i * 20 + 3, 8, 2, 4, '#243e41')
    }
  })
  box(0.09, 4.47, 0.24, 1.08, 6, 17, dark)
  face(0.34, 4.54, 20, 'y', () => {
    rect(0, 0, 29, 9, '#273e40')
    for (let i = 0; i < 6; i++) rect(2 + i * 4, 2, 2, 5, '#c9ae72')
  })

  function desk(x: number, y: number, w: number, lit: boolean, index: number) {
    const color = lit ? '#ffcf77' : ['#83c9b3', '#91c5b0', '#bcba8b'][index % 3]
    flat(x + 0.08, y + 0.2, w + 0.12, 0.58, 2, '#4f6864')
    box(x + 0.04, y + 0.07, 0.2, 0.42, 2, 8, dark)
    box(x + w - 0.26, y + 0.07, 0.18, 0.42, 2, 8, ink)
    box(x, y, w, 0.59, 9, 3, alloy)
    flat(x + 0.04, y + 0.47, w - 0.09, 0.055, 12, '#acb395')
    box(x + w * 0.46, y + 0.18, 0.13, 0.13, 12, 3, dark)
    const sw = w * 0.82
    box(x + 0.08, y + 0.06, sw, 0.13, 15, 10, ink)
    face(x + 0.12, y + 0.2, 24, 'x', () => trace(Math.floor(sw * TILE) - 3, 7, color, index * 3))
    box(x + 0.06, y + 0.55, 0.22, 0.04, 9.5, 1.3, lit ? brass : glow)
    flat(x + 0.16, y + 0.33, 0.36, 0.15, 12, '#415c59')
    flat(x + 0.2, y + 0.36, 0.23, 0.04, 12, '#a3b3a0')
    flat(x + w - 0.25, y + 0.39, 0.09, 0.09, 12, lit ? '#ffce78' : '#76a895')
  }

  function crate(x: number, y: number, w: number, d: number) {
    box(x, y, w, d, 2, 8, dark)
    box(x - 0.01, y - 0.01, w + 0.02, d + 0.02, 9, 2, alloy)
    flat(x + 0.08, y + 0.05, 0.09, d - 0.1, 11, '#b8a479')
    flat(x + w - 0.18, y + 0.05, 0.09, d - 0.1, 11, '#b8a479')
    box(x + w * 0.37, y + d, 0.22, 0.04, 6, 2, brass)
  }
  // Back-to-front order keeps the table overlaps and leg shadows coherent.
  const order = [...agents].sort((a, b) => posts[a.id][0] + posts[a.id][1] - posts[b.id][0] - posts[b.id][1])
  for (const [index, agent] of order.entries()) {
    const [x, y] = posts[agent.id]
    const lit = active.has(agent.id)
    if (agent.id === 'lead') {
      const tx = x - 0.75,
        ty = y - 1.32
      box(tx + 0.2, ty + 0.13, 0.8, 0.57, 2, 7, dark)
      box(tx, ty, 1.22, 0.86, 9, 3, alloy)
      flat(tx + 0.06, ty + 0.06, 1.11, 0.75, 12, '#1d4246')
      flat(tx + 0.13, ty + 0.13, 0.96, 0.6, 12, '#568f88')
      box(tx + 0.1, ty + 0.85, 0.4, 0.04, 10, 1, glow)
      for (let k = 0; k < 4; k++) {
        flat(tx + 0.18 + k * 0.18, ty + 0.13, 0.018, 0.6, 12, '#79ada0')
        box(tx + 0.2 + k * 0.17, ty + 0.28, 0.115, 0.2, 12, 2 + (k % 3) * 2, lit ? brass : glow)
      }
      const [hx, hy] = project(tx + 0.87, ty + 0.23, 17)
      const holo: Point[] = [
        [hx, hy - 12],
        [hx + 6, hy - 6],
        [hx, hy],
        [hx - 6, hy - 6],
      ]
      c.save()
      c.shadowColor = '#71e2c4'
      c.shadowBlur = 4
      poly(holo, '#82dfbeaa')
      c.restore()
      poly([holo[0], holo[3], holo[2], [hx, hy - 5]], '#c9f9cf')
      rect(Math.round(hx) - 1, Math.round(hy) + 2, 2, 2, '#b4f2cb')
    } else {
      desk(x - 0.54, y - 0.84, 1.12, lit, index)
    }
    // Underfoot marker stays visible around each character.
    flat(x - 0.25, y - 0.17, 0.54, 0.45, 2, '#47645e')
    flat(x - 0.26, y + 0.22, 0.53, 0.045, 2, lit ? '#ffce72' : '#a7af8a')
  }
  crate(0.62, 5.02, 0.78, 0.62)
  crate(8.16, 4.25, 0.62, 0.54)
  // Open loading ramp, tread lines and two amber safety bollards on the near rim.
  for (let i = 0; i < 3; i++) {
    box(7.26, deckY + i * 0.15, 1.1, 0.18, -11, 13 - i * 4, alloy)
    flat(7.26, deckY + i * 0.15 + 0.13, 1.1, 0.04, 2 - i * 4, '#b2b69b')
  }
  for (const x of [7.13, 8.47]) {
    box(x, deckY - 0.18, 0.12, 0.15, 2, 6, ink)
    box(x, deckY - 0.18, 0.12, 0.15, 8, 3, brass)
  }
}

// The crew share the same sprite sheet and retain recognisable silhouettes at 1× scale.
const body = [
  '     ddddddd    ',
  '   ddLLLLLLLdd  ',
  '  dLLsssssLLLsd ',
  ' dLLsssssSSSSSsd',
  ' dLskkkkkkkkkSsd',
  ' dLkvvvvvvvvkSsd',
  ' dLkvEEvvEEvkSsd',
  ' drkvvvvvvvvkSsd',
  '  drkkkkkkkkrSd ',
  '   drrrrrrrrSd  ',
  '    ddssssd d   ',
  '  dddssLLssdd   ',
  ' dLsdsskksSdLsd ',
  ' dssdsseesSdssd ',
  ' drrdrrrrrSdrrd ',
  '  dd ddddd  dd  ',
  '    dssdssd     ',
  '    drrddrrd    ',
  '   dkkkdkkkd    ',
]
const decorations: Record<Agent['id'], string[]> = {
  lead: ['      ee        ', '      rr        ', '     LLss       '],
  architect: ['   LL      LL   ', '   ss      ss   ', '    ss    ss    '],
  frontend: ['  L          L  ', '  LL        LL  ', '   LL      LL   '],
  backend: ['          EE    ', '          rr    ', '         ss     '],
  qa: ['     EEE        ', '     EEE        ', '      ss        '],
  review: ['            L   ', '          LLs   ', '         Lss    '],
  delivery: ['    EE   EE     ', '     r   r      ', '     ss ss      '],
}

function paintPortrait(canvas: HTMLCanvasElement, agent: Agent) {
  const c = canvas.getContext('2d')
  if (!c) return
  const swatch: Record<string, string> = {
    d: '#192f37',
    k: '#11282f',
    v: '#29454b',
    s: agent.color,
    S: '#597572',
    L: '#e3dcc1',
    r: '#476367',
    E: '#d8f8d4',
    e: '#ecc879',
  }
  c.clearRect(0, 0, 16, 22)
  const rows = [...decorations[agent.id], ...body]
  for (const [y, row] of rows.entries())
    for (const [x, pixel] of [...row].entries()) {
      if (!swatch[pixel]) continue
      c.fillStyle = swatch[pixel]
      c.fillRect(x, y, 1, 1)
    }
}

export function Portrait({ agent }: { agent: Agent }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (ref.current) paintPortrait(ref.current, agent)
  }, [agent])
  return <canvas className="crew-sprite portrait" width={16} height={22} aria-hidden="true" ref={ref} />
}

export function CommandRoom({ task, selectAgent }: { task?: Task; selectAgent: (agent: Agent) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const active = agents
    .filter((a) => roleState(task, a.id) === 'running')
    .map((a) => a.id)
    .join(',')
  useEffect(() => {
    const c = ref.current?.getContext('2d')
    if (c) drawRoom(c, new Set(active.split(',')))
  }, [active])
  return (
    <div className="operations-room">
      <div className="operations-deck">
        <canvas className="operations-art" ref={ref} width={WIDTH} height={HEIGHT} aria-hidden="true" />
        {agents.map((agent) => {
          const [x, y] = project(...posts[agent.id], 3)
          const status = roleState(task, agent.id)
          const label = agent.name + '，' + agent.role + '，' + roleLabels[status]
          const style = {
            '--crew-color': agent.color,
            left: (x / WIDTH) * 100 + '%',
            top: (y / HEIGHT) * 100 + '%',
            zIndex: Math.round(y),
          } as CSSProperties
          return (
            <button
              type="button"
              key={agent.id}
              className="operations-post"
              data-state={status}
              aria-label={label}
              title={label}
              style={style}
              onClick={() => selectAgent(agent)}
            >
              <Portrait agent={agent} />
              <span className="operations-tag">
                <i />
                {agent.name}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
