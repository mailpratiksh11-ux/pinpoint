import { count } from "../../format.js";

/** One radio or checkbox row in a filter list. */
export default function OptionButton({ id, label, value, selected, multi = false, group = false, onClick }) {
  const known = value != null;
  return (
    <button
      type="button"
      className={`option${multi ? " multi" : ""}${group ? " all" : ""}`}
      data-id={id}
      aria-pressed={selected}
      disabled={known && value === 0 && !selected}
      onClick={onClick}
    >
      <span className="mark" aria-hidden="true" />
      <span className="label">{label}</span>
      {known && <span className="count">{count(value)}</span>}
    </button>
  );
}
