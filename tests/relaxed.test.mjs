import assert from 'node:assert/strict';
import {feedback,practiceTotal} from '../web/src/feedback.js';
const think={word:'think',expected:['θ','ɪ','ŋ','k'],actual:['s','ɪ','ŋ','k'],mispronounced:false};
const way={word:'way',expected:['w','eɪ'],actual:['m','eɪ'],mispronounced:false};
const check=(w)=>feedback(w,null,'relaxed').kind;
assert.equal(check(think),'ok');
assert.equal(check({...think,mispronounced:true,confidence:.85}),'bad');
assert.equal(check({...think,mispronounced:true,confidence:.46}),'ok');
assert.equal(check(way),'check');
assert.equal(check({...think,actual:[]}), 'check');
assert.equal(check({...think,missing:true}), 'missing');
assert.equal(check({...think,guessed:true}), 'unknown');
assert.equal(check({...think,expected:['θ'],actual:['t']}),'bad');
assert.equal(check({...think,actual:['h','ə','p'],mispronounced:true}),'bad');
for (const w of [think,way,{...think,actual:[]},{...think,missing:true},{...think,guessed:true},{...think,actual:['h','ə','p'],mispronounced:true}]){
  for (let n=0;n<=100;n++){
    const r={reliable:true,scores:{total:n},differences:{words:[w,think,way]}};
    const score=mode=>practiceTotal(r,r.differences.words.map(q=>feedback(q,null,mode)),mode);
    assert.ok(score('relaxed')>=score('standard')-1e-8 && score('relaxed')<=100);
    assert.equal(score('strict'),n);
    r.reliable=false;
    assert.equal(score('relaxed'),null);
  }
}
console.log('Relaxed checks passed');
