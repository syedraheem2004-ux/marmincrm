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

  const go = async (path) => {
    await page.goto(origin + path);
    await page.waitForLoadState("networkidle");
  };
  const click = async (text) => {
    await exact(text).click();
    await page.waitForLoadState("networkidle");
  };
  const save = async (text) => {
    await Promise.all([
      page.waitForResponse(
        (r) => ["POST", "PATCH"].includes(r.request().method()) && r.ok(),
      ),
      click(text),
    ]);
  };
  const field = (k) => page.locator('[name="' + k + '"]:visible').first();
  await page.getByText(/Welcome,/).waitFor();
  if (await page.getByText(/My work|Administration|Assign engineer/i).count())
    throw Error("Team menus");
  await go("/projects");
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
      if (await exact("Apply workbook").isEnabled())
        throw Error("Invalid import allowed");
    } else await page.getByText(/Create TEST02/).waitFor();
  }
  await exact("Apply workbook").click();
  await exact("TEST02").waitFor();

  await page.getByRole("button", { name: "View tracker TEST02" }).click();
  if ((await page.locator(".trackerCard dt").count()) !== 25)
    throw Error("Missing tracker columns");
  await click("All 25 columns");
  if ((await page.locator("thead th").count()) !== 26)
    throw Error("Wrong table width");
  await click("Compact view");
  await go("/dashboard");
  await click("Import Excel");
  await page
    .locator("input[type=file]")
    .setInputFiles(resolve(process.argv[3], "sample2.xlsx"));
  await click("Preview");
  await page.getByText(/Unchanged TEST02/).waitFor();
  if (await exact("Apply workbook").isEnabled())
    throw Error("Repeated import should do nothing");
  await go("/projects?id=00022&tab=EmaraTax");
  await page.getByText(/Country: India/).waitFor();
  if(await page.locator("input[name=tin]").count())throw Error("Non-UAE form visible")
  const review=await page.getByText("Review customer in a new tab").getAttribute("href")
  await go(review)
  await page.getByRole("link",{name:"ZZ Test account"}).waitFor()
  await go("/projects?id=00022&tab=EmaraTax");
  page.once("dialog",d=>d.accept())
  await save("Correct country to UAE")
  await field("emirate").selectOption("Dubai")
  if(await field("emirate").locator("option").count()!==8)throw Error("Emirates missing")
  await go("/projects?id=P001&tab=EmaraTax");
  const identifiers=page.getByRole("region",{name:"Entity identifiers"});
  await identifiers.getByText("0123456789",{exact:true}).waitFor();
  await identifiers.getByText("012345678900001",{exact:true}).waitFor();
  if(await identifiers.locator("tbody tr").count()!==2)throw Error("Entity rows missing");
  await go("/projects?id=TEST02&tab=EmaraTax");
  await page.getByLabel("TIN · 10 digits").waitFor();
  await go("/projects?id=TEST02&tab=Onboarding");
  await field("customer").check();
  await field("training").selectOption("N/A");
  await save("Save progress");
  await page.reload();
  await page.locator("input[name=customer]:checked").waitFor();
  await go("/projects?id=TEST02&tab=Billing");
  await field("consumed").fill("210000");
  await field("payment").selectOption("Paid");
  await save("Save changes");
  await page.reload();
  await page.locator('input[name=consumed][value="210000"]').waitFor();
  await go("/tasks?add=1");
  await field("account_id").selectOption({ index: 1 });
  await field("title").fill("Call buyer");
  await save("Add follow-up");
  await page
    .locator("section")
    .filter({ hasText: "Call buyer" })
    .getByRole("button", { name: "Complete", exact: true })
    .click();
  await page.getByText("Call buyer").waitFor({ state: "hidden" });
  await click("Completed");
  await page
    .getByText(/Call buyer/)
    .first()
    .waitFor();
  await click("Calendar");
  await page.locator(".month").waitFor();
  await click("Timeline");
  await page.getByRole("heading", { name: "Timeline" }).waitFor();
  await go("/support?add=1");
  await field("account_id").selectOption({ index: 1 });
  await field("title").fill("Delivery check");
  await save("Create ticket");
  await page
    .getByRole("link", { name: /Delivery check/ })
    .first()
    .click();
  await page.getByLabel("Resolution notes").fill("Confirmed delivery");
  await save("Move to Resolved");
  await save("Move to Closed");
  await save("Reopen");
  await exact("Move to Awaiting customer").waitFor();
  await go("/dashboard");
  await page
    .getByText(/Usage 88%/)
    .first()
    .waitFor();
  await page.getByLabel("Global search").fill("Test Systems");
  await page
    .getByRole("link", { name: "Account · Test Systems" })
    .first()
    .click();
  await exact("Customer overview").waitFor();
  await page
    .getByText(/Gulf Services · Go-live/)
    .first()
    .waitFor();
  await go("/reports");
  for (const title of ["Export projects to Excel", "Export agenda CSV"]) {
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      click(title),
    ]);
    if (await file.failure()) throw Error(title);
  }
  await go("/settings");
  await exact("Reminder thresholds").waitFor();
  await page.getByLabel("Usage warning (%)", { exact: true }).fill("95");
  await click("Save preferences");
  await exact("Preferences saved").waitFor();
  await go("/dashboard");
  await page.getByText(/Welcome,/).waitFor();
  if (await page.getByText(/Usage 88%/).count())
    throw Error("Threshold ignored");
  if (process.env.TRACKER_SAMPLE) {
    await go("/projects?import=1");
    await page
      .locator("input[type=file]")
      .setInputFiles(process.env.TRACKER_SAMPLE);
    await click("Preview");
    await page.getByText(/Row 4 · Create/).waitFor();
    if (await exact("Apply workbook").isEnabled())
      throw Error("No customer assigned");
    await page.getByLabel("Customer for row 4").selectOption({ index: 1 });
    await save("Apply workbook");
    await exact("Workbook applied").waitFor();
    const expected = JSON.parse(process.env.TRACKER_EXPECT);
    await page.getByPlaceholder("Find project").fill(expected[0]);
    await page
      .getByRole("button", { name: "View tracker " + expected[0], exact: true })
      .click();
    await page.locator(".trackerCard dt").first().waitFor();
    const values = await page.locator(".trackerCard dd").allTextContents();
    if (
      values.length !== 25 ||
      expected.some((v, i) => values[i] !== v) ||
      values[24] !== "—"
    )
      throw Error(
        "Workbook reconciliation failed at column " +
          (expected.findIndex((v, i) => values[i] !== v) + 1),
      );
    await click("Preview");
    await page.getByText(/Row 4 · Unchanged/).waitFor();
    console.log(
      "PASS supplied workbook preview, mapping, import, search, counts, dates, replay",
    );
  }
  if (errors.length) throw Error(errors.join(","));
  console.log(
    "PASS solo browser dashboard, workbook, milestones, billing, tasks, calendar, support lifecycle, exports, settings",
  );
} catch (e) {
  console.log(
    errors,
    page.url(),
    process.env.TRACKER_SAMPLE
      ? "Private workbook"
      : (await page.locator("body").innerText()).slice(-900),
  );
  throw e;
} finally {
  await browser.close();
  await server?.close();
}
