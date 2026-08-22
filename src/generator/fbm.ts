export type FbmSettings = {
  octaves: number
  // amplitude of each octave relative to the one before
  persistence: number
  // frequency of each octave relative to the one before
  lacunarity: number
}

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
    // a weighted average, so it stays in the noise's range at any octave count
    return sum / totalAmplitude
  }
}
