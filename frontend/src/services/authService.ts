
import axios from "axios";

const API_URL = `${
    import.meta.env.VITE_API_URL || "http://127.0.0.1:8000"
}/api/v1/auth`;

// Login response from FastAPI
interface LoginResponse {
    access_token: string;
    token_type: string;
    user: {
        id: number;
        full_name: string;
        email: string;
        role: string;
    };
}

// Login employee
export const loginUser = async (
    email: string,
    password: string
): Promise<LoginResponse> => {
    const response = await axios.post<LoginResponse>(
        `${API_URL}/login`,
        {
            email,
            password,
        }
    );

    if (response.data.access_token) {
        sessionStorage.setItem(
            "token",
            response.data.access_token
        );
    }

    return response.data;
};

// Get stored authentication token
export const getToken = () => {
    return sessionStorage.getItem("token");
};

// Get authenticated employee profile
export const getCurrentUser = async () => {
    const token = getToken();

    if (!token) {
        throw new Error("No authentication token");
    }

    const response = await axios.get(
        `${API_URL}/me`,
        {
            headers: {
                Authorization: `Bearer ${token}`,
            },
        }
    );

    return response.data;
};

// Logout employee
export const logoutUser = () => {
    sessionStorage.removeItem("token");
    localStorage.removeItem("token");
};

// Check whether a token exists
export const isAuthenticated = () => {
    return !!getToken();
};

// Public registration is disabled for internal CRM
export const registerUser = async (
    _name: string,
    _email: string,
    _password: string
) => {
    throw new Error(
        "Employee accounts must be created by an administrator."
    );
};
