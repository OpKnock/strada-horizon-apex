import * as WorkerModule from './scatter-worker.js?worker&inline'
import {scatter} from './scatter.js'
import {roadData} from './road.js'
import {soilTile,casters} from './soil.js'
import {CHUNK,activeRoute} from './route.js'

// A single worker for both the roadway and its vegetation. One packet in
// flight keeps the queue bounded when drivers jump between distant sectors.
export class Landscape {
  road=new Map()
  grove=new Map()
  soil=new Map()
  gen=0
  constructor(){
    try{
      const SceneryWorker=WorkerModule.default
      this.worker=typeof Worker==='function'?new SceneryWorker():null
      if(!this.worker)return
      this.worker.onmessage=({data:{kind,index,gen=0,data}})=>{
        if(gen!==this.gen)return
        this.busy=false
        if(this.contains(kind,index)&&!this[kind].has(index))this[kind].set(index,data)
        this.advance()
      }
      this.worker.onerror=()=>{this.worker?.terminate();this.worker=null}
    }catch{this.worker=null}
  }
  ahead=13
  forest=9
  rear=7
  dir=1
  resetRoute(mapId,opts={}){
    this.gen++
    this.road.clear()
    this.grove.clear()
    this.soil.clear()
    this.next=[]
    this.at=undefined
    if(this.worker){
      this.busy=false
      const pkt=activeRoute.exportTransferPacket()
      this.worker.postMessage({
        kind:'route',gen:this.gen,mapId,worldTour:Boolean(opts.worldTour),seed:opts.seed||activeRoute.seed,horizonD:activeRoute.length,
        buffers:pkt.buffers,tunnels:pkt.tunnels,bridges:pkt.bridges,towns:pkt.towns,creeks:pkt.creeks,forests:pkt.forests,
        originX:pkt.originX,originZ:pkt.originZ,
      },pkt.transfer)
    }
  }
  syncOrigin(ox,oz){
    this.gen++
    this.road.clear()
    this.grove.clear()
    this.soil.clear()
    this.next=[]
    this.at=undefined
    if(this.worker){
      this.busy=false
      this.worker.postMessage({kind:'origin',gen:this.gen,ox,oz})
    }
  }
  syncInfinite(horizonD){
    if(this.worker){
      this.worker.postMessage({kind:'extend',gen:this.gen,horizonD})
    }
  }
  configure(view){
    const road=Math.min(19,view.road+3)
    const forest=Math.min(19,2+Math.ceil((view.forest+14)/CHUNK))
    const rear=view.rear+1
    if(road!==this.ahead||forest!==this.forest||rear!==this.rear){
      this.ahead=road;this.forest=forest;this.rear=rear
      this.at=undefined
      this.next=[]
    }
  }
  contains(kind,index){
    const step=(index-this.at)*this.dir
    if(kind==='soil')return Math.abs(step)<=1
    return step>=-this.rear&&step<=(kind==='grove'?this.forest:this.ahead)
  }
  warm(at,dir=1){
    const sign=dir<0?-1:1
    if(at===this.at&&sign===this.dir)return
    this.at=at
    this.dir=sign
    this.next=[]
    const add=(kind,index)=>this.next.push({kind,index:at+index*sign})
    for(const kind of ['road','grove','soil'])for(const i of this[kind].keys()){
      if(!this.contains(kind,i))this[kind].delete(i)
    }
    // Position changes smaller than one chunk ordinarily enqueue two items.
    for(let i=0;i<=this.ahead;i++){
      add('road',i)
      if(i<=this.forest)add('grove',i)
      if(i<this.rear){add('road',-i-1);add('grove',-i-1)}
      if(i===2){add('soil',0);add('soil',1);add('soil',-1)}
    }
    this.advance()
  }
  advance(){
    if(!this.worker||this.busy)return
    while(this.next.length){
      const job=this.next.shift()
      if(this[job.kind].has(job.index))continue
      this.busy=true
      this.worker.postMessage({...job,gen:this.gen})
      break
    }
  }
  get(kind,index){
    const map=this[kind]
    if(!map.has(index)){
      if(kind==='soil')map.set(index,soilTile(index,k=>casters(this.get('grove',k))))
      else map.set(index,kind==='road'?roadData(index*CHUNK):scatter(index))
    }
    return map.get(index)
  }
}
