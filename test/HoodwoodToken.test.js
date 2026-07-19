const { expect } = require("chai");
const { ethers, network } = require("hardhat");

const DEAD = "0x000000000000000000000000000000000000dEaD";
const E = (n) => ethers.parseEther(n.toString());

// Off-line unit tests: full buy/sell/tax/auto-LP/LP-burn flow against mock Uniswap.
describe("HoodwoodToken", function () {
  let owner, user, other;
  let token, router, factory, weth, pair;

  async function impersonate(addr) {
    await network.provider.send("hardhat_setBalance", [addr, "0x3635C9ADC5DEA00000"]); // 1000 ETH
    return ethers.getImpersonatedSigner(addr);
  }

  beforeEach(async function () {
    [owner, user, other] = await ethers.getSigners();

    weth = await (await ethers.getContractFactory("MockWETH")).deploy();
    factory = await (await ethers.getContractFactory("MockUniswapFactory")).deploy();
    router = await (await ethers.getContractFactory("MockUniswapRouter")).deploy(
      await factory.getAddress(),
      await weth.getAddress()
    );
    // Fund the mock router with ETH so swaps can return ETH.
    await owner.sendTransaction({ to: await router.getAddress(), value: E(50) });

    token = await (await ethers.getContractFactory("HoodwoodToken")).deploy(await router.getAddress());
    await token.waitForDeployment();
    pair = await token.uniswapV2Pair();
  });

  it("mints 1,000,000,000 HWD to the deployer and marks the pair", async function () {
    expect(await token.totalSupply()).to.equal(E(1_000_000_000));
    expect(await token.balanceOf(owner.address)).to.equal(E(1_000_000_000));
    expect(await token.automatedMarketMakerPairs(pair)).to.equal(true);
  });

  it("blocks non-excluded transfers before trading is enabled", async function () {
    await token.transfer(user.address, E(1000)); // owner excluded -> allowed
    await expect(token.connect(user).transfer(pair, E(10))).to.be.revertedWith("trading not enabled");
  });

  it("charges 0% on buys (pair -> user)", async function () {
    // Seed the pair with tokens, then simulate a buy.
    await token.transfer(pair, E(1_000_000));
    await token.enableTrading();
    const pairSigner = await impersonate(pair);

    await token.connect(pairSigner).transfer(user.address, E(10_000));
    expect(await token.balanceOf(user.address)).to.equal(E(10_000)); // full amount, no fee
  });

  it("charges 8% on sells: 5% to contract, 3% burned, 92% to pair", async function () {
    await token.enableTrading();
    await token.transfer(user.address, E(10_000)); // owner excluded -> user funded fee-free

    const supplyBefore = await token.totalSupply();
    await token.connect(user).transfer(pair, E(10_000)); // a sell

    expect(await token.balanceOf(user.address)).to.equal(0);
    expect(await token.balanceOf(await token.getAddress())).to.equal(E(500)); // 5% liq fee accrued
    expect(await token.balanceOf(pair)).to.equal(E(9_200)); // 92% delivered
    expect(supplyBefore - (await token.totalSupply())).to.equal(E(300)); // 3% truly burned
  });

  it("charges 0% on plain wallet-to-wallet transfers", async function () {
    await token.enableTrading();
    await token.transfer(user.address, E(10_000));
    await token.connect(user).transfer(other.address, E(1_000));
    expect(await token.balanceOf(other.address)).to.equal(E(1_000));
  });

  it("triggers swap-and-liquify past the threshold and burns the LP", async function () {
    await token.enableTrading();
    // Give the user enough to push accrued liq fees over the 500k threshold.
    await token.transfer(user.address, E(20_000_000));

    // Sell 10,000,000 -> 5% = 500,000 accrued == threshold (no trigger yet this tx).
    await token.connect(user).transfer(pair, E(10_000_000));
    expect(await token.balanceOf(await token.getAddress())).to.equal(E(500_000));
    expect(await token.balanceOf(DEAD)).to.equal(0); // no LP burned yet

    // Next sell: at entry contract balance >= threshold -> swap-and-liquify runs.
    const lp = await ethers.getContractAt("MockPair", pair);
    await token.connect(user).transfer(pair, E(1_000_000));

    // 500k processed (250k swapped, 250k paired); contract left with just the new sell's 5%.
    expect(await token.balanceOf(await token.getAddress())).to.equal(E(50_000));
    expect(await lp.balanceOf(DEAD)).to.be.gt(0); // LP minted to dead => burned
  });

  it("lets the owner adjust the swap threshold within bounds", async function () {
    await token.setSwapThreshold(E(1_000_000));
    expect(await token.swapThreshold()).to.equal(E(1_000_000));
    await expect(token.setSwapThreshold(E(11_000_000))).to.be.revertedWith("out of range"); // > 1%
    await expect(token.connect(user).setSwapThreshold(E(1))).to.be.reverted; // onlyOwner
  });

  it("never bricks a sell when the auto-LP swap reverts", async function () {
    await token.enableTrading();
    await token.transfer(user.address, E(20_000_000));

    await token.connect(user).transfer(pair, E(10_000_000)); // accrue 500k == threshold
    expect(await token.balanceOf(await token.getAddress())).to.equal(E(500_000));

    await router.setFailSwaps(true); // force the internal swap to revert
    // The sell must still succeed (try/catch swallows the failed round).
    await expect(token.connect(user).transfer(pair, E(1_000_000))).to.not.be.reverted;

    expect(await token.balanceOf(DEAD)).to.equal(0); // no LP burned (round was swallowed)
    expect(await token.balanceOf(await token.getAddress())).to.equal(E(550_000)); // fees kept accruing
  });
});
