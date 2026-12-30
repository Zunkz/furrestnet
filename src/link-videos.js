// A YouTube link in a post is shown as a video; one to YouTube Music stays a song (link-songs.js).
//   GET /api/feed/thumb?v=<id>    its picture. Through here, so YouTube hears of nobody before Play.
const ID = /^[\w-]{11}$/;

/* { id, from?, tall? } of a YouTube address, { list } of a playlist, null for every other one */
export function videoAt(address) {
  let url;
  try {
    url = new URL(String(address || ""));
  } catch (_) {
    return null;
  }
  const host = url.hostname.replace(/^(www|m)\./, "");
  if (!/^https?:$/.test(url.protocol) || !["youtube.com", "youtu.be"].includes(host)) return null;
  const [first, second] = url.pathname.split("/").slice(1);
  const short = host === "youtube.com" && first === "shorts";
  let id = "";
  if (host === "youtu.be") id = first;
  else if (first === "watch") id = url.searchParams.get("v");
  else if (["shorts", "live", "embed"].includes(first)) id = second;
  if (!ID.test(id || "")) {
    const list = first === "playlist" && url.searchParams.get("list");
    return /^[\w-]{10,60}$/.test(list || "") ? { list } : null;
  }
  const from = secondsOf(url.searchParams.get("t") || url.searchParams.get("start"));
  return { id, ...(from ? { from } : {}), ...(short ? { tall: true } : {}) };
}

// "90", "90s" or "1h2m3s"
function secondsOf(text) {
  const parts = /^(?:(\d{1,2})h)?(?:(\d{1,3})m)?(?:(\d{1,6})s?)?$/.exec(text || "");
  return parts ? (parts[1] || 0) * 3600 + (parts[2] || 0) * 60 + Number(parts[3] || 0) : 0;
}

export const watchPage = (id) => "https://www.youtube.com/watch?v=" + id;
export const thumbOf = (id) => "/api/feed/thumb?v=" + id;

export async function serveThumb(id) {
  if (ID.test(id || ""))
    for (const name of ["hq720", "mqdefault"]) {
      // the large one isn't there for every video
      const res = await fetch("https://i.ytimg.com/vi/" + id + "/" + name + ".jpg", {
        signal: AbortSignal.timeout(6000),
        cf: { cacheEverything: true, cacheTtlByStatus: { "200-299": 86400, 404: 3600 } },
      }).catch(() => null);
      if (res && res.ok && /^image\/jpeg/i.test(res.headers.get("content-type") || ""))
        return new Response(res.body, {
          headers: {
            "content-type": "image/jpeg",
            "cache-control": "public, max-age=86400",
            "x-content-type-options": "nosniff",
            "x-robots-tag": "noindex",
          },
        });
      if (res && res.body) await res.body.cancel();
    }
  return new Response("Not found", { status: 404, headers: { "cache-control": "no-store" } });
}
