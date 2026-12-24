import { useEffect, useState } from "react";
import { useDispatch } from "react-redux";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../../config/firebase/firebase";
import { login, logout } from "../../store/auth.slice.js";

export default function AuthBootstrap({ children }) {
  const dispatch = useDispatch();
  const [ready, setReady] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let authChangeId = 0;

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      const currentChangeId = ++authChangeId;
      if (!active) return;

      if (!firebaseUser) {
        dispatch(logout());
        setError("");
        setReady(true);
        return;
      }

      setReady(false);
      setError("");

      try {
        const token = await firebaseUser.getIdToken();
        const response = await fetch(`${import.meta.env.VITE_URL}/auth/login`, {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` }
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || "Could not restore your session");
        if (!active || currentChangeId !== authChangeId) return;

        dispatch(login({
          uid: firebaseUser.uid,
          email: firebaseUser.email,
          displayName: firebaseUser.displayName,
          photoURL: firebaseUser.photoURL,
          role: result.data.role
        }));
      } catch (authError) {
        if (active && currentChangeId === authChangeId) {
          setError(authError.message || "Could not restore your session");
        }
      } finally {
        if (active && currentChangeId === authChangeId) setReady(true);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [dispatch, retry]);

  if (!ready) {
    return (
      <main
        role="status"
        aria-label="Loading"
        aria-busy="true"
        className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-50 to-white px-4 dark:from-gray-900 dark:to-gray-800"
      >
        <div className="h-3 w-full max-w-xs overflow-hidden rounded-full bg-gray-200 animate-pulse dark:bg-gray-700">
          <div className="h-full w-2/5 rounded-full bg-emerald-500/70" />
        </div>
      </main>
    );
  }

  if (error) {
    return (
      <main className="min-h-screen flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p role="alert" className="text-red-600">{error}</p>
        <button
          type="button"
          onClick={() => {
            setReady(false);
            setRetry((current) => current + 1);
          }}
          className="rounded-lg bg-emerald-600 px-5 py-3 text-white"
        >
          Retry
        </button>
      </main>
    );
  }

  return children;
}
