import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import { createKernel, readDistroHeader } from "unkernel/node";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const imageId = fs.readFileSync(path.resolve(__dirname, "image-version"), "utf8").trim();
const distroPath = path.resolve(__dirname, `../public/distros/debian-${imageId}.erofs`);

const stat = fs.statSync(distroPath);
const head = Buffer.alloc(136);
const fd = fs.openSync(distroPath, "r");
try {
  fs.readSync(fd, head, 0, head.length, 0);
} finally {
  fs.closeSync(fd);
}
const header = readDistroHeader(new Uint8Array(head), stat.size);
if (!header || header.distro !== "debiantrixie" || header.image !== imageId || header.size !== stat.size || header.prefetch <= 0 || header.background <= header.prefetch) {
  throw new Error(`Invalid or missing KWDISTRO header: ${JSON.stringify(header)}`);
}
console.log("KWDISTRO header:", header);
console.log("Booting", distroPath);
const t0 = Date.now();
const vm = await createKernel({ distro: distroPath });

try {
  const checks = [
    ["os & tools", [
      "set -o pipefail",
      'grep -E "^(PRETTY_NAME|VERSION_CODENAME)=" /etc/os-release',
      "hostname",
      "bash --version | head -n 1",
      "cowsay -f blowfish 'ok' | head -n 1",
      "cowsay -f kitty 'ok' | head -n 1",
      "cowsay -f llama 'ok' | head -n 1",
      "which sl vim vi less man info gawk sestatus sudo su",
      "sestatus | grep -i disabled",
      "man -w ls",
      "whatis ls | grep -i directory",
      "info --output=- ls | head -n 5 | grep -i ls",
      "bash -n /etc/profile.d/01-overlord.sh && bash -n /etc/bash.bashrc",
    ].join(" && ")],
    ["auth helper valid & invalid", [
      "printf 'overlord0\\n' | /usr/local/sbin/overlord-auth overlord0",
      "printf 'disabled\\n' | /usr/local/sbin/overlord-auth overlord4",
      "printf '7h3 pr1nc355 15 1n 4n07h3r c457l3!\\n' | /usr/local/sbin/overlord-auth overlord11",
      "! (printf 'wrongpass\\n' | /usr/local/sbin/overlord-auth overlord0)",
    ].join(" && ")],
    ["overlord0 & overlord1 files", [
      "su -s /bin/bash overlord0 -c 'cat /home/overlord0/README | head -n 1'",
      "su -s /bin/bash overlord1 -c 'cat /home/overlord1/.README | head -n 1'",
    ].join(" && ")],
    ["overlord11 & overlord12 find", [
      "su -s /bin/bash overlord11 -c 'find /etc/challenges2 -name trapped 2>/dev/null | grep trapped'",
      "test \"$(su -s /bin/bash overlord12 -c 'find / -type f -user overlord12 -size 41c 2>/dev/null')\" = /usr/lib/systemd/user/timers.target.wants/torch",
    ].join(" && ")],
    ["overlord14 sudo", [
      "su -s /bin/bash overlord14 -c 'sudo -l | grep runme.sh'",
    ].join(" && ")],
    ["overlord15 hall of victory", [
      "su -s /bin/bash overlord15 -c 'test -w \"/challenges/Hall of Victory\" && echo ok'",
    ].join(" && ")],
  ];

  for (const [name, cmd] of checks) {
    const res = await vm.exec("/bin/bash", ["-lc", cmd]);
    console.log(`\n[${name}] exitCode=${res.exitCode}`);
    if (res.stdout.trim()) console.log(res.stdout.trim());
    if (res.stderr.trim()) console.error("[stderr]", res.stderr.trim());
    if (res.exitCode !== 0 || res.stderr.trim()) {
      throw new Error(`Smoke test failed at: ${name}`);
    }
  }

  console.log(`\n--- All Overlord VM smoke tests passed in ${Date.now() - t0} ms ---`);
} finally {
  await vm.stop();
}
