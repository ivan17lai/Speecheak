import assert from "node:assert/strict";
import {feedback,practiceTotal} from "../web/src/feedback.js";
const sample={word:"data",expected:["d","eɪ","t","ə"],actual:["d","eɪ","t","h","ɚ"],mispronounced:true,confidence:.91,phones:[{expected:"ə",heard:"ɚ",confidence:.74}]};
const check=(overrides={},mode="relaxed")=>feedback({...sample,...overrides},null,mode);
const result={scores:{total:60},reliable:true,differences:{words:[sample]}};
assert.equal(check().kind,"check");
assert.equal(check().aspiration,true);
assert.equal(check().nearCredit,.85);
assert.equal(practiceTotal(result,[check()],"relaxed"),60+40*.75*.85**2);
for(const mode of ["standard","strict"]){
  assert.equal(check({},mode).kind,"bad");
  assert.equal(check({},mode).aspiration,undefined);
  assert.equal(practiceTotal(result,[check({},mode)],mode),60);
}
assert.equal(check({missing:true}).kind,"missing");
assert.equal(check({guessed:true}).kind,"unknown");
assert.equal(check({actual:sample.expected,mispronounced:false}).kind,"ok");
for(const actual of [["k","eɪ","t","h","ɚ"],["d","eɪ","t","h","i"],["d","eɪ","h","ɚ"],["d","eɪ","t","h","ɚ","z"]]){
  assert.equal(check({actual}).kind,"bad");
}
assert.equal(check({word:"alpaca",expected:["æ","l","p","æ","k","ə"],actual:["æ","l","p","æ","k","h","ɚ"]}).aspiration,true);
console.log("Soft tail tests passed");
