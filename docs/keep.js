// Keep the previous completed result while the new one is on screen.
// Only a completed result can replace the reference, never an intermediate frame.
export class Keep {
  kept = null
  current = null
  locked = false
  constructor(save=()=>{}) { this.save=save }
  load(saved) {
    if(!saved?.puzzle || saved.version!==1)return
    this.kept=saved.puzzle
    this.locked=!!saved.locked
  }
  persist(){
    // On a fresh visit the starting reference is the latest finished run,
    // except when the user explicitly pinned a different one.
    const puzzle=this.locked ? this.kept : (this.current || this.kept)
    this.save({version:1,locked:this.locked,puzzle})
  }
  exportSettings(outputHeight,layers){
    const target=this.current
    if(!target||(this.locked&&target===this.kept))return
    if(target.outputHeight===outputHeight&&target.layers===layers)return
    target.outputHeight=outputHeight
    target.layers=layers
    if(!this.locked)this.persist()
  }
  leave(){
    if(this.current&&!this.locked)this.kept=this.current
    this.current=null
  }
  finish(puzzle){
    this.leave()
    this.current=puzzle
    if(!this.kept)this.kept=puzzle
    this.persist()
  }
  lock(){
    if(!this.kept)return
    this.locked=!this.locked
    this.persist()
  }
  replace(){
    if(!this.current||this.locked)return
    this.kept=this.current
    this.persist()
  }
  restore(){
    if(!this.kept)return
    const chosen=this.kept
    if(!this.locked&&this.current)this.kept=this.current
    this.current=chosen
    this.persist()
    return chosen
  }
  clear(){
    if(this.locked)return
    this.kept=null
    this.current=null
    this.persist()
  }
  get comparable(){return !!this.kept&&this.current!==this.kept}
}

// Store structured clones, including typed positions, locally in this browser.
let db
async function access(){
  if(!db)db=new Promise((resolve,reject)=>{
    const req=indexedDB.open('coil-snapshots',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('puzzles')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
    req.onblocked=()=>reject(Error('Storage unavailable'))
  })
  return db
}
export async function readSaved(){
  const db=await access()
  return new Promise((resolve,reject)=>{
    const r=db.transaction('puzzles').objectStore('puzzles').get('previous')
    r.onsuccess=()=>resolve(r.result)
    r.onerror=()=>reject(r.error)
  })
}
export async function writeSaved(saved){
  const db=await access()
  await new Promise((resolve,reject)=>{
    const tx=db.transaction('puzzles','readwrite')
    const store=tx.objectStore('puzzles')
    if(saved.puzzle)store.put(saved,'previous')
    else store.delete('previous')
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error)
  })
}
