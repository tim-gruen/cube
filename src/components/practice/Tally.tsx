/** Tries as dots: a passed one is filled, a missed one is a ring, one still to do a small point. In no order: only how many is kept. */
export function Tally({ passed, done, of = done, size = 12 }: { passed: number; done: number; of?: number; size?: number }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5" role="img" aria-label={`${passed} of ${done} passed`}>
      {Array.from({ length: Math.max(of, done) }, (_, i) => (
        <span key={i} className="grid place-items-center" style={{ width: size, height: size }}>
          <span className={`rounded-full ${i < passed ? "size-full bg-emerald-400" : i < done ? "size-full border-2 border-gray-400" : "size-1 bg-gray-500"}`} />
        </span>
      ))}
    </span>
  );
}
