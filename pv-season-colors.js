// Illustrative monthly yields only; no household production history.
const PV_SEASON_PROFILE={months:[5,9,16,23,28,30,29,25,19,12,6,4].map(totalWh=>({totalWh}))};

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit'
});
const palette = ['#ff3030', '#ff8a1c', '#ffe600', '#62ff55', '#2d7dff', '#56eaec'];
const white = '#ffffff';
const stamp = (day) => Date.parse(`${day}T00:00:00Z`);
const key = (time) => new Date(time).toISOString().slice(0, 10);

export function pvDayKey(now = new Date()) {
  const parts = Object.fromEntries(dayFormat.formatToParts(now).map(p => [p.type, p.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function shiftPvDay(day, offset) {
  return key(stamp(day) + offset * 86400000);
}

export function pvReferenceWh(side, day) {
  const month = PV_SEASON_PROFILE.months[Number(day.slice(5, 7)) - 1];
  if (!month || !['east', 'west', 'total'].includes(side)) return NaN;
  // June anchors green at 30 kWh; the example profile supplies only the seasonal ratios.
  const totalWh = month.totalWh / PV_SEASON_PROFILE.months[5].totalWh * 30000;
  return side === 'total' ? totalWh : totalWh / 2;
}

export function pvColorForReference(valueWh, referenceWh) {
  if (!Number.isFinite(valueWh) || valueWh < 0 || !Number.isFinite(referenceWh) || referenceWh <= 0) return white;
  const position = Math.min(5, valueWh / referenceWh * 3);
  const index = Math.min(4, Math.floor(position));
  const fraction = position - index;
  return '#' + [1, 3, 5].map(p => {
    const a = parseInt(palette[index].slice(p, p + 2), 16);
    const b = parseInt(palette[index + 1].slice(p, p + 2), 16);
    return Math.round(a + (b - a) * fraction).toString(16).padStart(2, '0');
  }).join('');
}

export function seasonalPvColor(valueWh, side, day = pvDayKey()) {
  return pvColorForReference(valueWh, pvReferenceWh(side, day));
}
