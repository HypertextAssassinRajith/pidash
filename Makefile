BINARY := pidash
DIST_DIR := dist
LDFLAGS := -s -w

.PHONY: help dev build build-pi build-pi-arm32 test clean

help:
	@echo "Targets:"
	@echo "  make dev            - Run locally in mock mode on http://127.0.0.1:9090"
	@echo "  make build          - Build for current OS/arch"
	@echo "  make build-pi       - Cross-compile static binary for Raspberry Pi 64-bit (linux/arm64)"
	@echo "  make build-pi-arm32 - Cross-compile static binary for Raspberry Pi 32-bit (linux/arm v7)"
	@echo "  make test           - Run Go unit tests"
	@echo "  make clean          - Remove dist/ artifacts"

dev:
	go run ./cmd/pidash -mock -listen 127.0.0.1:9090

build:
	mkdir -p $(DIST_DIR)
	go build -ldflags="$(LDFLAGS)" -o $(DIST_DIR)/$(BINARY) ./cmd/pidash

build-pi:
	mkdir -p $(DIST_DIR)
	CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -ldflags="$(LDFLAGS)" -o $(DIST_DIR)/$(BINARY)-linux-arm64 ./cmd/pidash
	@ls -lh $(DIST_DIR)/$(BINARY)-linux-arm64

build-pi-arm32:
	mkdir -p $(DIST_DIR)
	CGO_ENABLED=0 GOOS=linux GOARCH=arm GOARM=7 go build -ldflags="$(LDFLAGS)" -o $(DIST_DIR)/$(BINARY)-linux-armv7 ./cmd/pidash
	@ls -lh $(DIST_DIR)/$(BINARY)-linux-armv7

test:
	go test -v -race ./...

clean:
	rm -rf $(DIST_DIR)
