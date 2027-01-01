import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { api } from "./api.js";

function AddForm({ label, onAdd }) {
  const [value, setValue] = useState("");

  async function submit(e) {
    e.preventDefault();
    try {
      await onAdd(value);
      setValue("");
    } catch (err) {
      alert(err.message);
    }
  }

  return (
    <form className="add" onSubmit={submit}>
      <input value={value} onChange={(e) => setValue(e.target.value)} placeholder={label} aria-label={label} required maxLength={40} />
      <button>Add</button>
    </form>
  );
}

export default function Chat({ user, onLogout }) {
  const [teams, setTeams] = useState([]);
  const [teamId, setTeamId] = useState(null);
  const [channelId, setChannelId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [online, setOnline] = useState([]);
  const [text, setText] = useState("");
  const socket = useRef(null);
  const end = useRef(null);

  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  const channel = team?.channels.find((c) => c.id === channelId) ?? team?.channels[0];

  const load = () => api("/teams").then((d) => setTeams(d.teams));
  const add = async (path, name) => {
    await api(path, { name });
    await load();
  };

  useEffect(() => {
    load().catch((err) => alert(err.message));
  }, []);

  useEffect(() => {
    setMessages([]);
    setOnline([]);
    if (!channel?.id) return;
    const s = io();
    socket.current = s;
    s.on("connect", () => s.emit("join", channel.id, setMessages));
    s.on("message", (m) => setMessages((all) => [...all, m]));
    s.on("online", setOnline);
    return () => {
      s.disconnect();
    };
  }, [channel?.id]);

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
        {team && (
          <>
            <select value={team.id} onChange={(e) => setTeamId(Number(e.target.value))} aria-label="Team">
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <small>Invite code: {team.inviteCode}</small>
            {team.channels.map((c) => (
              <button key={c.id} aria-current={c.id === channel.id} onClick={() => setChannelId(c.id)}># {c.name}</button>
            ))}
            <AddForm label="New channel" onAdd={(name) => add(`/teams/${team.id}/channels`, name)} />
            <h3>Online</h3>
            {online.map((p) => <span key={p.id}>{p.name}</span>)}
          </>
        )}
        <h3>Teams</h3>
        <AddForm label="New team" onAdd={(name) => add("/teams", name)} />
        <AddForm label="Invite code" onAdd={(name) => add("/teams/join", name)} />
        <button className="out" onClick={onLogout}>Sign out {user.name}</button>
      </nav>
      <main>
        <header>{channel ? `# ${channel.name}` : "Create a team or join one with an invite code"}</header>
        <div className="messages">
          {messages.map((m) => (
            <article key={m.id} className={m.userId === user.id ? "mine" : ""}>
              <small>{m.name}, {new Date(m.createdAt).toLocaleString()}</small>
              <p>{m.body}</p>
            </article>
          ))}
          <div ref={end} />
        </div>
        {channel && (
          <form onSubmit={send}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message #${channel.name}`} aria-label="Message" maxLength={2000} />
            <button>Send</button>
          </form>
        )}
      </main>
    </div>
  );
}
