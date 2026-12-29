import {Vector3, MathUtils} from 'three'
import {MAP_SECTIONS, resolveBiome} from './biomes.js'

export const {clamp,lerp}=MathUtils
export const mix=lerp
export const TAU=Math.PI*2
export const STAGE=4000, CHUNK=80, PAVE=4.25, RAIL=4.68
export const STEP=2 // 2 m compact typed-array sample resolution (~2.3 MB for 140 km!)
export const REBASE_DIST_M=3000

export const MAP_LENGTHS = {
  europe: 132000,     // Grand Alpine & Riviera Tour (~60 min)
  japan: 136000,      // Kurokaze Grand Touge & Wangan (~60 min)
  middleEast: 140000, // Jebel Al-Noor & Empty Quarter (~60 min)
  infinite: 24000,    // Initial streaming bootstrap (grows endlessly)
}

export const LANE_HALF_WIDTHS = {
  1: 2.4,  // 1-lane (4.8 m)
  2: 4.1,  // 2-lane (8.2 m)
  3: 5.9,  // 3-lane (11.8 m asymmetric passing climb)
  4: 8.0,  // 4-lane (16.0 m divided highway)
}

export const EUROPE_SECTIONS = MAP_SECTIONS.europe
export const EUROPE_TUNNELS = [[1472,1648],[5352,5512],[7112,7352],[10400,10560],[12912,13128],[14800,14944],[16312,16720],[19040,19144],[21136,21336],[22960,23152]]
export const EUROPE_BRIDGES = [[712,1032],[2896,3128],[5896,6080],[8936,9312],[11304,11576],[14104,14456],[17832,18144],[19712,19928],[20600,20976],[22520,22704],[23592,23792]]
export const EUROPE_TOWNS = [[2096,2392],[3248,3520],[7792,8544],[9632,9920],[10720,11112],[12128,12400],[15304,15648],[18640,18840],[21456,21920],[23232,23472]]
export const EUROPE_CREEKS = [[3720,4676],[4968,5264]]
export const EUROPE_FORESTS = [[185,593],[1100,1440],[1730,1920],[2512,2776],[3696,5312],[5528,5856],[6224,7056],[7384,7624],[9440,9592],[11592,11960],[12600,12880],[13296,13904],[15016,15208],[15920,16200],[18360,18592],[19360,19648],[22064,22416]]

const EUROPE_ELEVATION = [
  [-1700,48],[-200,68],[0,62],[181,55],[530,61],[1130,85],[1600,67],[2270,34],[2690,25],[2970,39],[3500,20],[4040,38],
  [4700,71],[4960,68],[5540,95],[5910,121],[6400,99],[6760,103],[7350,57],[7800,26],[8400,11],[8750,24],[9170,29],[9610,18],[10106,36],[10740,62],[11060,65],[11450,88],[11720,79],[12410,117],
  [13190,174],[13600,185],[14180,217],[14600,198],[15500,267],[15940,289],[16380,322],[16700,338],[17440,354],[18000,326],[18300,301],[18880,278],[19400,242],[19770,214],[20100,222],[20600,184],[21030,163],[21440,135],[22040,119],[22540,83],[23010,75],[23400,47],[23870,58],[24180,65],
  // 24–48 km: Passo dello Stelvio stacked climb
  [28000,145],[32000,240],[36000,340],[42000,420],[48000,465],
  // 48–72 km: Furka Glacier Ridge
  [54000,440],[60000,485],[66000,410],[72000,310],
  // 72–100 km: Amalfi Cliff Villages
  [78000,215],[84000,142],[92000,98],[100000,64],
  // 100–132 km: Riviera Autostrada
  [110000,42],[120000,36],[132000,28],[134000,28],
]
const EUROPE_INIT_HEADING = [[-1700,0],[-440,-.16],[-189,.31],[-76,-.028],[-12,-.009],[5,.007],[73,.395],[105,.48],[190,-.281],[235,-.336],[317,.385],[376,.416],[468,-.174],[552,-.465],[661,.199],[721,.192],[851,-.354],[999,-.196]]

export const ranges=(d,arr,pad=0)=>{
  for(let i=0;i<arr.length;i++){
    const a=arr[i]
    if(d<a[0]-pad)return null
    if(d<=a[1]+pad)return a
  }
  return null
}
export function smooth(a,b,x){
  const f=clamp((x-a)/(b-a),0,1)
  return f*f*(3-2*f)
}
export function blend(d,list,pad){
  const m=ranges(d,list,pad)
  return m?smooth(-pad,0,Math.min(d-m[0],m[1]-d)):0
}
export function random(seed){
  let x=seed|0
  return ()=>{
    x=x+0x6d2b79f5|0
    let t=Math.imul(x^x>>>15,1|x)
    t=t+Math.imul(t^t>>>7,61|t)^t
    return ((t^t>>>14)>>>0)/4294967296
  }
}
function hash(i){
  let k=Math.imul(i^0x51b7028f,0x68e31da4)
  k=Math.imul(k^(k>>>14),0x1b56c4e9)
  return ((k^k>>>13)>>>0)/2147483648-1
}
export function noise(x,z){
  const i=Math.floor(x),j=Math.floor(z),fx=smooth(0,1,x-i),fz=smooth(0,1,z-j)
  const k=i+j*9311
  return mix(mix(hash(k),hash(k+1),fx),mix(hash(k+9311),hash(k+9312),fx),fz)
}
export function timeStr(t){
  if(!(t>=0)||!Number.isFinite(t))return '–:––.–––'
  const ms=Math.floor(t*1000+1e-6)
  return String(Math.floor(ms/60000)).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0')
}
function sampleSpline(points,d,i){
  const [a,y]=points[i], [b,t]=points[i+1], [c,r]=points[Math.max(0,i-1)], [e,q]=points[Math.min(i+2,points.length-1)]
  const f=(d-a)/(b-a)
  const m0=(t-r)*(b-a)/(b-c),m1=(q-y)*(b-a)/(e-a)
  return mix(y,t,f*f*(3-2*f))+f*(1-f)*((1-f)*m0-f*m1)
}

function laneScheduleForMap(mapId, d, seed=0){
  if(mapId==='europe'){
    // 0–24 km: classic Passo Aurelia (exact 4.25 m half-width!)
    if(d < 24000) return { half: PAVE, mode: 1 }
    // 24–48 km: Stelvio stacked hairpins (2 lanes)
    if(d < 48000) return { half: mix(PAVE, LANE_HALF_WIDTHS[2], smooth(24000, 24500, d)), mode: 1 }
    // 48–72 km: Furka Glacier Ridge (2–3 lanes)
    if(d < 72000){
      const t = smooth(54000, 56000, d) * (1 - smooth(68000, 70000, d))
      return { half: mix(LANE_HALF_WIDTHS[2], LANE_HALF_WIDTHS[3], t), mode: t > 0.5 ? 2 : 1 }
    }
    // 72–100 km: Amalfi Cliff Villages (1-lane tight cobblestone alleys <-> 2-lane)
    if(d < 100000){
      const p1 = smooth(76000, 76500, d) * (1 - smooth(83000, 83500, d))
      const p2 = smooth(89000, 89500, d) * (1 - smooth(96000, 96500, d))
      const p = Math.max(p1, p2)
      return { half: mix(LANE_HALF_WIDTHS[2], LANE_HALF_WIDTHS[1], p), mode: p > 0.5 ? 0 : 1 }
    }
    // 100–132 km: Riviera Autostrada (3–4 lane coastal expressway)
    const t4 = smooth(106000, 108000, d)
    const t3 = smooth(100000, 101200, d)
    const hw = t4 > 0 ? mix(LANE_HALF_WIDTHS[3], LANE_HALF_WIDTHS[4], t4) : mix(LANE_HALF_WIDTHS[2], LANE_HALF_WIDTHS[3], t3)
    return { half: hw, mode: t4 > 0.5 ? 3 : 2 }
  }
  if(mapId==='japan'){
    // 0–28 km: Hakone Sakura Turnpike (2 lanes, brief 1-lane shrine bridge)
    if(d < 28000){
      const pinch = smooth(1400, 1800, d) * (1 - smooth(3200, 3600, d))
      return { half: mix(LANE_HALF_WIDTHS[2], LANE_HALF_WIDTHS[1], pinch), mode: pinch > 0.5 ? 0 : 1 }
    }
    // 28–56 km: Irohazaka 48 Hairpins (technical 2 lanes)
    if(d < 56000) return { half: LANE_HALF_WIDTHS[2], mode: 1 }
    // 56–84 km: Misty Shrine Valley (1–2 lane cedar/machiya pass)
    if(d < 84000){
      const pinch = smooth(61000, 61600, d) * (1 - smooth(68000, 68600, d))
      return { half: mix(LANE_HALF_WIDTHS[2], LANE_HALF_WIDTHS[1], pinch), mode: pinch > 0.5 ? 0 : 1 }
    }
    // 84–136 km: Yokohama Bay Bridge & Wangan C1 (3–4 lane neon coastal expressway)
    const t3 = smooth(84000, 85500, d)
    const t4 = smooth(94000, 96500, d)
    const hw = t4 > 0 ? mix(LANE_HALF_WIDTHS[3], LANE_HALF_WIDTHS[4], t4) : mix(LANE_HALF_WIDTHS[2], LANE_HALF_WIDTHS[3], t3)
    return { half: hw, mode: t4 > 0.5 ? 3 : 2 }
  }
  if(mapId==='middleEast'){
    // 0–30 km: Wadi Al-Hamra Red Canyon (2–3 lanes)
    if(d < 30000){
      const w = smooth(12000, 13000, d)
      return { half: mix(LANE_HALF_WIDTHS[2], LANE_HALF_WIDTHS[3], w), mode: w > 0.5 ? 2 : 1 }
    }
    // 30–64 km: Jebel Jais Floodlit Switchbacks (wide banked 3-lane climb)
    if(d < 64000) return { half: LANE_HALF_WIDTHS[3], mode: 2 }
    // 64–100 km: Desert Plateau Sweepers (3–4 lanes)
    if(d < 100000){
      const w = smooth(76000, 78500, d)
      return { half: mix(LANE_HALF_WIDTHS[3], LANE_HALF_WIDTHS[4], w), mode: w > 0.5 ? 3 : 2 }
    }
    // 100–140 km: Al-Noor Oasis & Skyline Expressway (4-lane highway)
    return { half: LANE_HALF_WIDTHS[4], mode: 3 }
  }
  // Infinite Horizon: smoothly cycling 1/2/3/4-lane procedural zones every 1.8 km
  const block = Math.floor((d + 7000 + seed * 31) / 1800)
  const local = ((d + 7000 + seed * 31) % 1800 + 1800) % 1800
  const seq = [2, 3, 2, 1, 2, 4, 3, 4]
  const cur = seq[((block % seq.length) + seq.length) % seq.length]
  const prev = seq[(((block - 1) % seq.length) + seq.length) % seq.length]
  const t = smooth(0, 380, local)
  return { half: mix(LANE_HALF_WIDTHS[prev], LANE_HALF_WIDTHS[cur], t), mode: (t > 0.5 ? cur : prev) - 1 }
}

/**
 * Generates deterministic tunnels / bridges / towns / forests across any [fromD..toD] span.
 */
function populateMacroFeatures(mapId, seed, fromD, toD, target){
  const rng = random(seed ^ Math.imul(Math.floor(fromD / 1000) + 23, 0x27d4eb2d))
  let d = Math.max(fromD, 400)
  while(d < toD - 300){
    const r = rng()
    if(mapId === 'middleEast'){
      if(r < 0.18){ const len = 220 + Math.floor(rng()*280); target.tunnels.push([d, d+len]); d += len + 1800 }
      else if(r < 0.34){ const len = 260 + Math.floor(rng()*320); target.bridges.push([d, d+len]); d += len + 1900 }
      else if(r < 0.52){ const len = 240 + Math.floor(rng()*300); target.towns.push([d, d+len]); d += len + 2100 }
      else d += 1200 + Math.floor(rng()*900)
    } else if(mapId === 'japan'){
      if(r < 0.22){ const len = 180 + Math.floor(rng()*260); target.tunnels.push([d, d+len]); d += len + 1400 }
      else if(r < 0.44){ const len = 240 + Math.floor(rng()*420); target.bridges.push([d, d+len]); d += len + 1400 }
      else if(r < 0.66){ const len = 240 + Math.floor(rng()*360); target.towns.push([d, d+len]); d += len + 1500 }
      else { const len = 700 + Math.floor(rng()*1100); target.forests.push([d, d+len]); d += len + 450 }
    } else {
      if(r < 0.22){ const len = 200 + Math.floor(rng()*320); target.tunnels.push([d, d+len]); d += len + 1400 }
      else if(r < 0.44){ const len = 260 + Math.floor(rng()*380); target.bridges.push([d, d+len]); d += len + 1500 }
      else if(r < 0.64){ const len = 240 + Math.floor(rng()*340); target.towns.push([d, d+len]); d += len + 1600 }
      else { const len = 680 + Math.floor(rng()*980); target.forests.push([d, d+len]); d += len + 450 }
    }
  }
}

/**
 * Memory-efficient 132–140 km Macro-Spline Engine (Float32Array @ 2 m step ≈ 2.3 MB RAM!).
 * Supports O(1) Floating-Origin rebasing every 3,000 m driven.
 */
export class RouteData {
  constructor(mapId='europe', opts={}){
    this.mapId = mapId
    this.isInfinite = mapId === 'infinite'
    this.worldTour = Boolean(opts.worldTour)
    this.seed = (opts.seed | 0) || (mapId === 'japan' ? 0x3b71a9 : mapId === 'middleEast' ? 0x91e425 : mapId === 'infinite' ? 0x70f31d : 0xd66e21)
    this.pad = 1600
    this.padIdx = Math.floor(this.pad / STEP)
    this.length = this.isInfinite ? Math.max(24000, opts.initialLength || 24000) : (MAP_LENGTHS[mapId] || 132000)
    this.size = Math.floor((this.length + this.pad * 2) / STEP) + 6
    this.sections = MAP_SECTIONS[mapId] || MAP_SECTIONS.europe
    this.finishName = mapId === 'japan' ? 'Wangan Gate' : mapId === 'middleEast' ? 'Al-Noor Spire' : mapId === 'infinite' ? 'Horizon' : 'Riviera Finish'
    this.tunnels = []
    this.bridges = []
    this.towns = []
    this.creeks = []
    this.forests = []
    this.originX = 0
    this.originZ = 0
    this.originShifts = 0
    this._hNodes = []
    this._eNodes = []
    this._lastA = 0
    this._lastH = 62
    this._rng = random(this.seed)

    if(opts.buffers){
      // Fast Transferable ArrayBuffer hydrate inside scatter-worker!
      this.X = new Float32Array(opts.buffers.X)
      this.Z = new Float32Array(opts.buffers.Z)
      this.Y = new Float32Array(opts.buffers.Y)
      this.A = new Float32Array(opts.buffers.A)
      this.K = new Float32Array(opts.buffers.K)
      this.S = new Float32Array(opts.buffers.S)
      this.B = new Float32Array(opts.buffers.B)
      this.W = new Float32Array(opts.buffers.W)
      this.L = new Uint8Array(opts.buffers.L)
      this.tunnels = opts.tunnels || []
      this.bridges = opts.bridges || []
      this.towns = opts.towns || []
      this.creeks = opts.creeks || []
      this.forests = opts.forests || []
      this.originX = opts.originX || 0
      this.originZ = opts.originZ || 0
      this.size = this.X.length
      return
    }

    this.X = new Float32Array(this.size)
    this.Z = new Float32Array(this.size)
    this.Y = new Float32Array(this.size)
    this.A = new Float32Array(this.size)
    this.K = new Float32Array(this.size)
    this.S = new Float32Array(this.size)
    this.B = new Float32Array(this.size)
    this.W = new Float32Array(this.size)
    this.L = new Uint8Array(this.size)
    this.buildInitial()
  }

  /** Creates Transferable copies for zero-recompute scatter-worker synchronization. */
  exportTransferPacket(){
    const X = this.X.slice().buffer, Z = this.Z.slice().buffer, Y = this.Y.slice().buffer
    const A = this.A.slice().buffer, K = this.K.slice().buffer, S = this.S.slice().buffer
    const B = this.B.slice().buffer, W = this.W.slice().buffer, L = this.L.slice().buffer
    return {
      buffers: { X, Z, Y, A, K, S, B, W, L },
      transfer: [X, Z, Y, A, K, S, B, W, L],
      tunnels: this.tunnels, bridges: this.bridges, towns: this.towns, creeks: this.creeks, forests: this.forests,
      originX: this.originX, originZ: this.originZ,
    }
  }

  buildInitial(){
    if(this.mapId === 'europe'){
      this.tunnels = EUROPE_TUNNELS.slice()
      this.bridges = EUROPE_BRIDGES.slice()
      this.towns = EUROPE_TOWNS.slice()
      this.creeks = EUROPE_CREEKS.slice()
      this.forests = EUROPE_FORESTS.slice()
      // Add procedural macro features strictly for Europe 24–132 km
      populateMacroFeatures('europe', this.seed, 24400, this.length, this)
      const nodes = EUROPE_INIT_HEADING.slice()
      const rng = random(0xd66e21)
      let d = 999, a = -.196
      while(d < this.length + this.pad + 20){
        let twist = 0.9, spanScale = 1.0
        if(d < 24000){
          const sec = clamp(Math.floor(d / STAGE), 0, 5)
          twist = [.9,.93,.84,1.04,1.16,.90][sec]
          const spanBase = [118,107,132,100,86,111][sec]
          const b = rng()>.73 ? a*.48+(rng()-.5)*.51 : -Math.sign(a||1)*(.15+rng()*.57)*twist
          const span = Math.max(Math.abs(a-b)*spanBase, (74+rng()**2*125)/twist)
          d += span; nodes.push([d, b]); a = b
          if(rng()<.21){ d += 28+26*rng(); a *= .945; nodes.push([d, a]) }
          continue
        }
        if(d < 48000){ twist = 1.32; spanScale = 0.72 }      // Stelvio stacked hairpins
        else if(d < 72000){ twist = 0.88; spanScale = 1.06 } // Furka glacier ridge
        else if(d < 100000){ twist = 1.04; spanScale = 0.92 }// Amalfi cliff villages
        else { twist = 0.34; spanScale = 1.88 }              // Riviera Autostrada
        const b = rng()>.66 ? a*.46+(rng()-.5)*.38*twist : -Math.sign(a||1)*(.14+rng()*.56)*twist
        const span = Math.max(Math.abs(a-b)*106*spanScale, (84+rng()**2*132)*spanScale)
        d += span; nodes.push([d, b]); a = b
      }
      this._integrateNodes(nodes, EUROPE_ELEVATION, (dm) =>
        1.55*Math.sin(.019*dm+.16) + .8*Math.sin(.0083*dm+.51) + .117*Math.sin(dm*.047)
      )
      return
    }

    if(this.mapId === 'japan'){
      this.creeks = []
      populateMacroFeatures('japan', this.seed, 500, this.length, this)
      const elev = [
        [-1700,320],[0,310],[14000,265],[28000,210],     // Hakone Sakura Turnpike
        [42000,140],[56000,82],                          // Irohazaka 48 Hairpins
        [70000,64],[84000,36],                           // Misty Shrine Valley
        [100000,18],[120000,14],[136000,12],[138000,12], // Yokohama Bay & Wangan C1
      ]
      this._buildCustomRoute(elev, (d)=>{
        if(d < 28000) return { twist: 1.05, spanScale: 0.92 } // Hakone Sakura
        if(d < 56000) return { twist: 1.42, spanScale: 0.68 } // Irohazaka 48 hairpins
        if(d < 84000) return { twist: 1.12, spanScale: 0.86 } // Misty shrine valley
        return { twist: 0.36, spanScale: 1.92 }               // Wangan C1 bayshore expressway
      }, (dm)=> 1.35*Math.sin(.017*dm+.2) + .62*Math.sin(.0075*dm+.7))
      return
    }

    if(this.mapId === 'middleEast'){
      this.creeks = []
      populateMacroFeatures('middleEast', this.seed, 500, this.length, this)
      const elev = [
        [-1700,46],[0,52],[15000,98],[30000,175],         // Wadi Al-Hamra Red Canyon
        [46000,295],[64000,388],                          // Jebel Jais Twin-Lit Switchbacks
        [82000,245],[100000,122],                         // Desert Plateau Sweepers
        [118000,56],[140000,42],[142000,42],              // Al-Noor Oasis & Skyline Expressway
      ]
      this._buildCustomRoute(elev, (d)=>{
        if(d < 30000) return { twist: 0.72, spanScale: 1.18 } // Red sandstone canyon
        if(d < 64000) return { twist: 0.96, spanScale: 0.96 } // Banked 3-lane climb
        if(d < 100000) return { twist: 0.56, spanScale: 1.48 }// Golden dune sweepers
        return { twist: 0.28, spanScale: 2.15 }               // 4-lane night desert highway
      }, (dm)=> 1.85*Math.sin(.011*dm+.3) + .88*Math.sin(.0046*dm))
      return
    }

    // Infinite Horizon bootstrap
    this._hNodes = [[-1700, 0], [-200, 0], [0, 0], [220, 0.14]]
    this._eNodes = [[-1700, 60], [-200, 62], [0, 64], [500, 68]]
    this._lastA = 0.14
    this._lastH = 68
    this._rng = random(this.seed)
    populateMacroFeatures('infinite', this.seed, 800, this.length + this.pad, this)
    this._appendSplineNodes(220, this.length + this.pad + 400)
    this._fillRange(0, this.size)
    this._finishDerivatives(0, this.size)
    const ox = this.X[this.padIdx], oz = this.Z[this.padIdx]
    for(let i=0;i<this.size;i++){ this.X[i] -= ox; this.Z[i] -= oz }
  }

  _buildCustomRoute(elevNodes, profileFn, waveFn){
    const nodes = [[-1700,0],[-420,-.08],[-80,0],[40,0],[320,.18]]
    const rng = random(this.seed)
    let d = 320, a = .18
    while(d < this.length + this.pad + 40){
      const {twist, spanScale} = profileFn(d)
      const b = rng()>.68 ? a*.5+(rng()-.5)*.38*twist : -Math.sign(a||1)*(.12+rng()*.52)*twist
      const span = Math.max(Math.abs(a-b)*106*spanScale, (84+rng()**2*132)*spanScale)
      d += span; nodes.push([d, b]); a = b
      if(rng()<.18){ d += (30+28*rng())*spanScale; a *= .94; nodes.push([d, a]) }
    }
    this._integrateNodes(nodes, elevNodes, waveFn)
  }

  _integrateNodes(nodes, elevNodes, waveFn){
    let gi = 0, hi = 0
    for(let i=0;i<this.size;i++){
      const dm = i * STEP - this.pad
      while(gi+1 < nodes.length-1 && dm > nodes[gi+1][0]) gi++
      while(hi+1 < elevNodes.length-1 && dm > elevNodes[hi+1][0]) hi++
      this.A[i] = sampleSpline(nodes, dm, gi)
      this.Y[i] = sampleSpline(elevNodes, dm, hi) + waveFn(dm)
      const {half, mode} = laneScheduleForMap(this.mapId, dm, this.seed)
      this.W[i] = half
      this.L[i] = mode
      if(i>0){
        const theta = (this.A[i-1]+this.A[i])*.5
        const dy = this.Y[i]-this.Y[i-1]
        const len = Math.sqrt(Math.max(0.04, STEP*STEP - dy*dy))
        this.X[i] = this.X[i-1] + Math.sin(theta)*len
        this.Z[i] = this.Z[i-1] - Math.cos(theta)*len
      }
    }
    this._finishDerivatives(0, this.size)
    const ox = this.X[this.padIdx], oz = this.Z[this.padIdx]
    for(let i=0;i<this.size;i++){ this.X[i] -= ox; this.Z[i] -= oz }
  }

  _appendSplineNodes(startD, endD){
    const rng = this._rng
    let d = startD, a = this._lastA
    while(d < endD){
      const sec = Math.floor(d / 3200) % 4
      const twist = [0.72, 1.18, 0.44, 0.94][sec]
      const spanScale = [1.08, 0.80, 1.65, 0.96][sec]
      const b = rng()>.66 ? a*.5+(rng()-.5)*.42*twist : -Math.sign(a||1)*(.14+rng()*.52)*twist
      const span = Math.max(Math.abs(a-b)*102*spanScale, (84+rng()**2*132)*spanScale)
      d += span; this._hNodes.push([d, b]); a = b
    }
    this._lastA = a
    let ed = this._eNodes[this._eNodes.length - 1][0], eh = this._lastH
    while(ed < endD){
      ed += 700 + rng() * 900
      eh = mix(eh, 35 + rng() * 210, 0.42 + rng() * 0.35)
      this._eNodes.push([ed, eh])
    }
    this._lastH = eh
  }

  _fillRange(startIdx, endIdx){
    let gi = 0, hi = 0
    const dm0 = startIdx * STEP - this.pad
    while(gi+1 < this._hNodes.length-1 && dm0 > this._hNodes[gi+1][0]) gi++
    while(hi+1 < this._eNodes.length-1 && dm0 > this._eNodes[hi+1][0]) hi++
    for(let i=startIdx;i<endIdx;i++){
      const dm = i * STEP - this.pad
      while(gi+1 < this._hNodes.length-1 && dm > this._hNodes[gi+1][0]) gi++
      while(hi+1 < this._eNodes.length-1 && dm > this._eNodes[hi+1][0]) hi++
      this.A[i] = sampleSpline(this._hNodes, dm, gi)
      this.Y[i] = sampleSpline(this._eNodes, dm, hi) + 1.4*Math.sin(.016*dm+.2) + .7*Math.sin(.007*dm+.8)
      const {half, mode} = laneScheduleForMap('infinite', dm, this.seed)
      this.W[i] = half
      this.L[i] = mode
      if(i>0){
        const theta = (this.A[i-1]+this.A[i])*.5
        const dy = this.Y[i]-this.Y[i-1]
        const len = Math.sqrt(Math.max(0.04, STEP*STEP - dy*dy))
        this.X[i] = this.X[i-1] + Math.sin(theta)*len
        this.Z[i] = this.Z[i-1] - Math.cos(theta)*len
      }
    }
  }

  _finishDerivatives(startIdx, endIdx){
    const s0 = Math.max(1, startIdx)
    const s1 = Math.min(this.size - 1, endIdx)
    const inv2Step = 0.5 / STEP
    for(let i=s0;i<s1;i++){
      this.S[i] = (this.Y[i+1] - this.Y[i-1]) * inv2Step
      this.K[i] = (this.A[i+1] - this.A[i-1]) * inv2Step
      this.B[i] = clamp((this.A[Math.min(this.size-1, i+8)] - this.A[Math.max(0, i-8)]) * -.114, -.072, .072)
    }
  }

  /**
   * O(1) Floating-Origin World Rebasing every 3,000 m driven (keeps 32-bit WebGL floats razor-sharp!).
   * Deferred on Europe 0..24 km so static .bin Italian landmark packs keep exact native alignment.
   */
  checkAndRebaseOrigin(d){
    if(this.mapId === 'europe' && d < 24000) return false
    const px = this.getAt(this.X, d)
    const pz = this.getAt(this.Z, d)
    if(Math.hypot(px - this.originX, pz - this.originZ) >= REBASE_DIST_M){
      this.originX = px
      this.originZ = pz
      this.originShifts++
      return true
    }
    return false
  }

  ensureCoverage(d){
    if(!this.isInfinite || d < this.length - 4800) return false
    const growBy = 12000
    const oldSize = this.size
    const oldLen = this.length
    this.length += growBy
    this.size = Math.floor((this.length + this.pad * 2) / STEP) + 6
    const growF32 = (arr) => { const n = new Float32Array(this.size); n.set(arr); return n }
    const growU8  = (arr) => { const n = new Uint8Array(this.size); n.set(arr); return n }
    this.X = growF32(this.X); this.Z = growF32(this.Z); this.Y = growF32(this.Y)
    this.A = growF32(this.A); this.K = growF32(this.K); this.S = growF32(this.S); this.B = growF32(this.B)
    this.W = growF32(this.W); this.L = growU8(this.L)
    populateMacroFeatures('infinite', this.seed, oldLen + this.pad, this.length + this.pad, this)
    this._appendSplineNodes(this._hNodes[this._hNodes.length - 1][0], this.length + this.pad + 400)
    this._fillRange(oldSize, this.size)
    this._finishDerivatives(oldSize - 10, this.size)
    return true
  }

  getAt(arr, d){
    const a = clamp((d + this.pad) / STEP, 1, this.size - 3)
    const i = Math.floor(a)
    return mix(arr[i], arr[i+1], a - i)
  }
  halfWidthAt(d){
    if(this.mapId === 'europe' && d < 24000) return PAVE
    return this.getAt(this.W, d)
  }
  laneModeAt(d){
    if(this.mapId === 'europe' && d < 24000) return 1
    const i = Math.floor(clamp((d + this.pad) / STEP, 0, this.size - 1))
    return this.L[i]
  }
  terrainHeight(d, l){
    const hw = this.halfWidthAt(d)
    const b = resolveBiome(this.mapId, d, this.worldTour)
    const isDesert = b.desertSand > 0.5
    if(l < -32 && !isDesert){
      if(l <= -166) return -7
      const edge = this.terrainHeight(d, -32)
      if(edge < 0) return -7
      const wood = blend(d, this.forests, 76)
      const broad = noise(d*.0082, 62.59), bay = noise(d*.021, 19.36)
      const span = clamp(7 + Math.pow(edge, .863)*1.32 + wood*18 + broad*18 + bay*9, 13, 142)
      const x = -l - 32
      const along = noise(d*.052, x*.039) + .47*noise(d*.119, x*.092)
      const f = (x + smooth(0, 22, x)*(along*4.32 + 2.35*noise(d*.155, x*.182))) / span
      const rough = (3.47*along + 7.82*broad + 4.31*bay + 2.64*noise(d*.029, x*.031))*smooth(0, 13, x)
      const rib = 1. - Math.abs(noise(.034*d + x*.006, x*.032))
      const cap = smooth(47, 108, edge)
      const fault = noise(d*.031 + x*.014, 104.31 + x*.022)
      const offset = .107*cap*fault + .041*noise(d*.137, x*.053)
      const front = f + offset*smooth(0, .26, f)
      const scar = .221*smooth(-.04, .261, front) + .493*smooth(.192, .424, front) +
                   .213*smooth(.373, .767, front) + .073*smooth(.61, .931, front)
      const fall = mix(f, scar, .802*cap*smooth(0, 7, x))
      const fluting = (rib - .558)*6.7 + noise(d*.162, x*.263)*2.61
      const base = rough*(1. - smooth(.78, 1.08, f))
      const shoulder = smooth(0, .157, f)*(1. - smooth(.54, 1., f))
      const y0 = edge*(1. - fall) + base + shoulder*(rib*7.9 - 6. + cap*fluting*1.72)
      return mix(clamp(y0, -7, Math.max(6, edge+3)), -7, smooth(107, 134, x))
    }
    const a = Math.max(0, Math.abs(l) - hw)
    const rocky = (noise(d/21, l/9) + .55*noise(d/7, l/3) + .2*noise(d/2, l/1.26)) * Math.min(3.1, .07 + a*.128)
    const viaduct = blend(d, this.bridges, 24)
    const village = blend(d, this.towns, 32)
    const wood = blend(d, this.forests, 76)
    const cliff = blend(d, this.tunnels, 35)
    const gradeBias = this.getAt(this.B, d) * clamp(l, -32, 32)
    let height
    if(isDesert){
      const dune = Math.abs(Math.sin(d * 0.009 + noise(d * 0.004, l * 0.012) * 3.2)) * 10.5
      const canyon = smooth(64000, 72000, d)
      if(l > 0){
        const raw = Math.max(0, a - 1.1) * mix(0.92, 0.24, canyon) + rocky * 1.1 + smooth(.6, 10, a) * cliff * 14
        const strata = Math.floor(raw / 6.5) * 6.5 + smooth(0.35, 0.9, (raw % 6.5) / 6.5) * 6.5
        height = mix(mix(raw, strata, 0.58), dune * smooth(0, 18, a), canyon)
      } else {
        const drop = -Math.max(0, a - 1.6) * mix(0.55, 0.14, canyon) + rocky * 0.65
        height = mix(drop, dune * 0.65 * smooth(0, 18, a) - 1.2, canyon) + smooth(.8, 8, a) * cliff * 12
      }
      const y = this.getAt(this.Y, d) + gradeBias - .038 + smooth(0, .84, a) * height
      return mix(y, Math.min(y - 28, -3), viaduct * 0.72)
    }
    if(l > 0){
      const strength = .87 + .31*Math.cos(d*.021) + .56*noise(d/83, 15)
      height = .043 + Math.max(0, a-.95)*(.78 + .36*strength)*Math.max(.16, strength)
      height += rocky + .14*noise(d*.24, l*.2)
      height += smooth(.6, 10, a)*cliff*11.6
      height = mix(height, Math.max(0, a-14)*1.07 + .01 + rocky*.16, village)
      if(this.mapId === 'europe' && d>3686 && d<5296 && l<21){
        const ext = blend(d, this.creeks, 31)
        if(ext>0){
          const end = 10.84 + 1.38*noise(d*.034, 932) + .516*noise(d*.093, 388)
          const channel = smooth(5.03, 6.55, l)*(1 - smooth(end-1.62, end+.57, l))
          const flood = this.getAt(this.Y, d + 1.538*Math.sin(.45*d) + .171*Math.sin(1.34*d)) - .388 + this.getAt(this.B, d)*5.25 - this.getAt(this.Y, d) - gradeBias - .44 + rocky*.212
          const rise = .113 + Math.max(0, l-end)*(.87 + strength*.722) + rocky*.678
          const slope = mix(rise, height, smooth(end+2.35, 20., l))
          height = mix(height, mix(slope, flood, channel), ext*smooth(4.93, 5.51, l))
        }
      }
    } else {
      const slope = 1.09 + .35*noise(d*.009, 52)
      height = .01 - Math.max(0, a-1.11)*slope + rocky
      height = mix(height, Math.max(0, a-1.32)*(.35 + noise(d*.019, 42)*.32) + rocky*1.29, wood*.98)
      height = mix(height, .01 + rocky*.11 - Math.max(0, a-14)*1.17, village*.78)
      height = mix(height, Math.max(0, a-.33)*1.41 + rocky + 11*smooth(.8, 8, a), cliff)
    }
    const y = this.getAt(this.Y, d) + gradeBias - .038 + smooth(0, .84, a)*height + (this.mapId==='europe' ? drift(d, l) : 0)
    const west = smooth(10, 32, -l)
    let notch = viaduct
    if(west && ranges(d, this.bridges, 56)){
      const swale = blend(d, this.bridges, 39 + 12*noise(d*.038, l*.147))
      notch = mix(viaduct, swale, west)
    }
    let final = mix(y, Math.min(-3, y-51), notch)
    if(l > 25){
      const p = sidePoint(d, l)
      const n = noise(p.x*.006, p.z*.006)
      const far = this.getAt(this.Y, d) + 10 + Math.min(126, l*.433)*(.68 + .56*n) + noise(d*.019, l*.052)*6
      final = mix(final, far, smooth(25, 84, l))
    }
    if(l < -29) final -= (-(l+29)/54)*Math.max(0, final+5)*.81
    return final
  }
}

export let activeRoute = new RouteData('europe')
export let LENGTH = activeRoute.length
export let sections = activeRoute.sections
export let finishName = activeRoute.finishName
export let tunnels = activeRoute.tunnels
export let bridges = activeRoute.bridges
export let towns = activeRoute.towns
export let creeks = activeRoute.creeks
export let forests = activeRoute.forests

function syncBindings(route){
  activeRoute = route
  LENGTH = route.length
  sections = route.sections
  finishName = route.finishName
  tunnels = route.tunnels
  bridges = route.bridges
  towns = route.towns
  creeks = route.creeks
  forests = route.forests
}

export function setActiveRoute(mapId='europe', opts={}){
  const route = new RouteData(mapId, opts)
  syncBindings(route)
  return route
}
export function setRouteOrigin(ox, oz){
  activeRoute.originX = ox
  activeRoute.originZ = oz
}
export function checkRebaseOrigin(d){
  return activeRoute.checkAndRebaseOrigin(d)
}
export function ensureInfiniteCoverage(d){
  if(!activeRoute.isInfinite) return false
  const grown = activeRoute.ensureCoverage(d)
  if(grown) LENGTH = activeRoute.length
  return grown
}
export const activeMapId = () => activeRoute.mapId
export const isInfiniteMode = () => activeRoute.isInfinite
export const isWorldTourMode = () => activeRoute.worldTour
export const activeBiomeAt = (d) => resolveBiome(activeRoute.mapId, d, activeRoute.worldTour)
export const roadHalfWidthAt = (d) => activeRoute.halfWidthAt(d)
export const roadWidthAt = (d) => activeRoute.halfWidthAt(d) * 2
export const laneConfigAt = (d) => activeRoute.laneModeAt(d)
export const guardrailOffsetAt = (d) => activeRoute.halfWidthAt(d) + 0.43

export function stageAt(d){
  for(let i=sections.length-1;i>=0;i--){
    if(d >= sections[i].start) return i
  }
  return 0
}
export const heading = d => activeRoute.getAt(activeRoute.A, d)
export const grade = d => activeRoute.getAt(activeRoute.S, d)
export const altitude = d => activeRoute.getAt(activeRoute.Y, d)
export const curve = d => activeRoute.getAt(activeRoute.K, d)
export const bank = d => activeRoute.getAt(activeRoute.B, d)
export function roadPoint(d, l=0, h=0, target=new Vector3()){
  const a = heading(d)
  return target.set(
    activeRoute.getAt(activeRoute.X, d) - activeRoute.originX + l*Math.cos(a),
    activeRoute.getAt(activeRoute.Y, d) + h + l*bank(d),
    activeRoute.getAt(activeRoute.Z, d) - activeRoute.originZ + l*Math.sin(a)
  )
}
export function direction(d, target=new Vector3()){
  const a = heading(d)
  return target.set(Math.sin(a), grade(d), -Math.cos(a)).normalize()
}
export function sidePoint(d, l, h=0, target=new Vector3()){
  const limited = clamp(l, -32, 32)
  roadPoint(d, limited, h, target)
  target.x += l - limited
  return target
}
export const creekExtent = d => activeRoute.mapId === 'europe' && d < 24000 ? blend(d, creeks, 31) : 0
export const creekWidth = d => 10.84 + 1.38*noise(d*.034, 932) + .516*noise(d*.093, 388)
export const creekHead = d => altitude(d + 1.538*Math.sin(.45*d) + .171*Math.sin(1.34*d)) - .388 + bank(d)*5.25
export function drift(d, l){
  if(activeRoute.mapId !== 'europe' || d<16732 || d>18344) return 0
  const width = Math.abs(l)
  if(width<4.53 || width>8.38) return 0
  const verge = smooth(4.53, 5.25, width)*(1 - smooth(5.41, 8.38, width))
  const line = smooth(16732, 16926, d)*(1 - smooth(17980, 18344, d))*(1 - blend(d, bridges, 35))
  const pile = noise(d*.056, Math.sign(l)*8 + .047*width) + .313*noise(d*.311, l*.651)
  return (.023 + .287*smooth(-.223, .794, pile))*line*verge
}
export function terrainHeight(d, l){
  return activeRoute.terrainHeight(d, l)
}
export function groundPoint(d, l, h=0){
  const v = sidePoint(d, l)
  v.y = terrainHeight(d, l) + h
  return v
}
export function tunnelShade(d){
  const m = ranges(d, tunnels, 9)
  return m ? smooth(-7, 9, Math.min(d - m[0], m[1] - d)) : 0
}

const previewCache = new Map()
const previewRouteCache = new Map()
/**
 * Computes a real normalized 2D SVG spline silhouette directly from the route's true X/Z table!
 * Caches both the temporary RouteData per mapId and the downsampled polyline string (max 120 pts).
 */
export function getPreviewPath(mapId, startM=0, endM=24000, samples=44){
  const n = Math.max(2, Math.min(120, Math.round(samples)))
  const key = `${mapId}:${startM}:${endM}:${n}`
  if(previewCache.has(key)) return previewCache.get(key)
  let route = activeRoute.mapId === mapId && endM <= activeRoute.length ? activeRoute : previewRouteCache.get(mapId)
  if(!route){
    route = new RouteData(mapId)
    previewRouteCache.set(mapId, route)
  }
  const maxD = Math.min(endM, route.length)
  const minD = clamp(startM, 0, Math.max(0, maxD - 100))
  const xs = [], zs = []
  let loX = Infinity, hiX = -Infinity, loZ = Infinity, hiZ = -Infinity
  for(let i=0;i<n;i++){
    const d = mix(minD, maxD, i / (n - 1))
    const x = route.getAt(route.X, d)
    const z = route.getAt(route.Z, d)
    xs.push(x); zs.push(z)
    if(x<loX)loX=x; if(x>hiX)hiX=x; if(z<loZ)loZ=z; if(z>hiZ)hiZ=z
  }
  const span = Math.max(1, hiX - loX, hiZ - loZ)
  const cx = (loX + hiX) * 0.5, cz = (loZ + hiZ) * 0.5
  let path = ''
  for(let i=0;i<n;i++){
    const px = 60 + ((xs[i] - cx) / span) * 94
    const py = 60 + ((zs[i] - cz) / span) * 94
    path += `${i===0?'M':'L'}${px.toFixed(1)},${py.toFixed(1)}`
  }
  previewCache.set(key, path)
  return path
}
