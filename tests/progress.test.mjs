import {loadProgress,preferredMode} from '../web/src/progress.js';
import assert from 'node:assert/strict';
const cache=new Map();
const storage=()=>({getItem:k=>cache.get(k),setItem:(k,v)=>cache.set(k,v)});
let progress=loadProgress(storage);
assert.equal(preferredMode(progress),"relaxed");
assert.equal(preferredMode(loadProgress(()=>{throw Error("No storage");})),"relaxed");
for(const mode of ["standard","strict","relaxed"]){
  progress.save("echo-mode",mode);
  assert.equal(preferredMode(loadProgress(storage)),mode);
}
progress.save("echo-mode","invalid");
assert.equal(preferredMode(progress),"relaxed");
const read=(n)=>progress.summary("quote","standard",n,5);
for(const [index,value] of [80,82,85,97,79.9].entries())progress.record('quote','standard',index,value);
assert.equal(read(80).passed,4);
assert.equal(read(82).passed,3);
assert.equal(read(80).complete,false);
progress.record("quote","standard",4,80);
progress.record("quote","standard",4,11);
progress.record("quote","standard",4,null);
progress=loadProgress(storage);
assert.equal(read(80).complete,true);
assert.equal(read(82).complete,false);
assert.equal(progress.summary('quote','strict',80,5).passed,0);
assert.equal(progress.summary('old-paragraph','standard',80,5).passed,0);
console.log("Pass boundary, best scores, mode and unit separation verified");
