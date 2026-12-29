/** Where sign-in sends someone afterwards: a page on our own site, or home. */
export function returnPath(next: string | null | undefined): string {
  if (!next?.startsWith("/")) return "/";
  try {
    // Read it as a browser does: it takes "/\host" and "/<tab>/host" for another site.
    const here = "http://here.invalid";
    const url = new URL(next, here);
    const path = `${url.pathname}${url.search}${url.hash}`;
    return url.origin === here && !path.startsWith("//") ? path : "/";
  } catch {
    return "/";
  }
}
