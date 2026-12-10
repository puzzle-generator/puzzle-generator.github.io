// Rotate only the short free ends of a shared junction. The displacement
// vanishes with zero derivative at the end of the affected arc. A spatial
// index verifies every changed segment before accepting a correction.
export function polishJunctions({p,groups},degrees=72){
 const target=degrees*Math.PI/180,turn=2*Math.PI,byVertex=new Map
 const grid=new Map,incident=new Map,unit=.18
 const X=a=>p[2*a],Y=a=>p[2*a+1]
 function cells([a,b],fn){
   const x0=Math.floor(Math.min(X(a),X(b))/unit),x1=Math.floor(Math.max(X(a),X(b))/unit)
   const y0=Math.floor(Math.min(Y(a),Y(b))/unit),y1=Math.floor(Math.max(Y(a),Y(b))/unit)
   for(let i=x0;i<=x1;i++)for(let j=y0;j<=y1;j++)if(fn(i+16384*j))return true
 }
 function add(e){
   cells(e,k=>{if(!grid.has(k))grid.set(k,new Set);grid.get(k).add(e)})
 }
 const cross=(a,b,c)=>(X(b)-X(a))*(Y(c)-Y(a))-(Y(b)-Y(a))*(X(c)-X(a))
 function conflict([a,b],[c,d]){
   if(a===c||a===d||b===c||b===d)return false
   if(Math.max(X(a),X(b))<Math.min(X(c),X(d))||Math.max(X(c),X(d))<Math.min(X(a),X(b))||
      Math.max(Y(a),Y(b))<Math.min(Y(c),Y(d))||Math.max(Y(c),Y(d))<Math.min(Y(a),Y(b)))return false
   return cross(a,b,c)*cross(a,b,d)<=0&&cross(c,d,a)*cross(c,d,b)<=0
 }
 for(const {row,type} of groups){
   for(let j=1;j<row.length;j++){
     const e=[row[j-1],row[j]]
     add(e)
     for(const i of e){
       if(!incident.has(i))incident.set(i,[])
       incident.get(i).push(e)
     }
   }
   for(const reverse of [false,true]){
     const a=reverse?row.at(-1):row[0]
     if(!byVertex.has(a))byVertex.set(a,[])
     byVertex.get(a).push({row,reverse,type})
   }
 }
 const angle=(i,j)=>Math.atan2(Y(j)-Y(i),X(j)-X(i))
 const report={adjusted:0,limited:0,fixed:0}
 for(const [a,list] of byVertex){
   if(list.length!==3)continue
   const rays=list.map(({row,reverse,type})=>{
     const path=reverse?row.slice().reverse():row
     const phi=angle(a,path[1])
     return {path,phi,to:phi,free:!type&&path.length>2}
   }).sort((x,y)=>x.phi-y.phi)
   // Project the three cyclic gaps. A constrained endpoint is never rotated.
   let fixedShort=false
   for(let j=0;j<20;j++){
     let change=0
     for(let h=0;h<3;h++){
       const r=rays[h],s=rays[(h+1)%3]
       const gap=s.to-r.to+(h===2?turn:0),miss=target-gap
       if(miss<=1e-8)continue
       if(!r.free&&!s.free){fixedShort=true;continue}
       const delta=miss/(r.free+s.free)
       if(r.free)r.to-=delta
       if(s.free)s.to+=delta
       change+=miss
     }
     if(change<1e-8)break
   }
   if(fixedShort)report.fixed++
   const adjust=rays.filter(r=>r.free&&Math.abs(r.to-r.phi)>1e-6)
   if(!adjust.length)continue
   const x=X(a),y=Y(a)
   for(const ray of adjust){
     const {path}=ray
     let arc=0
     ray.distances=path.map((v,i)=>{
       if(i)arc+=Math.hypot(X(v)-X(path[i-1]),Y(v)-Y(path[i-1]))
       return arc
     })
   }
   let success=false
   for(const reach of [.20,.135,.075,.06,.04,.02]){
     const updates=[],touch=new Set
     for(const {path,distances,phi,to} of adjust){
       const start=distances[1],len=Math.min(reach,distances.at(-1)-start)
       if(len<1e-9)continue
       for(let j=1;j<path.length-1;j++){
         const t=(distances[j]-start)/len
         if(t>=1)break
         const v=path[j],rot=(to-phi)*(1-t)**2*(1+2*t)
         const c=Math.cos(rot),s=Math.sin(rot),u=X(v)-x,w=Y(v)-y
         updates.push([v,X(v),Y(v),x+u*c-w*s,y+u*s+w*c,path[j-1],path[j+1]])
         for(const e of incident.get(v))touch.add(e)
       }
     }
     if(!updates.length)break
     for(const e of touch)cells(e,k=>{grid.get(k).delete(e)})
     for(const [v,,,u,w] of updates){p[2*v]=u;p[2*v+1]=w}
     // Reject new pinches immediately behind the adjusted tip.
     let bad=updates.some(([v,,,,,j,k])=>Math.cos(angle(v,j)-angle(v,k))>.52)
     const changed=[...touch]
     if(!bad)bad=changed.some((e,h)=>cells(e,k=>{
       for(const other of grid.get(k)||[])if(conflict(e,other))return true
     })||changed.some((d,k)=>h<k&&conflict(e,d)))
     if(bad)for(const [v,oldX,oldY] of updates){p[2*v]=oldX;p[2*v+1]=oldY}
     for(const e of touch)add(e)
     if(!bad){report.adjusted++;success=true;break}
   }
   if(!success)report.limited++
 }
 return report
}
