"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

function Table({ className, variant = "default", ...props }: React.ComponentProps<"table"> & { variant?: "default" | "list" }) {
  return (
    <div
      data-slot="table-container"
      data-variant={variant}
      className={cn(
        "relative w-full overflow-x-auto",
        // A list: one thin border around it, the least room inside for a row's hover, a short header row, each row as tall as a stock row.
        variant === "list" && "rounded-lg border p-1 [&_th]:h-7 [&_th]:px-1 [&_td]:px-1 [&_td]:py-0 [&_tbody_tr]:h-8"
      )}
    >
      <table
        data-slot="table"
        className={cn("w-full caption-bottom text-sm", className)}
        {...props}
      />
    </div>
  )
}

function TableHeader({ className, ...props }: React.ComponentProps<"thead">) {
  return (
    <thead
      data-slot="table-header"
      className={cn("[&_tr]:border-b", className)}
      {...props}
    />
  )
}

function TableBody({ className, ...props }: React.ComponentProps<"tbody">) {
  return (
    <tbody
      data-slot="table-body"
      className={cn("[&_tr:last-child]:border-0", className)}
      {...props}
    />
  )
}

function TableFooter({ className, ...props }: React.ComponentProps<"tfoot">) {
  return (
    <tfoot
      data-slot="table-footer"
      className={cn(
        "border-t bg-muted/50 font-medium [&>tr]:last:border-b-0",
        className
      )}
      {...props}
    />
  )
}

function TableRow({ className, variant = "default", ...props }: React.ComponentProps<"tr"> & { variant?: "default" | "plain" }) {
  return (
    <tr
      data-slot="table-row"
      data-variant={variant}
      className={cn(
        "transition-colors data-[state=selected]:bg-muted",
        variant === "default" && "border-b hover:bg-muted/50",
        // A plain row is an item in a list: no rule under it, and its hover a rounded band across its cells.
        variant === "plain" && "[&>td]:transition-colors hover:[&>td]:bg-muted/50 [&>td:first-child]:rounded-l-md [&>td:last-child]:rounded-r-md",
        className
      )}
      {...props}
    />
  )
}

function TableHead({ className, ...props }: React.ComponentProps<"th">) {
  return (
    <th
      data-slot="table-head"
      className={cn(
        "h-10 px-2 text-left align-middle text-xs font-normal text-muted-foreground whitespace-nowrap [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCell({ className, ...props }: React.ComponentProps<"td">) {
  return (
    <td
      data-slot="table-cell"
      className={cn(
        "p-2 align-middle whitespace-nowrap [&:has([role=checkbox])]:pr-0",
        className
      )}
      {...props}
    />
  )
}

function TableCaption({
  className,
  ...props
}: React.ComponentProps<"caption">) {
  return (
    <caption
      data-slot="table-caption"
      className={cn("mt-4 text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

export {
  Table,
  TableHeader,
  TableBody,
  TableFooter,
  TableHead,
  TableRow,
  TableCell,
  TableCaption,
}
