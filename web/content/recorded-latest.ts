import type { RecordedLog } from "./facts";

// What the landing's first load carries of the Decisions this build records: how many there are, and the newest three,
// the rows its vault card lists (components/sections/Vault.tsx LISTED) and the latest it names. The older ones are in
// content/recorded-decisions.ts, which only /ledger, /now, the server render and the landing's lazy read of Base load,
// so the landing's first load carries three logs however many Decisions this build records.
// test/recorded-decisions.test.ts holds both to that list and to the committed snapshot.

/** How many Decisions this build records: content/recorded-decisions.ts MAINNET_DECISIONS, the newest three included. */
export const RECORDED_TOTAL = 13;

/** The newest three Decisions this build records, oldest first. */
export const RECORDED_LATEST: readonly RecordedLog[] = [
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "68288504",
    logIndex: 77,
    transactionHash: "0x701f79ee9e2defc43018b4084b22580cfbc0ffc2ddcd433106bf6efda47dcc87",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0x9366048997dc615febde28ba145a4926d274fb552afd28371fdadc28d00f015a",
      "0x000000000000000000000000b2000000000000000000002d0ba3164cc74f58b7",
    ],
    data: "0x000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000602a900000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000000525825688e29aec533c9df7e0cbdba1b8ce6f782aad1a5c87408f831cc208c7b",
    blockTime: 1796848076,
    gasUsed: "562739",
    sender: "agent",
  },
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "68554244",
    logIndex: 76,
    transactionHash: "0x3db17e9a4cb44047ebd658e512f028f3407f29935a7b8aa02eba7c9dfdb92168",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0xcf13de1a2c711cd5a340acc56fd0959f6791c1680eba1870aa1227db30a78a40",
      "0x000000000000000000000000833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    ],
    data: "0x000000000000000000000000000000000000000000000000000000000000000600000000000000000000000000000000000000000000000000000000000f57fe00000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000000a7810ae19df1289772e37967021f1fbc375284687235b938e983581a98af5f72",
    blockTime: 1796901224,
    gasUsed: "127778",
    sender: "agent",
    bill: {
      compute: true,
      payee: "0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a",
      owner: "0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a",
    },
  },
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
];
