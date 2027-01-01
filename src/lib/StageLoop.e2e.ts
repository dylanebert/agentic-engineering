import { expect, test } from "@playwright/test";

const url = "/agentic-engineering/";

// 8 s beats as shares of the cycle: where the dot is between boxes, and which box it is going to.
test("the dot carries its destination's color along each rail, and a box is solid while it holds the work", async ({ page }) => {
  await page.goto(url);
  const figure = page.locator('[data-figure-id="stage-loop"]');
  const at = (phase: number) => figure.evaluate((root, phase) => {
    (root as HTMLElement).style.setProperty("--phase", String(phase));
    const style = (selector: string) => getComputedStyle(root.querySelector(selector)!);
    const dot = style(".dot");
    return {
      dot: { shown: parseFloat(dot.r) > 4, fill: dot.fill },
      boxes: Object.fromEntries(["spec", "implement", "verify"].map(name => {
        const rect = style(`[data-node="${name}"] rect`), text = style(`[data-node="${name}"] text`);
        return [name, { color: rect.color, solid: rect.fill === rect.color, legible: rect.fill !== text.fill }];
      })),
    };
  }, phase);
  // Reduced motion is the suite's default and stops the animations this reads.
  await page.emulateMedia({ reducedMotion: "no-preference" });
  for (const [phase, destination] of [[0.06, "implement"], [0.24, "verify"], [0.46, "implement"], [0.68, "verify"]] as const) {
    const { dot, boxes } = await at(phase);
    expect(dot, `rail at ${phase}`).toEqual({ shown: true, fill: boxes[destination].color });
  }
  for (const [phase, holder] of [[0.02, "spec"], [0.15, "implement"], [0.33, "verify"], [0.6, "implement"], [0.78, "verify"], [0.99, "spec"]] as const) {
    const { dot, boxes } = await at(phase);
    expect(dot.shown, `box at ${phase}`).toBe(false);
    expect(Object.entries(boxes).filter(([, box]) => box.solid).map(([name]) => name)).toEqual([holder]);
    expect(Object.values(boxes).every(box => box.legible)).toBe(true);
  }
});

test("under reduced motion the loop rests with implement solid", async ({ page }) => {
  await page.goto(url);
  const figure = page.locator('[data-figure-id="stage-loop"]');
  await expect(figure).toHaveCSS("--phase", "1");
  const box = figure.locator('[data-node="implement"] rect');
  await expect(box).toHaveCSS("fill", await box.evaluate(element => getComputedStyle(element).color));
});

test.describe("the figure's clock", () => {
  test.use({ reducedMotion: "no-preference" });
  test("runs only while the figure is on screen, and resumes where it stopped", async ({ page }) => {
    await page.addInitScript(() => {
      const observed = new Map<Element, IntersectionObserverCallback>();
      const frames: FrameRequestCallback[] = [];
      Object.assign(window, {
        IntersectionObserver: class {
          callback: IntersectionObserverCallback;
          constructor(callback: IntersectionObserverCallback) { this.callback = callback; }
          observe(element: Element) { observed.set(element, this.callback); }
          disconnect() {}
        },
        requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
        cancelAnimationFrame: (id: number) => { delete frames[id - 1]; },
        cross: (...states: boolean[]) => observed.forEach(callback =>
          callback(states.map(isIntersecting => ({ isIntersecting }) as IntersectionObserverEntry), null!)),
        frame: (time: number) => { for (const callback of frames.splice(0)) callback?.(time); },
      });
      Object.defineProperty(navigator, "gpu", { value: undefined });
    });
    await page.goto(url);
    const figure = page.locator('[data-figure-id="stage-loop"]');
    await expect(figure).toBeVisible();
    const drive = async (name: "cross" | "frame", ...args: unknown[]) => {
      await page.evaluate(({ name, args }) => (window as unknown as Record<string, (...args: unknown[]) => void>)[name](...args), { name, args });
      return Number(await figure.evaluate(element => (element as HTMLElement).style.getPropertyValue("--phase")));
    };
    await drive("frame", 1000);
    expect(await drive("frame", 2000)).toBe(0);
    await drive("cross", true);
    await drive("frame", 3000);
    expect(await drive("frame", 3800)).toBeCloseTo(0.1);
    await drive("cross", false);
    expect(await drive("frame", 5000)).toBeCloseTo(0.1);
    await drive("cross", true);
    await drive("frame", 9000);
    expect(await drive("frame", 9800)).toBeCloseTo(0.2);
    // Left and returned, then returned and left, each delivered as one batch.
    await drive("cross", false, true);
    await drive("frame", 20000);
    expect(await drive("frame", 20800)).toBeCloseTo(0.3);
    await drive("cross", true, false);
    await drive("frame", 30000);
    expect(await drive("frame", 30800)).toBeCloseTo(0.3);
  });
});

test("the published page names its build and links no source map", async ({ page, request }) => {
  const html = await (await request.get(url)).text();
  expect(html).toMatch(/"version":"[0-9a-f]{40}"/);
  const scripts = new Set<string>();
  page.on("response", response => { if (/\/assets\/.*\.js$/.test(response.url())) scripts.add(response.url()); });
  await page.goto(url, { waitUntil: "networkidle" });
  expect(scripts.size).toBeGreaterThan(1);
  for (const script of scripts) expect(await (await request.get(script)).text(), script).not.toContain("sourceMappingURL=");
});

test("the page reports as production only from its own domain", async ({ page, request }) => {
  const html = await (await request.get(url)).text();
  const inline = html.slice(html.indexOf("<!-- site-rum"), html.indexOf("<!-- /site-rum"));
  for (const [host, env] of [["dylanebert.com", "prod"], ["www.dylanebert.com", "prod"], ["notdylanebert.com", "local"]]) {
    await page.route("**/*", route => route.request().url() === `https://${host}/`
      ? route.fulfill({ contentType: "text/html", body: `<body>${inline}` }) : route.abort());
    await page.goto(`https://${host}/`);
    expect(await page.evaluate(() => {
      const rum = (window as unknown as { DD_RUM: { q: (() => void)[]; init?: (config: { env: string }) => void } }).DD_RUM;
      let env = "";
      rum.init = config => { env = config.env; };
      for (const ready of rum.q) ready();
      return env;
    }), host).toBe(env);
    await page.unroute("**/*");
  }
});
