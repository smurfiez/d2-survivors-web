import test from "node:test";
import assert from "node:assert/strict";
import {
  AUDIO_WAV_SIZE_WARNING,
  applyAudioSeam,
  audioBitrate,
  audioExtension,
  audioManifestEntry,
  audioManifestFile,
  createAudioSeam,
  createDirectFileSource,
  createMusicFilteredWriter,
  createSyncFs,
  filterAudioManifest,
  isMusicOutputPath,
  resolveGeneration,
} from "../shim/extract/extractor.worker.js";
import { createOpfsWriter } from "../shim/extract/opfs-writer.js";
import {
  MUSIC_BITRATE,
  SOUND_BITRATE_PER_CHANNEL,
  encodeWavFallback,
} from "../shim/audio-aac.js";
import { fakeDirHandle } from "./helpers/fake-opfs.mjs";

const dec = new TextDecoder();

function pcm(overrides = {}) {
  return {
    channels: 1,
    sampleRate: 22050,
    bitsPerSample: 16,
    data: new Uint8Array([0x00, 0x00, 0x10, 0x00, 0x20, 0x00, 0x30, 0x00]),
    ...overrides,
  };
}

test("seam pure helpers: extension drives the audio.json file name", () => {
  assert.equal(audioExtension(true), "m4a");
  assert.equal(audioExtension(false), "wav");
  assert.equal(audioExtension("aac"), "m4a");
  assert.equal(audioExtension("opus"), "m4a");
  assert.equal(audioExtension("wav"), "wav");

  assert.equal(audioManifestFile("sounds/foo", "m4a"), "sounds/foo.m4a");
  assert.equal(audioManifestFile("music/act1", "wav"), "music/act1.wav");

  // Desktop audio.json variant entry shape: { file } (plus optional loop).
  assert.deepEqual(audioManifestEntry("sounds/foo", "m4a"), { file: "sounds/foo.m4a" });
  assert.deepEqual(audioManifestEntry("sounds/foo", "m4a", { loop: [0, 1.25] }), {
    file: "sounds/foo.m4a",
    loop: [0, 1.25],
  });
  // Desktop music entry shape: { file, volume }.
  assert.deepEqual(audioManifestEntry("music/act1", "m4a", { volume: 0.5 }), {
    file: "music/act1.m4a",
    volume: 0.5,
  });
  assert.throws(() => audioManifestEntry("sounds/foo", "m4a", "bad"), TypeError);

  // Desktop encode.ts bitrates unchanged.
  assert.equal(audioBitrate("music", 1), 72000);
  assert.equal(audioBitrate("music", 2), MUSIC_BITRATE);
  assert.equal(audioBitrate("sound", 1), SOUND_BITRATE_PER_CHANNEL);
  assert.equal(audioBitrate("sound", 2), 128000);
});

test("audio.json entry shape matches the desktop extract", () => {
  const ext = audioExtension(true);
  const manifest = {
    sounds: {
      "foo.cast": {
        volume: 1,
        variants: [audioManifestEntry("sounds/foo", ext)],
        falloff: 0,
        priority: 0,
      },
    },
    music: {
      act1: audioManifestEntry("music/act1", ext, { volume: 0.5 }),
    },
    drops: { "short sword": { sound: "drop.item", frame: 0 } },
    ambience: {
      environs: { act1: { delay: 0, song: "act1" } },
      areas: { "1": { rogue: "act1" } },
      acts: ["act1"],
    },
  };
  const json = JSON.parse(JSON.stringify(manifest, null, 2));
  assert.deepEqual(json.sounds["foo.cast"], {
    volume: 1,
    variants: [{ file: "sounds/foo.m4a" }],
    falloff: 0,
    priority: 0,
  });
  assert.deepEqual(json.music.act1, { file: "music/act1.m4a", volume: 0.5 });
  assert.deepEqual(Object.keys(json), ["sounds", "music", "drops", "ambience"]);
  // WAV fallback only changes the extension, same naming and entry shape.
  assert.deepEqual(audioManifestEntry("music/act1", "wav", { volume: 0.5 }), {
    file: "music/act1.wav",
    volume: 0.5,
  });
});

test("includeMusic=false filter removes audio.json music entries without mutating input", () => {
  const manifest = {
    sounds: { a: { volume: 1, variants: [{ file: "sounds/a.m4a" }] } },
    music: { act1: { file: "music/act1.m4a", volume: 0.5 } },
    drops: {},
    ambience: { environs: { act1: { delay: 0, song: "act1" } }, areas: {}, acts: ["act1"] },
  };
  assert.equal(filterAudioManifest(manifest, true), manifest);
  const filtered = filterAudioManifest(manifest, false);
  assert.deepEqual(filtered.music, {});
  assert.deepEqual(filtered.sounds, manifest.sounds);
  assert.equal("song" in filtered.ambience.environs.act1, false);
  assert.deepEqual(filtered.ambience.areas, {});
  // Input untouched.
  assert.deepEqual(manifest.music, { act1: { file: "music/act1.m4a", volume: 0.5 } });
  assert.equal(manifest.ambience.environs.act1.song, "act1");
});

test("headless fake AAC encoder: writeAudio returns m4a and writes .m4a bytes", async () => {
  const writes = [];
  const calls = [];
  const pcmData = pcm({ channels: 2, sampleRate: 44100 });
  const seam = createAudioSeam({
    aac: true,
    writeFile: (file, bytes) => writes.push([file, bytes]),
    encodeAac: async (options) => {
      calls.push(options);
      return new Uint8Array([1, 2, 3, 4]);
    },
    warn: () => assert.fail("unexpected warning"),
  });

  assert.equal(seam.writeAudio(pcmData, "/out/sounds/foo", "sound"), "m4a");
  assert.equal(seam.writeAudio(pcmData, "/out/music/act1", "music"), "m4a");
  // The extension returned by writeAudio is what audio.json paths use.
  assert.deepEqual(audioManifestEntry("sounds/foo", "m4a"), { file: "sounds/foo.m4a" });
  assert.deepEqual(audioManifestEntry("music/act1", "m4a", { volume: 1 }), {
    file: "music/act1.m4a",
    volume: 1,
  });
  // Encodes are async (desktop pushes jobs and awaits audioWritten), so the
  // extractor writes audio.json first with the returned extensions.
  assert.equal(writes.length, 0);
  assert.equal(seam.pendingCount(), 2);

  await seam.audioWritten();
  assert.equal(seam.pendingCount(), 0);
  assert.equal(calls.length, 2);
  assert.deepEqual(calls[0], {
    samples: pcmData.data,
    sampleRate: 44100,
    channels: 2,
    bitrate: 64000 * 2,
    bitsPerSample: 16,
  });
  assert.deepEqual(calls[1], {
    samples: pcmData.data,
    sampleRate: 44100,
    channels: 2,
    bitrate: 72000,
    bitsPerSample: 16,
  });
  assert.deepEqual(
    writes.map(([file]) => file),
    ["/out/sounds/foo.m4a", "/out/music/act1.m4a"],
  );
  assert.deepEqual(writes[0][1], new Uint8Array([1, 2, 3, 4]));
});

test("audio encoding runs a bounded number of jobs at once", async () => {
  const done = [];
  const releases = [];
  let active = 0;
  let maxActive = 0;
  const seam = createAudioSeam({
    aac: true,
    writeFile: (file) => done.push(file),
    encodeAac: async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => releases.push(resolve));
      active -= 1;
      return new Uint8Array([1]);
    },
    warn: () => assert.fail("unexpected warning"),
  });
  const wait = () => new Promise((resolve) => setTimeout(resolve, 0));
  for (let i = 0; i < 5; i++) seam.writeAudio(pcm(), `/out/sounds/s${i}`, "sound");
  assert.equal(seam.pendingCount(), 5);
  await wait();
  assert.equal(active, 2, "at most two encodes may be in flight");
  for (let i = 0; i < 5; i++) {
    assert.ok(releases.length > 0);
    releases.shift()();
    await wait();
  }
  await seam.audioWritten();
  assert.equal(maxActive, 2);
  assert.equal(seam.pendingCount(), 0);
  assert.deepEqual(
    done,
    ["/out/sounds/s0.m4a", "/out/sounds/s1.m4a", "/out/sounds/s2.m4a", "/out/sounds/s3.m4a", "/out/sounds/s4.m4a"],
  );
});

test("headless fake Opus encoder: writeAudio returns m4a and writes Opus MP4 bytes", async () => {
  const writes = [];
  const calls = [];
  const pcmData = pcm({ channels: 2, sampleRate: 44100 });
  const seam = createAudioSeam({
    format: "opus",
    writeFile: (file, bytes) => writes.push([file, bytes]),
    encodeAac: async () => {
      throw new Error("AAC encoder must not be called for Opus");
    },
    encodeOpus: async (options) => {
      calls.push(options);
      return new Uint8Array([5, 6, 7]);
    },
    warn: () => assert.fail("unexpected warning"),
  });

  assert.equal(seam.format, "opus");
  assert.equal(seam.aac, true);
  assert.equal(seam.writeAudio(pcmData, "/out/sounds/foo", "sound"), "m4a");
  assert.equal(seam.writeAudio(pcmData, "/out/music/act1", "music"), "m4a");
  await seam.audioWritten();
  assert.equal(calls.length, 2);
  assert.equal(calls[0].bitrate, 64000 * 2);
  assert.equal(calls[1].bitrate, 72000);
  assert.deepEqual(
    writes.map(([file]) => file),
    ["/out/sounds/foo.m4a", "/out/music/act1.m4a"],
  );
  assert.deepEqual(writes[0][1], new Uint8Array([5, 6, 7]));

  // The shipped seam's audioEncoder() treats Opus MP4 as compressed .m4a.
  const fakeSource = [
    "// tools/encode.ts",
    "var MUSIC_BITRATE = 72e3;",
    "// afconvert/ffmpeg spawn lives here",
    "// tools/extract-all.ts",
  ].join("\n");
  const seamed = applyAudioSeam(fakeSource);
  const run = new Function(
    "__audioSeam",
    `${seamed}\nreturn { audioEncoder };`,
  );
  assert.deepEqual(run(seam).audioEncoder(), { name: "m4a", ext: "m4a" });
});

test("headless fake AAC encoder failures warn and do not reject audioWritten", async () => {
  const warnings = [];
  const writes = [];
  const seam = createAudioSeam({
    aac: true,
    writeFile: (file, bytes) => writes.push([file, bytes]),
    encodeAac: async () => {
      throw new Error("boom");
    },
    warn: (message) => warnings.push(message),
  });
  assert.equal(seam.writeAudio(pcm(), "/out/sounds/bad", "sound"), "m4a");
  await seam.audioWritten();
  assert.equal(writes.length, 0);
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /\/out\/sounds\/bad\.m4a.*boom/);
});

test("WAV fallback path returns wav, writes desktop-identical WAV bytes and reports ~2.1 GB", async () => {
  const writes = [];
  let encodeCalls = 0;
  const input = pcm();
  const seam = createAudioSeam({
    aac: false,
    writeFile: (file, bytes) => writes.push([file, bytes]),
    encodeAac: async () => {
      encodeCalls++;
      return null;
    },
    warn: () => assert.fail("unexpected warning"),
  });

  assert.equal(seam.writeAudio(input, "/out/sounds/foo", "sound"), "wav");
  assert.deepEqual(audioManifestEntry("sounds/foo", "wav"), { file: "sounds/foo.wav" });
  assert.equal(encodeCalls, 0);
  await seam.audioWritten();
  assert.equal(writes.length, 1);
  assert.equal(writes[0][0], "/out/sounds/foo.wav");
  assert.deepEqual(writes[0][1], encodeWavFallback(input));
  assert.equal(dec.decode(writes[0][1].subarray(0, 4)), "RIFF");
  assert.equal(dec.decode(writes[0][1].subarray(8, 12)), "WAVE");
  assert.equal(writes[0][1].length, 44 + input.data.length);

  assert.match(AUDIO_WAV_SIZE_WARNING, /PCM WAV/);
  assert.match(AUDIO_WAV_SIZE_WARNING, /2\.1 GB/);
});

test("includeMusic=false skips music files and audio.json music entries", async () => {
  const writes = [];
  const seam = createAudioSeam({
    aac: true,
    includeMusic: false,
    writeFile: (file, bytes) => writes.push([file, bytes]),
    encodeAac: async () => new Uint8Array([9]),
    warn: () => {},
  });

  // The shipped extractAudio()/frontendAudio() wrap writeAudio in try/catch:
  // throwing skips the entry (manifest.music stays empty) and writes no file.
  assert.throws(() => seam.writeAudio(pcm(), "/out/music/act1", "music"), /includeMusic=false/);
  assert.equal(seam.writeAudio(pcm(), "/out/sounds/foo", "sound"), "m4a");
  await seam.audioWritten();
  assert.deepEqual(
    writes.map(([file]) => file),
    ["/out/sounds/foo.m4a"],
  );

  const wavWrites = [];
  const wavSeam = createAudioSeam({
    aac: false,
    includeMusic: false,
    writeFile: (file, bytes) => wavWrites.push([file, bytes]),
    warn: () => {},
  });
  assert.throws(() => wavSeam.writeAudio(pcm(), "/out/music/act1", "music"));
  await wavSeam.audioWritten();
  assert.equal(wavWrites.length, 0);
});

test("music writer filter skips music paths only when includeMusic is false", async () => {
  assert.equal(isMusicOutputPath("music"), true);
  assert.equal(isMusicOutputPath("music/act1.m4a"), true);
  assert.equal(isMusicOutputPath("/music/act1.m4a"), true);
  assert.equal(isMusicOutputPath("sounds/foo.m4a"), false);
  assert.equal(isMusicOutputPath("musical/foo.m4a"), false);

  function recordingWriter() {
    const calls = [];
    return {
      calls,
      gen: "g-1",
      async mkdir(path) {
        calls.push(["mkdir", path]);
      },
      async writeFile(path, bytes) {
        calls.push(["write", path, bytes.length]);
      },
    };
  }

  const base = recordingWriter();
  const passThrough = createMusicFilteredWriter(base, true);
  await passThrough.mkdir("music/act1");
  await passThrough.writeFile("music/act1.m4a", new Uint8Array([1]));
  assert.equal(base.calls.length, 2);

  const filteredBase = recordingWriter();
  const filtered = createMusicFilteredWriter(filteredBase, false);
  await filtered.mkdir("music/act1");
  await filtered.writeFile("music/act1.m4a", new Uint8Array([1]));
  await filtered.writeFile("sounds/foo.m4a", new Uint8Array([1, 2]));
  assert.equal(filtered.gen, "g-1");
  assert.deepEqual(filteredBase.calls, [["write", "sounds/foo.m4a", 2]]);
});

test("applyAudioSeam replaces the afconvert/ffmpeg block and delegates to the seam", async () => {
  const fakeSource = [
    "// tools/encode.ts",
    "var MUSIC_BITRATE = 72e3;",
    "// afconvert/ffmpeg spawn lives here",
    "// tools/extract-all.ts",
    "var afterSeam = 1;",
  ].join("\n");
  const seamed = applyAudioSeam(fakeSource);
  assert.equal(seamed.includes("afconvert"), false);
  assert.equal(seamed.includes("var MUSIC_BITRATE"), false);
  assert.match(seamed, /__audioSeam\.writeAudio/);
  assert.match(seamed, /__audioSeam\.audioWritten/);

  const writes = [];
  const seam = createAudioSeam({
    aac: true,
    writeFile: (file, bytes) => writes.push([file, bytes]),
    encodeAac: async () => new Uint8Array([7, 8]),
    warn: () => {},
  });
  const run = new Function(
    "__audioSeam",
    `${seamed}\nreturn { writeAudio, audioWritten, audioEncoder, serveEncodes, useEncoderThread, stopEncodes };`,
  );
  const api = run(seam);
  assert.equal(typeof api.serveEncodes, "function");
  assert.equal(typeof api.useEncoderThread, "function");
  assert.equal(typeof api.stopEncodes, "function");
  assert.deepEqual(api.audioEncoder(), { name: "m4a", ext: "m4a" });
  assert.equal(api.writeAudio(pcm(), "/out/sounds/foo", "sound"), "m4a");
  await api.audioWritten();
  assert.deepEqual(writes[0][0], "/out/sounds/foo.m4a");

  // No AAC -> audioEncoder() is null (done reports wav).
  const wavApi = run(
    createAudioSeam({
      aac: false,
      writeFile: () => {},
      warn: () => {},
    }),
  );
  assert.equal(wavApi.audioEncoder(), null);
  assert.equal(wavApi.writeAudio(pcm(), "/out/sounds/foo", "sound"), "wav");

  // Missing anchors fail loudly instead of silently spawning system encoders.
  assert.throws(() => applyAudioSeam("// tools/extract-all.ts\n"), /audio seam/);
  assert.throws(() => applyAudioSeam("// tools/encode.ts\nvar MUSIC_BITRATE = 1;\n"), /audio seam/);
});

test("generation output: uses provided gen, allocates via newGeneration otherwise, never writes active.json", async () => {
  const root = fakeDirHandle();
  const supplied = await resolveGeneration(root, "g-supplied");
  assert.equal(supplied, "g-supplied");
  assert.equal(root.dirs.has("d2/g-supplied"), false);

  const allocated = await resolveGeneration(root);
  assert.match(allocated, /^g-\d+$/);
  assert.equal(root.dirs.has(`d2/${allocated}`), true);
  assert.equal(root.files.has("d2/active.json"), false);
  await assert.rejects(() => resolveGeneration(root, 42), TypeError);

  // Output lands under d2/<gen>/ via the R2 writer; music is skipped when
  // includeMusic is false; active.json is never created.
  const gen = await resolveGeneration(root);
  const writer = createMusicFilteredWriter(createOpfsWriter(root, gen), false);
  await writer.writeFile("sounds/foo.m4a", new Uint8Array([1, 2, 3]));
  await writer.writeFile("music/act1.m4a", new Uint8Array([4, 5]));
  await writer.mkdir("music/act1");
  assert.equal(root.files.has(`d2/${gen}/sounds/foo.m4a`), true);
  assert.equal(root.files.has(`d2/${gen}/music/act1.m4a`), false);
  assert.equal(root.files.has("d2/active.json"), false);
});

test("direct File source serves install reads without SharedArrayBuffer", () => {
  const data = new TextEncoder().encode("hello world");
  const fakeFile = (bytes) => ({
    size: bytes.length,
    slice(start = 0, end = bytes.length) {
      const s = Math.max(0, Math.min(Number(start) || 0, bytes.length));
      const e = Math.max(s, Math.min(Number(end) || bytes.length, bytes.length));
      return { bytes: bytes.slice(s, e) };
    },
  });
  const previous = globalThis.FileReaderSync;
  globalThis.FileReaderSync = class {
    readAsArrayBuffer(blob) {
      return blob.bytes.buffer.slice(blob.bytes.byteOffset, blob.bytes.byteOffset + blob.bytes.byteLength);
    }
  };
  try {
    const source = createDirectFileSource([
      ["dir/a.txt", fakeFile(data)],
      ["top.bin", fakeFile(new Uint8Array([9, 8, 7]))],
    ]);
    assert.equal(source.exists("dir/a.txt"), true);
    assert.equal(source.exists("dir"), true);
    assert.equal(source.exists("missing"), false);
    assert.equal(dec.decode(source.read("dir/a.txt", 0, 5)), "hello");
    assert.equal(dec.decode(source.read("dir/a.txt", 6, 10)), "world");
    assert.equal(source.stat("top.bin").size, 3);
    assert.deepEqual(source.readdir(""), ["dir", "top.bin"]);
    assert.deepEqual(source.readdir("dir"), ["a.txt"]);
    assert.throws(() => source.read("missing", 0, 1), /ENOENT/);
    assert.throws(() => source.read("dir", 0, 1), /EISDIR/);

    const writer = { writeFile() {}, mkdir() {} };
    const { fs } = createSyncFs(undefined, writer, null, [["dir/a.txt", fakeFile(data)]]);
    assert.equal(dec.decode(fs.readFileSync("/in/dir/a.txt")), "hello world");
    assert.equal(fs.existsSync("/in/dir"), true);
    assert.equal(fs.existsSync("/in/none"), false);
    assert.deepEqual(fs.readdirSync("/in/dir"), ["a.txt"]);
    assert.equal(fs.statSync("/in/dir/a.txt").size, 11);
    const fd = fs.openSync("/in/dir/a.txt", "r");
    const buf = new Uint8Array(5);
    assert.equal(fs.readSync(fd, buf, 0, 5, 6), 5);
    assert.equal(dec.decode(buf), "world");
    fs.closeSync(fd);
    assert.throws(() => fs.openSync("/in/dir", "r"), /EISDIR/);
    assert.throws(() => fs.readFileSync("/in/dir"), /EISDIR/);
    assert.throws(() => fs.readFileSync("/in/missing.txt"), /ENOENT/);
  } finally {
    if (previous === undefined) delete globalThis.FileReaderSync;
    else globalThis.FileReaderSync = previous;
  }
});
