import { expect, it } from "vitest";
import { Registry } from "../src/core/registry.js";

it.each(["__gads", "__gpi", "__gpi_optout", "__eoi", "GED_PLAYLIST_ACTIVITY", "_gcl_au"])("knows the advertising cookie %s of Google", (name) => {
  expect(new Registry([], "k").classify(name, "cookie")).toMatchObject({ category: "marketing", vendor: "Google Ads", source: "signature", exempt: false });
});
