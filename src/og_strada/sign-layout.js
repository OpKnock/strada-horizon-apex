// Coordinates in the single 1536 px screen-print atlas, shared by the
// road worker and the painter. The two directions of an arrow use the
// same plate. A reversed U never reverses the winding of the metalwork.
import {sections,finishName,tunnels} from './route.js'

export const atlasSize=1536
const atlasTunnels=(Array.isArray(tunnels)?tunnels:[]).slice(0,10)
export const tunnelCell=i=>15+i
export const shortRun=tunnelCell(atlasTunnels.length)
export const faces=[]
function plate(cell,kind,x,y,width,height,label='',pad=16){
  faces[cell]={cell,kind,x,y,width,height,label,pad}
}
plate(1,'chevron',0,0,384,384)
faces[0]=faces[1]
plate(2,'warning',384,0,384,384)
plate(8,'warning',768,0,384,384)
plate(3,'warning',1152,0,384,384)
plate(4,'speed',0,384,320,336,'60')
plate(5,'speed',320,384,320,336,'80')
plate(7,'tunnel',640,384,384,336)
const destinations=[...(Array.isArray(sections)?sections:[]).slice(1,6).map(s=>s?.name??''),finishName??''].filter(Boolean)
for(const [i,name] of destinations.entries()){
  plate(9+i,'direction',i%2*768,832+Math.floor(i/2)*232,768,232,String(name).toUpperCase())
}
// Twelve narrow inserts, including a surveyed length for each gallery.
const inserts=[[6,'3 km'],...atlasTunnels.map((t,i)=>[tunnelCell(i),(Array.isArray(t)?Math.round((t[1]??0)-(t[0]??0)):0)+' m']),[shortRun,'300 m']]
for(const [i,[cell,label]] of inserts.entries()){
  const x=i<6?1024+(i%2)*256:(i-6)*256
  const y=i<6?384+Math.floor(i/2)*112:720
  plate(cell,'distance',x,y,256,112,label,10)
}
