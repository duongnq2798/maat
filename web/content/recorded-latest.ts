import type { RecordedLog } from "./facts";

// What the landing's first load carries of the Decisions this build records: how many there are, and the newest three,
// the rows its vault card lists (components/sections/Vault.tsx LISTED) and the latest it names. The older ones are in
// content/recorded-decisions.ts, which only /ledger, /now, the server render and the landing's lazy read of Base load,
// so the landing's first load carries three logs however many Decisions this build records.
// test/recorded-decisions.test.ts holds both to that list and to the committed snapshot.

/** How many Decisions this build records: content/recorded-decisions.ts MAINNET_DECISIONS, the newest three included. */
export const RECORDED_TOTAL = 10;

/** The newest three Decisions this build records, oldest first. */
export const RECORDED_LATEST: readonly RecordedLog[] = [
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "64351463",
    logIndex: 65,
    transactionHash: "0x62a15360f264f2862fe85ba8ce1039b8c1f0e14da281fb3af40efde0b9d580fe",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0xa786564bcb206d5eed3369c7efaca4dc36315d38042ffd6ee1434ee28805c303",
      "0x000000000000000000000000b200000000000000000000c2e324d24d7eecd1fb",
    ],
    data: "0x0000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000005e06b000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000004404baf6c765de4cdbd58a1998e53358f7799875bbae5931d9474d5792791a0d",
    blockTime: 1796060668,
    gasUsed: "548215",
    sender: "agent",
  },
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "64878849",
    logIndex: 104,
    transactionHash: "0xffd994b8a8e9be5a17dbde64e7b44d3e11a2ef5984d0050dae8217d85d2e0c10",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0xae21d28e67a78ead1b3658bbcd94dd0f9fb370bc0a97ff512627e50772adebb7",
      "0x000000000000000000000000833589fcd6edb6e08f4c7c32d4f71b54bda02913",
    ],
    data: "0x000000000000000000000000000000000000000000000000000000000000000600000000000000000000000000000000000000000000000000000000000f4d46000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000002e3c3a9501fd8757292808f82b5797b912897eef956300e73719962f5b7ea885",
    blockTime: 1796166145,
    gasUsed: "127718",
    sender: "agent",
    bill: {
      compute: true,
      payee: "0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a",
      owner: "0x3c3a66f713dae7e4a03bbd81db79ff65f42c1d6a",
    },
  },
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
];
