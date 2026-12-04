import { mergeProps } from "@base-ui/react/merge-props"
import { useRender } from "@base-ui/react/use-render"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden border border-transparent px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&>svg]:pointer-events-none [&>svg]:size-3!",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground [a]:hover:bg-primary/80",
        secondary:
          "bg-secondary text-secondary-foreground [a]:hover:bg-secondary/80",
        // A state with its dot (Holding, Agent Watch, Bullish): the secondary
        // fill at the regular weight, so the pills side by side read alike.
        status:
          "bg-secondary text-secondary-foreground font-normal gap-1.5",
        // A trade that has not gone to the broker: a proposal, waiting or
        // answered, or one a rule refused. The status pill, dashed and
        // unfilled (the owner, 2026-12-04). Drawn by TradeBadge.
        proposal:
          "bg-transparent border-dashed border-muted-foreground/50 text-secondary-foreground font-normal gap-1.5",
        // A trade that ended without trading (declined, expired, withdrawn,
        // cancelled): dashed and faint. Drawn by TradeBadge.
        ended:
          "bg-transparent border-dashed border-muted-foreground/25 text-muted-foreground font-normal gap-1.5",
        destructive:
          "bg-destructive/10 text-destructive focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:focus-visible:ring-destructive/40 [a]:hover:bg-destructive/20",
        outline:
          "border-border text-foreground [a]:hover:bg-muted [a]:hover:text-muted-foreground",
        ghost:
          "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
        link: "text-primary underline-offset-4 hover:underline",
        positive:
          "bg-positive/10 text-positive border-transparent",
        negative:
          "bg-negative/10 text-negative border-transparent",
        warning:
          "bg-amber-500/10 text-amber-500 border-transparent",
        // Solid muted fill with muted text — for metadata chips that should
        // sit quietly beside body copy rather than assert like `secondary`
        // (whose foreground is near-white).
        muted: "bg-muted text-muted-foreground border-transparent",
        // A fact about the stock (its exchange, industry, website) under the
        // company line: the secondary fill at 80%, muted text (the owner,
        // 2026-11-05). Drawn `shape="square"`.
        fact: "bg-secondary/80 font-normal text-muted-foreground border-transparent [a]:hover:text-foreground",
        // A variable in a trigger's value ("52-week high" in place of a
        // price) — the blue chip, as Notion draws "Time triggered".
        variable: "bg-brand-blue/10 text-brand-blue border-transparent",
      },
      shape: {
        pill: "rounded-4xl",
        rounded: "rounded-md",
        square: "rounded-sm",
      },
    },
    defaultVariants: {
      variant: "default",
      shape: "pill",
    },
  }
)

function Badge({
  className,
  variant = "default",
  shape = "pill",
  render,
  ...props
}: useRender.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return useRender({
    defaultTagName: "span",
    props: mergeProps<"span">(
      {
        className: cn(badgeVariants({ variant, shape }), className),
      },
      props
    ),
    render,
    state: {
      slot: "badge",
      variant,
    },
  })
}

export { Badge, badgeVariants }
