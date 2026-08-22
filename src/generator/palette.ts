// srgb, 0 to 1 per channel. renderers have to treat them as srgb
export type Rgb = [red: number, green: number, blue: number]

function rgb(red: number, green: number, blue: number): Rgb {
  return [red / 255, green / 255, blue / 255]
}

// soft and a little warm, nothing close to fully saturated
export const PALETTE = {
  // the top blends from low to high over the island's own height range
  grassLow: rgb(92, 146, 80),
  grassHigh: rgb(166, 202, 110),
  // a bit lighter than the underside so the rim reads against it
  dirt: rgb(170, 128, 86),
  // one per stratum from the rim down, the last saved for the tips' stratum
  strata: [
    rgb(124, 90, 66),
    rgb(174, 122, 82),
    rgb(196, 158, 112),
    rgb(150, 112, 86),
    rgb(176, 150, 122),
    rgb(118, 104, 96),
  ],
  // leaves stay darker and bluer than the grass so trees stand out from it
  bark: rgb(112, 82, 60),
  leavesDark: rgb(54, 106, 72),
  leavesLight: rgb(92, 142, 84),
  // a shade between these per face, lighter than the underside greys
  rockDark: rgb(128, 122, 116),
  rockLight: rgb(172, 166, 156),
  // a river's flat bed, and the faces rising from it to the ground either side
  riverbed: rgb(112, 104, 90),
  riverBank: rgb(142, 118, 80),
  // pale against the island, with darker wings so the flap shows
  birdBody: rgb(236, 232, 222),
  birdWing: rgb(128, 132, 140),
}
