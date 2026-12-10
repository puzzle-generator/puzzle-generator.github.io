// Only editor text explicitly applied in this tab can be included in a run.
// A fresh opaque-origin frame and a disposable worker isolate each custom job.
let engine
export function makeWorker(edits={}){
 if(!edits?.code)return new Worker(new URL('./worker.js',import.meta.url),{type:'module'})
 const frame=document.createElement('iframe'),channel=new MessageChannel(),port=channel.port1
 frame.hidden=true
 frame.setAttribute('sandbox','allow-scripts')
 frame.src='./lab.html'
 let timer,closed=false,paused=false
 const api={
   postMessage(data){
     if(closed)return
     paused=data.type==='pause'
     port.postMessage(data)
     if(!paused)watch()
   },
   terminate(){
     if(closed)return
     closed=true;clearTimeout(timer)
     port.postMessage({type:'stop'});port.close()
     frame.remove()
   }
 }
 function fail(message){
   if(closed)return
   api.terminate()
   api.onmessage?.({data:{type:'error',message}})
 }
 function watch(){
   clearTimeout(timer)
   timer=setTimeout(()=>fail('The function timed out. Check for unbounded loops or reduce the point count.'),12000)
 }
 port.onmessage=e=>{
   if(closed)return
   const m=e.data
   if(m?.type==='error')return fail(String(m.message))
   if(!['checked','layout','frame','init','finishing','done'].includes(m?.type))
     return fail('A function sent an unexpected message.')
   if(m.type==='layout'&&(!Array.isArray(m.g?.tiles)||!Array.isArray(m.g?.rods)||!Array.isArray(m.g?.points)||!Number.isFinite(m.g?.openEnds)||!Number.isFinite(m.g?.W)||!Number.isFinite(m.g?.H)))return fail('Invalid grid result.')
   if(m.step!=null&&(!Number.isFinite(m.step)||!Number.isFinite(m.ratio)))return fail('Invalid simulation result.')
   if(paused)clearTimeout(timer)
   else watch()
   api.onmessage?.(e)
 }
 frame.onload=async()=>{
   if(closed)return
   try{
     if(!engine){
       const r=await fetch('./engine.txt')
       if(!r.ok)throw Error('Could not load the simulation engine.')
       engine=await r.text()
     }
     if(closed)return
     // Compile the document as a single lexical scope in the isolated worker.
     const source='"use strict";globalThis.coilEdits=(()=>{\n'+edits.code+'\nreturn {'+edits.bindings+'}\n})();\n'
     frame.contentWindow.postMessage(source+engine,'*',[channel.port2])
   }catch(e){fail(e.message)}
 }
 document.body.append(frame)
 watch()
 return api
}
