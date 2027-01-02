const PUBLIC_PAGES = ["/login", "/register"];
const CAREGIVER_PAGES = /^\/(caregiver|notifications)(\/|$)/;

/** Where to send somebody who opens a page that is not for them, or null when the page is fine. */
export function redirectFor(pathname: string, signedIn: boolean, role: unknown): string | null {
  const isPublic = PUBLIC_PAGES.includes(pathname);
  if (!signedIn) return isPublic ? null : "/login";
  const home = role === "caregiver" ? "/caregiver" : "/";
  if (isPublic) return home;
  return role === "caregiver" && !CAREGIVER_PAGES.test(pathname) ? home : null;
}
