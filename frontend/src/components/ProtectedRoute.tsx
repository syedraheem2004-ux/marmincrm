
import { Navigate } from "react-router-dom";
import type { ReactNode } from "react";
import { useAuth } from "../context/AuthContext";

interface ProtectedRouteProps {
    children: ReactNode;
    allowedRoles?: string[];
}

function ProtectedRoute({
    children,
    allowedRoles,
}: ProtectedRouteProps) {

    const {
        user,
        isAuthenticated,
        isLoading,
    } = useAuth();

    // Wait for authentication verification
    if (isLoading) {
        return (
            <div
                style={{
                    minHeight: "100vh",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    backgroundColor: "#f8fafc",
                    color: "#334155",
                    fontSize: "16px",
                }}
            >
                Verifying your session...
            </div>
        );
    }

    // Redirect unauthenticated employees
    if (!isAuthenticated || !user) {
        return <Navigate to="/login" replace />;
    }

    // Check employee permissions
    if (
        allowedRoles &&
        !allowedRoles.includes(user.role)
    ) {
        return (
            <div
                style={{
                    minHeight: "100vh",
                    display: "flex",
                    flexDirection: "column",
                    alignItems: "center",
                    justifyContent: "center",
                }}
            >
                <h1>403 - Access Denied</h1>

                <p>
                    You do not have permission to access
                    this page.
                </p>

                <a href="/dashboard">
                    Return to Dashboard
                </a>
            </div>
        );
    }

    return <>{children}</>;
}

export default ProtectedRoute;
