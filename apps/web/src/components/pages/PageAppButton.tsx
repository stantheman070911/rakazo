import { useLingui } from "@lingui/react/macro";
import { pageWebAppUrl } from "@rakazo/contracts";
import { Button } from "@rakazo/ui-web";
import { MonitorDown } from "lucide-react";
import { selectedSpaceId } from "../../lib/query/rpc";
import { useBoundSpaceId } from "../../lib/query/space-rpc";
import { isStandalone } from "../../pwa/standalone";

/**
 * A browser installs the page as its own app from the page opened on its own, which this opens in
 * a new window. Rakazo installed as an app keeps that window as one of its own, where the browser
 * offers no install.
 */
export function PageAppButton({ page, className }: { page: { id: string }; className?: string }) {
  const { t } = useLingui();
  const boundSpaceId = useBoundSpaceId();
  if (isStandalone()) return null;
  return (
    <Button
      variant="ghost"
      size="icon"
      className={className}
      aria-label={t`Install app`}
      onClick={() => {
        const spaceId = boundSpaceId === undefined ? selectedSpaceId() : boundSpaceId;
        window.open(pageWebAppUrl(page.id, spaceId), "_blank", "noopener");
      }}
    >
      <MonitorDown strokeWidth={1.5} />
    </Button>
  );
}
