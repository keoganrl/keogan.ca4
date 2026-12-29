#version 300 es
precision highp float;
precision highp sampler2D;

// Draws the whole picture, one pixel at a time: sky, trees, water, canoes, film
// grain. All of it is measured in photo pixels, on the 2728 x 1830 scan.

uniform sampler2D uLand;   // the scan itself down to just below the shore, canoes painted out
uniform sampler2D uSky;    // the sky as it stood when the photo was taken, a quarter of the size
uniform sampler2D uClouds; // the same sky as one long strip that closes on itself
uniform sampler2D uMove;   // green: how much sky shows through here; blue: wakes and paddle marks
uniform sampler2D uWater;  // four maps of the lake, one above the other: dark tone, bright tone, how much sky it mirrors, streaks; and the shoreline
uniform sampler2D uBoats;  // the canoes and their reflections, with their outlines beside them
uniform sampler2D uTrees;  // the wind, from trees.ts
uniform sampler2D uRip;    // the ripples, from ripples.frag
uniform sampler2D uRand;   // plain noise
uniform sampler2D uGrain;  // film grain

uniform vec4 uView;    // the photo pixel at the canvas's top left corner, photo pixels to a canvas pixel, canvas height
uniform vec4 uCam;     // the camera's own float: across, down, lean, and a hair of zoom so the edge never shows
uniform vec3 uTime;    // three clocks, each 0 to 1 and round again: everything else, the water, the clouds
uniform vec4 uPose[3]; // each canoe: across, down, sine and cosine of its lean
uniform vec4 uFilm;    // where the grain is read, how strong it is at this size, exposure
out vec4 colour;

const float TAU = 6.2831853;
const vec3 LUMA = vec3(.299, .587, .114);
const vec2 LAND = vec2(2728., 1296.);
const vec2 FIELD = vec2(2736., 1296.); // what the wind's grid and uMove cover: whole cells of 8 pixels
const float GRAIN = 1.25;

// The camera: the row of the horizon, the middle column, the focal length, and the lens's height over the water times that.
const float EYE = 1112., MID = 1364., FOCAL = 2270., K = 2043.;
const float TILE = 2.4; // metres of lake to a tile of ripples

// The canoes, left to right. Where each sits on the photo, where it is kept in uBoats (its outline half a width further on), and the spot on its waterline it leans about.
const vec4 BOX[3] = vec4[3](vec4(148., 1076., 184., 124.), vec4(1300., 1084., 184., 108.), vec4(1616., 1060., 296., 200.));
const vec2 KEPT[3] = vec2[3](vec2(0., 200.), vec2(0., 324.), vec2(0., 0.));
const vec2 FOOT[3] = vec2[3](vec2(238., 1184.), vec2(1396., 1179.), vec2(1753., 1242.));
const vec2 ATLAS = vec2(592.);
// Their reflections, kept at half the size.
const vec4 GLASS[3] = vec4[3](vec4(150., 1178., 180., 152.), vec4(1346., 1172., 96., 112.), vec4(1664., 1236., 176., 300.));
const vec2 GLASS_KEPT[3] = vec2[3](vec2(100., 436.), vec2(200., 436.), vec2(4., 436.));

float own = 0.; // how much of this spot already carries the scan's own grain

vec4 noise(vec2 x) {
  vec2 i = floor(x), f = fract(x);
  f = f * f * (3. - 2. * f);
  return texture(uRand, (i + f + .5) / 64.);
}

// ---- Sky --------------------------------------------------------------------

// Skies are kept four photo pixels to one, with .8 to 1 stretched over the full
// range. Four reads make one smooth curve through what is stored (a cubic
// B-spline), so a cloud's edge stays crisp and its pixels never show.
vec3 sky(sampler2D from, vec2 size, vec2 p) {
  vec2 t = p / 4. - .5, i = floor(t), f = t - i;
  vec2 w0 = f * f * (.5 - f / 6.) - .5 * f + 1. / 6., w1 = f * f * (.5 * f - 1.) + 2. / 3., w3 = f * f * f / 6.;
  vec2 a = w0 + w1, b = 1. - a;
  vec4 at = vec4(i - .5 + w1 / a, i + 1.5 + w3 / b) / size.xyxy;
  return .8 + .2 * (a.y * (a.x * texture(from, at.xy).rgb + b.x * texture(from, at.zy).rgb)
                  + b.y * (a.x * texture(from, at.xw).rgb + b.x * texture(from, at.zw).rgb));
}

vec3 skyThen(vec2 p) { return sky(uSky, vec2(682., 300.), p); }

// The strip drifts by for good, so no cloud ever has to fade out and leave a dark
// patch where it was. The higher ones get ahead a little, and they slowly billow.
vec3 skyNow(vec2 p) {
  float turn = TAU * uTime.z;
  vec2 s = p - vec2(4096. * uTime.z + 200. * (.5 - p.y / EYE) * sin(turn), 0.);
  vec3 at = TAU * (vec3(7., 13., 23.) / 4096. * s.x + s.y / vec3(610., -380., 240.)) + vec3(0., 2.1, 4.4);
  vec3 now = at + turn * vec3(5., -9., 14.);
  s += vec2(dot(vec3(10., 6., 3.5), sin(now) - sin(at)), dot(vec3(5., 4., 3.), cos(now.yzx) - cos(at.yzx)));
  return sky(uClouds, vec2(1024., 300.), s);
}

// ---- Land -------------------------------------------------------------------

vec4 wind(vec2 p) { return texture(uTrees, p / FIELD); } // across, down, how the light sits, how much the needles flutter
vec3 landAt(vec2 p, float lod) { return textureLod(uLand, p / LAND, lod).rgb; }

// A plain read between pixels averages the finest needles away. Five of them make
// one Catmull-Rom curve, which keeps them.
vec3 crisp(sampler2D from, vec2 size, vec2 p, float lod) {
  if (lod > .4) return textureLod(from, p / size, lod).rgb;
  vec2 i = floor(p - .5) + .5, f = p - i;
  vec2 w0 = f * (-.5 + f * (1. - .5 * f)), w1 = 1. + f * f * (1.5 * f - 2.5);
  vec2 w2 = f * (.5 + f * (2. - 1.5 * f)), w3 = f * f * (.5 * f - .5), w = w1 + w2;
  vec2 mid = (i + w2 / w) / size, low = (i - 1.) / size, high = (i + 2.) / size;
  float k = w.x * w.y, up = w.x * w0.y, down = w.x * w3.y, left = w0.x * w.y, right = w3.x * w.y;
  vec3 sum = k * textureLod(from, mid, lod).rgb
    + up * textureLod(from, vec2(mid.x, low.y), lod).rgb + down * textureLod(from, vec2(mid.x, high.y), lod).rgb
    + left * textureLod(from, vec2(low.x, mid.y), lod).rgb + right * textureLod(from, vec2(high.x, mid.y), lod).rgb;
  return max(vec3(0.), sum / (k + up + down + left + right));
}

vec3 land(vec2 p, float lod) {
  // What is seen here has come from a little way off. A few guesses find from where.
  vec2 q = p;
  vec4 w = vec4(0.);
  for (int i = 0; i < 6; i++) {
    vec2 was = w.xy;
    w = wind(q);
    q = p - w.xy;
    if (i > 1 && dot(w.xy - was, w.xy - was) < .02) break;
  }
  // Twigs and needles: a quick small flutter, and light that comes and goes between them.
  float glint = 0.;
  if (w.w > 0.) {
    vec4 c = noise(q / vec2(14., 11.) + 21.3);
    float t = uTime.x;
    q -= w.w * vec2(sin(TAU * (47. * t + 1.1 * c.x)) + .5 * sin(TAU * (61. * t + 1.2 * c.y)),
                    .8 * sin(TAU * (53. * t + 1.1 * c.z)) + .4 * sin(TAU * (71. * t + 1.2 * c.w)));
    glint = min(w.w, 1.) * sin(TAU * (37. * t + 3. * c.x)) * sin(TAU * (23. * t + 3. * c.w));
  }

  float open = texture(uMove, q / FIELD).g, clear = smoothstep(.84, .97, open);
  if (clear == 1.) { own = 0.; return skyNow(p); } // open sky is only ever the drifting clouds

  vec3 c = crisp(uLand, LAND, q, lod), shade = vec3(0.);
  if (w.w > 0.) {
    shade = landAt(q, lod + 1.) - landAt(q, lod + 3.);
    shade = .025 * w.z * c + .5 * glint * shade;
  }
  own = 1.;
  if (open == 0.) return c + shade;

  // Between the needles the clouds show through as much as the sky did. Light may
  // only change on the needles: where the sky shows it would flicker.
  vec3 then = skyThen(q), off = abs(c - then);
  float some = min(open * 1.25, 1.);
  float through = max(some * smoothstep(.28, .93, (dot(c, LUMA) - .2) / (dot(then, LUMA) - .2)), clear);
  float bare = max(some * (1. - smoothstep(.02, .06, max(off.r, max(off.g, off.b)))), clear);
  own = 1. - bare;
  if (through == 0.) return c + shade;
  return mix(c, then, bare) + through * (skyNow(p) - then) + mix(shade, min(shade, 0.), through) * (1. - bare);
}

// ---- Canoes -----------------------------------------------------------------

// Each is one stiff piece, riders and all.
vec4 canoe(int k, vec2 p, float lod) {
  vec2 r = p - FOOT[k] - uPose[k].xy;
  r = vec2(uPose[k].w * r.x + uPose[k].z * r.y, -uPose[k].z * r.x + uPose[k].w * r.y) + FOOT[k] - BOX[k].xy;
  if (r.x < 2. || r.y < 2. || r.x > BOX[k].z - 2. || r.y > BOX[k].w - 2.) return vec4(0.);
  float a = textureLod(uBoats, (r + KEPT[k]) / ATLAS + vec2(.5, 0.), lod).g;
  return a > 0. ? vec4(crisp(uBoats, ATLAS, r + KEPT[k], lod), a) : vec4(0.);
}

// ---- Water ------------------------------------------------------------------

// The maps are a column per 8 photo pixels, and 256 rows evenly spaced in the logarithm of the distance below the horizon.
vec3 map(float which, vec2 p) {
  float row = clamp(log(max(p.y - EYE, 9.) / 9.) / 4.3820266, 0., 1.) * 255. + .5;
  return texture(uWater, vec2((p.x + 4.) / 8., which * 256. + row) / vec2(342., 1040.)).rgb;
}

// Where a spot on the photo lies on the lake, in tiles. Crests curve around the camera, as they do on the scan.
vec2 onLake(vec2 p) {
  float away = K / max(p.y - EYE, 5.), across = (p.x - MID) * away / FOCAL;
  return vec2(across, length(vec2(across, away))) / TILE;
}

// The slope of the surface towards us, about 1 in size at any distance.
float slope(vec2 p, vec4 level, float lod) {
  vec2 a = onLake(p);
  return 8. * (.76 * dot(textureLod(uRip, a, lod) - .5, level)
             + .65 * dot(textureLod(uRip, a / 1.17 + vec2(.37, .71), lod) - .5, level));
}

// Two finer families. One runs across the rest and breaks long streaks into
// dashes; one is too small to see, but leaves their edges ragged.
float finer(vec2 p, float cross, float far, float lod) {
  vec2 a = onLake(p);
  vec4 mixes = vec4(0., 1., 2., 3.);
  vec4 at = max(vec4(0.), 1. - abs(mixes - min(3., far + .36))), on = max(vec4(0.), 1. - abs(mixes - min(3., far + 1.5)));
  return 8. * (cross * dot(textureLod(uRip, mat2(.5, .866, -.866, .5) * a * 1.6 + vec2(.21, .43), lod + .68) - .5, at)
             + .07 * dot(textureLod(uRip, mat2(.97, -.24, .24, .97) * a * 7.3 + vec2(.63, .17), lod + 2.87) - .5, on));
}

// Far off, one row of the scan covers more depth than a ripple is long, so each
// row has ripples of its own. They are read at the scan's rows and blended in
// between: read anywhere else they would be different ripples, and the slightest
// float of the camera would make the far water race.
float ripple(vec2 p, vec4 level, float lod) {
  float h = p.y - EYE, near = smoothstep(130., 190., h);
  if (near == 1.) return slope(p, level, lod);
  float y = p.y - .5, i = floor(y), f = y - i, deep = K / max(h * h, 25.), same = exp(-59. * deep * deep);
  float far = mix(slope(vec2(p.x, i + .5), level, lod), slope(vec2(p.x, i + 1.5), level, lod), f) / sqrt(1. - 2. * f * (1. - f) * (1. - same));
  return near > 0. ? mix(far, slope(p, level, lod), near) : far;
}

// Rows read around each point, and how much each stands for.
const float ROW[8] = float[8](-6., -4.2, -2.6, -1.25, 0., 1.1, 2.3, 3.8);
const float GAP[8] = float[8](2., 1.7, 1.48, 1.3, 1.18, 1.15, 1.35, 1.5);

// Every point of the lake mirrors either the dark trees or the bright sky, and
// the ripples decide which. How often it is the sky was measured on the scan.
vec3 water(vec2 p) {
  float h = max(p.y - EYE, 6.), away = K / h, across = (p.x - MID) * away / FOCAL, coarse = max(1., uView.z * .6);
  vec3 dark = map(0., p), bright = map(1., p);
  float g = (map(2., p).g - .5) * 7.2, streak = min(map(3., p).g * .5, .22);
  float contrast = dot(bright - dark, vec3(.3333)), inner = 1. - clamp((contrast - .2) / .25, 0., 1.); // inner: in the bright middle of the lake
  float soft = .2 + .25 * (1. - clamp((contrast - .15) / .4, 0., 1.)) + 1.8 * (1. - smoothstep(60., 180., h));
  g *= sqrt(1. + soft * soft);
  g += 1.2 * min(0., g + 2.1) + max(0., g - 2.3); // where the scan all but never shows sky, neither does this

  // How much depth one point of the lens covers decides which ripples it can still tell apart.
  float far = clamp(log(.5 * K / (h * h) / .004) / log(.2 / .004), 0., 1.) * 3.;
  vec4 level = max(vec4(0.), 1. - abs(vec4(0., 1., 2., 3.) - far));
  float lod = max(0., log2(uView.z * away / FOCAL / (TILE / 384.))), cross = mix(.25, .55, smoothstep(.3, 1.3, far));

  // The wind never lies evenly: long gusts cross the lake, and slow swells no
  // bigger than a hand tip whole handfuls of ripples towards cloud or blue.
  float some = smoothstep(-2.8, -1., g);
  float swell = some * mix(.35, mix(.62, .4, smoothstep(.7, 1.4, g)), inner) * smoothstep(60., 180., h) * (1. - smoothstep(2., 2.6, g));
  float gusts = sin(TAU * (away / 4.3 + across / 9. + 3. * uTime.y))
              + sin(TAU * (away / 2.7 - across / 4.1 + 4. * uTime.y + .3))
              + sin(TAU * (away / 7.9 + across / 3.3 + 2. * uTime.y + .7));
  float patchy = sqrt(1. - swell * swell) * (1. + .12 * smoothstep(40., 110., h) * some * gusts);
  if (swell > 0.) {
    vec2 on = vec2(across / .2, away / .28), turn = vec2(cos(TAU * uTime.y), sin(TAU * uTime.y));
    swell *= 3.3 * (noise(on + 1.6 * turn).x + noise(mat2(.55, .42, -.42, .55) * on + 9.7 - 1.3 * turn.yx).y - 1.);
    swell /= sqrt(1. + 1.1 * swell * swell);
  }

  // Wakes and paddle marks: the photo's own pattern decides where the glints sit,
  // the live ripples make them come, go and change shape.
  float wake = p.y < LAND.y ? textureLod(uMove, p / FIELD, 0.).b : 0., lit = 0.;
  vec3 glint = dark;
  if (wake > 0.) {
    glint = landAt(p + vec2(1.6 * sin(TAU * (5. * uTime.y + p.x / 310.)), .9 * sin(TAU * (7. * uTime.y + p.x / 190. - p.y / 70.))), 0.);
    lit = dot(glint - dark, LUMA) / max(dot(bright - dark, LUMA), .08);
    g = mix(g, clamp((lit - .42) * 3., -1.8, 1.6), wake);
    soft = mix(soft, .5, wake);
  }

  // A canoe's reflection wobbles more the further below the canoe it lies.
  float mirror = -9.; // how much of the canoe this spot mirrors, on the same scale as g
  vec3 hull = vec3(0.);
  int k = p.x < 700. ? 0 : p.x < 1560. ? 1 : 2;
  vec2 at = p - GLASS[k].xy - vec2(uPose[k].x, -uPose[k].y);
  if (at.y > 0. && at.y < GLASS[k].w && at.x > -14. && at.x < GLASS[k].z + 14.) {
    float wobble = min(2.6, .022 * at.y);
    at.x += wobble * (.5 * ripple(p + vec2(0., 5.), level, lod) + 1.1 * sin(TAU * (9. * uTime.y + p.y / 47.) + .6 * sin(TAU * 4. * uTime.y)));
    at = clamp(at, vec2(1.), GLASS[k].zw - 1.);
    vec2 t = (at * .5 + GLASS_KEPT[k]) / ATLAS;
    hull = textureLod(uBoats, t, 0.).rgb;
    mirror = (textureLod(uBoats, t + vec2(.5, 0.), 0.).g - .5) * 7.2 * 1.12;
  }

  // The lens and the film, as measured on the streaks: one sharp drawing that all
  // three colours share, and for green and blue a soft second one that sits
  // higher, with more of it the nearer the water.
  float below = p.y - 915., edge = clamp(below / 867., 0., 1.1), red = 1.2 * edge * sqrt(edge), close = smoothstep(330., 580., below);
  vec3 veil = vec3(0., mix(.14, .36, close), mix(.22, .5, close));
  vec3 high = vec3(red, red - 2.2, red - mix(3.6, 4.3, close)), spread = vec3(1., 1.5, 1.75) * coarse;

  vec3 light = vec3(0.), all = vec3(0.), hulls = vec3(0.), deep = vec3(0.);
  float tilt = 0.;
  for (int i = 0; i < 8; i++) {
    float d = ROW[i] * coarse;
    vec2 q = p + vec2(float((i & 1) * 2 - 1) * .6 * coarse, d);
    float rip = ripple(q, level, lod) * patchy;
    if (abs(ROW[i]) < 2.5) rip = (rip + finer(q, cross, far, lod)) / sqrt(1.005 + cross * cross);
    float s = rip + swell;
    s /= sqrt(1. + .15 * min(s, 0.) * min(s, 0.)); // a ripple only gets so steep, so no lone dark specks out in the bright water
    vec3 off = (d - high * coarse) / spread;
    vec3 w = GAP[i] * ((1. - veil) * exp(-.5 * (d / coarse - red) * (d / coarse - red)) / coarse + veil * exp(-.5 * off * off) / spread);
    light += w / (1. + exp(-1.7 * (g + s) / soft));
    all += w;
    tilt += w.g * s;
    if (inner > 0.) deep += w / (1. + exp(5. * (rip + 1.55)));
    if (mirror > -4.2) hulls += w / (1. + exp(-1.7 * (mirror + s) / .32));
  }
  light /= all;
  tilt /= all.g;
  light += (1. - inner) * vec3(0., .8, .7) * clamp((p.y - 1315.) / 400., 0., 1.) * light * (1. - light); // between dark and sky, half-lit water comes out teal on this film

  vec3 c = mix(dark * (1. + streak * tilt), bright * (1. + tilt * vec3(.022, .018, .012)), light);
  // Inside the bright water only the steepest few turn dark.
  c *= 1. - inner * mix(.08, .2, smoothstep(.6, 1.4, g)) * mix(1.6, .55, smoothstep(360., 600., h)) * (1. - smoothstep(2., 2.6, g)) * deep / all;
  if (wake > 0.) c = mix(c, dark + (glint - dark) * (.38 + .85 * light) + (bright - dark) * .45 * light * clamp(1. - 2. * lit, 0., 1.), wake);
  return mix(c, hull * (1. + .15 * tilt), hulls / all);
}

// -----------------------------------------------------------------------------

void main() {
  // The photo as framed on the page, then as the floating camera sees it.
  vec2 p = uView.xy + vec2(gl_FragCoord.x, uView.w - gl_FragCoord.y) * uView.z, r = (p - vec2(1364., 1000.)) * uCam.w;
  p = vec2(1364., 1000.) + vec2(r.x - uCam.z * r.y, r.y + uCam.z * r.x) + uCam.xy;

  float lod = max(0., log2(uView.z) - .35);
  float shore = 1110. + 64. * texture(uWater, vec2((p.x + 4.) / 8. / 342., 1032. / 1040.)).g, wet = smoothstep(0., 18., p.y - shore);
  vec3 c = vec3(0.);
  if (wet < 1.) c = land(p, lod);
  if (wet > 0.) { c = mix(c, water(p), wet); own *= 1. - wet; }
  int k = p.x < 700. ? 0 : p.x < 1560. ? 1 : 2;
  vec4 boat = canoe(k, p, lod);
  c = mix(c, boat.rgb, boat.a);
  own = mix(own, 1., boat.a);

  // Film grain, as measured on the scan by brightness: strongest in the mid tones,
  // with fainter and coarser specks of colour. Trees, rock and canoes are the
  // scan's own pixels and carry theirs already, so they get only a little. One part
  // stays with the picture, slowly turning over on the water, and one is new in
  // every frame. With only the second, the eye averages it away and it looks soft.
  c *= uFilm.w;
  float l = clamp(dot(c, LUMA), 0., 1.), size = .0004 + .2218 * l * pow(1. - l, 1.378), faint = smoothstep(.6, .88, l) * .4;
  float kept = GRAIN * .8 * (1. - own), live = GRAIN * mix(.65, .39, own) * uFilm.z, turn = TAU * 10. * uTime.y * wet;
  vec2 at = gl_FragCoord.xy * min(1., uView.z / .75);
  vec4 still = textureLod(uGrain, p / 256., max(0., log2(uView.z)) + faint) - .5;
  float n = 8. * 1.43 * (kept * (still.r * cos(turn) + still.a * sin(turn)) + live * (textureLod(uGrain, (at + .2113) / 256. + uFilm.xy, faint).r - .5));
  vec2 tint = 2.24 * size * (live * (texture(uGrain, at / 768. + uFilm.yx).gb - .5) + kept * (texture(uGrain, p / 768.).gb - .5));
  c += size * (1. + .25 * faint) * n + vec3(tint.x, -.51 * tint.x - .194 * tint.y, tint.y);
  colour = vec4(c, 1.);
}
