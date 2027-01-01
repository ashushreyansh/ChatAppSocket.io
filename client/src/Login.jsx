import { useEffect, useRef, useState } from "react";
import { api } from "./api.js";

export default function Login({ onLogin }) {
  const [isNew, setIsNew] = useState(false);
  const [error, setError] = useState("");
  const button = useRef(null);

  async function send(path, body) {
    try {
      setError("");
      onLogin((await api(path, body)).user);
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    let timer;
    api("/config").then(({ googleClientId }) => {
      if (!googleClientId) return;
      // Google's script loads asynchronously, so wait until it is ready.
      timer = setInterval(() => {
        if (!window.google || !button.current) return;
        clearInterval(timer);
        window.google.accounts.id.initialize({
          client_id: googleClientId,
          callback: (r) => send("/google", { credential: r.credential }),
        });
        window.google.accounts.id.renderButton(button.current, { theme: "outline", size: "large" });
      }, 100);
    });
    return () => clearInterval(timer);
  }, []);

  function submit(e) {
    e.preventDefault();
    send(isNew ? "/register" : "/login", Object.fromEntries(new FormData(e.currentTarget)));
  }

  return (
    <main className="login">
      <form onSubmit={submit}>
        <h1>{isNew ? "Create your account" : "Sign in to TeamChat"}</h1>
        {isNew && <input name="name" placeholder="Name" aria-label="Name" required maxLength={40} />}
        <input name="email" type="email" placeholder="Email" aria-label="Email" required />
        <input name="password" type="password" placeholder="Password" aria-label="Password" required minLength={8} />
        {error && <p role="alert">{error}</p>}
        <button>{isNew ? "Create account" : "Sign in"}</button>
        <div ref={button} />
        <button type="button" className="link" onClick={() => setIsNew(!isNew)}>
          {isNew ? "I already have an account" : "Create an account"}
        </button>
      </form>
    </main>
  );
}
