# Logo & brand assets

Drop the HOODWOOD logo here, e.g. `assets/logo.png`.

**Recommended:**
- Format: **PNG** (transparent background) — also keep an **SVG** master if you have one.
- Shape: **square**, e.g. **256×256** or **512×512** (many registries also want a 32×32).
- Keep the file small (< 100 KB) for token lists.

**Where the logo is actually used (NOT part of the contract):**
An ERC-20 has no on-chain logo field. The image is associated with the token
*after* deployment, off-chain:
- **Blockscout** — submit token info / logo for the verified token page.
- **DEX / token lists** — the logo is pulled from a token list entry (name,
  symbol, address, decimals, logoURI).
- **Wallets** — read it from those lists / the explorer.

So deploying does not need the logo; add it here now for safekeeping and submit
it to the explorer/lists once the token is live.
