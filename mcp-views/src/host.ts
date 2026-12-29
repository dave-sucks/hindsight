/** What the drawing asks of the app it is drawn in, handed down by main.tsx; a test or a harness hands its own. */
import { createContext, useContext } from "react";

export interface ViewHost {
  /** Whether the host can show the view full screen, and whether it does now. */
  fullscreen: "none" | "offered" | "on";
  setFullscreen: (on: boolean) => void;
  /** One stock read in full through the server's own get_stocks; null where the host lets a view call no tool. */
  readThesis: ((id: string) => Promise<unknown>) | null;
}

export const HostContext = createContext<ViewHost>({ fullscreen: "none", setFullscreen: () => {}, readThesis: null });
export const useHost = () => useContext(HostContext);
