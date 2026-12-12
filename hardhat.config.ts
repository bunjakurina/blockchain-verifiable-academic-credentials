import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";

// Load the local .env created by `npm run setup`, if there is one. It is git-ignored.
// Without it, compile and test still work on the built-in hardhat network.
try {
  process.loadEnvFile();
} catch {
  // no .env: only the hardhat network is available
}

const RPC_URL = process.env.RPC_URL ?? "";
const CHAIN_ID = Number(process.env.CHAIN_ID ?? "");
const GOVERNOR_KEY = process.env.GOVERNOR_KEY ?? "";

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
    },
  },
  networks: {
    hardhat: {},
    // Private Besu QBFT network (chain/docker-compose.yml). Gas is free, so gasPrice is 0.
    ...(RPC_URL && CHAIN_ID && GOVERNOR_KEY
      ? {
          besu: {
            url: RPC_URL,
            chainId: CHAIN_ID,
            accounts: [GOVERNOR_KEY],
            gasPrice: 0,
          },
        }
      : {}),
  },
};

export default config;
