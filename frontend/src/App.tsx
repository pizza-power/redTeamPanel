import { Routes, Route, Navigate } from "react-router-dom"
import { ProtectedRoute } from "@/lib/auth"
import LoginPage from "@/pages/LoginPage"
import DashboardPage from "@/pages/DashboardPage"
import EngagementPage from "@/pages/EngagementPage"
import FindingDetail from "@/pages/FindingDetail"
import NewFinding from "@/pages/NewFinding"
import TeamPage from "@/pages/TeamPage"

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/team"
        element={
          <ProtectedRoute>
            <TeamPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/engagements/:id"
        element={
          <ProtectedRoute>
            <EngagementPage />
          </ProtectedRoute>
        }
      />
      <Route
        path="/engagements/:engagementId/findings/new"
        element={
          <ProtectedRoute>
            <NewFinding />
          </ProtectedRoute>
        }
      />
      <Route
        path="/findings/:id"
        element={
          <ProtectedRoute>
            <FindingDetail />
          </ProtectedRoute>
        }
      />
      <Route
        path="/findings/:id/edit"
        element={
          <ProtectedRoute>
            <NewFinding />
          </ProtectedRoute>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  )
}
