// SPDX-License-Identifier: AGPL-3.0-or-later
// Lessons are optional. Only this manifest points at locally supplied audio.
export function parseLessons(config){
  const isObject=value=>value!==null&&typeof value==="object"&&!Array.isArray(value);
  if(!isObject(config)||!isObject(config.units))throw Error("請提供 units 物件。");
  const units=Object.create(null),ids=new Set();
  for(const [week,entry] of Object.entries(config.units)){
    if(!/^[1-9]\d*$/.test(week)||!isObject(entry))throw Error("週次請使用正整數。");
    const {id,topic,sentences,link="",audio=false}=entry;
    const fail=msg=>{throw Error("第 "+week+" 週"+msg);};
    if(typeof id!=="string"||!id.trim()||ids.has(id.trim()))fail("需要不重複的 id。");
    if(typeof topic!=="string"||!topic.trim())fail("缺少主題。");
    if(!Array.isArray(sentences)||sentences.length!==5||
      sentences.some(s=>typeof s!=="string"||!/[a-z]/i.test(s)))fail("請填滿五句英文。");
    if(typeof link!=="string"||(link&&!/^https?:\/\//i.test(link)))fail("來源網址須以 http:// 或 https:// 開頭。");
    if(typeof audio!=="boolean")fail("的 audio 請填 true 或 false。");
    ids.add(id.trim());
    units[week]={id:id.trim(),topic:topic.trim(),link,audio,parts:sentences.map(s=>({text:s.trim()}))};
  }
  const words=config.recordedWords??[];
  if(!Array.isArray(words)||words.some(w=>typeof w!=="string"||!/^[a-z]+(?:'[a-z]+)*$/.test(w))){
    throw Error("recordedWords 應為小寫英文單字陣列。");
  }
  return {units,recordedWords:new Set(words)};
}

export async function loadLessons(){
  try{
    const response=await fetch(new URL("../data/lessons.json",import.meta.url),{cache:"no-cache"});
    if(response.status===404)return parseLessons({units:{}});
    if(!response.ok)throw Error("HTTP "+response.status);
    return parseLessons(await response.json());
  }catch(error){
    console.warn("lessons.json",error.message);
    return {...parseLessons({units:{}}),error:"無法讀取教材，請檢查 lessons.json。仍可使用自由練習。"};
  }
}

