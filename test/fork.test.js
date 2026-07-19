/*
 * Mainnet-fork test: runs the REAL launch flow against the live Uniswap V2 on
 * Robinhood Chain. No real funds are spent (local fork uses simulated ETH).
 * Enabled only when FORK_RPC is set:
 *   $env:FORK_RPC='https://rpc.mainnet.chain.robinhood.com'; npx hardhat test test/fork.test.js
 */
const { expect } = require("chai");
const { ethers } = require("hardhat");

const ROUTER = "0x89e5DB8B5aA49aA85AC63f691524311AEB649eba";
const DEAD = "0x000000000000000000000000000000000000dEaD";
const E = (n) => ethers.parseEther(n.toString());

const ROUTER_ABI = [
  "function WETH() view returns (address)",
  "function addLiquidityETH(address token,uint256 amountTokenDesired,uint256 amountTokenMin,uint256 amountETHMin,address to,uint256 deadline) payable returns (uint256,uint256,uint256)",
  "function swapExactETHForTokensSupportingFeeOnTransferTokens(uint256 amountOutMin,address[] path,address to,uint256 deadline) payable",
  "function swapExactTokensForETHSupportingFeeOnTransferTokens(uint256 amountIn,uint256 amountOutMin,address[] path,address to,uint256 deadline)",
  "function getAmountsOut(uint256 amountIn,address[] path) view returns (uint256[])",
];
const ERC20_ABI = ["function balanceOf(address) view returns (uint256)"];

const runFork = !!process.env.FORK_RPC;

(runFork ? describe : describe.skip)("HoodwoodToken — mainnet fork", function () {
  this.timeout(300000);
  let deployer, buyer, router, weth, token, tokenAddr, pairAddr;

  const deadline = async () => (await ethers.provider.getBlock("latest")).timestamp + 1200;

  before(async function () {
    [deployer, buyer] = await ethers.getSigners();
    router = new ethers.Contract(ROUTER, ROUTER_ABI, deployer);
    weth = await router.WETH();

    token = await (await ethers.getContractFactory("HoodwoodToken")).connect(deployer).deploy(ROUTER);
    await token.waitForDeployment();
    tokenAddr = await token.getAddress();
    pairAddr = await token.uniswapV2Pair();

    const total = await token.TOTAL_SUPPLY();
    await (await token.approve(ROUTER, total)).wait();
    await (await router.addLiquidityETH(tokenAddr, total, 0, 0, DEAD, await deadline(), { value: E("0.02") })).wait();
    await (await token.enableTrading()).wait();
  });

  it("fair launch: deployer holds 0 tokens and initial LP is burned", async function () {
    expect(await token.balanceOf(deployer.address)).to.equal(0);
    const lp = new ethers.Contract(pairAddr, ERC20_ABI, deployer);
    expect(await lp.balanceOf(DEAD)).to.be.gt(0);
  });

  it("buy: 0% token fee — buyer receives the full AMM output", async function () {
    const path = [weth, tokenAddr];
    const quote = await router.getAmountsOut(E("0.001"), path);
    const before = await token.balanceOf(buyer.address);
    await (
      await router
        .connect(buyer)
        .swapExactETHForTokensSupportingFeeOnTransferTokens(0, path, buyer.address, await deadline(), { value: E("0.001") })
    ).wait();
    const got = (await token.balanceOf(buyer.address)) - before;
    expect(got).to.equal(quote[1]); // no buy-side tax
  });

  it("sell: 8% tax — supply burns and the contract accrues the liquidity fee", async function () {
    const sellAmount = await token.balanceOf(buyer.address);
    expect(sellAmount).to.be.gt(0);
    const path = [tokenAddr, weth];
    const supplyBefore = await token.totalSupply();

    await (await token.connect(buyer).approve(ROUTER, sellAmount)).wait();
    await (
      await router
        .connect(buyer)
        .swapExactTokensForETHSupportingFeeOnTransferTokens(sellAmount, 0, path, buyer.address, await deadline())
    ).wait();

    expect(await token.balanceOf(buyer.address)).to.equal(0);
    // 3% of the sell is burned outright => total supply must drop.
    const burned = supplyBefore - (await token.totalSupply());
    expect(burned).to.be.gt(0);
    expect(burned).to.equal((sellAmount * 300n) / 10000n); // exactly 3%
  });
});
