import React, { useState } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  CalendarCheck,
  CreditCard,
  DollarSign,
  LayoutDashboard,
  LogOut,
  Menu,
  Receipt,
  Shield,
  User,
  Users,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";

interface NavItem {
  to: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  end?: boolean;
}

export function Layout({ children }: { children: React.ReactNode }) {
  const { me, signOut } = useAuth();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  if (!me) return null;

  const memberLinks: NavItem[] = [
    { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
    { to: "/dues", label: "Dues Status", icon: CreditCard },
    { to: "/reimbursements", label: "Reimbursements", icon: Receipt },
    { to: "/volunteer", label: "Volunteer Board", icon: CalendarCheck },
    { to: "/profile", label: "Profile & History", icon: User },
  ];

  const adminLinks: NavItem[] = [];
  if (me.permissions.treasury.read) {
    adminLinks.push({ to: "/admin/treasury", label: "Treasury Dashboard", icon: DollarSign });
  }
  if (me.permissions.volunteer.read) {
    adminLinks.push({ to: "/admin/volunteer", label: "Volunteer Admin", icon: CalendarCheck });
  }
  if (me.permissions.members.read) {
    adminLinks.push({ to: "/admin/members", label: "Members & Roles", icon: Users });
  }

  const handleSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  const renderLinks = (items: NavItem[]) =>
    items.map(({ to, label, icon: Icon, end }) => (
      <NavLink
        key={to}
        to={to}
        end={end}
        onClick={() => setMobileOpen(false)}
        className={({ isActive }) =>
          `flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-medium transition ${
            isActive
              ? "bg-purdue-black text-white shadow-xs"
              : "text-neutral-700 hover:bg-neutral-100 hover:text-purdue-black"
          }`
        }
      >
        <Icon className="h-4 w-4 shrink-0" />
        <span>{label}</span>
      </NavLink>
    ));

  return (
    <div className="min-h-screen bg-white">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-neutral-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(!mobileOpen)}
              className="rounded-lg p-2 text-neutral-600 hover:bg-neutral-100 lg:hidden"
              aria-label="Toggle menu"
            >
              {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
            <Link to="/" className="flex items-center gap-2.5">
              <img
                src="/purdue-tri-logo.png"
                alt="Purdue Triathlon Club"
                className="h-10 w-10 rounded-lg object-cover shadow-xs"
              />
              <div>
                <p className="text-sm font-bold leading-tight text-purdue-black">
                  Purdue Triathlon
                </p>
                <p className="text-xs font-medium text-purdue-gold-dark">Member Portal</p>
              </div>
            </Link>
          </div>

          <div className="flex items-center gap-3">
            {me.current_academic_year && (
              <span className="hidden rounded-full border border-purdue-gold bg-purdue-gold-soft px-3 py-1 text-xs font-semibold text-purdue-gold-dark sm:inline-flex">
                {me.current_academic_year.label}
              </span>
            )}
            <div className="hidden text-right sm:block">
              <p className="text-sm font-semibold text-purdue-black">
                {me.profile.first_name} {me.profile.last_name}
              </p>
              <p className="text-xs text-neutral-500">
                {me.active_roles.length > 0
                  ? me.active_roles.map((r) => r.name).join(" · ")
                  : "Club Member"}
              </p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="btn-secondary px-3 py-1.5 text-xs"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Desktop Sidebar */}
        <aside className="hidden w-60 shrink-0 border-r border-neutral-200 py-6 pr-5 lg:block">
          <nav className="space-y-6">
            <div>
              <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-wider text-neutral-400">
                Member Portal
              </p>
              <div className="space-y-1">{renderLinks(memberLinks)}</div>
            </div>

            {adminLinks.length > 0 && (
              <div>
                <p className="mb-2 flex items-center gap-1.5 px-3 text-[11px] font-bold uppercase tracking-wider text-purdue-gold-dark">
                  <Shield className="h-3.5 w-3.5" />
                  Officer Dashboards
                </p>
                <div className="space-y-1">{renderLinks(adminLinks)}</div>
              </div>
            )}
          </nav>
        </aside>

        {/* Mobile Nav Drawer */}
        {mobileOpen && (
          <div className="fixed inset-x-0 top-16 z-40 border-b border-neutral-200 bg-white p-4 shadow-lg lg:hidden">
            <nav className="space-y-4">
              <div className="space-y-1">{renderLinks(memberLinks)}</div>
              {adminLinks.length > 0 && (
                <div className="border-t border-neutral-200 pt-3">
                  <p className="mb-2 px-3 text-[11px] font-bold uppercase tracking-wider text-purdue-gold-dark">
                    Officer Dashboards
                  </p>
                  <div className="space-y-1">{renderLinks(adminLinks)}</div>
                </div>
              )}
            </nav>
          </div>
        )}

        {/* Main Content */}
        <main className="min-w-0 flex-1 py-6 lg:pl-8">{children}</main>
      </div>
    </div>
  );
}
