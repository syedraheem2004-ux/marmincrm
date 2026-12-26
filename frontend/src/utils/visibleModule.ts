export function visibleModule(path: string, role?: string) {
  if (role === "Training Manager" || role === "Platform Trainer") return path === "/operations";
  if (role === "Super Admin") return true;
  if (path === "/administration") return false;
  if (path === "/success") return !role?.endsWith("Engineer");
  if (path === "/support" || path === "/onboarding") {
    return [
      "Management",
      "Account Manager",
      path === "/support" ? "Support Engineer" : "Implementation Engineer",
    ].includes(role ?? "");
  }
  return true;
}
