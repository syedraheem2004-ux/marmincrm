import { NavLink, useNavigate } from "react-router-dom";

import {
  Workflow,
  Handshake,
  Settings,
  LayoutDashboard,
  Building2,
  Users,
  TrendingUp,
  ClipboardList,
  Headphones,
  LogOut,
  UserCircle,
} from "lucide-react";

import { useAuth } from "../context/useAuth";
import "./Sidebar.css";

import { visibleModule } from "../utils/visibleModule";
const activeModules = [
  { name: "Customer Operations", path: "/operations", icon: Workflow },
  {
    name: "Dashboard",
    path: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    name: "Customer Accounts",
    path: "/accounts",
    icon: Building2,
  },
  {
    name: "Lead Management",
    path: "/leads",
    icon: Users,
  },

  {
    name: "Sales Pipeline",
    path: "/pipeline",
    icon: TrendingUp,
  },
  { name: "Customer Success", path: "/success", icon: Handshake },
  { name: "Administration", path: "/administration", icon: Settings },
  {
    name: "Customer Onboarding",
    path: "/onboarding",
    icon: ClipboardList,
  },
  {
    name: "Support Tickets",
    path: "/support",
    icon: Headphones,
  },
];

export default function Sidebar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  return (
    <aside className="mc-sidebar">
      <div className="mc-brand">
        <div className="mc-brand-icon">M</div>

        <div>
          <strong>MARMIN</strong>
          <small>CONNECT</small>
        </div>
      </div>

      <div className="mc-menu-label">WORKSPACE</div>

      <nav className="mc-navigation">
        {activeModules
          .filter((item) => visibleModule(item.path, user?.role))
          .map((item) => {
            const Icon = item.icon;

            return (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) => `mc-nav-link ${isActive ? "active" : ""}`}
              >
                <Icon size={19} />
                <span>{item.name}</span>
              </NavLink>
            );
          })}
      </nav>

      <div className="mc-sidebar-bottom">
        <div className="mc-user">
          <UserCircle size={32} />

          <div>
            <strong>{user?.full_name || "Employee"}</strong>
            <small>{user?.role || "Workspace User"}</small>
          </div>
        </div>

        <button className="mc-logout" onClick={handleLogout}>
          <LogOut size={18} />
          <span>Logout</span>
        </button>
      </div>
    </aside>
  );
}
