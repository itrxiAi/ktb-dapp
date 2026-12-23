import { ethers } from 'ethers';
import fs from 'fs';

const envText = fs.readFileSync('./.env', 'utf8');
const env = {};
for (const line of envText.split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.+)$/);
  if (m) env[m[1]] = m[2].trim().replace(/^["']|["']$/g, '');
}
const wf = JSON.parse(fs.readFileSync('../test-wallets.json', 'utf8'));

const provider = new ethers.JsonRpcProvider('https://polygon.drpc.org');
const deployer = new ethers.Wallet(env.DEPLOYER_PRIVATE_KEY || env.PRIVATE_KEY, provider);
const FUSDT = '0x2D2948D2909e170cAF06Fb5fFbA91646F85879ac';
const fusdt = new ethers.Contract(FUSDT, ['function transfer(address,uint256) returns (bool)', 'function balanceOf(address) view returns (uint256)'], deployer);

const AMOUNT = ethers.parseUnits('5000', 6); // 每个 5000 fUSDT
console.log('deployer fUSDT 余额:', ethers.formatUnits(await fusdt.balanceOf(deployer.address), 6));

for (const [name, w] of Object.entries(wf.wallets)) {
  const before = await fusdt.balanceOf(w.address);
  if (Number(ethers.formatUnits(before, 6)) >= 5000) {
    console.log(`${name}: 已有 ${ethers.formatUnits(before, 6)}，跳过`);
    continue;
  }
  const tx = await fusdt.transfer(w.address, AMOUNT);
  await tx.wait(1);
  console.log(`${name}: +5000 fUSDT  tx ${tx.hash.slice(0, 18)}…`);
}
console.log('完成');
