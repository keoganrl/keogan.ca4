// Sets the home page's photo in motion: the water, the clouds, the trees and the
// canoes, drawn live over the still photo with WebGL2 rather than played from a
// video. That costs one photo's worth of data however long it runs, and it stays
// as sharp as the scan.
//
// The scan is cut into layers (src/assets/lake). lake.frag puts them back together
// a little differently every frame, moved by the ripples (ripples.ts), the wind
// (trees.ts), and the canoes and camera (below).
import { seeded, type Chance } from './chance';
import { LOOP, SKY } from './loop';
import { RIPPLES, rippleTable } from './ripples';
import { GRID, windInTheTrees } from './trees';
import lakeShader from './lake.frag?raw';
import rippleShader from './ripples.frag?raw';
import boats from '../../assets/lake/boats.webp?url';
import clouds from '../../assets/lake/clouds.webp?url';
import land from '../../assets/lake/land.webp?url';
import move from '../../assets/lake/move.png?url';
import sky from '../../assets/lake/sky.webp?url';
import water from '../../assets/lake/water.png?url';

const SCAN_WIDTH = 2728; // the photo's own pixels, which everything is measured in
const WATER_SPEED = 1.5, CLOUD_SPEED = 1.8;
const TAU = Math.PI * 2;

/** The canoes: each drifts, rises and leans about its own waterline, as one stiff piece with its riders. */
function canoes(t: number) {
  const s = (turns: number, start: number) => Math.sin(TAU * (turns * t + start));
  const pose = (across: number, down: number, degrees: number) => {
    const lean = (1.61 * degrees * Math.PI) / 180;
    return [1.61 * across, 1.61 * down, Math.sin(lean), Math.cos(lean)];
  };
  return new Float32Array([
    ...pose(2.2 * s(2, 0.1) + 0.9 * s(3, 0.4), 0.8 * s(5, 0.3) + 0.45 * s(8, 0.7) + 0.25 * s(13, 0.2), 0.32 * s(6, 0.2) + 0.2 * s(9, 0.5) + 0.1 * s(14, 0.1)),
    ...pose(1.9 * s(1, 0.6) + s(3, 0.1), 0.75 * s(4, 0.8) + 0.45 * s(7, 0.1) + 0.25 * s(11, 0.6), 0.3 * s(5, 0.5) + 0.22 * s(8, 0.9) + 0.1 * s(15, 0.3)),
    ...pose(4.2 * s(1, 0.35) + 2 * s(2, 0.8), 1.7 * s(4, 0.15) + 0.9 * s(6, 0.6) + 0.5 * s(10, 0.2), 0.42 * s(5, 0.9) + 0.26 * s(7, 0.4) + 0.14 * s(12, 0.7)),
  ]);
}

/** The camera, held by hand: a slight float across and down, a hair of lean, and just enough zoom that the photo's edge never shows. */
function camera(t: number) {
  const s = (turns: number, start: number) => Math.sin(TAU * (turns * t + start));
  return [
    5.2 * s(1, 0.2) + 3 * s(3, 0.5) + 1.4 * s(7, 0.1),
    4 * s(2, 0.7) + 2.4 * s(5, 0.2) + s(9, 0.6),
    0.0012 * s(2, 0.1) + 0.0008 * s(5, 0.8),
    1 - 0.0156,
  ] as const;
}

/**
 * One 256-pixel tile of film grain, with the sizes the scan's has: even down to
 * three pixels, then falling away. Read between its pixels it loses some of the
 * finest, so it starts with that much more.
 */
function grain(chance: Chance) {
  const weights: Record<number, number> = { 0: 1.0619, 1: 0.0609, 2: -0.0176, 4: -0.0484, 5: -0.0199, 8: 0.0015 }; // by squared distance
  const raw = Float32Array.from({ length: 65536 }, chance.bell);
  return raw.map((_, i) => {
    let sum = 0;
    for (let y = -2; y < 3; y++) {
      for (let x = -2; x < 3; x++) sum += weights[x * x + y * y] * raw[((i + y * 256) & 65280) | ((i + x) & 255)];
    }
    return Math.min(255, Math.max(0, Math.round(128 + (32 * sum) / 1.08)));
  });
}

const load = (src: string) => new Promise<HTMLImageElement>((resolve, reject) => {
  const image = new Image();
  image.onload = () => resolve(image);
  image.onerror = () => reject(new Error(`could not load ${src}`));
  image.src = src;
});

function program(gl: WebGL2RenderingContext, source: string) {
  const make = (type: number, code: string) => {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, code);
    gl.compileShader(shader);
    return shader;
  };
  const whole = gl.createProgram()!, fragment = make(gl.FRAGMENT_SHADER, source);
  // One triangle that covers the canvas.
  gl.attachShader(whole, make(gl.VERTEX_SHADER, '#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }'));
  gl.attachShader(whole, fragment);
  gl.linkProgram(whole);
  if (!gl.getProgramParameter(whole, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fragment) || gl.getProgramInfoLog(whole) || 'context lost');
  return { whole, at: (name: string) => gl.getUniformLocation(whole, name) };
}

/** Hands everything to the graphics card and returns what draws one frame. */
async function prepare(gl: WebGL2RenderingContext) {
  const images = await Promise.all([land, sky, clouds, move, water, boats].map(load));
  const picture = program(gl, lakeShader), ripples = program(gl, rippleShader);
  const T = gl.TEXTURE_2D, { LINEAR, LINEAR_MIPMAP_LINEAR, NEAREST, CLAMP_TO_EDGE, REPEAT, MIRRORED_REPEAT, RGBA, UNSIGNED_BYTE } = gl;

  // Texture units, in this order for good.
  const UNITS = ['uLand', 'uSky', 'uClouds', 'uMove', 'uWater', 'uBoats', 'uRip', 'uRand', 'uGrain', 'uTrees'];
  const unit = (name: string) => gl.activeTexture(gl.TEXTURE0 + UNITS.indexOf(name));
  const texture = (name: string, wrapX: number, wrapY: number, small: number, large: number) => {
    unit(name);
    const made = gl.createTexture();
    gl.bindTexture(T, made);
    gl.texParameteri(T, gl.TEXTURE_WRAP_S, wrapX);
    gl.texParameteri(T, gl.TEXTURE_WRAP_T, wrapY);
    gl.texParameteri(T, gl.TEXTURE_MIN_FILTER, small);
    gl.texParameteri(T, gl.TEXTURE_MAG_FILTER, large);
    return made;
  };

  // The layers hold measurements as much as colours, so the browser mustn't convert them.
  gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  images.forEach((image, n) => {
    const name = UNITS[n], far = name === 'uLand' || name === 'uBoats'; // these are also read smaller than they are
    const wrap = name === 'uLand' || name === 'uSky' ? MIRRORED_REPEAT : CLAMP_TO_EDGE;
    texture(name, name === 'uClouds' ? REPEAT : wrap, wrap, far ? LINEAR_MIPMAP_LINEAR : LINEAR, LINEAR);
    gl.texImage2D(T, 0, gl.RGB8, gl.RGB, UNSIGNED_BYTE, image);
    if (far) gl.generateMipmap(T);
  });

  const TILE = 384; // pixels to a tile of ripples
  const tile = texture('uRip', REPEAT, REPEAT, LINEAR_MIPMAP_LINEAR, LINEAR), target = gl.createFramebuffer();
  gl.texStorage2D(T, 9, gl.RGBA8, TILE, TILE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, target);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, T, tile, 0);

  // The order in which these draw their numbers is part of the look: another one is other water.
  const chance = seeded(11);
  texture('uRand', REPEAT, REPEAT, LINEAR, LINEAR);
  gl.texImage2D(T, 0, gl.RGBA8, 64, 64, 0, RGBA, UNSIGNED_BYTE, Uint8Array.from({ length: 64 * 64 * 4 }, () => chance.next() * 256));
  const grains = [grain(chance), grain(chance), grain(chance), grain(chance)];
  texture('uGrain', REPEAT, REPEAT, LINEAR_MIPMAP_LINEAR, LINEAR);
  gl.texImage2D(T, 0, gl.RGBA8, 256, 256, 0, RGBA, UNSIGNED_BYTE, Uint8Array.from({ length: 256 * 256 * 4 }, (_, i) => grains[i & 3][i >> 2]));
  gl.generateMipmap(T);
  UNITS.push('uTable');
  texture('uTable', CLAMP_TO_EDGE, CLAMP_TO_EDGE, NEAREST, NEAREST);
  gl.texImage2D(T, 0, gl.RGBA32F, RIPPLES, 2, 0, RGBA, gl.FLOAT, rippleTable(chance));

  const blow = windInTheTrees(seeded(23));
  texture('uTrees', CLAMP_TO_EDGE, CLAMP_TO_EDGE, LINEAR, LINEAR);
  gl.texImage2D(T, 0, gl.RGBA16F, GRID.width, GRID.height, 0, RGBA, gl.FLOAT, null);

  gl.useProgram(picture.whole);
  UNITS.forEach((name, n) => gl.uniform1i(picture.at(name), n));
  const [uView, uCam, uTime, uPose, uFilm] = ['uView', 'uCam', 'uTime', 'uPose', 'uFilm'].map(picture.at);
  gl.useProgram(ripples.whole);
  gl.uniform1i(ripples.at('uTable'), UNITS.indexOf('uTable'));
  gl.uniform1f(ripples.at('uSize'), TILE);
  const uRippleTime = ripples.at('uTime');

  return function draw(clock: Clock, view: View) {
    const { all: t } = clock, s = (turns: number, start: number) => Math.sin(TAU * (turns * t + start));
    const { width, height } = gl.canvas;

    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.viewport(0, 0, TILE, TILE);
    gl.useProgram(ripples.whole);
    gl.uniform1f(uRippleTime, clock.water);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    unit('uRip');
    gl.generateMipmap(T);
    unit('uTrees');
    gl.texSubImage2D(T, 0, 0, 0, GRID.width, GRID.height, RGBA, gl.FLOAT, blow(t));

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.useProgram(picture.whole);
    gl.uniform4f(uView, view.x, view.y, view.step, height);
    gl.uniform4f(uCam, ...camera(t));
    gl.uniform3f(uTime, t, clock.water, clock.clouds);
    gl.uniform4fv(uPose, canoes(t));
    // Every frame of film has its own grain, and its exposure drifts a little. Shown small, grain fades.
    const hash = (n: number) => { const v = Math.sin(n * 127.1 + 11.7) * 43758.5453; return Math.floor((v - Math.floor(v)) * 256) / 256; };
    gl.uniform4f(uFilm, hash(clock.film), hash(clock.film + 0.5), view.step < 1 ? 1 : Math.min(1, 1.12 / view.step), 1 + 0.005 * s(3, 0.3) + 0.003 * s(7, 0.8));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };
}

interface Clock { all: number; water: number; clouds: number; film: number } // the first three run from 0 to 1 and round again
interface View { x: number; y: number; step: number } // the photo pixel in the top left corner, and photo pixels to a canvas pixel

/**
 * Plays the lake on `canvas`, right on top of `photo`, wherever CSS has put that.
 * The canvas gets the class `on` once there is something to see. Rejects where
 * there is no WebGL2 to play it with, or only a slow imitation of it.
 */
export async function play(canvas: HTMLCanvasElement, photo: HTMLImageElement) {
  const stage = canvas.parentElement!, calm = matchMedia('(prefers-reduced-motion: reduce)');
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, failIfMajorPerformanceCaveat: true });
  if (!gl) throw new Error('no WebGL2');

  const clock: Clock = { all: 0, water: 0, clouds: 0, film: 0 };
  let draw: Awaited<ReturnType<typeof prepare>> | null = null, view: View = { x: 0, y: 0, step: 1 };
  let frame = 0, last = 0; // the next frame, while it plays, and when the last one was drawn
  let detail = 1, slow = 0; // how sharp it can afford to be here
  let screen: [width: number, height: number] | null = null; // the canvas in the screen's own pixels, where the browser tells

  /** Sizes the canvas and lines it up with the photo below it. */
  function fit() {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!width) return;
    const place = photo.getBoundingClientRect(), scale = place.width / SCAN_WIDTH;
    // One pixel for every one the screen has, also in a zoomed browser: stretched even a little, all of it goes
    // soft. Touch screens pack theirs too tightly to see, so two to a point will do, and more than four for every
    // three of the scan's would only be magnifying it.
    const density = detail * Math.min(devicePixelRatio, matchMedia('(hover: none)').matches ? 2 : 4, 4 / 3 / scale);
    const exact = screen && Math.abs(screen[0] - width * density) < 2 && Math.abs(screen[1] - height * density) < 2;
    const [w, h] = exact ? screen! : [Math.round(width * density), Math.round(height * density)];
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    view = { x: -place.left / scale, y: -place.top / scale, step: width / scale / w };
  }

  function tick(now: number) {
    frame = requestAnimationFrame(tick);
    const gap = now - last;
    if (gap < 30) return; // about 30 pictures a second is plenty for slow water
    last = now;
    const seconds = Math.min(gap, 100) / 1000;
    clock.all = (clock.all + seconds / LOOP) % 1;
    clock.water = (clock.water + (seconds * WATER_SPEED) / LOOP) % 1;
    clock.clouds = (clock.clouds + (seconds * CLOUD_SPEED) / SKY) % 1;
    clock.film = (clock.film + 1) % 1800;
    draw!(clock, view);

    // A machine that can't keep up gets a softer picture, not a jerky one. A
    // hiccup, or a page that is still loading, doesn't count.
    slow = now < 5000 ? 0 : gap > 55 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 14 && canvas.width > 0.8 * stage.clientWidth) {
      detail *= Math.min(0.9, Math.max(0.6, Math.sqrt(38 / gap)));
      slow = 0;
      fit();
    }
  }

  function stop() {
    cancelAnimationFrame(frame);
    frame = 0;
  }

  /** Plays while the photo is on screen and nobody has asked for less motion. */
  function update() {
    fit();
    const shown = !!draw && stage.clientWidth > 0;
    if (shown) draw!(clock, view);
    if (!shown || calm.matches) stop();
    else if (!frame) { last = performance.now(); frame = requestAnimationFrame(tick); }
  }

  async function start() {
    draw = await prepare(gl!);
    update();
    canvas.classList.add('on');
  }

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    draw = null;
    stop();
    canvas.classList.remove('on'); // the still photo is right behind it
  });
  canvas.addEventListener('webglcontextrestored', () => { start().catch(() => {}); });

  await start();
  calm.addEventListener('change', update);
  new ResizeObserver(update).observe(stage);
  try {
    new ResizeObserver(([entry]) => {
      const size = entry.devicePixelContentBoxSize[0];
      screen = [size.inlineSize, size.blockSize];
      update();
    }).observe(canvas, { box: 'device-pixel-content-box' });
  } catch { /* Safari doesn't tell, and there it works out */ }
}
