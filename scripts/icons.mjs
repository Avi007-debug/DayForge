// Renders app icons from the vector mark in src/components/logo.tsx.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";
const src = readFileSync("src/components/logo.tsx", "utf8");
const body = /=> `([\s\S]*?)`;/.exec(src)[1].replaceAll("${c.ink}", "#6B1F3A").replaceAll("${c.gap}", "#FFFFFF");
const svg = (pad, bg, r = 0) => {
  const s = 350 + pad * 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${238 - s / 2} ${339 - s / 2} ${s} ${s}">${bg ? `<rect x="${238 - s / 2}" y="${339 - s / 2}" width="${s}" height="${s}" rx="${r}" fill="#FFFFFF"/>` : ""}${body}</svg>`;
};
mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/icon.svg", svg(20, true, 80));
const png = (name, size, s) => sharp(Buffer.from(s), { density: 300 }).resize(size, size).png().toFile(`public/icons/${name}.png`);
await Promise.all([
  png("icon-192", 192, svg(24, true, 80)), png("icon-512", 512, svg(24, true, 80)),
  png("maskable-512", 512, svg(95, true)), png("apple-touch", 180, svg(45, true)),
]);
// Android's status bar uses only the alpha channel.
await png("badge", 96, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="100 164 276 350"><path fill="#fff" d="M252 170c37 22 52 56 40 88-3 9-9 17-15 24 24 9 45-3 47-30 22 26 30 64 15 108v150H141V392c-24-40-15-88 20-121 42-32 104-38 91-101Z"/></svg>`);
