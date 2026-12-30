import { useAuth } from "./context/useAuth";
import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import MyWork from "./pages/MyWork";
import Login from "./pages/Login";
import Accounts from "./pages/Accounts";
import { Administration } from "./pages/Insights";
import { WorkQueue } from "./pages/Operations";
import Hub from "./pages/Hub";
import Desk from "./pages/Desk";
import "./desk.css";

export default function App() {
  const solo = useAuth().user?.single_admin;
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route
        path="/administration"
        element={
          <ProtectedRoute allowedRoles={["Super Admin"]}>
            {solo ? <Navigate replace to="/settings" /> : <Administration />}
          </ProtectedRoute>
        }
      />
      {Object.entries({
        "my-work": solo ? <Navigate replace to="/dashboard" /> : <MyWork />,
        tasks: <Desk />,
        settings: <Desk />,
        accounts: <Accounts />,
        operations: <Hub />,
        onboarding: solo ? (
          <Desk />
        ) : (
          <WorkQueue kind="onboarding" key="onboarding" />
        ),
        support: solo ? <Desk /> : <WorkQueue kind="support" key="support" />,
        dashboard: <Desk />,
        projects: <Desk />,
        billing: <Desk />,
        reports: <Desk />,
      }).map(([path, page]) => (
        <Route
          key={path}
          path={"/" + path}
          element={<ProtectedRoute>{page}</ProtectedRoute>}
        />
      ))}
      <Route path="*" element={<Navigate replace to="/dashboard" />} />
    </Routes>
  );
}
