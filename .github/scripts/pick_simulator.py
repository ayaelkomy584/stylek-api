#!/usr/bin/env python3
"""Print the newest available iPhone simulator's UDID, or nothing.

Kept out of the workflow file because a heredoc inside a YAML block scalar has to
be indented to survive, and an indented Python script is a trap for the next
person who edits it.
"""
import json
import subprocess
import sys


def main() -> int:
    raw = subprocess.run(
        ["xcrun", "simctl", "list", "devices", "available", "--json"],
        capture_output=True,
        text=True,
        check=True,
    ).stdout
    devices = json.loads(raw).get("devices", {})
    best = None
    for runtime, entries in devices.items():
        if "iOS" not in runtime:
            continue
        for entry in entries:
            if not entry.get("isAvailable"):
                continue
            name = entry.get("name", "")
            if not name.startswith("iPhone"):
                continue
            # The SE is a 750x1334 shape from 2022: real, but not what he holds.
            if "SE" in name:
                continue
            # Newest runtime first, then the highest model name: an iPhone 17 is
            # a better picture of the product than an iPhone SE from 2020.
            key = (runtime, name)
            if best is None or key > best[0]:
                best = (key, entry["udid"], name, runtime)
    if not best:
        print("no iPhone simulator is available", file=sys.stderr)
        return 1
    print(best[1])
    print(f"# {best[2]} on {best[3]}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
