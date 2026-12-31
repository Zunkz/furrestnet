// Makes a picked video smaller before it is sent, right in the browser: at most 720p, 30 pictures
// a second, as H.264. videos.js loads this when there is a video to look at. The work is done by
// Mediabunny (mediabunny.js, https://mediabunny.dev, MPL-2.0).
//   window.__shrink(file, { max, seconds }, { tell(percent), stop })   the smaller file, or null when it is
//   fine as it is or this browser can't do it. "stop" is set to what ends it early.
(function () {
  "use strict";
  const SIDE = 720; // the shorter one
  const RATE = 30;
  const BITS = 0.08; // for each dot of each picture: 2.2 Mbit a second for 720p
  const LEAST = 350000; // bits a second, below that it is only blocks

  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  const sizeOf = (w, h, side) => {
    const by = Math.min(1, side / Math.min(w, h));
    return [even(w * by), even(h * by)];
  };

  async function shrink(file, limit, job) {
    if (typeof VideoEncoder === "undefined" || typeof VideoDecoder === "undefined") return null;
    const M = window.Mediabunny;
    const input = new M.Input({
      source: new M.BlobSource(file),
      formats: [M.MP4, M.QTFF, M.WEBM],
    });
    const track = await input.getPrimaryVideoTrack();
    if (!track) return null;
    const length = await input.computeDuration();
    // the message comes from videos.js, which measures it as well
    if (!(length > 0) || (limit.seconds && Math.round(length) > limit.seconds)) return null;

    const { averagePacketRate } = await track.computePacketStats(200);
    const rate = Math.min(RATE, averagePacketRate || RATE);
    const sound = (await input.getPrimaryAudioTrack()) ? 160000 : 0;
    const now = (file.size * 8) / length; // bits a second
    const room = (limit.max * 8 * 0.93) / length - sound; // what fits
    if (room < LEAST) return null;
    let [width, height] = sizeOf(track.displayWidth, track.displayHeight, SIDE);
    let bits = width * height * rate * BITS;
    if (room < bits * 0.5) {
      [width, height] = sizeOf(track.displayWidth, track.displayHeight, 480);
      bits = width * height * rate * BITS;
    }
    bits = Math.round(Math.min(bits, room));
    const common = ["avc", "vp8", "vp9", "av1"].includes(track.codec);
    if (common && file.size <= limit.max && now <= (bits + sound) * 1.3) return null;
    if (!(await M.canEncodeVideo("avc", { width, height, bitrate: bits }))) return null;

    const target = new M.BufferTarget();
    const work = await M.Conversion.init({
      input,
      output: new M.Output({ format: new M.Mp4OutputFormat({ fastStart: "in-memory" }), target }),
      tracks: "primary",
      video: {
        width,
        height,
        fit: "fill",
        frameRate: averagePacketRate > RATE + 1 ? RATE : undefined,
        codec: "avc",
        bitrate: bits,
        keyFrameInterval: 3,
        forceTranscode: true,
        allowTransformationMetadata: false,
      },
      // these play everywhere as they are
      audio: ({ codec }) =>
        ["aac", "mp3", "opus"].includes(codec) ? {} : { codec: "aac", bitrate: 128000 },
      tags: {}, // no title, no place
      showWarnings: false,
    });
    // without its sound it would be another video
    if (!work.isValid || work.discardedTracks.some(({ reason }) => !/user/.test(reason)))
      return null;
    work.onProgress = (part) => job.tell(Math.floor(part * 100));
    job.stop = () => work.cancel();
    await work.execute();
    const made = new Blob([target.buffer], { type: "video/mp4" });
    return common && file.size <= limit.max && made.size > file.size * 0.9 ? null : made;
  }

  window.__shrink = shrink;
})();
