/*
 * Read-only sanity check that .env is loaded and the PRIVATE_KEY derives to the
 * expected deployer. The private key itself is NEVER printed.
 *   npx hardhat run scripts/check-env.js --network robinhood
 */
const { ethers } = require("hardhat");

const EXPECTED = "0x37bC439DB141897a56bf8988F8c844639E50c5dD";

async function main() {
  const signers = await ethers.getSigners();
  if (signers.length === 0) {
    console.log("PRIVATE_KEY not loaded (no signer). Is .env in the project root with PRIVATE_KEY set?");
    return;
  }
  const addr = signers[0].address;
  const match = addr.toLowerCase() === EXPECTED.toLowerCase();
  console.log("Loaded deployer from .env:", addr);
  console.log("Matches expected wallet:  ", match ? "YES - correct wallet" : "NO - WRONG KEY/WALLET");
  const nonce = await ethers.provider.getTransactionCount(addr);
  const bal = await ethers.provider.getBalance(addr);
  console.log("Balance:", ethers.formatEther(bal), "ETH | Nonce:", nonce);
  console.log("(Private key is never printed - only the derived public address.)");
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
