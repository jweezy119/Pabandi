FROM rust:1.100-bookworm AS build
WORKDIR /app
COPY Cargo.toml Cargo.lock ./
COPY src ./src
RUN cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/target/release/pabandi-x402-mcp /usr/local/bin/pabandi-x402-mcp
ENV BIND_ADDR=0.0.0.0:8090
EXPOSE 8090
ENTRYPOINT ["pabandi-x402-mcp"]
