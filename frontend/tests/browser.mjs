import { verifyOperations } from "./operations.mjs";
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
if (!bundled) await build({ build: { outDir, emptyOutDir: false }, logLevel: "error" });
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
  await page.goto(origin + "/pipeline");
  await page.fill("input[type=email]", "admin@example.com");
  await page.fill("input[type=password]", login);
  await page.click("button[type=submit]");
  await page.waitForURL("**/dashboard");
  if (bundled) {
    await page.goto(origin + "/operations");
    await page.getByText("TIN ending", { exact: false }).waitFor();
    for (const title of ["Shared email", "Training", "Production", "Signals"]) {
      await page.getByRole("button", { name: title, exact: true }).click();
      await page.locator(".hub h2").first().waitFor();
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 2))
        throw Error("Mobile overflow " + title);
    }
    await page.setViewportSize({ width: 1366, height: 860 });
    await page.goto(origin + "/dashboard");
    console.log("PASS 58: mobile login and operations at 390px, desktop at 1366px");
  }
  await page.getByText("Monthly revenue by currency").click();

  await page.locator(".report-scroll td").first().waitFor();
  await page.getByRole("link", { name: "Customer Success" }).click();
  await page.locator("select[name=account]").selectOption({ index: 2 });
  await page.getByText("Convert lead", { exact: true }).click();
  await page.getByText("Browser conversion", { exact: false }).last().waitFor();
  await page.locator("select[name=account]").waitFor({ state: "detached" });
  await page.getByText("Prepare brief", { exact: true }).click();
  await page.getByText("Draft email", { exact: false }).waitFor();
  await page.getByText("Add contact", { exact: true }).click();
  await page.fill("input[name=name]", "Browser contact");
  await page.fill("input[name=phone]", "1234567");
  await page.getByText("Save contact", { exact: true }).click();
  await page.getByText("Browser contact", { exact: false }).waitFor();
  await page.getByRole("link", { name: "Administration" }).click();
  await page.getByRole("button", { name: "Run automation now" }).click();
  await page.getByText(/Signals refreshed/).waitFor();
  console.log("PASS 55: administrator-only automation");
  await page.getByText("Change history", { exact: false }).click();
  await page.getByText("contacts #", { exact: false }).first().waitFor();
  console.log("PASS reports, conversion, contacts, brief and audit");
  await page.getByRole("link", { name: "Customer Operations" }).click();
  const tab = (title) => page.getByRole("button", { name: title, exact: true }).click();
  await page.getByText("TIN ending", { exact: false }).waitFor();
  await tab("Shared email");
  await page.getByText("Compose or import email").click();
  await page.fill("input[name=peer]", "demo@example.com");
  await page.fill("input[name=subject]", "Browser outbox");
  await page.fill("textarea[name=body]", "Local only");
  await tab("Save draft");
  const email = page.locator("article").filter({ hasText: "Browser outbox" });
  await email.getByText("Approve local delivery").click();
  await email.getByText("Local sent", { exact: true }).waitFor();
  await tab("Training");
  await tab("Issue private link");
  const url = await page.getByLabel("Valid for seven days", { exact: false }).inputValue();
  const student = await browser.newPage();
  student.setDefaultTimeout(5000);
  // A staff member may preview the participant link in an authenticated tab.
  let portalChecked = false;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/ops/portal") {
      portalChecked = true;
      if (request.headers().authorization) errors.push("Employee authorization leaked into portal");
    }
  });
  await student.goto(url);
  await student.getByText("Open my training").click();
  await student.getByText("Certificate of completion").waitFor();
  if (!student.url().endsWith("/learn")) throw Error("Access fragment retained");
  await student.close();
  const staffUrl = page.url();
  await page.goto(url);
  await page.getByText("Open my training").click();
  await page.getByText("Certificate of completion").waitFor();
  if (!portalChecked) throw Error("Staff preview was not checked");
  await page.goto(staffUrl);
  await tab("Revoke link");
  await tab("Production");
  await page.getByText("Invoice monitoring", { exact: true }).waitFor();
  await tab("Billing");
  await page.getByText("A-1", { exact: false }).first().waitFor();
  await tab("Signals");
  await tab("Prepare customer review");
  await page.getByText("Local rules", { exact: false }).first().waitFor();
  await tab("Reports");
  await page.locator(".report-scroll td").first().waitFor();
  console.log(
    "PASS browser: tax, local delivery, learner access, certificate, monitoring, billing, signals and reports",
  );
  await verifyOperations(browser, page, login);
  for (const [title, content] of [
    ["Customer Accounts", "Test Systems"],
    ["Lead Management", "Test Systems"],
    ["Sales Pipeline", "Annual plan"],
    ["Customer Onboarding", "ERP import"],
    ["Support Tickets", "ERP import"],
  ]) {
    await page.getByRole("link", { name: title }).click();
    await page.getByText(content, { exact: false }).first().waitFor();
    if (title === "Sales Pipeline") {
      await page.getByText("New Opportunity", { exact: true }).click();
      await page
        .locator("#op-lead option")
        .filter({ hasText: "Browser Ready" })
        .waitFor({ state: "attached" });
      const value = await page
        .locator("#op-lead option")
        .filter({ hasText: "Browser Ready" })
        .getAttribute("value");
      await page.selectOption("#op-lead", value);
      await page.fill("#op-title", "Browser opportunity");
      await page.fill("#op-value", "250.75");
      await page.click(".op-form-submit");
      await page.getByLabel("Edit Browser opportunity", { exact: true }).click();
      await page.fill("#op-notes", "Requirements reviewed");
      await page.click(".op-form-submit");
      await page.locator(".op-form-modal").waitFor({ state: "detached" });
      await page.getByLabel("Move Browser opportunity to another stage").selectOption("proposal");
      await page.getByText("Confirm Stage Change", { exact: true }).click();
      await page
        .getByLabel("Move Browser opportunity to another stage")
        .locator("option[value=negotiation]")
        .waitFor({ state: "attached" });
      console.log("PASS 12.7.10: create, edit and move opportunity");
    }
    console.log("PASS", title);
  }
  await page.locator("select[name=account]").selectOption({ index: 1 });
  await page.fill("input[name=title]", "Browser support check");
  await page.getByText("Create ticket", { exact: true }).click();
  await page.getByText("Browser support check").waitFor();
  const ticket = page.locator("article").filter({ hasText: "Browser support check" });
  await ticket.getByText("Move to In progress").click();
  await ticket.getByText("Move to Resolved").waitFor();
  await page.reload();
  await ticket.getByText("Move to Resolved").waitFor();

  await ticket.getByText("Details & history").click();
  await ticket.getByText("Attach evidence").first().click();
  await ticket
    .locator("input[type=file]")
    .first()
    .setInputFiles({
      name: "example.txt",
      mimeType: "text/plain",
      buffer: Buffer.from("Test reference"),
    });
  await ticket.getByText("Attach file", { exact: true }).first().click();
  await ticket.getByText("Download example.txt").waitFor();
  const download = page.waitForEvent("download");
  await ticket.getByText("Download example.txt").click();
  if ((await download).suggestedFilename() !== "example.txt") throw Error("Unexpected file");
  await ticket.getByLabel("Resolution notes").fill("Verified recovery");
  await ticket.getByText("Move to Resolved").click();
  await ticket.getByText("Resolved", { exact: true }).first().waitFor();
  await page.getByText("Logout", { exact: true }).click();
  await page.waitForURL("**/login");
  for (const employee of ["seller", "tech", "agent", "manager", "owner", "director"]) {
    await page.fill("input[type=email]", employee + "@example.com");
    await page.fill("input[type=password]", login);
    await page.click("button[type=submit]");
    await page.waitForURL("**/dashboard");
    await page.getByText("Business overview").waitFor();
    if (await page.getByRole("link", { name: "Administration" }).count())
      throw Error("Admin visible");
    const title =
      employee === "tech"
        ? "Customer Onboarding"
        : employee === "agent"
          ? "Support Tickets"
          : "Sales Pipeline";
    await page.getByRole("link", { name: title }).click();
    await page
      .getByText(title === "Sales Pipeline" ? "Annual plan" : "ERP import", { exact: false })
      .first()
      .waitFor();
    await page.getByText("Logout", { exact: true }).click();
    await page.waitForURL("**/login");
  }
  console.log("PASS browser navigation for all seven roles");
  if (errors.length) throw Error(errors.join(","));
  console.log("PASS login, support change, reload, logout");
} catch (e) {
  console.error(errors, (await page.locator("body").innerText()).slice(-1000));
  throw e;
} finally {
  await browser.close();
  await server?.close();
}
