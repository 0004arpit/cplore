"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { ThemeToggle } from "@/components/ThemeToggle";

interface SettingsClientProps {
  user: {
    id: string;
    email?: string;
    displayName?: string;
  };
  initialProfile: {
    display_name?: string | null;
    timezone?: string;
    alerts_enabled?: boolean;
    alert_hour?: number;
    alert_one_hour_before?: boolean;
    alert_divisions?: string[];
  } | null;
  initialLinkedHandle: {
    handle: string;
    display_handle?: string | null;
    verified_at: string;
  } | null;
  initialTelegramLinked?: boolean;
}

const COMMON_TIMEZONES = [
  "UTC",
  "Asia/Kolkata",
  "America/New_York",
  "America/Los_Angeles",
  "America/Chicago",
  "Europe/London",
  "Europe/Paris",
  "Europe/Berlin",
  "Asia/Tokyo",
  "Asia/Shanghai",
  "Asia/Singapore",
  "Australia/Sydney",
];

const ALL_DIVISIONS: { id: string; label: string }[] = [
  { id: "div1", label: "Div. 1" },
  { id: "div1_2", label: "Div. 1 + 2" },
  { id: "div2", label: "Div. 2" },
  { id: "div3", label: "Div. 3" },
  { id: "div4", label: "Div. 4" },
  { id: "edu", label: "Educational" },
  { id: "global", label: "Global Round" },
  { id: "codeton", label: "CodeTON" },
  { id: "kotlin", label: "Kotlin Heroes" },
  { id: "april_fools", label: "April Fools" },
  { id: "other", label: "Other" },
];

export function SettingsClient({
  user,
  initialProfile,
  initialLinkedHandle,
  initialTelegramLinked,
}: SettingsClientProps) {
  const router = useRouter();

  // Profile state
  const [displayName, setDisplayName] = useState(
    initialProfile?.display_name || user.displayName || ""
  );
  const [timezone, setTimezone] = useState(
    initialProfile?.timezone || "UTC"
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);

  // Handle verification state
  const [linkedHandle, setLinkedHandle] = useState(initialLinkedHandle);
  const [cfHandleInput, setCfHandleInput] = useState("");
  const [challengeCode, setChallengeCode] = useState<string | null>(null);
  const [challengeExpiry, setChallengeExpiry] = useState<string | null>(null);
  const [challengeLoading, setChallengeLoading] = useState(false);
  const [verifyLoading, setVerifyLoading] = useState(false);
  const [unlinkLoading, setUnlinkLoading] = useState(false);
  const [handleError, setHandleError] = useState<string | null>(null);
  const [handleSuccess, setHandleSuccess] = useState<string | null>(null);

  // Telegram & Alert state
  const [telegramLinked, setTelegramLinked] = useState(
    Boolean(initialTelegramLinked)
  );
  const [telegramTokenLink, setTelegramTokenLink] = useState<string | null>(null);
  const [linkLoading, setLinkLoading] = useState(false);
  const [unlinkTelegramLoading, setUnlinkTelegramLoading] = useState(false);
  const [telegramError, setTelegramError] = useState<string | null>(null);
  const [telegramSuccess, setTelegramSuccess] = useState<string | null>(null);

  // Alert preferences
  const [alertsEnabled, setAlertsEnabled] = useState(
    initialProfile?.alerts_enabled ?? false
  );
  const [alertHour, setAlertHour] = useState(
    initialProfile?.alert_hour ?? 8
  );
  const [alertOneHourBefore, setAlertOneHourBefore] = useState(
    initialProfile?.alert_one_hour_before ?? true
  );
  const [alertDivisions, setAlertDivisions] = useState<string[]>(
    initialProfile?.alert_divisions && initialProfile.alert_divisions.length > 0
      ? initialProfile.alert_divisions
      : ALL_DIVISIONS.map((d) => d.id)
  );
  const [alertSaving, setAlertSaving] = useState(false);
  const [alertMessage, setAlertMessage] = useState<string | null>(null);

  // Account deletion state
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState("");
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const handleConnectTelegram = async () => {
    setLinkLoading(true);
    setTelegramError(null);
    setTelegramSuccess(null);
    try {
      const res = await fetch("/api/telegram/link-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate Telegram link");
      }
      setTelegramTokenLink(data.deepLink);
      setTelegramSuccess("Connection link generated! Click the button or open Telegram to connect.");
    } catch (err: unknown) {
      setTelegramError(
        err instanceof Error ? err.message : "Failed to connect Telegram"
      );
    } finally {
      setLinkLoading(false);
    }
  };

  const handleDisconnectTelegram = async () => {
    if (!confirm("Are you sure you want to disconnect Telegram alerts?")) {
      return;
    }
    setUnlinkTelegramLoading(true);
    setTelegramError(null);
    setTelegramSuccess(null);
    try {
      const res = await fetch("/api/telegram/unlink", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to disconnect Telegram");
      }
      setTelegramLinked(false);
      setAlertsEnabled(false);
      setTelegramTokenLink(null);
      setTelegramSuccess("Telegram disconnected. Contest alerts have been disabled.");
    } catch (err: unknown) {
      setTelegramError(
        err instanceof Error ? err.message : "Failed to disconnect Telegram"
      );
    } finally {
      setUnlinkTelegramLoading(false);
    }
  };

  const handleToggleDivision = (divId: string) => {
    setAlertDivisions((prev) =>
      prev.includes(divId) ? prev.filter((d) => d !== divId) : [...prev, divId]
    );
  };

  const handleSelectAllDivisions = () => {
    setAlertDivisions(ALL_DIVISIONS.map((d) => d.id));
  };

  const handleClearDivisions = () => {
    setAlertDivisions([]);
  };

  const handleSaveAlertPreferences = async (e: React.FormEvent) => {
    e.preventDefault();
    setAlertSaving(true);
    setAlertMessage(null);
    try {
      const res = await fetch("/api/account/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          alerts_enabled: alertsEnabled,
          alert_hour: alertHour,
          alert_one_hour_before: alertOneHourBefore,
          alert_divisions: alertDivisions,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save alert preferences");
      }
      setAlertMessage("Alert preferences saved successfully.");
    } catch (err: unknown) {
      setAlertMessage(
        err instanceof Error ? err.message : "Failed to save alert preferences"
      );
    } finally {
      setAlertSaving(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileSaving(true);
    setProfileMessage(null);
    try {
      const res = await fetch("/api/account/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          display_name: displayName.trim() || undefined,
          timezone,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save profile");
      }
      setProfileMessage("Profile updated successfully.");
    } catch (err: unknown) {
      setProfileMessage(
        err instanceof Error ? err.message : "Failed to save profile"
      );
    } finally {
      setProfileSaving(false);
    }
  };

  const handleRequestChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    const handle = cfHandleInput.trim();
    if (!handle) return;
    setChallengeLoading(true);
    setHandleError(null);
    setHandleSuccess(null);
    try {
      const res = await fetch("/api/handle/challenge", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ handle }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to generate challenge code");
      }
      setChallengeCode(data.code);
      setChallengeExpiry(data.expires_at);
      setHandleSuccess(
        `Code generated! Put the code below in your Codeforces profile, then press Verify.`
      );
    } catch (err: unknown) {
      setHandleError(
        err instanceof Error ? err.message : "Failed to generate code"
      );
    } finally {
      setChallengeLoading(false);
    }
  };

  const handleVerify = async () => {
    setVerifyLoading(true);
    setHandleError(null);
    setHandleSuccess(null);
    try {
      const res = await fetch("/api/handle/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Verification failed");
      }
      setLinkedHandle({
        handle: data.handle,
        display_handle: data.display_handle,
        verified_at: new Date().toISOString(),
      });
      setChallengeCode(null);
      setChallengeExpiry(null);
      setHandleSuccess(
        `Success! Handle "${data.display_handle || data.handle}" is now verified and linked to your account.`
      );
    } catch (err: unknown) {
      setHandleError(
        err instanceof Error ? err.message : "Failed to verify handle"
      );
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleUnlink = async () => {
    if (!confirm("Are you sure you want to unlink your Codeforces handle?")) {
      return;
    }
    setUnlinkLoading(true);
    setHandleError(null);
    setHandleSuccess(null);
    try {
      const res = await fetch("/api/handle/unlink", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to unlink handle");
      }
      setLinkedHandle(null);
      setHandleSuccess("Handle unlinked successfully.");
    } catch (err: unknown) {
      setHandleError(
        err instanceof Error ? err.message : "Failed to unlink handle"
      );
    } finally {
      setUnlinkLoading(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteLoading(true);
    setDeleteError(null);
    try {
      const res = await fetch("/api/account/delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: deleteConfirmInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to delete account");
      }
      router.push(data.redirect || "/goodbye");
    } catch (err: unknown) {
      setDeleteError(
        err instanceof Error ? err.message : "Failed to delete account"
      );
      setDeleteLoading(false);
    }
  };

  const expectedConfirmText = linkedHandle?.handle || "DELETE";

  return (
    <div className="flex-1 flex flex-col min-h-screen bg-[var(--background)]">
      {/* Navbar */}
      <header className="w-full bg-[var(--surface)] border-b border-[var(--border)] py-4 px-6 shadow-sm">
        <div className="max-w-4xl mx-auto flex items-center justify-between">
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="text-xl font-bold tracking-tight text-[var(--accent)] hover:opacity-90"
            >
              CpLore
            </a>
            <span className="text-[var(--muted)]">/</span>
            <span className="font-semibold text-[var(--text)]">Settings</span>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/"
              className="text-xs font-semibold px-2.5 py-1 rounded bg-[var(--background)] border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] transition-colors"
            >
              Analyzer
            </a>
            <ThemeToggle />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto w-full p-6 space-y-8 flex-1">
        <div>
          <h1 className="text-2xl font-extrabold text-[var(--text)] tracking-tight">
            Account Settings
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Manage your Codeforces handle verification, preferences, and data.
          </p>
        </div>

        {/* 1. Account Info & Profile */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-6 shadow-sm space-y-5">
          <h2 className="text-base font-bold text-[var(--text)] border-b border-[var(--border)] pb-3">
            Profile & Preferences
          </h2>
          <div className="text-xs text-[var(--muted)]">
            Signed in as <strong className="text-[var(--text)]">{user.email}</strong>
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4 max-w-md">
            <div>
              <label className="block text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1">
                Display Name
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={80}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[var(--muted)] uppercase tracking-wider mb-1">
                Timezone
              </label>
              <select
                value={timezone}
                onChange={(e) => setTimezone(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
              >
                {COMMON_TIMEZONES.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
              <span className="text-[11px] text-[var(--muted)] mt-1 block">
                Used for streak calculation, today's contest strip, and digest schedules.
              </span>
            </div>

            {profileMessage && (
              <p
                className={`text-xs ${
                  profileMessage.includes("success")
                    ? "text-[var(--status-green)]"
                    : "text-[var(--status-red)]"
                }`}
              >
                {profileMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={profileSaving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors cursor-pointer"
            >
              {profileSaving ? "Saving..." : "Save Preferences"}
            </button>
          </form>
        </section>

        {/* 2. Codeforces Handle Verification */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <h2 className="text-base font-bold text-[var(--text)]">
              Codeforces Handle Verification
            </h2>
            {linkedHandle && (
              <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-[var(--status-green)] text-white">
                Verified
              </span>
            )}
          </div>

          {linkedHandle ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg bg-[var(--background)] border border-[var(--border)]">
                <div>
                  <span className="text-xs text-[var(--muted)] block">Linked Handle</span>
                  <a
                    href={`/cf/${encodeURIComponent(linkedHandle.handle)}`}
                    className="text-lg font-bold text-[var(--accent)] hover:underline"
                  >
                    {linkedHandle.display_handle || linkedHandle.handle}
                  </a>
                  <span className="text-[11px] text-[var(--muted)] block mt-0.5">
                    Verified at {new Date(linkedHandle.verified_at).toLocaleDateString()}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleUnlink}
                  disabled={unlinkLoading}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[var(--border)] text-[var(--status-red)] hover:border-[var(--status-red)] transition-colors cursor-pointer"
                >
                  {unlinkLoading ? "Unlinking..." : "Unlink Handle"}
                </button>
              </div>
              <p className="text-xs text-[var(--muted)]">
                Your linked handle will be highlighted as <strong className="text-[var(--text)]">Me</strong> on contest and problem analysis pages.
              </p>
            </div>
          ) : (
            <div className="space-y-4 max-w-lg">
              <p className="text-xs text-[var(--muted)] leading-relaxed">
                Prove ownership of your Codeforces handle by generating a temporary challenge code and placing it in your Codeforces profile.
              </p>

              <form onSubmit={handleRequestChallenge} className="space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Enter Codeforces handle (e.g. tourist)"
                    value={cfHandleInput}
                    onChange={(e) => setCfHandleInput(e.target.value)}
                    className="flex-1 px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={challengeLoading || !cfHandleInput.trim()}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors cursor-pointer"
                  >
                    {challengeLoading ? "Generating..." : "Get Code"}
                  </button>
                </div>
              </form>

              {challengeCode && (
                <div className="p-4 rounded-lg bg-[var(--background)] border border-[var(--accent)] space-y-3 animate-fade-in">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                      Verification Code
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(challengeCode);
                        alert("Code copied to clipboard!");
                      }}
                      className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                    >
                      Copy Code
                    </button>
                  </div>
                  <div className="font-mono text-xl font-extrabold text-[var(--accent)] tracking-wider">
                    {challengeCode}
                  </div>
                  <ol className="text-xs text-[var(--muted)] space-y-1 list-decimal list-inside leading-relaxed">
                    <li>Go to Codeforces &rarr; Settings &rarr; Social.</li>
                    <li>
                      Paste the code above into your <strong>First name</strong>,{" "}
                      <strong>Last name</strong>, or <strong>Organization</strong>.
                    </li>
                    <li>Save changes on Codeforces.</li>
                    <li>Click <strong>Verify Handle Now</strong> below.</li>
                  </ol>

                  <button
                    type="button"
                    onClick={handleVerify}
                    disabled={verifyLoading}
                    className="w-full mt-2 px-4 py-2 text-xs font-bold rounded-lg bg-[var(--status-green)] hover:opacity-90 text-white transition-opacity cursor-pointer shadow-xs"
                  >
                    {verifyLoading ? "Checking Codeforces..." : "Verify Handle Now"}
                  </button>
                </div>
              )}

              {handleError && (
                <p className="text-xs text-[var(--status-red)]">{handleError}</p>
              )}
              {handleSuccess && (
                <p className="text-xs text-[var(--status-green)]">{handleSuccess}</p>
              )}
            </div>
          )}
        </section>

        {/* 3. Telegram Contest Alerts */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-6 shadow-sm space-y-6">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
            <div>
              <h2 className="text-base font-bold text-[var(--text)]">
                Telegram Contest Alerts
              </h2>
              <p className="text-xs text-[var(--muted)] mt-0.5">
                Receive morning digests and ~1-hour reminders before upcoming rounds.
              </p>
            </div>
            {telegramLinked ? (
              <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-[var(--status-green)] text-white">
                Connected
              </span>
            ) : (
              <span className="text-xs px-2.5 py-0.5 rounded-full font-bold bg-[var(--muted)]/20 text-[var(--muted)]">
                Not Connected
              </span>
            )}
          </div>

          {/* Connection Status & Deep Link */}
          <div className="space-y-4">
            {telegramLinked ? (
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-lg bg-[var(--background)] border border-[var(--border)]">
                <div>
                  <span className="text-xs font-semibold text-[var(--status-green)] block">
                    ✓ Telegram Account Connected
                  </span>
                  <p className="text-xs text-[var(--muted)] mt-0.5">
                    Your Telegram account is active and will receive scheduled alerts according to your settings below.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleDisconnectTelegram}
                  disabled={unlinkTelegramLoading}
                  className="px-3 py-1.5 text-xs font-semibold rounded-lg border border-[var(--border)] text-[var(--status-red)] hover:border-[var(--status-red)] transition-colors cursor-pointer"
                >
                  {unlinkTelegramLoading ? "Disconnecting..." : "Disconnect Telegram"}
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[var(--muted)] leading-relaxed">
                  Connect your Telegram account using a secure, single-use deep link. No phone number or password required.
                </p>

                {!telegramTokenLink ? (
                  <button
                    type="button"
                    onClick={handleConnectTelegram}
                    disabled={linkLoading}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors cursor-pointer"
                  >
                    {linkLoading ? "Generating Link..." : "Connect Telegram"}
                  </button>
                ) : (
                  <div className="p-4 rounded-lg bg-[var(--background)] border border-[var(--accent)] space-y-3 animate-fade-in">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                        Telegram Connection Link
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(telegramTokenLink);
                          alert("Link copied to clipboard!");
                        }}
                        className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                      >
                        Copy Link
                      </button>
                    </div>

                    <a
                      href={telegramTokenLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-block px-4 py-2 text-xs font-bold rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors cursor-pointer shadow-xs"
                    >
                      Open in Telegram ↗
                    </a>

                    <div className="text-xs text-[var(--muted)] space-y-1">
                      <p>
                        Click the button above or copy the link into your browser. In Telegram, press <strong>Start</strong> to complete connection.
                      </p>
                      <p className="text-[11px] text-[var(--muted)]">
                        Valid for 15 minutes. Once linked, return to this page to refresh status.
                      </p>
                    </div>
                  </div>
                )}

                {telegramError && (
                  <p className="text-xs text-[var(--status-red)]">{telegramError}</p>
                )}
                {telegramSuccess && (
                  <p className="text-xs text-[var(--status-green)]">{telegramSuccess}</p>
                )}
              </div>
            )}
          </div>

          {/* Alert Preferences Form */}
          <form onSubmit={handleSaveAlertPreferences} className="space-y-5 pt-4 border-t border-[var(--border)]">
            <h3 className="text-sm font-bold text-[var(--text)]">
              Notification Preferences
            </h3>

            {/* Enable alerts toggle */}
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="alertsEnabled"
                checked={alertsEnabled}
                onChange={(e) => setAlertsEnabled(e.target.checked)}
                className="w-4 h-4 rounded border-[var(--border)] text-[var(--accent)] focus:ring-[var(--accent)] cursor-pointer"
              />
              <label htmlFor="alertsEnabled" className="text-xs font-semibold text-[var(--text)] cursor-pointer">
                Enable Contest Notifications
              </label>
            </div>

            {/* Morning Digest Hour */}
            <div className="max-w-xs space-y-1">
              <label className="block text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                Morning Digest Time
              </label>
              <select
                value={alertHour}
                onChange={(e) => setAlertHour(parseInt(e.target.value, 10))}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--text)] focus:border-[var(--accent)] focus:outline-none"
              >
                {Array.from({ length: 24 }).map((_, h) => {
                  const ampm = h >= 12 ? "PM" : "AM";
                  const displayH = h % 12 === 0 ? 12 : h % 12;
                  const label = `${displayH.toString().padStart(2, "0")}:00 ${ampm} (${h}:00)`;
                  return (
                    <option key={h} value={h}>
                      {label}
                    </option>
                  );
                })}
              </select>
              <span className="text-[11px] text-[var(--muted)] block">
                Local time in your timezone ({timezone}). Sent if rounds are scheduled today.
              </span>
            </div>

            {/* 1-Hour Reminder */}
            <div className="flex items-center gap-3">
              <input
                type="checkbox"
                id="alertOneHourBefore"
                checked={alertOneHourBefore}
                onChange={(e) => setAlertOneHourBefore(e.target.checked)}
                className="w-4 h-4 rounded border-[var(--border)] text-[var(--accent)] focus:ring-[var(--accent)] cursor-pointer"
              />
              <label htmlFor="alertOneHourBefore" className="text-xs font-semibold text-[var(--text)] cursor-pointer">
                Send ~1-Hour Reminder before contest starts
              </label>
            </div>

            {/* Division Filter */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-[var(--muted)] uppercase tracking-wider">
                  Divisions to Alert
                </label>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleSelectAllDivisions}
                    className="text-xs text-[var(--accent)] hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <span className="text-xs text-[var(--muted)]">|</span>
                  <button
                    type="button"
                    onClick={handleClearDivisions}
                    className="text-xs text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                  >
                    Clear
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {ALL_DIVISIONS.map((div) => {
                  const isSelected = alertDivisions.includes(div.id);
                  return (
                    <button
                      key={div.id}
                      type="button"
                      onClick={() => handleToggleDivision(div.id)}
                      className={`px-3 py-1 text-xs rounded-full border transition-colors cursor-pointer font-medium ${
                        isSelected
                          ? "bg-[var(--accent)] text-white border-[var(--accent)]"
                          : "bg-[var(--background)] text-[var(--muted)] border-[var(--border)] hover:border-[var(--muted)]"
                      }`}
                    >
                      {div.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {alertMessage && (
              <p
                className={`text-xs ${
                  alertMessage.includes("success")
                    ? "text-[var(--status-green)]"
                    : "text-[var(--status-red)]"
                }`}
              >
                {alertMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={alertSaving}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white transition-colors cursor-pointer"
            >
              {alertSaving ? "Saving..." : "Save Alert Settings"}
            </button>
          </form>
        </section>

        {/* 4. Data Export */}
        <section className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-[var(--text)] border-b border-[var(--border)] pb-3">
            Data Export
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Download a complete JSON export of all your data stored on CpLore, including your profile, linked handles, problem notes, filter presets, and performance history.
          </p>
          <a
            href="/api/account/export"
            download
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--background)] border border-[var(--border)] hover:border-[var(--accent)] text-[var(--text)] transition-colors shadow-xs"
          >
            <span>📥 Download Account Data (JSON)</span>
          </a>
        </section>

        {/* 5. Danger Zone */}
        <section className="border border-[var(--status-red)]/40 rounded-xl p-6 bg-red-500/5 space-y-4">
          <h2 className="text-base font-bold text-[var(--status-red)] border-b border-[var(--status-red)]/20 pb-3">
            Danger Zone
          </h2>
          <p className="text-xs text-[var(--muted)] leading-relaxed">
            Permanently delete your account and all associated personal data (notes, presets, linked handles). Public Codeforces contest data remains visible to guests.
          </p>
          <button
            type="button"
            onClick={() => {
              setShowDeleteModal(true);
              setDeleteConfirmInput("");
              setDeleteError(null);
            }}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-[var(--status-red)] hover:opacity-90 text-white transition-opacity cursor-pointer"
          >
            Delete Account
          </button>
        </section>
      </main>

      {/* Account Deletion Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="bg-[var(--surface)] border border-[var(--border)] rounded-xl p-6 max-w-md w-full shadow-2xl space-y-4 animate-scale-in">
            <h3 className="text-lg font-bold text-[var(--status-red)]">
              Confirm Account Deletion
            </h3>
            <p className="text-xs text-[var(--muted)] leading-relaxed">
              This action is <strong className="text-[var(--text)]">irreversible</strong>. All your notes, presets, and linked account data will be permanently wiped from the database.
            </p>
            <p className="text-xs text-[var(--text)]">
              To proceed, please type{" "}
              <strong className="font-mono text-[var(--accent)] select-all">
                {expectedConfirmText}
              </strong>{" "}
              below:
            </p>

            <form onSubmit={handleDeleteAccount} className="space-y-4">
              <input
                type="text"
                value={deleteConfirmInput}
                onChange={(e) => setDeleteConfirmInput(e.target.value)}
                placeholder={expectedConfirmText}
                className="w-full px-3 py-2 text-sm rounded-lg border border-[var(--border)] bg-[var(--background)] text-[var(--text)] focus:border-[var(--status-red)] focus:outline-none"
                autoFocus
              />

              {deleteError && (
                <p className="text-xs text-[var(--status-red)]">{deleteError}</p>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(false)}
                  className="px-3 py-1.5 text-xs rounded-lg border border-[var(--border)] text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    deleteLoading ||
                    deleteConfirmInput.trim().toLowerCase() !==
                      expectedConfirmText.toLowerCase()
                  }
                  className="px-4 py-1.5 text-xs font-bold rounded-lg bg-[var(--status-red)] hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed text-white cursor-pointer shadow-xs"
                >
                  {deleteLoading ? "Deleting..." : "Permanently Delete"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
