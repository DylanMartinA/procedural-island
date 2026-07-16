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
  // underside bands from the rim down, one per stratum, with the last one
  // saved for the stratum the tips hang from. light and dark alternate so
  // neighboring bands stay apart, and it greys out toward the tip
  strata: [
    rgb(124, 90, 66),
    rgb(174, 122, 82),
    rgb(196, 158, 112),
    rgb(150, 112, 86),
    rgb(176, 150, 122),
    rgb(118, 104, 96),
  ],
  // tree trunks, and their leaves anywhere between the two greens. the
  // leaves stay darker and bluer than the grass so a tree doesn't melt into
  // the ground behind it
  bark: rgb(112, 82, 60),
  leavesDark: rgb(54, 106, 72),
  leavesLight: rgb(92, 142, 84),
  // rocks on the top get a shade between these per face. lighter than the
  // underside's greys so they still read against the grass
  rockDark: rgb(128, 122, 116),
  rockLight: rgb(172, 166, 156),
  // a river's flat bed, and the faces rising from it to the ground either side
  riverbed: rgb(112, 104, 90),
  riverBank: rgb(142, 118, 80),
  // gulls. pale enough to pick out against the island, with darker wings so
  // the flap shows
  birdBody: rgb(236, 232, 222),
  birdWing: rgb(128, 132, 140),
}
