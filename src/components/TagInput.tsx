import { type KeyboardEvent, useId, useState } from "react";

interface TagInputProps {
  label: string;
  hint?: string;
  tags: string[];
  onChange: (tags: string[]) => void;
  placeholder?: string;
  max?: number;
}

/** Keyboard-accessible tag editor: Enter or comma adds, Backspace on empty removes last. */
export function TagInput({ label, hint, tags, onChange, placeholder, max = 20 }: TagInputProps) {
  const [draft, setDraft] = useState("");
  const id = useId();
  const hintId = `${id}-hint`;

  const add = (value: string) => {
    const v = value.trim().replace(/,$/, "").trim();
    if (!v || tags.length >= max) return;
    if (tags.some((t) => t.toLowerCase() === v.toLowerCase())) return;
    onChange([...tags, v.slice(0, 80)]);
    setDraft("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      add(draft);
    } else if (e.key === "Backspace" && draft === "" && tags.length > 0) {
      onChange(tags.slice(0, -1));
    }
  };

  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="tag-input">
        <ul className="tag-list" aria-label={`${label} (${tags.length})`}>
          {tags.map((t) => (
            <li key={t} className="tag">
              <span>{t}</span>
              <button
                type="button"
                className="tag-remove"
                aria-label={`Remove ${t}`}
                onClick={() => onChange(tags.filter((x) => x !== t))}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
        <input
          id={id}
          value={draft}
          placeholder={placeholder}
          aria-describedby={hint ? hintId : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => draft && add(draft)}
        />
      </div>
      {hint && (
        <p id={hintId} className="hint">
          {hint}
        </p>
      )}
    </div>
  );
}
