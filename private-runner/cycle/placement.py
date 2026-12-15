"""Resolve a reviewed binding from the named private_runner_routes output."""
import argparse
import json
from pathlib import Path
import sys
from uuid import UUID

from register import validate_hosts


def resolve(routes, binding, cluster_key, project_id, pool_key=None):
    if set(routes) != {"clusters", "pools"}:
        raise ValueError("Supply only the named private_runner_routes output")
    cluster = routes["clusters"].get(cluster_key)
    if not cluster or cluster["project_id"] != str(UUID(project_id)):
        raise ValueError("No matching private cluster in this project")
    area = str(UUID(cluster["network_area_id"]))
    region = cluster["region"]
    if region not in ("eu01", "eu02") or area != cluster["network_area_id"]:
        raise ValueError("Invalid cluster location")
    if "platform" in binding and binding["platform"]["cluster"] != cluster["name"]:
        raise ValueError("Wrong bound cluster")
    if binding.get("area", area) != area:
        raise ValueError("Cannot change bound SNA")
    matches = [
        pool for key, pool in routes["pools"].items()
        if (pool_key is None or pool_key == key)
        and pool["network_area_id"] == area and pool["region"] == region
    ]
    if not matches:
        raise ValueError("No private pool in this region and SNA")
    if len(matches) != 1:
        raise ValueError("Multiple matching pools, select one with --pool")
    pool = matches[0]
    if set(pool) != {"network_area_id", "region", "project_id", "hosts"}:
        raise ValueError("Unexpected pool fields")
    if str(UUID(pool["project_id"])) != pool["project_id"]:
        raise ValueError("Invalid pool project")
    validate_hosts(pool["hosts"])
    if binding.get("pool", pool) != pool:
        raise ValueError("Existing pool differs, review the inventory before rebinding")
    return {**binding, "area": area, "pool": pool}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binding", type=Path)
    parser.add_argument("cluster_key")
    parser.add_argument("project_id")
    parser.add_argument("--pool")
    args = parser.parse_args()
    try:
        result = resolve(json.load(sys.stdin), json.loads(args.binding.read_text()),
                         args.cluster_key, args.project_id, args.pool)
    except (ValueError, KeyError, TypeError, AttributeError, OSError):
        sys.exit("Check the named output, cluster project and binding. For multiple pools specify --pool.")
    print(json.dumps(result, indent=2))
