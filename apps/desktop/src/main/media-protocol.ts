import { protocol } from "electron";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { extname } from "node:path";
import { Readable } from "node:stream";

export const SCHEME = "ave-media";

const MIME: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".jpg": "image/jpeg",
};

/** Must run before app "ready". */
export function registerSchemePrivileges() {
  protocol.registerSchemesAsPrivileged([
    { scheme: SCHEME, privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, bypassCSP: true } },
  ]);
}

export function mediaUrl(path: string): string {
  return `${SCHEME}://file/${encodeURIComponent(path)}`;
}

/** Only files the app has registered (opened projects) can be served. */
const allowed = new Set<string>();
export function allowMedia(path: string) {
  allowed.add(path);
}

/** Serves local media with HTTP Range support so the <video> element can seek. */
export function handleMediaProtocol() {
  protocol.handle(SCHEME, async (req) => {
    const url = new URL(req.url);
    const path = decodeURIComponent(url.pathname.replace(/^\//, ""));
    if (!allowed.has(path)) return new Response("Forbidden", { status: 403 });
    let size: number;
    try {
      size = (await stat(path)).size;
    } catch {
      return new Response("Not found", { status: 404 });
    }
    const type = MIME[extname(path).toLowerCase()] ?? "application/octet-stream";
    const range = req.headers.get("range");
    const m = range && /bytes=(\d*)-(\d*)/.exec(range);
    if (m) {
      const start = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
      const end = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
      if (start >= size || start > end) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
      const body = Readable.toWeb(createReadStream(path, { start, end })) as ReadableStream;
      return new Response(body, {
        status: 206,
        headers: {
          "Content-Type": type,
          "Content-Length": String(end - start + 1),
          "Content-Range": `bytes ${start}-${end}/${size}`,
          "Accept-Ranges": "bytes",
        },
      });
    }
    const body = Readable.toWeb(createReadStream(path)) as ReadableStream;
    return new Response(body, { status: 200, headers: { "Content-Type": type, "Content-Length": String(size), "Accept-Ranges": "bytes" } });
  });
}
