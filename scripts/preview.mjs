// Serves the build in .output, which is made for Cloudflare Workers, from plain Node.
// `vite preview` cannot: it looks for dist/server/server.js, which this build does not write.
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize } from "node:path";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT ?? 4173);
const OUTPUT = fileURLToPath(new URL("../.output/", import.meta.url));
const PUBLIC = join(OUTPUT, "public");
const TYPES = {
  ".css": "text/css",
  ".js": "text/javascript",
  ".svg": "image/svg+xml",
  ".txt": "text/plain",
};

async function findAsset(pathname) {
  const file = normalize(join(PUBLIC, decodeURIComponent(pathname)));
  if (!file.startsWith(PUBLIC)) return undefined;
  const found = await stat(file).catch(() => undefined);
  return found?.isFile() ? file : undefined;
}

const { default: worker } = await import(new URL("../.output/server/index.mjs", import.meta.url));

createServer(async (incoming, outgoing) => {
  try {
    const url = new URL(incoming.url ?? "/", `http://127.0.0.1:${PORT}`);
    const asset = await findAsset(url.pathname);
    if (asset) {
      const type = TYPES[extname(asset)] ?? "application/octet-stream";
      outgoing.writeHead(200, { "content-type": type });
      createReadStream(asset).pipe(outgoing);
      return;
    }
    const request = new Request(url, { method: incoming.method, headers: incoming.headers });
    const context = { waitUntil() {}, passThroughOnException() {} };
    const response = await worker.fetch(request, {}, context);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (error) {
    console.error(error);
    outgoing.writeHead(500).end();
  }
}).listen(PORT, "127.0.0.1", () => console.log(`Preview on http://127.0.0.1:${PORT}`));
