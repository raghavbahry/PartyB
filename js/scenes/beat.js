/** Something that happens now and then, in time: 0 to 1 through every `n` beats. */
export const byBeat = (beat, n) => (((beat / n) % 1) + 1) % 1;
