export type Access = "guest" | "user";

/** `from` is the page that sent a guest to sign in. */
export function redirectFor(access: Access, signedIn: boolean, from = "/"): string | null {
  if (access === "guest") return signedIn ? from : null;
  return signedIn ? null : "/giris";
}
