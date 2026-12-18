export function twilightWeatherWeight(weather) {
  const condition=weather?.condition;
  if(weather?.rain||weather?.fog||['rainy','pouring','fog','snowy','snowy-rainy','hail','lightning','lightning-rainy'].includes(condition))return .1;
  if(['sunny','clear-night'].includes(condition))return 1;
  if(condition==='partlycloudy')return .7;
  return .3;
}
