// SPDX-License-Identifier: AGPL-3.0-or-later
// Use the original acoustic frames, not a transcription inferred from the prompt.
// A blank CTC frame is not proof of an omitted stop. Require the target to
// be the strongest nonblank candidate in two adjacent frames near the join.
export function weakStopAtJoin(recognition,phone,end,nextStart){
  if(!["t","d"].includes(phone)||nextStart<end||nextStart-end>6)return false;
  const {logp,vocab}=recognition;
  const id=vocab.indexOf(phone);
  if(id<0)return false;
  const blank=Math.max(0,vocab.indexOf("<pad>"));
  let previous=false;
  for(let f=Math.max(0,end-2);f<Math.min(logp.frames,end+2,nextStart);f++){
    const offset=f*logp.classes;
    const target=logp.data[offset+id];
    let best=target>=Math.log(0.035);
    for(let i=0;best&&i<logp.classes;i++){
      if(i!==blank&&i!==id&&logp.data[offset+i]>=target)best=false;
    }
    if(best&&previous)return true;
    previous=best;
  }
  return false;
}

// One CTC token can straddle the boundary of two forced word spans.
// Assign it to the matching edge only if the two expected sounds differ.
export function resolveJoin(left,right,recognition){
  if(!left||left.guessed||left.missing||right.guessed||right.missing)return;
  const last=left.expected.at(-1),first=right.expected[0];
  const token=left.actual.at(-1);
  if(last!==first&&token&&token===right.actual[0]&&(last===token||first===token)){
    const end=Math.round(left.end*50),start=Math.round(right.start*50);
    const shared=recognition.spans.some(([s,e],i)=>s<end&&e>start&&recognition.phones[i]===token);
    if(shared&&first===token&&left.actual.length>1){
      left.sharedRight=left.actual.pop();
    }else if(shared&&last===token&&right.actual.length>1){
      right.sharedLeft=right.actual.shift();
    }
  }
  if(first==="n"&&right.actual[0]==="n"&&left.actual.at(-1)!==last&&
     weakStopAtJoin(recognition,last,Math.round(left.end*50),Math.round(right.start*50))){
    left.weakFinal=last;
  }
}
