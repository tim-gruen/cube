/**
 * Bundled algorithms that do not solve their case. They stay in the JSON, so
 * the position of every other one stays what old progress was stored under,
 * but they are offered nowhere: whoever had chosen one gets the case's default.
 */
const WITHDRAWN: Record<string, readonly string[]> = {
  H: ["M2 U2 M2 U' M2 U2 M2 U' M2 x2"],
  Ua: ["x U' L U M U' L' U2 R' U' M' U R U x'"],
};

export const isWithdrawn = (caseName: string, alg: string): boolean =>
  !!WITHDRAWN[caseName]?.includes(alg.replace(/[()]/g, "").replace(/\s+/g, " ").trim());
