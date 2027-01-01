import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { concepts, roles } from "./vocabulary";

const read = (path: string) => readFileSync(join(import.meta.dir, "..", path), "utf8");
const markup = (source: string) => source.replace(/<(style|script)[\s\S]*?<\/\1>/g, "");
const app = markup(read("App.svelte"));
const prose = app.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").toLowerCase();
const css = read("app.css");
const token = (name: string) => css.match(new RegExp(`--${name}: (#[0-9a-f]{6});`))?.[1] ?? "";
const named = (source: string) => new Set([...source.matchAll(/data-role="([^"{]+)"/g)].map((match) => match[1]));

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((offset) => Number.parseInt(hex.slice(offset, offset + 2), 16) / 255)
    .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

test("every color role reads on the page at 4.5:1, as text and under text", () => {
  for (const role of roles) {
    const [light, dark] = [luminance(token("bg")), luminance(token(`role-${role}`))];
    expect((light + 0.05) / (dark + 0.05), role).toBeGreaterThanOrEqual(4.5);
  }
  expect(new Set(roles.map((role) => token(`role-${role}`))).size).toBe(roles.length);
});

test("the prose and the figures use the same color roles, and no other", () => {
  const figures = new Set([...named(markup(read("lib/Overture.svelte"))), ...Object.values(concepts).map(({ color }) => color)]);
  expect([...named(app)].sort()).toEqual([...roles].sort());
  expect([...figures].sort()).toEqual([...roles].sort());
});

test("a figure labels its parts with words the prose uses", () => {
  const captions = [...read("lib/Overture.svelte").matchAll(/class:live=\{[^}]+\}>([^<]+)</g)].map((match) => match[1]);
  expect(captions).toHaveLength(3);
  for (const label of [...captions, ...Object.values(concepts).map(({ label }) => label)]) expect(prose).toContain(label);
});

test("each section can be linked to by its own id", () => {
  const ids = [...app.matchAll(/<section\b([^>]*)>/g)].map(([, attributes]) => attributes.match(/\bid="([^"]+)"/)?.[1]);
  expect(ids.every(Boolean)).toBe(true);
  expect(new Set(ids).size).toBe(ids.length);
});
