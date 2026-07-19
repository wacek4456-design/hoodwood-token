require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config();

const { PRIVATE_KEY, RPC_URL, FORK_RPC } = process.env;

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: "0.8.26",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      // "paris" avoids the PUSH0 opcode for maximum L2 compatibility.
      evmVersion: "paris",
    },
  },
  networks: {
    // Live Robinhood Chain mainnet (chainId 4663).
    robinhood: {
      url: RPC_URL || "https://rpc.mainnet.chain.robinhood.com",
      chainId: 4663,
      accounts: PRIVATE_KEY ? [PRIVATE_KEY] : [],
    },
    // Local in-memory chain. If FORK_RPC is set, it forks Robinhood Chain so the
    // fork test can trade against the REAL Uniswap V2 deployment.
    hardhat: {
      forking: FORK_RPC ? { url: FORK_RPC, blockNumber: 13895000 } : undefined,
      // Robinhood Chain (4663) is unknown to EDR; declare its hardfork so fork execution works.
      chains: {
        4663: { hardforkHistory: { cancun: 0 } },
      },
    },
  },
  // Blockscout source verification for Robinhood Chain.
  etherscan: {
    apiKey: { robinhood: "blockscout" }, // Blockscout ignores the key value
    customChains: [
      {
        network: "robinhood",
        chainId: 4663,
        urls: {
          apiURL: "https://robinhoodchain.blockscout.com/api",
          browserURL: "https://robinhoodchain.blockscout.com",
        },
      },
    ],
  },
};
