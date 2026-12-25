import { expect, test } from "bun:test";
import { coverSizes, photoSrcSet, photoUrl } from "../photos";

const photo = { url: "/p", width: 1200, height: 800 };

test("offers smaller copies up to the original, and never a larger one", () => {
  expect(photoSrcSet(photo)).toBe("/p?w=160 160w, /p?w=480 480w, /p?w=960 960w, /p 1200w");
  expect(photoSrcSet({ url: "/p", width: 300 })).toBe("/p?w=160 160w, /p 300w");
  expect(photoUrl(photo, 480)).toBe("/p?w=480");
  expect(photoUrl({ url: "/p", width: 480 }, 480)).toBe("/p");
});

test("a landscape photo cropped by a portrait box asks for a wider copy", () => {
  expect(coverSizes(photo, 0.75, [["(min-width: 1px)", "100px"], [null, "50vw"]])).toBe("(min-width: 1px) calc(100px * 2.00), calc(50vw * 2.00)");
  expect(coverSizes({ width: 600, height: 1200 }, 1, [[null, "80px"]])).toBe("calc(80px * 1.00)");
});
