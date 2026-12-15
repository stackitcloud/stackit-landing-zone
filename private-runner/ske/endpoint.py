"""Validate the pinned Kubernetes endpoint, independently of VM management IPs."""
import ipaddress
import re
import sys


def cluster_endpoint(address, hostname):
    ip = ipaddress.IPv4Address(address)
    if not re.fullmatch(r"[a-z0-9][a-z0-9.-]{1,251}[a-z0-9]", hostname):
        return False
    if ip in ipaddress.ip_network("100.64.0.0/10"):
        # Shared address space is only accepted for managed SKE API endpoints.
        return bool(re.fullmatch(
            r"api\.[a-z0-9-]+\.[a-z0-9-]+\.s\.ske\.eu0[12]\.onstackit\.cloud", hostname
        ))
    return any(ip in ipaddress.ip_network(cidr) for cidr in
               ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))


if __name__ == "__main__":
    if len(sys.argv) != 3 or not cluster_endpoint(*sys.argv[1:]):
        sys.exit("Require a private cluster endpoint and TLS hostname")
