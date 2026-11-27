import { computeStatement, explainStatement, type Lang, monthOf, withHistory } from "@hk/domain";
import type { Store, WorkerView } from "../repos/store";

/** Statement for a worker and month, counted up to today for the running month. */
export function statementFor(
  store: Store,
  worker: WorkerView,
  month: string | undefined,
  today: string,
  lang: Lang,
) {
  const m = month ?? monthOf(today);
  const entries = store.entriesFor(worker.id);
  const asOf = m === monthOf(today) ? today : `${m}-31`;
  const statement = computeStatement(
    store.payrollWorker(worker),
    entries,
    m,
    asOf > today ? today : asOf,
    store.rules(),
  );
  const explanation = explainStatement(statement, worker.name, lang);
  const monthEntries = withHistory(entries).filter((r) => r.entry.date.startsWith(m));
  return { statement, explanation, entries: monthEntries };
}
