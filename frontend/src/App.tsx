import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { Layout } from "./components/Layout";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { LoginPage } from "./pages/auth/LoginPage";
import { SignupPage } from "./pages/auth/SignupPage";
import { ForgotPasswordPage } from "./pages/auth/ForgotPasswordPage";
import { ResetPasswordPage } from "./pages/auth/ResetPasswordPage";
import { DashboardPage } from "./pages/member/DashboardPage";
import { DuesPage } from "./pages/member/DuesPage";
import { ReimbursementsPage } from "./pages/member/ReimbursementsPage";
import { VolunteerPage } from "./pages/member/VolunteerPage";
import { ProfilePage } from "./pages/member/ProfilePage";
import { TreasuryDashboardPage } from "./pages/admin/TreasuryDashboardPage";
import { VolunteerDashboardPage } from "./pages/admin/VolunteerDashboardPage";
import { MembersDashboardPage } from "./pages/admin/MembersDashboardPage";

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          {/* Public Auth Routes */}
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route path="/forgot-password" element={<ForgotPasswordPage />} />
          <Route path="/reset-password" element={<ResetPasswordPage />} />

          {/* Member Portal Routes */}
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Layout>
                  <DashboardPage />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/dues"
            element={
              <ProtectedRoute>
                <Layout>
                  <DuesPage />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/reimbursements"
            element={
              <ProtectedRoute>
                <Layout>
                  <ReimbursementsPage />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/volunteer"
            element={
              <ProtectedRoute>
                <Layout>
                  <VolunteerPage />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedRoute>
                <Layout>
                  <ProfilePage />
                </Layout>
              </ProtectedRoute>
            }
          />

          {/* Role-Gated Officer Dashboards */}
          <Route
            path="/admin/treasury"
            element={
              <ProtectedRoute domain="treasury" mode="read">
                <Layout>
                  <TreasuryDashboardPage />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/volunteer"
            element={
              <ProtectedRoute domain="volunteer" mode="read">
                <Layout>
                  <VolunteerDashboardPage />
                </Layout>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/members"
            element={
              <ProtectedRoute domain="members" mode="read">
                <Layout>
                  <MembersDashboardPage />
                </Layout>
              </ProtectedRoute>
            }
          />

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
