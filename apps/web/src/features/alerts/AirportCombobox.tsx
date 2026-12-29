import { airportLabel, type Airport } from "@flight-radar/shared";
import { useEffect, useId, useState, type KeyboardEvent } from "react";
import { errorMessage } from "../../app/errorMessage.ts";
import fieldStyles from "../../components/TextField.module.scss";
import styles from "./AirportCombobox.module.scss";
import { useSearchAirportsQuery } from "./alertsApi.ts";

type Props = {
  label: string;
  value: Airport | null;
  error: string | undefined;
  onChange: (airport: Airport | null) => void;
};

export function AirportCombobox({ label, value, error, onChange }: Props) {
  const id = useId();
  const listId = `${id}-list`;
  const errorId = `${id}-error`;
  const [text, setText] = useState(value ? airportLabel(value) : "");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);

  const term = text.trim();
  const [delayedTerm, setDelayedTerm] = useState(term);
  useEffect(() => {
    const timer = setTimeout(() => setDelayedTerm(term), 250);
    return () => clearTimeout(timer);
  }, [term]);

  const searching = open && !value && term.length >= 2;
  // `currentData` belongs to this term only, a slower answer for an older one never shows up.
  const search = useSearchAirportsQuery(delayedTerm, { skip: !searching || delayedTerm !== term });
  const options = searching && delayedTerm === term ? (search.currentData ?? []) : [];
  const expanded = options.length > 0;
  const optionId = (index: number) => `${id}-option-${index}`;

  let status = "";
  if (open && !value && term.length === 1) status = "En az 2 harf yaz.";
  else if (searching && !expanded) {
    if (delayedTerm !== term || search.isFetching) status = "Aranıyor…";
    else if (search.error) status = errorMessage(search.error);
    else if (search.currentData) status = "Sonuç yok.";
  }

  useEffect(() => {
    if (active >= 0) document.getElementById(`${id}-option-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [active, id]);

  function close() {
    setOpen(false);
    setActive(-1);
  }

  function select(airport: Airport) {
    setText(airportLabel(airport));
    onChange(airport);
    close();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (!expanded) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive(active < 0 && step < 0 ? options.length - 1 : (active + step + options.length) % options.length);
    } else if (event.key === "Enter" && expanded) {
      // An open list must not send the form.
      event.preventDefault();
      const airport = options[active];
      if (airport) select(airport);
    } else if (event.key === "Escape") {
      event.preventDefault();
      if (open) close();
      else {
        setText("");
        onChange(null);
      }
    }
  }

  return (
    <div className={fieldStyles.field}>
      <label htmlFor={id}>{label}</label>
      <div className={styles.control}>
        <input
          id={id}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={listId}
          aria-activedescendant={expanded && active >= 0 ? optionId(active) : undefined}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          required
          autoComplete="off"
          spellCheck={false}
          maxLength={50}
          placeholder="Şehir veya havalimanı"
          value={text}
          onChange={(event) => {
            setText(event.target.value);
            setOpen(true);
            setActive(-1);
            if (value) onChange(null);
          }}
          onFocus={(event) => event.target.select()}
          onClick={() => setOpen(true)}
          onBlur={close}
          onKeyDown={handleKeyDown}
        />
        {/* Keeps the focus in the input while the list is clicked or scrolled. */}
        <div className={styles.popup} onMouseDown={(event) => event.preventDefault()}>
          <ul id={listId} role="listbox" aria-label={label} className={styles.list} hidden={!expanded}>
            {options.map((airport, index) => (
              <li
                key={airport.code}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                className={styles.option}
                onClick={() => select(airport)}
              >
                <span>{airportLabel(airport)}</span>
                <span className={styles.detail}>
                  {airport.name}, {airport.country}
                </span>
              </li>
            ))}
          </ul>
          <p role="status" className={status ? styles.status : undefined}>
            {status}
          </p>
        </div>
      </div>
      {error && (
        <p id={errorId} className={fieldStyles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
