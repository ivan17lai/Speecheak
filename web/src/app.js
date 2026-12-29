// SPDX-License-Identifier: AGPL-3.0-or-later
import {decodeToMono16k,wordsOf,quality} from "../lib/index.js";
import {feedback,practiceTotal} from "./feedback.js?v=tail1";
const $ = id=>document.getElementById(id);
const box=$("text"),record=$("record"),player=$("player"),state=$("state"),file=$("file");
import {loadLessons} from "./lessons.js";
import {loadProgress,modes,preferredMode} from "./progress.js?v=s2";
import {numberWords} from "../lib/g2p.js";
import {opcodes} from "../lib/levenshtein.js";
const progress=loadProgress(()=>localStorage);
const {units,recordedWords,error:lessonError}=await loadLessons();
const weeks=Object.keys(units);
$("pickUnit").hidden=!weeks.length;
$("weeklyGuide").hidden=!weeks.length;
$("unitNote").hidden=!lessonError;
$("unitNote").textContent=lessonError||"";
let week=null,part=0,draft="",lastResult=null,selected=-1,currentClip=null;
const recent=new Map();
let goal=Number(progress.read("echo-goal","80"));
if(!Number.isInteger(goal)||goal<1||goal>100)goal=80;
let mode=preferredMode(progress);
const unit=()=>units[week];
const statusFor=w=>progress.summary(units[w].id,mode,goal,units[w].parts.length);
const pass=v=>v!==null&&v>=goal;
const fmt=v=>v===null?"—":v.toFixed(1);
const modeLabel=()=>modes[mode]+(mode==="strict"?"原始分":"練習分");
const safeIndex=(n,len)=>Number.isInteger(n)&&n>=0&&n<len?n:0;
const text=()=>box.value.trim().replace(/[‘’]/g,"'");
function spoken(s){
  return s.replace(/\b(Artemis) III\b/g,"$1 Three").replace(/\b(Artemis) IV\b/g,"$1 Four")
    .replace(/\bAugust 8\b/g,"August eighth").replace(/\bNovember 14\b/g,"November fourteenth")
    .replace(/\bOctober 26\b/g,"October twenty sixth")
    .replace(/\b\d{1,3}(?:,\d{3})+%?|\b\d+%?/g,token=>{
      const digits=token.replace(/[,%]/g,""),n=Number(digits);
      const words=digits.length>9?Array.from(digits,d=>numberWords(+d)[0]):
        n>=2010&&n<=2099?["twenty",...numberWords(n-2000)]:numberWords(n);
      return words.join(" ")+(token.endsWith("%")?" percent":"");
    });
}
function transcript(){return spoken(text()).replace(/\bIT\b/g,"capitalit").replace(/\bUS\b/g,"capitalus");}
function displayToken(t){return t==="capitalit"?"IT":t==="capitalus"?"US":t;}
const count=()=>wordsOf(spoken(text())).length;

let ready=false,busy=false,worker,rec,stream,ctx,raf,started,source,playing,speech,turn=0;
const idleTime="不限時，讀完按停止";
function duration(sec){
  const fields=[Math.floor(sec/60)%60,sec%60];
  if(sec>=3600)fields.unshift(Math.floor(sec/3600));
  return fields.map(n=>String(n).padStart(2,"0")).join(":");
}

const notice=(msg="")=>{ $("notice").hidden=!msg;$("notice").textContent=msg; };
function label(btn,icon,name){
  btn.querySelector("use").setAttribute("href","#"+icon);
  btn.querySelector("span").textContent=name;
}
function sync(){
  if(ready){
    state.className=rec?"recording":busy?"working":"ready";
    state.textContent=rec?"錄音中":busy?"處理中":"評分已就緒";
  }
  box.readOnly=busy||!!week;
  for(const b of document.querySelectorAll("#sentences button"))b.disabled=busy;
  for(const id of ["pickUnit","settings","summary","pasteBtn","clear","uploadBtn","speak"])$(id).disabled=busy;
  $("prev").disabled=busy||part===0;
  $("next").disabled=busy||part===4;
  $("speak").disabled=busy||!count();
  $("uploadBtn").disabled=busy||!ready||!count();
  record.disabled=(!ready||busy||!count())&&!rec;
  record.classList.toggle("live",!!rec);
  record.parentElement.classList.toggle("recording",!!rec);
  const loading=!ready&&$("retry").hidden;
  record.setAttribute("aria-busy",String(loading));
  const waiting=loading?"模型載入中…":"模型載入失敗";
  label(record,rec?"stop":"mic",rec?"停止並評分":!ready?waiting:busy?"處理中…":"開始錄音");
}
function load(){
  ready=false;worker?.terminate();$("retry").hidden=true;state.className="";
  state.textContent="準備中";notice();sync();
  const fail=()=>{
    busy=ready=false;state.className="failed";state.textContent="評分未啟動";
    notice("無法啟動評分，請使用新版 Chrome 或 Edge，關閉其他佔用記憶體的分頁後重試。");
    $("retry").hidden=false;sync();
  };
  try{worker=new Worker("engine.js?v=s1",{type:"module"});}catch{fail();return;}
  worker.onerror=fail;
  worker.onmessage=({data})=>{
    if(data.failed){fail();return;}
    if(data.ready){ready=true;sync();return;}
    if(data.progress){
      const {current,total}=data.progress;
      notice("正在比對長文，第 "+current+" / "+total+" 段…");
      return;
    }
    busy=false;sync();
    if(data.error){notice("這次無法完成比對，請確認錄音和原文相符，或釋放裝置記憶體後重試。");return;}
    notice();show(data.result);
  };
}
$("retry").onclick=load;
$("guide").onclick=()=>$("dialog").showModal();
$("dismiss").onclick=()=>$("dialog").close();
let demoAudio=null,demoButton=null;
function stopSpeech(){
  const pending=speech;
  speech=null;
  if(pending)synth.cancel();
  if(demoAudio){
    demoAudio.onended=demoAudio.onerror=null;
    demoAudio.pause();
    demoAudio=null;
  }
  if(demoButton){
    label(demoButton,"voice","聽示範");
    demoButton=null;
  }
  label($("speak"),"voice","示範朗讀");
}
function pause(){player.pause();playing=undefined;}
function reset(){
  lastResult=null;selected=-1;currentClip=null;
  $("saveAudio").removeAttribute("href");
  clearCopy();
  stopSpeech();pause();notice();$("results").hidden=true;
  if(source){URL.revokeObjectURL(source);source=null;player.removeAttribute("src");player.load();}
}
function updateProgress(){
  $("ruleLabel").textContent=modes[mode]+" · "+goal+" 分";
  $("weekly").hidden=!week;
  $("editTools").hidden=!!week;
  $("stepTools").hidden=!week;
  $("courseSource").hidden=!unit()?.link;
  $("courseSource").removeAttribute("href");
  $("pickUnit").querySelector("span").textContent=week?"第 "+week+" 週":"選擇週次";
  $("unitTitle").textContent=unit()?.topic??"自由練習";
  $("promptLabel").textContent=week?"第 "+(part+1)+" 句 · 朗讀句":"自訂英文";
  if(!week)return;
  if(unit().link)$("courseSource").href=unit().link;
  const {values,passed,complete}=statusFor(week);
  $("completion").textContent=complete?"全部達標 · 5 / 5 句":"每句最高分 · "+passed+" / 5 句達標";
  $("completion").classList.toggle("complete",complete);
  $("sentences").replaceChildren();
  values.forEach((v,i)=>{
    const btn=el($("sentences"),"button","",v===null?"empty":pass(v)?"passed":"pending");
    btn.setAttribute("aria-pressed",String(i===part));
    const state=v===null?"尚未評分":pass(v)?"達標":"未達標";
    btn.setAttribute("aria-label","第 "+(i+1)+" 句 "+unit().parts[i].text+" "+fmt(v)+" "+state);
    btn.title=unit().parts[i].text;
    el(btn,"span","第 "+(i+1)+" 句");
    el(btn,"b",fmt(v));
    btn.disabled=busy;
    btn.onclick=()=>navigate(week,i);
  });
  $("storageWarning").hidden=progress.writable;
}
function updatePrompt(){
  $("count").textContent=count()+" 個單字";
  resizeText();
}
function openUnit(w,idx,move=true){
  if(busy)return;
  if(week!==w)recent.clear();
  reset();week=w;
  part=week?safeIndex(idx,unit().parts.length):0;
  if(week){
    progress.save("echo-week",week);
    progress.save("echo-section-"+week,part);
  }
  box.value=week?unit().parts[part].text:draft;
  updateProgress();updatePrompt();sync();box.scrollTop=0;
  const previous=week?recent.get(part):null;
  if(previous){
    currentClip=previous.blob;
    source=URL.createObjectURL(currentClip);player.src=source;
    $("saveAudio").href=source;$("saveAudio").download=previous.filename;
    $("elapsed").textContent=previous.elapsed;
    show(previous.result,true);
  }
  if(move)document.querySelector(".unit").scrollIntoView({block:"start",behavior:"instant"});
}
function navigate(w,i){
  if(busy||w===week&&i===part)return;
  const hash=w?"#week-"+w+"-"+(i+1):"#free";
  history.replaceState(null,"",hash);openUnit(w,i);
}
function fromLink(){
  if(!weeks.length||location.hash==="#free"){openUnit(null,0,false);return;}
  const match=location.hash.match(/^#week-(\d+)(?:-([1-5]))?$/);
  const saved=progress.read("echo-week",weeks[0]);
  const w=match&&weeks.includes(match[1])?match[1]:weeks.includes(saved)?saved:weeks[0];
  openUnit(w,match?.[2]?Number(match[2])-1:Number(progress.read("echo-section-"+w,"0")),false);
}
function present(id){
  pause();stopSpeech();$(id).showModal();
}
for(const b of document.querySelectorAll("[data-close]"))b.onclick=()=>b.closest("dialog").close();
$("pickUnit").onclick=()=>{
  const list=$("weekList");list.replaceChildren();
  for(const w of weeks){
    const {passed,complete}=statusFor(w);
    const btn=el(list,"button","");btn.setAttribute("aria-current",String(w===week));
    el(btn,"span","第 "+w+" 週");el(btn,"b",units[w].topic);el(btn,"small",complete?"✓ 完成":passed+" / 5");
    btn.onclick=()=>{
      $("weekDialog").close();
      navigate(w,safeIndex(Number(progress.read("echo-section-"+w,0)),units[w].parts.length));
    };
  }
  present("weekDialog");
};
$("freePractice").onclick=()=>{$("weekDialog").close();navigate(null,0);box.focus();};
$("prev").onclick=()=>navigate(week,part-1);
$("next").onclick=()=>navigate(week,part+1);
function changed(){
  if(week)return;
  reset();draft=box.value;updatePrompt();sync();
}
box.oninput=changed;
$("clear").onclick=()=>{box.value="";changed();box.focus();};
$("pasteBtn").onclick=async()=>{
  try{
    const clip=await navigator.clipboard.readText();
    if(busy||week)return;
    if(!clip.trim())throw Error();
    box.value=clip;changed();
  }catch{box.focus();box.select();notice("請在文字框內按 Ctrl + V，或長按選擇貼上。");}
};
let previewMode=mode;
function updateSettings(){
  for(const b of $("topMode").children)b.setAttribute("aria-pressed",String(b.dataset.mode===previewMode));
  for(const b of document.querySelectorAll("[data-goal]"))b.setAttribute("aria-pressed",String(b.dataset.goal===$("goal").value));
  $("modeHint").textContent={
    relaxed:"偏重完整度。短詞弱讀和相近音會再核對整詞與音素評分。",
    standard:"輕微差異標黃，明顯錯音標紅。",
    strict:"採用模型原始分數，逐一標記細微差異。"
  }[previewMode];
}
for(const [key,label] of Object.entries(modes)){
  const b=el($("topMode"),"button",label);b.dataset.mode=key;b.onclick=()=>{previewMode=key;updateSettings();};
}
$("settings").onclick=()=>{previewMode=mode;$("goal").value=goal;updateSettings();present("rulesDialog");};
for(const b of document.querySelectorAll("[data-goal]"))b.onclick=()=>{$("goal").value=b.dataset.goal;updateSettings();};
$("goal").oninput=updateSettings;
$("ruleForm").onsubmit=e=>{
  e.preventDefault();
  if(!$("goal").reportValidity())return;
  mode=previewMode;goal=Number($("goal").value);
  progress.save("echo-mode",mode);progress.save("echo-goal",goal);
  $("rulesDialog").close();updateProgress();
  if(lastResult)show(lastResult,true);
};
function renderReport(single){
  const {values,passed}=statusFor(week),body=$("reportBody");
  body.replaceChildren();$("summaryNotice").textContent="";$("summaryText").hidden=true;
  for(const b of $("reportScope").children)b.setAttribute("aria-pressed",String((b.dataset.scope==="single")===single));
  const header="英文跟讀 · 第 "+week+" 週";
  el(body,"p",header,"caption");el(body,"h3",unit().topic);
  const subtitle=modeLabel()+" · 最高分 · 每句 "+goal+" 分達標";
  el(body,"p",subtitle,"reportMeta");
  const lines=["Speecheak · "+header+"　"+unit().topic,subtitle];
  values.forEach((v,i)=>{
    if(single&&i!==part)return;
    const row=el(body,"div","","reportLine");
    const desc=el(row,"div","");
    const state=v===null?"尚未評分":pass(v)?"已達標":"未達標";
    el(desc,"strong","第 "+(i+1)+" 句 · "+state);
    el(desc,"span",unit().parts[i].text,"excerpt");
    el(row,"b",fmt(v),pass(v)?"complete":"");
    lines.push("第 "+(i+1)+" 句 "+unit().parts[i].text+"　"+fmt(v)+"　"+state);
  });
  if(!single){
    const note="達標 "+passed+" / 5 句"+(passed===5?"　全部完成":"");
    el(body,"p",note,passed===5?"complete":"");lines.push(note);
  }
  $("summaryText").value=lines.join("\n");
}
$("summary").onclick=()=>{renderReport(false);present("reportDialog");};
for(const b of $("reportScope").children)b.onclick=()=>renderReport(b.dataset.scope==="single");
$("copySummary").onclick=async()=>{
  try{await navigator.clipboard.writeText($("summaryText").value);$("summaryNotice").textContent="已複製成績單";}
  catch{$("summaryText").hidden=false;$("summaryText").select();$("summaryNotice").textContent="請選取下方文字並複製。";}
};

function resizeText(){
  box.style.height="";
  box.style.height=box.scrollHeight+2+"px";
}
let previousWidth=box.clientWidth;
window.addEventListener("resize",()=>{
  if(box.clientWidth!==previousWidth){previousWidth=box.clientWidth;resizeText();}
});

const synth=window.speechSynthesis;
function voice(){return synth?.getVoices().filter(v=>v.localService&&/^en[-_]/i.test(v.lang)).sort((a,b)=>Number(b.lang==="en-US")-Number(a.lang==="en-US"))[0];}
voice();
function speakLocal(phrase,wordOnly,fail){
  const v=voice();
  if(!v||!window.SpeechSynthesisUtterance){
    stopSpeech();fail("沒有可用的本機英文語音，請先安裝英文語音包。");return;
  }
  const parts=[];
  let part="";
  for(const token of phrase.split(/\s+/)){
    if(part&&part.length+token.length>145){parts.push(part);part="";}
    part+=(part?" ":"")+token;
    if(/[.!?]$/.test(token)){parts.push(part);part="";}
  }
  if(part)parts.push(part);
  function say(i){
    const u=new SpeechSynthesisUtterance(parts[i]);
    u.voice=v;u.lang=v.lang;u.rate=wordOnly ? 0.80 : 0.88;
    u.onend=()=>{
      if(u!==speech)return;
      speech=null;
      if(i+1<parts.length)say(i+1);else stopSpeech();
    };
    u.onerror=()=>{if(u===speech){speech=null;stopSpeech();fail("示範語音無法播放，請檢查系統語音設定。");}};
    speech=u;
    try{synth.speak(u);}catch{u.onerror();}
  }
  say(0);
}
$("speak").onclick=()=>{
  const toggle=(speech||demoAudio)&&!demoButton;
  notice();pause();stopSpeech();
  if(toggle)return;
  label($("speak"),"stop","停止示範");
  const local=()=>speakLocal(spoken(text()),false,notice);
  if(!unit()?.audio){local();return;}
  const audio=new Audio();
  demoAudio=audio;
  audio.onended=()=>{if(audio===demoAudio)stopSpeech();};
  audio.onerror=()=>{if(audio===demoAudio){demoAudio=null;audio.pause();local();}};
  audio.src="data/quotes/"+week+"-"+(part+1)+".wav";
  audio.play().catch(()=>audio.onerror?.());
};
function playDemo(word,button,message){
  const toggle=button===demoButton;
  pause();stopSpeech();message.hidden=true;
  if(toggle)return;
  demoButton=button;label(button,"stop","停止示範");
  const fail=msg=>{message.textContent=msg;message.hidden=false;};
  const local=()=>speakLocal(word==="i"?"I":word,true,fail);
  if(!recordedWords.has(word)){local();return;}
  const audio=new Audio();
  demoAudio=audio;
  audio.onended=()=>{if(audio===demoAudio)stopSpeech();};
  const fallback=()=>{
    if(audio!==demoAudio)return;
    demoAudio=null;audio.pause();local();
  };
  audio.onerror=fallback;
  audio.src="data/words/"+encodeURIComponent(word)+".wav";
  audio.play().catch(fallback);
}
const bars=[5,8,5,10,17,10,7,16,27,15,9,21,34,22,12,8,20,32,48,32,16,10,18,28,15,8,12,6];
for(const wave of document.querySelectorAll(".wave")){
  bars.forEach(h=>{const b=document.createElement("i");b.style.setProperty("--h",h+"px");wave.append(b);});
}
function validate(){
  if(!/[a-z]/i.test(spoken(text()))||/[^a-zA-Z0-9\s\p{P}\p{S}]/u.test(text())){notice("請使用英文文字。");return false;}
  return true;
}
function release(){
  cancelAnimationFrame(raf);
  stream?.getTracks().forEach(t=>t.stop());stream=null;
  ctx?.close().catch(()=>{});ctx=null;
  document.querySelectorAll(".wave i").forEach(b=>b.style.height="");
  $("time").textContent=idleTime;
}
function finish(){
  if(!rec)return;
  const r=rec;rec=null;sync();
  if(r.state!=="inactive")r.stop();
  release();
}
function error(msg){busy=false;notice(msg);sync();}
record.onclick=async()=>{
  if(rec){finish();return;}
  if(busy||!ready||!validate())return;
  reset();busy=true;sync();
  notice("請允許瀏覽器使用麥克風…");
  try{
    stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true}});
    notice();
    const chunks=[],r=new MediaRecorder(stream);
    ctx=new AudioContext();
    const analyser=ctx.createAnalyser();analyser.fftSize=256;
    ctx.createMediaStreamSource(stream).connect(analyser);
    const bins=new Uint8Array(analyser.frequencyBinCount);
    const columns=[...document.querySelectorAll(".wave i")];
    let bad=false;
    r.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
    r.onerror=()=>{bad=true;finish();error("錄音中斷，請檢查麥克風後重試。");};
    r.onstop=()=>{
      if(bad)return;
      if(rec===r){rec=null;release();sync();}
      analyze(new Blob(chunks,{type:r.mimeType}));
    };
    r.start(1000);rec=r;sync();
    const begin=performance.now();
    function update(){
      if(rec!==r)return;
      const sec=Math.floor((performance.now()-begin)/1000);
      $("time").textContent="錄音中 "+duration(sec);
      analyser.getByteFrequencyData(bins);
      columns.forEach((b,i)=>b.style.height=(4+bins[bars.length-i%bars.length]*.19)+"px");
      raf=requestAnimationFrame(update);
    }
    update();
  }catch(e){
    rec=null;release();
    error(e.name==="NotAllowedError"?"未獲得麥克風權限。請在位址列允許麥克風，或匯入音訊。":"麥克風不可用，請檢查裝置，或匯入音訊檔案。");
  }
};
$("uploadBtn").onclick=()=>{if(validate()){stopSpeech();pause();file.click();}};
file.onchange=()=>{const f=file.files[0];file.value="";if(f&&!busy){reset();analyze(f);}};
async function analyze(blob){
  busy=true;sync();notice("正在逐詞比對，請稍候…");
  state.textContent="評分中";
  started=performance.now();
  try{
    const samples=await decodeToMono16k(await blob.arrayBuffer());
    if(samples.length<6400)return error("錄音太短，請至少讀一個完整的詞。");
    const issues=quality(samples).issues;
    if(issues.includes("silent")||issues.includes("too_quiet"))return error("聲音太小，請靠近麥克風後再試。");
    currentClip=blob;source=URL.createObjectURL(blob);player.src=source;
    const ext=({"audio/mp4":"m4a","audio/ogg":"ogg","audio/mpeg":"mp3","audio/wav":"wav","audio/x-wav":"wav","audio/webm":"webm","audio/aac":"aac","audio/flac":"flac"})[blob.type.split(";")[0]];
    $("saveAudio").download="Speecheak."+(ext||"audio");
    $("saveAudio").href=source;
    worker.postMessage({samples,text:transcript()},[samples.buffer]);
  }catch{error("無法讀取錄音，請嘗試 WAV、MP3 或瀏覽器支援的其他音訊。");}
}
function el(parent,tag,value,cls=""){
  const n=document.createElement(tag);n.textContent=value;n.className=cls;parent.append(n);return n;
}
function playPart(start,end){
  pause();stopSpeech();
  player.currentTime=Math.max(0,start-.08);playing=end+.12;
  player.play().catch(()=>notice("無法播放這一段，請嘗試完整回放。"));
  const id=++turn;
  function stopAtEnd(){
    if(id!==turn||playing===undefined)return;
    if(player.currentTime>=playing||player.ended)pause();
    else requestAnimationFrame(stopAtEnd);
  }
  requestAnimationFrame(stopAtEnd);
}
player.onplay=()=>{if(!player.paused)stopSpeech();};
player.onpause=()=>{if(player.paused)playing=undefined;};
function clearCopy(){
  $("copyStatus").textContent="";
  $("manualCopy").hidden=true;
  $("manualCopy").value="";
  $("copyReport").onclick=null;
}
function explainWord(w,r,selectedMode){
  if(w.missing)return "錄音沒有穩定對上這個詞。請回聽整句，確認有沒有漏讀。";
  if(w.guessed)return "參考音標由拼字推測，無法可靠判斷這個詞。";
  if(!w.actual.length)return "語音辨識沒有清楚分出這個詞的音，建議回聽。";
  if(r.note)return r.note;
  if(r.kind==="ok")return "模型辨識的發音與參考音標吻合。";
  if(selectedMode==="strict")return "嚴格模式會標出音素差異，包含換音、漏音或多出的音。";
  if(w.mispronounced)return "整詞評分也標出了發音問題。請對照示範，特別聽標出的音。";
  if(r.kind==="bad")return "整詞模型沒有標錯，但音素比對發現需要留意的發音差異，請回聽確認。";
  return "整詞模型沒有標錯。音素比對仍有差異，黃色表示值得回聽。";
}
function joinNote(w){
  if(w.sharedRight)return "交界處的 /"+w.sharedRight+"/ 已歸到下一個詞，沒有重複計算。";
  if(w.sharedLeft)return "交界處的 /"+w.sharedLeft+"/ 已歸到前一個詞，沒有重複計算。";
  return "";
}
// Align IPA tokens (not characters) so e.g. /eɪ/ stays in a single column.
// This presentation layer does not change the model verdict or practice score.
function soundRows(w){
  if(w.guessed||w.missing||!w.actual.length||!w.expected.length)return [];
  const rows=[];
  for(const [kind,a,b,c,d] of opcodes(w.expected,w.actual)){
    for(let k=0;k<Math.max(b-a,d-c);k++){
      rows.push({kind,reference:a+k<b?w.expected[a+k]:null,heard:c+k<d?w.actual[c+k]:null});
    }
  }
  return rows;
}
function drawIpa(parent,caption,phones,rows,side,fallback){
  const cell=el(parent,"div","","ipaCell");
  el(cell,"span",caption);
  const value=el(cell,"div","","ipaValue");
  if(fallback||!phones.length){
    value.textContent=fallback||"未聽清";
    value.classList.add("noPhones");
    return;
  }
  value.append("/");
  if(!rows.length)value.append(phones.join(""));
  for(const row of rows){
    if(!row[side])continue;
    if(row.kind==="equal")value.append(row[side]);
    else el(value,"mark",row[side]);
  }
  value.append("/");
}
function drawJudgement(detail,w,report,labels,rows,open){
  const why=el(detail,"details","","judgement");
  const header=el(why,"summary","");
  el(header,"span","查看判定依據");
  const diff=rows.filter(r=>r.kind!=="equal");
  const wordVerdict=w.missing?"疑似漏讀":w.guessed?"參考音不確定":
    !Number.isFinite(w.confidence)?"無單字評估":w.mispronounced?"建議再練":"未標錯";
  const comparison=!rows.length?"無法確認":!diff.length?"音標吻合":
    !report.changes.length&&report.kind==="ok"?"可接受的讀法":diff.length+" 處差異";
  el(header,"small",comparison);
  const body=el(why,"div","","judgementBody");
  if(diff.length){
    const table=el(body,"table","","sounds");
    const heading=table.createTHead().insertRow();
    for(const name of ["參考音","模型聽到","差異"])el(heading,"th",name).scope="col";
    const list=table.createTBody();
    for(const row of diff){
      const tr=list.insertRow();
      el(tr,"td",row.reference?"/"+row.reference+"/":"—");
      el(tr,"td",row.heard?"/"+row.heard+"/":"—");
      const note=report.accent&&row.reference==="ɑɹ"&&row.heard==="ɑ"?"口音差異":
        report.weakStop&&row.kind==="delete"&&row.reference===report.weakStop?"尾音訊號弱":
        report.aspiration&&row.kind==="insert"&&row.heard==="h"?"可能送氣":
        report.aspiration&&row.kind==="replace"&&row.heard==="ɚ"?"尾音差異":
        ({replace:"換音",insert:"多辨識到",delete:"未辨識到"})[row.kind];
      el(tr,"td",note);
    }
  }
  const facts=el(body,"dl","","decisionFacts");
  el(facts,"dt","整詞模型");el(facts,"dd",wordVerdict);
  el(facts,"dt",modes[mode]+"模式");el(facts,"dd",labels[report.kind],"finalVerdict");
  el(body,"p",joinNote(w)+explainWord(w,report,mode),"reason");
  if(diff.length||w.missing||!w.actual.length)
    el(body,"p","模型可能受連讀或錄音品質影響，建議回聽確認。","caveat");
  why.open=open;
  why.addEventListener("toggle",()=>{
    if(why.open&&why.isConnected&&why.matches(":focus-within")){
      why.scrollIntoView({block:"nearest",behavior:"smooth"});
    }
  });
}
function copyAction(result,words,reports,labels,totals){
  clearCopy();
  const activeMode=mode;
  $("copyReport").onclick=async()=>{
    const lines=["Speecheak · "+modeLabel()+(week?" · 第 "+week+" 週 第 "+(part+1)+" 句":""),"原文　"+text()];
    if(totals[activeMode]===null)lines.push($("warn").textContent);
    else lines.push("本次 "+fmt(totals[activeMode])+" 分 · 目標 "+goal+" 分");
    lines.push("逐詞比對（參考 → 模型聽到）");
    words.forEach((w,i)=>{
      const report=reports[i];
      const actual=w.missing?"疑似漏讀":w.actual.length?"/"+w.actual.join("")+"/":"未聽清";
      const flag=!w.missing&&!w.guessed&&(w.mispronounced||report.changes.length)?
        (w.mispronounced?"整詞模型標記再練":"整詞模型未標錯"):"";
      const detail=[...report.changes,flag,joinNote(w),report.note].filter(Boolean).join(" · ");
      lines.push([i+1+". "+displayToken(w.word),labels[report.kind],"/"+w.expected.join("")+"/ → "+actual,detail].filter(Boolean).join("　"));
    });
    if($("extra").textContent)lines.push($("extra").textContent);
    const report=lines.join("\n");
    try{
      await navigator.clipboard.writeText(report);
      if(result!==lastResult||mode!==activeMode)return;
      $("manualCopy").hidden=true;
      $("copyStatus").textContent="已複製原文、分數和音標，不含錄音。";
    }catch{
      if(result!==lastResult||mode!==activeMode)return;
      $("copyStatus").textContent="請長按下方文字，選擇「全選」再複製。";
      $("manualCopy").value=report;$("manualCopy").hidden=false;
      $("manualCopy").focus();$("manualCopy").select();
    }
  };
}
function show(result,refresh=false){
  const scores=$("scores"),marked=$("marked"),detail=$("detail"),warn=$("warn"),words=result.differences.words||[];
  const restoreOpen=refresh&&!!detail.querySelector(".judgement[open]");
  lastResult=result;
  if(!refresh)$("elapsed").textContent=Number.isFinite(started)?(result.segments>1?result.segments+" 段 · ":"")+"比對用時 "+((performance.now()-started)/1000).toFixed(1)+" 秒":"";
  scores.replaceChildren();marked.replaceChildren();detail.replaceChildren();
  const buttons=[],totals={},byMode={};
  marked.classList.toggle("passage",words.length>45);
  if(!refresh)marked.scrollTop=0;
  for(const key of Object.keys(modes)){
    byMode[key]=words.map((word,i)=>feedback(word,words[i-1],key,words[i+1]));
    totals[key]=practiceTotal(result,byMode[key],key);
  }
  if(week&&!refresh){
    for(const key of Object.keys(modes))progress.record(unit().id,key,part,totals[key]);
    if(currentClip)recent.set(part,{result,blob:currentClip,filename:$("saveAudio").download,elapsed:$("elapsed").textContent});
    updateProgress();
  }
  const reports=byMode[mode],total=totals[mode];
  warn.hidden=total!==null;
  scores.hidden=total===null;
  if(total!==null){
    const met=pass(Number(fmt(total)));
    const info=el(scores,"div","");
    el(info,"span",modeLabel());
    el(info,"b",fmt(total));
    el(scores,"strong",met?"已達標":"尚未達標",met?"complete":"");
    if(result.uncertain)el(scores,"small","有 "+result.uncertain+" 段比對不穩定，請回聽確認。");
  }else{
    const issues=result.audio_quality.issues;
    warn.textContent=issues.length?"錄音可能有噪聲、失真或過短，暫不計分。請在安靜處重試。":"錄音與原文可能不完全一致，暫不計分。請對照下方提示再讀一次。";
  }
  const labels={ok:mode==="relaxed"?"可接受":"未發現問題",bad:"建議再練",check:"建議回聽",missing:"疑似漏讀",unknown:"讀音不確定"};
  function select(i){
    pause();stopSpeech();
    const keepOpen=detail.querySelector(".judgement")?.open??restoreOpen;
    selected=i;
    const w=words[i],report=reports[i];
    const old=marked.querySelector(".chosen");
    if(old){old.classList.remove("chosen");old.setAttribute("aria-pressed","false");}
    buttons[i].classList.add("chosen");buttons[i].setAttribute("aria-pressed","true");
    detail.replaceChildren();detail.dataset.kind=report.kind;
    const heading=el(detail,"div","","wordHeading");
    el(heading,"strong",buttons[i].textContent);
    el(heading,"span",labels[report.kind],"wordBadge");
    const rows=soundRows(w);
    const ipa=el(detail,"div","","ipaCompare");
    drawIpa(ipa,w.guessed?"推測發音":"參考發音",w.expected,rows,"reference");
    drawIpa(ipa,"模型聽到",w.actual,rows,"heard",w.missing?"疑似漏讀":"");
    const controls=el(detail,"div","","wordActions");
    const demo=el(controls,"button","","wordDemo");
    demo.append($("speak").querySelector("svg").cloneNode(true));
    el(demo,"span","聽示範");
    const message=el(detail,"p","","wordMessage");
    message.hidden=true;message.setAttribute("role","status");
    demo.onclick=()=>playDemo(w.word.toLowerCase(),demo,message);
    if(!w.missing&&w.end>w.start&&source){
      const play=el(controls,"button","","listen");
      play.append(record.querySelector("svg").cloneNode(true));
      el(play,"span","聽我的錄音");
      play.onclick=()=>{message.hidden=true;playPart(w.start,w.end);};
    }
    drawJudgement(detail,w,report,labels,rows,keepOpen);
  }
  let pos=0;
  for(const s of spoken(text()).split(/([a-zA-Z']+)/)){
    if(!/[a-zA-Z]/.test(s)||!words[pos]){marked.append(s);continue;}
    const i=pos++,report=reports[i];
    const b=el(marked,"button",s,report.kind);
    b.title=[labels[report.kind],...report.changes].join(" · ");
    b.setAttribute("aria-label",s+" · "+b.title);
    b.setAttribute("aria-pressed","false");
    b.onclick=()=>select(i);buttons.push(b);
  }
  const first=refresh&&selected>=0?selected:reports.findIndex(r=>["bad","missing","check"].includes(r.kind));
  if(first>=0&&buttons[first])select(first);
  else detail.textContent=words.length?"點選上方的單字，聽發音示範並對照自己的錄音。":"沒有聽清可比對的單字，請重新錄音。";
  const extra=result.differences.extra||[];
  $("extra").textContent=extra.length?"可能多讀的片段（秒） "+extra.map(w=>w.start.toFixed(1)+"–"+w.end.toFixed(1)).join("、 "):"";
  copyAction(result,words,reports,labels,totals);
  $("saveAudio").hidden=!source;
  $("results").hidden=false;
  if(marked.classList.contains("passage")&&buttons[selected]){
    const row=buttons[selected].getBoundingClientRect(),area=marked.getBoundingClientRect();
    if(row.bottom>area.bottom||row.top<area.top)marked.scrollTop+=row.top-area.top-area.height/2;
  }
  if(!refresh)$("results").scrollIntoView({behavior:"smooth",block:"start"});
}
window.addEventListener("pagehide",()=>{release();pause();stopSpeech();});
window.addEventListener("hashchange",fromLink);
fromLink();load();
