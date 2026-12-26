import { Routes, Route, Navigate } from "react-router-dom";

import ProtectedRoute from "./components/ProtectedRoute";

import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";
import Accounts from "./pages/Accounts";
import Leads from "./pages/Leads";

import { Pipeline, WorkQueue } from "./pages/Operations";

import Success from "./pages/Success";
import { Administration } from "./pages/Insights";

import Hub from "./pages/Hub";
import Learner from "./pages/Learner";
function App() {
  return (
    <Routes>
      <Route
        path="/operations"
        element={
          <ProtectedRoute>
            <Hub />
          </ProtectedRoute>
        }
      />
      <Route path="/learn" element={<Learner />} />
      <Route
        path="/success"
        element={
          <ProtectedRoute
            allowedRoles={[
              "Super Admin",
              "Sales Manager",
              "Sales Executive",
              "Account Manager",
              "Management",
            ]}
          >
            <Success />
          </ProtectedRoute>
        }
      />
      <Route
        path="/administration"
        element={
          <ProtectedRoute allowedRoles={["Super Admin"]}>
            <Administration />
          </ProtectedRoute>
        }
      />
      <Route
        path="/pipeline"
        element={
          <ProtectedRoute>
            <Pipeline />
          </ProtectedRoute>
        }
      />
      <Route
        path="/onboarding"
        element={
          <ProtectedRoute>
            <WorkQueue key="onboarding" kind="onboarding" />
          </ProtectedRoute>
        }
      />
      <Route
        path="/support"
        element={
          <ProtectedRoute>
            <WorkQueue key="support" kind="support" />
          </ProtectedRoute>
        }
      />
      <Route path="/login" element={<Login />} />

      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <Dashboard />
          </ProtectedRoute>
        }
      />

      <Route
        path="/accounts"
        element={
          <ProtectedRoute>
            <Accounts />
          </ProtectedRoute>
        }
      />

      <Route
        path="/leads"
        element={
          <ProtectedRoute>
            <Leads />
          </ProtectedRoute>
        }
      />

      <Route path="/" element={<Navigate to="/dashboard" replace />} />

      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}

export default App;
