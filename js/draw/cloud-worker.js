"use strict";

importScripts("../data/weather/scenes.js", "weather.js", "clouds.js");

const painter = new CloudPainter();
self.onmessage = ({data: {id, spec, index}}) => {
  const pixels = new Uint8ClampedArray(spec.width * spec.height * 4);
  painter.create(spec)({data: pixels}, 0, spec.height, index / 5);
  self.postMessage({id, pixels}, [pixels.buffer]);
};
