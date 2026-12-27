import { useEffect, useRef, useState } from "react";

/** What a click asked for, dropped when the page goes or the dialog closes meanwhile. */
export function useAsked<T>() {
  const [got, setGot] = useState<{ is: "" | "busy" | "none" } | { is: "open"; value: T }>({ is: "" });
  const call = useRef<AbortController | null>(null);
  useEffect(() => () => call.current?.abort(), []);
  const ask = (work: (signal: AbortSignal) => Promise<T | null>) => {
    call.current?.abort();
    const mine = (call.current = new AbortController());
    setGot({ is: "busy" });
    work(mine.signal).then(
      (value) => !mine.signal.aborted && setGot(value === null ? { is: "none" } : { is: "open", value }),
      () => !mine.signal.aborted && setGot({ is: "none" })
    );
  };
  return { got, ask, close: () => setGot({ is: "" }) };
}
