import {scatter} from './scatter.js'
import {roadData} from './road.js'
import {CHUNK,setActiveRoute,setRouteOrigin,ensureInfiniteCoverage} from './route.js'
import {casters,soilTile} from './soil.js'

const supports=new Map()
let routeGen=0
function keep(index,items){
  if(!supports.has(index))supports.set(index,casters(items))
  return supports.get(index)
}

if(typeof self!=='undefined')self.onmessage=({data})=>{
  const {kind,index,gen=routeGen}=data
  if(kind==='route'){
    routeGen=gen
    supports.clear()
    setActiveRoute(data.mapId||'europe',{
      worldTour:Boolean(data.worldTour),
      seed:data.seed||0,
      buffers:data.buffers||null,
      tunnels:data.tunnels, bridges:data.bridges, towns:data.towns, creeks:data.creeks, forests:data.forests,
      originX:data.originX||0, originZ:data.originZ||0,
    })
    if(!data.buffers && data.horizonD)ensureInfiniteCoverage(data.horizonD)
    return
  }
  if(kind==='origin'){
    routeGen=gen
    setRouteOrigin(data.ox||0, data.oz||0)
    supports.clear()
    return
  }
  if(kind==='extend'){
    ensureInfiniteCoverage(data.horizonD||0)
    return
  }
  if(gen!==routeGen)return
  if(kind==='soil'){
    const dataOut=soilTile(index,k=>supports.get(k)??keep(k,scatter(k)))
    self.postMessage({kind,index,gen,data:dataOut},[dataOut.pixels.buffer])
  }else if(kind==='grove'){
    const dataOut=scatter(index)
    for(const k of supports.keys())if(Math.abs(k-index)>12)supports.delete(k)
    keep(index,dataOut)
    self.postMessage({kind,index,gen,data:dataOut},[dataOut.buffer])
  }else{
    ensureInfiniteCoverage(index*CHUNK)
    const dataOut=roadData(index*CHUNK)
    const buffers=[]
    for(const {packet} of dataOut)for(const value of Object.values(packet)){
      if(ArrayBuffer.isView(value))buffers.push(value.buffer)
    }
    self.postMessage({kind,index,gen,data:dataOut},buffers)
  }
}
