import type { RecordedLog } from "./facts";

// What the landing's first load carries of the Decisions this build records: how many there are, and the newest three,
// the rows its vault card lists (components/sections/Vault.tsx LISTED) and the latest it names. The older ones are in
// content/recorded-decisions.ts, which only /ledger, /now, the server render and the landing's lazy read of Base load,
// so the landing's first load carries three logs however many Decisions this build records.
// test/recorded-decisions.test.ts holds both to that list and to the committed snapshot.

/** How many Decisions this build records: content/recorded-decisions.ts MAINNET_DECISIONS, the newest three included. */
export const RECORDED_TOTAL = 12;

/** The newest three Decisions this build records, oldest first. */
export const RECORDED_LATEST: readonly RecordedLog[] = [
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "66751580",
    logIndex: 110,
    transactionHash: "0x674566184fa0908fcc861dcabe0f2d4fe2ed1b049bc6559a74e9c1c6756ce70c",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0xaa4e1ef9e60cbbdc14c74f3255c61166bbd08ab2170a286da0a26089bd262ebf",
      "0x000000000000000000000000833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    ],
    data: "0x000000000000000000000000000000000000000000000000000000000000000600000000000000000000000000000000000000000000000000000000000f570c0000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000000084f8881fe5fb403c0c85b01a48d4aa7b04deaf418dd2c3c77cf66024fcb1be7d",
    blockTime: 1796540691,
    gasUsed: "127746",
    sender: "agent",
    bill: {
      compute: true,
      payee: "0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a",
      owner: "0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a",
    },
  },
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
];
