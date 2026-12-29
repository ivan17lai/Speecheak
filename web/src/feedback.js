// SPDX-License-Identifier: AGPL-3.0-or-later
import {distance,opcodes} from "../lib/levenshtein.js";
import {ALTERNATE_PRONUNCIATIONS,NEAR_PHONES,normalizePhones} from "../lib/phones.js";

// Compare whole IPA tokens (including diphthongs), not Unicode characters.
// A contrast in this list warrants practice even if the word model passed it.
const contrasts = [
  ["w","m"],["θ","s"],["θ","t"],["ð","d"],["ð","z"],
  ["ɹ","l"],["v","b"],["v","w"],["i","ɪ"],["u","ʊ"]
];
const same = (a,b)=>a.length===b.length && a.every((p,i)=>p===b[i]);
const ipa = sounds=>"/"+sounds.join("")+"/";
const canonical = sounds=>normalizePhones(sounds).map(s=>s==="r"?"ɹ":s==="g"?"ɡ":s);
const lightWords=new Set("a an the and of to for on in at by is are was were has have had as or but from their your our there".split(" "));
const vowel=s=>/^[æɑɒɔɛəɚɜʌɪʊaeiou]/u.test(s);
const closePair=(a,b)=>NEAR_PHONES.en.some(set=>set.has(a)&&set.has(b));

// A non-rhotic /ɑ/ before a consonant need not indicate a vowel error.
// Require all other sounds, or independent support for a weak final stop.
function checkWordEnding(word,expected,heard,next,mode,changes){
  if(expected.length<3||word.mispronounced||!(word.confidence<0.20)||
      (word.missing_confidence??0)>=0.5||!word.phones?.length||
      !word.phones.every(p=>p.confidence<0.5))return null;
  const end=expected.at(-1);
  const accent=expected.at(-2)==="ɑɹ"&&heard[expected.length-2]==="ɑ"&&
    !vowel(end)&&end!=="ɹ";
  const alternate=expected.slice();
  if(accent)alternate[alternate.length-2]="ɑ";
  if(accent&&same(alternate,heard)&&mode!=="strict"){
    return {kind:"ok",changes,note:"這個位置的 /r/ 在部分口音中不明顯，其他音都吻合。",accent};
  }
  if(!["t","d"].includes(end)||!same(alternate.slice(0,-1),heard)||
      !next||next.guessed||next.missing||next.expected[0]!=="n"||next.actual[0]!=="n"||
      !(next.start>=word.end&&next.start-word.end<=0.125))return null;
  const supported=word.weakFinal===end;
  const accept=mode==="relaxed"&&supported;
  const note=(accent?"這裡的 /r/ 可能因口音而不明顯。":"")+
    (supported?"尾音 /"+end+"/ 接下個詞的 /n/，模型只抓到微弱訊號。"+
      (accept?"整詞模型未標錯，寬鬆模式接受這次連讀。":"請回聽整句確認尾音。"):
      "尾音 /"+end+"/ 沒有足夠的聲音證據，請回聽整句確認。");
  return {kind:accept?"ok":mode==="strict"?"bad":"check",note,accent,
    weakStop:supported?end:null,changes:changes.map(s=>s.replace("可能漏音",supported?"尾音訊號弱":"尾音未確認"))};
}

// Greedy CTC output can disagree with the forced-alignment word and phone
// estimates, especially for reduced, short function words. Keep the raw
// transcript visible and only change the practice verdict with corroboration.
function connectedReading(word,expected,heard,edits,ops,hasContext){
  const weak=lightWords.has(word.word.toLowerCase());
  if(!hasContext||word.mispronounced||!Number.isFinite(word.confidence)||
      word.confidence>=0.20||(word.missing_confidence??0)>=0.5||
      !word.phones?.length||!word.phones.every(p=>p.confidence<0.5))return "";
  if(weak&&expected.length===heard.length&&expected.every((p,i)=>p===heard[i]||closePair(p,heard[i]))){
    return "這個短詞的音雖有差異，但都屬於模型列出的相近音。整詞和音素評分都沒有明顯錯音訊號，寬鬆模式接受。";
  }
  if(weak&&edits===1&&expected.length>=2){
    const [op,from,,to]=ops.find(([tag])=>tag!=="equal")??[];
    const a=expected[from],b=heard[to];
    const reduced=op==="delete"&&(vowel(a)||a==="ɹ"||a==="d");
    const shifted=op==="replace"&&vowel(a)&&vowel(b)&&
      (a==="ə"||b==="ə"||a==="ɚ"||b==="ɚ");
    if(reduced||shifted)return "短詞在句中可能弱讀。雖然辨識出的音不完全相同，模型對照原文後未發現明顯錯音，寬鬆模式接受。";
  }
  // In longer words allow multiple small vowel differences only if at least
  // two thirds of the word match and no consonant has been lost or replaced.
  if(expected.length>=6&&edits>=2&&edits*3<=expected.length&&
      ops.every(([op,a,b,c,d])=>op==="equal"||
        (expected.slice(a,b).every(vowel)&&heard.slice(c,d).every(vowel)))){
    return "子音都吻合，差異集中在少數母音。整詞和音素評分都沒有明顯錯音訊號，寬鬆模式接受。";
  }
  return "";
}

// A practice rubric for reliable recordings only. Keep the original model
// result intact so switching modes never compounds an earlier adjustment.
export function practiceTotal(result,reports,mode){
  const raw=result.scores?.total;
  const words=result.differences.words||[];
  if(!result.reliable||!Number.isFinite(raw)||!words.length)return null;
  if(!["standard","relaxed"].includes(mode)||words.length!==reports.length)return raw;
  // Earn a share of the remaining points for words that matched. The old
  // max(raw, weighted average) collapsed both practice modes to the same
  // score whenever the word average was below the model's sentence score.
  let credit=0;
  for(const [index,word] of words.entries()){
    const kind=reports[index].kind;
    if(!word.actual.length)continue;
    if(kind==="ok"){credit+=1;continue;}
    if(kind!=="check")continue;
    if(reports[index].nearCredit){credit+=reports[index].nearCredit;continue;}
    const expected=canonical(word.expected),heard=canonical(word.actual);
    const edits=distance(expected,heard);
    const length=Math.max(expected.length,heard.length);
    if(edits>=length)continue;
    credit+=edits<=1||edits<=length/3 ? 0.85 : 0.85*(1-edits/length);
  }
  const coverage=credit/words.length;
  const allowance=mode==="relaxed"?0.75:0.60;
  // Squaring coverage tapers the adjustment when many words are missing.
  return raw+(100-raw)*allowance*coverage**2;
}

export function feedback(word,previous,mode="standard",next=null){
  const simple=(kind,note="")=>({kind,note,changes:[]});
  if(word.missing)return simple("missing","未聽到這個詞，請回聽整句。");
  if(word.guessed)return simple("unknown","詞典中沒有確定讀音，此詞僅供參考。");
  const expected=canonical(word.expected), heard=canonical(word.actual);
  if(!heard.length)return simple(mode!=="relaxed"&&word.mispronounced?"bad":"check","這個詞沒聽清，請回聽錄音。");
  if(!expected.length)return simple("unknown","沒有可比對的參考音標。");
  const variants=ALTERNATE_PRONUNCIATIONS.en;
  const key=word.word.toLowerCase();
  if(key==="on"&&same(heard,["ɒ","n"]))return simple("ok","這是 on 的常見英式讀音。");
  const accepted=Object.hasOwn(variants,key) ? variants[key].map(canonical) : [];
  if(!same(expected,heard)&&accepted.some(v=>same(v,heard))){
    return simple("ok","這是常見的另一種讀法。");
  }
  if(previous&&!previous.missing&&previous.actual.at(-1)===expected[0]&&same(expected.slice(1),heard)){
    return simple(word.mispronounced?"check":"ok","這個詞的首音可能與前一個詞的尾音連讀。");
  }
  const changes=[];
  let strong=false,near=false;
  const ops=opcodes(expected,heard);
  for(const [tag,a,b,c,d] of ops){
    if(tag==="equal")continue;
    if(tag==="insert")changes.push("可能多讀 "+ipa(heard.slice(c,d)));
    if(tag==="delete")changes.push("可能漏音 "+ipa(expected.slice(a,b)));
    if(tag==="replace"){
      for(let i=0;i<b-a;i++){
        const from=expected[a+i],to=heard[c+i];
        near ||= closePair(from,to);
        const contrast=contrasts.some(pair=>pair.includes(from)&&pair.includes(to));
        const confirmed=word.phones?.some(p=>p.confidence>=0.5&&p.expected===from&&p.heard===to);
        strong ||= contrast||confirmed;
        changes.push("/"+from+"/ → /"+to+"/");
      }
    }
  }
  const ending=checkWordEnding(word,expected,heard,next,mode,changes);
  if(ending)return ending;
  if(mode==="relaxed"){
    const edits=distance(expected,heard);
    if(edits===0)return simple("ok");
    // A brief release after a voiceless stop may decode as a separate /h/.
    // Only discount it when everything up through the stop matches.
    const stop=expected.at(-2);
    if(expected.length>=4&&["p","t","k"].includes(stop)&&expected.at(-1)==="ə"&&
        heard.at(-2)==="h"&&heard.at(-1)==="ɚ"&&same(expected.slice(0,-1),heard.slice(0,-2))){
      return {kind:"check",aspiration:true,nearCredit:0.85,
        changes:["/"+stop+"/ 後的 /h/ 可能是送氣","/ə/ → /ɚ/"],
        note:"前面的音都吻合。/"+stop+"/ 後的 /h/ 可能是送氣，寬鬆模式只把尾音差異計入練習分。請回聽結尾的 /ə/ 是否帶了捲舌音。"};
    }
    const context=[previous,next].some(w=>w&&!w.missing&&w.actual?.length);
    const acceptedNote=connectedReading(word,expected,heard,edits,ops,context);
    if(acceptedNote)return {kind:"ok",changes:changes.map(s=>s.replace("可能漏音","未辨識到").replace("可能多讀","另辨識到")),note:acceptedNote};
    if(context&&lightWords.has(key)&&expected.length===heard.length&&
       edits===expected.length&&expected.length>=2&&
       expected.every((p,i)=>closePair(p,heard[i]))&&!word.mispronounced&&!strong){
      return {kind:"check",changes,nearCredit:0.6,note:"辨識到的都是相近音，但證據不足以直接通過。請回聽整句確認，這個詞保留部分練習分。"};
    }
    // Only forgive isolated changes with matching context. Short, distinct
    // contrasts such as way/may should still prompt the learner to listen.
    const shorter=Math.min(expected.length,heard.length);
    const longer=Math.max(expected.length,heard.length);
    const similar=edits===1&&((near&&shorter>=2)||(!strong&&longer>=3));
    const highRisk=word.mispronounced&&word.confidence>=0.75;
    // A missing or changed final stop can change a word (car/card/cart).
    // A single edit alone is not enough to accept it. Supported joins were
    // checked above and are not affected by this fallback.
    const tail=expected.at(-1),lastHeard=heard.at(-1);
    if(!highRisk&&edits===1&&expected.length>=3&&["t","d","k","ɡ","p","b"].includes(tail)){
      const stem=expected.slice(0,-1);
      if(same(stem,heard)&&(next?.actual?.[0]==="n"||word.phones?.at(-1)?.confidence>=0.5)){
        return {kind:"check",changes,note:"前面的音吻合，但沒有足夠證據確認尾音 /"+tail+"/。請回聽詞尾和下一個詞的交界。"};
      }
      if(same(stem,heard.slice(0,-1))&&closePair(tail,lastHeard)){
        return {kind:"check",changes,note:"詞尾的 /"+tail+"/ 聽起來像 /"+lastHeard+"/，可能影響詞義。請回聽確認。"};
      }
    }
    if(similar&&!highRisk){
      return {kind:"ok",changes,note:"其餘發音相近，寬鬆模式接受這處差異。"};
    }
    if(edits===1&&longer>=2&&!highRisk){
      return {kind:"check",changes,note:"只差一個音，可以回聽確認。"};
    }
    if(!highRisk&&edits<=longer/3){
      return {kind:"check",changes,note:"多數音吻合，可以回聽確認。"};
    }
  }
  // Strict adds practice flags for audible differences. Never promote an
  // unclear recording, guessed pronunciation or accepted variant on its own.
  const strictDifference=mode==="strict"&&changes.length>0;
  const kind=word.mispronounced||strong||strictDifference?"bad":changes.length?"check":"ok";
  const note=kind==="bad"&&!changes.length?"音標一致，但模型提示這個詞需要再聽一遍。":"";
  return {kind,changes,note};
}
