import React, { useState } from "react";
import { Link } from "react-router-dom";
import { MailCheck } from "lucide-react";
import { supabase } from "../../lib/supabase";

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/reset-password`,
    });

    setSubmitting(false);
    if (resetError) {
      setError(resetError.message);
      return;
    }
    setSent(true);
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-50 px-4 py-12">
      <div className="card w-full max-w-md p-6 sm:p-8">
        {sent ? (
          <div className="text-center">
            <MailCheck className="mx-auto mb-4 h-12 w-12 text-purdue-gold-accent" />
            <h1 className="text-xl font-bold text-purdue-black">Password Reset Sent</h1>
            <p className="mt-2 text-sm text-neutral-600">
              If an account exists for <span className="font-semibold">{email}</span>, you will
              receive a password recovery link shortly.
            </p>
            <Link to="/login" className="btn-primary mt-6 w-full">
              Back to Sign In
            </Link>
          </div>
        ) : (
          <>
            <h1 className="text-xl font-bold text-purdue-black">Recover Password</h1>
            <p className="mt-1 text-sm text-neutral-600">
              Enter your account email and we'll send you a reset link.
            </p>

            {error && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="label-text" htmlFor="resetEmail">
                  Email Address
                </label>
                <input
                  id="resetEmail"
                  type="email"
                  required
                  className="input-field"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@purdue.edu"
                />
              </div>
              <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
                {submitting ? "Sending link…" : "Send Reset Link"}
              </button>
            </form>

            <p className="mt-5 text-center text-sm text-neutral-600">
              <Link to="/login" className="font-semibold text-purdue-black hover:underline">
                Back to Sign In
              </Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
