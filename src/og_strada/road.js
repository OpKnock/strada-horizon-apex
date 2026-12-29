import * as T from 'three'
import {creekMesh,joinCreek} from './creek.js'
import {railKind} from './rails.js'
import {railEye,railEnds,vergeItems,finishWorks} from './roadworks.js'
import {beamProfile} from './road-hardware.js'
import {nearestJoint} from './bays.js'
import {markers} from './alpine.js'
import {signAt} from './sign-sites.js'
import {erect,finishKit} from './placards.js'
import {cuts} from './scatter.js'
import {tunnelLampColors} from './tunnels-light.js'
import {CHUNK,LENGTH,STAGE,drift,RAIL,PAVE,sidePoint,groundPoint,roadPoint,bank,heading,curve,grade,tunnels,ranges,bridges,towns,noise,random,mix,smooth,clamp,activeMapId,activeBiomeAt,roadHalfWidthAt,laneConfigAt,guardrailOffsetAt} from './route.js'

const V=T.Vector3
const zinc=[.302,.314,.322], black=[.071,.068,.064], concrete=[.507,.478,.421], dark=[.137,.148,.157]
const shoulder=[.291,.253,.207]
export class Batch {
  pos=[]; idx=[]; uv=[]; tone=[]
  vertex(p,u=0,v=0,t=null){
    const i=this.pos.length/3
    this.pos.push(p.x,p.y,p.z)
    this.uv.push(u,v)
    if(t)this.tone.push(t[0],t[1],t[2])
    return i
  }
  quad(a,b,c,d,reverse=false){
    if(reverse)this.idx.push(d,c,a,c,b,a)
    else this.idx.push(a,b,d,b,c,d)
  }
  face(a,b,c,d,t,s=0,e=0){
    const j=this.vertex(a,s,e,t)
    this.vertex(b,s,e,t);this.vertex(c,s,e,t);this.vertex(d,s,e,t)
    this.quad(j,j+1,j+2,j+3)
  }
  box(p,w,h,len,a,t,s=0,e=0){
    const x=Math.cos(a),z=Math.sin(a)
    const v=(u,y,r)=>new V(p.x+x*u*w*.5+z*r*len*.5,p.y+h*.5*y,p.z+z*u*w*.5-x*r*len*.5)
    const b0=v(-1,-1,-1),b1=v(1,-1,-1),b2=v(1,-1,1),b3=v(-1,-1,1)
    const t0=v(-1,1,-1),t1=v(1,1,-1),t2=v(1,1,1),t3=v(-1,1,1)
    this.face(b0,b1,t1,t0,t,s,e);this.face(b1,b2,t2,t1,t,s,e)
    this.face(b2,b3,t3,t2,t,s,e);this.face(b3,b0,t0,t3,t,s,e)
    this.face(t0,t1,t2,t3,t,s,e);this.face(b3,b2,b1,b0,t,s,e)
  }
  packet(){
    if(!this.pos.length)return null
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.pos,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(this.uv,2))
    if(this.tone.length)g.setAttribute('tone',new T.Float32BufferAttribute(this.tone,3))
    g.setIndex(this.idx)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    const sphere=g.boundingSphere
    return {position:g.attributes.position.array,normal:g.attributes.normal.array,
      uv:g.attributes.uv.array,tone:g.attributes.tone?.array,index:g.index.array,
      center:sphere.center.toArray(),radius:sphere.radius}
  }
}
function strip(b,xs,start,end,step,point){
  const n=xs.length
  for(let d=start;d<=end;d+=step){
    for(let i=0;i<n;i++){
      const index=b.vertex(point(d,xs[i]),xs[i],d)
      if(i&&d>start)b.quad(index-n-1,index-n,index,index-1)
    }
  }
}
function ribbon(b,d,l,h,l2,h2,t,metal=0,glow=0,n=2){
  const course=metal>.8?1:metal===0?-1:0
  if(course){
    const j=b.vertex(roadPoint(d,l,h),course*(2048+d),h,t)
    b.vertex(roadPoint(d,l2,h2),course*(2048+d),h2,t)
    b.vertex(roadPoint(d+n,l2,h2),course*(2048+d+n),h2,t)
    b.vertex(roadPoint(d+n,l,h),course*(2048+d+n),h,t)
    b.quad(j,j+1,j+2,j+3)
  }else b.face(roadPoint(d,l,h),roadPoint(d,l2,h2),roadPoint(d+n,l2,h2),roadPoint(d+n,l,h),t,metal,glow)
}
// A distant barrier still follows every 2 m bend and keeps every post
// and beacon. Reuse its exact top and bottom vertices and welded seams
// when the W-profile ridges occupy less than one pixel.
function span(b,a,bottom,top){
  const j=a+4*bottom,k=a+4*top
  b.contour.push(j,k+1,j+3,k+1,k+2,j+3)
}
function silhouettePost(b){
  const j=b.pos.length/3-24
  // Back and side faces remain double sided from either direction.
  b.contour.push(j,j+1,j+3,j+1,j+2,j+3,j+4,j+5,j+7,j+5,j+6,j+7)
}
function guardrail(b,d,s){
  const start=b.pos.length/3
  const x=s*guardrailOffsetAt(d)
  const p=beamProfile
  for(let i=1;i<p.length;i++){
    const [l,h]=p[i-1],[k,z]=p[i]
    ribbon(b,d,x+s*l,h,x+s*k,z,i===6?[.178,.177,.167]:i===11?[.436,.438,.433]:zinc,.89)
  }
  span(b,start,1,3)
  span(b,start,4,7)
  span(b,start,8,10)
  if(d%4===0){
    const a=heading(d)
    b.box(roadPoint(d,x+s*.134,.344),.128,.971,.096,a,zinc,.31)
    silhouettePost(b)
    b.box(roadPoint(d,x+s*.108,.792),.192,.042,.125,a,zinc,.74)
    for(const z of [.512,.748]){
      b.box(roadPoint(d,x-s*.014,z),.022,.031,.039,a,zinc,.88)
    }
    if(d%12===0)railEye(b,d,s)
  }
}
function handrail(b,d){
  const start=b.pos.length/3
  const wood=[.337,.243,.164],x=4.675
  // A low larch parapet, with split planks and overlapping iron shoes.
  ribbon(b,d,x-.07,.384,x-.07,.519,wood,-1)
  ribbon(b,d,x-.07,.519,x-.057,.533,wood,-1)
  ribbon(b,d,x-.057,.533,x+.059,.533,wood,-1)
  ribbon(b,d,x+.059,.533,x+.066,.381,wood,-1)
  span(b,start,0,0)
  span(b,start,1,2)
  if(d%4===0&&railKind(d-2,1)===2){
    const a=heading(d)
    const p=(u,y,v=0)=>roadPoint(d+v,x+u,y)
    b.box(p(.118,.283),.141,.674,.143,a,wood,-1)
    silhouettePost(b)
    b.box(p(.118,.138),.16,.104,.167,a,dark,.587)
    b.box(p(.118,.616),.152,.026,.153,a,zinc,.88)
    b.box(p(-.08,.46),.018,.034,.034,a,zinc,.7)
    if(d%8===0){
      b.box(p(.117,.635,-.089),.091,.191,.025,a,black,.186)
      silhouettePost(b)
      b.box(p(.117,.656,-.109),.066,.117,.012,a,[.86,.072,.044],.4,.603)
      silhouettePost(b)
    }
  }
}
function biomeTunnelArch(b,d){
  const hw=roadHalfWidthAt(d)+1.05
  const hWall=4.4, hTop=6.2
  const bCfg=activeBiomeAt(d)
  const rockCol=bCfg.desertSand>.5?[.38,.27,.19]:[.20,.21,.24]
  const ribCol=bCfg.desertSand>.5?[.28,.20,.14]:[.13,.14,.16]
  const segs=8
  for(let i=0;i<segs;i++){
    const a0=Math.PI*(i/segs), a1=Math.PI*((i+1)/segs)
    const x0=Math.cos(a0)*hw, y0=Math.sin(a0)*hTop*.82+hWall*.18
    const x1=Math.cos(a1)*hw, y1=Math.sin(a1)*hTop*.82+hWall*.18
    ribbon(b,d,x0,Math.max(0,y0),x1,Math.max(0,y1),rockCol,0)
  }
  // Ribbed concrete ring & warm glowing ceiling sodium strip every 8 m
  if(d%8===0){
    const a=heading(d)
    const lampCol=bCfg.id==='japan'?[.92,.96,1.]:[1.,.78,.42]
    b.box(roadPoint(d,0,hTop*.96),1.6,.18,2.2,a,lampCol,0,.95)
    b.box(roadPoint(d,-hw+.22,2.1),.32,4.2,.45,a,ribCol,0)
    b.box(roadPoint(d,hw-.22,2.1),.32,4.2,.45,a,ribCol,0)
  }
}
function biomeHighwayHardware(b,d){
  const map=activeMapId()
  if(map==='europe'&&d<24000)return
  const hw=roadHalfWidthAt(d)
  const lm=laneConfigAt(d)
  const bCfg=activeBiomeAt(d)
  const a=heading(d)
  const k=Math.abs(curve(d))

  // --- EUROPE (24–132 km: Stelvio, Furka, Amalfi pastel cliff villas & Riviera Autostrada gantries) ---
  if(bCfg.id==='europe'&&d>=24000){
    if(ranges(d,towns)&&d%24===0){
      const side=(Math.floor(d/24)%2===0)?1:-1
      const bx=side*(hw+5.4)
      const pastel=[[0.86,0.68,0.52],[0.82,0.56,0.44],[0.88,0.82,0.68],[0.76,0.62,0.58]][Math.floor(d/24)%4]
      b.box(roadPoint(d,bx,3.2),5.4,6.4,6.8,a,pastel,.05)
      b.box(roadPoint(d,bx,6.6),6.2,.55,7.4,a,[.62,.28,.18],.1)
      b.box(roadPoint(d,bx-side*2.72,4.4),.16,1.1,2.6,a,[1.,.82,.52],0,.72)
    }
    if(lm>=3&&d%160===0){
      const poleX=hw+1.15, spanW=hw*2+2.6, topY=6.8
      b.box(roadPoint(d,-poleX,topY*.5),.42,topY,.42,a,zinc,.7)
      b.box(roadPoint(d,poleX,topY*.5),.42,topY,.42,a,zinc,.7)
      b.box(roadPoint(d,0,topY),spanW,.58,.46,a,zinc,.6)
      b.box(roadPoint(d,0,topY-.15),5.6,1.1,.22,a,[.08,.44,.28],.2,.75)
    }
    return
  }

  // --- JAPAN: Authentic Machiya houses, Torii gates, vending machines, convex mirrors & C1 gantries ---
  if(bCfg.id==='japan'){
    // Orange-rimmed convex hairpin mirror on sharp blind bends
    if(k>0.011&&d%24===0){
      const side=Math.sign(curve(d)||1)
      const mx=-side*(hw+0.95)
      b.box(roadPoint(d,mx,1.35),.12,2.7,.12,a,zinc,.75)
      b.box(roadPoint(d,mx,2.62),.88,.88,.14,a,[.95,.38,.06],.3,.25)
      b.box(roadPoint(d,mx-side*.06,2.62),.68,.68,.06,a,[.82,.86,.92],.95,.1)
    }
    // Bright vermilion Torii gate framing mountain overlook turnouts
    if(d%320===0&&lm<=2){
      const side=d%640===0?1:-1
      const tx=side*(hw+4.6)
      const red=[.88,.12,.09], darkBase=[.14,.14,.16]
      b.box(roadPoint(d,tx-2.1,2.6),.38,5.2,.38,a,red,.2)
      b.box(roadPoint(d,tx+2.1,2.6),.38,5.2,.38,a,red,.2)
      b.box(roadPoint(d,tx-2.1,.45),.52,.9,.52,a,darkBase,.1)
      b.box(roadPoint(d,tx+2.1,.45),.52,.9,.52,a,darkBase,.1)
      b.box(roadPoint(d,tx,5.35),6.6,.48,.58,a,red,.2)
      b.box(roadPoint(d,tx,5.68),7.2,.24,.66,a,darkBase,.2)
      b.box(roadPoint(d,tx,4.35),5.4,.32,.34,a,red,.2)
    }
    // Authentic Machiya mountain homes & shops (charred cedar, white plaster, kawara tiled roof, glowing shoji & chochin lanterns)
    if(ranges(d,towns)&&d%24===0){
      const side=(Math.floor(d/24)%2===0)?1:-1
      const bx=side*(hw+5.8)
      const yaw=a
      const yakisugi=[.11,.10,.09], plaster=[.82,.79,.73], kawara=[.17,.19,.22]
      const shoji=[1.,.72,.34], chochin=[.96,.18,.12]
      b.box(roadPoint(d,bx,1.65),5.2,3.3,6.8,yaw,yakisugi,.1)
      b.box(roadPoint(d,bx,4.45),5.6,2.4,7.2,yaw,plaster,.05)
      // Overhanging curved dark kawara tile eaves
      b.box(roadPoint(d,bx,3.35),6.2,.22,7.6,yaw,kawara,.2)
      b.box(roadPoint(d,bx,5.95),6.8,.48,8.2,yaw,kawara,.25)
      b.box(roadPoint(d,bx,6.42),4.2,.52,7.8,yaw,kawara,.2)
      // Warm glowing amber shoji lattice windows facing the road
      const faceX=bx-side*2.72
      b.box(roadPoint(d,faceX,1.6),.18,1.5,3.2,yaw,shoji,0,.85)
      b.box(roadPoint(d,faceX,4.4),.18,1.2,2.8,yaw,shoji,0,.78)
      // Hanging emissive red-and-white chochin lanterns
      b.box(roadPoint(d,faceX-side*.42,2.55),.32,.46,.32,yaw,chochin,0,.95)
      b.box(roadPoint(d+1.2,faceX-side*.42,2.55),.32,.46,.32,yaw,[.98,.94,.86],0,.92)
    }
    // Glowing roadside Vending Machine clusters near towns/laybys
    if(ranges(d,towns)&&d%48===0){
      const vx=hw+1.55
      b.box(roadPoint(d,vx,1.05),.72,2.0,1.1,a,[.92,.95,1.],.15,.92)
      b.box(roadPoint(d+1.3,vx,1.05),.72,2.0,1.1,a,[.94,.24,.22],.15,.88)
      b.box(roadPoint(d,vx-.32,1.12),.12,1.4,.85,a,[.65,.94,1.],0,.98)
    }
    // Overhead illuminated expressway steel gantry (4-lane Bayshore sections)
    if(lm>=3&&d%140===0){
      const poleX=hw+1.15, spanW=hw*2+2.6, topY=6.8
      b.box(roadPoint(d,-poleX,topY*.5),.42,topY,.42,a,zinc,.7)
      b.box(roadPoint(d,poleX,topY*.5),.42,topY,.42,a,zinc,.7)
      b.box(roadPoint(d,0,topY),spanW,.58,.46,a,zinc,.6)
      b.box(roadPoint(d,-hw*.38,topY-.15),3.8,1.15,.22,a,[.08,.48,.34],.2,.75)
      b.box(roadPoint(d,hw*.38,topY-.15),3.8,1.15,.22,a,[.08,.42,.68],.2,.75)
      b.box(roadPoint(d,0,topY+.32),spanW*.85,.12,.14,a,[.92,.96,1.],0,.9)
    }
  }

  // --- MIDDLE EAST: Twin-arm warm 3000K floodlights, oasis Date Palms, Arabian pavilions & lit skyline ---
  if(bCfg.desertSand>.5){
    // Twin-arm warm 3000K highway floodlight masts (3-lane & 4-lane sections)
    if(lm>=2&&d%44===0){
      const side=(Math.floor(d/44)%2===0)?1:-1
      const mx=side*(hw+1.05), topY=8.2
      b.box(roadPoint(d,mx,topY*.5),.26,topY,.26,a,zinc,.65)
      b.box(roadPoint(d,mx-side*1.45,topY),3.0,.16,.18,a,zinc,.7)
      b.box(roadPoint(d,mx-side*2.55,topY-.12),.78,.14,.46,a,[1.,.80,.46],0,.98)
    }
    // Procedural Date Palm clusters strictly near canyon oasis pockets (towns zones)
    if(ranges(d,towns)&&d%20===0){
      const side=(Math.floor(d/20)%2===0)?1:-1
      const px=side*(hw+5.2), trunkCol=[.36,.24,.15], frondCol=[.28,.44,.22]
      const h=6.5+(d%3)*1.1
      b.box(roadPoint(d,px,h*.5),.42,h,.42,a,trunkCol,0)
      for(let f=0;f<5;f++){
        const fa=a+f*(TAU/5)
        b.box(roadPoint(d,px+Math.cos(fa)*1.3,h+.15),2.8,.22,.58,fa,frondCol,0)
      }
    }
    // Modern geometric flat-roof Arabian desert rest pavilion
    if(ranges(d,towns)&&d%80===0){
      const px=hw+9.2, stoneCol=[.78,.64,.48], shadeCol=[.54,.40,.28]
      b.box(roadPoint(d,px,2.2),8.0,.42,10.5,a,stoneCol,.08)
      b.box(roadPoint(d,px,4.4),9.2,.36,11.8,a,stoneCol,.1)
      b.box(roadPoint(d,px-3.6,2.2),.52,4.4,.52,a,shadeCol,.05)
      b.box(roadPoint(d,px+3.6,2.2),.52,4.4,.52,a,shadeCol,.05)
      b.box(roadPoint(d,px-3.4,4.2),2.2,.14,9.8,a,[1.,.78,.42],0,.85)
    }
    // Distant lit desert city skyline silhouettes on 4-lane dune highway
    if(lm>=3&&d%180===0){
      const sx=-hw-78
      for(let t=0;t<4;t++){
        const th=38+((d+t*37)%62)
        b.box(roadPoint(d,sx-t*16,th*.5),11,th,11,a,[.14,.14,.18],.3,.12)
        b.box(roadPoint(d,sx-t*16,th+.8),8,1.6,8,a,[1.,.82,.52],0,.82)
      }
    }
  }
}
function fixtures(b,g,d){

  const tunnel=ranges(d,tunnels,4)
  const bridge=ranges(d,bridges,3)
  const village=ranges(d,towns)
  const isEur=activeMapId()==='europe'&&d<24000
  const hw=roadHalfWidthAt(d)
  if(tunnel&&!isEur){
    biomeTunnelArch(b,d)
  }
  if(!tunnel){
    const pins=b.idx.length
    markers(b,d)
    for(let i=pins;i<b.idx.length;i++)b.contour.push(b.idx[i])
    for(const side of [-1,1]){
      const kind=isEur?railKind(d,side):1
      if(!kind)continue
      const first=b.pos.length/3
      if(kind===2)handrail(b,d)
      else guardrail(b,d,side)
      b.rails??=[]
      b.endNodes??=[]
      b.endNodes.push(railEnds(b,d,side,kind))
      b.rails.push(d,kind===2?2:side,first,b.pos.length/3)
    }
    if(!isEur&&bridge){
      ribbon(b,d,-hw-.42,-.06,-hw-.42,.92,concrete)
      ribbon(b,d,hw+.42,-.06,hw+.42,.92,concrete)
    }
    if(!bridge){
      const edge=b.pos.length/3
      ribbon(b,d,hw+.10,-.061,hw+.10,.086,concrete)
      ribbon(b,d,hw+.10,.086,hw+.118,.107,concrete)
      ribbon(b,d,hw+.118,.107,hw+.366,.124,concrete)
      ribbon(b,d,hw+.366,.124,hw+.375,-.05,shoulder)
      span(b,edge,0,0)
      span(b,edge,1,2)
    }
    if(!isEur)biomeHighwayHardware(b,d)
    if(isEur){
      const marker=signAt(d)
      if(marker)erect(g,marker)
      if(!village&&!bridge)vergeItems(b,d)
    }
  }
}

// Match the wet specular lobe across chunk boundaries. At a join the
// tangent must be computed from the same survey on both sides, rather
// than from one triangle ending there or one beginning there.
function crownNormals(packet){
  const p=new V(),q=new V(),edge=new V()
  const {uv,normal}=packet
  for(let i=0;i<uv.length;i+=2){
    const l=uv[i],d=uv[i+1],a=heading(d)
    roadPoint(d-1,l,0,p)
    roadPoint(d+1,l,0,q)
    q.sub(p)
    edge.set(Math.cos(a),bank(d)-.00234*l,Math.sin(a))
    edge.cross(q).normalize().toArray(normal,i*1.5)
  }
}
function vergePoint(d,l){
  const p=groundPoint(d,l)
  if(Math.abs(l)<=6.25&&ranges(d,tunnels,4))p.y=Math.min(p.y,roadPoint(d,l,-.068).y)
  return p
}

// The shoulder continues through the streaming cuts. Use a central
// difference at each open edge so diffuse and wet highlights match too.
function joinBanks(packet,start,end){
  const across=new V(),along=new V()
  const n=cuts.length,m=(1+CHUNK/2)*n
  for(const s of [-1,1])for(const d of [start,end]){
    const row=(s<0?0:m)+(d===start?0:m-n)
    const points=cuts.map(l=>vergePoint(d,s*l))
    for(let i=0;i<n;i++){
      const lo=Math.max(0,i-1),hi=Math.min(n-1,i+1)
      const l=s*cuts[i]
      across.subVectors(points[hi],points[lo]).multiplyScalar(s)
      along.subVectors(vergePoint(d+2,l),vergePoint(d-2,l))
      across.cross(along).normalize().toArray(packet.normal,3*(row+(s<0?n-1-i:i)))
    }
  }
}

export function roadData(start){
  const end=start+CHUNK
  const data=[]
  const isEur=activeMapId()==='europe'&&start<24000
  const b=new Batch(),hill=new Batch(),road=new Batch(),sig=new Batch()
  road.lane=[]
  b.contour=[]
  const eurCols=[-4.585,-3.96,-2.36,0,2.36,3.96,4.585]
  const nCols=7
  for(let d=start;d<=end;d+=2){
    const hw=roadHalfWidthAt(d)
    const lm=laneConfigAt(d)
    const cols=isEur?eurCols:[-hw-.335,-hw+.06,-hw*.52,0,hw*.52,hw-.06,hw+.335]
    for(let i=0;i<nCols;i++){
      const l=cols[i]
      const index=road.vertex(roadPoint(d,l,-.00117*l*l),l,d)
      road.lane.push(hw,lm)
      if(i&&d>start)road.quad(index-nCols-1,index-nCols,index,index-1)
    }
  }
  // Paint lamp tint into the vertices across each tunnel threshold. The
  // road ahead already has its own exposure when viewed through a portal.
  for(let d=start;d<=end;d+=2){
    const t=ranges(d,tunnels,3)
    const span=ranges(d,bridges)
    const seam=span&&nearestJoint(span,d)===d
    const rgb=t?tunnelLampColors[Math.max(0,tunnels.indexOf(t))%tunnelLampColors.length]:black
    const weight=t?smooth(-3,4,Math.min(d-t[0],t[1]-d)):0
    for(let i=0;i<nCols;i++)road.tone.push(seam?-1:rgb[0]*weight,rgb[1]*weight,rgb[2]*weight)
  }
  for(const s of [-1,1]){
    const offsets=cuts.slice()
    if(s<0)offsets.reverse()
    strip(hill,offsets.map(v=>s*v),start,end,2,(d,l)=>{
      // Expand terrain shoulder offset smoothly to hug 1/2/3/4-lane road edges
      const hw=roadHalfWidthAt(d)
      const shift=isEur?0:s*Math.max(0,hw-PAVE)
      const adjL=Math.abs(l)<=28?l+shift:l
      hill.tone.push(isEur?drift(d,l)*3.2258:0,0,0)
      return vergePoint(d,adjL)
    })
  }
  for(let i=start;i<end;i+=2)fixtures(b,sig,i)
  if(isEur&&start<5296&&end>3688){
    const stream=new Batch()
    creekMesh(stream,start,end)
    const packet=stream.packet()
    if(packet)data.push({name:'stream',packet:joinCreek(packet,start,end)})
  }
  for(const [batch,name] of [[road,'road'],[hill,'hill'],[b,'hard'],[sig,'sign']]){
    const packet=name==='sign'?finishKit(batch):name==='hard'?finishWorks(batch):batch.packet()
    if(name==='road'&&packet){
      crownNormals(packet)
      packet.laneInfo=new Float32Array(batch.lane)
    }
    if(name==='hill'&&packet)joinBanks(packet,start,end)
    if(packet)data.push({name,packet})
  }
  return data
}

export function corridor(start,materials,data=roadData(start)){
  const g=new T.Group()
  g.name='Strada • '+start+' m'
  for(const {name,packet} of data){
    const geometry=new T.BufferGeometry()
    for(const key of ['position','normal','uv','tone','laneInfo']){
      if(packet[key])geometry.setAttribute(key,new T.BufferAttribute(packet[key],(key==='uv'||key==='laneInfo')?2:3))
    }
    if(name==='hard'){
      geometry.setAttribute('enamel',new T.BufferAttribute(new Uint8Array(4*geometry.attributes.position.count),4,true))
      if(packet.rails){
        g.userData.rails=packet.rails
        g.userData.endNodes=packet.endNodes
      }
      g.userData.works=geometry
      g.userData.worksCount=packet.far
      g.userData.worksFull=packet.index.length
    }
    if(packet.contour){
      const index=new packet.index.constructor(packet.index.length+packet.contour.length)
      index.set(packet.index);index.set(packet.contour,packet.index.length)
      g.userData.contour=packet.contour.length
      geometry.setIndex(new T.BufferAttribute(index,1))
      geometry.setDrawRange(0,packet.index.length)
    }else geometry.setIndex(new T.BufferAttribute(packet.index,1))
    geometry.boundingSphere=new T.Sphere(new V().fromArray(packet.center),packet.radius)
    const mesh=new T.Mesh(geometry,materials[name])
    mesh.name=name
    if(name==='road')g.userData.asphalt=packet.position
    if(name==='sign'){
      mesh.userData.far=packet.far
      g.userData.panel=mesh.geometry
      g.userData.farCount=packet.far
    }
    mesh.userData.own=true
    mesh.layers.set(name==='road'?1:name==='stream'?4:0)
    mesh.renderOrder=name==='road'?-3:name==='hill'?8:0
    g.add(mesh)
    if(name==='hill'&&materials.bankDepth){
      // Geometry and transforms are shared. Its single owner is mesh.
      const z=new T.Mesh(geometry,materials.bankDepth)
      z.name='Near bank depth'
      z.layers.set(9);z.renderOrder=-5
      z.visible=false
      g.userData.bankDepth=z
      g.add(z)
    }
  }
  return g
}
