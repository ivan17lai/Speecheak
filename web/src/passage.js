// SPDX-License-Identifier: AGPL-3.0-or-later
import {runPhoneModel,assessFromPosteriors,wordsOf,quality} from "../lib/index.js";
import {decodeCtc,normalizePhones,substitutionCost} from "../lib/phones.js";

const rate=16000;

// Cut on the quietest nearby pause. Keep small subarrays, not copies, of the
// original waveform so that every sample has a single absolute time offset.
export function windows(samples){
  const cuts=[0],step=rate/100;
  while(samples.length-cuts.at(-1)>18*rate){
    const target=cuts.at(-1)+12*rate;
    let best=Infinity,cut=target;
    const power=new Float64Array(541);
    for(let j=0;j<power.length;j++){
      const start=target+(j-270)*step;
      let sum=0;
      for(let k=start;k<start+step;k++)sum+=samples[k]**2;
      power[j]=sum/step;
    }
    for(let j=20;j<=520;j++){
      let energy=0;
      for(let k=-19;k<=19;k++)energy+=power[j+k]*(20-Math.abs(k))**2;
      const cost=Math.log(energy+0.000001)+Math.abs(j-270)/180;
      if(cost<best){best=cost;cut=target+(j-270)*step;}
    }
    cuts.push(cut);
  }
  cuts.push(samples.length);
  return cuts.slice(1).map((end,i)=>({start:cuts[i],end}));
}

// Cost for every possible prefix of the reference. Reverse the lookahead
// pass and allow a free suffix so the next window helps choose a word break.
function costs(reference,heard,freeStart){
  let prev=new Float64Array(reference.length+1),next=prev.slice();
  if(!freeStart)for(let j=0;j<prev.length;j++)prev[j]=j;
  for(let i=0;i<heard.length;i++){
    next[0]=i+1;
    for(let j=1;j<prev.length;j++){
      const a=reference[j-1],b=heard[i];
      const penalty=a===b?0:substitutionCost(a,b,"en",0.55);
      next[j]=Math.min(prev[j]+1,next[j-1]+1,prev[j-1]+penalty);
    }
    [prev,next]=[next,prev];
  }
  return prev;
}

export function matchEnd(groups,start,heard,lookahead,final){
  if(start>=groups.length||!heard.length)return start;
  const phones=[],bounds=[0];
  const budget=Math.ceil(heard.length*1.8)+lookahead.length+24;
  for(let i=start;i<groups.length&&phones.length<budget;i++){
    for(const p of groups[i])phones.push(p);
    bounds.push(phones.length);
  }
  if(final&&start+bounds.length-1===groups.length&&phones.length<=heard.length*1.45+8)return groups.length;
  const left=costs(phones,heard,false);
  const right=costs(phones.slice().reverse(),lookahead.slice().reverse(),true);
  let best=Infinity,index=0;
  for(let i=1;i<bounds.length;i++){
    const n=bounds[i];
    const value=left[n]+right[phones.length-n]+.08*Math.abs(n-heard.length);
    if(value<best){best=value;index=i;}
  }
  return start+index;
}

function moveTime(item,offset){
  if(Number.isFinite(item.start))item.start+=offset;
  if(Number.isFinite(item.end))item.end+=offset;
}

// Run the acoustic network only once per window. At most two windows of
// model output stay live, even when the original recording is several minutes.
export async function assessPassage(engine,ort,samples,text,progress){
  const pieces=windows(samples),words=wordsOf(text);
  // Regular short readings use the original path. A long transcript paired
  // with a tiny recording also needs prefix matching to find its unread tail.
  if(pieces.length===1&&words.length<=Math.max(25,6*samples.length/rate))return engine.assess(samples,text);
  const {g2p,models,session}=engine;
  const groups=words.map(w=>normalizePhones(g2p.word(w).phones));
  const blank=Math.max(0,models.vocab.indexOf("<pad>"));
  async function decode(i){
    const {start,end}=pieces[i],audio=samples.subarray(start,end);
    const offset=start/rate;
    if(quality(audio).issues.some(v=>v==="silent"||v==="too_quiet"))return {audio,offset,heard:[]};
    const output=await runPhoneModel(ort,session,audio);
    const heard=decodeCtc(output.logp,models.vocab,blank).phones;
    return {audio,offset,output,heard};
  }
  const reports=[],extra=[],scores={total:0,accuracy:0,prosodic:0};
  let scored=0,trusted=0,uncertain=0,added=0;
  function missing(i){
    reports.push({word:words[i],position:i,expected:groups[i],actual:[],phones:[],missing:true,mispronounced:true});
  }
  let chunk;
  for(let i=0;i<pieces.length;i++){
    progress(i+1,pieces.length);
    if(!chunk)chunk=await decode(i);
    const last=i===pieces.length-1;
    const next=last?null:await decode(i+1);
    const {audio,offset,output,heard}=chunk;
    chunk=next;
    if(!heard.length)continue;
    const start=reports.length;
    const stop=matchEnd(groups,start,heard,next?.heard.slice(0,30)??[],last);
    if(stop<=start){
      extra.push({start:offset,end:offset+audio.length/rate});
      added++;
      continue;
    }
    const part=assessFromPosteriors(audio,words.slice(start,stop).join(" "),output,{models,g2p});
    const n=stop-start;
    const local=part.differences.words??[];
    const aligned=local.length===n&&local.every((w,k)=>w.word===words[start+k]);
    if(aligned&&part.scores&&Object.keys(scores).every(key=>Number.isFinite(part.scores[key]))){
      for(const key of Object.keys(scores))scores[key]+=part.scores[key]*n;
      scored+=n;
      if(part.reliable)trusted+=n;
      else uncertain++;
    }else uncertain++;
    for(let k=0;k<n;k++){
      const report=local[k];
      if(!aligned){missing(start+k);continue;}
      moveTime(report,offset);
      for(const phone of report.phones??[])moveTime(phone,offset);
      report.position=start+k;
      reports.push(report);
    }
    for(const event of part.differences.extra??[]){
      moveTime(event,offset);
      for(const k of ["before","after"])if(Number.isInteger(event[k]))event[k]+=start;
      extra.push(event);
    }
  }
  const unmatched=words.length-reports.length;
  while(reports.length<words.length)missing(reports.length);
  for(const key of Object.keys(scores))scores[key]=scored? scores[key]/scored:0;
  const audio_quality=quality(samples);
  const reliable=scored>0&&trusted>=words.length*.75&&!audio_quality.issues.length&&!added&&!unmatched;
  return {reliable,audio_quality,scores:scored?scores:null,
    differences:{words:reports,extra},segments:pieces.length,uncertain,unmatched};
}
