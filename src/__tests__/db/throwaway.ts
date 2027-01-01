/** True only for the disposable Postgres that CI starts. Reads nothing but the values given. */
export function isThrowawayDatabase(vars: Record<string, string | undefined>): boolean {
  if (vars["CI"] !== "true") return false;
  try {
    const url = new URL(vars["DATABASE_URL"] ?? "");
    return (
      ["localhost", "127.0.0.1"].includes(url.hostname) &&
      url.pathname === "/test" &&
      !url.searchParams.has("host")
    );
  } catch {
    return false;
  }
}
