import React, { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { auth } from "../config/firebase/firebase";
import Navbar from "../components/misc/Navbar";
import Footer from "../components/misc/Footer";

export default function ProfileSettings() {
  const navigate = useNavigate();
  const { isAuthenticated, role: authRole } = useSelector((state) => state.auth);
  const [profile, setProfile] = useState({ displayName: "", phone: "", defaultShippingAddress: "" });
  const [role, setRole] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!isAuthenticated) {
      navigate("/login");
      return;
    }
    if (!auth.currentUser) {
      setLoading(false);
      setMessage("Authentication is still loading. Please try again.");
      return;
    }
    let active = true;
    const load = async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) throw new Error("Authentication is required");
        const response = await fetch(`${import.meta.env.VITE_URL}/profile/me`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Could not load profile");
        if (active) {
          setProfile({
            displayName: result.data.profile.displayName || "",
            phone: result.data.profile.phone || "",
            defaultShippingAddress: result.data.profile.defaultShippingAddress || "",
            email: result.data.profile.email || ""
          });
          setRole(result.data.role);
        }
      } catch (error) {
        if (active) setMessage(error.message);
      } finally {
        if (active) setLoading(false);
      }
    };
    load();
    return () => { active = false; };
  }, [isAuthenticated, navigate]);

  const save = async (event) => {
    event.preventDefault();
    try {
      setSaving(true);
      setMessage("");
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error("Authentication is required");
      const response = await fetch(`${import.meta.env.VITE_URL}/profile/me`, {
        method: "PATCH",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          displayName: profile.displayName,
          phone: profile.phone,
          defaultShippingAddress: profile.defaultShippingAddress
        })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Could not save profile");
      setProfile(result.data.profile);
      setMessage("Profile updated successfully.");
    } catch (error) {
      setMessage(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-gradient-to-br from-gray-50 to-white dark:from-gray-900 dark:to-gray-800 px-4 py-24">
        <section className="max-w-2xl mx-auto bg-white dark:bg-gray-800 p-8 rounded-3xl shadow-xl">
          <h1 className="text-3xl font-extrabold text-emerald-600 mb-2" style={{ fontFamily: "'Lemon Milk', sans-serif" }}>Profile Settings</h1>
          <p className="text-gray-500 mb-6 capitalize">{role} profile</p>
          {loading ? <p>Loading profile…</p> : (
            <form onSubmit={save} className="space-y-5">
              <label className="block text-gray-700 dark:text-gray-300">Email (managed by your sign-in provider)
                <input value={profile.email || ""} readOnly className="mt-2 w-full p-3 border rounded-xl bg-gray-100 dark:bg-gray-700" />
              </label>
              <label className="block text-gray-700 dark:text-gray-300">Display name
                <input maxLength={80} readOnly={authRole === "admin"} value={profile.displayName || ""} onChange={(event) => setProfile({ ...profile, displayName: event.target.value })} className="mt-2 w-full p-3 border rounded-xl dark:bg-gray-700 read-only:bg-gray-100" />
              </label>
              <label className="block text-gray-700 dark:text-gray-300">Phone
                <input maxLength={30} readOnly={authRole === "admin"} value={profile.phone || ""} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} className="mt-2 w-full p-3 border rounded-xl dark:bg-gray-700 read-only:bg-gray-100" />
              </label>
              <label className="block text-gray-700 dark:text-gray-300">Default shipping address
                <textarea maxLength={500} rows={3} readOnly={authRole === "admin"} value={profile.defaultShippingAddress || ""} onChange={(event) => setProfile({ ...profile, defaultShippingAddress: event.target.value })} className="mt-2 w-full p-3 border rounded-xl dark:bg-gray-700 read-only:bg-gray-100" />
              </label>
              {message && <p role="status" className={message.includes("successfully") ? "text-green-600" : "text-red-600"}>{message}</p>}
              {authRole !== "admin" && <button disabled={saving} className="px-6 py-3 bg-emerald-600 text-white rounded-xl font-semibold disabled:opacity-50">{saving ? "Saving…" : "Save profile"}</button>}
            </form>
          )}
        </section>
      </main>
      <Footer />
    </>
  );
}
