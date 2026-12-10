import {fonts,blackFamily,loadFont,availableFamilies,shapeText,drawTextHandles} from './lettering.js'
import {layoutDefaults as defaults,physicsDefaults as forces} from './settings.js'
import {Keep,readSaved,writeSaved} from './keep.js'
import {styleParams,styles} from './styles.js'
import {samples} from './samples.js'
import {pointCount,growthFraction} from './physics.js'
import {makeWorker} from './run-code.js'
import * as hack from './hack.js'
import {icons} from './icons.js'
import {presets,fromPath,importSVG} from './art.js'
import {geometry,output,length} from './finalize.js'
import {rng} from './layout.js'
const $=q=>document.querySelector(q),$$=q=>[...document.querySelectorAll(q)]
const ico=(name,size=18)=>'<svg aria-hidden="true" width="'+size+'" height="'+size+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">'+icons[name]+'</svg>'
const esc=s=>String(s).replace(/[<>&"']/g,c=>'&#'+c.charCodeAt(0)+';')
const palettes={
  Lagoon:['#73c9bb','#f6be77','#80b8e2','#fa947f','#a6dcd4','#c0abdf','#f7d88c','#61b2b9','#efa2b1'],
  Original:['#efb28d','#8bc9bc','#aebfea','#e5c57a','#bfabd7','#b9cd8e','#df9fac','#94c8df'],
  Birch:['#e4b782','#f5d7ac','#ebc797','#dcae74','#f3d1a3','#eac190'],
  White:['#ffffff']
}
const stepNames=['Layout','Physics','Simulate','Export']
const canvas=$('#canvas'),ctx=canvas.getContext('2d'),stage=$('#stage')
const params={...forces},opts={...defaults}
let artwork={},name='Octopus',uploaded,customName,stageNo=0,g,frame,runner,job,task=0,status='idle',step=0,ratio=1,fast=false,colors=[],theme='Original',view={z:1,x:0,y:0},outputHeight=500,layers=true
let lettering=[],selectedText=-1,placingText=false,textDrag,textPane
let temperature=0
let activeLayout=false,base,delay,toastTimer,renderID,sourceText=''
function notify(text,ms=3800){
 clearTimeout(toastTimer);$('#toast').textContent=text;$('#toast').hidden=false
 toastTimer=setTimeout(()=>$('#toast').hidden=true,ms)
}
function dialog(title,contents,ok='Got it',confirm){
 let box=$('#modal')
 box.innerHTML='<div class="title"><h2>'+esc(title)+'</h2><button aria-label="Close">'+ico('x',20)+'</button></div>'+contents+'<button class="primary">'+esc(ok)+'</button>'
 box.querySelector('.title button').onclick=()=>box.close()
 box.querySelector('.primary').onclick=()=>{box.close();confirm?.()}
 if(!box.open)box.showModal()
}
function artIcon(key){
 let a=artwork[key].fills[0].paths
 let pts=a.flat(),x=pts.map(t=>t[0]),y=pts.map(t=>t[1]),l=Math.min(...x),r=Math.max(...x),b=Math.min(...y),t=Math.max(...y)
 return '<svg viewBox="'+[l,b,r-l,t-b].join(' ')+'"><path fill-rule="evenodd" d="'+a.map(p=>'M'+p.map(q=>q.map(z=>+z.toFixed(2)).join(',')).join('L')+'Z').join('')+'"/></svg>'
}
function tileIcon(id){
 let path=''
 if(id==='hex'){
    for(let [x,y] of [[0,0],[1,0],[-1,0],[.5,1],[-.5,1],[.5,-1],[-.5,-1]]){
       path+='M'+Array.from({length:6},(_,i)=>[30+13.856*x+8*Math.sin(i*Math.PI/3),22+12*y+8*Math.cos(i*Math.PI/3)]).join('L')+'Z'
    }
 }else if(id==='brick'){
   path='M7 5H53V39H7ZM7 16.33H53M7 27.67H53M22.33 5V16.33M37.67 5V16.33M14.67 16.33V27.67M30 16.33V27.67M45.33 16.33V27.67M22.33 27.67V39M37.67 27.67V39'
 }else path='M8 9L20 3L33 6L46 4L54 15L50 25L54 33L40 41L26 37L14 40L5 29L9 21ZM20 3L21 15L9 21M21 15L32 21L42 15L46 4M42 15L50 25L38 29L32 21L24 28L26 37M24 28L16 26L9 21M16 26L14 40M38 29L40 41M33 6L32 21'
 return '<svg viewBox="0 0 60 44" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linejoin="round"><path d="'+path+'"/></svg>'
}
function makeColors(g){
 if(!g)return []
 if(theme==='White')return g.tiles.map(()=>palettes.White[0])
 const list=palettes[theme],random=rng(g.seed),adj=g.tiles.map(()=>new Set),palette=[]
 for(let [,,,i,j] of g.rods)if(i>=0&&j>=0&&i!==j){adj[i].add(j);adj[j].add(i)}
 for(let i of adj.map((_,i)=>i).sort((a,b)=>adj[b].size-adj[a].size)){
    const avail=list.filter(col=>![...adj[i]].some(j=>palette[j]===col))
    if(theme==='Original'){
      for(let k=0;k<list.length;k++){
        const c=list[(3*i+k)%list.length]
        if(avail.includes(c)){palette[i]=c;break}
      }
    }
    palette[i]??=avail[Math.floor(random()*avail.length)]||list[i%list.length]
 }
 return palette
}
function paintColors(){
 colors=makeColors(g)
 if(memory.kept)keptColors=makeColors(memory.kept.g)
}
function views(){
 let palette=palettes[theme]
 $('#colors').title='Palette · '+theme
 $('#colors').innerHTML='<span style="background:conic-gradient('+palette.map((c,i)=>c+' '+i*100/palette.length+'% '+(i+1)*100/palette.length+'%').join(',')+')"></span>'
 $('#swatches').innerHTML=Object.entries(palettes).map(([n,list])=>'<button class="'+(theme===n?'active':'')+'">'+n+'<span>'+list.map(c=>'<b style="background:'+c+'"></b>').join('')+'</span></button>').join('')
 $$('#swatches button').forEach((el,i)=>el.onclick=()=>{theme=Object.keys(palettes)[i];$('#swatches').hidden=true;views();paintColors();keepUI();draw()})
}
function draw(){cancelAnimationFrame(renderID);renderID=requestAnimationFrame(render)}
let beforeExport='Original',keptColors=[],comparing=false,storageWarning=false
const memory=new Keep(saved=>writeSaved(saved).catch(()=>{
 if(!storageWarning)notify('Browser storage is unavailable. This comparison will last until you close the tab.')
 storageWarning=true
}))
async function loadKept(){
 try{
   const data=await readSaved()
   if(memory.kept||!data?.puzzle||!styles[data.puzzle.params?.style])return
   memory.load(data);keepUI()
 }catch{ /* In-memory comparisons are still available in private browsing. */ }
}
function snapshot(){
 return {name,uploaded,customName,lettering:structuredClone(lettering),opts:{...opts},params:{...params},g,frame,ratio,theme:stageNo===3?beforeExport:theme,
    outputHeight:stageNo===3?outputHeight:opts.height,layers,scripts:hack.saveCode()}
}
async function restoreKept(){
 const chosen=memory.kept
 if(!chosen)return
 const restoredFields=structuredClone(chosen.lettering||[])
 if(restoredFields.length){
   try{await Promise.all(restoredFields.map(loadFont))}catch(e){notify(e.message);return}
   if(memory.kept!==chosen)return
 }
 runner?.terminate();runner=null;job?.terminate();job=null;clearTimeout(delay);task++;activeLayout=false
 $('#working').hidden=true;$('#toast').hidden=true
 const saved=memory.restore()
 Object.assign(opts,defaults,saved.opts);Object.assign(params,forces,styleParams(saved.params.style),saved.params)
 lettering=restoredFields;selectedText=-1;setPlacing(false)
 name=saved.name;customName=saved.customName;uploaded=saved.uploaded
 theme=saved.theme;outputHeight=saved.outputHeight;layers=saved.layers
 hack.loadCode(saved.scripts)
 g=saved.g;base=geometry(g);frame=saved.frame;ratio=saved.ratio
 status='done';stageNo=2;step=params.steps;fast=false;comparing=false
 paintColors();views();resetView();panel();stats();keepUI()
 notify('Restored the kept puzzle and its settings.')
}
const shapeName=s=>s.name==='custom'?s.customName:s.name
function toggleKeptMenu(open){
 $('#keepMenu').hidden=!open
 $('#keepToggle')?.setAttribute('aria-expanded',String(open))
}
function keepUI(preserveMenu=false){
 const saved=memory.kept,open=preserveMenu&&!$('#keepMenu').hidden
 $('#memory').hidden=!saved;$('#keepMenu').hidden=!open
 if(!saved||!memory.comparable||!g)comparing=false
 $('#pairLabels').hidden=!comparing
 stage.classList.toggle('comparing',comparing)
 if(!saved){draw();return}
 keptColors=makeColors(saved.g)
 const lockLabel=memory.locked?'Unlock kept puzzle':'Lock kept puzzle'
 $('#keepTools').innerHTML='<button id="keepToggle" aria-label="Kept puzzle" title="Kept puzzle" aria-controls="keepMenu" aria-expanded="'+open+'">'+ico('bookmark-check',16)+'<span>Kept</span>'+ico('chevron-down',13)+'</button>'+
  '<button id="lockKeep" aria-pressed="'+memory.locked+'" aria-label="'+lockLabel+'" title="'+lockLabel+'">'+ico(memory.locked?'lock':'lock-open',16)+'</button>'+
  '<button id="compare" '+(!memory.comparable||!g?'disabled':'')+' aria-pressed="'+comparing+'" aria-label="Compare puzzles" title="Compare puzzles">'+ico('columns-2',16)+'<span>'+(comparing?'Close':'Compare')+'</span></button>'
 $('#keepToggle').onclick=()=>toggleKeptMenu($('#keepMenu').hidden)
 $('#lockKeep').onclick=()=>{memory.lock();keepUI();notify(memory.locked?'Locked. New runs will keep this reference.':'Unlocked. Your next run can replace the reference.')}
 $('#compare').onclick=()=>{comparing=!comparing;keepUI();resetView()}
 const title=esc(shapeName(saved)),kind=esc(saved.params.style)
 const info=kind+' · '+saved.g.tiles.length+' pieces'
 $('#keepMenu').innerHTML='<div class="savedTop"><canvas width="172" height="166" aria-hidden="true"></canvas><div><strong>'+title+'</strong><span>'+info+'</span><span>'+esc(saved.opts.tile)+' · '+Number(saved.params.growth)+'× growth</span></div></div>'+
    '<p>'+(memory.locked?'Locked until you unlock it.':'Your last completed puzzle is kept automatically. Lock it to keep comparing against it.')+'</p>'+
    '<div class="menuActions"><button id="restore" class="primary" '+(memory.comparable?'':'disabled')+'>Restore</button>'+
    (memory.current&&memory.comparable?'<button id="keepCurrent" class="secondary" '+(memory.locked?'disabled':'')+'>Keep current</button>':'')+
    '<button class="secondary" id="forget" title="Clear kept puzzle" aria-label="Clear kept puzzle" '+(memory.locked?'disabled':'')+'>'+ico('trash-2',16)+'</button></div>'
 const mini=$('#keepMenu canvas').getContext('2d')
 paint(mini,saved.g,saved.frame,keptColors,86,83,Math.min(154/saved.g.W,154/saved.g.H),false)
 $('#restore').onclick=restoreKept
 if($('#keepCurrent'))$('#keepCurrent').onclick=()=>{memory.replace();keepUI();resetView();notify('Current puzzle kept.')}
 $('#forget').onclick=()=>{memory.clear();keepUI();resetView()}
 if(comparing){
   $('#pairLabels').innerHTML='<div><strong>Kept · '+kind+'</strong><small>'+saved.g.tiles.length+' pieces · '+Number(saved.params.growth)+'×</small><button id="restoreCompare">Restore</button></div>'+
    '<div><strong>Current · '+(stageNo===0?'Layout':esc(params.style))+'</strong><small>'+g.tiles.length+' pieces · '+params.growth+'×</small></div>'
   $('#restoreCompare').onclick=restoreKept
 }
 draw()
}
function paint(ctx,g,frame,colors,x,y,k,exporting,edit=false){
 ctx.save();ctx.translate(x-k*g.W/2,y-k*g.H/2);ctx.scale(k,k)
 ctx.lineJoin='round';ctx.lineCap='round'
 const p=frame.p
 function path(r){
   ctx.moveTo(p[2*r[0]],p[2*r[0]+1])
   for(let i=1;i<r.length;i++)ctx.lineTo(p[2*r[i]],p[2*r[i]+1])
 }
 frame.tiles.forEach((rings,i)=>{
   ctx.beginPath();for(const r of rings){path(r);ctx.closePath()}
   ctx.fillStyle=colors[i];ctx.fill('evenodd')
   if(theme==='Original'){
     // The original renderer outlined each filled tile, including shared edges.
     ctx.strokeStyle='#484747';ctx.lineWidth=g.H*.38/606;ctx.stroke()
   }
 })
 for(const type of [0,2,1]){
   if(!type&&theme==='Original')continue
   ctx.beginPath()
   for(const group of frame.groups)if(group.type===type)path(group.row)
   ctx.strokeStyle=theme==='White'?(exporting?(layers?['#0000ff','#ff0000','#008000'][type]:'#000'):'#243537'):type?'#173f41':'#294749'
   ctx.lineWidth=(type?1.65:1.03)*Math.min(1.7,Math.max(.63,Math.sqrt(k/40)))/k
   if(theme==='Original'){
     ctx.strokeStyle='#151515';ctx.lineWidth=g.H*.8/606
   }
   ctx.stroke()
 }
 const boxes=edit?drawTextHandles(ctx,lettering,g.W,g.H,k,selectedText,activeLayout||!!textDrag):[]
 ctx.restore()
 return boxes
}
function render(){
 const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(3,window.devicePixelRatio||1)
 if(!w||!h)return
 if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h)
 textPane=null
 if(!g||!frame)return
 const half=comparing?w/2:w,small=h<500
 const top=small?47:73,foot=small?49:73,caption=comparing?(small?32:56):0
 const avail=Math.max(45,h-top-foot-caption)
 const width=half-(comparing||w<650?22:80)
 const y=(h+top+caption-foot)*.5+view.y
 function pane(pos,graph,drawing,fill,current=false){
   const k=view.z*Math.min(width/graph.W,avail/graph.H)
   ctx.save();ctx.beginPath();ctx.rect(pos,0,half,h);ctx.clip()
   const cx=pos+half/2+view.x
   const boxes=paint(ctx,graph,drawing,fill,cx,y,k,stageNo===3,current&&stageNo===0)
   if(current)textPane={left:cx-k*graph.W/2,top:y-k*graph.H/2,k,boxes,start:pos}
   ctx.restore();return k
 }
 if(comparing)pane(0,memory.kept.g,memory.kept.frame,keptColors)
 const k=pane(comparing?half:0,g,frame,colors,true)
 const px=k*g.H/(stageNo===3?outputHeight:opts.height)
 const len=[1,2,5,10,20,25,50,100,200,500,1000].filter(a=>px*a<Math.min(92,w*.17)).at(-1)||1
 $('#ruler').innerHTML=len+' mm<div style="width:'+Math.round(px*len)+'px"></div>'
 $('#zoom .pct').textContent=Math.round(view.z*100)+'%'
}
function stats(){
 const h=stageNo===3?outputHeight:opts.height
 $('#stats').innerHTML=g?ico('shapes',17)+'<strong>'+g.tiles.length+' pieces</strong><i></i><span class="dimensions">'+Math.round(g.W/g.H*h)+' × '+h+' mm</span>':'Preparing shape…'
}
function resetView(){view={z:1,x:0,y:0};draw()}
function zoom(z,x=0,y=0){
 const old=view.z
 view.z=Math.max(.25,Math.min(16,z));view.x=x+(view.x-x)*view.z/old;view.y=y+(view.y-y)*view.z/old;draw()
}
const pointers=new Map
function setPlacing(on){
 placingText=on
 canvas.classList.toggle('placing',on)
 const button=$('#addText')
 if(button){button.textContent=on?'Cancel placement':'Add text';button.setAttribute('aria-pressed',String(on))}
}
function textPosition(e){
 const r=canvas.getBoundingClientRect(),x=e.clientX-r.left
 if(!textPane||x<textPane.start)return
 return [(x-textPane.left)/textPane.k,(e.clientY-r.top-textPane.top)/textPane.k]
}
canvas.onpointerdown=e=>{
 canvas.setPointerCapture(e.pointerId)
 const pt=stageNo===0&&!activeLayout&&textPosition(e)
 if(pt&&!pointers.size&&!textDrag){
   const [x,y]=pt
   if(placingText){
     if(x<0||x>g.W||y<0||y>g.H)return
     lettering.push({x:x/g.W,y:y/g.H,size:.035,font:'sans-serif',text:'Text'})
     selectedText=lettering.length-1;setPlacing(false);editText();recalc();draw()
     $('#textValue').focus();$('#textValue').select();return
   }
   const hit=textPane.boxes.findLastIndex(b=>b&&x>=b.left&&x<=b.right&&y>=b.top&&y<=b.bottom)
   if(hit!==selectedText){selectedText=hit;editText();draw()}
   if(hit>=0){
     const f=lettering[hit]
     textDrag={id:e.pointerId,field:f,dx:f.x-x/g.W,dy:f.y-y/g.H}
     return
   }
 }
 pointers.set(e.pointerId,[e.clientX,e.clientY])
}
canvas.onpointerup=canvas.onpointercancel=canvas.onlostpointercapture=e=>{
 pointers.delete(e.pointerId)
 if(textDrag?.id===e.pointerId){const moved=textDrag.moved;textDrag=null;if(moved)recalc();draw()}
}
canvas.onpointermove=e=>{
 if(textDrag?.id===e.pointerId){
   const pt=textPosition(e)
   if(pt){
     textDrag.moved=true
     textDrag.field.x=Math.max(0,Math.min(1,pt[0]/g.W+textDrag.dx))
     textDrag.field.y=Math.max(0,Math.min(1,pt[1]/g.H+textDrag.dy))
     draw()
   }
   return
 }
 let a=pointers.get(e.pointerId);if(!a)return
 let b=[e.clientX,e.clientY],delta=[b[0]-a[0],b[1]-a[1]],other=[...pointers].find(([i])=>i!==e.pointerId)?.[1]
 if(other){
   let r=canvas.getBoundingClientRect(),dist=x=>Math.hypot(x[0]-other[0],x[1]-other[1])
   zoom(view.z*dist(b)/Math.max(1,dist(a)),paneOffset((other[0]+a[0])/2-r.left,r.width),(other[1]+a[1]-r.height)/2-r.top-(comparing?26:0))
 }
 view.x+=delta[0]/(other?2:1);view.y+=delta[1]/(other?2:1)
 pointers.set(e.pointerId,b);draw()
}
function paneOffset(x,w){return comparing?x-(x<w/2?w*.25:w*.75):x-w/2}
canvas.onwheel=e=>{
 e.preventDefault();let r=canvas.getBoundingClientRect()
 zoom(view.z*Math.exp(-e.deltaY*(e.ctrlKey?.009:.0018)),paneOffset(e.clientX-r.left,r.width),e.clientY-r.top-r.height/2-(comparing?26:0))
}
canvas.ondblclick=resetView
function fullscreen(){
 let on=document.body.classList.toggle('full')
 $('#wide').innerHTML=ico(on?'minimize':'maximize',19);$('#wide').title=on?'Show editor':'Expand workspace';$('#wide').setAttribute('aria-label',$('#wide').title)
 resetView()
}
function stop(){
 memory.leave()
 runner?.terminate();runner=null;step=0;ratio=1;status='idle';fast=false;frame=base
}
function layoutRequest(){
 const art=name==='custom'?uploaded:artwork[name]
 const fields=lettering.map(f=>({x:f.x,y:f.y,size:f.size,tileInside:f.tileInside!==false,paths:shapeText(f).paths}))
 return {type:'layout',opt:opts,art,fields}
}
function acceptGrid(data){
 clearTimeout(delay);job?.terminate();job=null;task++
 g=data.g;frame=base=geometry(g);activeLayout=false
 if($('#textSize'))$('#textSize').value=+(lettering[selectedText].size*opts.height).toFixed(3)
 paintColors();stats();draw();nav();keepUI(true)
 $('#working').hidden=true
 if($('#next'))$('#next').disabled=false
}
function showPointCount(){
 if(!$('#counts')||!g)return
 $('#counts').textContent=pointCount(g,params).toLocaleString()+' simulation points'
}
function recalc(wait=0){
 stop();job?.terminate();clearTimeout(delay);const id=++task
 activeLayout=true;nav()
 $('#working').textContent='Building grid…';$('#working').hidden=false
 const next=$('#next');if(next)next.disabled=true
 delay=setTimeout(async()=>{
   try{await Promise.all(lettering.map(loadFont))}catch(e){if(id===task)problem(e.message);return}
   if(id!==task)return
   const w=job=makeWorker(hack.edits(0,params.style))
   w.onerror=()=>problem('Unable to start the tiling engine. Reload to try again.')
   w.onmessage=({data})=>{
     if(id!==task)return
     if(data.type==='error'){problem(data.message);return}
     if(data.type==='layout')acceptGrid(data)
   }
   try{w.postMessage(layoutRequest())}catch(e){problem(e.message)}
 },wait)
}
function problem(message){
 $('#working').hidden=true;notify(message,6500)
 if(stageNo===0){job?.terminate();$('#next').disabled=true;g=null;frame=base=null;activeLayout=false;draw();$('#stats').textContent='Check layout';nav();keepUI()}
 else{stop();go(1)}
 hack.reportFailure(stageNo,params.style,String(message))
}
function start(){
 stop()
 temperature=Math.max(0,params.annealing)/100;stageNo=2;status='running';panel();stats();draw()
 const w=runner=makeWorker(hack.edits(1,params.style))
 w.onerror=()=>problem('Simulation interrupted. Try fewer pieces or a lower growth target.')
 w.onmessage=({data:m})=>{
    if(w!==runner)return
    if(m.type==='error')return problem(m.message)
    if(m.type==='init'||m.type==='done')frame=m.frame
    if(m.type==='frame'){frame.p=m.p;temperature=m.temperature}
    if(m.step){step=m.step;ratio=m.ratio}
    if(m.type==='done'){status='done';w.terminate();runner=null;memory.finish(snapshot());panel()}
    progress();draw()
 }
 w.postMessage({type:'start',g,params})
}
function progress(){
 if(!$('#progress'))return
 const pc=status==='done'?100:Math.min(99,Math.floor(100*step/params.steps))
 $('#progress').value=pc;$('#percent').textContent=pc+'%'
 $('#phase').textContent=status==='done'?'Complete':status==='paused'?'Paused':step<params.steps*growthFraction(params.style)?'Growing edges':'Smoothing'
 if(step===params.steps&&status!=='done')$('#phase').textContent='Adjusting junctions'
 if($('#heat'))$('#heat').textContent=+(100*temperature).toFixed(1)+'%'
 $('#iterations').textContent=step+' / '+params.steps
 $('#actual').textContent=ratio.toFixed(2)+'×'
}
function pause(){
 status=status==='running'?'paused':'running'
 runner.postMessage({type:status==='paused'?'pause':'resume',fast});panel()
}
function nav(){
 $('#steps').innerHTML=stepNames.map((s,i)=>(i?'<i class="'+(stageNo>=i?'past':'')+'"></i>':'')+'<button '+(i===stageNo?'aria-current="step"':'')+' class="'+(i===stageNo?'current':i<stageNo?'past':'')+'" aria-label="'+s+'" '+(i!==stageNo&&(i===3&&status!=='done'||i===2&&status==='idle'||i===1&&(!g||activeLayout))?'disabled':'')+'><b>'+(i<stageNo?ico('check',15):i+1)+'</b><span>'+s+'</span></button>').join('')
 $$('#steps button').forEach((el,i)=>el.onclick=()=>go(i))
}
function go(n){
 if(n===stageNo||n!==0&&(!g||activeLayout))return
 if(n===2&&status==='idle')return start()
 if(n===3&&status!=='done')return
 setPlacing(false);textDrag=null
 if(n<2){stop();draw()}
 if(n===3){outputHeight=memory.current?.outputHeight||opts.height;beforeExport=theme;theme='White';views();paintColors()}
 if(stageNo===3){theme=beforeExport;views();paintColors()}
 stageNo=n;panel();stats();draw()
}
const controls={
 density:['Point density',1,4,1,'×','Sets the number of segments on movable edges from the first iteration to the last. Higher densities take longer. Type 0.5 for fewer points. Fixed artwork keeps its original sampling.'],
 alignment:['Axis alignment',0,16,.5,'','Favors horizontal and vertical cuts after the first 60% of the run. Set to 0 for free curves, 6 for rounded turns or 14 for square corners. The outline and fixed strokes stay in place.'],
 angle:['Junction angle',45,100,1,'°','Target minimum gap between branches where three cuts meet. An angular spring activates below the target plus 13°. A final pass rotates free ends toward the target when space permits. Fixed cuts never rotate.'],
 height:['Puzzle height',100,1000,10,'mm','Height of the whole shape. The SVG keeps its original proportions.'],
 size:['Piece size',12,85,1,'mm','Nominal side length of a square with the same area as a tile. Smaller values create more pieces.'],
 noise:['Grid noise',0,100,1,'%','Controls how far the grid shifts from its original positions.'],
 noiseScale:['Noise scale',.5,4,.1,'×','Smaller values create local bends. Larger values move wider groups of tiles together. At 1× the pattern has its original scale. Set Grid noise above zero to see the effect.'],
 growth:['Growth target',1,4.5,.1,'×','Multiplier for the resting length of each free edge. Actual lengths depend on the other forces.'],
 bend:['Bend resistance',.6,3,.1,'','Higher values smooth out sharp bends.'],
 curl:['Curl',0,12,.1,'','Preferred curvature in either direction. Larger values encourage tighter curves away from piece centers.'],
 clearance:['Clearance',.07,.25,.01,'','Target distance between unrelated edges as a fraction of piece size. This is a soft target.'],
 get head(){
   const allowZero=params.style==='Maze'||params.style==='Matrix'
   return ['Body radius',allowZero?0:.1,.4,.01,'','Reserves a rounded core near the center of each tile.'+(allowZero?' Set to zero to turn off the core force.':'')]
 },
 repel:['Repulsion',1,7,.25,'','How strongly edges push apart when closer than the clearance.'],
 annealing:['Simulated annealing',0,100,1,'%','Sets the initial temperature. Higher values let movable points explore more freely. Random forces cool to zero by 80% of the run. The same grid seed repeats the experiment. Set to zero to switch it off.'],
 steps:['Iterations',120,800,20,'','More iterations give the edges more time to move and settle. Enter a positive whole number.'],
 heightOut:['Export height',100,1000,1,'mm','Scales the finished geometry without changing the number of pieces.']
}
function read(id){return id==='heightOut'?outputHeight:(id in opts?opts:params)[id]}
function field(id){
 const [title,min,max,step,u,hint]=controls[id],v=read(id)
 const limits=' min="'+min+'" max="'+max+'" step="'+step+'"'
 const numeric=id==='heightOut'?limits:' step="'+(id==='steps'?'1':'any')+'"'
 return '<div class="field" data-field="'+id+'"><div class="row"><div class="label"><label for="range-'+id+'">'+title+'</label><button class="hint" aria-label="About '+title+'" title="'+esc(hint)+'">'+ico('info',14)+'</button></div><div class="input"><input aria-label="'+title+' value" type="number" inputmode="decimal"'+numeric+' value="'+v+'"><span>'+u+'</span></div></div><input id="range-'+id+'" type="range"'+limits+' value="'+v+'"></div>'
}
function bindFields(){
 $$('[data-field]').forEach(group=>{
    const id=group.dataset.field,[title,min,max,,unit,hint]=controls[id],num=group.querySelector('input[type=number]'),range=group.querySelector('input[type=range]')
    group.querySelector('.hint').onclick=()=>dialog(title,'<p>'+hint+'</p>')
    // The range element handles its own visual limits and step. Only read
    // its rounded value back when the user actually moves the slider.
    function display(v){
      num.value=v
      range.value=v
      range.style.setProperty('--fill',100*(range.valueAsNumber-min)/(max-min)+'%')
      range.setAttribute('aria-valuetext',v+unit)
    }
    function update(v){
      if(!Number.isFinite(v))return display(read(id))
      if(id==='steps'&&(!Number.isInteger(v)||v<1)){
        notify('Iterations must be a positive whole number.')
        return display(read(id))
      }
      if(id==='heightOut')v=Math.min(max,Math.max(min,Math.round(v)))
      display(v)
      if(v===read(id))return
      if(id==='heightOut'){outputHeight=v;memory.exportSettings(outputHeight,layers);stats();exportSummary();draw()}
      else if(id in opts){opts[id]=v;recalc(100)}
      else{params[id]=v;showPointCount();if(comparing)keepUI()}
    }
    display(read(id))
    num.onchange=()=>update(num.valueAsNumber)
    num.onkeydown=e=>{if(e.key==='Enter')num.blur()}
    range.oninput=()=>update(range.valueAsNumber)
 })
}
function row(k,v,id=''){return '<div class="row"><span>'+k+'</span><strong id="'+id+'">'+v+'</strong></div>'}
function exportSummary(){
 const mm=outputHeight/g.H
 $('#exportSummary').innerHTML=row('Pieces',g.tiles.length)+row('Width × height',+(g.W*mm).toFixed(1)+' × '+outputHeight+' mm')+row('Cut length',(length(frame)*mm/1000).toFixed(2)+' m')
}
let settingsOpen=false
function forceSettings(){
 const sliders=['growth','bend','curl','clearance','repel','head','angle','alignment','annealing','steps','density']
 return '<details id="forceSettings"'+(settingsOpen?' open':'')+'>'+
   '<summary>'+ico('sliders-horizontal',17)+'Settings'+ico('chevron-down',18)+'</summary>'+
   sliders.map(field).join('')+'<div id="counts"></div></details>'
}
function styleChooser(){
 const selected=params.style
 return '<div class="title presetTitle"><h3>Cut style</h3><button class="original" data-style="Coil" aria-pressed="'+(selected==='Coil')+'">Coil original</button></div>'+
 '<div id="styles">'+Object.keys(samples).map(k=>'<button data-style="'+k+'" aria-pressed="'+(k===selected)+'" title="'+esc(styles[k].description)+'"><svg aria-hidden="true" viewBox="0 0 100 100"><path d="'+samples[k]+'"/></svg>'+k+'</button>').join('')+'</div>'+
 '<div class="title scriptRow"><span>'+selected+'</span>'+hack.trigger(1,selected,ico)+'</div><p class="styleHint">'+styles[selected].description+'</p><div id="codePanel" hidden></div>'
}
function useStyle(style){
 if(params.style===style)return
 const open=!$('#codePanel').hidden
 Object.assign(params,styleParams(style));panel()
 if(open)$('#codeBtn').click()
}
const exampleSVG='<svg xmlns="http://www.w3.org/2000/svg"\n     viewBox="0 0 120 90">\n  <path fill="#ffcaca" fill-rule="evenodd"\n    d="M5 5H115V85H5Z M45 15H75V35H45Z"/>\n  <path fill="none" stroke="black"\n    d="M5 55 Q60 25 115 55"/>\n</svg>'
function svgGuide(){
 dialog('Preparing your SVG',
  '<div class="svgIntro">'+exampleSVG+'<div><strong>Fill the puzzle area</strong><p>Use closed shapes with a visible fill. Leave the background transparent. White also counts as filled.</p></div></div>'+
  '<h3>Holes and fixed cuts</h3><p>To make a hole, place the cutout on top of the puzzle shape, select both and choose <strong>Subtract</strong> (the SVG example uses <code>fill-rule="evenodd"</code>).</p><p>Give internal lines a visible stroke and <code>fill="none"</code>. They stay fixed along their centerlines. For a complete cut, connect each end to the outline or another cut.</p>'+
  '<h3>File requirements</h3><p>Use paths, lines, polygons, polylines, rectangles, circles or ellipses with numeric coordinates. Convert text, symbols and images to paths and expand masks and clipping paths. Keep the SVG under 4 MB and 24,000 sampled points. Set the physical height in Layout.</p>'+
  '<div class="title"><h3>Example</h3><button id="copySVG" class="subtle">Copy SVG</button></div><pre>'+esc(exampleSVG)+'</pre>')
 $('#copySVG').onclick=async()=>{
   try{await navigator.clipboard.writeText(exampleSVG);$('#copySVG').textContent='Copied'}
   catch{const range=document.createRange();range.selectNodeContents($('#modal pre'));const s=getSelection();s.removeAllRanges();s.addRange(range);$('#copySVG').textContent='Selected'}
 }
}
function editText(){
 const editor=$('#textEditor')
 if(!editor)return
 editor.replaceChildren()
 if(!lettering.length)return
 editor.innerHTML='<label>Text field<select id="textList"><option value="-1">Select a field</option></select></label>'
 const list=$('#textList'),title=(f,i)=>f.text.trim().split('\n')[0]||'Field '+(i+1)
 lettering.forEach((f,i)=>list.add(new Option(title(f,i),i)))
 list.value=selectedText
 list.onchange=()=>{setPlacing(false);selectedText=Number(list.value);editText();draw()}
 const f=lettering[selectedText]
 if(!f)return
 editor.insertAdjacentHTML('beforeend',
   '<label>Text<textarea id="textValue" rows="2"></textarea></label>'+
   '<div class="row textFace"><label>Font<select id="textFont"></select></label><label>Size (mm)<input type="number" step="any" min="0.01" id="textSize"></label></div>'+
   '<div class="fontStyles"><label><input type="checkbox" id="textBold"> Bold</label><label><input type="checkbox" id="textItalic"> Italic</label></div>'+
   '<fieldset class="textAlign"><legend>Alignment</legend><div>'+['left','center','right'].map(value=>'<label><input type="radio" name="textAlign" value="'+value+'">'+value+'</label>').join('')+'</div></fieldset>'+
   '<div class="row"><label>Letter spacing (%)<input type="number" step="1" id="letterSpacing"></label><label>Line spacing (%)<input type="number" min="0" step="5" id="lineSpacing"></label></div>'+
   '<div class="fontStyles"><label><input type="checkbox" role="switch" id="tileInside"> Tile inside letters</label></div>'+
   '<button class="subtle" id="deleteText">Remove text</button>')
 const input=$('#textValue'),font=$('#textFont'),size=$('#textSize')
 input.value=f.text
 input.oninput=()=>{f.text=input.value;list.selectedOptions[0].text=title(f,selectedText);recalc(200);draw()}
 for(const [key,label] of Object.entries(fonts))font.add(new Option(label,key))
 for(const family of availableFamilies())font.add(new Option(family,family))
 const tileInside=$('#tileInside')
 tileInside.checked=f.tileInside!==false
 tileInside.onchange=()=>{f.tileInside=tileInside.checked;recalc();draw()}
 const bold=$('#textBold'),italic=$('#textItalic')
 const updateStyles=()=>{
   bold.checked=f.font===blackFamily||!!f.bold;bold.disabled=f.font===blackFamily
   italic.checked=!!f.italic
 }
 font.value=f.font;updateStyles()
 font.onchange=()=>{f.font=font.value;updateStyles();recalc();draw()}
 bold.onchange=italic.onchange=()=>{
   if(!bold.disabled)f.bold=bold.checked
   f.italic=italic.checked;recalc();draw()
 }
 for(const button of editor.querySelectorAll('[name=textAlign]')){
   button.checked=button.value===(f.align??'left')
   button.onchange=()=>{f.align=button.value;recalc();draw()}
 }
 for(const [prop,initial] of [['letterSpacing',0],['lineSpacing',1.2]]){
   const control=$('#'+prop)
   const refresh=()=>{control.value=+((f[prop]??initial)*100).toFixed(4)}
   refresh()
   control.onchange=()=>{
     const v=control.valueAsNumber
     if(Number.isFinite(v)&&(prop!=='lineSpacing'||v>=0)){f[prop]=v/100;recalc();draw()}
     refresh()
   }
 }
 size.value=+(f.size*opts.height).toFixed(3)
 size.onchange=()=>{if(size.valueAsNumber>0)f.size=size.valueAsNumber/opts.height;size.value=+(f.size*opts.height).toFixed(3);recalc();draw()}
 $('#deleteText').onclick=()=>{lettering.splice(selectedText,1);selectedText=-1;editText();recalc();draw()}
}
function panel(){
 const settings=$('#forceSettings')
 if(settings)settingsOpen=settings.open
 hack.unmount();nav();keepUI()
 const fields=$('#fields'),actions=$('#actions')
 fields.scrollTop=0
 let next,icon=''
 if(stageNo===0){
   fields.innerHTML='<div class="title"><h2>Shape</h2><div class="uploadGroup"><button id="svgHelp" title="SVG format guide" aria-label="SVG format guide">'+ico('info',18)+'</button><button class="upload">'+ico('upload',16)+'Upload SVG</button></div></div><div class="options art">'+Object.keys(presets).map(k=>'<button class="'+(name===k?'active':'')+'" aria-pressed="'+(name===k)+'" data-shape="'+k+'"><div class="thumb">'+artIcon(k)+'</div>'+k+'</button>').join('')+'</div>'+
   (uploaded?'<div class="filecard '+(name==='custom'?'active':'')+'"><button data-shape="custom">'+ico('file-code-2')+'<span>'+esc(customName)+'</span></button><button id="remove" aria-label="Remove upload">'+ico('x',16)+'</button></div>':'')+
   '<hr><div class="title"><h2>Text</h2><button class="subtle" id="addText"></button></div><div id="textEditor"></div>'+
   '<hr><div class="title"><h2>Tiling</h2>'+hack.trigger(0,params.style,ico)+'</div><div class="options tiling">'+[['hex','Hexagon'],['brick','Brick'],['voronoi','Voronoi']].map(([k,v])=>'<button class="tile '+(opts.tile===k?'active':'')+'" aria-pressed="'+(opts.tile===k)+'" data-tile="'+k+'">'+tileIcon(k)+v+'</button>').join('')+'</div><div id="codePanel" hidden></div>'+
   field('size')+field('noise')+field('noiseScale')+'<div class="row seed"><label class="label" for="seed">Seed</label><div class="input"><input type="number" inputmode="numeric" id="seed" step="1" value="'+opts.seed+'"><button id="shuffle" aria-label="Randomize seed" title="Randomize seed">'+ico('shuffle',16)+'</button></div></div><hr><h2>Dimensions</h2>'+field('height')
   editText();setPlacing(placingText)
   $('#addText').onclick=async({currentTarget:button})=>{
     if(placingText){setPlacing(false);return}
     button.disabled=true
     try{
       await loadFont()
       if(button.isConnected){setPlacing(true);notify('Click the puzzle to place text.')}
     }catch(e){notify(e.message)}
     finally{button.disabled=false}
   }
   $('#svgHelp').onclick=svgGuide
   $('.upload').onclick=()=>$('#file').click()
   if(uploaded)$('#remove').onclick=()=>{uploaded=null;if(name==='custom'){name='Octopus';resetView();recalc()}panel()}
   $$('[data-shape]').forEach(b=>b.onclick=()=>{if(name===b.dataset.shape)return;name=b.dataset.shape;resetView();panel();recalc()})
   $$('[data-tile]').forEach(b=>b.onclick=()=>{if(opts.tile===b.dataset.tile)return;opts.tile=b.dataset.tile;$$('[data-tile]').forEach(item=>{item.classList.toggle('active',item===b);item.setAttribute('aria-pressed',item===b)})
     recalc()})
   $('#seed').onchange=e=>{if(Number.isFinite(e.target.valueAsNumber))opts.seed=Math.round(e.target.valueAsNumber);e.target.value=opts.seed;recalc()}
   $('#seed').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
   $('#shuffle').onclick=()=>{$('#seed').value=opts.seed=Math.floor(Math.random()*99999);recalc()}
   next='Continue to physics'
 }else if(stageNo===1){
   fields.innerHTML='<div class="title"><h2>Forces</h2><button class="subtle" id="defaults">'+ico('rotate-ccw',15)+'Defaults</button></div>'+
     styleChooser()+forceSettings()
   $$('[data-style]').forEach(b=>b.onclick=()=>useStyle(b.dataset.style))
   $('#defaults').onclick=()=>{Object.assign(params,forces);panel()}
   next='Run simulation';icon='play'
 }else if(stageNo===2){
   const complete=status==='done'
   fields.innerHTML='<h2>Simulation</h2><div class="progress"><div class="row"><strong id="percent"></strong><small id="phase"></small></div><progress id="progress" max="100" value="0"></progress></div><div class="controlrow">'+
    (complete?'<button id="again" class="secondary" style="flex:1">'+ico('refresh-cw',17)+'Run again</button>':'<button class="primary" id="pause">'+(status==='paused'?ico('play')+'Resume':ico('pause')+'Pause')+'</button><button id="speed" class="secondary" title="Toggle fast preview">'+(fast?'Fast':'1×')+'</button><button id="again" aria-label="Restart simulation" title="Restart simulation" class="secondary">'+ico('rotate-ccw')+'</button>')+'</div><hr><h3>Run details</h3><div class="summary">'+row('Cut style',params.style)+row('Iterations','','iterations')+(params.annealing>0?(complete?row('Initial temperature',params.annealing+'%'):row('Temperature','','heat')):'')+row('Pieces',g.tiles.length)+row('Simulation points',pointCount(g,params).toLocaleString())+(complete&&frame.polish?row('Junctions adjusted',Number(frame.polish.adjusted)||0):'')+row('Growth target',params.growth+'×')+row('Edge length','','actual')+row('Grid seed',opts.seed)+'</div><p class="desc">'+(complete?'Zoom in to check the curves before exporting.'+(frame.polish?.fixed?' Some fixed cuts meet below the target angle.':''):'The outline and fixed artwork stay in place while shared edges grow.')+'</p>'
   if(!complete){
     $('#pause').onclick=pause
     $('#speed').onclick=()=>{fast=!fast;$('#speed').textContent=fast?'Fast':'1×';if(status==='running')runner.postMessage({type:'resume',fast})}
   }
   $('#again').onclick=start
   next='Continue to export';progress()
 }else{
   fields.innerHTML='<h2>Export SVG</h2><p class="desc">Shared edges are drawn once. The file uses millimetres and has no kerf offset.</p><div class="summary" id="exportSummary"></div>'+field('heightOut')+'<div class="field"><label class="label" for="layers">Cut colors</label><select id="layers"><option value="color">Separate by operation</option><option value="black">All black</option></select></div><div id="legend"></div><hr><p>Check the scale, cut order and material clearance in your laser software. Use a test cut before the full puzzle.</p>'
   exportSummary();$('#layers').value=layers?'color':'black'
   $('#layers').onchange=()=>{
     layers=$('#layers').value==='color';memory.exportSettings(outputHeight,layers)
     const items=[['Shared edges','Blue','#0000da'],['Contours','Red','#d00'],['Fixed strokes','Green','green']]
     const keys=[0,2,1].filter(id=>frame.groups.some(group=>group.type===id))
     $('#legend').innerHTML=layers?'<div class="summary">'+keys.map(i=>{
       let [title,label,c]=items[i]
       return row(title,'<span style="color:'+c+'">'+label+'</span>')
     }).join('')+'</div>':''
     if(g.openEnds)$('#legend').innerHTML+='<p class="warning">'+Number(g.openEnds)+' open stroke '+(g.openEnds===1?'end':'ends')+'. Check that each open cut is intentional.</p>'
     if(theme!=='White'){theme='White';views();paintColors()}
     draw()
   }
   $('#layers').onchange()
   next='Download SVG';icon='download'
 }
 actions.innerHTML=(stageNo?'<button class="secondary" id="back">Back</button>':'')+'<button class="primary" id="next">'+(icon?ico(icon):'')+next+'</button>'
 if(stageNo)$('#back').onclick=()=>go(stageNo-1)
 $('#next').disabled=stageNo===2&&status!=='done'||stageNo===0&&(!g||activeLayout)
 $('#next').onclick=()=>stageNo===3?save():go(stageNo+1)
 bindFields()
 if(stageNo<=1)mountEditor()
 showPointCount()
}
function mountEditor(){
 hack.mount({stage:stageNo,style:params.style,ico,
   payload:stageNo===0?layoutRequest:()=>({type:'check',params,g}),
   commit:stageNo===0?acceptGrid:showPointCount
 })
}
function save(){
 const svg=output(frame,g,outputHeight,layers)
 const a=document.createElement('a')
 a.download=(name==='custom'?customName.replace(/\.svg$/i,''):name)+'-'+g.tiles.length+'pcs-'+outputHeight+'mm.svg'
 a.href=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}))
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)
}
async function loadFile(file){
 if(!file)return
 try{
   if(!file.name.toLowerCase().endsWith('.svg'))throw Error('Choose an SVG file.')
   if(file.size>4000000)throw Error('Use an SVG smaller than 4 MB.')
   const str=await file.text()
   uploaded=str.trim()===sourceText.trim()?artwork.Octopus:importSVG(str)
   customName=file.name;name='custom';if(stageNo===3)theme=beforeExport;stageNo=0;views();resetView();panel();recalc()
 }catch(e){dialog('Could not load SVG','<p>'+esc(e.message)+'</p><p>Use filled vector paths for the puzzle area and strokes for fixed cuts.</p>')}
}
function setup(){
 $('#reset').innerHTML=ico('rotate-ccw',17)+'<span>Reset</span>'
 $('#reset').onclick=()=>dialog('Reset project?','<p>This restores the default layout and resets the editor. Your locked puzzle or latest completed run stays available.</p>','Reset project',()=>{
    lettering=[];selectedText=-1;setPlacing(false);hack.resetCode();Object.assign(opts,defaults);Object.assign(params,forces);stageNo=0;name='Octopus';uploaded=null;theme='Original';layers=true;resetView();views();panel();recalc()
 })
 $('#guide').innerHTML=ico('book-open',17)+'<span>Guide</span>';$('#guide').setAttribute('aria-label','Guide')
 $('#guide').onclick=()=>dialog('Puzzle Studio guide','<h3>Layout</h3><p>Pick a shape or drop an SVG onto the canvas. Filled areas become tiles. Strokes stay fixed, and small edge fragments merge with neighbors. In Layout and Physics, type a number directly to go beyond the slider range or between ticks. Press Enter or tap outside the box to apply it. Grid noise controls the amount of distortion. Noise scale controls how many neighboring tiles move together. Use plain paths and shapes. Set fill to none for strokes that should only act as cuts. Expand masks, text and symbols first. Use Add text, click the puzzle, then choose a font, size and alignment. Letter and line spacing are percentages of font size. Choose Arial Black for extra-heavy lettering if installed. Turn off Tile inside letters to keep grid cuts out of the letter strokes. Drag a field to move it. Letter outlines become fixed cuts inside the puzzle. The octopus starts with a staggered brick grid. Its seed controls the grid distortion and the variation in seam growth.</p><h3>Physics and simulation</h3><p>Choose a cut style and run it as is, or open <strong>Settings</strong> to adjust the forces, junction angle, iteration count and point density. Every step runs at the selected density. Matrix lets the springs grow freely, then brings in <strong>Axis alignment</strong> to favor horizontal and vertical segments. Lower it for softer turns or try it on another style. Turn up <strong>Simulated annealing</strong> to add random motion early in the run. It cools to zero for the final 20%. Change the grid seed to try a different sequence. The six presets are Coil interpretations of <a href="https://n-e-r-v-o-u-s.com/blog/?p=9738" target="_blank" rel="noopener noreferrer">Nervous System’s cut styles</a>. Choose less growth for thicker arms. Going back to the settings resets the run.</p><h3>Editing JavaScript</h3><p>Use Edit code in Layout or Edit forces in Physics. Each editor contains a full script. Start with combine() to change the weight of a force. Apply tests the script before using it. Restore resets the open script. Download your code to reuse it. Each force preset has its own edits.</p><h3>Keep and compare</h3><p>The last completed puzzle is kept in this browser. Compare shows both designs at the same zoom. Lock the reference to keep it across later runs. Restore brings back its exact cuts, settings and scripts.</p><h3>Inspect and export</h3><p>Drag to pan, scroll or pinch to zoom, and double-click to fit. Colors help identify pieces. The SVG contains centerlines only.</p><p>Your design stays in this browser. Download an SVG for a permanent copy. Clear a saved comparison from the Kept menu.</p>')
 $('#zoom').innerHTML='<button title="Zoom out" aria-label="Zoom out">'+ico('minus')+'</button><button class="pct" title="Reset zoom">100%</button><button title="Zoom in" aria-label="Zoom in">'+ico('plus')+'</button><i></i><button aria-label="Fit to view" title="Fit to view">'+ico('scan',18)+'</button>'
 $$('#zoom button').forEach((b,i)=>b.onclick=[()=>zoom(view.z/1.25),resetView,()=>zoom(view.z*1.25),resetView][i])
 $('#wide').innerHTML=ico('maximize',19);$('#wide').onclick=fullscreen
 $('#colors').onclick=()=>$('#swatches').hidden=!$('#swatches').hidden
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('.modes'))$('#swatches').hidden=true;if(!e.target.closest('#memory'))toggleKeptMenu(false)})
 document.addEventListener('keydown',e=>{if(e.key==='Escape'){setPlacing(false);if(document.body.classList.contains('full'))fullscreen();$('#swatches').hidden=true;toggleKeptMenu(false)}})
 $('#file').onchange=e=>{loadFile(e.target.files[0]);e.target.value=''}
 document.ondragover=e=>{if(!e.dataTransfer.types.includes('Files'))return;e.preventDefault();$('#drop').hidden=false}
 document.ondragleave=e=>{if(!e.relatedTarget)$('#drop').hidden=true}
 document.ondrop=e=>{if(!e.dataTransfer.types.includes('Files'))return;e.preventDefault();$('#drop').hidden=true;loadFile(e.dataTransfer.files[0])}
 new ResizeObserver(draw).observe(stage)
 views();panel();recalc();loadKept()
}
try{
 const [octopus,original]=await Promise.all([fetch('./octopus.json').then(r=>r.json()),fetch('./octopus2.svg').then(r=>r.text())])
 sourceText=original
 for(let [k,d] of Object.entries(presets))artwork[k]=d?fromPath(d):octopus
 setup()
}catch(e){notify('Could not open the studio. '+e.message,15000);console.error(e)}
