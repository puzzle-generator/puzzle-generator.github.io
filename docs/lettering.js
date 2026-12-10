import {flatten} from './art.js'

// The generic keys also occur in puzzles saved by previous versions.
export const blackFamily='Arial Black'
export const fonts={'sans-serif':'Liberation Sans',serif:'Liberation Serif',monospace:'Liberation Mono',Carlito:'Carlito',Caladea:'Caladea'}
export const deviceFamilies=['Arial',blackFamily,'Courier New','Georgia','Times New Roman','Trebuchet MS','Verdana']
const faces=new Map(),pending=new Map(),cache=new WeakMap()
let native
const boldFace=f=>f.font!==blackFamily&&!!f.bold
const faceKey=f=>[f.font,boldFace(f),!!f.italic].join('/')
export async function loadFont(f={font:'sans-serif'}){
 if(!native)native=await import('./system-font.js')
 if(f.font==='Source Sans 3 Black')f.font=blackFamily
 if(deviceFamilies.includes(f.font)){
   if(native.available(f.font))return
   if(f.font===blackFamily)f.bold=true
   f.font='sans-serif'
 }
 const key=faceKey(f)
 if(faces.has(key))return
 if(!pending.has(key)){
   const family=fonts[f.font].replaceAll(' ','')
   const style=(boldFace(f)?'Bold':'')+(f.italic?'Italic':'')||'Regular'
   const ext=family.startsWith('Liberation')&&style==='Regular'?'ttf':'woff'
   const url=new URL('./fonts/'+family+'-'+style+'.'+ext,import.meta.url)
   pending.set(key,Promise.all([import('./fonts/opentype.js'),fetch(url)]).then(async ([{parse},response])=>{
     if(!response.ok)throw Error('Could not load '+fonts[f.font]+' '+style+'.')
     faces.set(key,parse(await response.arrayBuffer()))
   }).finally(()=>pending.delete(key)))
 }
 await pending.get(key)
}
export function availableFamilies(){
 return deviceFamilies.filter(family=>native?.available(family))
}

// OpenType advances include tracking after the final glyph. Alignment uses
// the advance up to the end of that glyph, with spacing only between glyphs.
function fontLine(font,line,tracking){
 const paths=[]
 const options=tracking?{letterSpacing:tracking,features:{liga:false,rlig:true}}:undefined
 const advance=font.forEachGlyph(line,0,0,1,options,(glyph,x,y,size,opts)=>{
   const path=glyph.getPath(x,y,size,opts,font)
   if(path.commands.length)paths.push(...flatten(path.toPathData(6),[1,0,0,1,0,0],.0015))
 })
 return {paths,advance:line?advance-tracking:0}
}

// A field's origin is the first baseline at the selected alignment anchor.
// Keep outlines in em units so dragging, zooming and resizing reuse them.
export function shapeText(field,font=faces.get(faceKey(field))){
 const {align='left',letterSpacing=0,lineSpacing=1.2}=field
 const previous=cache.get(field),key=[faceKey(field),align,letterSpacing,lineSpacing].join('/')
 if(previous?.text===field.text&&previous.font===font&&previous.key===key)return previous
 const device=deviceFamilies.includes(field.font)
 if(!device&&!font)throw Error('Loading the selected font. Please try again in a moment.')
 const paths=[],lines=field.text.split('\n')
 let left=0,right=0,top=-.8,bottom=.2+lineSpacing*(lines.length-1)
 lines.forEach((line,i)=>{
   const run=device?native.systemLine(field,line,letterSpacing):fontLine(font,line,letterSpacing)
   const offset=align==='center'?-run.advance/2:align==='right'?-run.advance:0
   const baseline=i*lineSpacing
   left=Math.min(left,offset);right=Math.max(right,offset+run.advance)
   for(const ring of run.paths){
     paths.push(ring.map(([x,y])=>{
       x+=offset;y+=baseline
       left=Math.min(left,x);right=Math.max(right,x)
       top=Math.min(top,y);bottom=Math.max(bottom,y)
       return [x,y]
     }))
   }
 })
 right=Math.max(right,left+.1)
 const shape={paths,left,right,top,bottom,text:field.text,font,key}
 cache.set(field,shape)
 return shape
}

export function drawTextHandles(ctx,fields,width,height,scale,selected,preview){
 return fields.map((field,i)=>{
   if(!deviceFamilies.includes(field.font)&&!faces.has(faceKey(field)))return null
   const shape=shapeText(field),s=field.size*height,x=field.x*width,y=field.y*height,pad=4/scale
   const box={left:x+s*shape.left-pad,right:x+s*shape.right+pad,top:y+s*shape.top-pad,bottom:y+s*shape.bottom+pad}
   if(i===selected){
     ctx.strokeStyle='#087b69';ctx.lineWidth=1/scale
     if(preview){
       ctx.beginPath()
       for(const ring of shape.paths){
         ctx.moveTo(x+s*ring[0][0],y+s*ring[0][1])
         for(let j=1;j<ring.length;j++)ctx.lineTo(x+s*ring[j][0],y+s*ring[j][1])
       }
       ctx.stroke()
     }
     ctx.setLineDash([4/scale,3/scale]);ctx.strokeRect(box.left,box.top,box.right-box.left,box.bottom-box.top);ctx.setLineDash([])
   }
   return box
 })
}
