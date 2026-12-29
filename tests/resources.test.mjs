import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createReadStream, existsSync, readFileSync, statSync} from "node:fs";
import {test} from "node:test";
import {parseLessons} from "../web/src/lessons.js";

const web = path => new URL("../web/" + path, import.meta.url);

test("Free practice requires no content files", () => {
  const empty = parseLessons({units:{}});
  assert.equal(Object.keys(empty.units).length, 0);
  assert.equal(empty.recordedWords.size, 0);
});

test("Five entries enable a unit without requiring recordings or a source link", () => {
  const unit = {id:"a",topic:"A",sentences:Array.from("ABCDE")};
  const {units} = parseLessons({units:{1:unit}});
  assert.equal(units[1].parts.length,5);
  assert.equal(units[1].audio,false);
  assert.equal(units[1].link,"");
  assert.throws(()=>parseLessons({units:{1:unit,2:unit}}));
  for (const change of [{sentences:[]},{sentences:Array(5).fill("")},{link:"javascript:void(0)"}]) {
    assert.throws(()=>parseLessons({units:{1:{...unit,...change}}}));
  }
});

test("Check optional local lessons and declared WAV files", () => {
  const file = web("data/lessons.json");
  if (!existsSync(file)) return;
  const {units,recordedWords} = parseLessons(JSON.parse(readFileSync(file,"utf8").replace(/^\uFEFF/,"")));
  const audio = path => assert.ok(statSync(web(path)).size > 44, path);
  for (const [week,unit] of Object.entries(units)) {
    if (unit.audio) unit.parts.forEach((_,i)=>audio(`data/quotes/${week}-${i+1}.wav`));
  }
  for (const word of recordedWords) audio(`data/words/${word}.wav`);
});

test("The model is complete and the WebAssembly runtime is present", async () => {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(web("data/model_int8.onnx"))) hash.update(chunk);
  assert.equal(hash.digest("hex"), "52103da71501481a503681ac90c6d6fcf01e08bfeeb14d155998cbf7dc6ea811",
    "Run python scripts/fetch_model.py or verify the replacement model before updating its checksum.");
  assert.ok(statSync(web("ort/ort-wasm-simd-threaded.wasm")).size > 0);
});

