/*
 * Read-only: predict the token (and pair) address before deploying.
 * CREATE address depends only on (deployer, nonce) — knowable in advance.
 *   npx hardhat run scripts/predict-address.js --network robinhood
 */
const { ethers } = require("hardhat");

const DEPLOYER = "0x37bC439DB141897a56bf8988F8c844639E50c5dD";
const FACTORY = "0x8bcEaA40B9AcdfAedF85AdF4FF01F5Ad6517937f";
const WETH = "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73";

async function main() {
  const nonce = await ethers.provider.getTransactionCount(DEPLOYER);
  const bal = await ethers.provider.getBalance(DEPLOYER);
  console.log("Deployer:", DEPLOYER);
  console.log("Balance :", ethers.formatEther(bal), "ETH");
  console.log("Nonce   :", nonce, nonce === 0 ? "(fresh ✓)" : "(NOT fresh — token will be at nonce " + nonce + ")");

  const tokenAddr = ethers.getCreateAddress({ from: DEPLOYER, nonce });
  console.log("\nPredicted TOKEN address:", tokenAddr);

  // Pair address is CREATE2; computable only if the factory exposes its pair init-code hash.
  try {
    const f = new ethers.Contract(FACTORY, ["function INIT_CODE_PAIR_HASH() view returns (bytes32)"], ethers.provider);
    const initHash = await f.INIT_CODE_PAIR_HASH();
    const [t0, t1] =
      tokenAddr.toLowerCase() < WETH.toLowerCase() ? [tokenAddr, WETH] : [WETH, tokenAddr];
    const salt = ethers.keccak256(ethers.solidityPacked(["address", "address"], [t0, t1]));
    const pair = ethers.getCreate2Address(FACTORY, salt, initHash);
    console.log("Predicted PAIR  address:", pair);
  } catch {
    console.log("Predicted PAIR  address: (factory has no INIT_CODE_PAIR_HASH getter — will read post-deploy)");
  }
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
