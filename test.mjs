import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {layout} from './docs/layout.js'
import {simulation} from './docs/physics.js'
import {fromPath,presets} from './docs/art.js'
import {finish,length as cutLength,output} from './docs/finalize.js'

const octopus=JSON.parse(readFileSync(new URL('./docs/octopus.json',import.meta.url)))
const options={height:500,size:32,tile:'hex',noise:20,seed:42}
for(const [key,path] of Object.entries(presets)){
 const art=path?fromPath(path):octopus
 for(const tile of ['hex','brick','voronoi']){
   const g=layout(art,{...options,tile})
   assert.ok(g.tiles.length>100,key+' '+tile)
   assert.equal(g.openEnds,0)
   const edges=new Set()
   for(const [a,b,type,i,j] of g.rods){
     assert.notEqual(a,b)
     const edge=[Math.min(a,b),Math.max(a,b)].join(',')
     assert.ok(!edges.has(edge),'duplicate segment')
     edges.add(edge)
     if(!type)assert.ok(i!==j&&i>=0&&j>=0,'shared seam must join two distinct tiles')
   }
 }
}

const example=fromPath('M0 0H200V100H0Z M75 30H125V70H75Z')
example.lines=[[[0,20],[200,20]]]
const g=layout(example,{...options,height:150,size:30})
const cuts=g.rods.filter(r=>r[2]===2)
const cutWidth=cuts.reduce((s,[a,b])=>s+Math.abs(g.points[a][0]-g.points[b][0]),0)
assert.ok(Math.abs(cutWidth-g.W)<1e-8)
const settings={growth:3,bend:2.1,curl:4,clearance:.14,repel:4,head:.26,steps:120}
const sim=simulation(g,settings)
const initial=sim.p.slice()
for(let i=1;i<=settings.steps;i++)sim.relax(i)
assert.ok(sim.ratio()>1.2)
const result=finish(sim)
assert.equal(result.tiles.length,g.tiles.length)
assert.ok(result.p.every(Number.isFinite))
for(const {type,row} of result.groups)if(type)for(const v of row){
 assert.equal(result.p[v*2],initial[v*2])
 assert.equal(result.p[v*2+1],initial[v*2+1])
}
const svg=output(result,g,150,true)
assert.match(svg,/width="300mm" height="150mm"/)
for(const id of ['seams','outline','artwork'])assert.ok(svg.includes('id="'+id+'"'))
assert.ok(!svg.includes('NaN'))
console.log('Passed twelve preset layouts, a holed shape with a fixed cut, simulation and SVG export.')

import {pointCount,runModel} from './docs/physics.js'
import {defaults as rules} from './docs/rules.js'
import {polishJunctions} from './docs/polish.js'
const rectangle=fromPath('M0 0H200V100H0Z')
const sliced=layout(rectangle,{...options,height:100,size:50},{...rules,hex:()=>[[[2,0],[2,2]]]})
assert.equal(sliced.tiles.length,2)
assert.throws(()=>layout(rectangle,options,{...rules,hex:()=>[[0,1]]}),/endpoints/)
const stationary=runModel(sliced,settings,{...rules,spring:()=>0,bow:()=>0})
stationary.step(1)
assert.ok(Math.abs(stationary.current.ratio()-1)<1e-5)
assert.throws(()=>runModel(g,settings,{...rules,field:()=>[NaN,0]}).step(1),/external field/)

const denseParams={...settings,density:3,angle:78}
const dense=runModel(g,denseParams)
const fixedCoordinates=s=>s.groups.filter(v=>v.type).map(v=>v.row.map(i=>[s.p[2*i],s.p[2*i+1]]))
const locked=fixedCoordinates(dense.current)
const mesh=dense.current.p
assert.equal(mesh.length/2,pointCount(g,denseParams))
for(let i=1;i<=settings.steps;i++){
 dense.step(i)
 assert.strictEqual(dense.current.p,mesh,'The simulation must keep its original full mesh')
}
assert.ok(dense.current.p.length>initial.length)
const smooth=finish(dense.current)
assert.deepEqual(fixedCoordinates(smooth),locked)
assert.ok(smooth.p.every(Number.isFinite))
assert.equal(smooth.tiles.length,g.tiles.length)
const rad=Math.PI/180
const rays={p:Float64Array.from([0,0, 1,0, .05,.05, .25,.25, .5,.5, -1,0]),
            groups:[{row:[0,1],type:2},{row:[0,2,3,4],type:0},{row:[0,5],type:1}]}
const report=polishJunctions(rays,72)
assert.equal(report.adjusted,1)
assert.ok(Math.abs(Math.atan2(rays.p[5],rays.p[4])/rad-72)<1e-4)
assert.deepEqual(fixedCoordinates(rays),[[[0,0],[1,0]],[[0,0],[-1,0]]])
console.log('Passed custom grid, force, constant density, fixed-stroke and junction regression tests.')

import {Keep} from './docs/keep.js'
import {program,edits,saveCode,loadCode,resetCode} from './docs/hack.js'
import {styles,styleParams} from './docs/styles.js'
import {samples} from './docs/samples.js'

// Evaluate only the repository's own editor templates, with the same
// bindings as the custom worker. Compare with the native solver path.
function compiled(stage,style) {
 const key=stage?'physics-'+style:'layout'
 const {code,bindings}=edits(stage,style,{[key]:program(stage,style)})
 return Function('"use strict";\n'+code+'\nreturn {'+bindings+'}')()
}
const grid=compiled(0)
assert.deepEqual(Object.keys(grid),['hex','brick','voronoi','warp'])
assert.deepEqual(layout(example,{...options,height:150,size:30},{...rules,...grid}),g)
assert.deepEqual(Object.keys(samples).sort(),Object.keys(styles).filter(k=>k!=='Coil').sort())
const unique=new Set()
for(const style of Object.keys(styles)){
 const cfg={...styleParams(style),density:2,angle:72,annealing:55,steps:28}
 const native=runModel(g,cfg)
 const custom=runModel(g,cfg,{...rules,...compiled(1,style)})
 const walls=fixedCoordinates(native.current)
 for(let j=1;j<=cfg.steps;j++){native.step(j);custom.step(j)}
 assert.deepEqual(native.current.p,custom.current.p,style+' editor must match native forces')
 const shape=finish(native.current)
 assert.ok(shape.p.every(Number.isFinite))
 assert.deepEqual(fixedCoordinates(shape),walls)
 assert.equal(shape.tiles.length,g.tiles.length)
 unique.add(output(shape,g,150,true))
}
assert.equal(unique.size,Object.keys(styles).length)
const off=runModel(sliced,settings,{...rules,combine:()=>[0,0]})
const before=off.current.p.slice()
for(let i=1;i<=12;i++)off.step(i)
assert.deepEqual(off.current.p,before)
assert.throws(()=>runModel(g,settings,{...rules,combine:()=>[0,Infinity]}).step(1),/combined force/)

let persisted
const keep=new Keep(v=>{persisted=structuredClone(v)})
const code={'physics-Wave':program(1,'Wave').replace('add(forces.pattern, drive)','add(forces.pattern, 0.87 * drive)')}
loadCode({applied:code,drafts:{layout:'// draft'}})
const A={frame:result,params:styleParams('Wave'),scripts:saveCode(),layers:true,outputHeight:500}
resetCode()
const B={frame:smooth,params:styleParams('Coral'),scripts:saveCode(),layers:true,outputHeight:500}
keep.finish(A)
assert.equal(keep.comparable,false)
keep.leave()
keep.leave() // interrupted run
assert.equal(keep.kept,A)
keep.finish(B)
assert.equal(keep.kept,A)
assert.ok(keep.comparable)
assert.deepEqual(persisted.puzzle,B)
assert.equal(keep.restore(),A)
assert.equal(keep.kept,B)
assert.equal(keep.restore(),B)
keep.lock()
keep.clear()
keep.replace()
assert.equal(keep.kept,A)
keep.finish(B)
assert.equal(keep.restore(),A)
keep.exportSettings(430,false)
assert.equal(A.outputHeight,500)
assert.equal(A.layers,true)
const reopened=new Keep()
reopened.load(persisted)
assert.ok(reopened.locked)
const restored=reopened.restore()
assert.deepEqual(restored.frame.p,result.p)
loadCode(restored.scripts)
assert.equal(edits(1,'Wave').code,code['physics-Wave'])
assert.equal(edits(1,'Coral'),null)
assert.equal(saveCode().drafts.layout,'// draft')
reopened.lock()
reopened.exportSettings(420,false)
assert.equal(reopened.kept.outputHeight,420)
reopened.finish(B)
reopened.leave()
assert.equal(reopened.kept,B)
reopened.clear()
assert.equal(reopened.kept,null)
resetCode()
console.log('Passed all seven force styles, unified editors, force mixing, keep, compare, swap, lock and restore.')

const mazeZero={...styleParams('Maze'),head:0,steps:120}
const coreless=runModel(g,mazeZero,{...rules,body:()=>assert.fail('Zero radius must disable core repulsion')})
assert.ok(coreless.current.centers.every(c=>c[2]===0))
for(let i=1;i<=mazeZero.steps;i++)coreless.step(i)
assert.ok(coreless.current.p.every(Number.isFinite))

// Both axes minimize the energy. The force on the first endpoint is
// its gradient with respect to the displacement from first to second.
const axisEnergy=(x,y)=>7*x*x*y*y/(x*x+y*y)
assert.deepEqual(rules.alignment(0,0,14),[0,0])
assert.deepEqual(rules.alignment(0,.3,14),[0,0])
assert.deepEqual(rules.alignment(.3,0,14),[0,0])
for(const [x,y] of [[.23,-.18],[-.08,.26],[.12,.12]]){
 const [fx,fy]=rules.alignment(x,y,14),h=1e-6
 assert.ok(Math.abs(fx-(axisEnergy(x+h,y)-axisEnergy(x-h,y))/(2*h))<1e-8)
 assert.ok(Math.abs(fy-(axisEnergy(x,y+h)-axisEnergy(x,y-h))/(2*h))<1e-8)
 assert.deepEqual(rules.alignment(-x,-y,14),[-fx,-fy])
 assert.deepEqual(rules.alignment(y,x,14),[fy,fx])
}
const matrixGrid=layout(fromPath('M0 0H7V6H0Z'),{...options,height:192})
const matrixConfig={...styleParams('Matrix'),steps:360,density:1,angle:72}
const matrixModel=runModel(matrixGrid,matrixConfig)
const freeModel=runModel(matrixGrid,{...matrixConfig,alignment:0})
const border=fixedCoordinates(matrixModel.current)
for(let step=1;step<=matrixConfig.steps;step++){
 matrixModel.step(step)
 freeModel.step(step)
 if(step===216)assert.deepEqual(matrixModel.current.p,freeModel.current.p,'free growth before alignment')
}
assert.notDeepEqual(matrixModel.current.p,freeModel.current.p)
assert.ok(matrixModel.current.ratio()>2)
const aligned=finish(matrixModel.current)
assert.deepEqual(fixedCoordinates(aligned),border)
let totalLength=0,axisLength=0,bothSides=0,longCuts=0
for(const {row,type} of aligned.groups){
 if(type)continue
 const [a,b]=matrixGrid.points[row[0]],[c,d]=matrixGrid.points[row.at(-1)]
 const span=Math.hypot(c-a,d-b)
 const offsets=row.map(i=>((aligned.p[2*i+1]-b)*(c-a)-(aligned.p[2*i]-a)*(d-b))/span)
 if(span>=.4){
   longCuts++
   if(Math.max(...offsets)>.08&&Math.min(...offsets)<-.08)bothSides++
 }
 for(let i=1;i<row.length;i++){
   const dx=aligned.p[2*row[i]]-aligned.p[2*row[i-1]],dy=aligned.p[2*row[i]+1]-aligned.p[2*row[i-1]+1]
   const len=Math.hypot(dx,dy)
   totalLength+=len
   if(Math.min(Math.abs(dx),Math.abs(dy))<len*Math.sin(5*rad))axisLength+=len
 }
}
assert.ok(axisLength/totalLength>.90,'Matrix must favor both canvas axes')
assert.ok(bothSides/longCuts>.65,'Most long seams should grow to both sides of their original line')
console.log('Matrix seams extending both ways',bothSides,'of',longCuts,'and aligned length',(100*axisLength/totalLength).toFixed(2)+'%')

// A neck can be formed by two parts of the same shared cut. Check the
// final geometry, excluding local neighbors by arclength around each ring.
function minimumGap({tiles,p}){
 let gap=Infinity
 for(const rings of tiles)for(const ring of rings){
   const dist=(i,j)=>Math.hypot(p[2*i]-p[2*j],p[2*i+1]-p[2*j+1])
   const arc=[0]
   for(let j=0;j<ring.length;j++)arc.push(arc[j]+dist(ring[j],ring[(j+1)%ring.length]))
   for(let i=0;i<ring.length;i++)for(let j=i+1;j<ring.length;j++){
     const s=arc[j]-arc[i]
     if(Math.min(s,arc.at(-1)-s)>.22)gap=Math.min(gap,dist(ring[i],ring[j]))
   }
 }
 return gap
}
const patch=layout(fromPath('M0 0H4V4H0Z'),{...options,height:128})
for(const [style,density] of [['Dendrite',1],['Matrix',1],['Matrix',3],['Wave',1]]){
 const r=runModel(patch,{...styleParams(style),steps:180,density,angle:72})
 const perimeter=fixedCoordinates(r.current)
 for(let j=1;j<=180;j++)r.step(j)
 const finished=finish(r.current)
 assert.deepEqual(fixedCoordinates(finished),perimeter)
 const gap=minimumGap(finished)
 assert.ok(gap>.06,style+' developed a neck of width '+gap)
}
console.log('Passed zero-core Maze, Matrix spring alignment, density and narrow-neck checks.')

// Scale changes the spatial wavelength while seed, amplitude and jitter stay fixed.
for(const tile of ['hex','brick','voronoi']){
 const at=(noiseScale,noise=35,custom=rules)=>layout(example,{...options,height:150,size:30,tile,noise,noiseScale},custom)
 assert.deepEqual(at(undefined),at(1))
 assert.deepEqual(at(.5,0),at(4,0))
 assert.notDeepEqual(at(.5).points,at(4).points)
 const wide=at(4)
 assert.equal(wide.openEnds,0)
 assert.deepEqual(wide,at(4,35,{...rules,...compiled(0)}))
}
const shift=(y,scale)=>rules.warp([2,y],.4,37,scale)[0]-2
assert.equal(shift(1.5,1),shift(3,2))
assert.equal(shift(1.5,1),shift(.75,.5))
console.log('Passed noise scale and legacy layout tests for all three grids.')

// Typed numbers can exceed either end of the sliders and sit between ticks.
const manualLayout={...options,height:40,size:9.375,noise:110,noiseScale:5.75,seed:1234567}
const unusual=layout(rectangle,manualLayout)
assert.equal(unusual.unit,manualLayout.size)
assert.equal(unusual.H,manualLayout.height/manualLayout.size)
assert.equal(unusual.seed,manualLayout.seed)
const manualPhysics={...styleParams('Coil'),steps:31,angle:36,head:0,bend:.375,growth:4.625,clearance:.055,repel:8.125}
for(const style of ['Coil','Matrix']){
 let previous=0
 for(const density of [.5,1,1.25,2.5,5]){
   const cfg={...manualPhysics,style,density,alignment:style==='Matrix'?20.25:0}
   const model=runModel(sliced,cfg)
   const walls=fixedCoordinates(model.current)
   assert.equal(model.current.p.length/2,pointCount(sliced,cfg))
   for(let j=1;j<=cfg.steps;j++)model.step(j)
   const n=pointCount(sliced,cfg)
   assert.equal(model.current.p.length/2,n)
   assert.ok(n>previous)
   previous=n
   assert.ok(model.current.p.every(Number.isFinite))
   assert.deepEqual(fixedCoordinates(model.current),walls)
 }
}
const manualPuzzle={opts:manualLayout,params:{...manualPhysics,density:2.5,annealing:32.5}}
let manualSaved
new Keep(v=>{manualSaved=structuredClone(v)}).finish(manualPuzzle)
const manualReload=new Keep()
manualReload.load(manualSaved)
assert.deepEqual(manualReload.restore(),manualPuzzle)
console.log('Passed manual values, fractional point density and Keep round-trip tests.')


// A separate seeded thermal stream gives the same experiment on replay.
// Isolate it with the force editor's master hook to check the quiet tail.
const hot={...settings,density:2,steps:101,annealing:60}
const heatOnly={...rules,combine:v=>v.annealing}
const shake=runModel(sliced,hot,heatOnly)
const replay=runModel(sliced,hot,heatOnly)
const cold=runModel(sliced,{...hot,annealing:0},heatOnly)
const other=runModel({...sliced,seed:sliced.seed+1},hot,heatOnly)
const original=cold.current.p.slice(),frozen=fixedCoordinates(shake.current)
let last=Infinity,settled
for(let i=1;i<=hot.steps;i++){
 shake.step(i);replay.step(i);cold.step(i)
 const {p,temperature}=shake.current
 assert.ok(temperature<=last&&temperature>=0)
 last=temperature
 assert.deepEqual(p,replay.current.p)
 assert.deepEqual(cold.current.p,original)
 if(i===1){
   other.step(i)
   assert.equal(temperature,.6)
   assert.notDeepEqual(p,original)
   assert.notDeepEqual(p,other.current.p)
 }
 if(i===80)settled=p.slice()
 if(i>80){assert.equal(temperature,0);assert.deepEqual(p,settled)}
}
assert.deepEqual(fixedCoordinates(shake.current),frozen)
assert.throws(()=>runModel(sliced,hot,{...rules,temperature:()=>-1}).step(1),/Temperature/)
console.log('Passed seeded annealing, cooling, zero temperature and fixed outline tests.')

// A perfect end tangent can conceal an immediate fold. Measure the chord
// across each short lead relative to the distance traveled along it.
for(const density of [1,2]){
 const cfg={...styleParams('Amoeba'),steps:180,angle:72,density,annealing:35}
 const model=runModel(patch,cfg)
 const fixed=fixedCoordinates(model.current)
 for(let j=1;j<=cfg.steps;j++)model.step(j)
 const final=finish(model.current)
 assert.deepEqual(fixedCoordinates(final),fixed)
 const {p,groups}=final,straightness=[]
 const distance=(a,b)=>Math.hypot(p[a*2]-p[b*2],p[a*2+1]-p[b*2+1])
 const boundary=new Set(groups.filter(g=>g.type).flatMap(g=>g.row))
 for(const {row,type} of groups){
   if(type)continue
   for(const path of [row,row.slice().reverse()]){
     if(boundary.has(path[0]))continue
     let arc=0,worst=1
     for(let j=1;j<path.length;j++){
       arc+=distance(path[j],path[j-1])
       if(arc>.15)break
       if(arc>.02)worst=Math.min(worst,distance(path[0],path[j])/arc)
     }
     if(arc>.15)straightness.push(worst)
   }
 }
 straightness.sort((a,b)=>a-b)
 assert.ok(straightness.length>20)
 assert.ok(straightness[Math.floor(.05*straightness.length)]>.78,'Amoeba folds just behind the joint')
 assert.ok(model.current.ratio()>1.35,'Amoeba lost its fingers')
}
console.log('Passed Amoeba junction checks at both point densities.')

import {parse as parseFont} from './docs/fonts/opentype.js'
import {fonts,shapeText} from './docs/lettering.js'
import {layoutDefaults,physicsDefaults} from './docs/settings.js'
const asset=name=>readFileSync(new URL('./docs/'+name,import.meta.url))
const bytes=file=>file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength)
const field={text:'O',font:'sans-serif',size:.18,x:.3,y:.45}
const glyph=name=>shapeText(field,parseFont(bytes(asset('fonts/Liberation'+name+'-Regular.ttf')))).paths
const paths=glyph('Sans')
assert.equal(paths.length,2,'Both O contours must become fixed cuts')
assert.notDeepEqual(glyph('Serif'),paths)
assert.notDeepEqual(glyph('Mono'),paths)
const lettered=layout(rectangle,{...options,height:100,size:50},rules,[{...field,paths}])
const measured=lettered.rods.filter(r=>r[2]===2).reduce((n,[i,j])=>n+Math.hypot(...lettered.points[i].map((v,k)=>v-lettered.points[j][k])),0)
const perimeter=paths.reduce((n,row)=>n+row.slice(1).reduce((s,p,i)=>s+Math.hypot(p[0]-row[i][0],p[1]-row[i][1]),0),0)
assert.ok(Math.abs(measured-perimeter*field.size*lettered.H)<1e-6)
const twoLines=shapeText({...field,text:'O\nO'},parseFont(bytes(asset('fonts/LiberationSans-Regular.ttf'))))
assert.equal(twoLines.paths.length,4)
assert.ok(twoLines.bottom>1)
const moved=layout(rectangle,{...options,height:100,size:50},rules,[{...field,x:1.1,paths}])
assert.equal(moved.rods.filter(r=>r[2]===2).length,0)
assert.deepEqual([moved.W,moved.H],[lettered.W,lettered.H])
const onHole=layout(fromPath('M0 0H100V100H0Z M20 20H80V80H20Z'),{...options,height:100,size:50},rules,[{...field,x:.45,y:.55,paths}])
assert.equal(onHole.rods.filter(r=>r[2]===2).length,0)
const textModel=runModel(lettered,{...physicsDefaults,steps:8})
const fixedText=fixedCoordinates(textModel.current)
for(let i=1;i<=8;i++)textModel.step(i)
const textFrame=finish(textModel.current)
assert.deepEqual(fixedCoordinates(textFrame),fixedText)
assert.match(output(textFrame,lettered,500,true),/<g id="artwork" stroke="#008000">/)

// Two square O's cross the same regular grid. Switch off just the first one.
const square=(lo,hi)=>[[lo,lo],[hi,lo],[hi,hi],[lo,hi],[lo,lo]]
const outlined={x:.05,y:0,size:1,paths:[square(.2,.8),square(.4,.6).reverse()]}
const adjacent={...outlined,x:.55}
const lattice={...rules,hex:()=>[
 ...Array.from({length:20},(_,i)=>[[i+.5,0],[i+.5,10]]),
 ...Array.from({length:10},(_,i)=>[[0,i+.5],[20,i+.5]])
]}
const buildLetters=(first,second)=>layout(rectangle,{...options,height:100,size:10,tile:'hex'},lattice,[first,second])
const tiledLetters=buildLetters(outlined,adjacent)
const solid=buildLetters({...outlined,tileInside:false},adjacent)
assert.deepEqual(tiledLetters,buildLetters({...outlined,tileInside:true},adjacent))
const seamCounts=g=>{
 const counts={stroke:0,counter:0,neighbor:0}
 for(const [a,b,type] of g.rods){
   if(type)continue
   const x=(g.points[a][0]+g.points[b][0])/2,y=(g.points[a][1]+g.points[b][1])/2
   if(x>3&&x<9&&y>2&&y<8){
     if(x>5&&x<7&&y>4&&y<6)counts.counter++
     else counts.stroke++
   }
   if(x>13&&x<19&&y>2&&y<8)counts.neighbor++
 }
 return counts
}
const tiledCounts=seamCounts(tiledLetters),solidCounts=seamCounts(solid)
assert.ok(tiledCounts.stroke>0&&tiledCounts.counter>0&&tiledCounts.neighbor>0)
assert.deepEqual(solidCounts,{...tiledCounts,stroke:0})
assert.equal(solid.openEnds,0)
assert.ok(solid.tiles.some(rings=>rings.length===2),'The solid O must be one piece with a hole')
assert.ok(solid.tiles.length<tiledLetters.tiles.length)
const solidModel=runModel(solid,{...physicsDefaults,steps:12})
const solidWalls=fixedCoordinates(solidModel.current)
for(let i=1;i<=12;i++)solidModel.step(i)
assert.deepEqual(fixedCoordinates(finish(solidModel.current)),solidWalls)
const markedOctopus=layout(octopus,layoutDefaults,rules,[{...field,x:.62,y:.18,size:.035,paths}])
const freshOctopus=layout(octopus,layoutDefaults)
function pieceAt(g,x,y){
 x/=g.unit;y/=g.unit
 return g.tiles.findIndex(rings=>{
   let inside=false
   for(const ring of rings)for(let i=0,j=ring.length-1;i<ring.length;j=i++){
     const a=g.points[ring[j]],b=g.points[ring[i]]
     if((a[1]>y)!==(b[1]>y)&&x<a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))inside=!inside
   }
   return inside
 })
}
// Both points are inside the original tentacle insert. Its neighbor is open air.
const upperTentacle=pieceAt(freshOctopus,72,178),lowerTentacle=pieceAt(freshOctopus,78,184)
assert.ok(upperTentacle>=0&&lowerTentacle>=0&&upperTentacle!==lowerTentacle)
assert.ok(freshOctopus.rods.some(([, ,type,a,b])=>!type&&
 ((a===upperTentacle&&b===lowerTentacle)||(b===upperTentacle&&a===lowerTentacle))))
assert.equal(pieceAt(freshOctopus,55,187),-1)
// The original eye divider joins two fixed pieces even when the surrounding grid changes.
for(const grid of [freshOctopus,layout(octopus,{...layoutDefaults,tile:'voronoi',size:17,seed:42})]){
 const eye=[pieceAt(grid,217.91,147.50),pieceAt(grid,232.73,154.30)]
 assert.ok(eye.every(id=>id>=0)&&eye[0]!==eye[1])
 const border=grid.rods.filter(([, , ,a,b])=>eye.includes(a)||eye.includes(b))
 assert.ok(border.every(([, ,type])=>type!==0))
 assert.ok(border.some(([, ,type,a,b])=>type===2&&eye.includes(a)&&eye.includes(b)&&a!==b))
}
assert.ok(markedOctopus.tiles.length>freshOctopus.tiles.length)
console.log('Passed generated octopus lettering and editable fixed letter contours, counters, clipping, simulation and export.')

for(const [key,family] of Object.entries(fonts)){
 const outlines=new Set()
 const styles=[['Regular',false,false],['Bold',true,false],['Italic',false,true],['BoldItalic',true,true]]
 for(const [style,bold,italic] of styles){
   const ext=family.startsWith('Liberation')&&style==='Regular'?'ttf':'woff'
   const face=parseFont(bytes(asset('fonts/'+family.replaceAll(' ','')+'-'+style+'.'+ext)))
   const shape=shapeText({...field,text:'O & B',font:key,bold,italic},face)
   outlines.add(JSON.stringify(shape.paths))
 }
 assert.equal(outlines.size,styles.length,family+' faces must have distinct cut geometries')
}

const sans=parseFont(bytes(asset('fonts/LiberationSans-Regular.ttf')))
const paragraph={...field,text:'OO\n\nO'}
const defaultLines=shapeText(paragraph,sans)
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' differs from '+b)
for(const tracking of [0,.1,-.05]){
 for(const [align,factor] of [['left',0],['center',-.5],['right',-1]]){
   Object.assign(paragraph,{align,letterSpacing:tracking,lineSpacing:1.7})
   const aligned=shapeText(paragraph,sans)
   for(const [i,ring] of aligned.paths.entries()){
     const offset=i<4?factor*(sans.getAdvanceWidth('OO',1)+tracking):factor*sans.getAdvanceWidth('O',1)
     ring.forEach(([x,y],j)=>{
       close(x,defaultLines.paths[i][j][0]+offset+(i===2||i===3?tracking:0))
       close(y,defaultLines.paths[i][j][1]+(i>=4?1:0))
     })
     assert.deepEqual(ring[0],ring.at(-1))
   }
 }
}

// The archived run had 369 pieces and a finished free-seam length ratio of 2.53.
assert.ok(freshOctopus.tiles.length>=350&&freshOctopus.tiles.length<=390)
assert.equal(freshOctopus.openEnds,0)
assert.notDeepEqual(layout(octopus,{...layoutDefaults,seed:29}).rods,freshOctopus.rods)
const defaultModel=runModel(freshOctopus,physicsDefaults)
const octopusOutline=fixedCoordinates(defaultModel.current)
for(let i=1;i<=physicsDefaults.steps;i++)defaultModel.step(i)
const defaultResult=finish(defaultModel.current)
const defaultLength=cutLength(defaultResult,0)/defaultModel.current.initial
assert.ok(defaultLength>2.4&&defaultLength<2.7)
assert.deepEqual(fixedCoordinates(defaultResult),octopusOutline)
console.log('Passed all bundled font faces and the live default octopus simulation.')
