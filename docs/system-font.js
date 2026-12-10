import {contours,simplify} from './fonts/contours.js'

const canvas=document.createElement('canvas')
const ctx=canvas.getContext('2d',{willReadFrequently:true})
const pixelsPerEm=256

export function available(family){
 const sample='Wilm 01 @Q'
 return ['serif','monospace'].some(fallback=>{
   ctx.font='32px '+fallback
   const width=ctx.measureText(sample).width
   ctx.font='32px "'+family+'", '+fallback
   return ctx.measureText(sample).width!==width
 })
}

// Canvas uses the device's actual font, including kerning and ligatures.
// Trace the half-opacity contour at a fixed resolution independent of zoom.
export function systemLine(field,line,tracking){
 const paths=[]
 const setFont=em=>{
   ctx.font=(field.italic?'italic ':'')+(field.bold&&field.font!=='Arial Black'?'bold ':'')+em+'px "'+field.font+'"'
   if('letterSpacing' in ctx)ctx.letterSpacing=em*tracking+'px'
 }
 if(tracking&&!('letterSpacing' in ctx)){
   // Older canvas implementations can still place individual grapheme clusters.
   const segments=typeof Intl.Segmenter==='function'?Array.from(new Intl.Segmenter().segment(line),s=>s.segment):Array.from(line)
   let advance=0
   for(const segment of segments){
     const run=systemLine(field,segment,0)
     for(const ring of run.paths)paths.push(ring.map(([x,y])=>[advance+x,y]))
     advance+=run.advance+tracking
   }
   return {paths,advance:segments.length?advance-tracking:0}
 }
 setFont(pixelsPerEm)
 const m=ctx.measureText(line),advance=line?m.width/pixelsPerEm-tracking:0
 const w=m.actualBoundingBoxLeft+m.actualBoundingBoxRight,h=m.actualBoundingBoxAscent+m.actualBoundingBoxDescent
 if(w<=0||h<=0)return {paths,advance}
 // Keep even very long pasted lines within a bounded bitmap.
 const scale=Math.min(1,8188/w,8188/h,Math.sqrt(2e6/(w*h))),em=pixelsPerEm*scale
 canvas.width=Math.ceil(w*scale)+4;canvas.height=Math.ceil(h*scale)+4
 const x=2+m.actualBoundingBoxLeft*scale,y=2+m.actualBoundingBoxAscent*scale
 setFont(em);ctx.fillText(line,x,y)
 const {data}=ctx.getImageData(0,0,canvas.width,canvas.height)
 const alpha=new Uint8Array(data.length/4)
 for(let i=0;i<alpha.length;i++)alpha[i]=data[i*4+3]
 const polygons=contours().size([canvas.width,canvas.height]).contour(alpha,127.5)
 for(const polygon of polygons.coordinates)for(const ring of polygon){
   const vertices=simplify(ring.map(([x,y])=>({x,y})),.35,true)
   if(vertices.length>=4)paths.push(vertices.map(p=>[(p.x-x)/em,(p.y-y)/em]))
 }
 return {paths,advance}
}
