import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useSelector } from "react-redux";
import { auth } from "../config/firebase/firebase";
import Navbar from "../components/misc/Navbar";
import Footer from "../components/misc/Footer";

export default function SupportCenter() {
  const navigate = useNavigate();
  const { isAuthenticated, role } = useSelector((state) => state.auth);
  const [tickets, setTickets] = useState([]);
  const [cases, setCases] = useState([]);
  const [orders, setOrders] = useState([]);
  const [ticketForm, setTicketForm] = useState({ subject: "", category: "other", message: "", orderId: "" });
  const [caseForm, setCaseForm] = useState({ orderId: "", type: "return", reason: "", description: "" });
  const [replies, setReplies] = useState({});
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [loading, setLoading] = useState(true);

  const request = useCallback(async (path, options = {}) => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Authentication is required");
    const response = await fetch(`${import.meta.env.VITE_URL}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...options.headers
      }
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Request failed");
    return result.data;
  }, []);

  const load = useCallback(async () => {
    if (role === "admin") {
      navigate("/admin/support");
      return;
    }
    if (!auth.currentUser) {
      setLoading(false);
      setError("Authentication is still loading. Please try again.");
      return;
    }
    try {
      setLoading(true);
      setError("");
      const [ticketData, caseData, orderData] = await Promise.all([
        request("/support/tickets"),
        request("/support/cases"),
        request(role === "seller" ? "/order/seller-orders" : "/order/buyer-orders")
      ]);
      setTickets(ticketData.tickets || []);
      setCases(caseData.cases || []);
      setOrders(Array.isArray(orderData) ? orderData : orderData.orders || []);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [request, role]);

  useEffect(() => {
    if (!isAuthenticated) navigate("/login");
    else load();
  }, [isAuthenticated, navigate, load]);

  const submitTicket = async (event) => {
    event.preventDefault();
    try {
      setError("");
      setSuccess("");
      await request("/support/tickets", {
        method: "POST",
        body: JSON.stringify(ticketForm)
      });
      setTicketForm({ subject: "", category: "other", message: "", orderId: "" });
      setSuccess("Support ticket submitted successfully.");
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const submitCase = async (event) => {
    event.preventDefault();
    try {
      setError("");
      setSuccess("");
      await request(`/support/orders/${caseForm.orderId}/cases`, {
        method: "POST",
        body: JSON.stringify({
          type: caseForm.type,
          reason: caseForm.reason,
          description: caseForm.description
        })
      });
      setCaseForm({ orderId: "", type: role === "seller" ? "dispute" : "return", reason: "", description: "" });
      setSuccess("Order case submitted successfully.");
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const replyToTicket = async (ticketId) => {
    const message = (replies[ticketId] || "").trim();
    if (!message) return;
    try {
      await request(`/support/tickets/${ticketId}/messages`, {
        method: "POST",
        body: JSON.stringify({ message })
      });
      setReplies((current) => ({ ...current, [ticketId]: "" }));
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <>
      <Navbar />
      <main className="min-h-screen bg-gradient-to-br from-gray-50 to-white dark:from-gray-900 dark:to-gray-800 px-4 py-24">
        <div className="max-w-6xl mx-auto">
          <h1 className="text-4xl font-extrabold text-emerald-600 mb-2" style={{ fontFamily: "'Lemon Milk', sans-serif" }}>Help & Support</h1>
          <p className="text-gray-500 mb-8">Create a ticket, follow your cases, and reply to support.</p>
          {error && <p role="alert" className="text-red-600 mb-5">{error}</p>}
          {success && <p role="status" className="text-green-600 mb-5">{success}</p>}
          {loading ? <p>Loading support information…</p> : (
            <div className="grid lg:grid-cols-2 gap-8">
              <section className="space-y-8">
                <form onSubmit={submitTicket} className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-lg space-y-4">
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white">Open a support ticket</h2>
                  <input required maxLength={120} placeholder="Subject" value={ticketForm.subject} onChange={(event) => setTicketForm({ ...ticketForm, subject: event.target.value })} className="w-full p-3 border rounded-xl dark:bg-gray-700" />
                  <select value={ticketForm.category} onChange={(event) => setTicketForm({ ...ticketForm, category: event.target.value })} className="w-full p-3 border rounded-xl dark:bg-gray-700">
                    {["account", "order", "payment", "product", "other"].map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                  <select value={ticketForm.orderId} onChange={(event) => setTicketForm({ ...ticketForm, orderId: event.target.value })} className="w-full p-3 border rounded-xl dark:bg-gray-700">
                    <option value="">Not about a specific order</option>
                    {orders.map((order) => <option key={order._id} value={order._id}>Order {order._id.slice(-8)} — {order.status}</option>)}
                  </select>
                  <textarea required maxLength={4000} rows={4} placeholder="How can we help?" value={ticketForm.message} onChange={(event) => setTicketForm({ ...ticketForm, message: event.target.value })} className="w-full p-3 border rounded-xl dark:bg-gray-700" />
                  <button className="px-5 py-3 bg-emerald-600 text-white rounded-xl">Submit ticket</button>
                </form>

                <form onSubmit={submitCase} className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-lg space-y-4">
                  <h2 className="text-xl font-bold text-gray-900 dark:text-white">Open an order case</h2>
                  <select required value={caseForm.orderId} onChange={(event) => setCaseForm({ ...caseForm, orderId: event.target.value })} className="w-full p-3 border rounded-xl dark:bg-gray-700">
                    <option value="">Select an order</option>
                    {orders.map((order) => <option key={order._id} value={order._id}>Order {order._id.slice(-8)} — {order.status}</option>)}
                  </select>
                  <select value={caseForm.type} onChange={(event) => setCaseForm({ ...caseForm, type: event.target.value })} className="w-full p-3 border rounded-xl dark:bg-gray-700">
                    {(role === "buyer" ? ["return", "refund", "dispute"] : ["dispute"]).map((item) => <option key={item} value={item}>{item}</option>)}
                  </select>
                  <input required maxLength={100} placeholder="Reason" value={caseForm.reason} onChange={(event) => setCaseForm({ ...caseForm, reason: event.target.value })} className="w-full p-3 border rounded-xl dark:bg-gray-700" />
                  <textarea required maxLength={3000} rows={3} placeholder="Describe the issue" value={caseForm.description} onChange={(event) => setCaseForm({ ...caseForm, description: event.target.value })} className="w-full p-3 border rounded-xl dark:bg-gray-700" />
                  {role === "buyer" && <p className="text-xs text-gray-500">Return/refund requests must be submitted within 14 days after delivery. Admin approval is required.</p>}
                  <button className="px-5 py-3 bg-rose-600 text-white rounded-xl">Submit case</button>
                </form>
              </section>

              <section className="space-y-8">
                <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-lg">
                  <h2 className="text-xl font-bold mb-4 text-gray-900 dark:text-white">My cases</h2>
                  {cases.length === 0 ? <p className="text-gray-500">No order cases yet.</p> : cases.map((item) => (
                    <article key={item._id} className="py-4 border-b last:border-0 dark:border-gray-700">
                      <div className="flex justify-between gap-3"><strong className="capitalize">{item.type}: {item.reason}</strong><span className="capitalize text-emerald-600">{item.status.replaceAll("_", " ")}</span></div>
                      <p className="text-sm text-gray-500">Order {item.orderId?._id?.slice(-8)} · {item.description}</p>
                      {item.adminNote && <p className="text-sm mt-2">Admin: {item.adminNote}</p>}
                    </article>
                  ))}
                </div>
                <div className="bg-white dark:bg-gray-800 p-6 rounded-2xl shadow-lg">
                  <h2 className="text-xl font-bold mb-4 text-gray-900 dark:text-white">My support tickets</h2>
                  {tickets.length === 0 ? <p className="text-gray-500">No support tickets yet.</p> : tickets.map((ticket) => (
                    <article key={ticket._id} className="py-4 border-b last:border-0 dark:border-gray-700">
                      <div className="flex justify-between gap-3"><strong>{ticket.subject}</strong><span className="capitalize text-emerald-600">{ticket.status.replaceAll("_", " ")}</span></div>
                      <div className="mt-2 space-y-2">{ticket.messages.map((message) => <p key={message._id} className="text-sm text-gray-600 dark:text-gray-300"><b className="capitalize">{message.senderRole}:</b> {message.body}</p>)}</div>
                      {ticket.status !== "closed" && (
                        <div className="flex gap-2 mt-3">
                          <input value={replies[ticket._id] || ""} onChange={(event) => setReplies({ ...replies, [ticket._id]: event.target.value })} placeholder="Reply to ticket" className="flex-1 p-2 border rounded-lg dark:bg-gray-700" />
                          <button onClick={() => replyToTicket(ticket._id)} className="px-4 bg-emerald-600 text-white rounded-lg">Send</button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </main>
      <Footer />
    </>
  );
}
