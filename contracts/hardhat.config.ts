import path from "node:path";
import dotenv from "dotenv";
import { HardhatUserConfig } from "hardhat/config";
import "@nomicfoundation/hardhat-toolbox";

// Keys and URLs come from the repository's .env, written by `npm run setup`.
dotenv.config({ path: path.resolve(__dirname, "..", ".env") });

const governorKey = process.env.KADIS_GOVERNOR_KEY;
// Sepolia (public testnet, test ETH only): the deployer becomes the consortium governor there.
const sepoliaKey = process.env.SEPOLIA_DEPLOYER_KEY;

const config: HardhatUserConfig = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      // the private network runs the London rules, so no PUSH0 or newer opcodes
      evmVersion: "london",
    },
  },
  networks: {
    hardhat: {},
    kadis: {
      url: process.env.KADIS_RPC_URL ?? "http://127.0.0.1:8545",
      chainId: Number(process.env.KADIS_CHAIN_ID ?? 38383),
      accounts: governorKey ? [governorKey] : [],
      gasPrice: 0,
    },
    sepolia: {
      url: process.env.SEPOLIA_RPC_URL ?? "https://ethereum-sepolia-rpc.publicnode.com",
      chainId: 11155111,
      accounts: sepoliaKey ? [sepoliaKey] : [],
    },
  },
  // optional: `npx hardhat verify --network sepolia <address> <args>` publishes the source on Etherscan
  etherscan: { apiKey: process.env.ETHERSCAN_API_KEY ?? "" },
  sourcify: { enabled: false },
};

export default config;
