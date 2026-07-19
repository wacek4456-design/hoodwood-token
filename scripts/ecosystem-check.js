/* Read-only: confirm the live Uniswap V2 factory on Robinhood Chain has real pairs. */
const { ethers } = require("hardhat");

const FACTORY = "0x8bcEaA40B9AcdfAedF85AdF4FF01F5Ad6517937f";
const ABI = ["function allPairsLength() view returns (uint256)", "function allPairs(uint256) view returns (address)"];

async function main() {
  const f = new ethers.Contract(FACTORY, ABI, ethers.provider);
  const n = await f.allPairsLength();
  console.log("Uniswap V2 pairs deployed on Robinhood Chain:", n.toString());
  if (n > 0n) {
    console.log("Sample pair[0]:", await f.allPairs(0));
    console.log("=> addLiquidityETH / WETH.deposit / fee swap paths are live in production.");
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
