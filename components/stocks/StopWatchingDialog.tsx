"use client";

/**
 * Stop watching a stock, from its sheet or page (expert review 5.10-2): you write why, and the stock shows as
 * Stopped watching with your reason as its last line. Its buys go with the watch. The same write a fired Stop
 * watching line makes (`stopWatchingThesis`, lib/actions/watchlist.actions.ts).
 */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { stopWatchingThesis } from "@/lib/actions/watchlist.actions";

export function StopWatchingDialog({
  thesisId,
  ticker,
  open,
  onOpenChange,
  onStopped,
}: {
  thesisId: string;
  ticker: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** After the watch ends, so the sheet reads the stock again. */
  onStopped?: () => void;
}) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  async function stop() {
    setSaving(true);
    try {
      const out = await stopWatchingThesis(thesisId, reason);
      if (out && "refused" in out) {
        toast.error(out.refused);
        return;
      }
      toast.success(`Stopped watching ${ticker}`);
      onOpenChange(false);
      setReason("");
      onStopped?.();
      router.refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Couldn't stop watching ${ticker}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!saving) onOpenChange(o); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Stop watching {ticker}</DialogTitle>
          <DialogDescription>
            It leaves the watchlist and shows as Stopped watching. A buy waiting for your approval is withdrawn, and one at the broker is cancelled.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="stop-watching-reason">Why</Label>
          <Textarea
            id="stop-watching-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="What changed, in a sentence or two. Every agent that meets this stock again reads it."
          />
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={saving}>
            Keep watching
          </Button>
          <Button variant="destructive" size="sm" onClick={stop} disabled={saving || !reason.trim()}>
            {saving ? "Stopping…" : "Stop watching"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
