import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.mjs";

const path = "/data/model_int8.onnx";
const version = "52103da71501";
const metadata = {size: 122963394, httpEtag: '"speecheak-test"'};
function request(route, options = {}, bucket = {}) {
  return worker.fetch(new Request("https://speecheak.yeee.app" + route, options), {MODELS: bucket});
}

test("Only the model path is available to the Worker and it is read-only", async () => {
  assert.equal((await request("/other.onnx")).status, 404);
  assert.equal((await request(path, {method: "POST"})).status, 405);
  assert.equal((await request(path, {}, {get: async () => null})).status, 503);
  assert.equal((await request(path, {}, {get: async () => ({size: 1})})).status, 503);
});

test("Model responses are versioned, streamable and support validation", async () => {
  const bucket = {
    async head(key) {
      assert.equal(key, "model-" + version + ".onnx");
      return metadata;
    },
    async get(key) {
      return {...await this.head(key), body: new Response("sample").body};
    }
  };
  const info = await request(path, {method: "HEAD"}, bucket);
  assert.equal(info.body, null);
  assert.equal(info.headers.get("Content-Length"), String(metadata.size));
  const full = await request(path + "?v=" + version, {}, bucket);
  assert.equal(full.status, 200);
  assert.match(full.headers.get("Cache-Control"), /immutable/);
  assert.equal(await full.text(), "sample");
  const cached = await request(path, {headers: {"If-None-Match": metadata.httpEtag}}, bucket);
  assert.equal(cached.status, 304);
});

