"use strict";

// The alpha channel records extra light in units of five times reference
// white. Sample the finished picture for colour and occlusion.
class SkyHighlights {
  canvas = document.createElement("canvas");
  c = this.canvas.getContext("2d");

  begin(width, height, scale) {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    const c = this.c;
    c.resetTransform();
    c.clearRect(0, 0, width, height);
    c.setTransform(scale, 0, 0, scale, width / 2, height / 2);
    this.level = settings.hdr;
    return this;
  }

  spot(x, y, radius, gain, strength = 1) {
    if (gain <= 1 || strength <= 0) return;
    const c = this.c;
    c.globalAlpha = (gain - 1) / 5 * strength;
    c.fillStyle = "white";
    c.beginPath();
    c.arc(x, y, radius, 0, 2 * Math.PI);
    c.fill();
  }

  meteor(transform, size, length, opacity) {
    const c = this.c;
    c.save();
    c.setTransform(transform);
    c.globalAlpha = opacity * (this.level.meteors - 1) / 5;
    const tail = c.createLinearGradient(0, 0, length, 0);
    tail.addColorStop(0, "white");
    tail.addColorStop(1, "transparent");
    c.fillStyle = tail;
    c.beginPath();
    c.moveTo(-6 * size, 0);
    c.lineTo(6 * size, -size * 1.6);
    c.lineTo(length, 0);
    c.lineTo(6 * size, size * 1.6);
    c.fill();
    c.restore();
  }
}

const highlightShader = `
@group(0) @binding(0) var dial: texture_2d<f32>;
@group(0) @binding(1) var effects: texture_2d<f32>;
struct Dial {
  track: vec4f,
  marker: vec4f,
  levels: vec4f,
}
@group(0) @binding(2) var<uniform> dialInfo: Dial;

@vertex fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let points = array(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
  return vec4f(points[index], 0, 1);
}

@fragment fn highlight(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let track = dialInfo.track;
  let point = (p.xy - track.xy) / track.z;
  let rgb = textureLoad(dial, vec2i(p.xy), 0).rgb;
  let peak = max(rgb.r, max(rgb.g, rgb.b));
  let marker = dialInfo.marker;
  let levels = dialInfo.levels;
  let radius = length(point - marker.xy);
  let ring = 1. - smoothstep(3., 16., abs(length(point) - track.w));
  let warm = smoothstep(-.1, 0., rgb.r - rgb.b);
  let arc = mix(levels.y, levels.x, warm) * ring * smoothstep(.72, 1., peak);
  let rim = smoothstep(marker.z - 1., marker.z, radius);
  let disc = mix(levels.z, levels.w, rim) * smoothstep(.24, .9, peak);
  let local = mix(arc, disc, 1. - smoothstep(marker.z + 1., marker.z + 12., radius));
  let extra = textureLoad(effects, vec2i(p.xy), 0).a * 5.;
  let gain = 1. + max(extra, local * marker.w);
  if (gain <= 1. || peak <= .04) { return vec4f(0.); }
  let light = gain * select(rgb / 12.92, pow((rgb + .055) / 1.055, vec3f(2.4)), rgb > vec3f(.04045));
  let encoded = select(12.92 * light, 1.055 * pow(light, vec3f(1. / 2.4)) - .055, light > vec3f(.0031308));
  return vec4f(encoded, 1.);
}`;

function DialHighlights(source, invalidate) {
  const display = matchMedia("(dynamic-range: high)");
  let active, generation = 0;

  function stop() {
    generation++;
    if (active) settings.setHdrAvailable(false);
    active?.canvas.remove();
    active?.device.destroy();
    active = null;
  }

  async function setup() {
    stop();
    if (!display.matches) return;
    const id = generation;
    let device;
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter || id !== generation) return;
      device = await adapter.requestDevice();
      if (id !== generation) return;
      const canvas = document.createElement("canvas");
      canvas.id = "dialHighlights";
      const ctx = canvas.getContext("webgpu");
      ctx.configure({device, format: "rgba16float", alphaMode: "premultiplied",
        colorSpace: "srgb", toneMapping: {mode: "extended"}});
      if (ctx.getConfiguration?.()?.toneMapping?.mode !== "extended") return;
      const module = device.createShaderModule({code: highlightShader});
      const pipeline = await device.createRenderPipelineAsync({
        layout: "auto", vertex: {module, entryPoint: "vertex"},
        fragment: {module, entryPoint: "highlight", targets: [{format: "rgba16float"}]}
      });
      if (id !== generation) return;
      const track = device.createBuffer({size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
      active = {device, canvas, ctx, pipeline, track, effects: new SkyHighlights()};
      settings.setHdrAvailable(true);
      const fallback = () => { if (generation === id) stop(); };
      device.lost.then(fallback);
      device.addEventListener("uncapturederror", fallback);
      source.after(canvas);
      invalidate();
    } catch {
      // The original canvas remains visible if HDR setup fails.
      if (id === generation) stop();
    } finally {
      if (device && device !== active?.device) device.destroy();
    }
  }

  this.begin = scale => active?.effects.begin(source.width, source.height, scale);

  this.draw = (scale, sky) => {
    if (!active) return;
    const {canvas, device, ctx, pipeline, track, effects} = active;
    const {width, height} = source;
    if (!width || !height) return;
    try {
      if (!active.images || canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
        active.images?.forEach(image => image.destroy());
        active.images = [source, effects.canvas].map(() => device.createTexture({
          size: [width, height], format: "rgba8unorm",
          usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT
        }));
        active.group = device.createBindGroup({layout: pipeline.getBindGroupLayout(0), entries: [
          {binding: 0, resource: active.images[0].createView()},
          {binding: 1, resource: active.images[1].createView()},
          {binding: 2, resource: {buffer: track}}
        ]});
      }
      let picture = source;
      if (effects.background) {
        // In light animation mode the stars are on the separate sky canvas.
        picture = active.composite ??= document.createElement("canvas");
        if (picture.width !== width) picture.width = width;
        if (picture.height !== height) picture.height = height;
        const c = picture.getContext("2d");
        c.drawImage(effects.background, 0, 0, width, height);
        c.drawImage(source, 0, 0);
      }
      for (const [i, image] of [picture, effects.canvas].entries())
        device.queue.copyExternalImageToTexture({source: image},
          {texture: active.images[i], premultipliedAlpha: true}, [width, height]);
      const {sun, moon, blood, rim, eclipse} = effects.level;
      const {x, y, radius, kind, daylight} = effects.marker;
      const disc = kind === "blood" ? blood : kind === "eclipse" ? eclipse : moon + daylight * (sun - moon);
      device.queue.writeBuffer(track, 0, new Float32Array([
        width / 2, height / 2, scale, SKY_TRACK_RADIUS,
        x, y, radius, sky.marker ? 1 : 0,
        sun - 1, moon - 1, disc - 1, (kind === "blood" ? rim : disc) - 1
      ]));
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({colorAttachments: [{
        view: ctx.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store"
      }]});
      pass.setPipeline(pipeline);
      pass.setBindGroup(0, active.group);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
    } catch {
      stop();
    }
  };

  display.addEventListener("change", setup);
  setup();
}
