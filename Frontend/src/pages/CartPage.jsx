import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { auth } from "../config/firebase/firebase";
import Navbar from "../components/misc/Navbar";
import Footer from "../components/misc/Footer";

export default function CartPage() {
  const navigate = useNavigate();
  const { isAuthenticated, role } = useSelector((state) => state.auth);
  const [cart, setCart] = useState(null);
  const [address, setAddress] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("stripe");
  const [loading, setLoading] = useState(true);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState("");
  const idempotencyKey = useRef(window.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`);

  const loadCart = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      setLoading(true);
      setError("");
      const token = await auth.currentUser.getIdToken();
      const [cartResponse, profileResponse] = await Promise.all([
        fetch(`${import.meta.env.VITE_URL}/cart`, { headers: { Authorization: `Bearer ${token}` } }),
        fetch(`${import.meta.env.VITE_URL}/profile/me`, { headers: { Authorization: `Bearer ${token}` } })
      ]);
      const [cartResult, profileResult] = await Promise.all([
        cartResponse.json(),
        profileResponse.json()
      ]);
      if (!cartResponse.ok) throw new Error(cartResult.message || "Could not load cart");
      if (!profileResponse.ok) throw new Error(profileResult.message || "Could not load your saved address");
      setCart(cartResult.data);
      setAddress((current) => current || profileResult.data?.profile?.defaultShippingAddress || "");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isAuthenticated) navigate("/login");
    else if (role !== "buyer") navigate("/");
    else loadCart();
  }, [isAuthenticated, role, navigate, loadCart]);

  const items = cart?.items || [];
  const total = items.reduce((sum, item) => {
    const product = item.productId;
    return product ? sum + Number(product.price) * item.quantity : sum;
  }, 0);

  const updateQuantity = async (productId, quantity) => {
    const token = await auth.currentUser.getIdToken();
    const response = await fetch(`${import.meta.env.VITE_URL}/cart/items/${productId}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ quantity })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Could not update quantity");
    setCart(result.data);
  };

  const removeItem = async (productId) => {
    const token = await auth.currentUser.getIdToken();
    const response = await fetch(`${import.meta.env.VITE_URL}/cart/items/${productId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` }
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Could not remove item");
    setCart(result.data);
  };

  const checkout = async (event) => {
    event.preventDefault();
    if (!address.trim()) {
      setError("Enter a delivery address before checkout.");
      return;
    }
    try {
      setProcessing(true);
      setError("");
      const token = await auth.currentUser.getIdToken();
      const response = await fetch(`${import.meta.env.VITE_URL}/cart/checkout`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          "Idempotency-Key": idempotencyKey.current
        },
        body: JSON.stringify({ address, paymentMethod })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Checkout could not be created");
      if (paymentMethod === "stripe") {
        if (result.data?.url) {
          window.location.assign(result.data.url);
          return;
        }
        throw new Error("Secure payment session was not returned");
      } else {
        window.alert("Order placed successfully with Cash on Delivery!");
        navigate("/buyer");
      }
    } catch (requestError) {
      setError(requestError.message);
      setProcessing(false);
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-gradient-to-br from-gray-50 to-white dark:from-gray-900 dark:to-gray-800 px-4 py-24">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-4xl font-extrabold text-emerald-600 mb-8" style={{ fontFamily: "'Lemon Milk', sans-serif" }}>Your Cart</h1>
          {error && <p role="alert" className="mb-5 text-red-600">{error}</p>}
          {loading ? <p className="text-gray-500">Loading cart…</p> : items.length === 0 ? (
            <div className="bg-white dark:bg-gray-800 rounded-2xl p-10 text-center shadow-lg">
              <p className="text-gray-600 dark:text-gray-300 mb-5">Your cart is empty.</p>
              <button onClick={() => navigate("/products")} className="px-6 py-3 bg-emerald-600 text-white rounded-xl">Browse products</button>
            </div>
          ) : (
            <div className="grid lg:grid-cols-[1fr_380px] gap-8">
              <section className="space-y-4">
                {items.map((item) => {
                  const product = item.productId;
                  if (!product) return null;
                  return (
                    <article key={product._id} className="flex gap-4 bg-white dark:bg-gray-800 p-5 rounded-2xl shadow-lg">
                      <img src={product.image} alt="" className="w-24 h-24 rounded-xl object-cover" />
                      <div className="flex-1">
                        <button onClick={() => navigate(`/product/${product._id}`)} className="text-left text-lg font-bold text-gray-900 dark:text-white">{product.title}</button>
                        <p className="text-emerald-600 font-semibold">PKR {Number(product.price).toLocaleString()}</p>
                        <p className="text-sm text-gray-500">Available: {product.availableStock}</p>
                        <div className="flex items-center gap-3 mt-2">
                          <button aria-label="Decrease quantity" disabled={item.quantity <= 1} onClick={() => updateQuantity(product._id, item.quantity - 1).catch((error) => setError(error.message))} className="px-3 py-1 rounded bg-gray-100 dark:bg-gray-700 disabled:opacity-40">−</button>
                          <span>{item.quantity}</span>
                          <button aria-label="Increase quantity" disabled={item.quantity >= product.availableStock} onClick={() => updateQuantity(product._id, item.quantity + 1).catch((error) => setError(error.message))} className="px-3 py-1 rounded bg-gray-100 dark:bg-gray-700 disabled:opacity-40">+</button>
                          <button onClick={() => removeItem(product._id).catch((error) => setError(error.message))} className="ml-auto text-sm text-red-600">Remove</button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </section>
              <form onSubmit={checkout} className="h-fit bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-lg space-y-5">
                <h2 className="text-xl font-bold text-gray-900 dark:text-white">Checkout</h2>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">
                  Delivery address
                  <textarea value={address} onChange={(event) => setAddress(event.target.value)} maxLength={500} required rows={3} className="mt-2 w-full p-3 border rounded-xl dark:bg-gray-700 dark:text-white" />
                </label>
                <fieldset className="space-y-2">
                  <legend className="font-medium text-gray-700 dark:text-gray-300">Payment method</legend>
                  <label className="flex gap-2 text-gray-700 dark:text-gray-300"><input type="radio" value="stripe" checked={paymentMethod === "stripe"} onChange={(event) => setPaymentMethod(event.target.value)} /> Secure card payment</label>
                  <label className="flex gap-2 text-gray-700 dark:text-gray-300"><input type="radio" value="cod" checked={paymentMethod === "cod"} onChange={(event) => setPaymentMethod(event.target.value)} /> Cash on delivery</label>
                </fieldset>
                <div className="flex justify-between border-t pt-4 text-lg font-bold text-gray-900 dark:text-white"><span>Total</span><span>PKR {total.toLocaleString()}</span></div>
                <p className="text-xs text-gray-500">Final prices and stock are verified securely by NeedCart at checkout.</p>
                <button disabled={processing} className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-semibold disabled:opacity-50">{processing ? "Preparing checkout…" : "Continue to checkout"}</button>
              </form>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
