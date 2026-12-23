#!/usr/bin/env python3
"""Bake the flame and smoke flipbooks from small volumetric simulations.

    python3 tools/bake_fx.py                writes public/fx/flame.webp and smoke.webp
    python3 tools/bake_fx.py flame          only one of them
    python3 tools/bake_fx.py --preview DIR  also writes contact sheets on a grey ground

Needs numpy and Pillow, takes a few minutes. The seed is fixed, so the sheets are stable.
"""
import sys
from multiprocessing import Pool
from pathlib import Path
import numpy as np
from PIL import Image

OUT = Path(__file__).resolve().parent.parent/'public'/'fx'
COLUMNS = ROWS = 8
FRAMES = COLUMNS*ROWS


def smoothstep(a, b, v):
    t = np.clip((v-a)/(b-a), 0, 1)
    return t*t*(3-2*t)


class Lookup:
    """Trilinear sampling of several periodic fields at the same points."""

    def __init__(self, shape, *at):
        low, part = [], []
        for p in at:
            f = np.floor(p)
            low.append(f.astype(np.int32))
            part.append((p-f).astype(np.float32))
        self.corners = []
        for c in range(8):
            index, weight = 0, 1
            for axis in range(3):
                bit = c >> axis & 1
                index = index*shape[axis]+(low[axis]+bit) % shape[axis]
                weight = weight*(part[axis] if bit else 1-part[axis])
            self.corners.append((index, weight))

    def __call__(self, field):
        flat = field.ravel()
        return sum(flat.take(i)*w for i, w in self.corners)

    def range(self, field):
        flat = field.ravel()
        seen = [flat.take(i) for i, _ in self.corners]
        return np.minimum.reduce(seen), np.maximum.reduce(seen)


class Fluid:
    """Incompressible flow in a periodic box: axes are height, width, depth."""

    def __init__(self, h, w, d):
        self.shape = (h, w, d)
        self.at = np.meshgrid(*(np.arange(n, dtype=np.float32) for n in self.shape), indexing='ij')
        self.v = [np.zeros(self.shape, np.float32) for _ in range(3)]
        k = np.meshgrid(np.fft.fftfreq(h), np.fft.fftfreq(w), np.fft.rfftfreq(d), indexing='ij')
        self.k = [a.astype(np.float32) for a in k]
        square = sum(a*a for a in self.k)
        square[0, 0, 0] = 1
        self.square = square

    def trace(self):
        self.back = Lookup(self.shape, *(p-v for p, v in zip(self.at, self.v)))
        self.fore = Lookup(self.shape, *(p+v for p, v in zip(self.at, self.v)))

    def carry(self, field):
        """MacCormack advection keeps the fine wrinkles a plain lookup would blur."""
        moved = self.back(field)
        low, high = self.back.range(field)
        return np.clip(moved+.5*(field-self.fore(moved)), low, high)

    def step(self, lift, swirl):
        self.trace()
        v = [self.carry(a) for a in self.v]
        slope = lambda a, axis: (np.roll(a, -1, axis)-np.roll(a, 1, axis))*.5
        # Axes are (y, x, z); the curl only has to be consistent with itself.
        cy = slope(v[1], 2)-slope(v[2], 1)
        cx = slope(v[2], 0)-slope(v[0], 2)
        cz = slope(v[0], 1)-slope(v[1], 0)
        size = np.sqrt(cy*cy+cx*cx+cz*cz)
        g = [slope(size, a) for a in range(3)]
        length = np.sqrt(sum(a*a for a in g))+1e-4
        ny, nx, nz = (a/length for a in g)
        v[0] += lift-swirl*(nx*cz-nz*cx)
        v[1] += -swirl*(nz*cy-ny*cz)
        v[2] += -swirl*(ny*cx-nx*cy)
        self.v = v

    def project(self):
        f = [np.fft.rfftn(a) for a in self.v]
        push = sum(a*k for a, k in zip(f, self.k))/self.square
        self.v = [np.fft.irfftn(a-push*k, self.shape, (0, 1, 2)).astype(np.float32) for a, k in zip(f, self.k)]


def shrink(image, h, w):
    H, W = image.shape
    return np.asarray(Image.fromarray(image.astype(np.float32)).resize((w, h), Image.BICUBIC, (0, 0, W, H)))


def flame(overlap=16, w=128, h=192):
    """A fire about as wide as it is deep that loops. Luminance is heat, alpha is cover."""
    H, W, D = 162, 90, 72
    rng = np.random.default_rng(41)
    fluid = Fluid(H, W, D)
    y, x, z = fluid.at
    x, z = x-(W-1)/2, z-(D-1)/2
    ember = np.zeros(fluid.shape, np.float32)
    warm = 60
    # A handful of burning spots that flare and die at their own pace. They hang
    # in the air like the underside of a log, the outer ones higher. Gas that
    # starts on a flat floor spreads out and gives every flame a ruled foot.
    spots = []
    for k in range(11):
        sx = (k-5)*3.4+rng.uniform(-1.6, 1.6)
        spots.append((sx, rng.uniform(-13, 13), 17+(sx/19)**2*17+rng.uniform(-3, 5), rng.uniform(5, 8.5),
                      rng.uniform(0, 6.28), rng.uniform(.11, .31)))
    ceiling = smoothstep(H-1, H-26, y)*smoothstep(-1, 5, y)
    walls = smoothstep(W/2, W/2-9, np.abs(x))*smoothstep(D/2, D/2-7, np.abs(z))
    out = []
    for n in range(warm+FRAMES+overlap):
        feed = np.zeros(fluid.shape, np.float32)
        for sx, sz, sy, size, phase, pace in spots:
            glow = .5+.5*np.sin(phase+n*pace)
            r2 = ((x-sx-3*np.sin(n*.13+phase))/size)**2+((z-sz)/size)**2+((y-sy-2*np.sin(n*.09+phase*2))/size)**2
            feed = np.maximum(feed, np.exp(-1.5*r2)*(.35+.85*glow))
        ember = np.maximum(ember, feed*1.12)
        fluid.step(ember*.30, .25)
        # Air is drawn in at the foot, and the tongues wander.
        for axis, p in ((1, x), (2, z)):
            fluid.v[axis] += .022*np.sin(p*.19+n*.21+axis)*np.cos(y*.11-n*.33)*(ember > .03)
        fluid.project()
        fluid.v = [a*ceiling*walls*.995 for a in fluid.v]
        ember = fluid.carry(ember)
        ember = np.maximum(0, ember-.0125-.030*ember**2)*ceiling*walls
        if n >= warm:
            # Soot glows where the gas still burns; the sum along the view is the tongue.
            # The gas that has only just come out does not glow yet, so the root is
            # a few thin streaks and never the round source itself.
            soot = smoothstep(.05, .30, ember)*(1-.93*smoothstep(.10, .55, feed))
            depth = soot.sum(2)
            heat = (soot*ember).sum(2)/np.maximum(depth, 1e-3)
            out.append((depth, heat))
    depth, heat = (np.array([f[i] for f in out]) for i in (0, 1))
    result = []
    for n in range(FRAMES):
        d, t = depth[n], heat[n]
        if n < overlap:
            mix = (n+.5)/overlap
            mix = mix*mix*(3-2*mix)
            t = (t*d*mix+heat[FRAMES+n]*depth[FRAMES+n]*(1-mix))/np.maximum(d*mix+depth[FRAMES+n]*(1-mix), 1e-3)
            d = d*mix+depth[FRAMES+n]*(1-mix)
        result.append((d, t))
    top = np.quantile(np.concatenate([t[d > 2] for d, t in result]), .99)
    # The root of a flame is thin and dark. Its light comes from higher up.
    root = smoothstep(12, 62, np.arange(H))[:, None]
    done = []
    for d, t in result:
        cover = 1-np.exp(-d*(.045+.125*root))
        light = np.clip(t/top, 0, 1)**.9
        light = light*(.62+.38*(1-np.exp(-d*.09)))*(.52+.48*root)
        crop = (slice(4, 144), slice(W//2-36, W//2+36))
        done.append((np.clip(shrink(light[crop], h, w), 0, 1), np.clip(shrink(cover[crop], h, w), 0, 1)))
    return done


def share(noise):
    global NOISE
    NOISE = noise


def smoke_frame(n):
    """One moment of a billowing puff: rounded lumps that roll outward and wear thin."""
    N, t = 104, n/(FRAMES-1)
    axis = (np.arange(N, dtype=np.float32)+.5)/N*2-1
    y, x, z = np.meshgrid(axis, axis, axis, indexing='ij')
    r = np.sqrt(x*x+y*y+z*z)+1e-4
    size = NOISE.shape[0]

    def lumps(scale, drift, seed):
        # Sampling points slide inward with time, so the lumps swell outward.
        s = scale*(1-drift*t)
        p = [(a*s+o)*size/8 for a, o in zip((y-.5*t, x, z), seed)]
        return 1-np.abs(Lookup(NOISE.shape, *p)(NOISE)*2-1)

    warp = Lookup(NOISE.shape, *((a*1.1+o+.5*t)*size/8 for a, o in zip((y, x, z), (3.1, 5.7, 1.9))))(NOISE)-.5
    y, x = y+.55*warp, x-.55*warp
    shape = lumps(1.45, .26, (.3, 2.2, 4.1))*.56+lumps(3.1, .30, (6.2, 1.4, 3.3))*.28+lumps(6.6, .34, (2.6, 7.1, 5.2))*.16
    body = .47+.12*t-r+1.05*(shape-.42)
    wear = lumps(4.4, .2, (4.4, 3.8, .6))
    d = smoothstep(0, .20+.34*t, body-(.42*t*t)*wear)*(1-.55*t)
    # Thin towards the rim. Puffs with an edge read as a pile of balls.
    d *= smoothstep(.98, .22, r)
    # Sunlight from the upper left, one shear per layer towards it.
    shadow, above = np.zeros_like(d), np.zeros_like(d[0])
    for j in range(N-1, -1, -1):
        shadow[j] = above
        above = np.roll(above+d[j], (0 if j % 2 else 1, 0 if j % 3 else 1), (0, 1))*.985
    light = .20+.80*np.exp(-shadow*.075)
    clear, sum_, cover = np.ones_like(d[..., 0]), 0, 0
    for k in range(N-1, -1, -1):
        a = 1-np.exp(-d[..., k]*.062)
        sum_ = sum_+clear*a*light[..., k]
        cover = cover+clear*a
        clear = clear*(1-a)
    shade = sum_/np.maximum(cover, 1e-3)
    return np.clip(shrink(shade, 128, 128), 0, 1), np.clip(shrink(cover, 128, 128), 0, 1)


def smoke():
    rng = np.random.default_rng(94)
    # Smooth periodic noise, eight lumps to the edge.
    raw = np.fft.rfftn(rng.standard_normal((96, 96, 96)))
    k = np.meshgrid(np.fft.fftfreq(96)*96, np.fft.fftfreq(96)*96, np.fft.rfftfreq(96)*96, indexing='ij')
    length = np.sqrt(sum(a*a for a in k))
    field = np.fft.irfftn(raw*np.exp(-((length-8)/3.4)**2), (96, 96, 96), (0, 1, 2))
    noise = np.clip(.5+field/field.std()*.21, 0, 1).astype(np.float32)
    with Pool(6, share, (noise,)) as pool:
        frames = pool.map(smoke_frame, range(FRAMES))
    low, high = np.quantile(np.concatenate([l[c > .5] for l, c in frames]), (.01, .99))
    return [(np.clip(.44+.56*(l-low)/(high-low), 0, 1), c) for l, c in frames]


def sheet(frames, name, preview):
    h, w = frames[0][0].shape
    rgba = np.zeros((ROWS*h, COLUMNS*w, 4), np.uint8)
    for n, (light, cover) in enumerate(frames):
        r, c = divmod(n, COLUMNS)
        cell = rgba[r*h:(r+1)*h, c*w:(c+1)*w]
        cell[..., :3] = (light[::-1, :, None]*255).round()
        cell[..., 3] = (cover[::-1]*255).round()
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT/f'{name}.webp'
    # Colour under clear texels keeps bilinear edges free of dark seams.
    Image.fromarray(rgba, 'RGBA').save(path, quality=82, alpha_quality=88, method=6, exact=True)
    print(path, rgba.shape[1], 'x', rgba.shape[0], path.stat().st_size//1024, 'KiB')
    if preview:
        ground = Image.new('RGBA', (rgba.shape[1], rgba.shape[0]), (58, 66, 74, 255))
        ground.alpha_composite(Image.fromarray(rgba, 'RGBA'))
        ground.convert('RGB').save(Path(preview)/f'{name}-preview.jpg', quality=88)


if __name__ == '__main__':
    preview = sys.argv[sys.argv.index('--preview')+1] if '--preview' in sys.argv else None
    wanted = [a for a in sys.argv[1:] if a in ('flame', 'smoke')] or ['flame', 'smoke']
    if 'flame' in wanted:
        sheet(flame(), 'flame', preview)
    if 'smoke' in wanted:
        sheet(smoke(), 'smoke', preview)
