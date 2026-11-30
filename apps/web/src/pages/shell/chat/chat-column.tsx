import type { ReactNode } from "react";
import { useState } from "react";
import { CallReturnBar } from "../../../components/call/CallCard";
import { FileDropZoneContext } from "../composer/use-composer-file-drop";
import "./chat-top-fade.css";

/** The open chat's column beside the sidebar: its floating header, body and composer. */
export function ChatColumn({
  drawerOpen,
  covered,
  header,
  children,
  composer,
}: {
  /** The phone drawer is open over the chat. */
  drawerOpen: boolean;
  /** A side panel covers the chat. */
  covered: boolean;
  header: ReactNode;
  children: ReactNode;
  composer: ReactNode;
}) {
  const [dropZone, setDropZone] = useState<HTMLElement | null>(null);
  return (
    // Keep the composer's z-index inside the chat so phone overlays like the side panel cover it.
    <main
      ref={setDropZone}
      data-space-switch="main"
      aria-hidden={drawerOpen || undefined}
      inert={drawerOpen || covered}
      className="relative isolate flex min-w-0 flex-1 flex-col bg-background"
    >
      {/* Inside main so the composer and its menus stay above it. */}
      {!drawerOpen ? (
        <div
          data-testid="mobile-sidebar-swipe-edge"
          aria-hidden="true"
          className="absolute bottom-20 start-0 top-16 z-20 w-8 touch-none md:hidden"
        />
      ) : null}
      <CallReturnBar />
      {/* The header floats so the transcript scrolls under its buttons. */}
      <div className="relative flex min-h-0 flex-1 flex-col">
        {/* Fades the transcript where it scrolls under the header; its height is the transcript's top clearance. */}
        <div
          aria-hidden="true"
          data-testid="chat-top-fade"
          className="chat-top-fade pointer-events-none absolute inset-x-0 top-0 z-[5] print:hidden"
        />
        {header}
        {children}
      </div>
      <FileDropZoneContext value={dropZone}>{composer}</FileDropZoneContext>
    </main>
  );
}
