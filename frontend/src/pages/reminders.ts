export const limits = {
  stale: 7,
  renewal: 90,
  soon: 30,
  urgent: 7,
  usage: 80,
  launch: 7,
};
export const readPrefs = (id: number) => {
  try {
    return {
      ...limits,
      ...JSON.parse(localStorage.getItem("solo." + id) || "{}"),
    } as typeof limits;
  } catch {
    return limits;
  }
};
