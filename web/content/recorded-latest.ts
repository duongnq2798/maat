import type { RecordedLog } from "./facts";

// What the landing's first load carries of the Decisions this build records: how many there are, and the newest three,
// the rows its vault card lists (components/sections/Vault.tsx LISTED) and the latest it names. The older ones are in
// content/recorded-decisions.ts, which only /ledger, /now, the server render and the landing's lazy read of Base load,
// so the landing's first load carries three logs however many Decisions this build records.
// test/recorded-decisions.test.ts holds both to that list and to the committed snapshot.

/** How many Decisions this build records: content/recorded-decisions.ts MAINNET_DECISIONS, the newest three included. */
export const RECORDED_TOTAL = 15;

/** The newest three Decisions this build records, oldest first. */
export const RECORDED_LATEST: readonly RecordedLog[] = [
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "70451451",
    logIndex: 49,
    transactionHash: "0xed38a4bde54a37a3b74d78cec0664be6963eb4238f7c23c67db628d269de7d00",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0x0f8652008ad9e464963c4a8b9ef5f4c98e2023a3991d9a1146dd29fffbd63d4c",
      "0x000000000000000000000000833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    ],
    data: "0x000000000000000000000000000000000000000000000000000000000000000600000000000000000000000000000000000000000000000000000000000f434400000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000000a2ae9d52364881dc3b0e429ae409c27ecac4f744e2e8a6d525156f47e21b9103",
    blockTime: 1797280665,
    gasUsed: "127734",
    sender: "agent",
    bill: {
      compute: true,
      payee: "0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a",
      owner: "0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a",
    },
  },
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "70825542",
    logIndex: 172,
    transactionHash: "0x3b7dd133c80021546cbcf13963525de604d4c98d4be0d40915f1ea79e894dfed",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0xdcc506a4fbbd5c503fa5a75887b791e3b2af8058aec1e4ebcf64c3d84c536354",
      "0x000000000000000000000000b20000000000000000000078ee7ce2fe4908108c",
    ],
    data: "0x0000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000008cee40000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000000066baef0d9cf518caf7fb7bc40cf109c34a44116e9db62cade27429d10712c8da",
    blockTime: 1797355484,
    gasUsed: "554473",
    sender: "agent",
  },
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "70825549",
    logIndex: 65,
    transactionHash: "0x9191d3f1c9bf2f566b3b81e05d3b34c81b63e2139e80e914b2743ed6193939b1",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0x9e53dbaaed3d263b958878d0477c446d36d9237617762d2a2af53ce4abb9961e",
      "0x000000000000000000000000b200000000000000000000c2e324d24d7eecd1fb",
    ],
    data: "0x00000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000024ea30000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000000051320294d137ebbe1e1045552a093008fc0a3b1c155dc49df9c58391ed6dbf36",
    blockTime: 1797355485,
    gasUsed: "598346",
    sender: "agent",
  },
];
