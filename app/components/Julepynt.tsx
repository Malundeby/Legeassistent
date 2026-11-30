/**
 * Mild Christmas look (Visning → Juletema in the profile). Plain markup with
 * no JavaScript: it is hidden unless <html data-jul="pa">, which is set
 * before first paint from the user's choice and the date (1 Dec–6 Jan).
 */

const BULBS = 16;
// Fixed positions, sizes and timings, so server and browser render the same.
const FLAKES = Array.from({ length: 18 }, (_, i) => ({
  left: (i * 37 + 11) % 100,
  size: 4 + ((i * 7) % 5),
  duration: 14 + ((i * 5) % 11),
  delay: -((i * 13) % 24),
  drift: ((i % 3) - 1) * 24
}));

/** A string of small lights along the top of the page header. */
export function Julelys() {
  return (
    <div className="jul-lys" aria-hidden="true">
      {Array.from({ length: BULBS }, (_, i) => (
        <span key={i} />
      ))}
    </div>
  );
}

/** A few slow snowflakes over the page. Still for those who prefer less motion. */
export function Snofall() {
  return (
    <div className="jul-sno" aria-hidden="true">
      {FLAKES.map((f, i) => (
        <span
          key={i}
          style={
            {
              left: `${f.left}%`,
              width: f.size,
              height: f.size,
              animationDuration: `${f.duration}s`,
              animationDelay: `${f.delay}s`,
              "--drift": `${f.drift}px`
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}
