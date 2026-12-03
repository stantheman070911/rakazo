import { useLingui } from "@lingui/react/macro";
import type { McpServer } from "@stewie/contracts";
import { mcpServerConnection } from "@stewie/contracts";
import { mcpServerStatusLabel } from "@stewie/i18n/plugin-catalog";
import { Button, SectionHeading } from "@stewie/ui-web";
import { Check, ChevronLeft, CircleAlert, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useCatalogIconVisibility } from "../../components/integrations/use-catalog-icon-visibility";

export function ConnectorIcon({ name, logo }: { name: string; logo?: string | null }) {
  const { ready, placeholderRef } = useCatalogIconVisibility(Boolean(logo));
  return logo && ready ? (
    <img
      src={logo}
      alt=""
      decoding="async"
      className="h-9 w-9 shrink-0 rounded-xl bg-accent object-contain"
    />
  ) : (
    <div
      ref={placeholderRef}
      aria-hidden="true"
      className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-accent text-body font-semibold text-foreground"
    >
      {Array.from(name)[0]}
    </div>
  );
}

export function ConnectionStatus({ server }: { server: McpServer }) {
  const state = mcpServerConnection(server);
  const warning = state === "needs_sign_in" || state === "needs_client";
  const Icon =
    state === "connected"
      ? Check
      : warning
        ? TriangleAlert
        : state === "not_working"
          ? CircleAlert
          : null;
  const tone =
    state === "connected"
      ? "text-success"
      : warning
        ? "text-warning"
        : state === "not_working"
          ? "text-destructive"
          : "text-muted-foreground";
  return (
    <span className={`flex min-w-0 items-center gap-1 text-body-sm ${tone}`}>
      {Icon ? <Icon aria-hidden="true" className="size-3.5 shrink-0" /> : null}
      <span className="truncate">{mcpServerStatusLabel(state)}</span>
    </span>
  );
}

/** A sub-view's heading with its back button. */
export function ViewTitle({ title, onBack }: { title: ReactNode; onBack: () => void }) {
  const { t } = useLingui();
  return (
    <div className="flex items-center gap-2">
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="-ms-2 text-muted-foreground"
        aria-label={t`Back`}
        onClick={onBack}
      >
        <ChevronLeft />
      </Button>
      <SectionHeading as="h2" variant="heading">
        {title}
      </SectionHeading>
    </div>
  );
}
