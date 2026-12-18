import { HardhatUserConfig } from 'hardhat/config';
import '@nomicfoundation/hardhat-toolbox';
import '@openzeppelin/hardhat-upgrades';
import * as dotenv from 'dotenv';

dotenv.config();

const PRIVATE_KEY = process.env.DEPLOYER_PRIVATE_KEY ?? '';
const POLYGONSCAN_API_KEY = process.env.POLYGONSCAN_API_KEY ?? '';
const accounts = PRIVATE_KEY ? [PRIVATE_KEY] : [];

const config: HardhatUserConfig = {
  solidity: {
    version: '0.8.24',
    settings: {
      optimizer: { enabled: true, runs: 200 },
      viaIR: true,
      evmVersion: 'paris',
    },
  },
  networks: {
    hardhat: {
      chainId: 31337,
      forking:
        process.env.FORK_POLYGON === 'true'
          ? {
              url: process.env.POLYGON_RPC ?? 'https://polygon.drpc.org',
              blockNumber: process.env.FORK_BLOCK ? Number(process.env.FORK_BLOCK) : undefined,
            }
          : undefined,
    },
    amoy: {
      url: process.env.POLYGON_AMOY_RPC ?? 'https://rpc-amoy.polygon.technology',
      chainId: 80002,
      accounts,
    },
    polygon: {
      url: process.env.POLYGON_RPC ?? 'https://polygon.drpc.org',
      chainId: 137,
      accounts,
    },
  },
  etherscan: {
    apiKey: {
      polygon: POLYGONSCAN_API_KEY,
      polygonAmoy: POLYGONSCAN_API_KEY,
    },
  },
  gasReporter: {
    enabled: process.env.REPORT_GAS === 'true',
    currency: 'USD',
  },
  typechain: {
    outDir: 'typechain-types',
    target: 'ethers-v6',
  },
};

export default config;
