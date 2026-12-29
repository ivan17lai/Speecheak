// SPDX-License-Identifier: AGPL-3.0-or-later
// Store only course scores and preferences. Audio stays in the current page.
export const modes={relaxed:"寬鬆",standard:"標準",strict:"嚴格"};
export function preferredMode(progress){
  const saved=progress.read("echo-mode",null);
  return Object.hasOwn(modes,saved)?saved:"relaxed";
}
export function loadProgress(storage){
  let writable=true;
  const memory=new Map();
  function read(key,fallback){
    if(memory.has(key))return memory.get(key);
    try{return storage().getItem(key)??fallback;}catch{writable=false;return fallback;}
  }
  function save(key,value){
    memory.set(key,String(value));
    try{storage().setItem(key,String(value));}catch{writable=false;}
  }
  const scoreKey=(id,mode,index)=>"echo-best-v1:"+id+":"+mode+":"+index;
  function best(id,mode,index){
    const saved=read(scoreKey(id,mode,index),null);
    const n=Number(saved);
    return saved!==null&&Number.isFinite(n)&&n>=0&&n<=100?n:null;
  }
  function record(id,mode,index,total){
    if(!Number.isFinite(total)||total<0||total>100)return;
    const rounded=Number(total.toFixed(1));
    const prior=best(id,mode,index);
    if(prior===null||rounded>prior)save(scoreKey(id,mode,index),rounded);
  }
  function summary(id,mode,goal,size){
    const values=Array.from({length:size},(_,i)=>best(id,mode,i));
    const passed=values.filter(v=>v!==null&&v>=goal).length;
    return {values,passed,complete:passed===size&&size>0};
  }
  return {read,save,best,record,summary,get writable(){return writable;}};
}
