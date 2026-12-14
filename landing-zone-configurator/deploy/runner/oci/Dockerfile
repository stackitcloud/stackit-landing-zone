FROM ubuntu:22.04@sha256:b000e69a50ff940390233025e7a337fb8469b509e2334fa4d018ac30f3e18cdb
WORKDIR /home/vcap/app
COPY --chown=10001:10001 runner/ ./
# The unchanged hosted worker reads runner.tfrc with the CF provider path.
RUN mkdir -p /etc/ssl/certs \
    && test ! -e accelerator/firewall-image.qcow2 \
    && test ! -e dev-provider-transport.json \
    && ./runtime/bin/node -e 'if (require("./platform-source.json").firewallImageDelivery !== "on-demand-v1") process.exit(1)' \
    && ./runtime/bin/node -p 'require("node:tls").rootCertificates.join("\n")' > /etc/ssl/certs/ca-certificates.crt
ENV HOME=/tmp SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt CHECKPOINT_DISABLE=1 TF_IN_AUTOMATION=true
USER 10001:10001
CMD ["/home/vcap/app/runtime/bin/node", "apps/worker/dist/main.js"]
