// node:stream for the extraction's browser workers: StormJS defines a file stream on Readable, which the extractors
// never use (they read whole files), so a class to extend is all it needs.
export class Readable {
  constructor() {
    throw new Error('No streams in the browser’s extraction');
  }
}

export default { Readable };
