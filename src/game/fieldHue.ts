// The Cow tier's hue over the field (cowTier.ts, Game.paintHue) without undoing the world's merged batches (HOR-8153).
//
// The world layer draws its added art (missiles, flames, lit parts) in its normal neighbours' batches, writing no alpha
// (worldBatch.ts, HOR-711): the same colours on an opaque screen. Pixi's ColorMatrixFilter reads that alpha: it divides
// a pixel's colour by it and multiplies the matrix's result by it again, so added art lying over nothing (alpha 0) would
// come out black. So under the hue the layer drew as Pixi's own batcher does, cut at every switch between added and
// normal art: a Terror 14 Cow tier at 1920x1080 drew 169 batches a frame where the same field without the hue drew 19,
// and SwiftShader took 3.3 times as long over it (tools/perf/cow-stalls.ts). HOR-711's stalls on Windows' Direct3D 11
// are that draw count, so the farm stuttered where the acts no longer did.
//
// A hue turn needs no alpha. Its matrix (ColorMatrixFilter.hue) turns red, green and blue among themselves, with no
// offset, and leaves alpha as it is: it's linear, so turning a premultiplied colour is turning the colour and
// premultiplying after, as Pixi's shader does, for any alpha above 0. At alpha 0 it keeps added art's colour, which the
// field's draw onto the opaque screen then adds, as Pixi's add would have. So this filter's WebGL shader turns the
// colour as it comes, and the world batcher keeps its merged batches under it (worldBatch.ts readsAlpha). The field is
// opaque where the floor lies, where both shaders give the same pixel. WebGPU keeps Pixi's shader: there the layer draws
// as Pixi's batcher does anyway (worldBatch.ts is WebGL only).
import { ColorMatrixFilter, defaultFilterVert, GlProgram } from 'pixi.js';

/** The hue turn on the premultiplied colour, alpha kept: only right for a matrix with no offset or alpha terms (hue()). */
const FRAGMENT = /* glsl */ `
in vec2 vTextureCoord;

out vec4 finalColor;

uniform float uColorMatrix[20];
uniform float uAlpha;

uniform sampler2D uTexture;

void main()
{
    vec4 c = texture(uTexture, vTextureCoord);
    vec3 turned = vec3(
        uColorMatrix[0] * c.r + uColorMatrix[1] * c.g + uColorMatrix[2] * c.b,
        uColorMatrix[5] * c.r + uColorMatrix[6] * c.g + uColorMatrix[7] * c.b,
        uColorMatrix[10] * c.r + uColorMatrix[11] * c.g + uColorMatrix[12] * c.b
    );
    finalColor = vec4(mix(c.rgb, turned, uAlpha), c.a);
}
`;

/**
 * A ColorMatrixFilter for hue turns alone (`turn`), whose WebGL shader reads no alpha. `alphaBlind` tells the world
 * batcher so (worldBatch.ts). Its other matrices (brightness's offsets, an alpha row) would need the alpha: not for them.
 */
export class FieldHue extends ColorMatrixFilter {
  readonly alphaBlind = true;

  constructor() {
    super();
    this.glProgram = GlProgram.from({ vertex: defaultFilterVert, fragment: FRAGMENT, name: 'field-hue-filter' });
  }

  /** Turns the hue by `degrees` (ColorMatrixFilter.hue), from the field's own colours. */
  turn(degrees: number) {
    this.hue(degrees, false);
  }
}
