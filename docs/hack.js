import {defaults} from './rules.js'
import {makeWorker} from './run-code.js'

import {styles,guide} from './styles.js'

const apiHelp={
 layout:'The grid receives width, height, seed, noise, noiseScale, random(), warp([x, y]) and voronoi(sites). The shared warp receives noiseScale as its fourth argument. At 2× each wave spans twice as many tiles. Return edges as [[x1, y1], [x2, y2]] pairs in tile units. The selected grid runs after you apply. You can define extra helper functions here.',
 physics:'Each force contributes an [x, y] vector to combine(). The point has x, y, baseX, baseY, u (position along the edge), tx and ty (initial tangent), span, sign, variation and junction. alignmentStrength(progress, value) ramps up the axis preference. alignment(dx, dy, strength) receives the segment vector from i to j and returns the force on i. The reaction acts on j. Context has width, height, seed, step, steps, density, progress, growth, temperature and params. The temperature() function sets the variance of forces.annealing. spring() receives the distance to the nearer endpoint along the original edge and the settings as its last two arguments. Positive y points down. Positions use tile units. Dendrite, Wave and Matrix also enforce spacing after the forces are applied. The final junction pass still runs.'
}
const forceKeys=['combine','pattern','field','spring','bow','bending','matching','body','repulsion','junction']
const gridKeys=['hex','brick','voronoi','warp']
const sourceKey=(stage,style)=>stage?'physics-'+style:'layout'
export function program(stage,style='Coil'){
 if(!stage)return '// All three tilings share the warp function. Return pairs of endpoints.\n'+gridKeys.map(k=>defaults[k].toString()).join('\n\n')
 const pattern=styles[style].pattern.toString().replace(/^function \w+/,'function pattern')
 const functions=forceKeys.map(k=>k==='pattern'?pattern:defaults[k].toString())
 functions.splice(2,0,defaults.alignmentStrength.toString(),defaults.alignment.toString(),guide.toString(),defaults.temperature.toString())
 return '// '+style+' · Edit the combined force or any term below.\n'+functions.join('\n\n')
}
let applied={},drafts={},active
export function edits(stage,style,source=applied){
 const code=source[sourceKey(stage,style)]
 if(!code)return null
 // Older kept scripts can omit the cooling and axis functions.
 const optional=['temperature','alignmentStrength','alignment'].map(name=>
   ',...(typeof '+name+'==="function"?{'+name+'}:{})').join('')
 const bindings=stage?forceKeys.join(',')+optional:'hex,brick,voronoi:voronoiGrid,warp'
 return {code,bindings}
}
export function resetCode(){applied={};drafts={}}
export function saveCode(){return {applied:{...applied},drafts:{...drafts}}}
export function loadCode(saved){applied={...saved?.applied};drafts={...saved?.drafts}}
export function reportFailure(stage,style,message){
 if(edits(stage,style)&&active)active.showError(message)
}
export function unmount(){
 active?.destroy()
 active=null
 document.body.classList.remove('editing')
}
export function trigger(stage,style,ico){
 const has=!!edits(stage,style)
 return '<button id="codeBtn" aria-expanded="false" aria-controls="codePanel" class="subtle codeBtn '+(has?'changed':'')+'">'+
  '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.8"><path d="m6.5 6-5 6 5 6M17.5 6l5 6-5 6M14 3l-4 18"/></svg>'+
  '<span>'+(stage?'Edit forces':'Edit code')+'</span>'+ico('chevron-down',14)+'</button>'
}
export function mount({stage,style,ico,payload,commit}){
 const panel=document.querySelector('#codePanel'),btn=document.querySelector('#codeBtn')
 const full=document.querySelector('#wideCode')
 const key=sourceKey(stage,style),baseline=()=>program(stage,style)
 let editor,tester,box,dead=false,load=0,version=0
 const stock=()=>applied[key]||baseline()
 const code=()=>drafts[key]??stock()
 const $=q=>box.querySelector(q)
 function mark(){
   btn.classList.toggle('changed',!!applied[key])
   $('#fileTitle').textContent=key+'.js'+(drafts[key]!=null?' *':applied[key]?' · custom':'')
 }
 function status(text,error=false){
   $('#scriptStatus').classList.toggle('bad',error)
   $('#scriptStatus').textContent=text
 }
 function cancel(){
   tester?.terminate();tester=null;version++
   if(box)$('#applyCode').disabled=false
 }
 function change(text){
   cancel()
   if(text===stock())delete drafts[key]
   else drafts[key]=text
   mark()
   status(drafts[key]!=null?'Unapplied edits':applied[key]?'Custom code active':'Original code')
 }
 async function select(){
   const token=++load
   cancel();editor?.destroy()
   $('#scriptHint').textContent=stage?'Edit combine() and the force laws together. Changes apply to '+style+'.':'Edit the three grids and their shared warp together. Apply to preview the selected tiling.'
   $('#scriptAPI').textContent=stage?apiHelp.physics:apiHelp.layout
   change(code())
   try{
     const {createEditor}=await import('./code-editor.js')
     if(token!==load||dead)return
     editor=createEditor($('#source'),code(),change,()=>apply())
   }catch(e){status('Editor could not load. '+e.message,true)}
 }
 function apply(reset=false){
   cancel()
   const errorText=!reset&&editor?.syntaxError()
   if(errorText){status(errorText,true);return}
   const text=reset?baseline():code().trim().replace(/;\s*$/,'')
   if(!text){status('Enter the JavaScript functions.',true);return}
   const next={...applied}
   if(text===baseline())delete next[key]
   else next[key]=text
   let data
   try{data=payload()}catch(e){status(e.message,true);return}
   const signature=JSON.stringify([data.opt,data.params,data.fields])
   const w=tester=makeWorker(edits(stage,style,next)),id=version,forKey=key
   $('#applyCode').disabled=true;status('Testing code…')
   const error=message=>{if(id!==version||dead)return;cancel();status(message,true)}
   w.onerror=()=>error('Could not run the test. Review the script.')
   w.onmessage=({data:m})=>{
      if(id!==version||dead||key!==forKey)return
      if(m.type==='error')return error(String(m.message))
      if(m.type!==(stage?'checked':'layout'))return
      let current
      try{current=payload()}catch(e){return error(e.message)}
      if(signature!==JSON.stringify([current.opt,current.params,current.fields]))return error('Settings changed during the test. Apply again.')
      cancel();applied=next;delete drafts[key]
      if(reset)select()
      mark()
      status(reset?'Original code restored':stage?'Test passed. Ready to simulate.':'Applied to the preview.')
      commit(m)
   }
   w.postMessage(data)
 }
 function expand(){
   if(full.open){full.close();return}
   full.append(box)
   full.showModal()
   $('#expandCode').innerHTML=ico('minimize',17)
   $('#expandCode').title='Return to sidebar'
   editor?.measure()
 }
 function collapse(){
   if(!box)return
   panel.append(box)
   $('#expandCode').innerHTML=ico('maximize',17)
   $('#expandCode').title='Expand editor'
   editor?.measure()
 }
 function show(scroll=true){
   panel.hidden=false;btn.setAttribute('aria-expanded','true')
   document.body.classList.add('editing')
   if(!box){
     box=document.createElement('div');box.className='codebox'
     panel.append(box)
     box.innerHTML='<div class="codeTitle"><strong id="fileTitle"></strong><button id="expandCode" aria-label="Toggle full editor" title="Expand editor">'+ico('maximize',17)+'</button></div>'+
       '<p id="scriptHint"></p><div id="source"></div>'+
       '<div class="codeActions"><button id="resetCode" title="Restore all functions in this editor">'+ico('rotate-ccw',15)+' Restore</button>'+
       '<button id="undoCode" title="Discard unapplied edits" aria-label="Discard unapplied edits">'+ico('undo-2',16)+'</button>'+
       '<button id="saveCode" title="Download the full JavaScript file" aria-label="Download code">'+ico('download',16)+'</button>'+
       '<button id="applyCode" class="primary">'+ico('check',16)+' Apply</button></div>'+
       '<span id="scriptStatus" role="status"></span><details class="api"><summary>Function reference</summary><p id="scriptAPI"></p><p>Apply tests all functions together in a separate worker. Use Ctrl or Cmd + Enter to apply. Restoring a kept puzzle also restores its scripts. Download your code for a separate copy.</p></details>'
     $('#expandCode').onclick=expand
     $('#applyCode').onclick=()=>apply()
     $('#saveCode').onclick=()=>{
       const a=document.createElement('a')
       a.download='coil-'+key+'.js'
       a.href=URL.createObjectURL(new Blob([code()+'\n'],{type:'text/javascript'}))
       box.append(a);a.click();a.remove()
       setTimeout(()=>URL.revokeObjectURL(a.href),60000)
     }
     $('#resetCode').onclick=()=>apply(true)
     $('#undoCode').onclick=()=>{delete drafts[key];select()}
     full.onclose=collapse
     select()
   }else editor?.measure()
   if(scroll)requestAnimationFrame(()=>btn.scrollIntoView({block:'start'}))
 }
 btn.onclick=()=>{
   if(panel.hidden)show()
   else{panel.hidden=true;btn.setAttribute('aria-expanded','false');document.body.classList.remove('editing')}
 }
 active={
   destroy(){dead=true;cancel();editor?.destroy();full.onclose=null;if(full.open)full.close();full.replaceChildren()},
   showError(message){show();status(message,true)}
 }
}
