import { expect, it } from "vitest";
import { photoUrl } from "./photo.ts";

const google = "https://lh3.googleusercontent.com/a/abc=s96-c";

it("prefers the user's own photo, with a new address for every upload", () => {
  expect(photoUrl({ photoUpdatedAt: "1970-01-01T00:00:01.500Z", image: google })).toBe("/api/me/photo?v=1500");
});

it("asks Google for a sharper picture, if its address says the size", () => {
  expect(photoUrl({ photoUpdatedAt: null, image: google })).toBe("https://lh3.googleusercontent.com/a/abc=s256-c");
  expect(photoUrl({ photoUpdatedAt: null, image: "https://example.com/a.png" })).toBe("https://example.com/a.png");
});

it("has no address without a photo", () => {
  expect(photoUrl({ photoUpdatedAt: null, image: null })).toBeNull();
  expect(photoUrl({})).toBeNull();
});
