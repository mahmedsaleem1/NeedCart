import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { auth } from "../config/firebase/firebase";
import Navbar from "../components/misc/Navbar";
import Footer from "../components/misc/Footer";

export default function MyOffers() {
  const navigate = useNavigate();
  const { isAuthenticated, role } = useSelector((state) => state.auth);
  const [offers, setOffers] = useState([]);
  const [drafts, setDrafts] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadOffers = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      setLoading(true);
      setError("");
      const token = await auth.currentUser.getIdToken();
      const response = await fetch(`${import.meta.env.VITE_URL}/offer/mine`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Could not load your offers");
      const nextOffers = result.data?.offers || [];
      setOffers(nextOffers);
      setDrafts(Object.fromEntries(nextOffers.map((offer) => [offer._id, offer.amount])));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) navigate("/login");
    else if (role !== "seller") navigate("/");
    else loadOffers();
  }, [isAuthenticated, role, navigate, loadOffers]);

  const updateOffer = async (offer) => {
    const token = await auth.currentUser.getIdToken();
    const response = await fetch(`${import.meta.env.VITE_URL}/offer/${offer._id}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ amount: Number(drafts[offer._id]) })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Could not update offer");
    await loadOffers();
  };

  const withdrawOffer = async (offer) => {
    if (!window.confirm("Withdraw this pending offer?")) return;
    try {
      const token = await auth.currentUser.getIdToken();
      const response = await fetch(`${import.meta.env.VITE_URL}/offer/${offer._id}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` }
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Could not withdraw offer");
      await loadOffers();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-gradient-to-br from-gray-50 to-white dark:from-gray-900 dark:to-gray-800 px-4 py-24">
        <div className="max-w-5xl mx-auto">
          <h1 className="text-4xl font-extrabold text-emerald-600 mb-2" style={{ fontFamily: "'Lemon Milk', sans-serif" }}>My Offers</h1>
          <p className="text-gray-600 dark:text-gray-300 mb-8">Track offers you have sent to buyers.</p>
          {error && <p role="alert" className="text-red-600 mb-4">{error}</p>}
          {loading ? <p className="text-gray-500">Loading offers…</p> : offers.length === 0 ? (
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-8 shadow-lg text-center">
              <p className="text-gray-600 dark:text-gray-300 mb-4">You have not sent any offers yet.</p>
              <button onClick={() => navigate("/posts")} className="px-5 py-3 bg-emerald-600 text-white rounded-xl">Browse buyer posts</button>
            </div>
          ) : (
            <div className="space-y-4">
              {offers.map((offer) => (
                <article key={offer._id} className="bg-white dark:bg-gray-800 rounded-2xl p-6 shadow-lg border border-gray-100 dark:border-gray-700">
                  <div className="flex flex-wrap justify-between gap-3 mb-3">
                    <div>
                      <h2 className="text-xl font-bold text-gray-900 dark:text-white">{offer.postId?.title || "Post unavailable"}</h2>
                      <p className="text-sm text-gray-500">{offer.postId?.description}</p>
                    </div>
                    <span className="h-fit px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 capitalize">{offer.status}</span>
                  </div>
                  <p className="text-gray-600 dark:text-gray-300 mb-4">Buyer budget: PKR {offer.postId?.budget?.toLocaleString() || "—"}</p>
                  {offer.status === "pending" && offer.postId?.status === "open" ? (
                    <div className="flex flex-wrap gap-3">
                      <input aria-label="Offer amount" type="number" min="0.01" step="0.01" value={drafts[offer._id] ?? ""} onChange={(event) => setDrafts((value) => ({ ...value, [offer._id]: event.target.value }))} className="px-4 py-2 rounded-lg border dark:bg-gray-700 dark:text-white" />
                      <button onClick={() => updateOffer(offer).catch((requestError) => setError(requestError.message))} className="px-4 py-2 bg-emerald-600 text-white rounded-lg">Save amount</button>
                      <button onClick={() => withdrawOffer(offer)} className="px-4 py-2 border border-red-500 text-red-600 rounded-lg">Withdraw</button>
                    </div>
                  ) : <p className="font-semibold text-emerald-600">Offer amount: PKR {offer.amount?.toLocaleString()}</p>}
                </article>
              ))}
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
