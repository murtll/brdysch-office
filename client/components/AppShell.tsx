import { clsx } from "clsx";
import {
  Calendar,
  ChevronDown,
  GraduationCap,
  Layers,
  LayoutGrid,
  LogOut,
  Moon,
  Settings,
  SquareArrowOutUpRight,
  Sun,
  Users,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink } from "react-router-dom";
import { updateAccountTheme } from "@/api/account";
import { describeApiError } from "@/api/client";
import { Avatar } from "@/components/Avatar";
import { Brand } from "@/components/Brand";
import { Button } from "@/components/Button";
import { useAuthStore } from "@/store/authStore";
import { useThemeStore } from "@/store/themeStore";
import { useUiStore } from "@/store/uiStore";
import { useViewModeStore } from "@/store/viewModeStore";

export interface AppShellProps {
  primaryAction?: ReactNode;
  children: ReactNode;
}

const MENU_ITEM_CLASS =
  "flex w-full cursor-pointer items-center gap-2 rounded-xs px-2 py-1.5 text-left text-[13px] text-ink-soft hover:bg-surface-muted hover:text-ink";

export function AppShell({ primaryAction, children }: AppShellProps) {
  const user = useAuthStore((s) => s.user);
  const idUrl = useAuthStore((s) => s.idUrl);
  const boardsUrl = useAuthStore((s) => s.boardsUrl);
  const cardsUrl = useAuthStore((s) => s.cardsUrl);
  const setUser = useAuthStore((s) => s.setUser);
  const logout = useAuthStore((s) => s.logout);
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const mode = useViewModeStore((s) => s.mode);
  const pushToast = useUiStore((s) => s.pushToast);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && !menuRef.current?.contains(target)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const toggleTheme = async () => {
    const next = theme === "dark" ? "light" : "dark";
    const previous = theme;
    setTheme(next);
    try {
      const updated = await updateAccountTheme(next);
      setUser(updated);
    } catch (err) {
      setTheme(previous);
      pushToast({ message: describeApiError(err), tone: "error" });
    }
  };

  const signOut = async () => {
    await logout();
    if (idUrl) {
      window.location.assign(`${idUrl}/login?next=${encodeURIComponent(`${window.location.origin}/schedule`)}`);
    } else {
      window.location.reload();
    }
  };

  const boardsHref = boardsUrl || "https://brdysch.online";
  const cardsHref = cardsUrl || "https://cards.brdysch.online";

  return (
    <div className="flex min-h-full flex-col bg-surface-sunken">
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between gap-4 px-4 sm:px-5">
          <div className="flex items-center gap-4">
            <Brand />
            <span className="hidden h-5 w-px bg-line sm:inline-block" aria-hidden="true" />
            <nav className="flex items-center gap-1" aria-label="Main navigation">
              <NavLink
                to="/schedule"
                className={({ isActive }) =>
                  clsx(
                    "inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-[13px] font-medium transition-colors",
                    isActive
                      ? "bg-accent-soft text-accent-ink"
                      : "text-ink-soft hover:bg-surface-muted hover:text-ink",
                  )
                }
              >
                <Calendar size={14} />
                Schedule
              </NavLink>
              {mode === "teacher" ? (
                <NavLink
                  to="/students"
                  className={({ isActive }) =>
                    clsx(
                      "inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-[13px] font-medium transition-colors",
                      isActive
                        ? "bg-accent-soft text-accent-ink"
                        : "text-ink-soft hover:bg-surface-muted hover:text-ink",
                    )
                  }
                >
                  <Users size={14} />
                  Students
                </NavLink>
              ) : (
                <NavLink
                  to="/teachers"
                  className={({ isActive }) =>
                    clsx(
                      "inline-flex h-8 items-center gap-1.5 rounded-sm px-2.5 text-[13px] font-medium transition-colors",
                      isActive
                        ? "bg-accent-soft text-accent-ink"
                        : "text-ink-soft hover:bg-surface-muted hover:text-ink",
                    )
                  }
                >
                  <GraduationCap size={14} />
                  Teachers
                </NavLink>
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            {primaryAction}
            <button
              type="button"
              onClick={() => void toggleTheme()}
              title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-sm border border-line bg-surface text-ink-soft hover:bg-surface-muted hover:text-ink"
            >
              {theme === "dark" ? <Sun size={14} /> : <Moon size={14} />}
            </button>
            {user ? (
              <div ref={menuRef} className="relative">
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-haspopup="menu"
                  aria-expanded={menuOpen}
                  title="Account & apps"
                  className={clsx(
                    "flex cursor-pointer items-center gap-2 rounded-sm px-1.5 py-1 text-[13px] text-ink-soft hover:bg-surface-muted hover:text-ink",
                    menuOpen && "bg-surface-muted text-ink",
                  )}
                >
                  <Avatar name={user.name} src={user.avatarUrl} colorKey={user.id} size="sm" />
                  <span className="hidden max-w-[140px] truncate sm:inline">{user.name}</span>
                  <ChevronDown size={13} className="text-ink-muted" aria-hidden="true" />
                </button>

                {menuOpen ? (
                  <div
                    role="menu"
                    className="absolute right-0 top-full z-40 mt-1.5 w-48 rounded-sm border border-line bg-surface p-1 shadow-md"
                  >
                    <Link
                      to="/account"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className={MENU_ITEM_CLASS}
                    >
                      <Settings size={14} className="shrink-0 text-ink-muted" aria-hidden="true" />
                      <span>Account settings</span>
                    </Link>
                    <div className="my-1 h-px bg-line" role="separator" />
                    <a
                      href={boardsHref}
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className={MENU_ITEM_CLASS}
                    >
                      <LayoutGrid size={14} className="shrink-0 text-ink-muted" aria-hidden="true" />
                      <span>Brdysch Boards</span>
                      <SquareArrowOutUpRight size={12} className="ml-auto shrink-0 text-ink-faint" aria-hidden="true" />
                    </a>
                    <a
                      href={cardsHref}
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className={MENU_ITEM_CLASS}
                    >
                      <Layers size={14} className="shrink-0 text-ink-muted" aria-hidden="true" />
                      <span>Brdysch Cards</span>
                      <SquareArrowOutUpRight size={12} className="ml-auto shrink-0 text-ink-faint" aria-hidden="true" />
                    </a>
                  </div>
                ) : null}
              </div>
            ) : null}
            <Button variant="ghost" size="sm" icon={<LogOut size={14} />} onClick={() => void signOut()}>
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="flex-1">{children}</main>
    </div>
  );
}
