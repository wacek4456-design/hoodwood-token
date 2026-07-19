/*
 * Build a Uniswap-standard token list for HOODWOOD, embedding the 256x256 logo
 * as a self-contained data URI (no image hosting needed).
 *   node scripts/make-tokenlist.js
 */
const fs = require("fs");
const path = require("path");

const img = fs.readFileSync(path.join(__dirname, "..", "assets", "HOODWOOD.png"));
const logoURI = "data:image/png;base64," + img.toString("base64");

const list = {
  name: "HOODWOOD Token List",
  timestamp: new Date().toISOString(),
  version: { major: 1, minor: 0, patch: 0 },
  keywords: ["hoodwood", "hwd", "robinhood-chain", "meme"],
  tokens: [
    {
      chainId: 4663,
      address: "0x175acC573dDd8DdE6f4B46B3B3cA1a14b40410a8",
      name: "Hoodwood",
      symbol: "HWD",
      decimals: 18,
      logoURI,
    },
  ],
};

const out = path.join(__dirname, "..", "tokenlist.json");
fs.writeFileSync(out, JSON.stringify(list, null, 2));
console.log("Wrote", out);
console.log("Embedded logo size:", (img.length / 1024).toFixed(1), "KB ->", (logoURI.length / 1024).toFixed(1), "KB base64");
