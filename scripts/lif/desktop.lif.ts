import { expect, test } from "@playwright/test";

test("LIF loads the kernel and desktop", async ({ page, request }) => {
  const response = await request.get("/.lif.lif-kernel/hi.js");

  expect(await response.text()).toContain("hi world");
  const clockWorkers: string[] = [];

  page.on("worker", (worker) => {
    if (new URL(worker.url()).pathname.endsWith("/clock.worker.ts")) {
      clockWorkers.push(worker.url());
    }
  });

  await page.goto("/");
  await expect(page.getByText("My PC", { exact: true }).first()).toBeVisible({
    timeout: 75_000,
  });

  // Opening a window used to trigger a render loop and reload the desktop.
  await page.getByRole("button", { name: "My PC", exact: true }).dblclick();
  const explorer = page.getByRole("dialog", { name: "My PC", exact: true });

  await expect(explorer).toBeVisible({ timeout: 15_000 });
  await expect(
    explorer.getByText("Program Files", { exact: true })
  ).toBeVisible();
  await explorer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(explorer).toHaveCount(0);

  // A live clock must keep drawing on its transferred canvas across renders.
  const clock = page.locator("#clock canvas");
  const frames = new Set<string>();

  await expect
    .poll(
      async () => {
        const frame = await clock.evaluate((source: HTMLCanvasElement) => {
          const copy = document.createElement("canvas");

          copy.width = source.width;
          copy.height = source.height;
          const context = copy.getContext("2d");

          context?.drawImage(source, 0, 0);

          return context
            ?.getImageData(0, 0, copy.width, copy.height)
            .data.some(Boolean)
            ? copy.toDataURL()
            : "";
        });

        if (frame) frames.add(frame);

        return frames.size;
      },
      { timeout: 10_000 }
    )
    .toBeGreaterThan(1);
  expect(clockWorkers).toHaveLength(1);
});
