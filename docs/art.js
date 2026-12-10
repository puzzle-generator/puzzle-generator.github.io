import {svgpath} from './vendor.js'
export const presets={
 Octopus:null,
 Turtle:'M91 28C87 14 90 3 102 4C116 5 117 16 112 29L113 34Q129 36 140 49C150 40 163 27 181 28C200 28 202 33 191 43Q168 64 158 86C156 91 153 92 149 92Q148 118 133 134Q157 146 153 168C151 181 146 182 140 175L115 150L105 154Q100 172 97 155L85 151Q72 165 58 175C48 182 46 174 46 165Q46 144 67 133Q52 111 51 91Q45 91 40 81Q27 54 7 41C-4 31 6 28 16 28Q42 26 60 49Q72 37 89 34Z',
 Whale:'M33 67C44 28 84 16 123 31C150 42 153 71 187 66C189 53 183 47 176 40C191 38 203 46 208 56Q216 41 239 44C219 55 232 72 206 75Q198 75 196 79C184 114 154 118 118 115Q106 134 78 135Q84 121 83 112C54 109 36 95 30 84Q26 76 33 67Z',
 Butterfly:'M100 78C93 65 88 71 85 75C63 40 17 8 7 23C-3 37 6 88 38 108Q42 110 36 114C15 131 25 168 45 179C64 191 84 159 93 133C94 158 106 158 107 133C116 159 136 191 155 179C175 168 185 131 164 114Q158 110 162 108C194 88 203 37 193 23C183 8 137 40 115 75C112 71 107 65 100 78Z',
}
export function flatten(d,m,pathTolerance){
 const path=svgpath(d).abs().unshort().unarc().matrix(m)
 if(path.err)throw Error('Could not read a path in the SVG.')
 // Use one tolerance across a path so long curves stay smooth at print scale.
 let loX=Infinity,hiX=-Infinity,loY=Infinity,hiY=-Infinity
 path.iterate(([k,...v])=>{
   if(k==='H'||k==='V')return
   for(let i=0;i+1<v.length;i+=2){
     loX=Math.min(loX,v[i]);hiX=Math.max(hiX,v[i])
     loY=Math.min(loY,v[i+1]);hiY=Math.max(hiY,v[i+1])
   }
 })
 const tolerance=pathTolerance??Math.max(1e-8,(hiX-loX)*.00008,(hiY-loY)*.00008)
 const chunks=[];let p=[0,0],pts
 const add=q=>{if(!pts)throw Error('The path needs a move command.');if(!pts.length||dist(p,q)>1e-10)pts.push(q);p=q}
 const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]),mid=(a,b)=>[(a[0]+b[0])/2,(a[1]+b[1])/2]
 function curve(a,b,c,e,n){
   const len=dist(a,b)+dist(b,c)+dist(c,e)
   const flat=q=>Math.abs((q[0]-a[0])*(e[1]-a[1])-(q[1]-a[1])*(e[0]-a[0]))/(dist(a,e)||1)
   if(n>=9||len<1e-8||(Math.max(flat(b),flat(c))<Math.min(tolerance,len*.025)&&len<1.04*dist(a,e))){add(e);return}
   let l=mid(a,b),r=mid(c,e),h=mid(b,c),f=mid(l,h),g=mid(h,r),t=mid(f,g)
   curve(a,l,f,t,n+1);curve(t,g,r,e,n+1)
 }
 path.iterate(([k,...v])=>{
    const q=v.slice(-2)
    switch(k){
      case 'M':pts=[];chunks.push(pts);add(q);break
      case 'L':add(q);break
      case 'V':add([p[0],v[0]]);break
      case 'H':add([v[0],p[1]]);break
      case 'C':curve(p,v.slice(0,2),v.slice(2,4),q,0);break
      case 'Q':{const b=v.slice(0,2);curve(p,p.map((x,i)=>(x+2*b[i])/3),q.map((x,i)=>(x+2*b[i])/3),q,0);break}
      case 'Z':case 'z':add(pts[0]);break
      default:throw Error('Unsupported path command '+k)
    }
 })
 return chunks.filter(c=>c.length>1)
}
export const fromPath=d=>({fills:[{paths:flatten(d,[1,0,0,1,0,0]),even:true}],lines:[]})
export function importSVG(str){
 if(str.length>4e6)throw Error('Use an outline SVG smaller than 4 MB.')
 const doc=new DOMParser().parseFromString(str,'image/svg+xml'),root=doc.documentElement
 if(root.localName!=='svg'||doc.querySelector('parsererror'))throw Error('This file is not valid SVG.')
 const fills=[],lines=[],rules=[]
 const parse=s=>Object.fromEntries(s.split(';').filter(r=>r.includes(':')).map(r=>r.split(':').map(x=>x.trim().replace(/\s*!important/,' ' ).trim())))
 for(let style of doc.querySelectorAll('style'))for(let [,selector,body] of style.textContent.matchAll(/([^{}]+)\{([^{}]+)\}/g))rules.push([selector.trim(),parse(body)])
 let complexity=0
 function visit(e,mat,styles){
   const tag=e.localName
   if(['defs','title','desc','metadata','symbol','style','pattern','clipPath','mask'].includes(tag))return
   let st={...styles}
   for(let attr of ['fill','stroke','fill-rule','fill-opacity','stroke-opacity','stroke-width','visibility','display','opacity'])if(e.hasAttribute(attr))st[attr]=e.getAttribute(attr)
   for(let [q,r] of rules){try{if(e.matches(q))Object.assign(st,r)}catch{}}
   Object.assign(st,parse(e.getAttribute('style')||''))
   if(st.display==='none'||st.visibility==='hidden'||+st.opacity===0)return
   if(e.hasAttribute('clip-path')||e.hasAttribute('mask')||['use','text','image'].includes(tag))throw Error('Expand text, references and masks into plain SVG paths before importing.')
   const transforms=e.transform?.baseVal
   for(let ti=0;ti<(transforms?.numberOfItems||0);ti++){
     const t=transforms.getItem(ti)
     const {a,b,c,d,e:x,f:y}=t.matrix
     mat=mat.multiply(new DOMMatrix([a,b,c,d,x,y]))
   }
   if(tag==='svg'||tag==='g'||tag==='a'){for(const child of e.children)visit(child,mat,st);return}
   const f=a=>parseFloat(e.getAttribute(a))||0
   let path='',x=f('x'),y=f('y'),rx=f('rx')||f('r'),ry=f('ry')||f('r'),w=f('width'),h=f('height')
   if(tag==='path')path=e.getAttribute('d')
   if(tag==='rect'&&w*h>0){
     rx=Math.min(w/2,rx||ry);ry=Math.min(h/2,ry||rx)
     const A='A'+rx+' '+ry+' 0 0 1 '
     path=rx?'M'+[x+rx,y]+'H'+(x+w-rx)+A+[x+w,y+ry]+'V'+(y+h-ry)+A+[x+w-rx,y+h]+'H'+(x+rx)+A+[x,y+h-ry]+'V'+(y+ry)+A+[x+rx,y]+'Z':'M'+[x,y]+'h'+w+'v'+h+'h-'+w+'Z'
   }
   if(tag==='circle'||tag==='ellipse')path='M'+[f('cx')-rx,f('cy')]+'a'+[rx,ry,0,1,1,rx*2,0]+'a'+[rx,ry,0,1,1,-2*rx,0]+'Z'
   if(tag==='line')path='M'+[f('x1'),f('y1')]+'L'+[f('x2'),f('y2')]
   if(tag==='polyline'||tag==='polygon')path='M'+e.getAttribute('points')+(tag==='polygon'?'Z':'')
   if(!path)return
   const parts=flatten(path,[mat.a,mat.b,mat.c,mat.d,mat.e,mat.f])
   for(const l of parts)complexity+=l.length
   if(complexity>24000)throw Error('Too many points. Simplify the SVG to outlines and fixed strokes.')
   const visible=v=>v&&v!=='none'&&v!=='transparent'
   if(tag!=='line'&&visible(st.fill)&&+st['fill-opacity']!==0&&parts.some(l=>l.length>2)){
     fills.push({paths:parts.filter(l=>l.length>2).map(l=>l.concat([l[0]])),even:st['fill-rule']==='evenodd'})
   }
   if(visible(st.stroke)&&+st['stroke-opacity']!==0&&parseFloat(st['stroke-width'])!==0)lines.push(...parts)
 }
 visit(root,new DOMMatrix(),{fill:'black'})
 if(!fills.length)throw Error('Add a filled shape to define the puzzle. Use strokes for fixed cuts.')
 return {fills,lines}
}
