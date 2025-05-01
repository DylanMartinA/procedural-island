// srgb, each channel from 0 to 1. the generator hands these out as they are,
// so any renderer has to treat them as srgb to get the same island
export type Rgb = [red: number, green: number, blue: number]

function rgb(red: number, green: number, blue: number): Rgb {
  return [red / 255, green / 255, blue / 255]
}

// every color an island can get. kept soft and a little warm, nothing close to
// fully saturated
export const PALETTE = {
  // the top blends from low to high over the island's own height range
  grassLow: rgb(92, 146, 80),
  grassHigh: rgb(166, 202, 110),
  // steep ground on the top, a bit lighter than the underside so the rim
  // still reads against it
  dirt: rgb(170, 128, 86),
  earth: rgb(146, 108, 78),
}
