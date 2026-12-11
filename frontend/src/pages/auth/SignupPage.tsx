import React, { useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "../../lib/supabase";
import type { TShirtSize } from "../../types/api";

const TSHIRT_SIZES: TShirtSize[] = ["XS", "S", "M", "L", "XL", "XXL"];

export function SignupPage() {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [tshirtSize, setTshirtSize] = useState<TShirtSize>("M");
  const [usatNumber, setUsatNumber] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [created, setCreated] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    const { error: signUpError } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: {
        emailRedirectTo: `${window.location.origin}/login`,
        data: {
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          tshirt_size: tshirtSize,
          usat_number: usatNumber.trim() || null,
        },
      },
    });

    setSubmitting(false);
    if (signUpError) {
      setError(signUpError.message);
      return;
    }
    setCreated(true);
  };

  if (created) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-neutral-50 px-4 py-12">
        <div className="card w-full max-w-md p-8 text-center">
          <CheckCircle2 className="mx-auto mb-4 h-12 w-12 text-emerald-600" />
          <h1 className="text-xl font-bold text-purdue-black">Check Your Email</h1>
          <p className="mt-2 text-sm text-neutral-600">
            We sent a verification link to <span className="font-semibold">{email}</span>. Click
            the link to confirm your account, then sign in to submit your annual dues proof.
          </p>
          <Link to="/login" className="btn-primary mt-6 w-full">
            Return to Sign In
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-neutral-50 px-4 py-12">
      <div className="w-full max-w-lg">
        <div className="mb-8 text-center">
          <img
            src="/purdue-tri-logo.png"
            alt="Purdue Triathlon Club"
            className="mx-auto mb-4 h-16 w-16 rounded-xl object-cover shadow-sm"
          />
          <h1 className="text-2xl font-bold tracking-tight text-purdue-black">
            Create Member Account
          </h1>
          <p className="mt-1 text-sm text-neutral-600">
            You can upload your annual dues payment screenshot anytime from your dashboard after
            signing in.
          </p>
        </div>

        <div className="card p-6 sm:p-8">
          {error && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label-text" htmlFor="firstName">
                  First Name
                </label>
                <input
                  id="firstName"
                  required
                  className="input-field"
                  value={firstName}
                  onChange={(e) => setFirstName(e.target.value)}
                />
              </div>
              <div>
                <label className="label-text" htmlFor="lastName">
                  Last Name
                </label>
                <input
                  id="lastName"
                  required
                  className="input-field"
                  value={lastName}
                  onChange={(e) => setLastName(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="label-text" htmlFor="signupEmail">
                Email Address
              </label>
              <input
                id="signupEmail"
                type="email"
                required
                className="input-field"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@purdue.edu or personal email"
              />
            </div>

            <div>
              <label className="label-text" htmlFor="signupPassword">
                Password
              </label>
              <input
                id="signupPassword"
                type="password"
                required
                minLength={6}
                className="input-field"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="label-text" htmlFor="tshirt">
                  T-Shirt Size
                </label>
                <select
                  id="tshirt"
                  className="input-field"
                  value={tshirtSize}
                  onChange={(e) => setTshirtSize(e.target.value as TShirtSize)}
                >
                  {TSHIRT_SIZES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label-text" htmlFor="usat">
                  USAT Number <span className="font-normal text-neutral-400">(Optional)</span>
                </label>
                <input
                  id="usat"
                  className="input-field"
                  value={usatNumber}
                  onChange={(e) => setUsatNumber(e.target.value)}
                  placeholder="e.g. 123456"
                />
              </div>
            </div>

            <button type="submit" disabled={submitting} className="btn-primary w-full py-2.5">
              {submitting ? "Creating account…" : "Create Account"}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-neutral-600">
            Already have an account?{" "}
            <Link to="/login" className="font-semibold text-purdue-black hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
