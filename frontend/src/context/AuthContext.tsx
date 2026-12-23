
import {
    createContext,
    useContext,
    useState,
    useEffect,
} from "react";

import type { ReactNode } from "react";
import type { User } from "../types/auth";

import {
    loginUser,
    logoutUser,
    getToken,
    getCurrentUser,
} from "../services/authService";

interface AuthContextType {
    user: User | null;
    setUser: (user: User | null) => void;
    isAuthenticated: boolean;
    isLoading: boolean;
    login: (email: string, password: string) => Promise<void>;
    logout: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(
    undefined
);

export const AuthProvider = ({
    children,
}: {
    children: ReactNode;
}) => {
    const [user, setUser] = useState<User | null>(null);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        const restoreSession = async () => {
            try {
                if (getToken()) {
                    const profile = await getCurrentUser();
                    setUser(profile);
                }
            } catch {
                logoutUser();
                setUser(null);
            } finally {
                setIsLoading(false);
            }
        };

        void restoreSession();
    }, []);

    const login = async (
        email: string,
        password: string
    ) => {
        const response = await loginUser(email, password);
        setUser(response.user);
    };

    const logout = () => {
        logoutUser();
        setUser(null);
    };

    return (
        <AuthContext.Provider
            value={{
                user,
                setUser,
                isAuthenticated: !!user,
                isLoading,
                login,
                logout,
            }}
        >
            {children}
        </AuthContext.Provider>
    );
};

export const useAuth = () => {
    const context = useContext(AuthContext);

    if (!context) {
        throw new Error(
            "useAuth must be used within AuthProvider"
        );
    }

    return context;
};
