"""Extract only immutable inspection inputs from a checksum-verified CF droplet."""

from pathlib import Path, PurePosixPath
import os
import sys
import tarfile


def extract(archive: str, destination: str) -> None:
    root = Path(destination)
    root.mkdir(mode=0o700, parents=True, exist_ok=False)
    with tarfile.open(archive, "r:gz") as source:
        selected = []
        total = 0
        for member in source:
            path = PurePosixPath(member.name)
            if path.is_absolute() or ".." in path.parts:
                raise ValueError("Unsafe droplet path")
            parts = path.parts
            if len(parts) < 2 or parts[0] != "app" or parts[1] not in (
                "inspection", "retained-inspection", "retained-runners.json"
            ):
                continue
            if member.issym():
                # npm workspace links are outside the fingerprinted zod subtree.
                # The inspection only needs the real package files, never these links.
                workspace_links = {
                    ("node_modules", "@lzc", "contracts"): "../../packages/contracts",
                    ("node_modules", "@lzc", "worker"): "../../apps/worker",
                }
                relative = parts[2:] if parts[1] == "inspection" else parts[3:]
                if workspace_links.get(relative) == member.linkname:
                    continue
                raise ValueError("Inspection links and special files are forbidden")
            if not (member.isdir() or member.isfile()) or member.islnk():
                raise ValueError("Inspection links and special files are forbidden")
            total += member.size
            if total > 12 * 1024**3 or len(selected) >= 100000:
                raise ValueError("Inspection archive exceeds extraction budget")
            selected.append(member)
        if not any(PurePosixPath(m.name).parts[:2] == ("app", "inspection") for m in selected):
            raise ValueError("Current inspection package is missing")
        source.extractall(root, members=selected, filter="data")
        # These are private, immutable public package inputs. Remove historical
        # group/other write bits before they can become a verified shared donor.
        for directory, _, files in os.walk(root, topdown=False):
            for name in files:
                path = Path(directory) / name
                path.chmod(path.stat().st_mode & 0o755)
            path = Path(directory)
            path.chmod(path.stat().st_mode & 0o755)


if __name__ == "__main__":
    extract(*sys.argv[1:])
