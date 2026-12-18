const HEIGHTS = [-10, -6, -4, 0, 2];
const LEVELS = [0, .2, .5, .8, 1];

// Visual exposure only; solar geometry and red twilight keep their real altitude.
export function garageDaylight(elevation) {
  if (!Number.isFinite(elevation) || elevation <= HEIGHTS[0]) return 0;
  for (let i = 1; i < HEIGHTS.length; i++) {
    if (elevation < HEIGHTS[i]) {
      const t = (elevation - HEIGHTS[i - 1]) / (HEIGHTS[i] - HEIGHTS[i - 1]);
      return LEVELS[i - 1] + (LEVELS[i] - LEVELS[i - 1]) * t * t * (3 - 2 * t);
    }
  }
  return 1;
}
