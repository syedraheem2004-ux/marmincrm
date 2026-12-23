
import { useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

import {
    LayoutDashboard,
    Building2,
    Users,
    TrendingUp,
    ClipboardList,
    Headphones,
    LogOut,
    ShieldCheck,
    Mail,
    UserCircle,
} from "lucide-react";

import "./Dashboard.css";

function Dashboard() {

    const { user, logout } = useAuth();
    const navigate = useNavigate();

    const handleLogout = () => {
        logout();
        navigate("/login", { replace: true });
    };

    const modules = [
        {
            title: "Customer Accounts",
            description: "Manage customer organizations.",
            icon: Building2,
        },
        {
            title: "Lead Management",
            description: "Track potential customers.",
            icon: Users,
        },
        {
            title: "Sales Pipeline",
            description: "Monitor sales opportunities.",
            icon: TrendingUp,
        },
        {
            title: "Customer Onboarding",
            description: "Track implementation projects.",
            icon: ClipboardList,
        },
        {
            title: "Support Tickets",
            description: "Manage customer support requests.",
            icon: Headphones,
        },
    ];

    return (
        <div className="crm-layout">

            {/* Sidebar */}
            <aside className="crm-sidebar">

                <div className="crm-logo">
                    <div className="crm-logo-icon">M</div>
                    <div>
                        <strong>MARMIN</strong>
                        <small>CONNECT</small>
                    </div>
                </div>

                <div className="crm-menu-label">
                    WORKSPACE
                </div>

                <nav className="crm-navigation">

                    <button className="crm-nav-item active">
                        <LayoutDashboard size={20} />
                        Dashboard
                    </button>

                    {modules.map((module) => (
                        <button
                            key={module.title}
                            className="crm-nav-item"
                            disabled
                            title="Coming in a future phase"
                        >
                            <module.icon size={20} />
                            {module.title}
                        </button>
                    ))}

                </nav>

                <div className="crm-sidebar-bottom">

                    <div className="crm-sidebar-user">
                        <UserCircle size={34} />

                        <div>
                            <strong>{user?.full_name}</strong>
                            <small>{user?.role}</small>
                        </div>
                    </div>

                    <button
                        className="crm-logout"
                        onClick={handleLogout}
                    >
                        <LogOut size={19} />
                        Sign Out
                    </button>

                </div>

            </aside>

            {/* Main Workspace */}
            <main className="crm-main">

                <header className="crm-header">

                    <div>
                        <h2>Dashboard</h2>
                        <p>Marmin Connect Workspace</p>
                    </div>

                    <div className="crm-session">
                        <ShieldCheck size={18} />
                        Authenticated Session
                    </div>

                </header>

                <section className="crm-welcome">

                    <div>
                        <p>YOUR BUSINESS WORKSPACE</p>

                        <h1>
                            Welcome, {user?.full_name}
                        </h1>

                        <span>
                            Manage customer relationships,
                            sales and business operations
                            from one platform.
                        </span>
                    </div>

                    <ShieldCheck size={75} />

                </section>

                {/* Employee Information */}
                <section className="crm-profile-grid">

                    <div className="crm-profile-card">
                        <UserCircle size={25} />
                        <small>Employee Name</small>
                        <strong>{user?.full_name}</strong>
                    </div>

                    <div className="crm-profile-card">
                        <Mail size={25} />
                        <small>Email Address</small>
                        <strong>{user?.email}</strong>
                    </div>

                    <div className="crm-profile-card">
                        <ShieldCheck size={25} />
                        <small>Assigned Role</small>
                        <strong>{user?.role}</strong>
                    </div>

                </section>

                {/* CRM Modules */}
                <div className="crm-section-heading">
                    <h2>Business Modules</h2>
                    <p>
                        Your centralized CRM workspace.
                    </p>
                </div>

                <section className="crm-module-grid">

                    {modules.map((module) => (
                        <div
                            className="crm-module-card"
                            key={module.title}
                        >
                            <div className="crm-module-icon">
                                <module.icon size={25} />
                            </div>

                            <h3>{module.title}</h3>

                            <p>{module.description}</p>

                            <span className="crm-module-status">
                                Coming Soon
                            </span>
                        </div>
                    ))}

                </section>

                <footer className="crm-footer">
                    Marmin Connect © 2026 |
                    CRM Portfolio Prototype
                </footer>

            </main>

        </div>
    );
}

export default Dashboard;
