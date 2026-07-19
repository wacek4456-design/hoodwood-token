# HOODWOOD ($HWD)

Meme tax token for **Robinhood Chain** (EVM L2, chainId **4663**).

## Tokenomics

| | |
|---|---|
| Name / Ticker | Hoodwood / **HWD** |
| Supply | 1,000,000,000 (fixed), 18 decimals |
| **Buy** (pair → wallet) | **0% tax** |
| **Sell** (wallet → pair) | **8% tax** = 5% auto-liquidity (+ LP burned) + 3% token burn |
| Wallet → wallet | 0% tax |
| Launch | Fair launch — 100% of supply into the LP, initial LP burned |
| Swap threshold | 500,000 HWD (0.05%), owner-adjustable, per-swap capped |

**How the 5% works:** the sell fee accrues in the contract; once it reaches the
threshold, on a sell the contract swaps half to ETH, pairs it with the other
half via `addLiquidityETH`, and **sends the LP tokens to the dead address** — so
liquidity is permanently locked and can never be pulled. The 3% is burned on the
spot (total supply drops).

## Verified Robinhood Chain addresses (chainId 4663)

| Contract | Address |
|---|---|
| Uniswap V2 Router02 | `0x89e5DB8B5aA49aA85AC63f691524311AEB649eba` |
| Uniswap V2 Factory | `0x8bcEaA40B9AcdfAedF85AdF4FF01F5Ad6517937f` |
| WETH (aeWETH) | `0x0Bd7D308f8E1639FAb988df18A8011f41EAcAD73` |
| RPC | `https://rpc.mainnet.chain.robinhood.com` |
| Explorer | https://robinhoodchain.blockscout.com |

The contract only needs the **Router** (it derives Factory and WETH from it).

## Develop

```bash
npm install
npm run compile
npm test            # off-line unit tests (mock Uniswap, no ETH needed)
```

### Optional: fork test against the real DEX

Set `FORK_RPC` in `.env` to a Robinhood Chain RPC (Alchemy recommended) and run
the fork test to trade against the live Uniswap V2.

## Deploy (fair launch)

1. Copy `.env.example` → `.env`, set `PRIVATE_KEY`, and `LIQUIDITY_ETH` (~$100 worth of ETH).
2. Fund the deployer wallet with that ETH + a little for gas.
3. `npm run deploy`

The script deploys the token, adds **100% of supply + your ETH** to the pool,
**burns the initial LP**, and enables trading. The deployer keeps **no** tokens.

### After launch (recommended for trust)

- Verify the contract on Blockscout.
- Consider `renounceOwnership()` once configuration is final.

## Trust properties

- No mint function beyond the constructor — supply is fixed then only ever burned.
- Owner **cannot** pull liquidity (LP is burned) and holds **no** token allocation.
- No blacklist / no per-wallet transfer blocking → not a honeypot; sells always work.
- Owner powers are limited to: `enableTrading` (one-way), `setSwapThreshold`
  (≤1%), `setSwapEnabled`, `excludeFromFees`, `setAutomatedMarketMakerPair`
  (cannot touch the main pair).

## Security review

Reviewed by an adversarial multi-agent pass (5 lenses: reentrancy, tax-math,
honeypot/DoS, launch/deploy, L2/Uniswap; every finding independently verified).
**No critical/high/medium issues.** Two low/info items were found and fixed:

- **ETH could be stranded** — `_swapAndLiquify` now forwards the contract's full
  ETH balance into `addLiquidityETH` (was only the fresh swap delta), so residual
  ETH is never locked. No owner "rescue" function is added, preserving the
  trustless model.
- **Deploy griefing (`PAIR_EXISTS`)** — the constructor now reuses an existing
  pair via `getPair` instead of unconditionally calling `createPair`, so a
  pre-created pair can't block deployment.
- **Hardening (belt-and-suspenders):** the router calls in `_swapAndLiquify` are
  wrapped in `try/catch`, so a failed auto-LP round can **never** revert a user's
  sell — closing the last theoretical honeypot vector. Covered by a test.

**Known assumption:** the internal auto-LP swap uses zero slippage bounds
(`amountOutMin=0`), which is safe today because Robinhood Chain uses a single
private-mempool sequencer (no public sandwiching). If the chain ever exposes a
public mempool or you add a pair on another DEX, revisit this.

> Not audited by a professional third party. Tested locally (mock) + reviewed by
> the multi-agent pass above. Consider a fork test and your own review before mainnet.
