
import {
    Routes,
    Route,
    Navigate,
} from "react-router-dom";

import ProtectedRoute from "./components/ProtectedRoute";
import Login from "./pages/Login";
import Dashboard from "./pages/Dashboard";

function App() {
    return (
        <Routes>

            {/* Login Page */}
            <Route
                path="/login"
                element={<Login />}
            />

            {/* Protected Dashboard */}
            <Route
                path="/dashboard"
                element={
                    <ProtectedRoute>
                        <Dashboard />
                    </ProtectedRoute>
                }
            />

            {/* Default Page */}
            <Route
                path="/"
                element={
                    <Navigate to="/dashboard" replace />
                }
            />

            {/* Invalid URL */}
            <Route
                path="*"
                element={
                    <Navigate to="/dashboard" replace />
                }
            />

        </Routes>
    );
}

export default App;
