/** Every link in the view opens outside the chat, through the host: a page of ours by its path, a source by its address. */

let opener = (url: string): void => {
  window.open(url, "_blank", "noopener");
};

/** The host's own way to open a link, set once it is connected. */
export function openLinksWith(open: (url: string) => void): void {
  opener = open;
}

/** A page's path as a full address on Hindsight; an address stays as it is. */
export function absolute(href: string): string {
  const origin = document.querySelector('meta[name="hindsight-origin"]')?.getAttribute("content") ?? "";
  return URL.canParse(origin) ? new URL(href, origin).href : href;
}

export function openLink(href: string): void {
  const url = absolute(href);
  if (/^https?:/.test(url)) opener(url);
}
