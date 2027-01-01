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
  const [people, setPeople] = useState([]);
  const [teamId, setTeamId] = useState(null);
  const [channelId, setChannelId] = useState(null);
  const [personId, setPersonId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [online, setOnline] = useState([]);
  const [text, setText] = useState("");
  const socket = useRef(null);
  const end = useRef(null);

  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  const channel = team?.channels.find((c) => c.id === channelId) ?? team?.channels[0];
  const person = people.find((p) => p.id === personId);
  const target = person ? `dm:${person.id}` : channel?.id;
  const title = person ? person.name : channel && `# ${channel.name}`;

  const load = async () => {
    const [t, p] = await Promise.all([api("/teams"), api("/people")]);
    setTeams(t.teams);
    setPeople(p.people);
  };
  const add = async (path, name) => {
    await api(path, { name });
    await load();
  };

  useEffect(() => {
    load().catch((err) => alert(err.message));
    // Pick up new members and channels when you return to the tab.
    const refresh = () => load().catch(console.error);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  useEffect(() => {
    setMessages([]);
    setOnline([]);
    if (!target) return;
    const s = io();
    socket.current = s;
    s.on("connect", () => s.emit("join", target, setMessages));
    s.on("message", (m) => setMessages((all) => [...all, m]));
    s.on("online", setOnline);
    return () => {
      s.disconnect();
    };
  }, [target]);

  useEffect(() => {
    end.current?.scrollIntoView();
  }, [messages]);

  function send(e) {
    e.preventDefault();
    if (text.trim()) socket.current?.emit("message", text, () => setText(""));
  }

  function openChannel(id) {
    setChannelId(id);
    setPersonId(null);
  }

  return (
    <div className="app">
      <nav>
        <h2>TeamChat</h2>
        {team && (
          <>
            <select value={team.id} onChange={(e) => { setTeamId(Number(e.target.value)); openChannel(null); }} aria-label="Team">
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <small>Invite code: {team.inviteCode}</small>
            {team.channels.map((c) => (
              <button key={c.id} aria-current={!person && c.id === channel.id} onClick={() => openChannel(c.id)}># {c.name}</button>
            ))}
            <AddForm label="New channel" onAdd={(name) => add(`/teams/${team.id}/channels`, name)} />
            <h3>Direct messages</h3>
            {people.map((p) => (
              <button key={p.id} aria-current={p.id === person?.id} onClick={() => setPersonId(p.id)}>{p.name}</button>
            ))}
            <h3>Here now</h3>
            {online.map((p) => <span key={p.id}>{p.name}</span>)}
          </>
        )}
        <h3>Teams</h3>
        <AddForm label="New team" onAdd={(name) => add("/teams", name)} />
        <AddForm label="Invite code" onAdd={(name) => add("/teams/join", name)} />
        <button className="out" onClick={onLogout}>Sign out {user.name}</button>
      </nav>
      <main>
        <header>{title || "Create a team or join one with an invite code"}</header>
        <div className="messages">
          {messages.map((m) => (
            <article key={m.id} className={m.userId === user.id ? "mine" : ""}>
              <small>{m.name}, {new Date(m.createdAt).toLocaleString()}</small>
              <p>{m.body}</p>
            </article>
          ))}
          <div ref={end} />
        </div>
        {target && (
          <form onSubmit={send}>
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${title}`} aria-label="Message" maxLength={2000} />
            <button>Send</button>
          </form>
        )}
      </main>
    </div>
  );
}
