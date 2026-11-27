import { formatINR, type Paise } from "../money";
import type { MonthStatement } from "./compute";

export type Lang = "hi" | "en";

export interface StatementLine {
  label: string;
  amountPaise: Paise;
  /** "+" adds to pay, "-" reduces it, "=" is a total */
  sign: "+" | "-" | "=";
}

export interface StatementExplanation {
  title: string;
  lines: StatementLine[];
  /** One paragraph meant to be spoken slowly by TTS. */
  speech: string;
  notes: string[];
}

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
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "₹10,600" without the symbol, for speech: "10,600 रुपये" reads naturally. */
const spoken = (p: Paise) => formatINR(p).replace("₹", "");

function monthName(month: string, lang: Lang): string {
  const m = Number(month.slice(5, 7));
  return (lang === "hi" ? MONTHS_HI : MONTHS_EN)[m - 1] ?? month;
}

/**
 * Turns a statement into on-screen lines and a spoken paragraph. Every number in the
 * speech comes from the statement; nothing is recalculated here.
 */
export function explainStatement(
  s: MonthStatement,
  workerName: string,
  lang: Lang,
): StatementExplanation {
  return lang === "hi" ? explainHi(s, workerName) : explainEn(s, workerName);
}

function explainHi(s: MonthStatement, name: string): StatementExplanation {
  const lines: StatementLine[] = [];
  const speech: string[] = [];
  const notes: string[] = [];
  const d = s.days;
  const mon = monthName(s.month, "hi");

  speech.push(`${name}, ${mon} का हिसाब।`);
  if (s.payType === "daily") {
    const parts = [`${d.present + d.extraDay} पूरे दिन`];
    if (d.halfDay) parts.push(`${d.halfDay} आधे दिन`);
    speech.push(`${parts.join(", ")} काम किया।`);
    speech.push(`${spoken(s.ratePaise)} रुपये रोज़ के हिसाब से ${spoken(s.grossPaise)} रुपये बने।`);
    lines.push({
      label: `${d.present + d.extraDay} पूरे दिन, ${d.halfDay} आधे दिन × ${formatINR(s.ratePaise)}`,
      amountPaise: s.grossPaise,
      sign: "+",
    });
  } else {
    speech.push(`महीने की तनख्वाह ${spoken(s.ratePaise)} रुपये।`);
    lines.push({ label: "तनख्वाह (अब तक)", amountPaise: s.basePaise, sign: "+" });
    if (s.absenceDeductionPaise) {
      const off = [d.absent ? `${d.absent} छुट्टी` : "", d.halfDay ? `${d.halfDay} आधे दिन` : ""]
        .filter(Boolean)
        .join(", ");
      speech.push(`${off} के ${spoken(s.absenceDeductionPaise)} रुपये कटे।`);
      lines.push({ label: `छुट्टी कटौती (${off})`, amountPaise: s.absenceDeductionPaise, sign: "-" });
    }
    if (s.extraPaise) {
      speech.push(`${d.extraDay} एक्स्ट्रा दिन के ${spoken(s.extraPaise)} रुपये जुड़े।`);
      lines.push({ label: `एक्स्ट्रा दिन (${d.extraDay})`, amountPaise: s.extraPaise, sign: "+" });
    }
    speech.push(`कुल ${spoken(s.grossPaise)} रुपये बने।`);
  }
  lines.push({ label: "कुल कमाई", amountPaise: s.grossPaise, sign: "=" });

  if (s.recoveredPaise) {
    speech.push(`एडवांस के ${spoken(s.recoveredPaise)} रुपये कटे।`);
    lines.push({ label: "एडवांस कटा", amountPaise: s.recoveredPaise, sign: "-" });
  }
  if (s.wagePaidPaise) {
    speech.push(`${spoken(s.wagePaidPaise)} रुपये पहले ही दे दिए।`);
    lines.push({ label: "पहले दिए", amountPaise: s.wagePaidPaise, sign: "-" });
  }
  speech.push(`आपको ${spoken(s.netPaise)} रुपये मिलने हैं।`);
  lines.push({ label: "देना है", amountPaise: s.netPaise, sign: "=" });

  if (s.carryOutPaise) {
    const why = s.capApplied
      ? `कानून के हिसाब से एक महीने में कमाई का ${s.capPct}% से ज़्यादा नहीं कटता, इसलिए `
      : "";
    speech.push(`${why}बाकी एडवांस ${spoken(s.carryOutPaise)} रुपये अगले महीने कटेगा।`);
    notes.push(`बाकी एडवांस ${formatINR(s.carryOutPaise)} अगले महीने`);
  }
  if (s.capApplied) notes.push(`कटौती ${s.capPct}% पर रोकी गई (Code on Wages, 2019)`);
  if (s.payType === "monthly" && d.unmarked)
    notes.push(`${d.unmarked} दिन बिना हाज़िरी — पूरे गिने गए`);

  return { title: `${name} — ${mon}`, lines, speech: speech.join(" "), notes };
}

function explainEn(s: MonthStatement, name: string): StatementExplanation {
  const lines: StatementLine[] = [];
  const speech: string[] = [];
  const notes: string[] = [];
  const d = s.days;
  const mon = monthName(s.month, "en");

  speech.push(`${name}, pay for ${mon}.`);
  if (s.payType === "daily") {
    speech.push(
      `${d.present + d.extraDay} full days and ${d.halfDay} half days at ${formatINR(s.ratePaise)} a day make ${formatINR(s.grossPaise)}.`,
    );
    lines.push({
      label: `${d.present + d.extraDay} full, ${d.halfDay} half days × ${formatINR(s.ratePaise)}`,
      amountPaise: s.grossPaise,
      sign: "+",
    });
  } else {
    speech.push(`Monthly salary ${formatINR(s.ratePaise)}.`);
    lines.push({ label: "Salary (so far)", amountPaise: s.basePaise, sign: "+" });
    if (s.absenceDeductionPaise) {
      speech.push(
        `${d.absent} days off and ${d.halfDay} half days cut ${formatINR(s.absenceDeductionPaise)}.`,
      );
      lines.push({
        label: `Leave cut (${d.absent} off, ${d.halfDay} half)`,
        amountPaise: s.absenceDeductionPaise,
        sign: "-",
      });
    }
    if (s.extraPaise) {
      speech.push(`${d.extraDay} extra days add ${formatINR(s.extraPaise)}.`);
      lines.push({ label: `Extra days (${d.extraDay})`, amountPaise: s.extraPaise, sign: "+" });
    }
  }
  lines.push({ label: "Earned", amountPaise: s.grossPaise, sign: "=" });
  if (s.recoveredPaise) {
    speech.push(`Advance recovered: ${formatINR(s.recoveredPaise)}.`);
    lines.push({ label: "Advance recovered", amountPaise: s.recoveredPaise, sign: "-" });
  }
  if (s.wagePaidPaise) {
    speech.push(`Already paid: ${formatINR(s.wagePaidPaise)}.`);
    lines.push({ label: "Already paid", amountPaise: s.wagePaidPaise, sign: "-" });
  }
  speech.push(`To pay: ${formatINR(s.netPaise)}.`);
  lines.push({ label: "To pay", amountPaise: s.netPaise, sign: "=" });
  if (s.carryOutPaise) {
    speech.push(`${formatINR(s.carryOutPaise)} of advance carries to next month.`);
    notes.push(`Advance left: ${formatINR(s.carryOutPaise)}`);
  }
  if (s.capApplied) notes.push(`Recovery capped at ${s.capPct}% of wages (Code on Wages, 2019)`);
  if (s.payType === "monthly" && d.unmarked)
    notes.push(`${d.unmarked} unmarked days counted as worked`);
  return { title: `${name} — ${mon}`, lines, speech: speech.join(" "), notes };
}
