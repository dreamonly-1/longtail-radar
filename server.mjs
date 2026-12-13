#!/usr/bin/env node
// Zero-dependency web UI + JSON API. Run: node server.mjs  (PORT env, default 8787)
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { checkToken, loadEnv } from "./src/check.mjs";

loadEnv();
const port = Number(process.env.PORT || 8787);
const indexHtml = await readFile(new URL("./public/index.html", import.meta.url), "utf8");

createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  try {
    if (url.pathname === "/") {
      res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
      return res.end(indexHtml);
    }
    if (url.pathname === "/api/check") {
      const address = url.searchParams.get("address") ?? "";
      const r = await checkToken(address);
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify(r));
    }
    if (/^\/src\/[a-z-]+\.mjs$/.test(url.pathname)) {
      const body = await readFile(new URL("." + url.pathname, import.meta.url), "utf8");
      res.writeHead(200, { "content-type": "text/javascript; charset=utf-8" });
      return res.end(body);
    }
    if (url.pathname === "/healthz") { res.writeHead(200); return res.end("ok"); }
    res.writeHead(404); res.end("not found");
  } catch (e) {
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: e.message }));
  }
}).listen(port, () => console.log(`LongTail Radar jalan di http://localhost:${port}`));
