import { BrowserProvider, Contract } from "ethers";
import { createEthersHandleClient } from "@iexec-nox/handle";
import { CHAIN_ID, CHAIN_ID_HEX, ADDR, GOVERNOR_ABI, VOTES_ABI, CUSD_ABI, PROFILES_ABI } from "./contracts";
import { toast } from "../components/ui";

const SEPOLIA_CHAIN_PARAMS = {
  chainId: CHAIN_ID_HEX,
  chainName: "Sepolia",
  nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
  rpcUrls: ["https://ethereum-sepolia-rpc.publicnode.com"],
  blockExplorerUrls: ["https://sepolia.etherscan.io"],
};

// Wallet + Nox session singleton. One connect -> provider, signer,
// handle client, and contract instances shared app-wide.

let session = null;

export async function connect() {
  if (!window.ethereum) {
    throw new Error("No wallet found. Install Rabby or MetaMask and reload.");
  }
  const provider = new BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);

  const net = await provider.getNetwork();
  if (Number(net.chainId) !== CHAIN_ID) {
    toast("UMBRA runs on Sepolia. Requesting a network switch in your wallet…");
    try {
      await provider.send("wallet_switchEthereumChain", [{ chainId: CHAIN_ID_HEX }]);
    } catch (e) {
      const notAdded = e?.code === 4902 || e?.error?.code === 4902;
      if (notAdded) {
        toast("Sepolia isn't in your wallet yet. Adding it now…");
        await provider.send("wallet_addEthereumChain", [SEPOLIA_CHAIN_PARAMS]);
      } else if (e?.code === 4001) {
        throw new Error("Switch to Sepolia was declined in your wallet.");
      } else {
        throw e;
      }
    }
    toast("Switched to Sepolia.", "ok");
    // Re-instantiate after the switch. Some wallets keep stale state.
    return connect();
  }

  const signer = await provider.getSigner();
  const handleClient = await createEthersHandleClient(signer);

  session = {
    provider,
    signer,
    address: await signer.getAddress(),
    handleClient,
    governor: new Contract(ADDR.governor, GOVERNOR_ABI, signer),
    votes: new Contract(ADDR.votes, VOTES_ABI, signer),
    cusd: new Contract(ADDR.cusd, CUSD_ABI, signer),
    profiles: ADDR.profiles ? new Contract(ADDR.profiles, PROFILES_ABI, signer) : null,
  };
  return session;
}

export function getSession() {
  return session;
}

export function disconnect() {
  session = null;
}

// The Handle Gateway indexes on-chain ACL changes with a delay: freshly
// permitted handles 403 ("access_denied") for a short window even though
// the chain already says yes. The SDK only auto-retries 404s, so we wrap
// both decrypt paths with backoff for 403s.

function isLag(e) {
  const m = e?.message || String(e);
  return (
    m.includes("access_denied") ||
    m.includes("not publicly decryptable") ||
    m.includes("not a viewer")
  );
}

async function withLagRetry(fn, { retries = 8, delayMs = 8000, onRetry } = {}) {
  for (let i = 1; i <= retries; i++) {
    try {
      return await fn();
    } catch (e) {
      if (!isLag(e) || i === retries) throw e;
      if (onRetry) onRetry(i, retries);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
}

export async function publicDecryptWithRetry(handle, onRetry) {
  const { handleClient } = session;
  return withLagRetry(() => handleClient.publicDecrypt(handle), { onRetry });
}

export async function decryptWithRetry(handle, onRetry) {
  const { handleClient } = session;
  return withLagRetry(() => handleClient.decrypt(handle), { onRetry });
}

export async function encryptUint256(value, forContract) {
  const { handleClient } = session;
  return handleClient.encryptInput(value, "uint256", forContract);
}

export const ZERO_HANDLE =
  "0x0000000000000000000000000000000000000000000000000000000000000000";


// ---- username resolution with a tiny in-memory cache ----
const nameCache = new Map();

export async function resolveName(addr) {
  if (!addr) return "";
  const key = addr.toLowerCase();
  if (nameCache.has(key)) return nameCache.get(key);
  let name = "";
  try {
    if (session?.profiles) name = await session.profiles.usernameOf(addr);
  } catch {
    // profiles not deployed yet or RPC hiccup, fall back silently
  }
  nameCache.set(key, name);
  return name;
}

export function cachedName(addr) {
  return nameCache.get(addr?.toLowerCase()) || "";
}
