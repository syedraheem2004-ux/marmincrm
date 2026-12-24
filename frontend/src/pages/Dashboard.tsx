
import { useNavigate } from "react-router-dom";

import {
  Building2,
  Users,
  TrendingUp,
  ClipboardList,
  Headphones,
  ShieldCheck,
  Mail,
  UserCircle,
} from "lucide-react";

import Sidebar from "../components/Sidebar";
import { useAuth } from "../context/AuthContext";

import "./Dashboard.css";

const modules = [
  {
    title: "Customer Accounts",
    description:
      "Manage customer profiles, company information and ERP systems.",
    icon: Building2,
    available: true,
    path: "/accounts",
  },
  {
    title: "Lead Management",
    description:
      "Capture prospects, assign leads and manage sales activities.",
    icon: Users,
    available: true,
    path: "/leads",
  },
  {
    title: "Sales Pipeline",
    description:
      "Track opportunities, negotiations and sales performance.",
    icon: TrendingUp,
    available: false,
    path: "/pipeline",
  },
  {
    title: "Customer Onboarding",
    description:
      "Manage integration requirements, testing and go-live readiness.",
    icon: ClipboardList,
    available: false,
    path: "/onboarding",
  },
  {
    title: "Support Tickets",
    description:
      "Track customer issues and support requests.",
    icon: Headphones,
    available: false,
    path: "/support",
  },
];

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();

  return (
    <div className="crm-layout">
      <Sidebar />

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
          <h1>Welcome, {user?.full_name || "Employee"}</h1>

          <p>
            Manage customer relationships, sales operations
            and integration workflows from one workspace.
          </p>
        </section>

        <div className="crm-profile-grid">
          <article className="crm-profile-card">
            <UserCircle size={25} />
            <div>
              <p>Employee Name</p>
              <h3>{user?.full_name}</h3>
            </div>
          </article>

          <article className="crm-profile-card">
            <Mail size={25} />
            <div>
              <p>Email Address</p>
              <h3>{user?.email}</h3>
            </div>
          </article>

          <article className="crm-profile-card">
            <ShieldCheck size={25} />
            <div>
              <p>Assigned Role</p>
              <h3>{user?.role}</h3>
            </div>
          </article>
        </div>

        <div className="crm-section-heading">
          <h2>Business Modules</h2>
          <p>Select a module to access your workspace.</p>
        </div>

        <div className="crm-module-grid">
          {modules.map((module) => {
            const Icon = module.icon;

            return (
              <article
                className="crm-module-card"
                key={module.title}
              >
                <div className="crm-module-icon">
                  <Icon size={25} />
                </div>

                <h3>{module.title}</h3>
                <p>{module.description}</p>

                {module.available ? (
                  <button
                    onClick={() => navigate(module.path)}
                    style={{
                      background: "#2563eb",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: "8px",
                      padding: "10px 16px",
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    Open Module
                  </button>
                ) : (
                  <span className="crm-module-status">
                    Coming Soon
                  </span>
                )}
              </article>
            );
          })}
        </div>

        <footer className="crm-footer">
          Marmin Connect · Internal CRM Portfolio Prototype
        </footer>
      </main>
    </div>
  );
}
