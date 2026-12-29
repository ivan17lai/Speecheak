import assert from "node:assert/strict";
import {practiceTotal, feedback} from "../web/src/feedback.js";
const ok={word:"way",expected:["w","eɪ"],actual:["w","eɪ"]};
const mild={...ok,actual:["w","e"]};
const bad={...ok,actual:["m","eɪ"]};
const absent={...ok,actual:[],missing:true};
const unclear={...ok,actual:[]};
const guessed={...ok,guessed:true};
const mismatch={...ok,actual:["s","aɪ"]};
function score(words,total=60,mode="standard",reliable=true){
 const r={reliable,scores:{total},differences:{words}};
 const reports=words.map((w,i)=>feedback(w,words[i-1],mode));
 const got=practiceTotal(r,reports,mode);
 assert.equal(r.scores.total,total);
 return got===null?null:Math.round(got);
}
assert.equal(score([mild,mild],65),80);
assert.equal(score([mild,ok]),81);
assert.equal(score([ok,ok]),84);
assert.equal(score([mild,ok],60,"strict"),60);
assert.equal(score([ok,bad]),66);
assert.equal(score([ok,absent]),66);
assert.equal(score([ok,unclear]),66);
assert.equal(score([guessed]),60);
assert.equal(score([mismatch]),60);
assert.equal(score([ok],60,"standard",false),null);
assert.equal(score([]),null);
assert.equal(score([ok],100),100);
assert.equal(score([ok,mild],99),100);
for(let raw=0;raw<=100;raw++){
 const input=[ok,mild,bad,absent,unclear];
 for(const w of input){
   assert.equal(score([w],raw,"strict"),raw);
   assert.ok(score([w],raw)>=raw&&score([w],raw)<=100);
 }
 const values=input.map(w=>score([ok,ok,ok,w],raw));
 assert.deepEqual(values,[...values].sort((a,b)=>b-a));
}
console.log('Practice score bounds, ordering, same model values, and 13 example cases passed');
