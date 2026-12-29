/** next/link inside the view: the page's full address; main.tsx hands the click to the host. */
import type { ComponentProps } from "react";
import { absolute } from "../links";

type Props = Omit<ComponentProps<"a">, "href"> & { href: string; prefetch?: boolean | null };

export default function Link({ href, prefetch: _prefetch, ...props }: Props) {
  return <a {...props} href={absolute(href)} />;
}
