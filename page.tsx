"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity, ArrowRight, ArrowUpRight, BadgeCheck, CheckCircle2, ChevronDown,
  CircleAlert, Eye, FileWarning, Fingerprint, HeartHandshake, Link2,
  LoaderCircle, LockKeyhole, MapPin, Menu, MessageSquareWarning, Plus, Search, Shield, ShieldAlert,
  ShieldCheck, Siren, Sparkles, TrendingUp, Users, X,
} from "lucide-react";
import {
  Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { demoReports } from "@/lib/demo-data";
import { track } from "@/lib/analytics";
import { hasSupabaseConfig, supabase } from "@/lib/supabase";
import type { AnalysisResult, RiskLevel, ScamReport } from "@/lib/types";

const messageSchema = z.object({
  message: z.string().trim().min(8, "Paste the suspicious message (at least 8 characters).").max(4000, "Keep it under 4,000 characters."),
});
type MessageForm = z.infer<typeof messageSchema>;

const sampleReportCounts = [36, 52, 43, 68, 57, 81, 74];

const onboarding = [
  { title: "Pause before you pay.", body: "Paste a suspicious SMS, WhatsApp message, or payment request. FraudNetra highlights common scam signals in seconds.", icon: Search },
  { title: "See the red flags.", body: "Get a clear risk level, an explanation, and the safest next action. Your PINs and OTPs are never needed.", icon: ShieldCheck },
  { title: "Protect the next person.", body: "Share a minimal, anonymous warning with the community and help others recognize the same pattern.", icon: HeartHandshake },
];

const sampleMessage = "URGENT: Your electricity will be disconnected today. Pay ₹10 now to avoid suspension. Scan this QR code or share the OTP with our agent to confirm your refund.";

function RiskPill({ risk }: { risk: RiskLevel }) {
  const classes = {
    high: "bg-[#fff0ed] text-[#c84b3a]",
    medium: "bg-[#fff7e5] text-[#9a6b0d]",
    low: "bg-[#eaf7ef] text-[#28704c]",
  };
  const label = { high: "High risk", medium: "Caution", low: "Low risk" };
  return <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${classes[risk]}`}><span className="h-1.5 w-1.5 rounded-full bg-current" />{label[risk]}</span>;
}

function timeAgo(value: string) {
  const minutes = Math.max(1, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  return minutes < 60 ? `${minutes}m ago` : `${Math.floor(minutes / 60)}h ago`;
}

function makeReport(title: string, risk: RiskLevel, detail: string): ScamReport {
  return {
    id: typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}`,
    title: title.slice(0, 90),
    channel: "Community report · UPI / digital",
    risk,
    location: "India",
    created_at: new Date().toISOString(),
    detail: detail.slice(0, 180),
    status: "community",
  };
}

export default function Home() {
  const [reports, setReports] = useState<ScamReport[]>(hasSupabaseConfig ? [] : demoReports);
  const [reportsLoading, setReportsLoading] = useState(hasSupabaseConfig);
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [analysisSource, setAnalysisSource] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [notice, setNotice] = useState("");
  const [showOnboarding, setShowOnboarding] = useState(false);
  const [onboardingStep, setOnboardingStep] = useState(0);
  const [urlValue, setUrlValue] = useState("");
  const [urlStatus, setUrlStatus] = useState<{ message: string; safe: boolean | null } | null>(null);
  const [checkingUrl, setCheckingUrl] = useState(false);
  const [mobileMenu, setMobileMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const {
    register, handleSubmit, setValue, formState: { errors },
  } = useForm<MessageForm>({ resolver: zodResolver(messageSchema), defaultValues: { message: "" } });

  useEffect(() => {
    if (typeof window !== "undefined" && !localStorage.getItem("fraudnetra-onboarded")) {
      setShowOnboarding(true);
    }
    if (!supabase) return;

    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) setUserEmail(session?.user.email ?? null);
    });
    supabase.from("scam_reports").select("*").order("created_at", { ascending: false }).limit(30)
      .then(({ data, error }) => {
        if (error) {
          console.error("Could not load community reports:", error.message);
          setNotice("Community sync is unavailable. Showing the demo feed.");
          setReports(demoReports);
          setReportsLoading(false);
          return;
        }
        if (active) {
          setReports((current) => {
            const currentIds = new Set(current.map((item) => item.id));
            const remote = (data || []) as ScamReport[];
            return [...current, ...remote.filter((item) => !currentIds.has(item.id))]
              .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
              .slice(0, 30);
          });
          setReportsLoading(false);
        }
      })
      .catch((error: unknown) => {
        console.error("Community reports request failed:", error);
        if (active) {
          setNotice("Community sync is unavailable. Showing the demo feed.");
          setReports(demoReports);
          setReportsLoading(false);
        }
      });

    const channel = supabase.channel("public-scam-reports")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "scam_reports" }, ({ new: row }) => {
        if (active) setReports((current) => [row as ScamReport, ...current.filter((item) => item.id !== (row as ScamReport).id)].slice(0, 30));
      }).subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Community live updates unavailable:", status);
          if (active) setNotice("Live updates are unavailable. Reload to refresh community alerts.");
        }
      });
    return () => {
      active = false;
      subscription.unsubscribe();
      void supabase?.removeChannel(channel);
    };
  }, []);

  const highRiskCount = useMemo(() => reports.filter((report) => report.risk === "high").length, [reports]);
  const newThisWeek = 284 + reports.filter((report) => !report.id.startsWith("seed-")).length;
  const chartData = useMemo(() => {
    const today = new Date();
    return sampleReportCounts.map((sampleCount, index) => {
      const date = new Date(today);
      date.setDate(today.getDate() - (sampleReportCounts.length - index - 1));
      const liveCount = reports.filter((report) => {
        if (report.id.startsWith("seed-")) return false;
        return new Date(report.created_at).toDateString() === date.toDateString();
      }).length;
      return {
        day: date.toLocaleDateString("en-IN", { weekday: "short" }),
        reports: sampleCount + liveCount,
      };
    });
  }, [reports]);

  async function onAnalyze(values: MessageForm) {
    setAnalyzing(true);
    setAnalysis(null);
    setNotice("");
    track("message_analysis_started");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: values.message }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not analyze that message.");
      setAnalysis(result as AnalysisResult);
      setAnalysisSource(result.source === "openai" ? "AI-assisted · privacy-redacted" : "Rule-based signal check");
      track("message_analysis_completed", { risk: result.risk, source: result.source });
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Analysis failed. Try again.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function signOut() {
    if (!supabase) return;
    try {
      const { error } = await supabase.auth.signOut();
      if (error) {
        console.error("Sign out failed:", error.message);
        setNotice("Could not sign out. Please try again.");
        return;
      }
      setNotice("You have been signed out.");
    } catch (error) {
      console.error("Sign out failed:", error);
      setNotice("Could not sign out. Please try again.");
    }
  }

  async function submitCommunityReport() {
    if (!analysis) return;
    setReporting(true);
    const report = makeReport(
      analysis.reasons[0] || "Suspicious payment message",
      analysis.risk,
      analysis.headline,
    );
    try {
      if (supabase) {
        const { data, error } = await supabase.from("scam_reports").insert({
          title: report.title, channel: report.channel, risk: report.risk,
          location: report.location, detail: report.detail,
        }).select().single();
        if (error) {
          console.error("Community report could not sync:", error.message);
          setNotice("Could not sync this report. Your report has been added to this demo session only.");
          setReports((current) => [report, ...current]);
        } else {
          if (data) {
            const savedReport = data as ScamReport;
            setReports((current) => [savedReport, ...current.filter((item) => item.id !== savedReport.id)].slice(0, 30));
          }
          setNotice("Report shared with the community. Thank you for helping someone pause.");
        }
      } else {
        setReports((current) => [report, ...current]);
        setNotice("Report added to this demo session. Connect Supabase to share across devices.");
      }
      track("community_report_submitted", { risk: analysis.risk });
      setValue("message", "");
      setAnalysis(null);
    } catch (error) {
      console.error("Community report submission failed:", error);
      setNotice("Could not submit this report. Please try again.");
    } finally {
      setReporting(false);
    }
  }

  async function checkUrl(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setCheckingUrl(true);
    setUrlStatus(null);
    try {
      const response = await fetch("/api/check-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: urlValue }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not check the link.");
      setUrlStatus({ message: result.message, safe: result.safe });
      track("link_check_completed", { configured: result.configured, safe: result.safe });
    } catch (error) {
      setUrlStatus({ message: error instanceof Error ? error.message : "Link check failed.", safe: null });
    } finally {
      setCheckingUrl(false);
    }
  }

  function finishOnboarding() {
    localStorage.setItem("fraudnetra-onboarded", "true");
    setShowOnboarding(false);
    track("onboarding_completed");
  }

  const currentStep = onboarding[onboardingStep];
  const OnboardingIcon = currentStep.icon;

  return (
    <main className="app-shell min-h-screen">
      <header className="sticky top-0 z-30 border-b border-[#e9edf3] bg-[#f7f9fc]/90 backdrop-blur-xl">
        <div className="mx-auto flex h-[72px] max-w-[1440px] items-center justify-between px-5 lg:px-10">
          <Link href="/" className="focus-ring flex items-center gap-3 rounded-xl">
            <span className="grid h-10 w-10 place-items-center rounded-[14px] bg-[#17243b] text-[#d0f1dc]"><Eye size={21} strokeWidth={2.2} /></span>
            <span><span className="block text-[15px] font-extrabold tracking-[-.03em]">FraudNetra</span><span className="block text-[10px] font-medium text-slate-400">COMMUNITY SHIELD</span></span>
          </Link>
          <nav className="hidden items-center gap-8 text-[13px] font-medium text-slate-500 md:flex">
            <a href="#dashboard" className="text-[#17243b]">Dashboard</a><a href="#analyzer" className="hover:text-[#17243b]">Check a message</a><a href="#community" className="hover:text-[#17243b]">Community alerts</a>
          </nav>
          <div className="flex items-center gap-2 sm:gap-3">
            <button onClick={() => setShowOnboarding(true)} aria-label="Show product guide" className="focus-ring hidden h-10 w-10 items-center justify-center rounded-full text-slate-500 hover:bg-white sm:flex"><Sparkles size={17} /></button>
            <span className="hidden h-8 w-px bg-slate-200 sm:block" />
            {userEmail ? <button onClick={signOut} className="focus-ring inline-flex items-center gap-2 rounded-full bg-[#17243b] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#263957]"><ShieldCheck size={15} /><span className="hidden sm:inline">Sign out</span><span className="sm:hidden">Account</span></button> : <Link href="/login" className="focus-ring inline-flex items-center gap-2 rounded-full bg-[#17243b] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#263957]"><ShieldCheck size={15} />Sign in</Link>}
            <button onClick={() => setMobileMenu(!mobileMenu)} aria-label="Toggle navigation" className="focus-ring flex h-10 w-10 items-center justify-center rounded-full text-slate-600 md:hidden">{mobileMenu ? <X size={19} /> : <Menu size={19} />}</button>
          </div>
        </div>
        {mobileMenu && <nav className="grid gap-1 border-t border-slate-100 bg-white px-5 py-3 text-sm md:hidden"><a className="rounded-lg p-2" href="#dashboard" onClick={() => setMobileMenu(false)}>Dashboard</a><a className="rounded-lg p-2" href="#analyzer" onClick={() => setMobileMenu(false)}>Check a message</a><a className="rounded-lg p-2" href="#community" onClick={() => setMobileMenu(false)}>Community alerts</a></nav>}
      </header>

      <div className="mx-auto max-w-[1440px] px-5 pb-12 pt-8 lg:px-10 lg:pt-10">
        <section id="dashboard" className="mb-7 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div>
            <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#d6eadc] bg-[#f1faf4] px-3 py-1.5 text-[11px] font-bold text-[#3d7755]"><span className="relative flex h-2 w-2"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[#6ab985] opacity-40" /><span className="relative inline-flex h-2 w-2 rounded-full bg-[#54a873]" /></span>COMMUNITY PROTECTION DASHBOARD</div>
            <h1 className="text-[30px] font-semibold tracking-[-.045em] text-[#17243b] sm:text-[38px]">Good afternoon, <span className="text-[#698070]">stay one step ahead.</span></h1>
            <p className="mt-2 text-sm text-slate-500">A clearer view of the scams targeting people like you.</p>
          </div>
          <a href="#analyzer" className="focus-ring inline-flex w-fit items-center gap-2 rounded-xl bg-[#c9f3dc] px-4 py-3 text-sm font-bold text-[#1e5135] shadow-sm transition hover:bg-[#b7ebcd]"><Plus size={17} /> Check a message <ArrowRight size={15} /></a>
        </section>

        <section aria-label="Community scam statistics" className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="People protected" value="12,840" delta="+18.6%" icon={Users} tone="green" foot="this month" />
          <StatCard label="Scam reports this week" value={newThisWeek.toLocaleString("en-IN")} delta="+12.4%" icon={MessageSquareWarning} tone="coral" foot="across the network" />
          <StatCard label="High-risk patterns" value={String(Math.max(142, highRiskCount + 139))} delta="Live" icon={ShieldAlert} tone="amber" foot="needing extra caution" />
          <StatCard label="Estimated losses prevented" value="₹8.4L" delta="+₹1.2L" icon={TrendingUp} tone="blue" foot="community-reported" />
        </section>

        <section className="mb-6 grid gap-5 xl:grid-cols-[1.65fr_1fr]">
          <div className="rounded-[24px] border border-[#e9edf3] bg-white p-5 panel-shadow sm:p-7">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div><p className="text-sm font-bold">Scam reports are rising</p><p className="mt-1 text-xs text-slate-400">Community reports over the last 7 days</p></div>
              <button className="focus-ring inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-2 text-[11px] font-semibold text-slate-600">Last 7 days <ChevronDown size={13} /></button>
            </div>
            <div className="h-[210px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 8, right: 4, left: -18, bottom: 0 }}>
                  <defs><linearGradient id="reportFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#60ad7d" stopOpacity={0.22} /><stop offset="100%" stopColor="#60ad7d" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke="#edf0f4" strokeDasharray="3 5" />
                  <XAxis dataKey="day" axisLine={false} tickLine={false} tick={{ fill: "#98a1af", fontSize: 11 }} dy={9} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fill: "#98a1af", fontSize: 10 }} />
                  <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid #e8ebf1", fontSize: 12 }} />
                  <Area type="monotone" dataKey="reports" stroke="#4d9b6b" strokeWidth={2.5} fill="url(#reportFill)" activeDot={{ r: 5, fill: "#4d9b6b", stroke: "white", strokeWidth: 3 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 flex items-center gap-2 text-xs text-slate-400"><span className="h-2 w-2 rounded-full bg-[#5ba575]" />Illustrative baseline + live community submissions <span className="ml-auto inline-flex items-center gap-1 text-[#40835b]"><ArrowUpRight size={13} /> 21% vs last week</span></div>
          </div>

          <div className="relative overflow-hidden rounded-[24px] bg-[#14213a] p-6 text-white panel-shadow sm:p-7">
            <div className="soft-grid absolute inset-0 opacity-60" />
            <div className="absolute -right-10 -top-10 h-48 w-48 rounded-full border border-white/10" />
            <div className="absolute -right-2 top-1 h-32 w-32 rounded-full border border-white/10" />
            <div className="relative">
              <div className="mb-7 flex items-center justify-between"><span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#d2f3df] text-[#23573a]"><Siren size={21} /></span><span className="rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-[10px] font-semibold text-[#b8c5d8]">SAMPLE SAFETY PULSE</span></div>
              <p className="text-[13px] text-slate-300">Most reported pattern</p>
              <h2 className="mt-2 max-w-xs text-[25px] font-semibold leading-tight tracking-[-.03em]">The “account will be blocked”<br />message is back.</h2>
              <div className="mt-5 flex items-center gap-2"><span className="rounded-full bg-[#ff7864]/15 px-2.5 py-1 text-[10px] font-bold text-[#ff9b8c]">HIGH ALERT</span><span className="text-xs text-slate-400">87 reports in the last 24 hours</span></div>
              <div className="my-5 h-px bg-white/10" />
              <div className="flex items-end justify-between gap-3"><p className="max-w-[240px] text-xs leading-5 text-slate-300">Real banks never ask for your UPI PIN or OTP to prevent a block.</p><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10"><ArrowUpRight size={17} /></span></div>
            </div>
          </div>
        </section>

        <section id="analyzer" className="mb-6 grid scroll-mt-24 gap-5 xl:grid-cols-[1.45fr_1fr]">
          <div className="rounded-[24px] border border-[#e9edf3] bg-white p-5 panel-shadow sm:p-7">
            <div className="mb-5 flex items-start justify-between gap-3">
              <div><div className="mb-2 flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#eaf7ef] text-[#33734d]"><Fingerprint size={17} /></span><span className="text-[11px] font-bold uppercase tracking-[.12em] text-[#4c7b5c]">SCAM MESSAGE CHECK</span></div><h2 className="text-xl font-semibold tracking-[-.025em]">Not sure? Check before you act.</h2><p className="mt-1 text-xs leading-5 text-slate-500">Paste the message. We’ll show you what feels off.</p></div>
              <span className="hidden items-center gap-1 rounded-full bg-slate-50 px-2.5 py-1.5 text-[10px] font-medium text-slate-400 sm:inline-flex"><LockKeyhole size={12} /> No PINs or OTPs needed</span>
            </div>
            <form onSubmit={handleSubmit(onAnalyze)}>
              <label className="sr-only" htmlFor="suspicious-message">Suspicious message</label>
              <textarea id="suspicious-message" {...register("message")} placeholder="Paste an SMS, WhatsApp message, or payment request here…" className="focus-ring min-h-[122px] w-full resize-y rounded-2xl border border-[#e7ebf0] bg-[#fbfcfe] p-4 text-sm leading-6 text-slate-700 outline-none placeholder:text-slate-400" aria-invalid={Boolean(errors.message)} aria-describedby={errors.message ? "message-error" : "privacy-note"} />
              {errors.message && <p id="message-error" role="alert" className="mt-2 text-xs text-red-600">{errors.message.message}</p>}
              <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2"><button type="button" onClick={() => setValue("message", sampleMessage)} className="focus-ring rounded-full border border-slate-200 px-3 py-1.5 text-[11px] font-semibold text-slate-600 hover:bg-slate-50">Try a sample</button><span id="privacy-note" className="flex items-center gap-1 text-[10px] text-slate-400"><LockKeyhole size={11} /> Don’t include credentials; optional AI gets a redacted copy.</span></div>
                <button disabled={analyzing} className="focus-ring inline-flex items-center gap-2 rounded-xl bg-[#17243b] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#263957] disabled:opacity-60">{analyzing ? <><LoaderCircle size={14} className="animate-spin" /> Checking…</> : <><Shield size={14} /> Check for scams</>}</button>
              </div>
            </form>
            <AnimatePresence>
              {analysis && <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className={`mt-5 rounded-2xl border p-4 ${analysis.risk === "high" ? "border-[#f4d0ca] bg-[#fff9f7]" : analysis.risk === "medium" ? "border-[#f2e2bd] bg-[#fffdf7]" : "border-[#d7ebdd] bg-[#f7fcf8]"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex items-center gap-2"><RiskPill risk={analysis.risk} /><span className="text-xs font-bold text-[#25324a]">{analysis.headline}</span></div><span className="text-[10px] text-slate-400">{analysisSource}</span></div>
                <p className="mb-2 mt-4 text-[10px] font-bold uppercase tracking-wider text-slate-500">Why this was flagged</p>
                <ul className="grid gap-1.5 sm:grid-cols-2">{analysis.reasons.map((reason) => <li key={reason} className="flex items-start gap-2 text-xs leading-5 text-slate-600"><CircleAlert size={14} className="mt-0.5 shrink-0 text-[#ce7653]" />{reason}</li>)}</ul>
                <p className="mb-1.5 mt-4 text-[10px] font-bold uppercase tracking-wider text-slate-500">Your safest next move</p>
                <p className="text-xs leading-5 text-slate-600">{analysis.advice[0]}</p>
                <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-black/5 pt-3"><p className="max-w-md text-[10px] leading-4 text-slate-400">This is a warning aid, not a guarantee. Confirm through official channels.</p><button disabled={reporting} onClick={submitCommunityReport} className="focus-ring inline-flex items-center gap-2 rounded-lg bg-[#246343] px-3 py-2 text-[11px] font-bold text-white hover:bg-[#1d5236] disabled:opacity-60">{reporting ? "Sharing…" : <><Users size={13} /> Share an anonymous alert</>}</button></div>
              </motion.div>}
            </AnimatePresence>
            {notice && <p role="status" className="mt-4 rounded-xl bg-[#f1f6f2] px-3 py-2.5 text-xs text-[#41644d]">{notice}</p>}
          </div>

          <div className="rounded-[24px] border border-[#e9edf3] bg-white p-5 panel-shadow sm:p-7">
            <div className="mb-5 flex items-start justify-between">
              <div><div className="mb-2 flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#eef2fb] text-[#5b6f9c]"><Link2 size={17} /></span><span className="text-[11px] font-bold uppercase tracking-[.12em] text-[#63759d]">LINK REPUTATION</span></div><h2 className="text-xl font-semibold tracking-[-.025em]">Check a suspicious link.</h2></div>
              <span className="rounded-full bg-slate-50 px-2.5 py-1.5 text-[10px] font-semibold text-slate-400">OPTIONAL</span>
            </div>
            <p className="mb-4 text-xs leading-5 text-slate-500">Check whether a URL is listed as a known threat. Never open a link just to inspect it.</p>
            <form onSubmit={checkUrl} className="flex gap-2">
              <label htmlFor="url-check" className="sr-only">URL to check</label>
              <input id="url-check" type="url" required value={urlValue} onChange={(event) => setUrlValue(event.target.value)} placeholder="https://example.com" className="focus-ring min-w-0 flex-1 rounded-xl border border-slate-200 bg-[#fbfcfe] px-3 py-3 text-xs outline-none placeholder:text-slate-400" />
              <button disabled={checkingUrl} aria-label="Check link reputation" className="focus-ring flex items-center justify-center rounded-xl bg-[#17243b] px-4 text-white hover:bg-[#263957] disabled:opacity-60">{checkingUrl ? <LoaderCircle size={16} className="animate-spin" /> : <Search size={16} />}</button>
            </form>
            {urlStatus ? <p role="status" className={`mt-3 flex items-start gap-2 rounded-xl p-3 text-xs leading-5 ${urlStatus.safe ? "bg-[#eff9f2] text-[#39734e]" : urlStatus.safe === false ? "bg-[#fff1ee] text-[#b94334]" : "bg-[#fff8e9] text-[#866217]"}`}>{urlStatus.safe === true ? <CheckCircle2 size={15} className="mt-0.5 shrink-0" /> : <CircleAlert size={15} className="mt-0.5 shrink-0" />}{urlStatus.message}</p> : <div className="mt-4 flex items-start gap-2 rounded-xl bg-[#f7f8fb] p-3 text-[11px] leading-5 text-slate-500"><Shield size={14} className="mt-0.5 shrink-0 text-[#6e7c96]" /><span>A clean result is not proof of safety. Check the sender and context too.</span></div>}
            <div className="mt-5 border-t border-slate-100 pt-4"><div className="mb-2 flex items-center justify-between"><span className="text-[11px] font-bold text-slate-700">A quick reminder</span><span className="text-[10px] text-slate-400">30 sec read</span></div><p className="text-xs leading-5 text-slate-500">To receive money, you never need to scan a QR code or enter your UPI PIN. A PIN authorizes money leaving your account.</p></div>
          </div>
        </section>

        <section id="community" className="grid scroll-mt-24 gap-5 xl:grid-cols-[1.45fr_1fr]">
          <div className="rounded-[24px] border border-[#e9edf3] bg-white p-5 panel-shadow sm:p-7">
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <div><div className="flex items-center gap-2"><h2 className="text-lg font-semibold">Community alerts across India</h2><span className="flex h-2 w-2 rounded-full bg-[#58a975]" /></div><p className="mt-1 text-xs text-slate-400">Patterns reported by people across India</p></div>
              <button onClick={() => setNotice(hasSupabaseConfig ? "Live community sync is connected." : "Showing illustrative demo alerts. Connect Supabase for shared live reports.")} className="focus-ring inline-flex items-center gap-1 text-xs font-bold text-[#477958]">See all <ArrowRight size={13} /></button>
            </div>
            <div className="divide-y divide-slate-100">
              {reportsLoading ? <p role="status" className="py-8 text-center text-xs text-slate-400">Loading community alerts…</p> : reports.length === 0 ? <div className="rounded-2xl bg-slate-50 py-9 text-center"><FileWarning className="mx-auto mb-2 text-slate-400" /><p className="text-sm font-semibold">No alerts yet</p><p className="mt-1 text-xs text-slate-500">Be the first to share a warning with the community.</p></div> : reports.slice(0, 5).map((report) => <motion.article layout key={report.id} className="flex items-center gap-3 py-3.5 first:pt-0 last:pb-0 sm:gap-4">
                <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[14px] ${report.risk === "high" ? "bg-[#fff0ed] text-[#c95645]" : report.risk === "medium" ? "bg-[#fff7e5] text-[#9a6b0d]" : "bg-[#eaf7ef] text-[#28704c]"}`}><MessageSquareWarning size={17} /></div>
                <div className="min-w-0 flex-1"><div className="mb-1 flex flex-wrap items-center gap-2"><p className="truncate text-xs font-bold text-[#26334a]">{report.title}</p><RiskPill risk={report.risk} /></div><p className="truncate text-[10px] text-slate-400">{report.channel} <span className="px-1">·</span> {report.detail}</p></div>
                <div className="hidden shrink-0 text-right sm:block"><p className="flex items-center justify-end gap-1 text-[10px] text-slate-400"><MapPin size={11} />{report.location}</p><p className="mt-1 text-[10px] text-slate-400">{timeAgo(report.created_at)}</p></div>
              </motion.article>)}
            </div>
          </div>
          <div className="rounded-[24px] border border-[#e9edf3] bg-white p-5 panel-shadow sm:p-7">
            <div className="mb-5 flex items-start justify-between"><div><div className="flex items-center gap-2"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[#fff3e9] text-[#ba7043]"><MapPin size={16} /></span><span className="text-[11px] font-bold uppercase tracking-[.12em] text-[#a46b46]">PATTERN WATCH</span></div><h2 className="mt-3 text-lg font-semibold">What to watch this week</h2></div><button aria-label="More pattern insights" className="focus-ring rounded-full p-2 text-slate-400 hover:bg-slate-50"><Activity size={17} /></button></div>
            <div className="space-y-4">
              <PatternItem rank="01" title="Fake electricity bill" reports="87 reports" percentage="72%" width="72%" tone="coral" />
              <PatternItem rank="02" title="Work-from-home deposits" reports="64 reports" percentage="54%" width="54%" tone="amber" />
              <PatternItem rank="03" title="KYC update links" reports="41 reports" percentage="35%" width="35%" tone="blue" />
            </div>
            <div className="mt-5 flex items-center gap-2 rounded-xl bg-[#f7f9fb] p-3 text-[10px] leading-4 text-slate-500"><BadgeCheck size={15} className="shrink-0 text-[#4a9164]" /><span>Community reports are signals, not proof. Verify with official sources.</span></div>
          </div>
        </section>

        <footer className="mt-8 flex flex-col gap-3 border-t border-slate-200 pt-5 text-[10px] leading-5 text-slate-400 sm:flex-row sm:items-center sm:justify-between">
          <p>FraudNetra helps you pause. It does not verify identities or guarantee that a message is safe.</p>
          <a href="tel:1930" className="focus-ring inline-flex w-fit items-center gap-1 font-bold text-[#4b795b]"><ShieldCheck size={13} /> Suspect fraud? Call 1930</a>
        </footer>
      </div>

      <AnimatePresence>
        {showOnboarding && <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-50 flex items-center justify-center bg-[#101b30]/50 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
          <motion.div initial={{ y: 18, scale: .98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 12, scale: .98 }} className="relative w-full max-w-md rounded-[28px] bg-white p-7 shadow-2xl sm:p-9">
            <button onClick={finishOnboarding} aria-label="Close introduction" className="focus-ring absolute right-5 top-5 rounded-full p-2 text-slate-400 hover:bg-slate-100"><X size={17} /></button>
            <div className="mb-6 flex h-14 w-14 items-center justify-center rounded-[18px] bg-[#e9f7ee] text-[#32744e]"><OnboardingIcon size={25} /></div>
            <p className="text-[10px] font-bold uppercase tracking-[.17em] text-[#4c8b62]">A 10-second guide · {onboardingStep + 1} of 3</p>
            <h2 id="onboarding-title" className="mt-3 text-2xl font-semibold tracking-tight">{currentStep.title}</h2>
            <p className="mt-3 text-sm leading-6 text-slate-500">{currentStep.body}</p>
            <div className="mt-7 flex gap-1.5">{onboarding.map((_, index) => <span key={index} className={`h-1.5 flex-1 rounded-full ${index <= onboardingStep ? "bg-[#5aa574]" : "bg-slate-100"}`} />)}</div>
            <div className="mt-6 flex items-center justify-between"><button onClick={finishOnboarding} className="focus-ring rounded-lg px-3 py-2 text-xs font-semibold text-slate-400">Skip intro</button><button onClick={() => onboardingStep < onboarding.length - 1 ? setOnboardingStep((step) => step + 1) : finishOnboarding()} className="focus-ring inline-flex items-center gap-2 rounded-xl bg-[#17243b] px-4 py-3 text-xs font-bold text-white hover:bg-[#263957]">{onboardingStep < onboarding.length - 1 ? "Next" : "Let’s get started"} <ArrowRight size={14} /></button></div>
          </motion.div>
        </motion.div>}
      </AnimatePresence>
    </main>
  );
}

function StatCard({ label, value, delta, icon: Icon, tone, foot }: { label: string; value: string; delta: string; icon: typeof Users; tone: string; foot: string }) {
  const color: Record<string, string> = { green: "bg-[#e9f7ee] text-[#398057]", coral: "bg-[#fff0ed] text-[#cb6653]", amber: "bg-[#fff6e3] text-[#af8124]", blue: "bg-[#edf2fb] text-[#627aa9]" };
  return <article className="rounded-[20px] border border-[#e9edf3] bg-white p-4 panel-shadow sm:p-5"><div className="mb-4 flex items-start justify-between gap-2"><p className="text-[11px] font-medium text-slate-500">{label}</p><span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${color[tone]}`}><Icon size={16} /></span></div><div className="flex flex-wrap items-end justify-between gap-1"><p className="text-[25px] font-semibold tracking-[-.04em] text-[#1c2a42]">{value}</p><span className="mb-1 inline-flex items-center gap-0.5 rounded-full bg-[#eff8f1] px-2 py-1 text-[9px] font-bold text-[#46835b]"><ArrowUpRight size={11} />{delta}</span></div><p className="mt-1 text-[10px] text-slate-400">{foot}</p></article>;
}

function PatternItem({ rank, title, reports, percentage, width, tone }: { rank: string; title: string; reports: string; percentage: string; width: string; tone: string }) {
  const barColor: Record<string, string> = { coral: "bg-[#ef9a83]", amber: "bg-[#e7bd60]", blue: "bg-[#8da4d1]" };
  return <div><div className="mb-2 flex items-center gap-2"><span className="text-[10px] font-bold text-slate-300">{rank}</span><span className="flex-1 text-xs font-semibold text-slate-700">{title}</span><span className="text-[10px] font-bold text-slate-500">{percentage}</span></div><div className="ml-7 flex items-center gap-2"><span className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100"><span className={`block h-full rounded-full ${barColor[tone]}`} style={{ width }} /></span><span className="w-[66px] text-right text-[9px] text-slate-400">{reports}</span></div></div>;
}
