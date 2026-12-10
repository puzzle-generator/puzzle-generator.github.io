import {defaults} from './rules.js'
import {Delaunay} from './vendor.js'
export function rng(seed){return ()=>{seed|=0; seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296}}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),mix=(a,b,t)=>[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]
function project(p,a,b){
 const x=b[0]-a[0],y=b[1]-a[1]
 return Math.min(1,Math.max(0,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)))
}
function winding(p,l){
 let count=0
 for(let i=0,j=l.length-1;i<l.length;j=i++){
   const a=l[j],b=l[i]
   if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])count+=a[1]<b[1]?1:-1
 }
 return count
}
function solidLetterMask(field,W,H){
 const rings=field.paths.map(path=>{
   let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
   for(const [x,y] of path){
     left=Math.min(left,x);right=Math.max(right,x)
     top=Math.min(top,y);bottom=Math.max(bottom,y)
   }
   return {path,left,right,top,bottom}
 })
 return ([x,y])=>{
   const p=[(x-W*field.x)/(H*field.size),(y-H*field.y)/(H*field.size)]
   let sum=0
   for(const r of rings)if(p[0]>=r.left&&p[0]<=r.right&&p[1]>=r.top&&p[1]<=r.bottom)sum+=winding(p,r.path)
   return sum!==0
 }
}
function grid(W,H,opt,rules){
 const {tile,seed,noiseScale=1}=opt,noise=opt.noise/100,random=rng(seed)
 const valid=p=>Array.isArray(p)&&p.length===2&&p.every(Number.isFinite)&&Math.abs(p[0])<W+512&&Math.abs(p[1])<H+512
 const warp=p=>{
   const v=rules.warp(p,noise,seed,noiseScale)
   if(!valid(v))throw Error('Warp must return a finite [x, y] coordinate.')
   return v
 }
 function voronoi(sites){
   if(!Array.isArray(sites)||!sites.length||sites.length>16000||!sites.every(valid))
     throw Error('Pass an array of up to 16,000 finite [x, y] sites to voronoi().')
   const v=Delaunay.from(sites).voronoi([-4,-4,W+4,H+4]),edges=[]
   for(const poly of v.cellPolygons())for(let j=1;j<poly.length;j++){
     let a=poly[j-1],b=poly[j]
     if(a[0]<b[0]||a[0]===b[0]&&a[1]<b[1])edges.push([a,b])
   }
   return edges
 }
 const edges=rules[tile]({width:W,height:H,noise,noiseScale,seed,random,warp,voronoi})
 if(!Array.isArray(edges)||!edges.length||edges.length>50000)
   throw Error('Return a nonempty array of up to 50,000 edges.')
 let cells=0
 for(const e of edges){
   if(!Array.isArray(e)||e.length!==2||!e.every(valid))
     throw Error('Each edge needs two finite endpoints, [[x1, y1], [x2, y2]].')
   cells+=(1+Math.abs(e[0][0]-e[1][0]))*(1+Math.abs(e[0][1]-e[1][1]))
   if(cells>500000)throw Error('Too many long edges. Simplify the grid.')
 }
 return edges.filter(([a,b])=>Math.min(a[0],b[0])<=W&&Math.min(a[1],b[1])<=H&&Math.max(a[0],b[0])>=0&&Math.max(a[1],b[1])>=0)
}
// Node intersections once. Endpoints with the same key are a single graph vertex.
function node(segments){
 const cells=new Map,points=[],idx=new Map,arcs=new Map
 function vertex(p){
   const key=Math.round(p[0]*1e6)+','+Math.round(p[1]*1e6)
   if(!idx.has(key)){idx.set(key,points.length);points.push(p)}
   return idx.get(key)
 }
 let tests=0
 for(let e of segments){
   let {a,b}=e,dx=b[0]-a[0],dy=b[1]-a[1]
   e.knots=[[0,vertex(a)],[1,vertex(b)]]
   for(let x=Math.floor(Math.min(a[0],b[0]));x<=Math.max(a[0],b[0]);x++)
    for(let y=Math.floor(Math.min(a[1],b[1]));y<=Math.max(a[1],b[1]);y++){
     let key=65536*x+y,bucket=cells.get(key)
     if(!bucket)cells.set(key,bucket=[])
     for(let f of bucket){
       if(f.seen===e)continue
       f.seen=e
       if(++tests>5000000)throw Error('Too many overlapping segments. Simplify the SVG.')
       let sx=f.b[0]-f.a[0],sy=f.b[1]-f.a[1],u=f.a[0]-a[0],v=f.a[1]-a[1],den=dx*sy-dy*sx
       if(Math.abs(den)<1e-13){
         if(Math.abs(u*dy-v*dx)<1e-11){
           for(let [g,h] of [[e,f],[f,e]])for(let p of [g.a,g.b]){
             const t=project(p,h.a,h.b)
             if(dist(p,mix(h.a,h.b,t))<1e-7)h.knots.push([t,vertex(p)])
           }
         }
       }else{
         let t=(u*sy-v*sx)/den,z=(u*dy-v*dx)/den
         if(t>=-1e-8&&z>=-1e-8&&t<=1+1e-8&&z<=1+1e-8){
           let j=vertex(mix(a,b,t))
           e.knots.push([t,j]);f.knots.push([z,j])
         }
       }
     }
     bucket.push(e)
   }
 }
 for(let e of segments){
   const k=e.knots.sort((a,b)=>a[0]-b[0])
   for(let j=1;j<k.length;j++){
     const a=k[j-1][1],b=k[j][1]
     if(a===b)continue
     const key=Math.min(a,b)*1e6+Math.max(a,b)
     const previous=arcs.get(key)
     if(!previous||previous.type<e.type&&(!e.letter||!previous.type))arcs.set(key,{a,b,type:e.type,letter:e.letter})
   }
 }
 return {points,edges:[...arcs.values()]}
}
function faces(pts,edges,inside,seeds){
 const at=Array.from(pts,()=>[]),links=[]
 for(let e of edges){
   const a={i:e.a,j:e.b,e},b={i:e.b,j:e.a,e}
   a.rev=b;b.rev=a;e.left=a;e.right=b
   at[e.a].push(a);at[e.b].push(b);links.push(a,b)
 }
 at.forEach((list,i)=>{
   for(let l of list)l.angle=Math.atan2(pts[l.j][1]-pts[i][1],pts[l.j][0]-pts[i][0])
   list.sort((a,b)=>a.angle-b.angle)
   list.forEach((l,j)=>l.rev.next=list[(j+list.length-1)%list.length])
 })
 const loops=[]
 for(let start of links){
   if(start.face)continue
   let l=start,area=0,len=0,longest=start
   const ring=[],f={ring}
   do{
     let a=pts[l.i],b=pts[l.j]
     l.face=f;ring.push(l.i);area+=a[0]*b[1]-b[0]*a[1]
     const d=dist(a,b)
     if(d>len){longest=l;len=d}
     l=l.next
   }while(l!==start)
   f.area=area/2
   let a=pts[longest.i],b=pts[longest.j],m=mix(a,b,.5)
   f.test=[m[0]-(b[1]-a[1])*1e-6/len,m[1]+(b[0]-a[0])*1e-6/len]
   f.fill=inside(f.test)
   f.insert=area>0&&!f.fill&&seeds.some(p=>winding(p,ring.map(i=>pts[i])))
   loops.push(f)
 }
 return loops
}
export function layout(art,opt,rules=defaults,fields=[]){
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
 for(let l of [...art.fills.flatMap(f=>f.paths),...art.lines])for(let [x,y] of l){
   x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y)
 }
 const H=opt.height/opt.size,unit=H/(y1-y0),W=(x1-x0)*unit
 if(!(W>0&&H>0&&W*H<2100&&W<220&&H<220))throw Error('Choose a larger piece size or a smaller puzzle height.')
 const map=([x,y])=>[(x-x0)*unit,(y-y0)*unit]
 let fills=art.fills.map(f=>({...f,paths:f.paths.map(l=>l.map(map))})),lines=art.lines.map(l=>l.map(map)),seeds=(art.seeds||[]).map(map)
 const inside=p=>fills.some(f=>{
   let n=0;for(let l of f.paths)n+=winding(p,l)
   return f.even?(n&1):n!==0
 })
 let segments=[]
 function add(a,b,type,letter=false){if(dist(a,b)>1e-7)segments.push({a,b,type,letter})}
 function path(l,type){for(let i=1;i<l.length;i++)add(l[i-1],l[i],type)}
 for(let f of fills)for(let l of f.paths)path(l,1)
 for(let l of lines)path(l,2)
 let edges=grid(W,H,opt,rules)
 // Pull a nearby free edge onto each interior stroke end, so it becomes a T.
 for(let l of lines)for(let p of [l[0],l.at(-1)]){
   if(!inside(p)||dist(l[0],l.at(-1))<1e-6)continue
   let closest=Infinity,pick=-1,touches=0
   for(let {a,b} of segments)if(dist(mix(a,b,project(p,a,b)),p)<1e-6)touches++
   if(touches>1)continue
   const u=p===l[0]?l[1]:l.at(-2)
   edges.forEach(([a,b],i)=>{
     const t=project(p,a,b),d=dist(mix(a,b,t),p)
     if(d>.85||d>closest)return
     const cost=d+.25*Math.abs(t-.5)+.5*Math.max(0,...[a,b].map(q=>((q[0]-p[0])*(u[0]-p[0])+(q[1]-p[1])*(u[1]-p[1]))/(dist(q,p)*dist(u,p))-.36))
     if(cost<closest){closest=cost;pick=i}
   })
   if(pick>=0){
     let [[a,b]]=edges.splice(pick,1)
     add(a,p,0);add(p,b,0)
   }
 }
 for(let [a,b] of edges)add(a,b,0)
 for(const {x,y,size,paths} of fields)for(const ring of paths){
   const points=ring.map(([u,v])=>[W*x+H*size*u,H*(y+size*v)])
   for(let i=1;i<points.length;i++){
     const a=points[i-1],b=points[i]
     let enter=0,exit=1
     for(const [k,max] of [[0,W],[1,H]]){
       const d=b[k]-a[k]
       if(!d){if(a[k]<0||a[k]>max)exit=-1;continue}
       const lo=-a[k]/d,hi=(max-a[k])/d
       enter=Math.max(enter,Math.min(lo,hi));exit=Math.min(exit,Math.max(lo,hi))
     }
     if(enter<exit)add(mix(a,b,enter),mix(a,b,exit),2,true)
   }
 }
 let {points:P,edges:E}=node(segments)
 const solidLetters=fields.filter(f=>f.tileInside===false).map(f=>solidLetterMask(f,W,H))
 E=E.filter(e=>{
   let a=P[e.a],b=P[e.b],m=mix(a,b,.5)
   // Clip movable seams and letter outlines at the artwork, including its holes.
   if(!e.type)return inside(m)&&!solidLetters.some(contains=>contains(m))
   if(e.letter)return inside(m)
   const k=1e-6/dist(a,b),x=k*(a[1]-b[1]),y=k*(b[0]-a[0])
   if(!!inside([m[0]+x,m[1]+y])!==!!inside([m[0]-x,m[1]-y])){e.type=1;return true}
   return e.type===2
 })
 const loops=faces(P,E,inside,seeds)
 // Merge clipped fragments and narrow slivers along the broadest movable seam.
 for(let f of loops){f.root=f;f.neighbors=[]}
 let root=f=>{while(f.root!==f)f=f.root;return f}
 for(let e of E){
   const a=e.left.face,b=e.right.face
   if(a===b)continue
   a.neighbors.push([b,e]);b.neighbors.push([a,e])
 }
 for(let f of loops.slice().sort((a,b)=>a.area-b.area)){
   if(!f.fill||f.area<=0||root(f)!==f||f.area>.52)continue
   const perimeter=f.neighbors.reduce((s,[,e])=>s+dist(P[e.a],P[e.b]),0)
   if(f.area>=.2&&2*f.area/perimeter>.095)continue
   let blocked=new Set,weight=new Map
   for(let [g,e] of f.neighbors){
     let b=root(g)
     if(e.type)blocked.add(b)
     else if(b!==f&&b.fill&&b.area>0)weight.set(b,(weight.get(b)||0)+dist(P[e.a],P[e.b]))
   }
   let best=0,choice
   for(let [b,v] of weight)if(!blocked.has(b)&&v/(1+.25*b.area)>best){choice=b;best=v/(1+.25*b.area)}
   if(choice){f.root=choice;choice.area+=f.area;choice.neighbors.push(...f.neighbors)}
 }
 E=E.filter(e=>e.type||root(e.left.face)!==root(e.right.face))
 const final=faces(P,E,inside,seeds)
 const filled=final.filter(f=>f.area>1e-9&&(f.fill||f.insert))
 if(!filled.length)throw Error('No filled regions found. Check the SVG fill rule.')
 const ids=new Map(filled.map((f,i)=>[f,i]))
 const holes=final.filter(f=>f.area<0&&f.fill)
 for(let h of holes){
   let parent=filled.filter(f=>winding(h.test,f.ring.map(i=>P[i]))).sort((a,b)=>a.area-b.area)[0]
   if(parent){(parent.holes??=[]).push(h.ring);ids.set(h,ids.get(parent))}
 }
 let points=[],mapID=new Map
 const id=i=>{if(!mapID.has(i)){mapID.set(i,points.length);points.push(P[i])}return mapID.get(i)}
 let rods=E.map(e=>[id(e.a),id(e.b),e.type,ids.get(e.left.face)??-1,ids.get(e.right.face)??-1])
 const tiles=filled.map(f=>[f.ring,...f.holes||[]].map(r=>r.map(id)))
 const degree=new Uint32Array(points.length)
 for(const [a,b] of rods){degree[a]++;degree[b]++}
 return {points,rods,tiles,W,H,unit:opt.size,seed:opt.seed,openEnds:degree.filter(x=>x===1).length}
}
