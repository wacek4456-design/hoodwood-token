/* Read-only post-launch verification of the deployed HOODWOOD token. */
const { ethers } = require("hardhat");

const TOKEN = "0x175acC573dDd8DdE6f4B46B3B3cA1a14b40410a8";
const DEAD = "0x000000000000000000000000000000000000dEaD";
const DEPLOYER = "0x37bC439DB141897a56bf8988F8c844639E50c5dD";
const WETH = "0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73";

async function main() {
  const code = await ethers.provider.getCode(TOKEN);
  if (code === "0x") {
    console.log("NO contract yet at", TOKEN, "- deploy may not be mined.");
    return;
  }
  const t = await ethers.getContractAt("HoodwoodToken", TOKEN);
  const dec = Number(await t.decimals());
  const [name, symbol, supply, pair, trading, swapEnabled, threshold, depBal] = await Promise.all([
    t.name(), t.symbol(), t.totalSupply(), t.uniswapV2Pair(), t.tradingEnabled(),
    t.swapEnabled(), t.swapThreshold(), t.balanceOf(DEPLOYER),
  ]);

  console.log("== TOKEN ==");
  console.log(`${name} (${symbol})  decimals=${dec}`);
  console.log("Total supply :", ethers.formatUnits(supply, dec));
  console.log("Pair         :", pair);
  console.log("tradingEnabled:", trading, "| swapEnabled:", swapEnabled);
  console.log("swapThreshold:", ethers.formatUnits(threshold, dec));
  console.log("Deployer bal :", ethers.formatUnits(depBal, dec), depBal === 0n ? "(fair launch OK)" : "(NOT zero!)");

  console.log("\n== POOL ==");
  const p = new ethers.Contract(pair, [
    "function getReserves() view returns (uint112,uint112,uint32)",
    "function token0() view returns (address)",
    "function totalSupply() view returns (uint256)",
    "function balanceOf(address) view returns (uint256)",
  ], ethers.provider);
  const [r0, r1] = await p.getReserves();
  const token0 = (await p.token0()).toLowerCase();
  const tokenIsToken0 = token0 === TOKEN.toLowerCase();
  const resToken = tokenIsToken0 ? r0 : r1;
  const resWeth = tokenIsToken0 ? r1 : r0;
  console.log("HWD in pool  :", ethers.formatUnits(resToken, dec));
  console.log("WETH in pool :", ethers.formatUnits(resWeth, 18));
  const lpTotal = await p.totalSupply();
  const lpDead = await p.balanceOf(DEAD);
  const burnedPct = lpTotal === 0n ? 0 : Number((lpDead * 10000n) / lpTotal) / 100;
  console.log("LP total     :", ethers.formatUnits(lpTotal, 18));
  console.log("LP burned    :", ethers.formatUnits(lpDead, 18), `(${burnedPct}% to dead)`);

  const buyable = trading && resToken > 0n && resWeth > 0n;
  console.log("\nBUYABLE ON UNISWAP:", buyable ? "YES" : "NO");
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
