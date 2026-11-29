import { addDays, type ISODate, parseISO } from "../dates/resolve";
import type { DraftEntry, Question } from "../interpret/types";
import { formatINR } from "../money";
import type { Lang } from "../payroll/explain";

export type { Lang };

const MONTHS_HI = [
  "जनवरी",
  "फरवरी",
  "मार्च",
  "अप्रैल",
  "मई",
  "जून",
  "जुलाई",
  "अगस्त",
  "सितंबर",
  "अक्टूबर",
  "नवंबर",
  "दिसंबर",
];
const MONTHS_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** Lines the app speaks and shows, outside of read-backs. Hindi is written for TTS (Devanagari). */
export const PROMPTS = {
  hi: {
    askOwner: "नमस्ते! अपना नाम और दुकान का नाम बताइए।",
    askShop: (name: string) => `${name} जी, आपकी दुकान या काम का नाम क्या है? नहीं है तो 'आगे' बोलिए।`,
    askWorkers:
      "आपके साथ कौन-कौन काम करता है, और कितना पैसा मिलता है? जैसे: राजू 600 रोज़, सुनीता 12 हज़ार महीना।",
    askMoreWorkers: "और कोई है? नहीं तो 'बस' बोलिए।",
    askDues: "किसी का पुराना एडवांस बाकी है? जैसे: राजू का डेढ़ हज़ार। नहीं तो 'नहीं' बोलिए।",
    rules: "सन्डे छुट्टी, हाफ डे पर आधा पैसा, एक महीने में कमाई का आधे से ज़्यादा एडवांस नहीं कटेगा। ठीक है?",
    setupDone: "हो गया! अब बोलिए, आज कौन आया?",
    homePrompt: "बोलिए, आज कौन आया?",
    saved: (n: number) => `${n} ${n === 1 ? "एंट्री" : "एंट्रीज़"} लिख दी।`,
    discarded: "ठीक है, कुछ नहीं लिखा।",
    notUnderstood: "समझ नहीं आया, दोबारा बोलिए। जैसे: राजू हाफ डे था, सुनीता को 500 एडवांस दिया।",
    noSpeech: "आवाज़ साफ़ नहीं आई, फिर से बोलिए।",
    typeInstead: "माइक से नहीं हो रहा। नीचे लिखकर भी चलेगा।",
    whatWrong: "क्या बदलना है? जैसे: 'नहीं, 400 था' या 'सुनीता वाला हटाओ'।",
    confirmTail: "ठीक है?",
    askPayType: (name: string, amount: string) => `${name} को ${amount} रोज़ मिलते हैं या महीने के?`,
    askRate: (name: string) => `${name} को कितना पैसा मिलता है?`,
    confirmWorker: (name: string, pay: string) => `${name}, ${pay}। ठीक है?`,
    belowMinWage: (amount: string) => `ध्यान दें: दिल्ली में कम से कम मज़दूरी लगभग ${amount} रोज़ है।`,
  },
  en: {
    askOwner: "Hello! Tell me your name and your shop's name.",
    askShop: (name: string) =>
      `${name}, what's your shop or business called? Say 'skip' if it has none.`,
    askWorkers:
      "Who works with you, and how much are they paid? For example: Raju 600 a day, Sunita 12,000 a month.",
    askMoreWorkers: "Anyone else? Otherwise say 'that's all'.",
    askDues:
      "Does anyone still owe you an old advance? For example: Raju 1,500. Otherwise say 'no'.",
    rules:
      "Sunday off, half pay for a half day, and advances never take more than half of a month's pay. Okay?",
    setupDone: "All set! Now tell me, who came in today?",
    homePrompt: "Tell me, who came in today?",
    saved: (n: number) => `Saved ${n} ${n === 1 ? "entry" : "entries"}.`,
    discarded: "Okay, nothing saved.",
    notUnderstood: "I didn't get that. Try: Raju half day, Sunita 500 advance.",
    noSpeech: "I couldn't hear clearly. Please say it again.",
    typeInstead: "The mic isn't working. You can type below.",
    whatWrong: "What should change? For example: 'no, it was 400' or 'remove Sunita'.",
    confirmTail: "Okay?",
    askPayType: (name: string, amount: string) => `Is ${name}'s ${amount} per day or per month?`,
    askRate: (name: string) => `How much is ${name} paid?`,
    confirmWorker: (name: string, pay: string) => `${name}, ${pay}. Okay?`,
    belowMinWage: (amount: string) => `Note: Delhi's minimum wage is about ${amount} a day.`,
  },
} as const;

/** "आज" / "कल" / "22 नवंबर" */
export function dateWords(date: ISODate, today: ISODate, lang: Lang): string {
  if (date === today) return lang === "hi" ? "आज" : "today";
  if (date === addDays(today, -1)) return lang === "hi" ? "कल" : "yesterday";
  if (date === addDays(today, -2)) return lang === "hi" ? "परसों" : "day before yesterday";
  const { m, day } = parseISO(date);
  return lang === "hi" ? `${day} ${MONTHS_HI[m - 1]}` : `${day} ${MONTHS_EN[m - 1]}`;
}

const TYPE_WORDS = {
  hi: {
    present: "आया",
    absent: "छुट्टी",
    half_day: "हाफ डे",
    extra_day: "एक्स्ट्रा दिन",
    advance: "एडवांस",
    wage_paid: "तनख्वाह दी",
    opening_balance: "पुराना एडवांस",
  },
  en: {
    present: "present",
    absent: "absent",
    half_day: "half day",
    extra_day: "extra day",
    advance: "advance",
    wage_paid: "wages paid",
    opening_balance: "old advance",
  },
} as const;

export function entryLabel(e: DraftEntry, lang: Lang): string {
  if (!e.type) return lang === "hi" ? "पैसे दिए" : "money given";
  return TYPE_WORDS[lang][e.type];
}

/** "राजू — हाफ डे। सुनीता — 500 रुपये एडवांस। मोहन — 22 नवंबर, एक्स्ट्रा दिन। ठीक है?" */
export function readBack(
  entries: readonly DraftEntry[],
  names: (workerId: string) => string,
  today: ISODate,
  lang: Lang,
): string {
  const parts = entries.map((e) => {
    const who = e.workerId ? names(e.workerId) : e.workerText;
    const when = e.date === today ? "" : `${dateWords(e.date, today, lang)}, `;
    const what = entryLabel(e, lang);
    const money =
      e.amountPaise !== null
        ? lang === "hi"
          ? `${formatINR(e.amountPaise).replace("₹", "")} रुपये `
          : `${formatINR(e.amountPaise)} `
        : "";
    return lang === "hi" ? `${who} — ${when}${money}${what}।` : `${who}: ${when}${money}${what}.`;
  });
  return `${parts.join(" ")} ${PROMPTS[lang].confirmTail}`;
}

/** The spoken question for an open Question. */
export function questionText(
  q: Question,
  entries: readonly DraftEntry[],
  names: (workerId: string) => string,
  lang: Lang,
): string {
  const e = entries.find((x) => x.key === q.entryKey);
  const who = e ? (e.workerId ? names(e.workerId) : e.workerText) : "";
  const hi = lang === "hi";
  switch (q.kind) {
    case "which_worker": {
      const opts = q.options.map(names);
      return hi ? `${opts.join(" या ")} — कौन सा ${who}?` : `Which ${who}: ${opts.join(" or ")}?`;
    }
    case "unknown_worker":
      return hi
        ? `${who} लिस्ट में नहीं है। नया वर्कर जोड़ना है?`
        : `${who} isn't on your list. Add as a new worker?`;
    case "money_type": {
      const amt = e?.amountPaise ? formatINR(e.amountPaise).replace("₹", "") : "";
      return hi
        ? `${who} को ${amt} रुपये एडवांस था या तनख्वाह?`
        : `Was ${who}'s ₹${amt} an advance or wages?`;
    }
    case "missing_amount":
      return hi ? `${who} को कितने रुपये दिए?` : `How much did you give ${who}?`;
    case "amount_choice": {
      const [a, b] = q.options.map((o) => formatINR(Number(o)).replace("₹", ""));
      return hi ? `${who} को ${a} दिया या ${b}?` : `Did ${who} get ₹${a} or ₹${b}?`;
    }
    case "future_date":
      return hi
        ? "आगे की तारीख नहीं लिख सकते। कौन सा दिन था?"
        : "That date is in the future. Which day was it?";
  }
}
