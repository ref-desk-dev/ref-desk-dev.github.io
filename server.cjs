"use strict";

const http = require("node:http");
const { readFile } = require("node:fs/promises");
const { join } = require("node:path");
const { execFile } = require("node:child_process");

const host = "127.0.0.1";
const port = 4319;
const origin = "http://" + host + ":" + port;
const assets = new Map([
  ["/", ["index.html", "text/html"]],
  ["/index.html", ["index.html", "text/html"]],
  ["/style.css", ["style.css", "text/css"]],
  ["/app.js", ["app.js", "text/javascript"]],
  ["/auto-import.js", ["auto-import.js", "text/javascript"]],
  ["/reference-analysis.js", ["reference-analysis.js", "text/javascript"]]
]);
const { publicUrl, extractPage, readReference } = require("./edge-reader/read-public.js");

function respond(res, status, type, contents) {
  res.writeHead(status, {
    "Content-Type": type + "; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'self'; img-src 'self' https: http:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self' https://www.google.com"
  });
  res.end(contents);
}

async function handle(req, res) {
  if (req.headers.host !== host + ":" + port || req.method !== "GET") {
    respond(res, 403, "text/plain", "Forbidden");
    return;
  }
  const path = new URL(req.url, origin);
  if (path.pathname === "/api/read") {
    if (req.headers["sec-fetch-site"] !== "same-origin" || req.headers["x-ref-desk"] !== "read") {
      respond(res, 403, "application/json", JSON.stringify({ error: "REF DESKの画面から読み取ってください。" }));
      return;
    }
    try {
      const result = await readReference(path.searchParams.get("url") || "");
      if (!result.body && !result.description && (!result.title || /^(Pinterest|YouTube|ログイン|Sign in)$/i.test(result.title))) {
        throw new Error("資料の公開情報を取得できませんでした。本文・字幕を貼り付けて解析できます。");
      }
      respond(res, 200, "application/json", JSON.stringify(result));
    } catch (error) {
      const message = error.name === "TimeoutError" || error instanceof TypeError
        ? "取得先に接続できませんでした。本文・字幕を貼り付けて解析できます。"
        : error.message;
      respond(res, 422, "application/json", JSON.stringify({ error: message }));
    }
    return;
  }
  const asset = assets.get(path.pathname);
  if (!asset) {
    respond(res, 404, "text/plain", "Not found");
    return;
  }
  respond(res, 200, asset[1], await readFile(join(__dirname, asset[0])));
}

if (require.main === module) {
  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => respond(res, 500, "text/plain", "REF DESK could not load this request."));
  });
  server.on("error", error => {
    console.error(error.code === "EADDRINUSE" ? "REF DESK: port " + port + " is already in use. " + origin : error.message);
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log("REF DESK: " + origin);
    if (process.argv.includes("--edge") && process.platform === "win32") {
      execFile("cmd.exe", ["/d", "/c", "start", "microsoft-edge:" + origin + "/"]);
    }
  });
}

module.exports = { publicUrl, extractPage, readReference };
