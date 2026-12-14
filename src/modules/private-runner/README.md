# Private runner pool

[Deutsch](README.de.md)

Creates 1–16 Ubuntu AMD64 hosts, private interfaces, a management security group
and a public SSH key pair in an SNA project. Provide one routed network, one
subnet prefix or one prefix length. The project must carry the selected
`networkArea` label. The first host keeps its original name when scaling out.
Drain the highest numbered hosts before scaling in.

The platform root creates the project with `private_runner_pools`. For an
existing project use [the separate root and registration guide](../../../private-runner/README.md).
Keep registration tokens out of OpenTofu. The output lists hosts and project,
region and SNA IDs. Check Git availability and Kubernetes access separately.
