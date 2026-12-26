"use strict";

// Signed minutes from the nearest sunrise or sunset. Derive the fade from
// the clock so dragging, jumping and reverse playback agree at each minute.
function hdrDaylight(distance) {
  return {
    day: skyEase((distance + 42) / 84),
    uv: skyEase(distance / 90)
  };
}

// The alpha channel records extra light in units of five times reference
// white. Sample the finished picture for colour and occlusion.
class SkyHighlights {
  canvas = document.createElement("canvas");
  c = this.canvas.getContext("2d");

  begin(width, height, scale, levels = settings.hdr) {
    if (this.canvas.width !== width) this.canvas.width = width;
    if (this.canvas.height !== height) this.canvas.height = height;
    const c = this.c;
    c.resetTransform();
    c.clearRect(0, 0, width, height);
    c.setTransform(scale, 0, 0, scale, width / 2, height / 2);
    this.level = levels;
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
  sunlight: vec4f, // sunrise or sunset position, daylight, twilight
  atmosphere: vec4f, // UV, cloud intensity, twilight colour, cloud scale
  gains: vec4f, // sun glow, UV glow, reflected sunlight, reserved
  cloudFrame: vec4f, // offset and dimensions in dial coordinates
}
@group(0) @binding(2) var<uniform> dialInfo: Dial;
@group(0) @binding(3) var linearFilter: sampler;
@group(0) @binding(4) var sky: texture_2d<f32>;
@group(0) @binding(5) var clouds: texture_2d<f32>;

// Match the broad gradients in DrawSky. Calculate in floating point so
// the HDR falloff does not amplify steps in an 8-bit brightness mask.
fn halo(delta: vec2f, radius: f32) -> f32 {
  return exp(-7. * dot(delta, delta) / (radius * radius));
}

fn skyGain(point: vec2f, sun: vec2f) -> f32 {
  let light = dialInfo.sunlight;
  let air = dialInfo.atmosphere;
  if (light.z + light.w + air.x + air.y == 0.) { return 0.; }
  let day = light.z * (.64 * halo(point - sun, 365.) + .86 * halo(point - sun, 168.));
  let twilight = light.w * (.72 * halo(point - light.xy, 405.) + .78 * halo(point - light.xy, 206.));
  let uv = air.x * (.32 * halo(point - sun * 1.43, 188.) +
    .32 * halo(point - sun * 1.33, 129.) + .44 * halo(point - sun * 1.17, 81.));
  let frame = dialInfo.cloudFrame;
  let cloud = textureSampleLevel(clouds, linearFilter, .5 + (point - frame.xy) / frame.zw, 0.);
  let r = length(point - sun * air.w) / ((345. + 300. * air.z) * air.w);
  // Low sunlight reaches farther across the clouds at dawn and dusk.
  let spread = mix(1. - smoothstep(.05, .8, r), 1. - smoothstep(.44, 1., r), air.z);
  let lit = air.y * spread * cloud.r;
  let gains = dialInfo.gains;
  let clear = max(gains.x * min(1., day + twilight), gains.y * min(1., uv));
  return max(gains.z * lit, clear * (1. - cloud.a));
}

@vertex fn vertex(@builtin(vertex_index) index: u32) -> @builtin(position) vec4f {
  let points = array(vec2f(-1,-1), vec2f(3,-1), vec2f(-1,3));
  return vec4f(points[index], 0, 1);
}

@fragment fn highlight(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let track = dialInfo.track;
  let point = (p.xy - track.xy) / track.z;
  // Composite the current cloud frame under the transparent dial. Keep
  // normal white and highlights on the same display surface.
  let front = textureLoad(dial, vec2i(p.xy), 0);
  let background = textureSampleLevel(sky, linearFilter, p.xy / vec2f(textureDimensions(dial)), 0.);
  let rgb = front.rgb + background.rgb * (1. - front.a);
  let peak = max(rgb.r, max(rgb.g, rgb.b));
  let marker = dialInfo.marker;
  let levels = dialInfo.levels;
  let radius = length(point - marker.xy);
  // Keep a narrow luminous core and let the halo decay continuously.
  // A flat band amplifies the steps in the 8-bit sky gradient.
  let d = (length(point) - track.w) * min(track.z, 1.);
  let ring = .62 * exp(-.24 * d * d) + .38 * exp(-.014 * d * d);
  let warm = smoothstep(-.16, .025, rgb.r - rgb.b);
  let arc = mix(levels.y, levels.x, warm) * ring * smoothstep(.55, 1., peak);
  let rim = smoothstep(marker.z - 1., marker.z, radius);
  let disc = mix(levels.z, levels.w, rim) * smoothstep(.24, .9, peak);
  let edge = max(0., radius - marker.z * .65);
  let local = mix(arc, disc, exp(-.016 * edge * edge));
  // Four bilinear taps give a 3x3 tent filter. Keep some of the centre
  // sample so a star smaller than one pixel still has a bright core.
  let texel = 1. / vec2f(textureDimensions(effects));
  let blur = .25 * (
    textureSampleLevel(effects, linearFilter, (p.xy + vec2f(-.5, -.5)) * texel, 0.).a +
    textureSampleLevel(effects, linearFilter, (p.xy + vec2f( .5, -.5)) * texel, 0.).a +
    textureSampleLevel(effects, linearFilter, (p.xy + vec2f(-.5,  .5)) * texel, 0.).a +
    textureSampleLevel(effects, linearFilter, (p.xy + vec2f( .5,  .5)) * texel, 0.).a);
  let extra = mix(blur, textureLoad(effects, vec2i(p.xy), 0).a, .35) * 5.;
  // Keep the disc and arc independently adjustable inside the wider glow.
  let outside = smoothstep(marker.z, marker.z + 10., radius);
  let broad = skyGain(point, marker.xy) * outside * (1. - ring * marker.w);
  // The star mask was drawn before the opaque disc. Occlude it here too,
  // after filtering, so even a bright star cannot shine through a crescent.
  let visible = mix(1., smoothstep(marker.z, marker.z + 1. / track.z, radius), marker.w);
  let boost = max(max(extra * visible, local * marker.w), broad);
  if (boost < .0001) { return vec4f(rgb, 1.); }
  let gain = 1. + boost;
  let light = gain * select(rgb / 12.92, pow((rgb + .055) / 1.055, vec3f(2.4)), rgb > vec3f(.04045));
  let encoded = select(12.92 * light, 1.055 * pow(light, vec3f(1. / 2.4)) - .055, light > vec3f(.0031308));
  return vec4f(encoded, 1.);
}`;

function DialHighlights(source, invalidate) {
  const display = matchMedia("(dynamic-range: high)");
  let active, generation = 0;

  function stop() {
    generation++;
    if (active) {
      active.toggle.hidden = true;
      active.toggle.onclick = null;
      settings.setHdrAvailable(false);
    }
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
      ctx.configure({device, format: "rgba16float", alphaMode: "opaque",
        colorSpace: "srgb", toneMapping: {mode: "extended"}});
      if (ctx.getConfiguration?.()?.toneMapping?.mode !== "extended") return;
      const module = device.createShaderModule({code: highlightShader});
      const pipeline = await device.createRenderPipelineAsync({
        layout: "auto", vertex: {module, entryPoint: "vertex"},
        fragment: {module, entryPoint: "highlight", targets: [{format: "rgba16float"}]}
      });
      if (id !== generation) return;
      const track = device.createBuffer({size: 112, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST});
      const filter = device.createSampler({minFilter: "linear", magFilter: "linear"});
      const toggle = document.getElementById("hdrToggle");
      active = {device, canvas, ctx, pipeline, track, filter, toggle, effects: new SkyHighlights()};
      settings.setHdrAvailable(true);
      toggle.onclick = () => {
        settings.hdrPreview = !active.enabled;
        invalidate();
      };
      toggle.hidden = false;
      const fallback = () => { if (generation === id) stop(); };
      device.lost.then(fallback);
      device.addEventListener("uncapturederror", fallback);
      canvas.hidden = true;
      source.after(canvas);
      invalidate();
    } catch {
      // The original canvas remains visible if HDR setup fails.
      if (id === generation) stop();
    } finally {
      if (device && device !== active?.device) device.destroy();
    }
  }

  this.begin = (scale, mapMode) => {
    if (!active) return;
    // The highlight mask follows the Clock dial, including its Sun and Moon.
    active.toggle.hidden = mapMode;
    if (mapMode) {
      active.canvas.hidden = true;
      return;
    }
    const configured = Object.values(settings.hdr).some(level => level > 1);
    const enabled = settings.hdrPreview ?? configured;
    if (active.enabled !== enabled || active.configured !== configured) {
      active.enabled = enabled;
      active.configured = configured;
      active.toggle.setAttribute("aria-pressed", String(enabled));
      active.toggle.title = enabled ? "Turn HDR off" : configured ? "Use HDR settings" : "Preview default HDR brightness";
    }
    if (!active.enabled) {
      active.canvas.hidden = true;
      active.images?.forEach(image => image.destroy());
      active.images = active.group = null;
      return;
    }
    // A temporary comparison must not change the saved sliders.
    const levels = configured ? settings.hdr : settings.hdrDefaults;
    return active.effects.begin(source.width, source.height, scale, levels);
  };

  this.draw = (scale, sky, rebuild) => {
    if (!active?.enabled) return;
    const {canvas, device, ctx, pipeline, track, effects} = active;
    const {width, height} = source;
    const background = effects.lightSky?.canvas;
    const light = effects.sunlight;
    const cloud = light.clouds;
    const cw = cloud?.width ?? 1, ch = cloud?.height ?? 1;
    const bw = background?.width ?? 1, bh = background?.height ?? 1;
    if (!width || !height) return;
    try {
      if (!active.images || canvas.width !== width || canvas.height !== height ||
          active.images[2].width !== bw || active.images[2].height !== bh ||
          active.images[3].width !== cw || active.images[3].height !== ch) {
        canvas.width = width;
        canvas.height = height;
        active.images?.forEach(image => image.destroy());
        active.images = [[width, height], [width, height], [bw, bh], [cw, ch]].map(size => device.createTexture({
          size, format: "rgba8unorm",
          usage: GPUTextureUsage.COPY_DST | GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.RENDER_ATTACHMENT
        }));
        active.group = device.createBindGroup({layout: pipeline.getBindGroupLayout(0), entries: [
          {binding: 0, resource: active.images[0].createView()},
          {binding: 1, resource: active.images[1].createView()},
          {binding: 2, resource: {buffer: track}},
          {binding: 3, resource: active.filter},
          {binding: 4, resource: active.images[2].createView()},
          {binding: 5, resource: active.images[3].createView()}
        ]});
      }
      // The foreground and its mask stay fixed between light animation frames.
      if (rebuild) {
        for (const [i, image] of [source, effects.canvas].entries())
          device.queue.copyExternalImageToTexture({source: image},
            {texture: active.images[i], premultipliedAlpha: true}, [width, height]);
      }
      if (cloud && rebuild) device.queue.copyExternalImageToTexture({source: cloud},
        {texture: active.images[3], premultipliedAlpha: true}, [cw, ch]);
      if (background) device.queue.copyExternalImageToTexture({source: background},
        {texture: active.images[2]}, [bw, bh]);
      const {sun, moon, blood, rim, eclipse, sunGlow, uvGlow, cloudLight} = effects.level;
      const padding = background ? 10 : 0;
      const cloudWidth = width / scale + padding, cloudHeight = height / scale + padding;
      const cloudScale = Math.min(cloudWidth, cloudHeight) / SKY_SIZE;
      const {x, y, radius, kind, daylight} = effects.marker;
      const disc = kind === "blood" ? blood : kind === "eclipse" ? eclipse : moon + daylight * (sun - moon);
      device.queue.writeBuffer(track, 0, new Float32Array([
        width / 2, height / 2, scale, SKY_TRACK_RADIUS,
        x, y, radius, sky.marker ? 1 : 0,
        (sun - 1) * daylight, (moon - 1) * (1 - daylight), disc - 1, (kind === "blood" ? rim : disc) - 1,
        light.edgeX, light.edgeY, light.day, light.twilight,
        light.uv, light.intensity, light.rose, cloudScale,
        sunGlow - 1, uvGlow - 1, cloudLight - 1, 0,
        effects.lightSky?.cloudX ?? 0, effects.lightSky?.cloudY ?? 0, cloudWidth, cloudHeight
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
      canvas.hidden = false;
    } catch {
      stop();
    }
  };

  display.addEventListener("change", setup);
  setup();
}
