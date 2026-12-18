export function twilightWeatherWeight(weather) {
  const condition=weather?.condition;
  if(weather?.rain||['rainy','pouring','snowy','snowy-rainy','hail','lightning','lightning-rainy'].includes(condition))return .1;
  if(weather?.fog||condition==='fog')return .8;
  if(['sunny','clear-night'].includes(condition))return 1;
  if(condition==='partlycloudy')return .7;
  return .3;
}
