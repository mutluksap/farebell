import { addDays } from "@flight-radar/shared";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { Button } from "../../components/Button.tsx";
import fieldStyles from "../../components/TextField.module.scss";
import styles from "./TripDates.module.scss";
import {
  addMonths,
  doneText,
  isComplete,
  monthOf,
  pickDay,
  setRoundTrip,
  startDraft,
  weekday,
  weeksOf,
  type TripDraft,
} from "./tripDates.ts";

// Flight dates have no time zone, see format.ts.
const shortDay = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", weekday: "short", timeZone: "UTC" });
const dayOfYear = new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const fullDay = new Intl.DateTimeFormat("tr-TR", { dateStyle: "full", timeZone: "UTC" });
const monthName = new Intl.DateTimeFormat("tr-TR", { month: "long", year: "numeric", timeZone: "UTC" });
const weekdays = [
  ["Pt", "Pazartesi"],
  ["Sa", "Salı"],
  ["Ça", "Çarşamba"],
  ["Pe", "Perşembe"],
  ["Cu", "Cuma"],
  ["Ct", "Cumartesi"],
  ["Pz", "Pazar"],
] as const;

const dayText = (date: string, format = shortDay) => (date ? format.format(new Date(date)) : "Tarih seç");

type Props = {
  departDate: string;
  returnDate: string; // "" = one way
  min: string;
  departError: string | undefined;
  returnError: string | undefined;
  onChange: (departDate: string, returnDate: string) => void;
};

export function TripDates({ departDate, returnDate, min, departError, returnError, onChange }: Props) {
  const id = useId();
  const fields = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<TripDraft | null>(null);

  // The calendar shows the year above the days, the form has to say it.
  const fieldText = (date: string) => dayText(date, date.slice(0, 4) === min.slice(0, 4) ? shortDay : dayOfYear);

  function open(picking: TripDraft["picking"]) {
    const element = dialog.current!;
    // Only used where the calendar opens below the fields.
    const box = fields.current!.getBoundingClientRect();
    element.style.setProperty("--top", `${box.bottom + window.scrollY}px`);
    element.style.setProperty("--left", `${box.left + window.scrollX}px`);
    setDraft(startDraft(departDate, returnDate, picking, min));
    element.showModal();
  }

  function finish() {
    if (draft && isComplete(draft)) onChange(draft.depart, draft.return);
    dialog.current!.close();
  }

  const field = (picking: TripDraft["picking"], label: string, value: string, error: string | undefined) => (
    <div className={styles.field}>
      <button
        type="button"
        className={styles.trigger}
        aria-haspopup="dialog"
        aria-describedby={error ? `${id}-${picking}` : undefined}
        data-invalid={error ? true : undefined}
        onClick={() => open(picking)}
      >
        <span className={styles.label}>{label}</span> <span>{value}</span>
      </button>
      {error && (
        <p id={`${id}-${picking}`} className={fieldStyles.error}>
          {error}
        </p>
      )}
    </div>
  );

  return (
    <div>
      <div ref={fields} className={styles.pair}>
        {field("depart", "Gidiş", fieldText(departDate), departError)}
        {field("return", "Dönüş", departDate && !returnDate ? "Tek yön" : fieldText(returnDate), returnError)}
      </div>
      <dialog
        ref={dialog}
        className={styles.dialog}
        aria-label="Tarih seç"
        onClose={() => setDraft(null)}
        // Only a click next to the calendar has the dialog itself as its target. The second click of a double click
        // on a field lands there too, right after the first one opened the calendar.
        onClick={(event) => event.target === dialog.current && event.detail < 2 && finish()}
      >
        {draft && (
          <Calendar draft={draft} min={min} onChange={setDraft} onDone={finish} onCancel={() => dialog.current!.close()} />
        )}
      </dialog>
    </div>
  );
}

type CalendarProps = {
  draft: TripDraft;
  min: string;
  onChange: (draft: TripDraft) => void;
  onDone: () => void;
  onCancel: () => void;
};

function Calendar({ draft, min, onChange, onDone, onCancel }: CalendarProps) {
  const headingId = useId();
  const typeName = useId();
  const grid = useRef<HTMLTableElement>(null);
  // The day that the arrow keys start from. Its month is on the screen.
  const [cursor, setCursor] = useState((draft.picking === "return" && draft.return) || draft.depart || min);
  const month = monthOf(cursor);
  const complete = isComplete(draft);

  const focusCursor = () => grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus();
  useEffect(() => {
    focusCursor();
    // Below the fields it can reach under the edge of the window.
    grid.current!.closest("dialog")!.scrollIntoView({ block: "nearest" });
  }, []);

  const show = (date: string) => setCursor(date < min ? min : date);

  function handleKeyDown(event: KeyboardEvent) {
    if (event.altKey || event.ctrlKey || event.metaKey) return; // shortcuts of the browser
    const target = {
      ArrowLeft: () => addDays(cursor, -1),
      ArrowRight: () => addDays(cursor, 1),
      ArrowUp: () => addDays(cursor, -7),
      ArrowDown: () => addDays(cursor, 7),
      Home: () => addDays(cursor, -weekday(cursor)),
      End: () => addDays(cursor, 6 - weekday(cursor)),
      PageUp: () => addMonths(cursor, event.shiftKey ? -12 : -1),
      PageDown: () => addMonths(cursor, event.shiftKey ? 12 : 1),
    }[event.key];
    if (!target) return;
    event.preventDefault();
    flushSync(() => show(target()));
    focusCursor();
  }

  function choose(day: string) {
    setCursor(day);
    onChange(pickDay(draft, day));
  }

  const tab = (picking: TripDraft["picking"], label: string, value: string) => (
    <button
      type="button"
      className={styles.trigger}
      aria-pressed={draft.picking === picking}
      onClick={() => {
        onChange({ ...draft, picking });
        if (value) show(value);
      }}
    >
      <span className={styles.label}>{label}</span> <span>{dayText(value)}</span>
    </button>
  );

  return (
    <div className={styles.calendar}>
      <div className={styles.top}>
        {/* Enter on a radio button would send the form behind the calendar. */}
        <fieldset className={styles.type} onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}>
          <legend>Yolculuk</legend>
          {[true, false].map((roundTrip) => (
            <label key={String(roundTrip)}>
              <input
                type="radio"
                name={typeName}
                checked={draft.roundTrip === roundTrip}
                onChange={() => onChange(setRoundTrip(draft, roundTrip))}
              />
              {roundTrip ? "Gidiş-dönüş" : "Tek yön"}
            </label>
          ))}
        </fieldset>
        <button type="button" className={styles.round} aria-label="Vazgeç" onClick={onCancel}>
          <Icon path="m2 2 10 10M12 2 2 12" />
        </button>
      </div>
      <div className={styles.pair}>
        {tab("depart", "Gidiş", draft.depart)}
        {draft.roundTrip && tab("return", "Dönüş", draft.return)}
      </div>
      <div className={styles.month}>
        <button
          type="button"
          className={styles.round}
          aria-label="Önceki ay"
          aria-disabled={month <= monthOf(min)} // not `disabled`: it would lose the keyboard focus
          onClick={() => show(addMonths(cursor, -1))}
        >
          <Icon path="M9 1 3 7l6 6" />
        </button>
        <h2 id={headingId} aria-live="polite">
          {monthName.format(new Date(month))}
        </h2>
        <button type="button" className={styles.round} aria-label="Sonraki ay" onClick={() => show(addMonths(cursor, 1))}>
          <Icon path="m5 1 6 6-6 6" />
        </button>
      </div>
      <div className={styles.weeks}>
        <table ref={grid} role="grid" className={styles.days} aria-labelledby={headingId} onKeyDown={handleKeyDown}>
          <thead>
            <tr>
              {weekdays.map(([short, long]) => (
                <th key={short} scope="col" abbr={long}>
                  {short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {weeksOf(month).map((week, i) => (
              <tr key={i}>
                {week.map((day, j) => {
                  if (!day) return <td key={j} />;
                  const start = day === draft.depart;
                  const end = day === draft.return;
                  const inside = draft.return !== "" && day >= draft.depart && day <= draft.return;
                  return (
                    <td
                      key={j}
                      aria-selected={start || end}
                      className={[inside && styles.inside, start && styles.start, end && styles.end].filter(Boolean).join(" ")}
                    >
                      <button
                        type="button"
                        tabIndex={day === cursor ? 0 : -1}
                        disabled={day < min}
                        aria-label={fullDay.format(new Date(day)) + (start ? ", gidiş" : "") + (end ? ", dönüş" : "")}
                        onClick={() => choose(day)}
                      >
                        {Number(day.slice(8))}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Not `disabled` for the same reason, and its text says what is missing. */}
      <Button aria-disabled={!complete} onClick={() => complete && onDone()}>
        {doneText(draft)}
      </Button>
    </div>
  );
}

const Icon = ({ path }: { path: string }) => (
  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
    <path d={path} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);
