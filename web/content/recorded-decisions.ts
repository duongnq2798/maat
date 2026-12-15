import { B20_DECIMALS, NAV_TOKENS } from "./b20-nav";
import { fact, type RecordedLog } from "./facts";
import { RECORDED_LATEST } from "./recorded-latest";

/** The Decisions this build records before the newest three (content/recorded-latest.ts), oldest first. */
const OLDER: readonly RecordedLog[] = [
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "61700601",
    logIndex: 24,
    transactionHash: "0xdfdb6739912a73542d90129bd7269a939dc8b2d47a869f56d9ab5e3a02e86c3b",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0xdc06ec8e29767044d325cc10445a942d26a463a4ed08487b013c5fed2a59243c",
      "0x000000000000000000000000b20000000000000000000078ee7ce2fe4908108c",
    ],
    data: "0x000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000004c4b40000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000060baa4c52e17e7acc5c7cc851e57a9df523c70b5a1530d77055bb2401370f57f6",
    blockTime: 1795530495,
    gasUsed: "113352",
    sender: "owner, by hand",
  },
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "61745836",
    logIndex: 46,
    transactionHash: "0x61622340a151c73c3f2b3bc910292a3e3136bd4aa7ecd55a92f59914953a23c8",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0x475efb77a4242345466f42fc844ac578b99716db50eca20d0ffe27549a68ee3d",
      "0x000000000000000000000000b20000000000000000000078ee7ce2fe4908108c",
    ],
    data: "0x000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000004c4b40000000000000000000000000000000000000000000000000000000000000000100000000000000000000000000000000000000000000000000000000000000000baa4c52e17e7acc5c7cc851e57a9df523c70b5a1530d77055bb2401370f57f6",
    blockTime: 1795539542,
    gasUsed: "702443",
    sender: "owner, by hand",
  },
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "62776552",
    logIndex: 35,
    transactionHash: "0xca9e2dfe58cea6dc033292a1733a64658e702c3de25627ee7af136d42a38bed6",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0x22b5b771641eee43c5b450b8ec57bacdfeb2f0e3f4ffcb7070bfb1cce1b6b4ed",
      "0x000000000000000000000000b2000000000000000000002d0ba3164cc74f58b7",
    ],
    data: "0x00000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000476c1100000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000006b855268417f4edb7b305281f7d7afb5bd7dc5506878a9e36476cf0ca78e0a6c1",
    blockTime: 1795745686,
    gasUsed: "120814",
    sender: "agent",
  },
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "63010831",
    logIndex: 110,
    transactionHash: "0xff1f5a3bb87c5bb4dba236565f24e68146c3b0981d4942be965c21950b53c503",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0xca1a95cee8835f737d7409e85f7e314a7114c45f85c602a47379644a2b417728",
      "0x000000000000000000000000b2000000000000000000002d0ba3164cc74f58b7",
    ],
    data: "0x0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000046c14c0000000000000000000000000000000000000000000000000000000000000001000000000000000000000000000000000000000000000000000000000000000095696cf56c271cd3c34db96f578e1dec94da7cb802b39e64d13067c542fe8f87",
    blockTime: 1795792541,
    gasUsed: "753597",
    sender: "agent",
  },
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "63010853",
    logIndex: 228,
    transactionHash: "0xdd01af80020bcf80fd4e71aca45b539a2c78d807607cd785edd8cd31b808ff69",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0xe63a8378b25098e0aa5cb371aaf38430110cf1300a0fb6cec57c109f29ff8a11",
      "0x000000000000000000000000b200000000000000000000c2e324d24d7eecd1fb",
    ],
    data: "0x0000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000046c14c00000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000000090ac5b4aab31b23b17dd934e2fa563dcf81f0d8a74c169a6fbc5b2ecf6b8118",
    blockTime: 1795792546,
    gasUsed: "765024",
    sender: "agent",
  },
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "63059534",
    logIndex: 239,
    transactionHash: "0x605ea741681e3a105020a2de2491829b2cc58707b5f2f89b8f7c7cf58986e0e2",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0x6c8dad97c451bb7768d8a3cca0d6b477c4c9765b4676e6ee48f549fc6bfcb2b3",
      "0x000000000000000000000000b200000000000000000000c2e324d24d7eecd1fb",
    ],
    data: "0x000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000f424000000000000000000000000000000000000000000000000000000000000000010000000000000000000000000000000000000000000000000000000000000000506270df3ab0a0b7b3bf4fb0192a9b62cd266640ddbcf5b0cf0bd0b601e6006a",
    blockTime: 1795802282,
    gasUsed: "737962",
    sender: "probe",
  },
  {
    address: "0x3F956072d18ddD20d5eFb74e9CCabf8Deade699b",
    blockNumber: "63060437",
    logIndex: 165,
    transactionHash: "0x7c086145003fde5a42437d9d3637d51e694f6b371d63fbb9669a9538745c1f0f",
    topics: [
      "0x31e6f801fe8c4e61fff662a75a05831c8f1341359c56a18463b2a33bfa2df322",
      "0x1b3e7336bccbb9dd96b384bc570eb4413924d7a2e41e4a0f7cd61e77786b0a87",
      "0x000000000000000000000000b2000000000000000000002d0ba3164cc74f58b7",
    ],
    data: "0x000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000f424000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000000006396d82d2a42d890b3fa2ac35975169403959f1c53c0e38644c883b6c99f1b714",
    blockTime: 1795802463,
    gasUsed: "120499",
    sender: "probe",
  },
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

/**
 * Every Decision log of the Base mainnet vault this build records, oldest first: the server HTML and the rows the
 * landing, /ledger and /now show before Base is read or if the read fails, and the block times and gas /ledger and /now
 * give a snapshot row before they read its transaction.
 */
export const MAINNET_DECISIONS = fact<readonly RecordedLog[]>(
  [...OLDER, ...RECORDED_LATEST],
  // Each log is the vault's Decision log in its tx's receipt (eth_getTransactionReceipt), with its block's timestamp
  // (eth_getBlockByNumber), the tx's gasUsed, and its sender (eth_getTransactionByHash) labelled as lib/chain/ledger.ts
  // senderLabel does against the vault's owner() 0x3c3a66f7...1D6a, read from base-rpc.publicnode.com and
  // mainnet.base.org: the owner's two smoke-test Decisions on 2026-11-24 UTC; on 2026-11-27 UTC the first Decision of
  // Maat's agent (02:14), sent by its executor 0x9bC6E49d...115A, its two allowed buys (15:15) and two probes (17:58,
  // 18:01), whose maat:v1 blobs carry k=probe; on 2026-11-30 UTC the agent's allowed sell of AAPLc (17:44); on
  // 2026-12-01 UTC the agent's compute bill (23:02), a PAY_EXPENSE of 1.002822 USDC to the owner's address, the only
  // payee the vault allows, whose maat:v1 blob carries k=bill; on 2026-12-06 UTC its second compute bill (07:04), a
  // PAY_EXPENSE of 1.005324 USDC to the same address, whose blob carries k=bill too; on 2026-12-09 UTC the agent's
  // allowed sell of GOOGLc (20:27), which Claude proposed; on 2026-12-10 UTC its third compute bill (11:13), a
  // PAY_EXPENSE of 1.005566 USDC to the same address, whose blob carries k=bill; on 2026-12-14 UTC its fourth compute
  // bill (20:37), a PAY_EXPENSE of 1.000260 USDC to the same address, whose blob carries k=bill. The snapshot's scan
  // from the deploy block 61,698,517 through block 70,810,713 found these thirteen Decision logs and no other; /ledger
  // and the landing read any later one from Base.
  "test/recorded-decisions.test.ts: each log is the committed snapshot's, and its block time, gas and sender are its tx's on Base (test/fixtures/decision-txs.json)",
);

/** The token a recorded Decision names: its log's third topic, lowercased. */
const tokenOf = (l: RecordedLog) => `0x${(l.topics[2] ?? "").slice(26)}`.toLowerCase();

/**
 * The decimals of each stock the recorded Decisions name, by lowercased address: what /ledger and /ledger/<n> print a
 * SELL's stock amount in before Base is read, as the ledger's loader does with the decimals() it reads. Each is a B20
 * token, with B20_DECIMALS (content/b20-nav.ts); test/recorded-decisions.test.ts holds each to the token's decimals() on
 * Base (test/fixtures/decision-txs.json).
 */
export const RECORDED_DECIMALS: Readonly<Record<string, number>> = Object.fromEntries(
  NAV_TOKENS.filter((t) => MAINNET_DECISIONS.value.some((l) => tokenOf(l) === t.token.toLowerCase())).map((t) => [t.token.toLowerCase(), B20_DECIMALS]),
);
