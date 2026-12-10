import {polishJunctions} from './polish.js'
// Smooth each shared cut once. Reject a proposed corner cut if a nonincident
// segment touches its swept triangle. Only free, non-junction vertices move.
export function finish(input,passes=input.alignment>=14?0:input.style==='Coil'?3:2){
 let {groups,tiles,p}=input
 // Reduce corner rounding continuously as the user increases axis alignment.
 const rounding=(input.style==='Coil'?.125:.19)*(1-Math.min(1,Math.max(0,(input.alignment??0)/14)))
 for(let pass=0;pass<passes;pass++){
   const n=p.length/2,xy=[...p],lookup=new Map,grid=new Map,links=[],unit=.21
   const idx=(x,y)=>x+16384*y
   function visit(x,y,u,v,fn){
     for(let i=Math.floor(x/unit);i<=Math.floor(u/unit);i++)
       for(let j=Math.floor(y/unit);j<=Math.floor(v/unit);j++)if(fn(idx(i,j)))return true
   }
   const cross=(a,b,c)=>(p[2*b]-p[2*a])*(p[2*c+1]-p[2*a+1])-(p[2*b+1]-p[2*a+1])*(p[2*c]-p[2*a])
   function tri(a,b,c,d){
     const x=cross(a,b,d),y=cross(b,c,d),z=cross(c,a,d)
     return (x>=0&&y>=0&&z>=0)||(x<=0&&y<=0&&z<=0)
   }
   const intersects=(a,b,c,d)=>cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0
   for(let {row} of groups)for(let j=1;j<row.length;j++){
     let a=row[j-1],b=row[j],x=p[a*2],y=p[a*2+1],u=p[b*2],v=p[b*2+1]
     visit(Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v),k=>{
       if(!grid.has(k))grid.set(k,[])
       grid.get(k).push([a,b])
     })
   }
   groups=groups.map(({row,type})=>{
     if(type)return {row,type}
     const next=[row[0]]
     for(let j=1;j<row.length;j++){
       let a=row[j-1],b=row[j],c=row[j+1],mid=xy.length/2
       xy.push((p[2*a]+p[2*b])/2,(p[2*a+1]+p[2*b+1])/2)
       lookup.set(a*n+b,mid);lookup.set(b*n+a,mid)
       next.push(mid,b)
       if(c===undefined)continue
       let x=p[2*a],y=p[2*a+1],u=p[2*b],v=p[2*b+1],w=p[2*c],z=p[2*c+1]
       const hit=visit(Math.min(x,u,w),Math.min(y,v,z),Math.max(x,u,w),Math.max(y,v,z),key=>{
         for(let [i,h] of grid.get(key)||[]){
           if(i===b||h===b)continue
           if(i===a||h===a||i===c||h===c){
             if(tri(a,b,c,i===a||i===c?h:i))return true
           }else if(tri(a,b,c,i)||tri(a,b,c,h)||intersects(a,c,i,h))return true
         }
       })
       if(!hit){xy[2*b]=(1-2*rounding)*u+rounding*(x+w);xy[2*b+1]=(1-2*rounding)*v+rounding*(y+z)}
     }
     return {row:next,type}
   })
   tiles=tiles.map(rings=>rings.map(row=>{
     let path=[]
     for(let j=0;j<row.length;j++){
       const a=row[j],b=row[(j+1)%row.length],mid=lookup.get(a*n+b)
       path.push(a);if(mid!==undefined)path.push(mid)
     }
     return path
   }))
   p=new Float64Array(xy)
 }
 if(p===input.p)p=p.slice()
 const result={p,groups,tiles}
 result.polish=polishJunctions(result,input.angle??72)
 return result
}
export function geometry(g){
 return {p:new Float64Array(g.points.flat()),tiles:g.tiles,groups:g.rods.map(([a,b,type])=>({row:[a,b],type}))}
}
export function length(frame,type){
 let total=0;const p=frame.p
 for(const group of frame.groups){
   if(type!==undefined&&group.type!==type)continue
   const row=group.row
   for(let i=1;i<row.length;i++){
     const a=row[i-1]*2,b=row[i]*2
     total+=Math.hypot(p[a]-p[b],p[a+1]-p[b+1])
   }
 }
 return total
}
export function output(frame,g,height,layers){
 const k=height/g.H,w=k*g.W,p=frame.p
 const num=x=>Number(x.toFixed(6))
 let svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+num(w)+'mm" height="'+height+'mm" viewBox="0 0 '+num(w)+' '+height+'" fill="none" stroke-width="0.1" stroke-linecap="round" stroke-linejoin="round">\n'
 for(let [id,label,color] of [[0,'seams','#0000ff'],[2,'artwork','#008000'],[1,'outline','#ff0000']]){
   let rows=frame.groups.filter(h=>h.type===id).map(g=>g.row),adj=new Map,done=new Set
   if(!rows.length)continue
   rows.forEach((r,i)=>{for(let v of [r[0],r.at(-1)]){if(!adj.has(v))adj.set(v,[]);adj.get(v).push(i)}})
   svg+='<g id="'+label+'" stroke="'+(layers?color:'#000')+'">\n'
   function walk(start,i){
     let a=start,pts=[]
     while(!done.has(i)){
       done.add(i);let r=rows[i]
       if(r[0]!==a)r=r.slice().reverse()
       for(let j=0;j<r.length-1;j++)pts.push(r[j])
       a=r.at(-1)
       const next=adj.get(a)
       if(next.length!==2)break
       i=next[0]===i?next[1]:next[0]
     }
     if(a!==start)pts.push(a)
     svg+='<path d="M'+pts.map(j=>num(p[2*j]*k)+' '+num(p[2*j+1]*k)).join('L')+(a===start?'Z':'')+'"/>\n'
   }
   for(let [v,edges] of adj)if(edges.length!==2)for(let i of edges)if(!done.has(i))walk(v,i)
   rows.forEach((r,i)=>{if(!done.has(i))walk(r[0],i)})
   svg+='</g>\n'
 }
 return svg+'</svg>'
}
