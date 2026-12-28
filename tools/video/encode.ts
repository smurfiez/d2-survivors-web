/**
 * Cuts the captured beats together with their soundtrack into an H.264/AAC MP4 (HOR-187), with ffmpeg: each cut is a
 * stretch of a beat's frames, joined hard or through a few frames of black, the soundtrack (mix.ts) under them. Sized
 * for X/Twitter (1920×1080, 60 fps, yuv420p, a capped bitrate) and optionally cropped for a feed (1080×1350, 1080×1080).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';

export interface Cut {
  beat: string;
  /** Frames of the beat, [from, to). */
  from: number;
  to: number;
  /** Frames fading in from black / out to black at its ends. */
  fadeIn?: number;
  fadeOut?: number;
  /** Its sound's level, and its music's within it (1: as the game has them). */
  volume?: number;
  music?: number;
  /** Its music is the last cut's track carrying on (from the title into the campfire), not its own. */
  musicContinues?: boolean;
  /** Seconds further into its music than the game had it, already faded in (a quiet opening skipped). */
  musicFrom?: number;
  /** Seconds over which its music fades out by its end (the rest of its sound plays on). */
  musicFadeOut?: number;
  /** A punch-in (zoom()): the frame enlarged round a point of it. */
  zoom?: Zoom;
}

/**
 * A punch-in (HOR-382): the 1920×1080 frame enlarged `scale` times round (x, y), its pixels, kept inside the frame.
 * Without `ramp` it's there from the cut's first frame (a hard punch-in, cropped and scaled up sharp); with it, it eases
 * in from the whole frame over `ramp` frames from `at` frames into the cut.
 */
export interface Zoom {
  x: number;
  y: number;
  scale: number;
  ramp?: number;
  at?: number;
}

/** The ffmpeg filters that make `zoom` of a 1920×1080 frame, at 1920×1080. */
function zoomFilter({ x, y, scale, ramp = 0, at = 0 }: Zoom) {
  const W = 1920;
  const H = 1080;
  if (!ramp) {
    const w = Math.round(W / scale / 2) * 2;
    const h = Math.round(H / scale / 2) * 2;
    const left = Math.max(0, Math.min(W - w, Math.round(x - w / 2)));
    const top = Math.max(0, Math.min(H - h, Math.round(y - h / 2)));
    // Square pixels whatever the scale: a crop not quite 16:9 (whole pixels) would otherwise carry its own SAR.
    return `crop=${w}:${h}:${left}:${top},scale=${W}:${H}:flags=lanczos,setsar=1`;
  }
  // Eased (smoothstep) from 1 to `scale`. zoompan places its window on whole pixels, so it works on the frame at twice
  // its size, where a whole pixel is half of one: the slow drift stays smooth.
  const u = `((on-${at})/${ramp})`;
  const z = `if(lt(on,${at}),1,if(gt(on,${at + ramp}),${scale},1+${scale - 1}*${u}*${u}*(3-2*${u})))`;
  const px = `max(0,min(iw-iw/zoom,${2 * x}-iw/zoom/2))`;
  const py = `max(0,min(ih-ih/zoom,${2 * y}-ih/zoom/2))`;
  return `scale=${2 * W}:${2 * H}:flags=lanczos,zoompan=z='${z}':x='${px}':y='${py}':d=1:s=${W}x${H}:fps=60,setsar=1`;
}

export interface Variant {
  file: string;
  /** ffmpeg filter that makes the frame from the 1920×1080 cut (a crop, a scale); none keeps it. */
  filter?: string;
  /** Video bitrate cap in Mbit/s (default 7): a longer cut needs less to stay under X's size limit. */
  maxrate?: number;
  /** x264's quality (default 18) and the audio's bitrate in kbit/s (default 192): a small preview takes less of both. */
  crf?: number;
  audioKbps?: number;
}

export async function encode(out: string, cuts: Cut[], variants: Variant[] = [{ file: 'd2-survivors-showcase.mp4' }]) {
  const inputs: string[] = [];
  const chains: string[] = [];
  cuts.forEach((cut, i) => {
    const frames = cut.to - cut.from;
    inputs.push('-framerate', '60', '-start_number', String(cut.from), '-i', join(out, cut.beat, '%06d.jpg'));
    const fades = [
      cut.fadeIn ? `fade=t=in:s=0:n=${cut.fadeIn}` : '',
      cut.fadeOut ? `fade=t=out:s=${frames - cut.fadeOut}:n=${cut.fadeOut}` : '',
    ].filter(Boolean);
    // Chrome's JPEGs are full-range BT.601; the video is limited-range BT.709, as players expect.
    const range = 'scale=in_range=pc:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709';
    const zoom = cut.zoom ? `${zoomFilter(cut.zoom)},` : '';
    chains.push(`[${i}:v]trim=end_frame=${frames},setpts=PTS-STARTPTS,${zoom}${range}${fades.length ? ',' + fades.join(',') : ''},format=yuv420p[v${i}]`);
  });
  const audio = cuts.length;
  // The soundtrack brought to about -14 LUFS, where the feeds play things, its peaks held under -1 dB.
  const { stderr } = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', join(out, 'soundtrack.wav'), '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' });
  const loudness = Number(/I:\s+(-?[\d.]+) LUFS/.exec(stderr.slice(stderr.lastIndexOf('Summary')))?.[1] ?? -14);
  const gain = (-14 - loudness).toFixed(1);
  console.error(`[encode] soundtrack at ${loudness} LUFS: ${gain} dB`);
  const joined = `${cuts.map((_, i) => `[v${i}]`).join('')}concat=n=${cuts.length}:v=1:a=0[cut]`;
  for (const variant of variants) {
    const graph = [...chains, joined, `[cut]${variant.filter ? variant.filter + ',' : ''}format=yuv420p[v]`].join(';');
    execFileSync(
      'nice',
      [
        '-n', '10', 'ffmpeg', '-y', '-v', 'error', '-stats',
        ...inputs,
        '-i', join(out, 'soundtrack.wav'),
        '-filter_complex', graph,
        '-map', '[v]', '-map', `${audio}:a`,
        '-c:v', 'libx264', '-preset', 'slow', '-crf', String(variant.crf ?? 18), '-maxrate', `${variant.maxrate ?? 7}M`, '-bufsize', `${2 * (variant.maxrate ?? 7)}M`, '-profile:v', 'high', '-level', '4.2',
        '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-r', '60', '-g', '120',
        '-af', `volume=${gain}dB,alimiter=limit=0.89:level=false`, '-c:a', 'aac', '-b:a', `${variant.audioKbps ?? 192}k`, '-ar', '48000',
        '-shortest', '-movflags', '+faststart',
        join(out, variant.file),
      ],
      { stdio: 'inherit' },
    );
  }
}
