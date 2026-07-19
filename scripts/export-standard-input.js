/*
 * Export the exact Standard JSON Input + settings for manual Blockscout UI
 * verification (Verify & Publish -> Solidity (Standard JSON Input)).
 *   node scripts/export-standard-input.js
 */
const fs = require("fs");
const path = require("path");

const ADDRESS = "0x175acC573dDd8DdE6f4B46B3B3cA1a14b40410a8";
const ROUTER = "0x89e5DB8B5aA49aA85AC63f691524311AEB649eba";

function findBuildInfo() {
  const dir = path.join(__dirname, "..", "artifacts", "build-info");
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json"))) {
    const bi = JSON.parse(fs.readFileSync(path.join(dir, f)));
    const c = bi.output && bi.output.contracts && bi.output.contracts["contracts/HoodwoodToken.sol"];
    if (c && c.HoodwoodToken) return bi;
  }
  throw new Error("run `npx hardhat compile` first");
}

const bi = findBuildInfo();
const outDir = path.join(__dirname, "..", "verification");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "standard-input.json"), JSON.stringify(bi.input, null, 2));

const constructorArgs = "0x000000000000000000000000" + ROUTER.slice(2).toLowerCase();
const info = [
  "HOODWOOD ($HWD) — Blockscout verification inputs",
  "",
  "Explorer page: https://robinhoodchain.blockscout.com/address/" + ADDRESS + "?tab=contract",
  "",
  "Verification method : Solidity (Standard JSON Input)",
  "Upload file         : verification/standard-input.json",
  "Contract address    : " + ADDRESS,
  "Contract name       : HoodwoodToken",
  "Compiler version    : v" + bi.solcLongVersion,
  "EVM version         : paris  (already inside the JSON)",
  "Optimization        : enabled, 200 runs (already inside the JSON)",
  "License             : MIT",
  "Constructor args    : " + constructorArgs,
  "  (ABI-encoded single address = the Uniswap V2 Router)",
].join("\n");
fs.writeFileSync(path.join(outDir, "INFO.txt"), info + "\n");

console.log(info);
console.log("\nWrote verification/standard-input.json and verification/INFO.txt");
