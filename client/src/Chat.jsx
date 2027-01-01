import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";

const channels = ["general", "random", "help"];

export default function Chat({ user, onLogout }) {
  const [channel, setChannel] = useState("general");
  const [messages, setMessages] = useState([]);
  const [online, setOnline] = useState([]);
  const [text, setText] = useState("");
  const socket = useRef(null);
  const end = useRef(null);

  useEffect(() => {
    const s = io();
    socket.current = s;
    setMessages([]);
    // "connect" also fires after a reconnect, so the channel is rejoined.
    s.on("connect", () => s.emit("join", channel, setMessages));
    s.on("message", (m) => setMessages((all) => [...all, m]));
    s.on("online", setOnline);
    return () => {
      s.disconnect();
    };
  }, [channel]);

  useEffect(() => {
    end.current?.scrollIntoView();
  }, [messages]);

  function send(e) {
    e.preventDefault();
    if (text.trim()) socket.current?.emit("message", text, () => setText(""));
  }

  return (
    <div className="app">
      <nav>
        <h2>TeamChat</h2>
        {channels.map((c) => (
          <button key={c} aria-current={c === channel} onClick={() => setChannel(c)}># {c}</button>
        ))}
        <h3>Online</h3>
        {online.map((p) => <span key={p.id}>{p.name}</span>)}
        <button className="out" onClick={onLogout}>Sign out {user.name}</button>
      </nav>
      <main>
        <header># {channel}</header>
        <div className="messages">
          {messages.map((m) => (
            <article key={m.id} className={m.userId === user.id ? "mine" : ""}>
              <small>{m.name}, {new Date(m.createdAt).toLocaleString()}</small>
              <p>{m.body}</p>
            </article>
          ))}
          <div ref={end} />
        </div>
        <form onSubmit={send}>
          <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message #${channel}`} aria-label="Message" maxLength={2000} />
          <button>Send</button>
        </form>
      </main>
    </div>
  );
}
