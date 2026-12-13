/** A titled group inside the filters column. */
export default function Facet({ id, title, hint, children }) {
  return (
    <section className="facet">
      <h3 id={`${id}-label`}>{title}</h3>
      <div className="options" id={id} role="group" aria-labelledby={`${id}-label`}>
        {children}
      </div>
      {hint && <p className="hint">{hint}</p>}
    </section>
  );
}
