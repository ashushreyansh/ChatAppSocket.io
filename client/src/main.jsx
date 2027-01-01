import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { api } from "./api.js";
import Call from "./Call.jsx";
import Chat from "./Chat.jsx";
import Login from "./Login.jsx";
import "./style.css";

function App() {
  const [user, setUser] = useState(undefined);

  useEffect(() => {
    api("/me").then((d) => setUser(d.user)).catch(() => setUser(null));
  }, []);

  if (user === undefined) return <p className="loading">Loading...</p>;
  if (!user) return <Login onLogin={setUser} />;
  return (
    <>
      <Chat user={user} onLogout={() => api("/logout", {}).then(() => setUser(null))} />
      <Call />
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);