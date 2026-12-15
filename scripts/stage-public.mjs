import { cp, mkdir, rm } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const publicDir = path.join(root, "public");
await mkdir(publicDir, { recursive: true });
await cp(path.join(root, "index.html"), path.join(publicDir, "invitation.html"));
const images = path.join(publicDir, "images");
await rm(images, { recursive: true, force: true });
await cp(path.join(root, "images"), images, { recursive: true });
console.log("staged invitation and images");
