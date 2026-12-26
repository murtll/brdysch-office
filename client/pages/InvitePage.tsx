import type { InvitePreview } from "@shared/types";
import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { describeApiError } from "@/api/client";
import { acceptInvite, previewInvite } from "@/api/invites";
import { Avatar } from "@/components/Avatar";
import { BrandCorner } from "@/components/Brand";
import { Button } from "@/components/Button";
import { FullPageSpinner, Spinner } from "@/components/Spinner";
import { formatDateTime } from "@/lib/format";
import { useAuthStore } from "@/store/authStore";
import { useUiStore } from "@/store/uiStore";
import { useViewModeStore } from "@/store/viewModeStore";

export function InvitePage() {
  const { token = "" } = useParams<{ token: string }>();
  const authStatus = useAuthStore((s) => s.status);
  const user = useAuthStore((s) => s.user);
  const idUrl = useAuthStore((s) => s.idUrl);
  const pushToast = useUiStore((s) => s.pushToast);
  const navigate = useNavigate();

  const [preview, setPreview] = useState<InvitePreview | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "invalid">("loading");
  const [invalidMessage, setInvalidMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setState("loading");
    setError(null);
    previewInvite(token)
      .then((res) => {
        if (!alive) return;
        setPreview(res);
        setState("ready");
      })
      .catch((err) => {
        if (!alive) return;
        setInvalidMessage(describeApiError(err));
        setState("invalid");
      });
    return () => {
      alive = false;
    };
  }, [token]);

  if (state === "loading" || authStatus === "unknown") {
    return <FullPageSpinner label="Checking invite" />;
  }

  if (state === "invalid" || !preview) {
    return (
      <main className="relative flex min-h-full items-center justify-center bg-surface-sunken px-4 py-10">
        <BrandCorner />
        <div className="w-full max-w-sm rounded-md border border-line bg-surface p-6 text-center shadow-sm">
          <h1 className="text-[15px] font-semibold text-ink">This invite link is no longer valid</h1>
          <p className="mt-2 text-[13px] text-ink-muted">
            {invalidMessage || "It may have expired or been revoked. Ask your teacher for a fresh link."}
          </p>
          <Link to="/schedule" className="mt-4 inline-block text-[13px] font-medium text-accent hover:underline">
            Go to schedule
          </Link>
        </div>
      </main>
    );
  }

  const isOwnInvite = user !== null && preview.teacherId === user.id;

  const accept = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await acceptInvite(token);
      useViewModeStore.getState().setMode("student");
      pushToast({
        message: res.alreadyLinked
          ? `You are already connected with ${preview.teacherName}.`
          : `You joined ${preview.teacherName}'s class.`,
        tone: "info",
      });
      navigate(`/teachers/${res.studentRecordId}`, { replace: true });
    } catch (err) {
      setError(describeApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const next = encodeURIComponent(window.location.href);

  return (
    <main className="relative flex min-h-full items-center justify-center bg-surface-sunken px-4 py-10">
      <BrandCorner />
      <div className="w-full max-w-sm rounded-md border border-line bg-surface p-6 shadow-sm">
        <p className="text-[12px] font-medium uppercase tracking-wide text-ink-muted">Teacher invitation</p>

        <div className="mt-3 flex items-center gap-3">
          <Avatar
            name={preview.teacherName}
            src={preview.teacherAvatarUrl}
            colorKey={preview.teacherId}
            size="md"
          />
          <div className="min-w-0">
            <h1 className="truncate text-base font-semibold text-ink">{preview.teacherName}</h1>
            <p className="text-[13px] text-ink-muted">invited you to Brdysch Office</p>
          </div>
        </div>

        <p className="mt-4 text-[13px] text-ink-soft">
          {preview.studentName
            ? `Connect your account to "${preview.studentName}" to see your shared lesson schedule and balance.`
            : "Join as a student to see your shared lesson schedule and track your lesson balance."}
        </p>

        {error ? (
          <p
            role="alert"
            className="mt-4 rounded-sm border border-danger/30 bg-danger-soft px-3 py-2 text-[13px] text-danger"
          >
            {error}
          </p>
        ) : null}

        {authStatus === "authenticated" ? (
          isOwnInvite ? (
            <div className="mt-5 flex flex-col gap-2">
              <p className="rounded-sm border border-line bg-surface-sunken px-3 py-2 text-[13px] text-ink-muted">
                This is your own invite link. Share it with your students so they can join.
              </p>
              <Link to="/students">
                <Button className="w-full justify-center">Back to students</Button>
              </Link>
            </div>
          ) : (
            <Button
              variant="primary"
              className="mt-5 w-full justify-center"
              onClick={() => void accept()}
              disabled={busy}
            >
              {busy ? (
                <span className="flex items-center gap-2">
                  <Spinner size={14} className="text-white" /> Joining…
                </span>
              ) : (
                "Join as student"
              )}
            </Button>
          )
        ) : (
          <div className="mt-5 flex flex-col gap-2">
            <a
              href={`${idUrl}/login?next=${next}`}
              className="inline-flex h-9 items-center justify-center rounded-sm bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover"
            >
              Sign in to join
            </a>
            <a
              href={`${idUrl}/register?next=${next}`}
              className="text-center text-[13px] font-medium text-accent hover:underline"
            >
              Create an account
            </a>
          </div>
        )}

        {preview.expiresAt !== null ? (
          <p className="mt-3 text-[12px] text-ink-faint">Valid until {formatDateTime(preview.expiresAt)}.</p>
        ) : null}
      </div>
    </main>
  );
}
