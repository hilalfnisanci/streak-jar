import { expect, test, type Locator } from "@playwright/test";
import { JARS_STORAGE_KEY, type JarStorage } from "../lib/storage";

// 01:00 on November 24 in Istanbul, but still November 23 in UTC.
const today = new Date("2026-11-23T22:00:00.000Z");

function savedJars(storage: JarStorage) {
  return test.extend({
    storageState: async ({ baseURL }, use) => {
      await use({
        cookies: [],
        origins: [
          {
            origin: new URL("/", baseURL).origin,
            localStorage: [{ name: JARS_STORAGE_KEY, value: JSON.stringify(storage) }],
          },
        ],
      });
    },
  });
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(today);
});

test("creates a jar, adds one marble for today, and keeps it on reload", async ({ page }) => {
  const name = "Daily reading";
  await page.goto("./");
  await page.getByRole("link", { name: "Create your first jar" }).click();

  await page.getByTitle("Mint", { exact: true }).click();
  await expect(page.getByRole("img", { name: "Mint jar preview" })).toBeVisible();
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Target", { exact: true }).fill("5");
  await page.getByRole("button", { name: "Create jar" }).click();

  const card = page.getByRole("link", { name: `Open ${name}`, exact: true });
  await expect(card.getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Trophy Shelf" })).toHaveCount(0);
  await card.click();

  const jarHeading = page.getByRole("heading", { level: 1, name, exact: true });
  const oneMarble = page.getByText("1 / 5 marbles", { exact: true });
  const done = page.getByRole("button", { name: "Done for today ✓", exact: true });
  await expect(jarHeading).toBeVisible();
  await expect(page.getByText("0 / 5 marbles", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Add today's marble" }).click();
  await expect(oneMarble).toBeVisible();
  await expect(done).toBeDisabled();

  await page.reload();
  await expect(jarHeading).toBeVisible();
  await expect(oneMarble).toBeVisible();
  await expect(done).toBeDisabled();
});

test.describe("a jar one marble away from its target", () => {
  const name = "Evening walks";
  const storage = {
    jars: [
      {
        id: "evening-walks",
        name,
        target: 5,
        color: "mint",
        createdAt: "2026-11-20T08:00:00.000Z",
        // Include local yesterday, which would block adding today if UTC were used.
        marbles: ["20", "21", "22", "23"].map((day) => ({
          date: `2026-11-${day}`,
          at: `2026-11-${day}T09:00:00.000Z`,
        })),
      },
    ],
    completed: [],
  } satisfies JarStorage;

  savedJars(storage)("celebrates completion and moves the jar to the Trophy Shelf", async ({ page }) => {
    await page.goto("./");

    const card = page.getByRole("link", { name: `Open ${name}`, exact: true });
    await card.click();
    await expect(page.getByText("4 / 5 marbles", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Add today's marble" }).click();

    const celebration = page.getByRole("dialog", {
      name: `You finished your ${name} jar! 🎉`,
      exact: true,
    });
    await expect(celebration).toBeVisible();
    await celebration.getByRole("button", { name: "Pour into trophy shelf" }).click();
    await expect(celebration).toBeHidden();
    await page.getByRole("link", { name: "Back", exact: true }).click();

    // The shelf section has a visible heading but is not a named ARIA region.
    const shelf = page.getByRole("heading", { name: "Trophy Shelf", exact: true }).locator("..");
    await expect(shelf.locator(card)).toContainText("5 / 5");
    await expect(card).toHaveCount(1);
  });
});

type Rgba = [red: number, green: number, blue: number, alpha: number];

async function readSrgb(locator: Locator, usage: "jar" | "text"): Promise<Rgba[]> {
  return locator.evaluate((element, usage) => {
    // Let Chromium convert computed CSS colors (including color-mix) to sRGB.
    const probe = document.createElement("span");
    document.body.append(probe);
    function convert(css: string): Rgba {
      probe.style.color = "";
      probe.style.color = `color(from ${css} srgb r g b / alpha)`;
      const value = getComputedStyle(probe).color;
      const match = /^color\(srgb ([^ /]+) ([^ /]+) ([^ /)]+)(?: \/ ([^ )]+))?\)$/.exec(value);
      if (!match) throw new Error(`Cannot convert ${css} to sRGB (got ${value})`);
      const [, red, green, blue, alpha = "1"] = match;
      return [Number(red), Number(green), Number(blue), Number(alpha)];
    }

    try {
      if (usage === "jar") return [convert(getComputedStyle(element).backgroundColor)];

      const layers = [convert(getComputedStyle(element).color)];
      for (let ancestor: Element | null = element; ancestor; ancestor = ancestor.parentElement) {
        const style = getComputedStyle(ancestor);
        if (style.backgroundImage !== "none") {
          throw new Error("Text contrast check requires solid background layers");
        }
        // Multiple background utilities on an element resolve to one computed color.
        const background = convert(style.backgroundColor);
        layers.push(background);
        if (background[3] === 1) return layers;
      }
      throw new Error("Text contrast check requires an opaque page background");
    } finally {
      probe.remove();
    }
  }, usage);
}

async function expectTextContrast(text: Locator, label: string) {
  await expect(text, label).toBeVisible();
  const [foreground, ...layers] = await readSrgb(text, "text");
  const composite = (behind: number[], [red, green, blue, alpha]: Rgba) =>
    [red, green, blue].map((channel, i) => channel * alpha + behind[i] * (1 - alpha));
  const luminance = (rgb: number[]) =>
    rgb
      .map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
      .reduce((sum, channel, i) => sum + channel * [0.2126, 0.7152, 0.0722][i], 0);
  const background = layers.reduceRight(composite, [0, 0, 0]); // The backmost layer is opaque.
  const ink = luminance(composite(background, foreground));
  const surface = luminance(background);
  const ratio = (Math.max(ink, surface) + 0.05) / (Math.min(ink, surface) + 0.05);
  expect.soft(ratio, `${label}: ${ratio}:1`).toBeGreaterThanOrEqual(4.5);
}

// Keep this expectation independent of the runtime palette and panel tints.
const savedColors = [
  ["coral", "#f47c6b", 0.35],
  ["mint", "#7bcfb6", 0.35],
  ["lavender", "#a99be8", 0.35],
  ["butter", "#f6d86b", 0.45],
  ["sky", "#78b9e8", 0.35],
  ["peach", "#f3ad7b", 0.35],
  ["lilac", "#d59bdc", 0.35],
  ["sage", "#9fbe8f", 0.35],
] as const;

async function expectJarColor(jar: Locator, hex: string, fillAlpha: number, label: string) {
  const rgb = [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255);
  for (const [part, alpha] of [["fill", fillAlpha], ["marble", 1]] as const) {
    const layer = jar.locator(`.jar__${part}`).first();
    const description = `${label} ${part} (expected ${hex} at alpha ${alpha})`;
    await expect(layer, description).toBeVisible();
    const [actual] = await readSrgb(layer, "jar");
    expect(actual, description).toEqual([...rgb, alpha].map((value) => expect.closeTo(value, 4)));
  }
}

const colorFixtures = savedColors.map(([color, hex, fillAlpha], i) => {
  const completed = i >= 4;
  const marbles = (completed ? ["19", "20", "21", "22", "23"] : ["23"]).map((day) => ({
    date: `2026-11-${day}`,
    at: `2026-11-${day}T09:00:00.000Z`,
  }));
  return {
    hex,
    fillAlpha,
    jar: {
      id: color,
      name: `Saved ${color}`,
      target: 5,
      color,
      marbles,
      createdAt: "2026-11-19T08:00:00.000Z",
      completedAt: completed ? marbles.at(-1)?.at : undefined,
    },
  };
});

savedJars({
  jars: colorFixtures.map(({ jar }) => jar).filter((jar) => !jar.completedAt),
  completed: colorFixtures.map(({ jar }) => jar).filter((jar) => jar.completedAt),
})("saved jar colors preserve mapping and text contrast", async ({ page }) => {
  await page.goto("./");
  const shelf = page.getByRole("heading", { name: "Trophy Shelf", exact: true }).locator("..");

  for (const { jar, hex, fillAlpha } of colorFixtures) {
    const { name, color, completedAt } = jar;
    const count = `${jar.marbles.length} / ${jar.target}`;
    const imageName = `${name} jar is`;
    const card = (completedAt ? shelf : page).getByRole("link", { name: `Open ${name}`, exact: true });
    await expectJarColor(card.getByRole("img", { name: imageName }), hex, fillAlpha, `${color} card`);
    await expectTextContrast(card.getByRole("heading", { name, exact: true }), `${color} card title`);
    await expectTextContrast(card.getByText(count, { exact: true }), `${color} card counter`);

    await card.click();
    const detailJar = page.getByRole("complementary").getByRole("img", { name: imageName });
    await expectJarColor(detailJar, hex, fillAlpha, `${color} detail`);
    await expectTextContrast(page.getByRole("heading", { level: 1, name, exact: true }), `${color} detail title`);
    await expectTextContrast(page.getByText(`${count} marbles`, { exact: true }), `${color} detail counter`);
    await expectTextContrast(
      page.getByRole("img", { name: `${jar.marbles[0].date}: marble added`, exact: true }),
      `${color} detail history marker`,
    );
    await page.getByRole("link", { name: "Back", exact: true }).click();
  }
});
