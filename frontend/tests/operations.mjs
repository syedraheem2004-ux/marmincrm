// Drive five workflows with a fresh customer, separate learner and independent approver.
export async function verifyOperations(browser, page, password) {
  const click = (label, scope = page) =>
    scope.getByRole("button", { name: label, exact: true }).click();
  const fill = (name, value, scope = page) =>
    scope.locator('[name="' + name + '"]:visible').fill(value);
  const customer = async (p) => {
    const select = p.locator('select[aria-label="Customer"]');
    const option = select.locator("option").filter({ hasText: "Zenith Browser" });
    const id = await option.getAttribute("value");
    await select.selectOption(id);
    await p.waitForURL((url) => url.searchParams.get("customer") === id);
  };
  await click("EmaraTax");
  await page.getByRole("heading", { name: "EmaraTax onboarding" }).waitFor();
  await customer(page);
  for (const [name, value] of Object.entries({
    tin_suffix: "0421",
    emirate: "Dubai",
    licence_reference: "Demo licence",
    registered_email: "student@example.com",
    consent_ref: "Demo consent",
  }))
    await fill(name, value);
  await click("Register tax profile");
  for (const step of ["Awaiting taxpayer", "ASP selected", "LINKED", "COMPLETED"]) {
    await page.getByRole("button", { name: "Simulate " + step, exact: true }).waitFor();
    await fill("evidence", "Evidence for " + step);
    await click("Simulate " + step);
  }
  await page.locator("input[name=evidence]").waitFor({ state: "detached" });
  await page.reload();
  await page.getByText(/TIN ending 0421/).waitFor();
  await page
    .getByText(/SIM-BP/)
    .first()
    .waitFor();
  console.log("PASS browser UAE registration through completed link and reload");
  await click("Shared email");
  await page.getByText("EmaraTax onboarding", { exact: false }).first().waitFor();
  await page.getByText("Compose or import email").click();
  await fill("peer", "student@example.com");
  await fill("subject", "Learner welcome");
  await fill("body", "Test delivery");
  await click("Save draft");
  const message = page.locator("article").filter({ hasText: "Learner welcome" });
  await message.getByText("Approve local delivery").click();
  await message.getByText("Local sent", { exact: true }).waitFor();
  await page.reload();
  await message.getByText("Local sent", { exact: true }).waitFor();
  console.log("PASS browser onboarding draft, shared mailbox delivery and persistence");
  await click("Training");
  await page.getByText("Schedule training", { exact: true }).click();
  await page.selectOption("select[name=trainer]", { label: "trainer" });
  const start = await page.evaluate(() =>
    new Date(Date.now() - (new Date().getTimezoneOffset() + 180) * 60000)
      .toISOString()
      .slice(0, 16),
  );
  await fill("starts_at", start);
  await fill("location", "Demo room");
  await click("Book session");
  await click("Enrol and draft invitation");
  await page.selectOption("select[name^=member]", "Present");
  await page.check("input[name=topics]");
  await page.check("input[name=complete]");
  await click("Save attendance and topics");
  await page.locator("input[name=complete]").waitFor({ state: "detached" });
  await click("Issue private link");
  const student = await browser.newPage();
  student.setDefaultTimeout(7000);
  const errors = [];
  const watch = (p) => {
    p.on("pageerror", (e) => errors.push(e.message));
    p.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.status() + " " + new URL(r.url()).pathname);
    });
  };
  watch(student);
  student.on("request", (request) => {
    if (
      new URL(request.url()).pathname.startsWith("/api/v1/ops/portal") &&
      request.headers().authorization
    )
      errors.push("Unexpected staff header on participant request");
  });
  await student.goto(await page.getByLabel("Valid for seven days", { exact: false }).inputValue());
  await click("Open my training", student);
  await click("Start assessment", student);
  await student.getByLabel("Review", { exact: true }).check();
  await click("Submit answers", student);
  await student.getByText("Certificate of completion").waitFor();
  await student.selectOption("select[name=rating]", "5");
  await click("Submit feedback", student);
  await student.getByText(/Feedback recorded/).waitFor();
  await student.close();
  await click("Revoke link");
  await page.getByText(/Feedback 5\/5/).waitFor();
  console.log(
    "PASS browser training booking, enrolment, attendance, assessment, certificate and feedback",
  );
  const transition = async (p, state) => {
    const box = p
      .locator("details")
      .filter({ has: p.getByText("Record " + state, { exact: true }) });
    await box.locator("summary").click();
    await fill("evidence", "Browser check " + state, box);
    await click("Confirm " + state, box);
    await box.waitFor({ state: "detached" });
  };
  await click("Production");
  await transition(page, "Requested");
  const reviewer = await browser.newPage();
  watch(reviewer);
  reviewer.setDefaultTimeout(7000);
  await reviewer.goto(new URL("/login", page.url()).href);
  await reviewer.fill("input[type=email]", "owner@example.com");
  await reviewer.fill("input[type=password]", password);
  await reviewer.click("button[type=submit]");
  await reviewer.getByRole("link", { name: "Customer Operations" }).click();
  await customer(reviewer);
  await click("Production", reviewer);
  await transition(reviewer, "Approved");
  await reviewer.close();
  await page.reload();
  for (const state of ["Provisioned", "Verified", "Live"]) await transition(page, state);
  await fill("reference", "Browser-100");
  await fill("accepted", "96");
  await click("Import simulated batch");
  await page.getByText(/Browser-100.*96 accepted/).waitFor();
  console.log(
    "PASS browser independent review, provisioning, verification, activation and invoice monitoring",
  );
  await click("Signals");
  await page.getByText("96%", { exact: true }).waitFor();
  const usage = page
    .locator("article")
    .filter({ has: page.getByRole("heading", { name: "Usage", exact: true }) });
  await fill("note", "Monitor remaining quota", usage);
  await click("Record action", usage);
  await usage.getByText(/Acknowledged/).waitFor();
  await page.reload();
  await usage.getByText(/Acknowledged/).waitFor();
  await click("Reports");
  await page
    .locator("tr")
    .filter({ hasText: "Zenith Browser" })
    .filter({ hasText: "Live" })
    .waitFor();
  if (errors.length) throw Error(errors.join(","));
  console.log("PASS browser usage alert, acknowledgement, reload and synchronized report");
}
