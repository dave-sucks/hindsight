"use client"

import { Collapsible as CollapsiblePrimitive } from "@base-ui/react/collapsible"

function Collapsible({ ...props }: CollapsiblePrimitive.Root.Props) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />
}

/** "row": a full-width row that opens, its contents in a line, tinted on hover (the run's Context panel). */
const TRIGGER_VARIANTS = {
  row: "group flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted",
} as const

function CollapsibleTrigger({ variant, ...props }: CollapsiblePrimitive.Trigger.Props & { variant?: keyof typeof TRIGGER_VARIANTS }) {
  return (
    <CollapsiblePrimitive.Trigger data-slot="collapsible-trigger" className={variant ? TRIGGER_VARIANTS[variant] : undefined} {...props} />
  )
}

function CollapsibleContent({ ...props }: CollapsiblePrimitive.Panel.Props) {
  return (
    <CollapsiblePrimitive.Panel data-slot="collapsible-content" {...props} />
  )
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent }
