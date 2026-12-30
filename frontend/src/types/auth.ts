
export interface User {
    id: number;
    full_name: string;
    email: string;
    role: string;
    single_admin?: boolean;
}

export interface AuthResponse {
    user: User;
    access_token: string;
    token_type: string;
}

export interface LoginCredentials {
    email: string;
    password: string;
}
