import { testTeam } from "./team.mjs";
import { chromium } from "playwright-core";
import { build, preview } from "vite";
import { resolve } from "node:path";
process.chdir(resolve(import.meta.dirname, ".."));
const login = process.env.TEST_LOGIN;
delete process.env.TEST_LOGIN;
if (!login || !/^http:\/\/127\.0\.0\.1:\d+$/.test(process.argv[2])) {
  throw Error("Run backend/tests/integration.py --browser");
}
process.env.VITE_API_URL = process.argv[2];
const outDir = resolve(process.argv[3], "browser-dist");
const bundled = !!process.env.TEST_UI;
if (!bundled)
  await build({ build: { outDir, emptyOutDir: false }, logLevel: "error" });
const server = bundled
  ? null
  : await preview({
      build: { outDir },
      preview: { host: "127.0.0.1", port: 5189, strictPort: true },
    });
const browser = await chromium.launch({ channel: "chrome", headless: true });
const page = await browser.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));
page.on("response", (r) => {
  if (r.status() >= 400) errors.push(r.url() + " " + r.status());
});
page.setDefaultTimeout(7000);
try {
  const origin = bundled ? process.argv[2] : "http://127.0.0.1:5189";
  if (bundled) {
    page.on("request", (r) => {
      if (r.url().startsWith("http") && new URL(r.url()).origin !== origin)
        errors.push("Unexpected remote dependency");
    });
    await page.setViewportSize({ width: 390, height: 844 });
  }
  await page.goto(origin + "/login");
  await page.fill("input[type=email]", "admin@example.com");
  await page.fill("input[type=password]", login);
  await page.click("button[type=submit]");
  await page.waitForURL("**/dashboard");
  const exact = (name) => page.getByText(name, { exact: true }).first();
  await exact("Operations overview").waitFor();
  if (
    await page
      .getByText(/Lead Management|Sales Pipeline|Customer Success/)
      .count()
  )
    throw Error("Old navigation");
  await exact("Projects").click();
  await exact("Import Excel").click();
  await page
    .locator("form:visible select[name=account_id]")
    .selectOption({ index: 1 });
  for (const n of [211, 2]) {
    await page
      .locator("input[type=file]")
      .setInputFiles(resolve(process.argv[3], "sample" + n + ".xlsx"));
    await exact("Preview").click();
    if (n === 211) {
      await page.getByText(/211 onboarded, 29 in scope.*C2.*D2/).waitFor();
      if (await exact("Apply workbook").isEnabled()) throw Error("Invalid import allowed");
    }
    else await page.getByText(/Create TEST02/).waitFor();
  }
  await exact("Apply workbook").click();
  await exact("TEST02").waitFor();
  const row = page.locator("tbody tr").filter({ hasText: "TEST02" });
  const status = row.getByLabel("status");
  await status.fill("At risk");
  await status.blur();
  await row.locator('input[value="At risk"]').waitFor();
  for (const code of ["TEST02", "P001"])
    await page.getByLabel("Select " + code).check();
  await page.getByPlaceholder("Team allocated").fill("UAE 2");
  await exact("Assign 2 projects").click();
  await page.locator('tbody input[value="UAE 2"]').nth(1).waitFor();
  await page.reload();
  await row.locator('input[value="At risk"]').waitFor();
  await page.locator('tbody input[value="UAE 2"]').nth(1).waitFor();
  const download = page.waitForEvent("download");
  await exact("Export all projects").click();
  if (await (await download).failure()) throw Error("Export failed");
  await exact("Board").click();
  await exact("Workbook project").waitFor();
  if (!bundled) {
    const target = page.locator(".board > div").filter({
      has: page.getByRole("heading", { name: "Integration", exact: true }),
    });
    await page.locator(".board .panel").filter({ hasText: "Workbook project" })
      .dragTo(target);
    await target.getByText("Workbook project").waitFor();
  }
  await exact("Table").click();
  if (!bundled) {
    await page.reload();
    await row.getByText("Integration", { exact: true }).waitFor();
  }
  console.log("PASS inline edit, bulk assignment, export" + (bundled ? "" : ", board drag and reload"));
  await exact("P001").click();
  const projectUrl = page.url();
  await exact("Project cases").click();
  await page.getByLabel("Linked project").waitFor();
  if (await page.getByLabel("Linked project").inputValue() !== "P001")
    throw Error("Lost project on linked case");
  await page.goto(projectUrl);
  await page.getByLabel("Favorite").click();
  await exact("Tasks").click();
  await page.fill("[name=task]", "Check status");
  await exact("Add task").click();
  await exact("Check status").waitFor();
  await exact("EmaraTax").click();
  await page.getByText(/Entity one/).click();
  if ((await page.inputValue("[name=tin]")) !== "0123456789")
    throw Error("Lost TIN");
  await exact("Training").click();
  await page.getByLabel("Training completed").click();
  await exact("Saved").waitFor();
  await page.reload();
  await exact("Training completed").waitFor();
  if (await page.getByLabel("Training completed").isChecked())
    throw Error("Training stale");
  await exact("Production").click();
  await page.selectOption("[name=production]", "Yes");
  await exact("Save changes").click();
  await exact("Saved").waitFor();
  await page.locator(".tools").getByText("Billing", { exact: true }).click();
  await page.fill("[name=volume]", "370000");
  await exact("Save changes").click();
  await exact("Saved").waitFor();
  await page.reload();
  if ((await page.inputValue("[name=volume]")) !== "370000")
    throw Error("Volume stale");
  await exact("Activity").click();
  await page
    .getByText(/ · volume/)
    .first()
    .waitFor();
  await page.goto(origin + "/accounts");
  const customerLink = exact("Test Systems");
  await customerLink.scrollIntoViewIfNeeded();
  const clickable = await customerLink.evaluate((link) => {
    const box = link.getBoundingClientRect();
    return link.contains(document.elementFromPoint(
      box.x + box.width / 2, box.y + box.height / 2,
    ));
  });
  if (!clickable) throw Error("Customer link has a dead zone");
  await customerLink.click();
  await exact("Account details").waitFor();
  await page
    .getByText(/Example contact/)
    .first()
    .waitFor();
  await page.getByLabel("Global search").fill("Gulf Services");
  await page.locator(".lookup a").first().click();
  await exact("EmaraTax").waitFor();
  for (const path of [
    "accounts",
    "support",
    "onboarding",
    "operations",
    "administration",
    "reports",
  ]) {
    await page.goto(origin + "/" + path);
    await page.locator("h1").first().waitFor();
    await page.waitForLoadState("networkidle");
    if (
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 2,
      )
    )
      throw Error("Mobile overflow " + path);
  }
  await testTeam(browser, origin, login, process.argv[3]);
  await exact("Sign out").click();
  await page.waitForURL("**/login");
  if (errors.length) throw Error(errors.join(","));
  console.log(
    "PASS browser login, workbook validation and import, board, tax, training, production, billing, activity and navigation",
  );
} catch (e) {
  console.error(errors, (await page.locator("body").innerText()).slice(-1000));
  throw e;
} finally {
  await browser.close();
  await server?.close();
}
