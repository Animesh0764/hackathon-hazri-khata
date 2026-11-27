/**
 * Golden corpus for the rule-based interpreter.
 * Workers: Raju (राजू), Sunita (सुनीता), Mohan (मोहन), Pappu (पप्पू, nickname "Bunty"); weekly off Sunday.
 * Today: Saturday 28 Nov 2026. Dates are offsets in days from today.
 * Each expectation: [workerId | "?name" | "*all", type, dayOffset, rupees | null]
 */
export type Expect = [string, string | null, number, number | null];
export interface Case {
  text: string;
  expect: Expect[];
  /** cases used in the demo video must pass, always */
  demo?: boolean;
  /** questions the interpreter must raise */
  asks?: string[];
}

const SUN = -6; // 22 Nov 2026

export const CORPUS: Case[] = [
  // ---- demo script ----
  {
    demo: true,
    text: "Raju half day tha, Sunita ko 500 advance diya, Mohan Sunday ko bhi aaya",
    expect: [
      ["raju", "half_day", 0, null],
      ["sunita", "advance", 0, 500],
      ["mohan", "extra_day", SUN, null],
    ],
  },
  {
    demo: true,
    text: "राजू हाफ डे था, सुनीता को 500 एडवांस दिया, मोहन संडे को भी आया",
    expect: [
      ["raju", "half_day", 0, null],
      ["sunita", "advance", 0, 500],
      ["mohan", "extra_day", SUN, null],
    ],
  },
  {
    demo: true,
    text: "Raju nahi aaya, baaki sab aaye",
    expect: [
      ["raju", "absent", 0, null],
      ["sunita", "present", 0, null],
      ["mohan", "present", 0, null],
      ["pappu", "present", 0, null],
    ],
  },
  {
    demo: true,
    text: "aaj sab aaye",
    expect: [
      ["raju", "present", 0, null],
      ["sunita", "present", 0, null],
      ["mohan", "present", 0, null],
      ["pappu", "present", 0, null],
    ],
  },
  { demo: true, text: "kal Sunita nahi aayi", expect: [["sunita", "absent", -1, null]] },
  {
    demo: true,
    text: "Mohan ko dedh hazaar advance diya",
    expect: [["mohan", "advance", 0, 1500]],
  },
  { demo: true, text: "Raju ko 4000 tankhwah de di", expect: [["raju", "wage_paid", 0, 4000]] },
  {
    demo: true,
    text: "Sonu ko 500 diya",
    expect: [["?sonu", null, 0, 500]],
    asks: ["unknown_worker", "money_type"],
  },
  {
    demo: true,
    text: "Sunita ko 500 diya",
    expect: [["sunita", null, 0, 500]],
    asks: ["money_type"],
  },
  { demo: true, text: "Bunty aaya", expect: [["pappu", "present", 0, null]] },

  // ---- attendance, Roman ----
  { text: "Raju aaya", expect: [["raju", "present", 0, null]] },
  { text: "Raju aa gaya", expect: [["raju", "present", 0, null]] },
  { text: "Sunita aayi", expect: [["sunita", "present", 0, null]] },
  { text: "Sunita present hai", expect: [["sunita", "present", 0, null]] },
  { text: "Mohan nahi aaya", expect: [["mohan", "absent", 0, null]] },
  { text: "Mohan aaya nahi", expect: [["mohan", "absent", 0, null]] },
  { text: "Mohan ki chhutti thi", expect: [["mohan", "absent", 0, null]] },
  { text: "Raju absent", expect: [["raju", "absent", 0, null]] },
  { text: "Raju gayab tha", expect: [["raju", "absent", 0, null]] },
  { text: "Sunita half day", expect: [["sunita", "half_day", 0, null]] },
  { text: "Sunita aadha din aayi", expect: [["sunita", "half_day", 0, null]] },
  { text: "Raju ne overtime kiya", expect: [["raju", "extra_day", 0, null]] },
  { text: "Mohan extra din aaya", expect: [["mohan", "extra_day", 0, null]] },
  {
    text: "Raju aur Mohan nahi aaye",
    expect: [
      ["raju", "absent", 0, null],
      ["mohan", "absent", 0, null],
    ],
  },
  {
    text: "Raju aur Sunita aaye",
    expect: [
      ["raju", "present", 0, null],
      ["sunita", "present", 0, null],
    ],
  },
  {
    text: "Raju, Sunita, Mohan teeno aaye",
    expect: [
      ["raju", "present", 0, null],
      ["sunita", "present", 0, null],
      ["mohan", "present", 0, null],
    ],
  },
  {
    text: "Raju aaya Sunita nahi aayi",
    expect: [
      ["raju", "present", 0, null],
      ["sunita", "absent", 0, null],
    ],
  },
  {
    text: "Raju aaya, Sunita half day, Mohan chhutti",
    expect: [
      ["raju", "present", 0, null],
      ["sunita", "half_day", 0, null],
      ["mohan", "absent", 0, null],
    ],
  },
  {
    text: "sab aaye",
    expect: [
      ["raju", "present", 0, null],
      ["sunita", "present", 0, null],
      ["mohan", "present", 0, null],
      ["pappu", "present", 0, null],
    ],
  },
  {
    text: "sab log aaye the",
    expect: [
      ["raju", "present", 0, null],
      ["sunita", "present", 0, null],
      ["mohan", "present", 0, null],
      ["pappu", "present", 0, null],
    ],
  },
  {
    text: "Sunita half day, baaki sab aaye",
    expect: [
      ["sunita", "half_day", 0, null],
      ["raju", "present", 0, null],
      ["mohan", "present", 0, null],
      ["pappu", "present", 0, null],
    ],
  },
  { text: "Pappu aaya", expect: [["pappu", "present", 0, null]] },

  // ---- dates ----
  { text: "kal Raju nahi aaya", expect: [["raju", "absent", -1, null]] },
  { text: "Raju kal nahi aaya", expect: [["raju", "absent", -1, null]] },
  { text: "parson Mohan half day tha", expect: [["mohan", "half_day", -2, null]] },
  { text: "Mohan Sunday ko aaya", expect: [["mohan", "extra_day", SUN, null]] },
  { text: "Sunita somvar ko nahi aayi", expect: [["sunita", "absent", -5, null]] },
  { text: "Raju 25 tarikh ko nahi aaya", expect: [["raju", "absent", -3, null]] },
  {
    text: "kal Raju aaya, Sunita nahi aayi",
    expect: [
      ["raju", "present", -1, null],
      ["sunita", "absent", -1, null],
    ],
  },
  { text: "aaj Raju aaya", expect: [["raju", "present", 0, null]] },
  { text: "Raju friday ko half day tha", expect: [["raju", "half_day", -1, null]] },

  // ---- money ----
  { text: "Sunita ko 500 advance diya", expect: [["sunita", "advance", 0, 500]] },
  { text: "Sunita ne 500 advance liya", expect: [["sunita", "advance", 0, 500]] },
  { text: "Sunita ko advance 500", expect: [["sunita", "advance", 0, 500]] },
  { text: "Raju ko 200 kharcha diya", expect: [["raju", "advance", 0, 200]] },
  { text: "Raju ne 300 udhaar liya", expect: [["raju", "advance", 0, 300]] },
  { text: "Mohan ko dhai sau advance", expect: [["mohan", "advance", 0, 250]] },
  { text: "Mohan ko saadhe paanch sau advance diya", expect: [["mohan", "advance", 0, 550]] },
  { text: "Raju ko do hazaar advance", expect: [["raju", "advance", 0, 2000]] },
  { text: "Sunita ko 12000 salary di", expect: [["sunita", "wage_paid", 0, 12000]] },
  { text: "Sunita ki tankhwah 12 hazaar de di", expect: [["sunita", "wage_paid", 0, 12000]] },
  { text: "Raju ko ₹1,500 advance", expect: [["raju", "advance", 0, 1500]] },
  { text: "Raju ko Rs 700 advance diya", expect: [["raju", "advance", 0, 700]] },
  { text: "Raju ko 5k advance", expect: [["raju", "advance", 0, 5000]] },
  {
    text: "Raju ko advance diya",
    expect: [["raju", "advance", 0, null]],
    asks: ["missing_amount"],
  },
  { text: "kal Mohan ko 300 advance diya", expect: [["mohan", "advance", -1, 300]] },
  {
    text: "Raju ko 500 advance aur 200 kharcha",
    expect: [
      ["raju", "advance", 0, 500],
      ["raju", "advance", 0, 200],
    ],
  },
  {
    text: "Raju ko 500 advance, Mohan ko 300",
    expect: [
      ["raju", "advance", 0, 500],
      ["mohan", null, 0, 300],
    ],
    asks: ["money_type"],
  },
  { text: "Raju ka hisaab kar diya 6000", expect: [["raju", "wage_paid", 0, 6000]] },
  { text: "Raju ki majduri 3600 di", expect: [["raju", "wage_paid", 0, 3600]] },

  // ---- attendance + money together ----
  {
    text: "Raju aaya aur 500 advance liya",
    expect: [
      ["raju", "present", 0, null],
      ["raju", "advance", 0, 500],
    ],
  },
  {
    text: "Raju half day tha aur 200 kharcha liya",
    expect: [
      ["raju", "half_day", 0, null],
      ["raju", "advance", 0, 200],
    ],
  },
  {
    text: "Raju aaya, 500 advance bhi diya",
    expect: [
      ["raju", "present", 0, null],
      ["raju", "advance", 0, 500],
    ],
  },
  {
    text: "Sunita nahi aayi par 1000 advance le gayi",
    expect: [
      ["sunita", "absent", 0, null],
      ["sunita", "advance", 0, 1000],
    ],
  },

  // ---- Devanagari ----
  { text: "राजू आया", expect: [["raju", "present", 0, null]] },
  { text: "राजू नहीं आया", expect: [["raju", "absent", 0, null]] },
  { text: "सुनीता आधा दिन आई", expect: [["sunita", "half_day", 0, null]] },
  { text: "मोहन की छुट्टी थी", expect: [["mohan", "absent", 0, null]] },
  { text: "कल राजू नहीं आया", expect: [["raju", "absent", -1, null]] },
  { text: "सुनीता को पांच सौ एडवांस दिया", expect: [["sunita", "advance", 0, 500]] },
  { text: "सुनीता को ५०० एडवांस दिया", expect: [["sunita", "advance", 0, 500]] },
  { text: "मोहन को डेढ़ हज़ार एडवांस", expect: [["mohan", "advance", 0, 1500]] },
  { text: "राजू को ढाई सौ खर्चा दिया", expect: [["raju", "advance", 0, 250]] },
  { text: "राजू को 4000 तनख्वाह दे दी", expect: [["raju", "wage_paid", 0, 4000]] },
  {
    text: "सब आए",
    expect: [
      ["raju", "present", 0, null],
      ["sunita", "present", 0, null],
      ["mohan", "present", 0, null],
      ["pappu", "present", 0, null],
    ],
  },
  {
    text: "राजू नहीं आया बाकी सब आए",
    expect: [
      ["raju", "absent", 0, null],
      ["sunita", "present", 0, null],
      ["mohan", "present", 0, null],
      ["pappu", "present", 0, null],
    ],
  },
  {
    text: "राजू और मोहन नहीं आए",
    expect: [
      ["raju", "absent", 0, null],
      ["mohan", "absent", 0, null],
    ],
  },
  { text: "मोहन इतवार को भी आया", expect: [["mohan", "extra_day", SUN, null]] },
  { text: "पप्पू आया", expect: [["pappu", "present", 0, null]] },
  {
    text: "राजू आया और 500 एडवांस लिया",
    expect: [
      ["raju", "present", 0, null],
      ["raju", "advance", 0, 500],
    ],
  },
  { text: "परसों सुनीता हाफ डे थी", expect: [["sunita", "half_day", -2, null]] },
  { text: "राजू को 500 दिया", expect: [["raju", null, 0, 500]], asks: ["money_type"] },
  { text: "सोनू आया", expect: [["?सोनू", "present", 0, null]], asks: ["unknown_worker"] },

  // ---- recogniser spelling noise ----
  { text: "Rajoo half day tha", expect: [["raju", "half_day", 0, null]] },
  { text: "Suneeta aayi", expect: [["sunita", "present", 0, null]] },
  { text: "Sunitha ko 500 advance", expect: [["sunita", "advance", 0, 500]] },
  { text: "Mohun nahi aaya", expect: [["mohan", "absent", 0, null]] },
  { text: "raju HALF DAY tha.", expect: [["raju", "half_day", 0, null]] },
  { text: "Raju haaf day tha", expect: [["raju", "half_day", 0, null]] },
  { text: "Sunita ko 500 adwance diya", expect: [["sunita", "advance", 0, 500]] },
  { text: "Raju nahin aaya", expect: [["raju", "absent", 0, null]] },
  { text: "Raju nai aaya", expect: [["raju", "absent", 0, null]] },
  { text: "Raju chutti pe tha", expect: [["raju", "absent", 0, null]] },

  // ---- unknown / nothing ----
  { text: "Sonu nahi aaya", expect: [["?sonu", "absent", 0, null]], asks: ["unknown_worker"] },
  {
    text: "Deepak ko 300 advance",
    expect: [["?deepak", "advance", 0, 300]],
    asks: ["unknown_worker"],
  },
  { text: "chai peeni hai", expect: [] },
  { text: "", expect: [] },
  { text: "hmm", expect: [] },
];

// Template expansions: every worker × every common phrasing, both scripts.
const names: [string, string, string][] = [
  ["raju", "Raju", "राजू"],
  ["sunita", "Sunita", "सुनीता"],
  ["mohan", "Mohan", "मोहन"],
];
const templates: [string, string, string, number | null][] = [
  ["{r} aaya", "{d} आया", "present", null],
  ["{r} nahi aaya", "{d} नहीं आया", "absent", null],
  ["{r} half day tha", "{d} हाफ डे था", "half_day", null],
  ["{r} ko 300 advance diya", "{d} को 300 एडवांस दिया", "advance", 300],
  ["{r} ko 1200 tankhwah di", "{d} को 1200 तनख्वाह दी", "wage_paid", 1200],
  ["kal {r} nahi aaya", "कल {d} नहीं आया", "absent", null],
];
for (const [id, r, d] of names) {
  for (const [rt, dt, type, amt] of templates) {
    const offset = rt.startsWith("kal") ? -1 : 0;
    CORPUS.push({ text: rt.replace("{r}", r), expect: [[id, type, offset, amt]] });
    CORPUS.push({ text: dt.replace("{d}", d), expect: [[id, type, offset, amt]] });
  }
}
