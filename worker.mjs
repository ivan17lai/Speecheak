// SPDX-License-Identifier: AGPL-3.0-or-later
// The static asset service handles the app. Only expose the selected model.
const key = "model-52103da71501.onnx";
const size = 122963394;

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== "/data/model_int8.onnx") {
      return new Response("Not found", {status: 404});
    }
    if (!["GET", "HEAD"].includes(request.method)) {
      return new Response(null, {status: 405, headers: {Allow: "GET, HEAD"}});
    }
    const head = request.method === "HEAD";
    const object = head ? await env.MODELS.head(key) : await env.MODELS.get(key);
    if (!object || object.size !== size) {
      return new Response("Model unavailable", {status: 503, headers: {"Cache-Control": "no-store"}});
    }
    const headers = new Headers({
      "Content-Type": "application/octet-stream",
      "Cache-Control": url.searchParams.get("v") === "52103da71501"
        ? "public, max-age=31536000, immutable" : "public, max-age=3600",
      "ETag": object.httpEtag,
      "Cross-Origin-Resource-Policy": "same-origin",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex"
    });
    if (request.headers.get("If-None-Match") === object.httpEtag) {
      return new Response(null, {status: 304, headers});
    }
    headers.set("Content-Length", String(object.size));
    return new Response(head ? null : object.body, {headers});
  }
};

