
import "./Login.css";
import { useState } from "react";
import type { FormEvent } from "react";
import { api, message as explain } from "../services/workspace";
import axios from "axios";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/useAuth";

import {
    Eye,
    EyeOff,
    LockKeyhole,
    Mail,
    ArrowRight,
    ShieldCheck,
    CheckCircle2,
} from "lucide-react";

function Login() {
    const [showPassword, setShowPassword] = useState(false);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [message, setMessage] = useState("");
    const [isLoading, setIsLoading] = useState(false);

    const [token, setToken] = useState(() => new URLSearchParams(location.hash.slice(1)).get("password"));
    const [mode, setMode] = useState(token ? "reset" : "login");
    const back = () => {
        setPassword("");
        setMessage("");
        setToken(null);
        window.history.replaceState(null, "", location.pathname);
        setMode("login");
    };
    const { login } = useAuth();
    const navigate = useNavigate();

    // Employee authentication
    const handleLogin = async (
        e: FormEvent<HTMLFormElement>
    ) => {
        e.preventDefault();

        if (isLoading) return;

        setMessage("");

        if (!email.trim() || !password) {
            setMessage("Please enter your email and password.");
            return;
        }

        setIsLoading(true);

        try {
            await login(email.trim(), password);

            navigate("/dashboard", {
                replace: true,
            });

        } catch (error: unknown) {

            if (axios.isAxiosError(error)) {

                if (error.response?.status === 401) {
                    setMessage("Invalid email or password.");

                } else if (error.response?.status === 403) {
                    if (error.response.data?.detail === "Change initial password") setMode("first");
                    else setMessage("Access denied. Contact your administrator.");

                } else if (error.response?.status === 422) {
                    setMessage("Please enter a valid email address.");

                } else if (!error.response) {
                    setMessage("Unable to connect to the server.");

                } else {
                    setMessage("Login failed. Please try again.");
                }

            } else {
                setMessage("An unexpected error occurred.");
            }

        } finally {
            setIsLoading(false);
        }
    };

    return (
        <div className="login-page">

            {/* Left Branding Section */}
            <section className="login-brand">

                <div className="brand-logo">
                    <div className="brand-icon">M</div>

                    <span>
                        MARMIN
                        <span className="brand-connect">
                            {" "}CONNECT
                        </span>
                    </span>
                </div>

                <div className="brand-content">

                    <div className="brand-tag">
                        <span className="tag-dot"></span>
                        BUSINESS MANAGEMENT PLATFORM
                    </div>

                    <h1>
                        Build stronger
                        <br />
                        <span>business</span> relationships.
                    </h1>

                    <p>
                        One intelligent platform to manage clients,
                        monitor SLAs, streamline communication and
                        drive business growth.
                    </p>

                    <div className="brand-features">

                        <div>
                            <CheckCircle2 />
                            <span>Smart Client Management</span>
                        </div>

                        <div>
                            <CheckCircle2 />
                            <span>Real-time SLA Monitoring</span>
                        </div>

                        <div>
                            <CheckCircle2 />
                            <span>Centralized Business Operations</span>
                        </div>

                    </div>

                </div>

                {/* Decorative Dashboard Preview */}
                <div className="brand-visual">

                    <div className="visual-card">

                        <div className="visual-header">
                            <span>Business Overview</span>
                            <span className="visual-status">
                                ● Demo
                            </span>
                        </div>

                        <div className="visual-stats">

                            <div>
                                <small>Active Clients</small>
                                <strong>248</strong>
                                <span>+12.5%</span>
                            </div>

                            <div>
                                <small>SLA Performance</small>
                                <strong>98.6%</strong>
                                <span>+4.2%</span>
                            </div>

                        </div>

                        <div className="visual-chart">
                            <div className="chart-line chart-one"></div>
                            <div className="chart-line chart-two"></div>
                            <div className="chart-line chart-three"></div>
                            <div className="chart-line chart-four"></div>
                            <div className="chart-line chart-five"></div>
                            <div className="chart-line chart-six"></div>
                            <div className="chart-line chart-seven"></div>
                        </div>

                    </div>

                </div>

                <div className="brand-footer">
                    © 2026 Marmin Connect — Portfolio Prototype
                </div>

            </section>

            {/* Right Login Section */}
            <section className="login-form-section">

                <div className="login-top">

                    <span>MARMIN CONNECT</span>

                    <span className="secure-label">
                        <ShieldCheck size={15} />
                        Secure Access
                    </span>

                </div>

                <div className="login-form-container">

                    <div className="welcome-icon">
                        <LockKeyhole size={25} />
                    </div>

                    {mode !== "login" ? <>
                      <h2>{mode === "forgot" ? "Forgot password" : mode === "first" ? "Change initial password" : "Set your password"}</h2>
                      <form onSubmit={async e => {
                        e.preventDefault();
                        if (isLoading) return;
                        const fields = new FormData(e.currentTarget);
                        const next = fields.get("next");
                        if (next !== fields.get("confirm")) {setMessage("Passwords must match."); return;}
                        setIsLoading(true);
                        try {
                          await api.post("/auth/"+mode, mode==="forgot" ? {email} :
                            mode==="first" ? {email:email.trim(), initial:password, password:next} : {token,password:next});
                          back();
                          setMessage(mode==="forgot" ? "If eligible, check your email for a link valid for 30 minutes. If it does not arrive, contact your administrator." : "Password saved. Sign in with your new password.");
                        } catch(err) { setMessage(explain(err)); }
                        finally { setIsLoading(false); }
                      }}>
                        {mode === "forgot" ? <div className="form-group">
                          <label htmlFor="recover">Employee email</label>
                          <div className="input-wrapper"><input id="recover" type="email" required value={email} onChange={e=>setEmail(e.target.value)}/></div>
                        </div> : <>
                          <p className="login-subtitle">Choose a new password of 12–128 characters.</p>
                          {["next","confirm"].map(name=><div key={name} className="form-group">
                            <label htmlFor={name}>{name==="next"?"New password":"Confirm password"}</label>
                            <div className="input-wrapper"><input type="password" id={name} autoComplete="new-password" name={name} required minLength={12} maxLength={128}/></div>
                          </div>)}
                        </>}
                        {message && <p role="alert">{message}</p>}
                        <button className="login-button" disabled={isLoading}>{mode==="forgot"?"Send reset link":"Save password"}</button>
                        <button type="button" disabled={isLoading} onClick={back}>Back to sign in</button>
                      </form>
                    </> : <>
                    <h2>Welcome back</h2>
                    {import.meta.env.VITE_API_URL === "same-origin" && (
                        <p role="note">Staging environment. Use synthetic test data only.</p>
                    )}

                    <p className="login-subtitle">
                        Sign in to access your business workspace.
                    </p>

                    <form onSubmit={handleLogin}>

                        {/* Email Address */}
                        <div className="form-group">

                            <label htmlFor="email">
                                Email Address
                            </label>

                            <div className="input-wrapper">

                                <Mail size={19} />

                                <input
                                    id="email"
                                    type="email"
                                    placeholder="name@company.com"
                                    value={email}
                                    onChange={(e) =>
                                        setEmail(e.target.value)
                                    }
                                    autoComplete="username"
                                    disabled={isLoading}
                                    required
                                />

                            </div>

                        </div>

                        {/* Password */}
                        <div className="form-group">

                            <div className="password-label">

                                <label htmlFor="password">
                                    Password
                                </label>

                                <button
                                    type="button"
                                    onClick={() => { setMessage(""); setMode("forgot"); }}
                                >
                                    Forgot password?
                                </button>

                            </div>

                            <div className="input-wrapper">

                                <LockKeyhole size={19} />

                                <input
                                    id="password"
                                    type={
                                        showPassword
                                            ? "text"
                                            : "password"
                                    }
                                    placeholder="Enter your password"
                                    value={password}
                                    onChange={(e) =>
                                        setPassword(e.target.value)
                                    }
                                    autoComplete="current-password"
                                    disabled={isLoading}
                                    required
                                />

                                <button
                                    type="button"
                                    className="password-toggle"
                                    onClick={() =>
                                        setShowPassword(!showPassword)
                                    }
                                    aria-label={
                                        showPassword
                                            ? "Hide password"
                                            : "Show password"
                                    }
                                >
                                    {showPassword ? (
                                        <EyeOff size={19} />
                                    ) : (
                                        <Eye size={19} />
                                    )}
                                </button>

                            </div>

                        </div>

                        <p className="remember-row">Your session is limited to this browser tab.</p>

                        {/* Authentication Message */}
                        {message && (
                            <div
                                className="login-message"
                                role="alert"
                            >
                                {message}
                            </div>
                        )}

                        {/* Sign In Button */}
                        <button
                            type="submit"
                            className="login-button"
                            disabled={isLoading}
                        >
                            {isLoading
                                ? "Signing in..."
                                : "Sign In"}

                            <ArrowRight size={19} />

                        </button>

                    </form>

                    </>}
                    <div className="login-divider">
                        <span>AUTHORIZED PERSONNEL ONLY</span>
                    </div>

                    <div className="login-security">

                        <ShieldCheck size={18} />

                        <span>
                            Your workspace is protected with
                            authenticated access.
                        </span>

                    </div>

                </div>

                <div className="login-bottom">
                    <span>Marmin Connect</span>
                    <span>Enterprise CRM Prototype</span>
                </div>

            </section>

        </div>
    );
}

export default Login;
