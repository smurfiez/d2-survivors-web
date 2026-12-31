// Compressed audio encoding for the browser port: WebCodecs AudioEncoder + the
// vendored MIT mp4-muxer (audio-only faststart .m4a), with the existing PCM
// .wav fallback path. The extractor picks the first codec the same runtime can
// both encode and decode: AAC-LC (mp4a.40.2), then Opus (also in MP4), then
// PCM .wav. Chromium/CEF cannot decode AAC, so it gets Opus instead of a
// multi-gigabyte WAV. No Node or native audio tools (afconvert/ffmpeg) are used.

import { ArrayBufferTarget, Muxer } from "./vendor/mp4-muxer.js";

export const MUSIC_BITRATE = 72000;
export const SOUND_BITRATE_PER_CHANNEL = 64000;

const AAC_CODEC = "mp4a.40.2";
const OPUS_CODEC = "opus";
const PROBE_SAMPLE_RATE = 44100;
const OPUS_SAMPLE_RATE = 48000;
const CHUNK_FRAMES = 4096;
const QUEUE_LIMIT = 8;

function isNotSupportedError(err) {
  return !!err && typeof err === "object" && err.name === "NotSupportedError";
}

function audioConfig({ codec, sampleRate, channels, bitrate }) {
  return {
    codec,
    sampleRate,
    numberOfChannels: channels,
    bitrate,
  };
}

async function probeAudioEncoder(codec, sampleRate) {
  const AudioEncoderCtor = globalThis.AudioEncoder;
  const AudioDataCtor = globalThis.AudioData;
  if (typeof AudioEncoderCtor !== "function" || typeof AudioDataCtor !== "function") return false;
  if (typeof AudioEncoderCtor.isConfigSupported !== "function") return false;

  const config = audioConfig({
    codec,
    sampleRate,
    channels: 1,
    bitrate: SOUND_BITRATE_PER_CHANNEL,
  });

  let encoder = null;
  let audioData = null;
  try {
    const support = await AudioEncoderCtor.isConfigSupported(config);
    if (!support || support.supported !== true) return false;

    let hasOutput = false;
    let encodeError = null;
    encoder = new AudioEncoderCtor({
      output(chunk) {
        if (chunk && typeof chunk.byteLength === "number" && chunk.byteLength > 0) hasOutput = true;
      },
      error(err) {
        encodeError ??= err;
      },
    });
    encoder.configure(config);

    audioData = new AudioDataCtor({
      format: "f32-planar",
      sampleRate,
      numberOfFrames: sampleRate,
      numberOfChannels: 1,
      timestamp: 0,
      data: new Float32Array(sampleRate),
    });
    encoder.encode(audioData);
    audioData.close?.();
    audioData = null;

    await encoder.flush();
    if (encodeError) return false;
    return hasOutput;
  } catch {
    return false;
  } finally {
    try {
      audioData?.close?.();
    } catch {}
    try {
      encoder?.close?.();
    } catch {}
  }
}

async function probeAudioDecoder(codec, sampleRate) {
  const AudioDecoderCtor = globalThis.AudioDecoder;
  if (typeof AudioDecoderCtor !== "function") return false;
  if (typeof AudioDecoderCtor.isConfigSupported !== "function") return false;

  const config = {
    codec,
    sampleRate,
    numberOfChannels: 2,
  };
  try {
    const support = await AudioDecoderCtor.isConfigSupported(config);
    return Boolean(support && support.supported === true);
  } catch {
    return false;
  }
}

/**
 * Test whether this runtime can encode AAC-LC to MP4 audio: isConfigSupported
 * for mp4a.40.2 mono 44.1 kHz @ 64 kbps AND a real one-second silent encode
 * that completes with at least one non-empty output chunk.
 */
export async function probeAacEncoder() {
  return await probeAudioEncoder(AAC_CODEC, PROBE_SAMPLE_RATE);
}

/**
 * Test whether this runtime can encode Opus to MP4 audio (same real-encode
 * probe at Opus's 48 kHz rate).
 */
export async function probeOpusEncoder() {
  return await probeAudioEncoder(OPUS_CODEC, OPUS_SAMPLE_RATE);
}

/**
 * Test whether this runtime can decode AAC-LC audio. An AAC encoder alone is
 * not enough: Chromium/CEF builds can expose WebCodecs AAC encoding while
 * their media pipeline has no AAC decoder, which leaves extracted .m4a files
 * silent on playback.
 */
export async function probeAacDecoder() {
  return await probeAudioDecoder(AAC_CODEC, PROBE_SAMPLE_RATE);
}

/**
 * Test whether this runtime can decode Opus audio (supported by Chromium/CEF
 * where AAC decoding is not).
 */
export async function probeOpusDecoder() {
  return await probeAudioDecoder(OPUS_CODEC, OPUS_SAMPLE_RATE);
}

/**
 * AAC-LC is only usable when the runtime can both encode it at extraction and
 * decode it for playback.
 */
export async function probeAacSupport() {
  if (!(await probeAacDecoder())) return false;
  return await probeAacEncoder();
}

/** Opus is usable when the runtime can both encode and decode it. */
export async function probeOpusSupport() {
  if (!(await probeOpusDecoder())) return false;
  return await probeOpusEncoder();
}

/**
 * Pick the compressed audio format for this runtime: "aac" (small, supported
 * by Apple/Safari and Chrome), "opus" (supported by Chromium/CEF), or "wav"
 * only when neither can be both encoded and played. The MP4 container keeps
 * the ".m4a" extension for both AAC and Opus.
 */
export async function probeAudioFormat() {
  if (await probeAacSupport()) return "aac";
  if (await probeOpusSupport()) return "opus";
  return "wav";
}

/**
 * Convert supported PCM input into planar Float32 samples (channel-major,
 * length = frames * channels).
 *
 * Accepted `samples`:
 *  - Float32Array: interleaved, or planar when `planar: true` (mono is both)
 *  - Int16Array: interleaved signed 16-bit PCM (scaled by 1/32768)
 *  - Uint8Array / ArrayBuffer: raw little-endian interleaved PCM bytes,
 *    `bitsPerSample` 8 (unsigned), 16, 24 or 32 (signed); defaults to 16
 */
function planarFromPcm(samples, channels, { planar = false, bitsPerSample = 16 } = {}) {
  if (samples == null) throw new TypeError("encodeAacM4a: samples is required");

  if (samples instanceof Float32Array) {
    if (samples.length === 0) throw new RangeError("encodeAacM4a: samples is empty");
    if (samples.length % channels !== 0) {
      throw new RangeError("encodeAacM4a: samples length must be a multiple of channels");
    }
    const frames = samples.length / channels;
    if (planar || channels === 1) return { planar: samples, frames };
    const out = new Float32Array(samples.length);
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < channels; c++) out[c * frames + i] = samples[i * channels + c];
    }
    return { planar: out, frames };
  }

  if (samples instanceof Int16Array) {
    if (samples.length === 0) throw new RangeError("encodeAacM4a: samples is empty");
    if (samples.length % channels !== 0) {
      throw new RangeError("encodeAacM4a: samples length must be a multiple of channels");
    }
    const frames = samples.length / channels;
    const out = new Float32Array(samples.length);
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < channels; c++) {
        out[c * frames + i] = samples[i * channels + c] / 32768;
      }
    }
    return { planar: out, frames };
  }

  if (samples instanceof ArrayBuffer || ArrayBuffer.isView(samples)) {
    const bytes =
      samples instanceof ArrayBuffer
        ? new Uint8Array(samples)
        : new Uint8Array(samples.buffer, samples.byteOffset, samples.byteLength);
    const bits = Number(bitsPerSample);
    if (bits !== 8 && bits !== 16 && bits !== 24 && bits !== 32) {
      throw new RangeError(`encodeAacM4a: unsupported bitsPerSample ${bitsPerSample}`);
    }
    const bytesPerSample = bits / 8;
    if (bytes.byteLength === 0) throw new RangeError("encodeAacM4a: samples is empty");
    if (bytes.byteLength % bytesPerSample !== 0) {
      throw new RangeError("encodeAacM4a: PCM byte length is not a whole number of samples");
    }
    const total = bytes.byteLength / bytesPerSample;
    if (total % channels !== 0) {
      throw new RangeError("encodeAacM4a: sample count must be a multiple of channels");
    }
    const frames = total / channels;
    const out = new Float32Array(total);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    for (let i = 0; i < frames; i++) {
      for (let c = 0; c < channels; c++) {
        const off = (i * channels + c) * bytesPerSample;
        let v;
        if (bits === 8) {
          v = (bytes[off] - 128) / 128;
        } else if (bits === 16) {
          v = view.getInt16(off, true) / 32768;
        } else if (bits === 24) {
          let n = bytes[off] | (bytes[off + 1] << 8) | (bytes[off + 2] << 16);
          if (n & 0x800000) n -= 0x1000000;
          v = n / 8388608;
        } else {
          v = view.getInt32(off, true) / 2147483648;
        }
        out[c * frames + i] = v;
      }
    }
    return { planar: out, frames };
  }

  throw new TypeError(
    "encodeAacM4a: samples must be Float32Array, Int16Array, Uint8Array, or ArrayBuffer",
  );
}

async function waitForQueue(encoder, hasError) {
  while (typeof encoder.encodeQueueSize === "number" && encoder.encodeQueueSize > QUEUE_LIMIT) {
    if (hasError()) return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

function resamplePlanar(planar, frames, channels, fromRate, toRate) {
  if (fromRate === toRate) return { planar, frames };
  const outFrames = Math.max(1, Math.round((frames * toRate) / fromRate));
  const out = new Float32Array(outFrames * channels);
  const step = fromRate / toRate;
  const last = frames - 1;
  for (let c = 0; c < channels; c++) {
    const srcBase = c * frames;
    const dstBase = c * outFrames;
    for (let i = 0; i < outFrames; i++) {
      const pos = i * step;
      const i0 = Math.min(last, Math.floor(pos));
      const i1 = Math.min(last, i0 + 1);
      const frac = pos - i0;
      out[dstBase + i] = planar[srcBase + i0] * (1 - frac) + planar[srcBase + i1] * frac;
    }
  }
  return { planar: out, frames: outFrames };
}

async function encodeMp4Audio(codec, options = {}) {
  const AudioEncoderCtor = globalThis.AudioEncoder;
  const AudioDataCtor = globalThis.AudioData;
  const ChunkCtor = globalThis.EncodedAudioChunk;
  if (
    typeof AudioEncoderCtor !== "function" ||
    typeof AudioDataCtor !== "function" ||
    typeof ChunkCtor !== "function"
  ) {
    return null;
  }

  const {
    samples,
    sampleRate = 44100,
    channels = 1,
    bitrate = SOUND_BITRATE_PER_CHANNEL * channels,
    planar = false,
    bitsPerSample = 16,
  } = options ?? {};

  if (!Number.isInteger(channels) || channels < 1 || channels > 8) {
    throw new RangeError(`encodeMp4Audio: invalid channels ${channels}`);
  }
  if (!Number.isFinite(sampleRate) || sampleRate <= 0) {
    throw new RangeError(`encodeMp4Audio: invalid sampleRate ${sampleRate}`);
  }
  const bitrateValue = Number(bitrate);
  if (!Number.isFinite(bitrateValue) || bitrateValue <= 0) {
    throw new RangeError(`encodeMp4Audio: invalid bitrate ${bitrate}`);
  }
  if (typeof AudioEncoderCtor.isConfigSupported !== "function") return null;

  // Opus always encodes at 48 kHz; resample PCM from the Diablo files
  // (22050/44100 Hz) before handing it to the encoder.
  const outputSampleRate = codec === OPUS_CODEC ? OPUS_SAMPLE_RATE : sampleRate;
  const config = audioConfig({
    codec,
    sampleRate: outputSampleRate,
    channels,
    bitrate: bitrateValue,
  });
  try {
    const support = await AudioEncoderCtor.isConfigSupported(config);
    if (!support || support.supported !== true) return null;
  } catch {
    return null;
  }

  const { planar: decodedPcm, frames: decodedFrames } = planarFromPcm(samples, channels, {
    planar,
    bitsPerSample,
  });
  const { planar: pcm, frames } =
    codec === OPUS_CODEC
      ? resamplePlanar(decodedPcm, decodedFrames, channels, sampleRate, OPUS_SAMPLE_RATE)
      : { planar: decodedPcm, frames: decodedFrames };

  const target = new ArrayBufferTarget();
  // mp4-muxer stamps Math.floor(Date.now() / 1e3) into mvhd/tkhd/mdhd.
  // Pin the clock for its synchronous constructor so m4a bytes (and the
  // generation manifestHash) are reproducible across runs and lanes.
  const previousNow = Date.now;
  Date.now = () => 0;
  let muxer;
  try {
    muxer = new Muxer({
      target,
      audio: {
        codec: codec === OPUS_CODEC ? "opus" : "aac",
        numberOfChannels: channels,
        sampleRate: outputSampleRate,
      },
      fastStart: "in-memory",
    });
  } finally {
    Date.now = previousNow;
  }

  let encoder = null;
  let encodeError = null;
  try {
    try {
      encoder = new AudioEncoderCtor({
        output(chunk, meta) {
          if (encodeError) return;
          try {
            muxer.addAudioChunk(chunk, meta);
          } catch (err) {
            encodeError ??= err;
          }
        },
        error(err) {
          encodeError ??= err;
        },
      });
      encoder.configure(config);
    } catch (err) {
      if (isNotSupportedError(err)) return null;
      throw err;
    }

    for (let offset = 0; offset < frames; offset += CHUNK_FRAMES) {
      if (encodeError) break;
      const count = Math.min(CHUNK_FRAMES, frames - offset);
      let audioData = null;
      try {
        // WebCodecs f32-planar AudioData is channel-major: copy each channel
        // plane for this chunk into a fresh buffer. Slicing the concatenated
        // planar PCM contiguously corrupts multi-channel chunks after the first.
        const chunkData = new Float32Array(count * channels);
        for (let c = 0; c < channels; c++) {
          const start = c * frames + offset;
          chunkData.set(pcm.subarray(start, start + count), c * count);
        }
        audioData = new AudioDataCtor({
          format: "f32-planar",
          sampleRate: outputSampleRate,
          numberOfFrames: count,
          numberOfChannels: channels,
          timestamp: Math.round((offset * 1_000_000) / outputSampleRate),
          data: chunkData,
        });
        encoder.encode(audioData);
      } catch (err) {
        if (isNotSupportedError(err)) return null;
        throw err;
      } finally {
        try {
          audioData?.close?.();
        } catch {}
      }
      await waitForQueue(encoder, () => encodeError !== null);
    }

    if (!encodeError) {
      try {
        await encoder.flush();
      } catch (err) {
        encodeError ??= err;
      }
    }
    if (encodeError) {
      if (isNotSupportedError(encodeError)) return null;
      throw encodeError;
    }

    muxer.finalize();
    return new Uint8Array(target.buffer);
  } finally {
    try {
      encoder?.close?.();
    } catch {}
  }
}

/**
 * Encode PCM to an audio-only faststart .m4a (AAC-LC, mp4a.40.2) using
 * WebCodecs AudioEncoder and the vendored mp4-muxer. Returns null when AAC
 * encoding is unsupported in this runtime (no AudioEncoder / config not
 * supported).
 *
 * @param {object} options
 * @param {Float32Array|Int16Array|Uint8Array|ArrayBuffer} options.samples PCM samples
 * @param {number} [options.sampleRate=44100]
 * @param {number} [options.channels=1]
 * @param {number} [options.bitrate] bits/s; defaults to 64000 * channels
 * @param {boolean} [options.planar=false] true when Float32Array `samples` is planar
 * @param {number} [options.bitsPerSample=16] for raw byte PCM (8/16/24/32)
 * @returns {Promise<Uint8Array|null>}
 */
export async function encodeAacM4a(options = {}) {
  return await encodeMp4Audio(AAC_CODEC, options);
}

/**
 * Encode PCM to an audio-only faststart .m4a (Opus, resampled to 48 kHz) using
 * WebCodecs AudioEncoder and the vendored mp4-muxer. Used where AAC cannot be
 * played back (Chromium/CEF). Returns null when Opus encoding is unsupported.
 */
export async function encodeOpusMp4(options = {}) {
  return await encodeMp4Audio(OPUS_CODEC, options);
}

/**
 * Existing PCM WAV fallback path (same RIFF/fmt/data layout as the extractor's
 * encodeWav in tools/wav.ts, unchanged): 44-byte header + PCM payload.
 *
 * @param {{ channels: number, sampleRate: number, bitsPerSample: number, data: Uint8Array }} pcm
 * @returns {Uint8Array}
 */
export function encodeWavFallback(pcm) {
  const { channels, sampleRate, bitsPerSample, data } = pcm;
  const out = new Uint8Array(44 + data.length);
  const view = new DataView(out.buffer);
  const blockAlign = (channels * bitsPerSample) / 8;
  out.set([..."RIFF"].map((c) => c.charCodeAt(0)), 0);
  view.setUint32(4, 36 + data.length, true);
  out.set([..."WAVEfmt "].map((c) => c.charCodeAt(0)), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);
  out.set([..."data"].map((c) => c.charCodeAt(0)), 36);
  view.setUint32(40, data.length, true);
  out.set(data, 44);
  return out;
}
