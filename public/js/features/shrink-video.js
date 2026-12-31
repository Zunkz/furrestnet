// Makes a picked video smaller before it is sent, right in the browser: as H.264, with at most
// "side" dots on the shorter side and "fps" pictures a second. videos.js loads this when there is
// a video to look at. Files are read and written by Mediabunny (mediabunny.js, MPL-2.0). The
// pictures are packed by h264-encoder.js (MIT) and not by the browser: what browsers make of the
// same video differs a lot, some of it can't be looked at.
//   window.__shrink(file, { max, seconds, side, fps }, { tell(percent), stop })
//   gives the smaller file, or null when it is fine as it is or this browser can't do it. "stop" is
//   set to what ends it early.
(function () {
  "use strict";
  const QUALITY = [32, 36]; // 10 to 51, lower is better; the second when the first takes too much
  const WORTH = 0.85; // of the first size: with less gained it stays the first video
  const SPEED = 0; // 0 to 10, 0 packs best
  const BITS = 0.1; // for each dot of each picture: below this a video is small enough already
  const GROUP = 4; // seconds from one whole picture to the next
  const LEAST = 350000; // bits a second, below that it is only blocks
  const OFF = 14; // of 255: how much the dots may differ from the first video, on average

  const even = (n) => Math.max(2, Math.round(n / 2) * 2);
  const sizeOf = (w, h, side) => {
    const by = Math.min(1, side / Math.min(w, h));
    return [even(w * by), even(h * by)];
  };

  /* ---- One picture ---- */

  // One layer of a picture (light, or one of the two colors) in another size, turned as it is shown.
  // "step": bytes from one dot to the next. Each new dot is the middle of what it covers.
  function layer(from, start, stride, step, w, h, to, at, outW, outH, turn, add, by) {
    const side = turn === 90 || turn === 270;
    const wide = side ? h : w;
    const high = side ? w : h;
    // where a dot of the turned picture is in the file
    const [origin, right, down] = {
      0: [0, step, stride],
      90: [(h - 1) * stride, -stride, step],
      180: [(h - 1) * stride + (w - 1) * step, -step, -stride],
      270: [(w - 1) * step, stride, -step],
    }[turn];
    const same = wide === outW && high === outH;
    const cols = new Int32Array(outW + 1);
    for (let x = 0; x <= outW; x++) cols[x] = Math.floor((x * wide) / outW);
    for (let y = 0; y < outH; y++) {
      const y0 = Math.floor((y * high) / outH);
      const y1 = Math.max(y0 + 1, Math.floor(((y + 1) * high) / outH));
      const line = start + origin + y0 * down;
      for (let x = 0; x < outW; x++) {
        let value;
        if (same) value = from[line + x * right];
        else {
          const x0 = cols[x];
          const x1 = Math.max(x0 + 1, cols[x + 1]);
          let sum = 0;
          for (let v = y0, row = line; v < y1; v++, row += down)
            for (let u = x0, dot = row + x0 * right; u < x1; u++, dot += right) sum += from[dot];
          value = sum / ((y1 - y0) * (x1 - x0));
        }
        to[at++] = by === 1 ? value + 0.5 : add + value * by + 0.5;
      }
    }
    return at;
  }

  let sheet = null;
  // the picture as the encoder takes it
  async function pictureOf(sample, outW, outH) {
    const { format, codedWidth: w, codedHeight: h, rotation } = sample;
    const plain = format === "I420" || format === "NV12";
    // some videos show only a part of what is stored
    const whole = rotation % 180 ? [h, w] : [w, h];
    const shown = whole[0] * sample.displayHeight === whole[1] * sample.displayWidth;
    if (!plain || !shown) {
      sheet = sheet || document.createElement("canvas");
      if (sheet.width !== outW || sheet.height !== outH) [sheet.width, sheet.height] = [outW, outH];
      const ctx = sheet.getContext("2d", { willReadFrequently: true });
      ctx.imageSmoothingQuality = "high";
      sample.draw(ctx, 0, 0, outW, outH);
      return { data: ctx.getImageData(0, 0, outW, outH).data, format: "rgba" };
    }
    const from = new Uint8Array(sample.allocationSize());
    const places = await sample.copyTo(from);
    const data = new Uint8Array((outW * outH * 3) / 2);
    const full = !!(sample.colorSpace && sample.colorSpace.fullRange);
    const [cw, ch] = [Math.ceil(w / 2), Math.ceil(h / 2)];
    const color = full ? [16, 224 / 255] : [0, 1];
    const put = (n, off, step, lw, lh, at, ow, oh, [add, by]) =>
      layer(
        from,
        places[n].offset + off,
        places[n].stride,
        step,
        lw,
        lh,
        data,
        at,
        ow,
        oh,
        rotation,
        add,
        by
      );
    let at = put(0, 0, 1, w, h, 0, outW, outH, full ? [16, 219 / 255] : [0, 1]);
    if (format === "NV12") {
      at = put(1, 0, 2, cw, ch, at, outW / 2, outH / 2, color);
      put(1, 1, 2, cw, ch, at, outW / 2, outH / 2, color);
    } else {
      at = put(1, 0, 1, cw, ch, at, outW / 2, outH / 2, color);
      put(2, 0, 1, cw, ch, at, outW / 2, outH / 2, color);
    }
    return { data, format: "i420" };
  }

  /* ---- All of them ---- */

  // the pictures alone, as an mp4; "part": [from, to] in seconds for only some of them
  async function pack(M, track, about, job, part) {
    const { width, height, length, fps, fast, kbps } = about;
    const sink = new M.VideoSampleSink(track);
    let encoder = null;
    let held = null; // the last picture, its length is known when the next one is there
    let first = 0;
    let next = -Infinity;
    try {
      for await (const sample of part ? sink.samples(...part) : sink.samples()) {
        try {
          if (job.over) return null;
          // a fast video loses pictures
          if (fast && sample.timestamp < next - 0.004) continue;
          next = (sample.timestamp - next > 1 / fps ? sample.timestamp : next) + 1 / fps;
          if (!encoder) {
            const matrix = (sample.colorSpace && sample.colorSpace.matrix) || "";
            const old = matrix ? /170m|470bg/.test(matrix) : sample.displayHeight < 720;
            const raw = sample.format === "I420" || sample.format === "NV12";
            encoder = await window.HME.createH264MP4WorkerEncoder({
              width,
              height,
              frameRate: fps,
              speed: SPEED,
              groupOfPictures: Math.round(fps * GROUP),
              colorSpace: raw && old ? "bt601" : "bt709",
              ...(kbps ? { kbps } : { quantizationParameter: about.quality }),
            });
            first = sample.timestamp;
          }
          const picture = await pictureOf(sample, width, height);
          if (held) await held(sample.timestamp);
          const at = sample.timestamp;
          const last = at + Math.max(sample.duration || 0, fast || !sample.duration ? 1 / fps : 0);
          held = (end) =>
            encoder.addFrame(
              { ...picture, transfer: true },
              { duration: Math.max(0.001, (end || last) - at) }
            );
          if (!part) job.tell(Math.min(99, Math.floor(((at - first) / length) * 100)));
        } finally {
          sample.close();
        }
      }
      if (!encoder) return null;
      await held(0);
      const made = await encoder.finalize();
      return { file: new Blob([made], { type: "video/mp4" }), first };
    } finally {
      if (encoder) encoder.delete();
    }
  }

  // how many bytes all of them take, about, from a few seconds of it
  async function guess(M, track, about, job) {
    const { length, fps } = about;
    const long = Math.min(2, length / 3);
    const sums = { key: [0, 0], delta: [0, 0] }; // [bytes, pictures]
    for (const place of [0.05, 0.45, 0.8]) {
      const from = (await track.getFirstTimestamp()) + place * length;
      const made = await pack(M, track, about, job, [from, from + long]);
      if (!made) return Infinity;
      const input = new M.Input({ source: new M.BlobSource(made.file), formats: [M.MP4] });
      const sink = new M.EncodedPacketSink(await input.getPrimaryVideoTrack());
      for await (const packet of sink.packets()) {
        sums[packet.type][0] += packet.byteLength;
        sums[packet.type][1]++;
      }
    }
    const usual = ([bytes, count]) => bytes / Math.max(1, count);
    const keys = Math.ceil(length / GROUP);
    return keys * usual(sums.key) + (length * fps - keys) * usual(sums.delta);
  }

  // puts the sound of the first file to it, as it is
  async function join(M, pictures, first, sound) {
    const input = new M.Input({ source: new M.BlobSource(pictures), formats: [M.MP4] });
    const track = await input.getPrimaryVideoTrack();
    const target = new M.BufferTarget();
    const format = new M.Mp4OutputFormat({ fastStart: "in-memory" });
    const output = new M.Output({ format, target });
    const jobs = [[new M.EncodedVideoPacketSource("avc"), track, first]];
    output.addVideoTrack(jobs[0][0]);
    if (sound) {
      jobs.push([new M.EncodedAudioPacketSource(sound.codec), sound, 0]);
      output.addAudioTrack(jobs[1][0]);
    }
    await output.start();
    await Promise.all(
      jobs.map(async ([source, from, later]) => {
        const decoderConfig = await from.getDecoderConfig();
        for await (const packet of new M.EncodedPacketSink(from).packets()) {
          const timestamp = packet.timestamp + later;
          await source.add(later ? packet.clone({ timestamp }) : packet, { decoderConfig });
        }
        source.close();
      })
    );
    await output.finalize();
    return new Blob([target.buffer], { type: "video/mp4" });
  }

  /* ---- Looking at the result ---- */

  // the video at some of its moments, in dots
  function look(file, moments, w, h) {
    return new Promise((ok, no) => {
      const film = document.createElement("video");
      const url = URL.createObjectURL(file);
      const found = [];
      const late = setTimeout(() => end(true), 20000);
      const board = document.createElement("canvas");
      [board.width, board.height] = [w, h];
      const ctx = board.getContext("2d", { willReadFrequently: true });
      const end = (bad) => {
        clearTimeout(late);
        film.removeAttribute("src");
        film.load();
        URL.revokeObjectURL(url);
        if (bad) no(new Error("look"));
        else ok(found);
      };
      film.muted = film.playsInline = true;
      film.preload = "auto";
      film.onerror = () => end(true);
      film.onloadeddata = () => (film.currentTime = moments[0]);
      film.onseeked = () => {
        ctx.drawImage(film, 0, 0, w, h);
        found.push(ctx.getImageData(0, 0, w, h).data);
        if (found.length === moments.length) end();
        else film.currentTime = moments[found.length];
      };
      film.src = url;
      film.load();
    });
  }

  // some browsers are told to give out wrong dots
  function honest() {
    const board = document.createElement("canvas");
    board.width = board.height = 16;
    const ctx = board.getContext("2d", { willReadFrequently: true });
    for (let i = 0; i < 256; i++) {
      ctx.fillStyle = "rgb(" + i + "," + (255 - i) + ",90)";
      ctx.fillRect(i % 16, i >> 4, 1, 1);
    }
    const dots = ctx.getImageData(0, 0, 16, 16).data;
    for (let i = 0; i < 256; i++)
      if (Math.abs(dots[i * 4] - i) > 2 || Math.abs(dots[i * 4 + 2] - 90) > 2) return false;
    return true;
  }

  // whether it still looks like the first one, false when that can't be told
  async function differs(before, after, length, width, height) {
    if (!honest()) return false;
    const by = Math.min(1, 480 / Math.max(width, height));
    const [w, h] = [even(width * by), even(height * by)];
    const moments = [0.2, 0.5, 0.85].map((part) => part * length);
    let first;
    try {
      first = await look(before, moments, w, h);
    } catch (_) {
      return false; // one that this browser doesn't play
    }
    const second = await look(after, moments, w, h);
    // a moment can fall between two pictures, so the best and not the worst one of the three counts
    const off = first.map((dots, n) => {
      let sum = 0;
      for (let i = 0; i < dots.length; i += 4)
        sum +=
          Math.abs(dots[i] - second[n][i]) +
          Math.abs(dots[i + 1] - second[n][i + 1]) +
          Math.abs(dots[i + 2] - second[n][i + 2]);
      return sum / (w * h * 3);
    });
    return off.sort((a, b) => a - b)[1] > OFF;
  }

  /* ---- Putting it together ---- */

  async function shrink(file, limit, job) {
    if (typeof VideoDecoder === "undefined" || typeof WebAssembly === "undefined") return null;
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
    if (!(await track.canDecode())) return null;

    const sound = await input.getPrimaryAudioTrack();
    // the others don't play everywhere from an mp4
    if (sound && !["aac", "mp3", "opus"].includes(sound.codec)) return null;
    const { averagePacketRate: rate } = await track.computePacketStats(200);
    // the exact rate of 30 can be measured as 30.02
    const fast = rate > limit.fps + 1;
    const fps = fast ? limit.fps : rate || limit.fps;
    const loud = sound ? 160000 : 0;
    const now = (file.size * 8) / length; // bits a second
    const room = (limit.max * 8 * 0.9) / length - loud; // what fits
    if (room < LEAST) return null;
    let [width, height] = sizeOf(track.displayWidth, track.displayHeight, limit.side);
    let usual = width * height * fps * BITS;
    if (room < usual * 0.3) {
      const side = Math.min(limit.side, 480);
      [width, height] = sizeOf(track.displayWidth, track.displayHeight, side);
      usual = width * height * fps * BITS;
    }
    const above = fast || Math.min(track.displayWidth, track.displayHeight) > limit.side;
    const common = ["avc", "vp8", "vp9", "av1"].includes(track.codec);
    if (common && !above && file.size <= limit.max && now <= (usual + loud) * 1.3) return null;

    job.stop = () => (job.over = true);
    const about = { width, height, length, fps, fast };
    const extra = (loud * length) / 8;
    // the first video can be sent as it is
    const fine = common && file.size <= limit.max;
    const most = fine ? file.size * WORTH : limit.max;
    job.tell(0);
    // the first quality that takes little enough, so the work itself is done once
    let quality = 0;
    for (const one of QUALITY) {
      const bytes = await guess(M, track, { ...about, quality: one }, job);
      if (job.over) return null;
      if (bytes + extra > most) continue;
      quality = one;
      break;
    }
    if (!quality && fine) return null;
    const fitted = { ...about, kbps: Math.floor(room / 1000) };
    let made = await pack(M, track, quality ? { ...about, quality } : fitted, job);
    // it was only a guess
    if (made && !job.over && made.file.size + extra > (fine ? file.size : limit.max)) {
      if (fine) return null;
      const tell = job.tell;
      job.tell = () => {}; // the bar stays where it is
      made = await pack(M, track, fitted, job);
      job.tell = tell;
    }
    if (!made || job.over) return null;
    const whole = await join(M, made.file, made.first, sound);
    return (await differs(file, whole, length, width, height)) ? null : whole;
  }

  window.__shrink = shrink;
})();
