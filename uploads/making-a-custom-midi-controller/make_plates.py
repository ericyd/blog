"""Build top (switch) plate and bottom plate DXFs for a 2-octave rotated-2u MIDI keyboard.

Units: mm. Origin = front-left plate corner. +X right, +Y toward the back (away from player).
"""
import math
import os
import ezdxf
from shapely.geometry import Polygon, Point, box
from shapely.ops import unary_union

U = 19.05
KEY_U = float(os.environ.get("KEY_U", "2.25"))  # length of the white and black keycaps, in units
SUFFIX = f" {KEY_U:g}u"  # hole-size tag appended below
M = 8.0                      # border around key area
W = M + 1.25 * U + 15 * U + M  # 325.5625
D = M + 2 * KEY_U * U + M      # 2 rows of KEY_U-long keys
R_CORNER = 3.0
HOLE_D = float(os.environ.get("HOLE_D", "2.7"))  # 2.7 = clearance for M2.5 screws; 2.2 for M2
if HOLE_D != 2.2:
    SUFFIX += " M2.5 holes" if HOLE_D == 2.7 else f" {HOLE_D:g}mm holes"

# Cherry-spec 2u switch + stabilizer combined cutout (swillkb kb_builder, stab type 1, kerf 0).
CHERRY_2U = [
    (7, -7), (7, -4.73), (8.575, -4.73), (8.575, -5.53), (15.225, -5.53),
    (15.225, -2.3), (16.1, -2.3), (16.1, 0.5), (15.225, 0.5), (15.225, 6.77),
    (13.6, 6.77), (13.6, 7.97), (10.3, 7.97), (10.3, 6.77), (8.575, 6.77),
    (8.575, 5.97), (7, 5.97), (7, 7), (-7, 7), (-7, 5.97), (-8.575, 5.97),
    (-8.575, 6.77), (-10.3, 6.77), (-10.3, 7.97), (-13.6, 7.97), (-13.6, 6.77),
    (-15.225, 6.77), (-15.225, 0.5), (-16.1, 0.5), (-16.1, -2.3), (-15.225, -2.3),
    (-15.225, -5.53), (-8.575, -5.53), (-8.575, -4.73), (-7, -4.73), (-7, -7),
]
SQUARE_1U = [(7, -7), (7, 7), (-7, 7), (-7, -7)]


def rot90(pts):
    # rotate 90 deg CCW: stabilizer housings move from left/right to front/back
    return [(-y, x) for x, y in pts]


def place(pts, cx, cy):
    return [(round(cx + x, 4), round(cy + y, 4)) for x, y in pts]


key_area_x0 = M + 1.25 * U
white_y = M + KEY_U * U / 2
black_y = M + KEY_U * U + KEY_U * U / 2
whites = [key_area_x0 + U * i + U / 2 for i in range(15)]
black_after = [0, 1, 3, 4, 5, 7, 8, 10, 11, 12]   # boundaries C-D, D-E, F-G, G-A, A-B per octave
empty_after = [2, 6, 9, 13]                          # E-F and B-C gaps (no black key)
blacks = [key_area_x0 + U * (i + 1) for i in black_after]
octave_keys = [(M + U / 2, M + U / 2), (M + U / 2, M + 1.5 * U)]

cutouts = []
labels = []
for i, x in enumerate(whites):
    cutouts.append(place(rot90(CHERRY_2U), x, white_y)); labels.append(("W", x, white_y))
for x in blacks:
    cutouts.append(place(rot90(CHERRY_2U), x, black_y)); labels.append(("B", x, black_y))
for (x, y) in octave_keys:
    cutouts.append(place(SQUARE_1U, x, y)); labels.append(("O", x, y))

holes = [(4, 4), (W / 2, 4), (W - 4, 4), (4, D - 4), (W / 2, D - 4), (W - 4, D - 4)]
holes += [(key_area_x0 + U * (i + 1), black_y) for i in empty_after]


def outline_points():
    return [(0, 0), (W, 0), (W, D), (0, D)]


def add_rounded_rect(msp):
    r = R_CORNER
    b = math.tan(math.radians(90) / 4)  # bulge for a 90-degree arc
    pts = [
        (r, 0, 0), (W - r, 0, b), (W, r, 0), (W, D - r, b),
        (W - r, D, 0), (r, D, b), (0, D - r, 0), (0, r, b),
    ]
    msp.add_lwpolyline([(x, y, 0, 0, bb) for x, y, bb in pts], format="xyseb", close=True)


def build(path, with_switches):
    doc = ezdxf.new("R2010")
    doc.header["$INSUNITS"] = 4  # millimeters
    msp = doc.modelspace()
    add_rounded_rect(msp)
    for (x, y) in holes:
        msp.add_circle((x, y), HOLE_D / 2)
    if with_switches:
        for c in cutouts:
            msp.add_lwpolyline(c, close=True)
    doc.saveas(path)


# ---- geometry checks ----
plate = box(0, 0, W, D)
polys = [Polygon(c) for c in cutouts]
hole_polys = [Point(h).buffer(HOLE_D / 2, 64) for h in holes]
allp = polys + hole_polys
min_gap = min(a.distance(b) for i, a in enumerate(allp) for b in allp[i + 1:])
min_edge = min(plate.exterior.distance(p) for p in allp)
assert all(plate.contains(p) for p in allp)
print(f"plate {W:.2f} x {D:.2f} mm")
print(f"cutouts: {len(cutouts)}  holes: {len(holes)}")
print(f"min gap between features: {min_gap:.2f} mm, min distance to plate edge: {min_edge:.2f} mm")

if __name__ == "__main__":
    import sys
    out = sys.argv[1]
    build(f"{out}/MIDI keyboard top plate{SUFFIX}.dxf", True)
    build(f"{out}/MIDI keyboard bottom plate{SUFFIX}.dxf", False)

    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    fig, axes = plt.subplots(2, 1, figsize=(13, 8.5))
    for ax, title, sw in [(axes[0], "Top plate (switch plate)", True), (axes[1], "Bottom plate", False)]:
        ax.plot(*plate.exterior.xy, color="k", lw=0.8)
        for h in hole_polys:
            ax.fill(*h.exterior.xy, color="#c0392b")
        if sw:
            for p, (kind, x, y) in zip(polys, labels):
                col = {"W": "#888", "B": "#222", "O": "#2e86c1"}[kind]
                ax.fill(*p.exterior.xy, color=col, alpha=0.85)
        ax.set_aspect("equal"); ax.set_title(title + "   (front edge at bottom)")
        ax.set_xlim(-5, W + 5); ax.set_ylim(-5, D + 5)
    plt.tight_layout()
    plt.savefig(f"{out}/plates preview{SUFFIX}.png", dpi=130)
    print("written")
