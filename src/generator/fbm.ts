export type FbmSettings = {
  octaves: number
  // amplitude of each octave relative to the one before
  persistence: number
  // frequency of each octave relative to the one before
  lacunarity: number
}

// layers the same noise at rising frequencies, each octave finer and fainter
// than the last
export function createFbm(
  noise: (x: number, y: number) => number,
  settings: FbmSettings,
) {
  return function fbm(x: number, y: number) {
    let sum = 0
    let totalAmplitude = 0
    let amplitude = 1
    let frequency = 1
    for (let octave = 0; octave < settings.octaves; octave++) {
      sum += amplitude * noise(x * frequency, y * frequency)
      totalAmplitude += amplitude
      amplitude *= settings.persistence
      frequency *= settings.lacunarity
    }
    // an average weighted by amplitude, so it stays inside the noise's own
    // range however many octaves get stacked
    return sum / totalAmplitude
  }
}
