import React, { useCallback, useEffect, useState } from "react";
import { auth } from "../../config/firebase/firebase";

export default function AdminSupport() {
  const [cases, setCases] = useState([]);
  const [tickets, setTickets] = useState([]);
  const [notes, setNotes] = useState({});
  const [refundAmounts, setRefundAmounts] = useState({});
  const [manualReferences, setManualReferences] = useState({});
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const request = useCallback(async (path, options = {}) => {
    const token = await auth.currentUser?.getIdToken();
    if (!token) throw new Error("Authentication is required");
    const response = await fetch(`${import.meta.env.VITE_URL}${path}`, {
      ...options,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(options.body ? { "Content-Type": "application/json" } : {})
      }
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "Request failed");
    return result.data;
  }, []);

  const load = useCallback(async () => {
    try {
      setLoading(true);
      setError("");
      const [caseResult, ticketResult] = await Promise.all([
        request("/support/admin/cases"),
        request("/support/admin/tickets")
      ]);
      setCases(caseResult.cases || []);
      setTickets(ticketResult.tickets || []);
      setRefundAmounts(Object.fromEntries((caseResult.cases || []).map((item) => [item._id, item.remainingRefundable ?? ""])));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoading(false);
    }
  }, [request]);

  useEffect(() => { load(); }, [load]);

  const decideCase = async (item, decision) => {
    try {
      await request(`/support/admin/cases/${item._id}/decision`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          refundAmount: Number(refundAmounts[item._id]),
          note: notes[item._id] || ""
        })
      });
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const recordManualRefund = async (item) => {
    try {
      await request(`/support/admin/cases/${item._id}/record-refund`, {
        method: "POST",
        body: JSON.stringify({ reference: manualReferences[item._id] })
      });
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  const updateTicket = async (ticket) => {
    try {
      await request(`/support/admin/tickets/${ticket._id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: ticket.status,
          message: notes[`ticket-${ticket._id}`] || undefined
        })
      });
      setNotes((value) => ({ ...value, [`ticket-${ticket._id}`]: "" }));
      await load();
    } catch (requestError) {
      setError(requestError.message);
    }
  };

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-3xl font-bold text-gray-900">Cases & Support</h1>
        <p className="text-gray-500">Review order cases, issue approved refunds, and respond to customer tickets.</p>
      </header>
      {error && <p role="alert" className="text-red-600">{error}</p>}
      {loading ? <p>Loading queue…</p> : (
        <>
          <section className="bg-white rounded-2xl p-6 shadow">
            <h2 className="text-xl font-bold mb-4">Order cases</h2>
            {cases.length === 0 ? <p className="text-gray-500">No cases in the queue.</p> : cases.map((item) => (
              <article key={item._id} className="py-5 border-b last:border-0 space-y-3">
                <div className="flex flex-wrap justify-between gap-2">
                  <strong className="capitalize">{item.type}: {item.reason}</strong>
                  <span className="capitalize text-indigo-700">{item.status.replaceAll("_", " ")}</span>
                </div>
                <p className="text-sm text-gray-600">Order {item.orderId?._id?.slice(-8)} · {item.description} · PKR {item.orderId?.totalPrice}</p>
                {item.adminNote && <p className="text-sm">Previous note: {item.adminNote}</p>}
                {["requested", "under_review"].includes(item.status) && (
                  <div className="flex flex-wrap gap-2">
                    {item.type !== "dispute" && <input aria-label="Refund amount" type="number" min="0.01" max={item.remainingRefundable} step="0.01" value={refundAmounts[item._id] || ""} onChange={(event) => setRefundAmounts({ ...refundAmounts, [item._id]: event.target.value })} className="p-2 border rounded-lg" />}
                    <input placeholder="Decision note" value={notes[item._id] || ""} onChange={(event) => setNotes({ ...notes, [item._id]: event.target.value })} className="flex-1 min-w-48 p-2 border rounded-lg" />
                    <button onClick={() => decideCase(item, "approve")} className="px-4 py-2 bg-emerald-600 text-white rounded-lg">Approve</button>
                    <button onClick={() => decideCase(item, "reject")} className="px-4 py-2 bg-red-600 text-white rounded-lg">Reject</button>
                  </div>
                )}
                {item.status === "approved" && item.orderId?.transactionId?.paymentMethod === "cod" && (
                  <div className="flex gap-2">
                    <input placeholder="Manual refund reference" value={manualReferences[item._id] || ""} onChange={(event) => setManualReferences({ ...manualReferences, [item._id]: event.target.value })} className="flex-1 p-2 border rounded-lg" />
                    <button onClick={() => recordManualRefund(item)} className="px-4 py-2 bg-indigo-600 text-white rounded-lg">Record COD refund</button>
                  </div>
                )}
              </article>
            ))}
          </section>

          <section className="bg-white rounded-2xl p-6 shadow">
            <h2 className="text-xl font-bold mb-4">Support tickets</h2>
            {tickets.length === 0 ? <p className="text-gray-500">No tickets in the queue.</p> : tickets.map((ticket) => (
              <article key={ticket._id} className="py-5 border-b last:border-0 space-y-3">
                <div className="flex justify-between gap-2"><strong>{ticket.subject}</strong><span className="capitalize">{ticket.category}</span></div>
                <div className="space-y-1">{ticket.messages.map((message) => <p key={message._id} className="text-sm text-gray-600"><b className="capitalize">{message.senderRole}:</b> {message.body}</p>)}</div>
                <div className="flex flex-wrap gap-2">
                  <select value={ticket.status} onChange={(event) => setTickets((current) => current.map((item) => item._id === ticket._id ? { ...item, status: event.target.value } : item))} className="p-2 border rounded-lg">
                    {["open", "in_progress", "waiting_for_customer", "resolved", "closed"].map((status) => <option key={status} value={status}>{status.replaceAll("_", " ")}</option>)}
                  </select>
                  <input placeholder="Reply to customer (optional)" value={notes[`ticket-${ticket._id}`] || ""} onChange={(event) => setNotes({ ...notes, [`ticket-${ticket._id}`]: event.target.value })} className="flex-1 min-w-48 p-2 border rounded-lg" />
                  <button onClick={() => updateTicket(ticket)} className="px-4 py-2 bg-indigo-600 text-white rounded-lg">Save / reply</button>
                </div>
              </article>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
