import React from "react";
import { ArrowLeft, PanelLeft } from "lucide-react";
import { ActivePage, CoreVisualMode } from "../types/aether";
import { AetherLogo } from "./AetherLogo";

interface TopBarProps {
  activePage: ActivePage;
  coreMode?: CoreVisualMode;
  onNavigate: (page: ActivePage) => void;
  onBack?: () => void;
  onToggleIdentity?: () => void;
  onToggleSidebar?: () => void;
}

export const TopBar: React.FC<TopBarProps> = ({
  activePage,
  coreMode = "core",
  onNavigate,
  onBack,
  onToggleIdentity,
  onToggleSidebar,
}) => {
  const isChatbot = activePage === "chatbot";
  const isDashboard = activePage === "dashboard";
  const brandTitle = isChatbot
    ? "AERIS"
    : coreMode === "hologram"
    ? "AERIS"
    : "AETHER";

  const handleBrandClick = () => {
    if (isDashboard && onToggleIdentity) {
      onToggleIdentity();
      return;
    }
    onNavigate("dashboard");
  };

  return (
    <header className="sticky top-0 z-30 w-full shrink-0 bg-black">
      <div className="mx-auto flex h-[56px] w-full max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-6">
        <div className="flex items-center gap-2 min-w-0">
          {!isDashboard && (
            <button
              type="button"
              onClick={() => (onBack ? onBack() : onNavigate("dashboard"))}
              aria-label="Back to Dashboard"
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-neutral-800 bg-neutral-950 px-2.5 text-xs font-medium text-neutral-100 hover:border-neutral-600 hover:text-white transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back</span>
            </button>
          )}

          {isChatbot && onToggleSidebar && (
            <button
              type="button"
              onClick={onToggleSidebar}
              aria-label="Toggle workspace sidebar"
              className="md:hidden inline-flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-800 bg-neutral-950 text-neutral-100 hover:border-neutral-600 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}

          <button
            type="button"
            onClick={handleBrandClick}
            data-testid="topbar-identity-btn"
            aria-label={
              isDashboard
                ? brandTitle === "AETHER"
                  ? "Switch to AERIS hologram"
                  : "Switch to AETHER Core and hologram"
                : isChatbot
                ? "AERIS Chatbot Home"
                : "AETHER Dashboard"
            }
            className="flex min-h-[40px] items-center gap-2.5 shrink-0 rounded-xl px-1 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400 cursor-pointer group"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-full border border-sky-500/40 bg-[#040914] p-0.5 transition-transform duration-150 group-hover:scale-105">
              <AetherLogo className="h-full w-full" />
            </span>
            <span className="font-display text-base sm:text-lg font-semibold tracking-wider text-white">
              {brandTitle}
            </span>
          </button>
        </div>
      </div>
    </header>
  );
};
