import { panel, heading, text, divider, copyable } from '@metamask/snaps-sdk';

// UMBRA on Sepolia. Update these if the contracts are redeployed.
const VOTES = '0x826602ce63633F7054De4cF1E737a4C48246a59D';
const GOVERNOR = '0x93F4eaB672aF1404E16f56A4d54f1b76A1832cc8';
const APP_URL = 'https://umbra-blush.vercel.app';

// Hand-rolled ABI calldata, no ethers/viem inside the snap bundle. Snaps
// run in a locked-down SES sandbox and full libraries are a real
// compatibility risk, these four selectors are all this snap needs, so
// they're built by hand instead.
const SELECTORS = {
  getVotes: '0x9ab24eb0',           // getVotes(address)
  hasClaimedFaucet: '0x6db7494a',   // hasClaimedFaucet(address)
  proposalCount: '0xda35c664',      // proposalCount()
  quorumVotes: '0x24bc1a64',        // quorumVotes()
};

function encodeAddress(addr) {
  return addr.toLowerCase().replace('0x', '').padStart(64, '0');
}

async function ethCall(to, data) {
  return await ethereum.request({
    method: 'eth_call',
    params: [{ to, data }, 'latest'],
  });
}

function hexToDecimalString(hex) {
  // 18-decimal token amounts as a human string, no BigNumber lib needed
  // for this simple case since BigInt is a native primitive.
  const raw = BigInt(hex);
  const whole = raw / 10n ** 18n;
  const frac = (raw % 10n ** 18n).toString().padStart(18, '0').slice(0, 2);
  return `${whole}.${frac}`;
}

async function getAccount() {
  const accounts = await ethereum.request({ method: 'eth_requestAccounts' });
  return accounts[0];
}

export const onHomePage = async () => {
  try {
    const account = await getAccount();
    const addrArg = encodeAddress(account);

    const [votesHex, claimedHex, proposalCountHex, quorumHex] = await Promise.all([
      ethCall(VOTES, SELECTORS.getVotes + addrArg),
      ethCall(VOTES, SELECTORS.hasClaimedFaucet + addrArg),
      ethCall(GOVERNOR, SELECTORS.proposalCount),
      ethCall(VOTES, SELECTORS.quorumVotes),
    ]);

    const votingWeight = hexToDecimalString(votesHex);
    const claimed = BigInt(claimedHex) === 1n;
    const proposalCount = BigInt(proposalCountHex).toString();

    return {
      content: panel([
        heading('UMBRA'),
        text('Confidential governance status, read directly from Sepolia.'),
        divider(),
        text(`**Your voting weight:** ${votingWeight} UMV`),
        text(`**Faucet claimed:** ${claimed ? 'Yes' : 'No, one claim per wallet, ever'}`),
        divider(),
        text(`**Proposals on-chain:** ${proposalCount}`),
        divider(),
        text('Ballots, payout amounts, and swap sizes stay encrypted, this panel only shows public governance state. Open the app to vote or decrypt anything you\'re cleared to see.'),
        copyable(APP_URL),
      ]),
    };
  } catch (error) {
    return {
      content: panel([
        heading('UMBRA'),
        text('Could not read governance state. Make sure your wallet is connected to Sepolia.'),
        text(`Error: ${error.message || String(error)}`),
      ]),
    };
  }
};
