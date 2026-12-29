"use client";

/**
 * ThesisCarousel — horizontally scrollable carousel of ThesisMiniCards.
 *
 * Used in the agent run thread to group every record_thesis call from a
 * single agent turn into one widget instead of N stacked full ThesisCards.
 * Wraps the ShadCN/embla Carousel primitive — drag to scroll, and slides
 * snap to start.
 */

import type { ComponentType } from "react";
import {
  Carousel,
  CarouselContent,
  CarouselItem,
} from "@/components/ui/carousel";
import type { ThesisCardData } from "@/components/agent/sheets/ThesisSheet";

export function ThesisCarousel({ theses, Card }: { theses: ThesisCardData[]; Card: ComponentType<{ thesis: ThesisCardData }> }) {
  if (theses.length === 0) return null;

  // The "peek" size lets the next card show past the edge — with the
  // right-side gradient fade, the scroll affordance is unambiguous without
  // arrows (which overlap content inside a chat thread).
  return (
    <div className="relative py-1">
      <Carousel opts={{ align: "start" }}>
        <CarouselContent>
          {theses.map((thesis, i) => (
            <CarouselItem key={`${thesis.ticker}-${i}`} size="peek">
              <div className="p-1">
                <Card thesis={thesis} />
              </div>
            </CarouselItem>
          ))}
        </CarouselContent>

        {/* Right-edge gradient fade implies more content off-screen. */}
        <div
          aria-hidden
          className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-gradient-to-l from-background to-transparent"
        />
      </Carousel>
    </div>
  );
}
