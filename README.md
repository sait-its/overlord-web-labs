# Overlord Web Labs

A browser-based Linux learning environment for **Overlord** (`overlord0` → `overlord15`), running entirely inside the student's browser tab with no backend SSH server or per-student compute.

It uses the same static browser-VM architecture as `cprg-217-web-labs`:
- **Kernel & Linux userland (`unkernel`):** Boots a real Linux 7.x kernel and Debian 13 (trixie) `aarch64` EROFS root filesystem inside a Web Worker via WebAssembly.
- **Terminal (`ghostty-web`):** WASM-backed `<canvas>` terminal emulator with dynamic PTY resize and adjustable font sizes.
- **Persistent workspace:** Student changes persist across page reloads via OPFS (with IndexedDB fallback and `navigator.locks` single-tab protection).

## Features

- **All 16 Overlord levels (`overlord0`–`overlord15`):** Exact users, passwords, home files, permissions, SELinux config, `/challenges/*`, `/etc/challenges2/*`, `/usr/lib/systemd/.../torch`, sudoers for `overlord14`, `cowsay` + custom cowfiles, `sl`, `man` pages, and `info`.
- **In-browser authentication:** Login form verifies credentials directly against the running VM's `/etc/shadow` (`/usr/local/sbin/overlord-auth`) and spawns an interactive login shell (`bash --login -i`) as that user. Switching users via `su` inside the terminal or via the **Switch User** button both work.
- **Instructions pane & progress bar:** Resizable split-pane per-user instructions parsed from `public/instructions.txt`, level progress bar (`0/15` → `15/15`), gold styling + confetti at `overlord15`.
- **Browser fingerprint & safe recovery:** SHA-256 browser fingerprint modal with one-click copy, **Restart VM**, and confirmation-gated **Factory Reset**.

## Quick Start

### Prerequisites
- **Node.js** `>= 24`
- **Docker** (for building `public/distros/debian-*.erofs`)
- A browser with **WebAssembly JSPI** support (Chrome/Edge 137+, Firefox 153+, Safari 27+)

### Commands

```bash
# 1. Install dependencies
npm install

# 2. Build the Debian trixie (arm64) Overlord EROFS image
npm run build:image

# 3. Run the headless unkernel/node VM smoke tests
npm run test:image

# 4. Start the local dev server (http://127.0.0.1:5173/)
npm run dev

# 5. Build the static production bundle
npm run build
```

## Docker Compose & Kubernetes

```bash
docker compose up --build -d
# Open http://localhost:8080
```

See `compose.yaml`, `deploy/nginx.conf`, `deploy/kubernetes.yaml`, and `build-oci-image.sh` for container and cluster deployment.
