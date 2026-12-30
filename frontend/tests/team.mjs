import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

export async function testTeam(browser, origin, login, folder) {
  const page = await browser.newPage();
  page.setDefaultTimeout(6000);
  const exact = (name) => page.getByText(name, { exact: true }).first();
  const enter = async (email, password) => {
    await page.goto(origin + "/login");
    await page.fill("input[type=email]", email + "@example.com");
    await page.fill("input[type=password]", password);
    await page.click("button[type=submit]");
  };
  const save = async (password) => {
    await page.fill("#next", password);
    await page.fill("#confirm", password);
    await exact("Save password").click();
    await page.getByText(/Password saved/).waitFor();
  };
  const emailLink = async (address) => {
    for (let i = 0; i < 40; i++) {
      for (const f of readdirSync(folder).filter((f) => f.endsWith(".eml"))) {
        const content = readFileSync(join(folder, f), "utf8")
          .replace(/=\r?\n/g, "")
          .replaceAll("=3D", "=");
        if (!content.includes("To: " + address + "@example.com")) continue;
        const link = content.match(
          /http:\/\/127\.0\.0\.1:\d+\/login#password=[\w.-]+/,
        )?.[0];
        assert(link && link.startsWith(origin + "/"));
        return link;
      }
      await page.waitForTimeout(100);
    }
    throw Error("Missing local mail");
  };
  try {
    await enter("admin", login);
    await page.waitForURL("**/dashboard");
    await page.goto(origin + "/administration");
    await page
      .getByText(/Reassign to an active Implementation Engineer/)
      .first()
      .waitFor();
    await exact("Provision employee").click();
    for (const [name, role] of [
      ["Invited", "Implementation Engineer"],
      ["Manual", "Support Engineer"],
    ]) {
      await page.fill("[name=full_name]", name);
      await page.fill("[name=email]", name.toLowerCase() + "@example.com");
      if (name === "Manual") {
        await page.getByLabel("Login setup").selectOption("manual");
        await page.fill("[name=password]", login);
      }
      await page.locator("[name=role_id]").selectOption({ label: role });
      await exact("Create employee").click();
      await page
        .getByText(name === "Manual" ? /Employee created/ : /Invitation sent/)
        .waitFor();
    }
    await page.goto(origin + "/my-work");
    await exact("Engineer workload").waitFor();
    await page
      .getByText(/SLA overdue · Case/)
      .first()
      .click();
    await page
      .getByText(/Escalated/)
      .first()
      .waitFor();
    await page.goto(origin + "/onboarding");
    const handoff = page
      .locator("article")
      .filter({ hasText: "Handoff regression" });
    await handoff.getByText(/inactive or has a different role/).waitFor();
    assert.equal(await handoff.getByText("Move to Integration").count(), 0);
    await handoff.getByRole("button", { name: "Details & history" }).click();
    const control = handoff
      .locator("form")
      .filter({ hasText: "Assign engineer" });
    const techId = await control
      .locator("option")
      .filter({ hasText: "tech #" })
      .getAttribute("value");
    await control.locator("select").selectOption(techId);
    await control.getByText("Assign engineer").click();
    await handoff.getByText("Move to Integration").waitFor();
    await page.reload();
    await handoff.getByRole("button", { name: "Details & history" }).click();
    await control.locator("select").waitFor();
    assert.equal(await control.locator("select").inputValue(), techId);
    await handoff.getByText("Move to Integration").click();
    await handoff.getByText("Move to Testing").waitFor();
    console.log(
      "PASS role change, reassignment, persisted engineer and advancement",
    );
    await page.goto(origin + "/support");
    const create = page
      .locator("form")
      .filter({ hasText: "Create case" })
      .first();
    await create.locator("[name=account]").selectOption({ index: 1 });
    await create.locator("[name=title]").fill("Routing check");
    await create.locator("[name=assignee]").selectOption("auto");
    await exact("Create case").click();
    await exact("Routing check").waitFor();
    await page.getByText(/Unassigned → Manual #/).waitFor();
    const assign = page
      .locator("form")
      .filter({ hasText: "Assign engineer" })
      .first();
    await assign
      .locator("select")
      .selectOption(
        await assign
          .locator("option")
          .filter({ hasText: "agent #" })
          .getAttribute("value"),
      );
    await exact("Assign engineer").click();
    await page.getByText(/Manual #\d+ → agent #/).waitFor();
    await exact("Sign out").click();
    await enter("manual", login);
    await exact("Change initial password").waitFor();
    await save(login + "one");
    await enter("manual", login + "one");
    await page.waitForURL("**/dashboard");
    await page.goto(origin + "/my-work");
    await page
      .getByText(/Case #.*assigned by/)
      .first()
      .waitFor();
    await exact("Mark as read").click();
    await page.getByText(/· Read/).waitFor();
    await exact("Sign out").click();
    await exact("Forgot password?").click();
    await page.fill("#recover", "manual@example.com");
    await exact("Send reset link").click();
    await page.getByText(/If eligible/).waitFor();
    for (const name of ["manual", "invited"]) {
      const link = await emailLink(name);
      await page.goto(link);
      await page.reload();
      await save(login + name);
      await page.goto(link);
      await page.reload();
      await page.fill("#next", login + "again");
      await page.fill("#confirm", login + "again");
      await exact("Save password").click();
      await page.getByText(/Expired or invalid/).waitFor();
      await exact("Back to sign in").click();
      await enter(name, login + name);
      await page.waitForURL("**/dashboard");
      await exact("Sign out").click();
    }
    await enter("tech", login);
    await page.waitForURL("**/dashboard");
    await page.goto(origin + "/my-work");
    await page
      .getByText(/P001 · Gulf Services/)
      .first()
      .waitFor();
    await page
      .getByText(/Auto implementation/)
      .first()
      .click();
    await exact("History & evidence").waitFor();
    console.log(
      "PASS Chrome invitation, first login, recovery, assignments, history, notifications, SLA and My Work",
    );
  } finally {
    await page.close();
  }
}
