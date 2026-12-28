import test from "node:test";
import assert from "node:assert/strict";
import {
  MUSIC_BITRATE,
  SOUND_BITRATE_PER_CHANNEL,
  probeAacEncoder,
  probeAacDecoder,
  probeAacSupport,
  probeOpusEncoder,
  probeOpusDecoder,
  probeOpusSupport,
  probeAudioFormat,
  encodeAacM4a,
  encodeOpusMp4,
  encodeWavFallback,
} from "../shim/audio-aac.js";

function topLevelBoxes(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const boxes = [];
  let offset = 0;
  while (offset + 8 <= bytes.byteLength) {
    let size = view.getUint32(offset, false);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    let header = 8;
    if (size === 1) {
      size = Number(view.getBigUint64(offset + 8, false));
      header = 16;
    } else if (size === 0) {
      size = bytes.byteLength - offset;
    }
    if (size < header) break;
    boxes.push({ type, offset, size, header });
    offset += size;
  }
  return boxes;
}

function ascii(bytes, start, length) {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

// Stubs WebCodecs globals (AudioEncoder/AudioData/EncodedAudioChunk) for Node.
// The stub encoder emits raw AAC-like chunks in 1024-frame pieces, with an
// AudioSpecificConfig description on its first output metadata.
function installWebCodecsStub(options = {}) {
  const previous = {
    AudioEncoder: globalThis.AudioEncoder,
    AudioData: globalThis.AudioData,
    EncodedAudioChunk: globalThis.EncodedAudioChunk,
  };
  const state = {
    supportCalls: [],
    encoderConfig: null,
    encoded: [],
    chunks: [],
    flushed: false,
    closed: false,
    supported: options.supported ?? true,
    emitOutput: options.emitOutput ?? true,
    failConfigure: options.failConfigure ?? null,
    failEncode: options.failEncode ?? null,
    failFlush: options.failFlush ?? null,
    failAudioData: options.failAudioData ?? null,
    created: 0,
  };

  class StubEncodedAudioChunk {
    constructor({ type = "key", timestamp, duration, data }) {
      this.type = type;
      this.timestamp = timestamp;
      this.duration = duration;
      this._data = data;
      this.byteLength = data.byteLength;
    }
    copyTo(dest) {
      dest.set(this._data);
    }
  }

  class StubAudioData {
    constructor(init) {
      if (state.failAudioData) throw state.failAudioData;
      this.format = init.format;
      this.sampleRate = init.sampleRate;
      this.numberOfFrames = init.numberOfFrames;
      this.numberOfChannels = init.numberOfChannels;
      this.timestamp = init.timestamp;
      this.data = new Float32Array(init.data);
      this.closed = false;
    }
    close() {
      this.closed = true;
    }
  }

  class StubAudioEncoder {
    static async isConfigSupported(config) {
      state.supportCalls.push({ ...config });
      return { supported: state.supported, config: { ...config } };
    }
    constructor(init) {
      state.created++;
      this.init = init;
      this.encodeQueueSize = 0;
    }
    configure(config) {
      if (state.failConfigure) throw state.failConfigure;
      this.config = { ...config };
      state.encoderConfig = { ...config };
    }
    encode(audioData) {
      if (state.failEncode) throw state.failEncode;
      state.encoded.push({
        format: audioData.format,
        sampleRate: audioData.sampleRate,
        numberOfFrames: audioData.numberOfFrames,
        numberOfChannels: audioData.numberOfChannels,
        timestamp: audioData.timestamp,
        data: Array.from(audioData.data),
      });
      if (!state.emitOutput) return;
      const total = audioData.numberOfFrames;
      const sampleRate = audioData.sampleRate;
      for (let offset = 0; offset < total; offset += 1024) {
        const frames = Math.min(1024, total - offset);
        const chunkBytes = new Uint8Array(Math.max(4, Math.round(frames / 8)));
        chunkBytes.fill(0x40 + (state.chunks.length % 16));
        chunkBytes[0] = 0x21;
        const timestamp = audioData.timestamp + Math.round((offset * 1e6) / sampleRate);
        const duration = Math.round((frames * 1e6) / sampleRate);
        const chunk = new StubEncodedAudioChunk({ type: "key", timestamp, duration, data: chunkBytes });
        const isOpus = this.config?.codec === "opus";
        const meta =
          state.chunks.length === 0
            ? {
                decoderConfig: isOpus
                  ? {
                      codec: "opus",
                      sampleRate,
                      numberOfChannels: audioData.numberOfChannels,
                      description: new Uint8Array([
                        0x4f, 0x70, 0x75, 0x73, 0x48, 0x65, 0x61, 0x64, 1, 1, 0, 0, 0x80, 0xbb, 0, 0,
                        0, 0, 0,
                      ]),
                    }
                  : {
                      codec: "mp4a.40.2",
                      sampleRate,
                      numberOfChannels: audioData.numberOfChannels,
                      description: new Uint8Array([0x12, audioData.numberOfChannels === 2 ? 0x10 : 0x08]),
                    },
              }
            : undefined;
        state.chunks.push({ timestamp, duration, bytes: chunkBytes });
        this.init.output(chunk, meta);
      }
    }
    async flush() {
      if (state.failFlush) throw state.failFlush;
      state.flushed = true;
    }
    close() {
      state.closed = true;
    }
  }

  globalThis.AudioEncoder = StubAudioEncoder;
  globalThis.AudioData = StubAudioData;
  globalThis.EncodedAudioChunk = StubEncodedAudioChunk;

  state.restore = () => {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  };
  return state;
}

test("bitrate constants match the extractor contract", () => {
  assert.equal(MUSIC_BITRATE, 72000);
  assert.equal(SOUND_BITRATE_PER_CHANNEL, 64000);
  assert.equal(SOUND_BITRATE_PER_CHANNEL * 2, 128000);
});

test("encodeWavFallback writes the unchanged PCM RIFF/WAVE header", () => {
  const data = new Uint8Array([0x01, 0x02, 0xfd, 0xff, 0x10, 0x20, 0x30, 0x40]);
  const wav = encodeWavFallback({ channels: 2, sampleRate: 44100, bitsPerSample: 16, data });
  assert.ok(wav instanceof Uint8Array);
  assert.equal(wav.length, 44 + data.length);
  const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  assert.equal(ascii(wav, 0, 4), "RIFF");
  assert.equal(view.getUint32(4, true), 36 + data.length);
  assert.equal(ascii(wav, 8, 8), "WAVEfmt ");
  assert.equal(view.getUint32(16, true), 16);
  assert.equal(view.getUint16(20, true), 1);
  assert.equal(view.getUint16(22, true), 2);
  assert.equal(view.getUint32(24, true), 44100);
  assert.equal(view.getUint32(28, true), 44100 * 4);
  assert.equal(view.getUint16(32, true), 4);
  assert.equal(view.getUint16(34, true), 16);
  assert.equal(ascii(wav, 36, 4), "data");
  assert.equal(view.getUint32(40, true), data.length);
  assert.deepEqual([...wav.subarray(44)], [...data]);

  const mono = encodeWavFallback({ channels: 1, sampleRate: 22050, bitsPerSample: 8, data: new Uint8Array([128]) });
  const monoView = new DataView(mono.buffer, mono.byteOffset, mono.byteLength);
  assert.equal(monoView.getUint16(20, true), 1);
  assert.equal(monoView.getUint16(22, true), 1);
  assert.equal(monoView.getUint32(24, true), 22050);
  assert.equal(monoView.getUint32(28, true), 22050);
  assert.equal(monoView.getUint16(32, true), 1);
  assert.equal(monoView.getUint16(34, true), 8);
  assert.equal(monoView.getUint32(40, true), 1);
  assert.equal(mono[44], 128);
});

test("probeAacEncoder returns false when AudioEncoder is undefined", async () => {
  const previous = {
    AudioEncoder: globalThis.AudioEncoder,
    AudioData: globalThis.AudioData,
  };
  try {
    delete globalThis.AudioEncoder;
    delete globalThis.AudioData;
    assert.equal(await probeAacEncoder(), false);
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete globalThis[key];
      else globalThis[key] = value;
    }
  }
});

test("probeAacEncoder checks isConfigSupported and a real 1-second silent encode", async () => {
  {
    const stub = installWebCodecsStub({ supported: false });
    try {
      assert.equal(await probeAacEncoder(), false);
      assert.equal(stub.created, 0);
      assert.deepEqual(stub.supportCalls, [
        { codec: "mp4a.40.2", sampleRate: 44100, numberOfChannels: 1, bitrate: 64000 },
      ]);
    } finally {
      stub.restore();
    }
  }
  {
    const stub = installWebCodecsStub({ emitOutput: false });
    try {
      assert.equal(await probeAacEncoder(), false);
      assert.equal(stub.created, 1);
      assert.equal(stub.flushed, true);
      assert.equal(stub.closed, true);
    } finally {
      stub.restore();
    }
  }
  {
    const stub = installWebCodecsStub();
    try {
      assert.equal(await probeAacEncoder(), true);
      assert.equal(stub.created, 1);
      assert.equal(stub.encoded.length, 1);
      assert.equal(stub.encoded[0].format, "f32-planar");
      assert.equal(stub.encoded[0].numberOfFrames, 44100);
      assert.equal(stub.encoded[0].numberOfChannels, 1);
      assert.equal(stub.encoded[0].sampleRate, 44100);
      assert.equal(stub.encoded[0].data.every((v) => v === 0), true);
      assert.deepEqual(stub.encoderConfig, {
        codec: "mp4a.40.2",
        sampleRate: 44100,
        numberOfChannels: 1,
        bitrate: 64000,
      });
      assert.equal(stub.flushed, true);
      assert.equal(stub.closed, true);
    } finally {
      stub.restore();
    }
  }
});

function installAudioDecoderStub(options = {}) {
  const previous = globalThis.AudioDecoder;
  const state = {
    supported: options.supported ?? true,
    throwOnCheck: options.throwOnCheck ?? null,
    supportCalls: [],
  };
  class StubAudioDecoder {
    static async isConfigSupported(config) {
      state.supportCalls.push({ ...config });
      if (state.throwOnCheck) throw state.throwOnCheck;
      const supported =
        typeof state.supported === "function" ? state.supported(config) : state.supported;
      return { supported: Boolean(supported), config: { ...config } };
    }
  }
  globalThis.AudioDecoder = StubAudioDecoder;
  state.restore = () => {
    if (previous === undefined) delete globalThis.AudioDecoder;
    else globalThis.AudioDecoder = previous;
  };
  return state;
}

test("probeAacDecoder returns false when AudioDecoder is undefined", async () => {
  const previous = globalThis.AudioDecoder;
  try {
    delete globalThis.AudioDecoder;
    assert.equal(await probeAacDecoder(), false);
  } finally {
    if (previous === undefined) delete globalThis.AudioDecoder;
    else globalThis.AudioDecoder = previous;
  }
});

test("probeAacDecoder checks isConfigSupported and handles errors", async () => {
  {
    const stub = installAudioDecoderStub({ supported: false });
    try {
      assert.equal(await probeAacDecoder(), false);
      assert.deepEqual(stub.supportCalls, [
        { codec: "mp4a.40.2", sampleRate: 44100, numberOfChannels: 2 },
      ]);
    } finally {
      stub.restore();
    }
  }
  {
    const stub = installAudioDecoderStub({ throwOnCheck: new Error("boom") });
    try {
      assert.equal(await probeAacDecoder(), false);
    } finally {
      stub.restore();
    }
  }
  {
    const stub = installAudioDecoderStub();
    try {
      assert.equal(await probeAacDecoder(), true);
    } finally {
      stub.restore();
    }
  }
});

test("probeAacSupport rejects AAC when the runtime can encode but not decode it", async () => {
  // Chromium/CEF: WebCodecs AAC encoding works, AAC playback does not. Writing
  // .m4a here leaves the extracted game silent.
  const encoder = installWebCodecsStub();
  const decoder = installAudioDecoderStub({ supported: false });
  try {
    assert.equal(await probeAacSupport(), false);
    assert.equal(encoder.created, 0);
  } finally {
    decoder.restore();
    encoder.restore();
  }
});

test("probeAacSupport requires both AAC decoding and AAC encoding", async () => {
  {
    const encoder = installWebCodecsStub({ supported: false });
    const decoder = installAudioDecoderStub();
    try {
      assert.equal(await probeAacSupport(), false);
    } finally {
      decoder.restore();
      encoder.restore();
    }
  }
  {
    const encoder = installWebCodecsStub();
    const decoder = installAudioDecoderStub();
    try {
      assert.equal(await probeAacSupport(), true);
    } finally {
      decoder.restore();
      encoder.restore();
    }
  }
});

test("probeOpusSupport checks 48 kHz Opus decode and encode", async () => {
  {
    const encoder = installWebCodecsStub();
    const decoder = installAudioDecoderStub({
      supported: (config) => config.codec === "opus",
    });
    try {
      assert.equal(await probeOpusDecoder(), true);
      assert.equal(await probeOpusSupport(), true);
      assert.equal(encoder.created, 1);
      assert.deepEqual(encoder.encoderConfig, {
        codec: "opus",
        sampleRate: 48000,
        numberOfChannels: 1,
        bitrate: 64000,
      });
      assert.equal(encoder.encoded[0].numberOfFrames, 48000);
      assert.ok(decoder.supportCalls.length >= 1);
      for (const call of decoder.supportCalls) {
        assert.deepEqual(call, { codec: "opus", sampleRate: 48000, numberOfChannels: 2 });
      }
    } finally {
      decoder.restore();
      encoder.restore();
    }
  }
  {
    const encoder = installWebCodecsStub();
    const decoder = installAudioDecoderStub({ supported: false });
    try {
      assert.equal(await probeOpusDecoder(), false);
      assert.equal(await probeOpusSupport(), false);
      assert.equal(encoder.created, 0);
    } finally {
      decoder.restore();
      encoder.restore();
    }
  }
});

test("probeAudioFormat prefers AAC, then Opus (CEF), then WAV", async () => {
  // Chromium/CEF: AAC encoder works but AAC decode does not; Opus does both.
  {
    const encoder = installWebCodecsStub();
    const decoder = installAudioDecoderStub({
      supported: (config) => config.codec === "opus",
    });
    try {
      assert.equal(await probeAudioFormat(), "opus");
      assert.equal(encoder.encoderConfig.codec, "opus");
    } finally {
      decoder.restore();
      encoder.restore();
    }
  }
  // Chrome/Safari-like: both codecs supported -> AAC (best compatibility).
  {
    const encoder = installWebCodecsStub();
    const decoder = installAudioDecoderStub({ supported: true });
    try {
      assert.equal(await probeAudioFormat(), "aac");
      assert.equal(encoder.encoderConfig.codec, "mp4a.40.2");
    } finally {
      decoder.restore();
      encoder.restore();
    }
  }
  // No usable decoder -> WAV only.
  {
    const encoder = installWebCodecsStub();
    const decoder = installAudioDecoderStub({ supported: false });
    try {
      assert.equal(await probeAudioFormat(), "wav");
      assert.equal(encoder.created, 0);
    } finally {
      decoder.restore();
      encoder.restore();
    }
  }
});

test("encodeOpusMp4 resamples to 48 kHz and muxes an Opus MP4 track", async () => {
  const stub = installWebCodecsStub();
  try {
    // 2205 frames at 22050 Hz = 100 ms -> 4800 frames at 48 kHz.
    const out = await encodeOpusMp4({
      samples: new Int16Array(2205),
      sampleRate: 22050,
      channels: 1,
      bitrate: 64000,
    });
    assert.ok(out instanceof Uint8Array);
    assert.deepEqual(stub.encoderConfig, {
      codec: "opus",
      sampleRate: 48000,
      numberOfChannels: 1,
      bitrate: 64000,
    });
    assert.equal(stub.encoded[0].sampleRate, 48000);
    assert.equal(
      stub.encoded.reduce((sum, chunk) => sum + chunk.numberOfFrames, 0),
      4800,
    );
    const ascii = Buffer.from(out).toString("latin1");
    assert.ok(ascii.includes("Opus"), "sample entry box");
    assert.ok(ascii.includes("dOps"), "Opus decoder config box");
  } finally {
    stub.restore();
  }
});

test("encodeAacM4a returns null when AudioEncoder is undefined", async () => {
  const previous = globalThis.AudioEncoder;
  try {
    delete globalThis.AudioEncoder;
    const out = await encodeAacM4a({
      samples: new Float32Array(4410),
      sampleRate: 44100,
      channels: 1,
      bitrate: 64000,
    });
    assert.equal(out, null);
  } finally {
    if (previous === undefined) delete globalThis.AudioEncoder;
    else globalThis.AudioEncoder = previous;
  }
});

test("encodeAacM4a returns null when the config is unsupported or configure throws NotSupportedError", async () => {
  {
    const stub = installWebCodecsStub({ supported: false });
    try {
      const out = await encodeAacM4a({
        samples: new Float32Array(4410),
        sampleRate: 44100,
        channels: 1,
        bitrate: 64000,
      });
      assert.equal(out, null);
      assert.equal(stub.created, 0);
    } finally {
      stub.restore();
    }
  }
  {
    const err = new Error("no aac");
    err.name = "NotSupportedError";
    const stub = installWebCodecsStub({ failConfigure: err });
    try {
      const out = await encodeAacM4a({
        samples: new Float32Array(4410),
        sampleRate: 44100,
        channels: 1,
        bitrate: 64000,
      });
      assert.equal(out, null);
      assert.equal(stub.closed, true);
    } finally {
      stub.restore();
    }
  }
});

test("encodeAacM4a returns null when AudioData construction throws NotSupportedError", async () => {
  const err = new Error("unsupported AudioData format");
  err.name = "NotSupportedError";
  const stub = installWebCodecsStub({ failAudioData: err });
  try {
    const out = await encodeAacM4a({
      samples: new Float32Array(100),
      sampleRate: 44100,
      channels: 1,
      bitrate: 64000,
    });
    assert.equal(out, null);
    assert.equal(stub.created, 1);
    assert.equal(stub.encoded.length, 0);
    assert.equal(stub.closed, true);
  } finally {
    stub.restore();
  }
});

test("encodeAacM4a muxes an audio-only faststart m4a with ftyp then moov", async () => {
  const stub = installWebCodecsStub();
  try {
    const samples = new Float32Array(1500);
    for (let i = 0; i < samples.length; i++) samples[i] = (i - 750) / 750;
    const out = await encodeAacM4a({ samples, sampleRate: 44100, channels: 1, bitrate: 64000 });
    assert.ok(out instanceof Uint8Array);
    assert.ok(out.length > 100);

    const boxes = topLevelBoxes(out);
    const types = boxes.map((b) => b.type);
    assert.deepEqual(types.slice(0, 3), ["ftyp", "moov", "mdat"]);
    assert.equal(ascii(out, 4, 4), "ftyp");
    assert.equal(boxes[0].offset, 0);
    assert.equal(boxes[1].offset, boxes[0].size);
    assert.equal(boxes[1].offset + boxes[1].size, boxes[2].offset);
    assert.equal(boxes[2].offset + boxes[2].size, out.length);
    const outBuffer = Buffer.from(out.buffer, out.byteOffset, out.byteLength);
    assert.ok(outBuffer.includes("mp4a"), "m4a should carry the mp4a sample entry");
    assert.ok(outBuffer.includes("esds"), "m4a should carry the esds decoder config");
    assert.ok(boxes.reduce((sum, b) => sum + b.size, 0) === out.length);

    const mdat = boxes[2];
    const payload = out.subarray(mdat.offset + mdat.header, mdat.offset + mdat.size);
    assert.equal(payload[0], 0x21);
    assert.deepEqual([...payload.subarray(0, 4)], [...stub.chunks[0].bytes.subarray(0, 4)]);

    assert.deepEqual(stub.encoderConfig, {
      codec: "mp4a.40.2",
      sampleRate: 44100,
      numberOfChannels: 1,
      bitrate: 64000,
    });
    assert.equal(stub.encoded.length, 1);
    assert.equal(stub.encoded[0].format, "f32-planar");
    assert.equal(stub.encoded[0].numberOfFrames, 1500);
    assert.equal(stub.encoded[0].numberOfChannels, 1);
    assert.equal(stub.encoded[0].timestamp, 0);
    for (let i = 0; i < samples.length; i++) {
      assert.ok(Math.abs(stub.encoded[0].data[i] - samples[i]) < 1e-6);
    }
    assert.equal(stub.flushed, true);
    assert.equal(stub.closed, true);
  } finally {
    stub.restore();
  }
});

test("encodeAacM4a feeds PCM in timestamped chunks without losing samples", async () => {
  const stub = installWebCodecsStub();
  try {
    const frames = 10000;
    const samples = new Float32Array(frames);
    for (let i = 0; i < frames; i++) samples[i] = (i % 100) / 100;
    const out = await encodeAacM4a({ samples, sampleRate: 48000, channels: 1, bitrate: 72000 });
    assert.ok(out instanceof Uint8Array);
    assert.equal(stub.encoded.length, 3);
    assert.deepEqual(
      stub.encoded.map((c) => c.numberOfFrames),
      [4096, 4096, 1808],
    );
    assert.deepEqual(
      stub.encoded.map((c) => c.timestamp),
      [0, Math.round((4096 * 1e6) / 48000), Math.round((8192 * 1e6) / 48000)],
    );
    const fed = stub.encoded.flatMap((c) => c.data);
    assert.equal(fed.length, frames);
    for (let i = 0; i < frames; i++) assert.ok(Math.abs(fed[i] - samples[i]) < 1e-6);
    assert.ok(stub.chunks.length > 3);
    const boxes = topLevelBoxes(out).map((b) => b.type);
    assert.deepEqual(boxes.slice(0, 3), ["ftyp", "moov", "mdat"]);
    assert.deepEqual(stub.encoderConfig, {
      codec: "mp4a.40.2",
      sampleRate: 48000,
      numberOfChannels: 1,
      bitrate: 72000,
    });
  } finally {
    stub.restore();
  }
});

test("encodeAacM4a accepts interleaved stereo Int16/raw PCM and planar Float32", async () => {
  {
    const stub = installWebCodecsStub();
    try {
      const left = [0.5, -0.5, 0.25];
      const right = [-0.25, 0.75, -1];
      const interleaved = new Int16Array(6);
      for (let i = 0; i < 3; i++) {
        interleaved[i * 2] = Math.round(left[i] * 32767);
        interleaved[i * 2 + 1] = Math.round(right[i] * 32767);
      }
      const out = await encodeAacM4a({ samples: interleaved, sampleRate: 44100, channels: 2 });
      assert.ok(out instanceof Uint8Array);
      assert.equal(stub.encoderConfig.numberOfChannels, 2);
      assert.equal(stub.encoderConfig.bitrate, 128000);
      assert.equal(stub.encoded.length, 1);
      assert.equal(stub.encoded[0].format, "f32-planar");
      const got = stub.encoded[0].data;
      assert.equal(got.length, 6);
      for (let i = 0; i < 3; i++) {
        assert.ok(Math.abs(got[i] - left[i]) < 1e-3);
        assert.ok(Math.abs(got[3 + i] - right[i]) < 1e-3);
      }
      const boxes = topLevelBoxes(out).map((b) => b.type);
      assert.deepEqual(boxes.slice(0, 3), ["ftyp", "moov", "mdat"]);
    } finally {
      stub.restore();
    }
  }
  {
    const stub = installWebCodecsStub();
    try {
      const left = [0.5, -0.5, 0.25];
      const right = [-0.25, 0.75, -1];
      const raw = new Uint8Array(3 * 2 * 2);
      const view = new DataView(raw.buffer);
      for (let i = 0; i < 3; i++) {
        view.setInt16((i * 2) * 2, Math.round(left[i] * 32767), true);
        view.setInt16((i * 2 + 1) * 2, Math.round(right[i] * 32767), true);
      }
      const out = await encodeAacM4a({
        samples: raw,
        bitsPerSample: 16,
        sampleRate: 44100,
        channels: 2,
        bitrate: 128000,
      });
      assert.ok(out instanceof Uint8Array);
      const got = stub.encoded[0].data;
      for (let i = 0; i < 3; i++) {
        assert.ok(Math.abs(got[i] - left[i]) < 1e-3);
        assert.ok(Math.abs(got[3 + i] - right[i]) < 1e-3);
      }
    } finally {
      stub.restore();
    }
  }
  {
    const stub = installWebCodecsStub();
    try {
      const interleaved = new Float32Array([1, -1, 0.5, -0.5]);
      const out = await encodeAacM4a({ samples: interleaved, sampleRate: 44100, channels: 2, bitrate: 128000 });
      assert.ok(out instanceof Uint8Array);
      assert.deepEqual(stub.encoded[0].data, [1, 0.5, -1, -0.5]);

      const planar = new Float32Array([1, 0.5, -1, -0.5]);
      const out2 = await encodeAacM4a({
        samples: planar,
        planar: true,
        sampleRate: 44100,
        channels: 2,
        bitrate: 128000,
      });
      assert.ok(out2 instanceof Uint8Array);
      assert.deepEqual(stub.encoded[1].data, [1, 0.5, -1, -0.5]);
    } finally {
      stub.restore();
    }
  }
});

test("encodeAacM4a keeps stereo channel planes aligned across multiple chunks", async () => {
  const stub = installWebCodecsStub();
  try {
    const frames = 5000;
    const channels = 2;
    const pcm = new Float32Array(frames * channels);
    for (let i = 0; i < frames; i++) {
      pcm[i] = i; // left plane
      pcm[frames + i] = 10000 + i; // right plane
    }
    const out = await encodeAacM4a({
      samples: pcm,
      planar: true,
      sampleRate: 44100,
      channels,
      bitrate: 128000,
    });
    assert.ok(out instanceof Uint8Array);
    assert.equal(stub.encoded.length, 2);
    assert.deepEqual(stub.encoded.map((c) => c.numberOfFrames), [4096, 904]);
    assert.deepEqual(
      stub.encoded.map((c) => c.timestamp),
      [0, Math.round((4096 * 1e6) / 44100)],
    );
    for (const chunk of stub.encoded) {
      assert.equal(chunk.numberOfChannels, channels);
      assert.equal(chunk.data.length, chunk.numberOfFrames * channels);
    }
    const first = stub.encoded[0];
    assert.equal(first.data[0], 0);
    assert.equal(first.data[4095], 4095);
    assert.equal(first.data[4096], 10000);
    assert.equal(first.data[8191], 14095);
    const second = stub.encoded[1];
    assert.equal(second.data[0], 4096);
    assert.equal(second.data[903], 4999);
    assert.equal(second.data[904], 14096);
    assert.equal(second.data[1807], 14999);
  } finally {
    stub.restore();
  }
});

test("encodeAacM4a propagates encoder errors and closes the encoder", async () => {
  {
    const stub = installWebCodecsStub({ failEncode: new Error("encoder exploded") });
    try {
      await assert.rejects(
        encodeAacM4a({ samples: new Float32Array(100), sampleRate: 44100, channels: 1, bitrate: 64000 }),
        /encoder exploded/,
      );
      assert.equal(stub.closed, true);
    } finally {
      stub.restore();
    }
  }
  {
    const err = new Error("unsupported during encode");
    err.name = "NotSupportedError";
    const stub = installWebCodecsStub({ failEncode: err });
    try {
      const out = await encodeAacM4a({
        samples: new Float32Array(100),
        sampleRate: 44100,
        channels: 1,
        bitrate: 64000,
      });
      assert.equal(out, null);
      assert.equal(stub.closed, true);
    } finally {
      stub.restore();
    }
  }
});

test("encodeAacM4a validates PCM inputs with AudioEncoder present", async () => {
  const stub = installWebCodecsStub();
  try {
    await assert.rejects(
      encodeAacM4a({ samples: new Float32Array(3), sampleRate: 44100, channels: 2, bitrate: 64000 }),
      /multiple of channels/,
    );
    await assert.rejects(
      encodeAacM4a({ samples: new Float32Array(0), sampleRate: 44100, channels: 1, bitrate: 64000 }),
      /samples is empty/,
    );
    await assert.rejects(
      encodeAacM4a({ samples: new Float32Array(10), sampleRate: 44100, channels: 0, bitrate: 64000 }),
      /invalid channels/,
    );
    await assert.rejects(
      encodeAacM4a({ samples: new Float32Array(10), sampleRate: -1, channels: 1, bitrate: 64000 }),
      /invalid sampleRate/,
    );
  } finally {
    stub.restore();
  }
});

test("encodeAacM4a output is deterministic across wall-clock time", async () => {
  const samples = new Float32Array(4410);
  const realNow = Date.now;
  let first;
  let second;
  try {
    Date.now = () => 1_700_000_000_000;
    const stubA = installWebCodecsStub();
    try {
      first = await encodeAacM4a({ samples, sampleRate: 44100, channels: 1, bitrate: 64000 });
    } finally {
      stubA.restore();
    }
    Date.now = () => 1_800_000_000_000;
    const stubB = installWebCodecsStub();
    try {
      second = await encodeAacM4a({ samples, sampleRate: 44100, channels: 1, bitrate: 64000 });
    } finally {
      stubB.restore();
    }
  } finally {
    Date.now = realNow;
  }
  assert.ok(first instanceof Uint8Array);
  assert.ok(second instanceof Uint8Array);
  assert.deepEqual([...first], [...second]);
});
