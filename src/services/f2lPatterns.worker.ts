/** Reads F2Ls and works out what they show together, away from the page (logic/f2lPatterns/reading). */

import { type Answer, type Asked, reader } from "../logic/f2lPatterns/reading";

const answer = reader();
self.onmessage = (e: MessageEvent<Asked>) => (self as unknown as { postMessage: (m: Answer) => void }).postMessage(answer(e.data));
