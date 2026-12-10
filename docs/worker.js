import {layout} from './layout.js'
import {runModel} from './physics.js'
import {finish,length} from './finalize.js'
import {defaults} from './rules.js'

let model,steps,step=0,paused=true,timer,fast=false
const rules={...defaults}
const nonscalar=new Set(['hex','brick','voronoi','warp','field','pattern','combine','alignment'])
for(const [name,fn] of Object.entries(globalThis.coilEdits||{})){
  if(!Object.hasOwn(defaults,name)||typeof fn!=='function')throw Error('Expected a JavaScript function.')
  rules[name]=(...args)=>{
    try{
      const result=fn(...args)
      if(!nonscalar.has(name)&&!Number.isFinite(result))
        throw Error('Return a finite number.')
      return result
    }catch(e){throw Error(name+' — '+e.message)}
  }
}
function init(){
 const {tiles,groups,p}=model.current
 postMessage({type:'init',frame:{tiles,groups,p}})
}
function fail(e){
 paused=true
 postMessage({type:'error',message:String(e.message||e).slice(0,400)})
}
function tick(){
 if(paused)return
 try{
   let t=performance.now()
   do{
     model.step(++step)
   }while(step<steps&&performance.now()-t<(fast?120:28))
   const sim=model.current
   if(step===steps){
      postMessage({type:'finishing',step,ratio:sim.ratio()})
      const frame=finish(sim)
      postMessage({type:'done',frame,step,ratio:length(frame,0)/(sim.initial||1)},[frame.p.buffer])
      paused=true;model=null
   }else{
      let p=sim.p.slice()
      postMessage({type:'frame',step,p,temperature:sim.temperature,ratio:sim.ratio()},[p.buffer])
      timer=setTimeout(tick,fast?0:12)
   }
 }catch(e){fail(e)}
}
self.onmessage=({data:m})=>{
 try{
   if(m.type==='layout'){postMessage({type:'layout',g:layout(m.art,m.opt,rules,m.fields)});return}
   if(m.type==='check'){
     const sample=runModel(m.g,m.params,rules)
     // Run actual force calculations at early and late growth.
     for(const j of [1,2,Math.ceil(.55*m.params.steps),m.params.steps])sample.step(j)
     postMessage({type:'checked'});return
   }
   if(m.type==='start'){
     step=0;steps=m.params.steps;model=runModel(m.g,m.params,rules)
     init()
   }
   if(m.type==='pause'){paused=true;clearTimeout(timer);return}
   if(!model)return
   clearTimeout(timer);paused=false;fast=m.fast;tick()
 }catch(e){fail(e)}
}
