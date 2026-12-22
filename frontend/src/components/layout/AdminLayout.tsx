import { useState } from "react";
import { Outlet } from "@tanstack/react-router";
import { Menu, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { AdminSidebar } from "@/components/layout/AdminSidebar";
import { APP_CONFIG } from "@/constants/app.constants";
import { Footer } from "@/components/layout/Footer";
import { ThemeToggle } from "@/components/layout/ThemeToggle";
import { IconButton } from "@/components/ui/IconButton";
import { Footer2 } from "@/components/layout/Footer2";



export function AdminLayout() {
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="flex min-h-screen min-w-0 overflow-x-clip bg-bg">
      <AdminSidebar
        collapsed={collapsed}
        mobileOpen={mobileOpen}
        onMobileClose={() => setMobileOpen(false)}
      />

      <div className="flex min-h-screen min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-glass px-4 backdrop-blur-xl sm:px-6">
          <IconButton
            className="md:hidden"
            aria-label="Open admin navigation"
            onClick={() => setMobileOpen(true)}
          >
            <Menu className="h-5 w-5" />
          </IconButton>
          <IconButton
            className="hidden md:inline-flex"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            onClick={() => setCollapsed((current) => !current)}
          >
            {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
          </IconButton>
          <div className="min-w-0">
            <div>
            <p className="truncate text-sm font-semibold text-fg">{APP_CONFIG.shortName} Admin</p>
            <p className="hidden text-xs text-muted sm:block">Tournament Management</p>
          </div>
          </div>
          <div className="ml-auto">
            <ThemeToggle />
          </div>
        </header>

        <main className="min-w-0 w-full flex-1 overflow-x-clip px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto min-w-0 w-full max-w-screen-2xl">
            <Outlet />
          </div>
        </main>

        <Footer />
        <Footer2 />
      </div>
    </div>
  );
}
