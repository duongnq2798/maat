/**
 * The owner's switch for /ask. The page sends briefs and shows the feed only when this is true and deployments/README.md
 * records the Base mainnet MaatInbox and the vault. Recording the inbox for the agent does not open the page by itself:
 * the owner turns this on in its own pull request once the /proof counting rule has been live for 24 hours (inbox spec
 * §5). The build serves it at /data/ask.json, which the page reads at runtime.
 */
export const ASK_OPEN: boolean = true;

/**
 * The paymaster proxy that pays a brief's network fee for a wallet that can use one (gasless plan §2.3, ERC-7677's
 * paymasterService), or null for no sponsorship. The owner deployed ops/paymaster-proxy on Cloudflare's free plan on
 * 2026-12-05 and turned it on in its own pull request (plan PR-7); a kill switch sets it back to null. With null, every
 * wallet call /ask makes is today's, byte for byte (test/ask-send-unchanged.test.ts). Set, it is the proxy's public
 * https URL: it holds no key. The build serves it at /data/ask.json, beside the switch.
 */
export const ASK_PAYMASTER: string | null = "https://maat-paymaster.maatonbase.workers.dev";
