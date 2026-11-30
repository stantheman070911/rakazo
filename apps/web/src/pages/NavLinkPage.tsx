import { useLingui } from "@lingui/react/macro";
import { navLinkSandbox } from "@rakazo/contracts";
import { buttonVariants } from "@rakazo/ui-web";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft } from "lucide-react";
import { Link, Navigate, useParams } from "react-router-dom";
import { PageLoading } from "../components/PageLoading";
import { rpc } from "../lib/query/rpc";

export function NavLinkPage() {
  const { t } = useLingui();
  const { linkId } = useParams();
  const me = useQuery({
    queryKey: ["me", "nav-links"],
    queryFn: () => rpc.me(),
  });
  if (me.isPending) return <PageLoading />;
  // An API older than this field omits it, and replies are not parsed through MeSchema.
  const link = me.data?.navLinks?.find((candidate) => candidate.id === linkId);
  if (!link) return <Navigate to="/app" replace />;
  return (
    <div className="flex h-full min-w-0 flex-col overflow-hidden bg-background text-foreground">
      <header className="flex items-center gap-3 border-b px-4 py-3">
        <Link
          to="/app"
          className={buttonVariants({ variant: "ghost", size: "icon" })}
          aria-label={t`Back`}
        >
          <ChevronLeft />
        </Link>
        <h1 className="flex-1 font-medium">{link.label}</h1>
      </header>
      <iframe
        key={link.id}
        title={link.label}
        src={link.path}
        sandbox={navLinkSandbox(link)}
        referrerPolicy="no-referrer"
        className="min-h-0 w-full flex-1 border-0"
      />
    </div>
  );
}
