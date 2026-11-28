import type { ReactNode } from "react";
import { Mail, MessageSquare, Compass } from "lucide-react";
import { Logo, LogoMark } from "@/components/Logo";

const points = [
  { icon: Mail, title: "One place for everything", text: "Email, messages and project tasks, side by side." },
  { icon: Compass, title: "Always know what's next", text: "Timon ranks your work so the top of the list is the right place to start." },
  { icon: MessageSquare, title: "Nothing slips", text: "See who's waiting on you before it becomes a problem." },
];

export default function AuthLayout({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-dvh w-full bg-background grid lg:grid-cols-2">
      {/* Brand panel */}
      <div className="hidden lg:flex relative overflow-hidden bg-[oklch(0.2_0.055_266)] text-white p-12 flex-col">
        <LogoMark className="absolute -right-24 -bottom-24 size-[28rem] text-white/[0.04]" />
        <div className="flex items-center gap-2.5">
          <span className="size-9 rounded-lg bg-white text-[oklch(0.2_0.055_266)] flex items-center justify-center">
            <LogoMark className="size-6" />
          </span>
          <span className="font-semibold text-lg tracking-tight">Timon</span>
        </div>

        <div className="my-auto max-w-md relative">
          <p className="text-sm text-white/60 italic mb-3">timon (n.) — the helm; what keeps a boat on course.</p>
          <h2 className="text-3xl font-semibold tracking-tight leading-tight">
            Stop drifting between inboxes. Steer toward what matters.
          </h2>
          <ul className="mt-10 space-y-6">
            {points.map((p) => (
              <li key={p.title} className="flex gap-4">
                <span className="size-9 rounded-lg bg-white/10 flex items-center justify-center shrink-0">
                  <p.icon size={17} />
                </span>
                <div>
                  <p className="font-medium">{p.title}</p>
                  <p className="text-sm text-white/65 mt-0.5">{p.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-white/40">© {new Date().getFullYear()} Timon</p>
      </div>

      {/* Form */}
      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="w-full max-w-sm animate-in fade-in slide-in-from-bottom-2 duration-300">
          <Logo className="lg:hidden mb-10" />
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground mt-1.5 mb-8">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  );
}
