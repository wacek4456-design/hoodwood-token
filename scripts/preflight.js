/*
 * Read-only preflight against LIVE Robinhood Chain. No key, no funds, no state changes.
 * Confirms the router address baked into deploy.js is real and consistent before we spend gas.
 *   npx hardhat run scripts/preflight.js --network robinhood
 */
const { ethers } = require("hardhat");

const EXPECT = {
  chainId: 4663n,
  router: "0x89e5DB8B5aA49aA85AC63f691524311AEB649eba",
  factory: "0x8bcEaA40B9AcdfAedF85AdF4FF01F5Ad6517937f",
  weth: "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73",
};

const eq = (a, b) => a.toLowerCase() === b.toLowerCase();

async function main() {
  const net = await ethers.provider.getNetwork();
  console.log("Connected chainId:", net.chainId.toString());
  if (net.chainId !== EXPECT.chainId) throw new Error(`wrong chain: got ${net.chainId}, want ${EXPECT.chainId}`);

  const code = await ethers.provider.getCode(EXPECT.router);
  console.log("Router bytecode:", code === "0x" ? "MISSING ✗" : `${(code.length - 2) / 2} bytes ✓`);
  if (code === "0x") throw new Error("router has no code on this chain");

  const router = await ethers.getContractAt("IUniswapV2Router02", EXPECT.router);
  const factory = await router.factory();
  const weth = await router.WETH();
  console.log("router.factory():", factory, eq(factory, EXPECT.factory) ? "OK ✓" : "MISMATCH ✗");
  console.log("router.WETH():   ", weth, eq(weth, EXPECT.weth) ? "OK ✓" : "MISMATCH ✗");
  if (!eq(factory, EXPECT.factory) || !eq(weth, EXPECT.weth)) throw new Error("router does not match expected factory/WETH");

  const wethCode = await ethers.provider.getCode(weth);
  console.log("WETH bytecode:  ", wethCode === "0x" ? "MISSING ✗" : `${(wethCode.length - 2) / 2} bytes ✓`);

  const fee = await ethers.provider.getFeeData();
  console.log("gasPrice:", ethers.formatUnits(fee.gasPrice ?? 0n, "gwei"), "gwei");
  console.log("\nPreflight OK — router/factory/WETH are live and consistent on Robinhood Chain.");
}

main().catch((e) => {
  console.error("PREFLIGHT FAILED:", e.message);
  process.exit(1);
});
