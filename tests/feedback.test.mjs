import assert from "node:assert/strict";
import {feedback} from "../web/src/feedback.js";
for(const [word,ref,heard,kind,change] of [
  ["way","w eɪ","m eɪ","bad","/w/ → /m/"],
  ["way","w eɪ","w eɪ","ok"],
  ["way","w eɪ","w e","check","/eɪ/ → /e/"],
  ["think","θ ɪ ŋ k","s ɪ ŋ k","bad","/θ/ → /s/"],
  ["three","θ ɹ i","t ɹ i","bad","/θ/ → /t/"],
  ["right","ɹ aɪ t","l aɪ t","bad","/ɹ/ → /l/"],
  ["ship","ʃ ɪ p","ʃ i p","bad","/ɪ/ → /i/"],
  ["very","v ɛ ɹ i","b ɛ ɹ i","bad","/v/ → /b/"],
  ["the","ð ə","ð i","ok"],
  ["read","ɹ i d","ɹ i","check","可能漏音 /d/"],
  ["a","ə","eɪ","ok"],
  ["and","æ n d","ə n","ok"],
  ["free","f ɹ i","f ɹ i z","check","可能多讀 /z/"],
]){
  const report=feedback({word,expected:ref.split(" "),actual:heard.split(" "),mispronounced:false});
  assert.equal(report.kind,kind,word);
  const strict=feedback({word,expected:ref.split(" "),actual:heard.split(" "),mispronounced:false},null,"strict");
  assert.equal(strict.kind,kind==="check"?"bad":kind,word);
  if(change) assert.deepEqual(report.changes,[change]);
}
assert.equal(feedback({word:"you",missing:true}).kind,"missing");
assert.equal(feedback({word:"name",guessed:true}).kind,"unknown");
assert.equal(feedback({word:"way",expected:["w","eɪ"],actual:["w","eɪ"],mispronounced:true}).kind,"bad");
console.log("29 feedback checks passed");
