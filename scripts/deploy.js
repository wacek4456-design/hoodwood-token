/*
 * HOODWOOD ($HWD) deploy + fair launch on Robinhood Chain (chainId 4663).
 *
 * Steps performed:
 *   1. Deploy the token (mints 100% of supply to the deployer, creates the pair).
 *   2. Add 100% of supply + LIQUIDITY_ETH to the Uniswap V2 pool.
 *   3. The initial LP tokens are sent straight to the dead address (burned/locked).
 *   4. Enable trading.
 *
 * The deployer never keeps a token allocation (fair launch) and cannot pull the
 * pooled liquidity afterwards (LP is burned). Run with:
 *   npm run deploy
 */
const { ethers } = require("hardhat");

// Uniswap V2 Router02 on Robinhood Chain (verified via Blockscout + Uniswap deployments).
const ROUTER = "0x89e5DB8B5aA49aA85AC63f691524311AEB649eba";
const DEAD = "0x000000000000000000000000000000000000dEaD";

async function main() {
  const liquidityEth = process.env.LIQUIDITY_ETH || "0.054"; // ~$100 at ETH ~$1,866 (2026-07-19)
  const [deployer] = await ethers.getSigners();
  console.log("Deployer:", deployer.address);
  console.log("Deployer ETH balance:", ethers.formatEther(await ethers.provider.getBalance(deployer.address)));

  // 1. Deploy
  const Token = await ethers.getContractFactory("HoodwoodToken");
  const token = await Token.deploy(ROUTER);
  await token.waitForDeployment();
  const tokenAddr = await token.getAddress();
  const pair = await token.uniswapV2Pair();
  const total = await token.TOTAL_SUPPLY();
  console.log("HoodwoodToken:", tokenAddr);
  console.log("Pair:", pair);

  // 2. Approve + 3. Add liquidity with LP burned to dead
  await (await token.approve(ROUTER, total)).wait();
  const router = await ethers.getContractAt("IUniswapV2Router02", ROUTER);
  const deadline = (await ethers.provider.getBlock("latest")).timestamp + 1200;
  console.log(`Adding liquidity: ${ethers.formatUnits(total)} HWD + ${liquidityEth} ETH ...`);
  await (
    await router.addLiquidityETH(tokenAddr, total, 0, 0, DEAD, deadline, {
      value: ethers.parseEther(liquidityEth),
    })
  ).wait();
  console.log("Liquidity added; initial LP burned to dead.");

  // 4. Enable trading
  await (await token.enableTrading()).wait();
  console.log("Trading enabled. Launch complete.");
  console.log("\nExplorer: https://robinhoodchain.blockscout.com/address/" + tokenAddr);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
