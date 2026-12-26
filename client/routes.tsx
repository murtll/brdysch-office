import { useEffect, type ReactNode } from "react";
import { Navigate, Route, Routes } from "react-router-dom";
import { FullPageSpinner } from "@/components/Spinner";
import { AccountPage } from "@/pages/AccountPage";
import { InvitePage } from "@/pages/InvitePage";
import { SchedulePage } from "@/pages/SchedulePage";
import { StudentDetailPage } from "@/pages/StudentDetailPage";
import { StudentsPage } from "@/pages/StudentsPage";
import { TeacherDetailPage } from "@/pages/TeacherDetailPage";
import { TeachersPage } from "@/pages/TeachersPage";
import { useAuthStore } from "@/store/authStore";

function RequireAuth({ children }: { children: ReactNode }) {
  const status = useAuthStore((s) => s.status);
  const idUrl = useAuthStore((s) => s.idUrl);

  useEffect(() => {
    if (status === "anonymous" && idUrl) {
      window.location.assign(`${idUrl}/login?next=${encodeURIComponent(window.location.href)}`);
    }
  }, [status, idUrl]);

  if (status === "unknown") return <FullPageSpinner label="Checking your session" />;
  if (status === "anonymous") {
    return <FullPageSpinner label="Redirecting to Brdysch ID" />;
  }
  return <>{children}</>;
}

export function AppRoutes() {
  return (
    <Routes>
      <Route path="/invite/:token" element={<InvitePage />} />
      <Route path="/" element={<Navigate to="/schedule" replace />} />
      <Route
        path="/schedule"
        element={
          <RequireAuth>
            <SchedulePage />
          </RequireAuth>
        }
      />
      <Route
        path="/students"
        element={
          <RequireAuth>
            <StudentsPage />
          </RequireAuth>
        }
      />
      <Route
        path="/students/:studentId"
        element={
          <RequireAuth>
            <StudentDetailPage />
          </RequireAuth>
        }
      />
      <Route
        path="/teachers"
        element={
          <RequireAuth>
            <TeachersPage />
          </RequireAuth>
        }
      />
      <Route
        path="/teachers/:teacherRecordId"
        element={
          <RequireAuth>
            <TeacherDetailPage />
          </RequireAuth>
        }
      />
      <Route
        path="/account"
        element={
          <RequireAuth>
            <AccountPage />
          </RequireAuth>
        }
      />
      <Route path="*" element={<Navigate to="/schedule" replace />} />
    </Routes>
  );
}
