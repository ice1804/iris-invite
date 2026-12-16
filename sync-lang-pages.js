// Copy index.html to lo/, zh/, and en/. Subpages use <base href="../">
// so images, music, and video still load from the site root on both
// GitHub Pages (/iris-invite/) and a domain root such as InfinityFree.
const fs = require("fs");
const path = require("path");

const root = __dirname;
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
if (!html.includes('id="lang-switch"')) throw new Error("index.html missing language switcher");
if (html.includes("<base ")) throw new Error("root index.html must not include a base tag");
const needle = '<meta charset="utf-8">';
if (!html.includes(needle)) throw new Error("charset meta missing");
const langHtml = html.replace(needle, needle + '\n  <base href="../">');
for (const code of ["lo", "zh", "en"]) {
  const dir = path.join(root, code);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "index.html"), langHtml);
  console.log("Wrote " + code + "/index.html");
}
