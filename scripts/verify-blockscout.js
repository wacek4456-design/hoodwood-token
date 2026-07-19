/*
 * Verify the deployed contract on Blockscout via its legacy Etherscan-compatible
 * API (standard-json-input). Avoids hardhat-verify's Etherscan-v2 quirks.
 * Publishes source only (no key, no funds). Run after `npx hardhat compile`:
 *   node scripts/verify-blockscout.js
 */
const fs = require("fs");
const path = require("path");

const ADDRESS = "0x175acC573dDd8DdE6f4B46B3B3cA1a14b40410a8";
const ROUTER = "0x89e5DB8B5aA49aA85AC63f691524311AEB649eba";
const API = "https://robinhoodchain.blockscout.com/api";
const CONTRACT = "contracts/HoodwoodToken.sol:HoodwoodToken";

function findBuildInfo() {
  const dir = path.join(__dirname, "..", "artifacts", "build-info");
  const files = fs.readdirSync(dir).filter((f) => f.endsWith(".json"));
  for (const f of files) {
    const bi = JSON.parse(fs.readFileSync(path.join(dir, f)));
    const c = bi.output && bi.output.contracts && bi.output.contracts["contracts/HoodwoodToken.sol"];
    if (c && c.HoodwoodToken) return bi;
  }
  throw new Error("build-info with HoodwoodToken not found — run `npx hardhat compile` first");
}

const V2 = "https://robinhoodchain.blockscout.com/api/v2/smart-contracts/" + ADDRESS;

async function isVerified() {
  const r = await fetch(V2);
  if (!r.ok) return false;
  const j = await r.json();
  return !!j.is_verified;
}

async function main() {
  const bi = findBuildInfo();
  const compilerversion = "v" + bi.solcLongVersion; // e.g. v0.8.26+commit.8a97fa7a
  const sourceCode = JSON.stringify(bi.input);
  const constructorArgs = "0x000000000000000000000000" + ROUTER.slice(2).toLowerCase();
  console.log("compiler:", compilerversion);

  if (await isVerified()) {
    console.log("=> Already verified.");
    return;
  }

  const fd = new FormData();
  fd.append("compiler_version", compilerversion);
  fd.append("license_type", "mit");
  fd.append("autodetect_constructor_args", "false");
  fd.append("constructor_args", constructorArgs);
  fd.append("files[0]", new Blob([sourceCode], { type: "application/json" }), "input.json");

  const res = await fetch(V2 + "/verification/via/standard-input", { method: "POST", body: fd });
  const txt = await res.text();
  console.log("Submit HTTP", res.status, "-", txt.slice(0, 200));

  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 4000));
    if (await isVerified()) {
      console.log(`  [${i}] VERIFIED`);
      console.log("\nDone: https://robinhoodchain.blockscout.com/address/" + ADDRESS + "?tab=contract");
      return;
    }
    console.log(`  [${i}] not yet...`);
  }
  console.log("Timed out waiting for verification; check the explorer.");
}

main().catch((e) => {
  console.error(e.message || e);
  process.exit(1);
});
