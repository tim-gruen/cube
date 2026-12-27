import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { lookAt } from "../../logic/practice/lookAt";
import { LookPicture } from "./LookPicture";
import { Named } from "./Named";

const words = (html: string) => html.replace(/<[^>]*>/g, "");

test("the words stay as they are, each piece and place is shown once, stages have their colour", () => {
  const s = "The back left pair, blue-red, comes late: look for the back left corner before the OLL.";
  const html = renderToStaticMarkup(<Named>{s}</Named>);
  expect(words(html)).toBe(s);
  expect([...html.matchAll(/data-place="([^"]*)"/g)].map((m) => m[1])).toEqual(["BL"]);
  expect([...html.matchAll(/data-stickers="([^"]*)"/g)].map((m) => m[1])).toEqual(["BR"]);
  expect(html).toContain('class="stage-word"');
  expect(renderToStaticMarkup(<Named>{null}</Named>)).toBe("");
});

test("where to look: numbered where one comes after the other, nothing for a cue without a place", () => {
  expect(words(renderToStaticMarkup(<LookPicture look={lookAt({ id: "pll-see" })!} />))).toBe("12");
  expect(words(renderToStaticMarkup(<LookPicture look={lookAt({ id: "oll-before" })!} />))).toBe("");
  expect([lookAt({ id: "cross-stops" }), lookAt({ id: "pll-see", name: "T", kind: "pll" }), lookAt({ id: "slot-unseen", slots: ["BL"] })]).toEqual([null, null, null]);
});
