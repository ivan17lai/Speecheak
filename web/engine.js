// SPDX-License-Identifier: AGPL-3.0-or-later
import * as ort from "./ort/ort.wasm.min.mjs";
import { createAssessor } from "./lib/index.js";
import { assessPassage } from "./src/passage.js";
ort.env.wasm.wasmPaths = new URL("ort/", import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 1) : 1;
try {
  const engine = await createAssessor({ort, modelUrl:"./data/model_int8.onnx?v=52103da71501", dataUrl:"./data/"});
  // Academic initials should be pronounced as letters, unlike the words "it" and "us".
  for(const [word,phones] of Object.entries({
    ai:"EY1 AY1",capitalit:"AY1 T IY1",capitalus:"Y UW1 EH1 S",
    nhk:"EH1 N EY1 CH K EY1",gmo:"JH IY1 EH1 M OW1"
  }))engine.g2p.lexicon.set(word,phones.split(" "));
  self.onmessage = async ({data}) => {
    try {
      const result = await assessPassage(engine,ort,data.samples,data.text,
        (current,total)=>postMessage({progress:{current,total}}));
      postMessage({result});
    } catch(error) {
      console.error(error);
      postMessage({error:true});
    }
  };
  postMessage({ready:true});
} catch(error) {
  console.error(error);
  postMessage({failed:true});
}
