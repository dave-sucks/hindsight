import Link from "next/link";
import { Button } from "@/components/ui/button";

/** The way back to the app: nothing is approved, declined or traded from here. */
export function OpenInHindsight({ href }: { href: string }) {
  return (
    <Button variant="outline" size="sm" nativeButton={false} render={<Link href={href} target="_blank" />}>
      Open in Hindsight
    </Button>
  );
}
