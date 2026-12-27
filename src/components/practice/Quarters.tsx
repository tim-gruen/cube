/** The four quarters, as far as they are done: the cube has been understood. */
export function Quarters({ done }: { done: number }) {
  return (
    <span className="inline-flex gap-1.5" role="img" aria-label={`${done} of 4 turns`}>
      {[1, 2, 3, 4].map((k) => (
        <span key={k} className={`size-2.5 rounded-full ${k <= done ? "bg-white" : "bg-gray-600"}`} />
      ))}
    </span>
  );
}
