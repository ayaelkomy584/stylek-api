#!/usr/bin/env python3
"""Walk the app on a booted simulator and photograph each screen.

Why a script and not a list of taps: the coordinates of a Flutter screen are not
stable between builds, and a wrong tap silently photographs the wrong thing. So
every step finds its target by its accessibility label in the tree iOS reports,
taps its centre, waits, and photographs the result. When a label is not there the
step says so and the picture is taken anyway, because a screen that did not open
is a finding, not a failure to hide.

Usage: sim_drive.py <udid> <output-dir>
"""
import json
import subprocess
import sys
import time


def run(*args, check=False):
    return subprocess.run(args, capture_output=True, text=True, check=check)


def describe(udid):
    """Every element on screen, with its frame, as iOS reports it."""
    out = run("idb", "ui", "describe-all", "--udid", udid, "--json")
    if out.returncode != 0:
        print(f"  describe-all failed: {out.stderr.strip()[:200]}")
        return []
    try:
        tree = json.loads(out.stdout)
    except json.JSONDecodeError:
        print("  describe-all returned something that is not JSON")
        return []
    return tree if isinstance(tree, list) else tree.get("elements", [])


def label_of(node):
    for key in ("AXLabel", "AXValue", "AXTitle", "label", "value"):
        value = node.get(key)
        if isinstance(value, str) and value.strip():
            return value.strip()
    return ""


def find(elements, wanted):
    """The first element whose label contains any of the wanted strings."""
    for element in elements:
        text = label_of(element)
        if not text:
            continue
        for candidate in wanted:
            if candidate in text:
                return element, text
    return None, None


def centre(element):
    frame = element.get("frame") or element.get("AXFrame") or {}
    x = frame.get("x", 0)
    y = frame.get("y", 0)
    w = frame.get("width", 0)
    h = frame.get("height", 0)
    return int(x + w / 2), int(y + h / 2)


def tap(udid, x, y):
    out = run("idb", "ui", "tap", "--udid", udid, str(x), str(y))
    if out.returncode != 0:
        print(f"  tap failed: {out.stderr.strip()[:160]}")
        return False
    return True


def shot(udid, path):
    out = run("xcrun", "simctl", "io", udid, "screenshot", path)
    print(f"  photographed {path}" if out.returncode == 0 else f"  screenshot failed: {out.stderr.strip()[:160]}")


def step(udid, outdir, number, name, targets, wait=4.0):
    """Find one of the targets, tap it, wait, photograph. Always photographs."""
    elements = describe(udid)
    print(f"{number} {name}: {len(elements)} elements on screen")
    element, text = find(elements, targets)
    if element is None:
        print(f"  none of {targets} is on screen; photographing what is")
    else:
        x, y = centre(element)
        print(f"  tapping {text!r} at {x},{y}")
        tap(udid, x, y)
    time.sleep(wait)
    shot(udid, f"{outdir}/{number}-{name}.png")


def main() -> int:
    if len(sys.argv) < 3:
        print("usage: sim_drive.py <udid> <output-dir>", file=sys.stderr)
        return 2
    udid, outdir = sys.argv[1], sys.argv[2]

    # The first thing a guest sees, before anything is tapped.
    time.sleep(8)
    shot(udid, f"{outdir}/00-first-open.png")

    # Leave the announcement sheet the way a customer would: by browsing.
    step(udid, outdir, "01", "home", ["اتفرج الأول", "Browse", "اتفرج"], wait=6)
    # The home's own tabs, which are the app's spine.
    step(udid, outdir, "02", "discover", ["اكتشف", "Discover"], wait=5)
    step(udid, outdir, "03", "bookings", ["حجوزاتي", "My bookings", "حجوزات"], wait=5)
    step(udid, outdir, "04", "account", ["حسابي", "Account", "حساب"], wait=5)
    # Back to the home, then into the first centre if there is one.
    step(udid, outdir, "05", "home-again", ["الرئيسية", "Home", "ستايلك"], wait=5)
    step(udid, outdir, "06", "centre", ["صالون", "مركز", "حلاقة", "Salon"], wait=6)

    # Everything the tree showed at the end, so the report can say what was
    # actually on screen rather than what was expected.
    elements = describe(udid)
    with open(f"{outdir}/final-tree.json", "w") as handle:
        json.dump(elements, handle, ensure_ascii=False, indent=1)
    print(f"final tree: {len(elements)} elements written")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
