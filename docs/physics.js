import {styles} from './styles.js'
import {rng} from './layout.js'
import {defaults} from './rules.js'

// Allocate the complete mesh before iteration one. An integer multiplier
// sets the scale of the velocity filter.
function subdivisions(params){
 return Math.max(1,Math.floor(params.density??1))
}
function divisions(len,type,params){
 const {growth}=params
 const base=Math.max(1,Math.ceil(len*(type?6:5.6*growth)))
 if(type)return base
 const density=subdivisions(params),scale=(params.density??1)/density
 const count=Math.max(base,Math.round(len*(params.detail||0)))
 return density*Math.max(1,Math.round(count*scale))
}
export function growthFraction(style){
 return style==='Coil'?320/596:.79
}
export function pointCount(g,params){
 let n=g.points.length
 for(const [a,b,type] of g.rods){
   const [x,y]=g.points[a],[u,v]=g.points[b]
   n+=divisions(Math.hypot(u-x,v-y),type,params)-1
 }
 return n
}
export function simulation(g,params,rules=defaults){
 const density=subdivisions(params)
 const angle=params.angle??72
 const targetAngle=Math.min(115,angle+13)*Math.PI/180
 const {growth,bend,curl,clearance,repel,head,steps}=params
 const coil=params.style==='Coil',growSteps=steps*growthFraction(params.style)
 const rnd=rng(g.seed+73),points=g.points.slice(),groups=[],edgeMap=new Map(),fixed=new Set
 let pairId=(a,b)=>a*1000000+b
 const edges=[],chains=[],arcs=[],samples=[]
 let rateSum=0,freeRods=0
 const pattern=rules.pattern===defaults.pattern?(styles[params.style]?.pattern||defaults.pattern):rules.pattern
 for(let [a,b,type,i,j] of g.rods){
    let [x,y]=points[a],[u,v]=points[b],len=Math.hypot(u-x,v-y)
    if(type){fixed.add(a);fixed.add(b)}
    const n=divisions(len,type,params)
    let row=[a]
    for(let k=1;k<n;k++){let id=points.length;if(type)fixed.add(id);row.push(id);points.push([x+(u-x)*k/n,y+(v-y)*k/n])}
    row.push(b)
    edgeMap.set(pairId(a,b),row.slice(0,-1));edgeMap.set(pairId(b,a),row.slice(1).reverse())
    let sign=rnd()<.5?1:-1
    const rate=coil&&!type ? .88+.24*rnd() : 1
    if(!type){rateSum+=rate;freeRods++}
    for(let k=0;k<n;k++){
      const dist=(Math.min(k,n-1-k)+.5)*len/n
      edges.push([row[k],row[k+1],type,len/n,dist,rate])
    }
    if(!type){
      const amp=(.55+.65*rnd())*sign
      const bowAmplitude=coil?(rnd()<.5?len*amp:0):amp
      for(let k=1;k<n;k++){
        const idx=row[k]
        samples[idx]={u:k/n,sign,span:len,tx:(u-x)/len,ty:(v-y)/len,variation:(Math.abs(amp)-.55)/.65,
          baseX:points[idx][0],baseY:points[idx][1],junction:false,index:idx,x:0,y:0}
        arcs.push([idx,-(v-y)/len,(u-x)/len,bowAmplitude*Math.sin(Math.PI*k/n),i,j])
        chains.push([row[k-1],idx,row[k+1],k===1?0:row[k-2],k===n-1?0:row[k+2],i,j])
      }
    }
    groups.push({row,type})
 }
 const tiles=g.tiles.map(rings=>rings.map(r=>r.flatMap((a,i)=>edgeMap.get(pairId(a,r[(i+1)%r.length])))))
 const centers=tiles.map(([r])=>{
    let x=0,y=0,A=0
    for(let i=0,j=r.length-1;i<r.length;j=i++){
       const [a,b]=points[r[j]],[c,d]=points[r[i]],q=a*d-b*c
       x+=(a+c)*q;y+=(b+d)*q;A+=q
    }
    x/=3*A;y/=3*A
    let inPoly=false,dmin=Infinity
    for(let i=0,j=r.length-1;i<r.length;j=i++){
       const [a,b]=points[r[j]],[c,d]=points[r[i]]
       if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inPoly=!inPoly
       dmin=Math.min(dmin,Math.hypot(x-a,y-b))
    }
    return [x,y,inPoly?Math.min(.95*dmin,head*Math.sqrt(A/2)):0]
 })
 let n=points.length,p=new Float64Array(points.flat()),f=new Float64Array(2*n),q=new Float64Array(2*n)
 const adj=points.map(()=>[]),moving=[],freeEdge=[],lock=new Uint8Array(n)
 for(let i of fixed)lock[i]=1
 for(let i=0;i<n;i++)if(!lock[i])moving.push(i)
 const M=edges.length,src=new Int32Array(M),dst=src.slice(),rest=new Float64Array(M),endDistance=new Float64Array(M),walls=new Uint8Array(M),rate=new Float64Array(M)
 edges.forEach(([a,b,t,l,w,r],k)=>{src[k]=a;dst[k]=b;rest[k]=l;rate[k]=r;endDistance[k]=w;walls[k]=t;if(!t)freeEdge.push(k);adj[a].push(b);adj[b].push(a)})
 // Apply the angular energy both at the tangent and at a short chord.
 // A finite chord prevents the first few points from immediately folding back.
 const fans=[],branches=new Map
 for(const {row,type} of groups){
   for(const rev of [false,true]){
     const i=rev?row.at(-1):row[0],at=j=>rev?row[row.length-1-j]:row[j]
     if(adj[i].length<3)continue
     let k=1
     const reach=type?.13:Math.max(.14,.25*Math.min(1,growth/3))
     while(k+1<row.length&&Math.hypot(points[at(k)][0]-points[i][0],points[at(k)][1]-points[i][1])<reach/Math.max(1,growth*.8))k++
     if(!branches.has(i))branches.set(i,[])
     branches.get(i).push([at(1),at(k),type])
   }
 }
 for(const [j,list] of branches)for(let i=0;i<list.length;i++)for(let h=i+1;h<list.length;h++){
   const a=list[i],b=list[h]
   if(a[2]&&b[2])continue
   fans.push([j,a[0],b[0],'tangent'])
   if(a[0]!==a[1]||b[0]!==b[1])fans.push([j,a[1],b[1],'chord'])
 }
 // At a tight rectangular turn, samples on opposite sides of the tip
 // can be close along the rod. Let repulsion see across those turns.
 const skipDepth=params.style==='Matrix'?Math.max(2,density):2*density
 const skip=points.map((_,i)=>{
    const set=new Set([i])
    let last=[i]
    for(let level=0;level<skipDepth&&last.length;level++){
      let more=[]
      for(const j of last)for(const k of adj[j])if(!set.has(k)){set.add(k);more.push(k)}
      last=more
    }
    return set
 })
 const stepSize=Math.max(.17,clearance*1.4),cols=Math.ceil(g.W/stepSize)+32,rows=Math.ceil(g.H/stepSize)+32
 const hash=(x,y)=>(Math.floor(x/stepSize)+16)+(Math.floor(y/stepSize)+16)*cols
 let buckets=new Int32Array(cols*rows),next=new Int32Array(M)
 const big=[]
 function index(){
    buckets.fill(-1);big.length=0
    for(let k=0;k<M;k++){
       let i=src[k]*2,j=dst[k]*2,x=(p[i]+p[j])/2,y=(p[i+1]+p[j+1])/2
       if((p[i]-p[j])**2+(p[i+1]-p[j+1])**2>stepSize**2*2.25){big.push(k);continue}
       let h=hash(x,y)
       next[k]=buckets[h];buckets[h]=k
    }
 }
 // Preserve a core gap when a strong motif pulls harder than repulsion.
 // Reuse the contact search. A point and the two segment endpoints share
 // the correction in proportion to their mobility and interpolation weights.
 const protect=params.style==='Dendrite'||params.style==='Wave'||params.style==='Matrix'
 const closePairs=[]
 function separate(limit){
   for(let pass=0;pass<2;pass++)for(let h=0;h<closePairs.length;h+=2){
     const a=closePairs[h],k=closePairs[h+1],b=src[k],c=dst[k]
     const i=2*a,j=2*b,l=2*c
     let x=q[i]-q[j],y=q[i+1]-q[j+1],u=q[l]-q[j],v=q[l+1]-q[j+1]
     const t=Math.max(0,Math.min(1,(x*u+y*v)/(u*u+v*v||1)))
     x-=t*u;y-=t*v
     const d2=x*x+y*y
     if(d2>=limit*limit||d2<1e-20)continue
     const d=Math.sqrt(d2),wa=1-lock[a],wb=(1-lock[b])*(1-t),wc=(1-lock[c])*t
     const den=wa+wb*(1-t)+wc*t
     if(den<.01)continue
     const step=Math.min(.009,(limit-d)*.85/den)/d
     x*=step;y*=step
     q[i]+=wa*x;q[i+1]+=wa*y
     q[j]-=wb*x;q[j+1]-=wb*y
     q[l]-=wc*x;q[l+1]-=wc*y
   }
 }
 function contact(a,k,prog){
    let b=src[k],c=dst[k]
    if(a===b||a===c||lock[a]&&walls[k])return
    let i=2*a,j=2*b,h=2*c,x=p[i]-p[j],y=p[i+1]-p[j+1],u=p[h]-p[j],v=p[h+1]-p[j+1]
    const t=Math.min(1,Math.max(0,(x*u+y*v)/(u*u+v*v||1)))
    x-=u*t;y-=v*t
    let d2=x*x+y*y,limit=clearance*prog
    if(d2>=limit*limit||skip[a].has(b)||skip[a].has(c)||d2<1e-20)return
    if(protect)closePairs.push(a,k)
    let d=Math.sqrt(d2),strength=rules.repulsion(d,limit,repel,!!walls[k])/d
    if(!walls[k]&&!lock[a])strength/=density
    if(lock[a])strength*=Math.min(1,rest[k]*7)*.4
    if(walls[k])strength*=Math.min(1,Math.sqrt(u*u+v*v)*10)
    x*=strength;y*=strength
    repulsion[i]+=x;repulsion[i+1]+=y;repulsion[j]-=x*(1-t);repulsion[j+1]-=y*(1-t);repulsion[h]-=x*t;repulsion[h+1]-=y*t
 }
 const blocked=new Uint8Array(n)
 function intersect(k,l){
    let a=2*src[k],b=2*dst[k],c=2*src[l],d=2*dst[l]
    if(a===c||a===d||b===c||b===d)return false
    const ax=q[a],ay=q[a+1],bx=q[b],by=q[b+1],cx=q[c],cy=q[c+1],dx=q[d],dy=q[d+1]
    if(Math.min(ax,bx)>Math.max(cx,dx)||Math.max(ax,bx)<Math.min(cx,dx)||Math.min(ay,by)>Math.max(cy,dy)||Math.max(ay,by)<Math.min(cy,dy))return false
    if(((bx-ax)*(cy-ay)-(by-ay)*(cx-ax))*((bx-ax)*(dy-ay)-(by-ay)*(dx-ax))>0||
      ((dx-cx)*(ay-cy)-(dy-cy)*(ax-cx))*((dx-cx)*(by-cy)-(dy-cy)*(bx-cx))>0)return false
    blocked[a/2]=blocked[b/2]=blocked[c/2]=blocked[d/2]=1
    return true
 }
 // Project compressed angles before the intersection check. This also guards
 // pairs which share a vertex and therefore cannot use the segment test.
 const hinges=adj.flatMap((a,i)=>{
   const list=[]
   for(let u of a)for(let v of a)if(u<v&&(!lock[i]||!lock[u]||!lock[v]))
     list.push([2*i,2*u,2*v,a.length>2?Math.min(1.17,angle*Math.PI/180):1.11])
   return list
 })
 function untangle(){
   for(let it=0;it<3;it++){
     for(let r=0;r<hinges.length;r++){
       const h=hinges[r],i=h[0],j=h[1],k=h[2]
       const x=q[j]-q[i],y=q[j+1]-q[i+1],u=q[k]-q[i],v=q[k+1]-q[i+1]
       const dot=x*u+y*v
       if(dot<=0)continue
       const A=x*x+y*y,B=u*u+v*v
       if(dot*dot<.15*A*B||A*B<1e-28)continue
       const det=x*v-y*u
       let theta=Math.atan2(Math.abs(det),dot)
       if(theta>=h[3])continue
       const prev=(p[j]-p[i])*(p[k+1]-p[i+1])-(p[j+1]-p[i+1])*(p[k]-p[i])
       let s=prev<0?-1:1
       if(s*det<0)theta=-theta
       const a=y/A,b=-x/A,c=-v/B,d=u/B
       const wi=1-lock[i/2],wj=1-lock[j/2],wk=1-lock[k/2]
       const den=wi*((a+c)**2+(b+d)**2)+wj/A+wk/B
       const z=.82*s*(h[3]-theta)/(den||1)
       q[i]-=z*wi*(a+c);q[i+1]-=z*wi*(b+d)
       q[j]+=z*wj*a;q[j+1]+=z*wj*b
       q[k]+=z*wk*c;q[k+1]+=z*wk*d
     }
   }
 }
 function limitMove(){
   for(let a of moving){
     const i=a*2,x=q[i]-p[i],y=q[i+1]-p[i+1]
     if(x*x+y*y>.012**2){
       const h=.012/Math.sqrt(x*x+y*y)
       q[i]=p[i]+x*h;q[i+1]=p[i+1]+y*h
     }
   }
 }
 // Langevin annealing has its own random stream, independent of tile
 // jitter, signs and bows. Pause and fast preview only affect rendering.
 const thermal=rng(g.seed ^ 0x5bd1e995)
 const context={temperature:0,width:g.W,height:g.H,seed:g.seed,density,progress:0,step:0,steps,params:{...params}}
 // Each term has a separate buffer so the editable master can combine
 // pairwise reactions, local gradients and external fields in one place.
 const names=['spring','alignment','bending','matching','body','bow','repulsion','junction']
 const terms=Object.fromEntries(names.map(k=>[k,new Float64Array(2*n)]))
 const vectors=Object.fromEntries(names.map(k=>[k,[0,0]]))
 const buffers=Object.values(terms),pairs=Object.values(vectors)
 const {spring,alignment,bending,matching,body,bow,repulsion,junction}=terms
 const kick=vectors.annealing=[0,0]
 for(const a of moving)if(!samples[a])samples[a]={u:0,sign:1,span:0,tx:0,ty:0,variation:0,baseX:p[2*a],baseY:p[2*a+1],junction:true,index:a,x:0,y:0}
 function vector(v,label){
   if(!v||!Number.isFinite(v[0])||!Number.isFinite(v[1]))throw Error('The '+label+' must return a finite [fx, fy] vector.')
   return v
 }
 function combineTerms(step,t){
   context.progress=step/steps;context.step=step;context.growth=t
   const elapsed=steps>1?(step-1)/(steps-1):1
   const temp=rules.temperature(elapsed,params.annealing??0)
   if(!Number.isFinite(temp)||temp<0)throw Error('Temperature must be finite and nonnegative.')
   context.temperature=temp
   const sigma=.105*Math.sqrt(temp)
   for(const a of moving){
     const i=2*a,point=samples[a]
     point.x=p[i];point.y=p[i+1]
     for(let j=0;j<buffers.length;j++){
       pairs[j][0]=buffers[j][i];pairs[j][1]=buffers[j][i+1]
     }
     // A Box–Muller pair gives independent zero-mean forces. Apply
     // the same velocity filter, contact and crossing checks as usual.
     if(sigma>0){
       const r=sigma*Math.sqrt(-2*Math.log(1-thermal())),phi=2*Math.PI*thermal()
       kick[0]=r*Math.cos(phi);kick[1]=r*Math.sin(phi)
     }else kick[0]=kick[1]=0
     vectors.field=vector(rules.field(p[i],p[i+1],context),'external field')
     vectors.pattern=vector(pattern(point,context),'pattern')
     const total=vector(rules.combine(vectors,point,context),'combined force')
     f[i]=total[0];f[i+1]=total[1]
   }
 }
 // As in the rod solver, pressure opposes fractional changes in piece area.
 // Signed rings include holes. Each shared seam receives both pieces' forces.
 function area(rings){
   let twice=0
   for(const row of rings)for(let k=0,j=row.length-1;k<row.length;j=k++){
     const a=2*row[j],b=2*row[k]
     twice+=p[a]*p[b+1]-p[b]*p[a+1]
   }
   return twice/2
 }
 const restAreas=coil?tiles.map(area):[]
 const logGrowth=coil&&growth>0&&rateSum>0?Math.log(growth)*freeRods/rateSum:0
 function areaPressure(){
   tiles.forEach((rings,i)=>{
     const rest=restAreas[i]
     if(Math.abs(rest)<1e-9)return
     const pressure=.3*(rest-area(rings))/Math.abs(rest)
     for(const row of rings)for(let k=0;k<row.length;k++){
       const a=2*row[(k+row.length-1)%row.length],b=2*row[k],c=2*row[(k+1)%row.length]
       body[b]+=pressure*(p[c+1]-p[a+1]);body[b+1]+=pressure*(p[a]-p[c])
     }
   })
 }
 // Implicit smoothing of point velocities along each densely sampled branch.
 // Invert I - alpha * Laplacian with the endpoint velocities held fixed.
 const diag=new Float64Array(n)
 function smoothSteps(){
    const alpha=.22*(density*density-1)
    for(const {row,type} of groups){
      if(type||row.length<3)continue
      const last=row.length-1
      diag[row[0]]=0
      for(let j=1;j<last;j++){
        const i=row[j],before=row[j-1],u=2*i,v=2*before
        const inv=1/(1+2*alpha-alpha*diag[before])
        diag[i]=alpha*inv
        f[u]=(f[u]+alpha*f[v])*inv
        f[u+1]=(f[u+1]+alpha*f[v+1])*inv
      }
      for(let j=last-1;j>=1;j--){
        const i=row[j],u=2*i,v=2*row[j+1]
        f[u]+=diag[i]*f[v]
        f[u+1]+=diag[i]*f[v+1]
      }
    }
 }
 // Coil, Maze and Matrix buckle freely. The discrete bending term contains
 // two more differences than the spring, so compensate for spacing²
 // to preserve the wavelength when starting at higher resolution.
 const flexible=params.style==='Coil'||params.style==='Maze'||params.style==='Matrix'
 const bendStrength=flexible?bend*density*density:bend
 const wave=params.style==='Wave',denseAmoeba=params.style==='Amoeba'&&density>1
 const settling=wave?18:denseAmoeba?Math.min(steps*.22,36):0
 function relax(step){
    const t=Math.min(1,step/growSteps),target=1+(growth-1)*t,
     prog=Math.min(1,.36+.86*t),cool=Math.min(1,.18+(1-step/steps)*9)
    const smooth=settling?Math.min(1, Math.max(0,(step-steps+settling)/(settling*5/9))) *
      bend*(wave ? .54 : Math.min(2.4,.8*(density-1))):0
    for(const values of buffers)values.fill(0)
    // Limit the explicit step for stiff axis forces, including typed strengths.
    const strength=rules.alignmentStrength(step/steps,params.alignment??0)
    if(!Number.isFinite(strength))throw Error('Axis alignment strength must be finite.')
    const dt=Math.min(.066,.36/(Math.abs(strength)||1))
    for(let k of freeEdge){
      let i=2*src[k],j=2*dst[k],x=p[j]-p[i],y=p[j+1]-p[i+1],d=Math.sqrt(x*x+y*y)||1e-9
      if(strength){
        const [ax,ay]=vector(rules.alignment(x,y,strength),'axis alignment force')
        alignment[i]+=ax;alignment[i+1]+=ay;alignment[j]-=ax;alignment[j+1]-=ay
      }
      const rodTarget=coil&&growth>0?Math.exp(logGrowth*t*rate[k]):target
      const m=rules.spring(d,rest[k],rodTarget,t,endDistance[k],params)/d
      x*=m;y*=m;spring[i]+=x;spring[i+1]+=y;spring[j]-=x;spring[j+1]-=y
    }
    for(let k=0;k<chains.length;k++){
      let [a,b,c,prev,after,i,j]=chains[k]
      a*=2;b*=2;c*=2
      const x=p[b],y=p[b+1],ux=x-p[a],uy=y-p[a+1],vx=p[c]-x,vy=p[c+1]-y
      const ul=Math.sqrt(ux*ux+uy*uy)||1e-7,vl=Math.sqrt(vx*vx+vy*vy)||1e-7
      let dx=vx/vl-ux/ul,dy=vy/vl-uy/ul
      const turn=coil?Math.atan2(ux*vy-uy*vx,ux*vx+uy*vy):0
      const ang2=coil?turn*turn:dx*dx+dy*dy
      let near=1
      for(let id of [i,j]){
        if(id<0)continue
        const [X,Y,R]=centers[id],xx=x-X,yy=y-Y,d=Math.sqrt(xx*xx+yy*yy)||1e-7
        near=Math.min(near,d)
        if(d<R){const s=rules.body(d,R)/d;body[b]+=xx*s;body[b+1]+=yy*s}
      }
      if(density>1){
        const tension=.12*(density-1)
        bending[b]+=tension*(vx-ux);bending[b+1]+=tension*(vy-uy)
      }
      if(smooth>0){
        // Round the final crests using a length-weighted chord.
        const den=ul+vl
        bending[b]+=smooth*(vx*ul-ux*vl)/den
        bending[b+1]+=smooth*(vy*ul-uy*vl)/den
      }
      const coeff=rules.bending((ul+vl)*.5,ang2,near,bendStrength,curl,t,params)
      // Match neighboring curvature more strongly for nearby values.
      if(prev&&after){
        let mx=(p[prev*2]-4*p[a]+6*x-4*p[c]+p[after*2]),my=p[prev*2+1]-4*p[a+1]+6*y-4*p[c+1]+p[after*2+1]
        let B=rules.matching(mx*mx+my*my,bendStrength)
        const rx=-B*mx,ry=-B*my
        matching[b]+=rx;matching[b+1]+=ry;matching[a]-=.5*rx;matching[a+1]-=.5*ry;matching[c]-=.5*rx;matching[c+1]-=.5*ry
      }
      if(coil){
        // Differentiate the signed turn. Both endpoint forces are normal to
        // their own segment, so bending a tight tip cannot shorten its rod.
        const moment=.25*coeff*(ul+vl)*turn
        const ax=moment*uy/(ul*ul),ay=-moment*ux/(ul*ul)
        const cx=moment*vy/(vl*vl),cy=-moment*vx/(vl*vl)
        bending[a]+=ax;bending[a+1]+=ay;bending[c]+=cx;bending[c+1]+=cy
        bending[b]-=ax+cx;bending[b+1]-=ay+cy
      }else{
        dx*=coeff;dy*=coeff
        bending[b]+=dx;bending[b+1]+=dy;bending[a]-=.5*dx;bending[a+1]-=.5*dy;bending[c]-=.5*dx;bending[c+1]-=.5*dy
      }
      if(t<.36||rules.bow!==defaults.bow){
        let arc=arcs[k],z=rules.bow(arc[3],t)
        bow[b]+=arc[1]*z;bow[b+1]+=arc[2]*z
      }
    }
    // Negative gradient of a one-sided squared angle deficit.
    for(const [a,b,c,probe] of fans){
       let i=2*a,j=2*b,l=2*c,ux=p[j]-p[i],uy=p[j+1]-p[i+1],vx=p[l]-p[i],vy=p[l+1]-p[i+1]
       const A=ux*ux+uy*uy,B=vx*vx+vy*vy,cross=ux*vy-uy*vx
       if(A*B<1e-25)continue
       const theta=Math.atan2(Math.abs(cross),ux*vx+uy*vy)
       const torque=rules.junction(theta,targetAngle,Math.sqrt(Math.min(A,B)),probe)*Math.sign(cross)
       const sx=uy*torque/A,sy=-ux*torque/A,tx=-vy*torque/B,ty=vx*torque/B
       junction[j]+=sx;junction[j+1]+=sy;junction[l]+=tx;junction[l+1]+=ty;junction[i]-=sx+tx;junction[i+1]-=sy+ty
    }
    closePairs.length=0
    index()
    for(let a=0;a<n;a++){
      const key=hash(p[2*a],p[2*a+1])
      for(let dy=-2;dy<=2;dy++)for(let x=key+dy*cols-2;x<=key+dy*cols+2;x++)
        for(let k=buckets[x];k>=0;k=next[k])contact(a,k,prog)
      for(let k of big)contact(a,k,prog)
    }
    if(coil)areaPressure()
    combineTerms(step,t)
    if(density>1){
      for(const j of fixed)f[2*j]=f[2*j+1]=0
      smoothSteps()
    }
    q.set(p)
    for(let a of moving){
      let i=a*2,x=f[i],y=f[i+1],factor=cool*Math.min(dt,.009/(Math.sqrt(x*x+y*y)||1e-8))
      if(!Number.isFinite(x)||!Number.isFinite(y))throw Error('A force produced an invalid number. Check for division by zero or a missing return.')
      q[i]+=factor*x;q[i+1]+=factor*y
    }
    if(protect)separate(.74*clearance*prog)
    untangle()
    limitMove()
    // Reject intersecting moves locally. The hash is padded for the displacement cap.
    for(let pass=0;pass<6;pass++){
      let bad=false;blocked.fill(0)
      for(let k of freeEdge){
        let i=src[k]*2,j=dst[k]*2,key=hash((p[i]+p[j])*.5,(p[i+1]+p[j+1])*.5)
        for(let y=-2;y<=2;y++)for(let x=key+y*cols-2;x<=key+y*cols+2;x++)
          for(let l=buckets[x];l>=0;l=next[l])if((walls[l]||l>k)&&intersect(k,l))bad=true
        for(let l of big)if(l!==k&&intersect(k,l))bad=true
      }
      if(!bad){p.set(q);break}
      for(let a of moving)if(blocked[a]){q[a*2]=p[a*2];q[2*a+1]=p[2*a+1]}
    }
 }
 const length=()=>freeEdge.reduce((s,k)=>s+Math.hypot(p[2*src[k]]-p[2*dst[k]],p[2*src[k]+1]-p[2*dst[k]+1]),0)
 const L=length()
 return {p,tiles,groups,relax,centers,angle,get temperature(){return context.temperature},style:params.style,alignment:params.alignment??0,density,initial:L,ratio:()=>length()/(L||1),count:freeEdge.length}
}

export function runModel(g,params,rules=defaults){
 const current=simulation(g,params,rules)
 return {current,step:current.relax}
}
