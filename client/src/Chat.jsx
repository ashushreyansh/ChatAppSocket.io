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

const merge = (a, b) =>
  [...new Map([...a, ...b].map((m) => [m.id, m])).values()].sort((x, y) => x.id - y.id);

export default function Chat({ user, onLogout }) {
  const [teams, setTeams] = useState([]);
  const [people, setPeople] = useState([]);
  const [teamId, setTeamId] = useState(null);
  const [channelId, setChannelId] = useState(null);
  const [personId, setPersonId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [online, setOnline] = useState([]);
  const [unread, setUnread] = useState({});
  const [text, setText] = useState("");
  const [permission, setPermission] = useState(window.Notification?.permission);
  const socket = useRef(null);
  const targetRef = useRef(null);
  const roomRef = useRef(null);
  const end = useRef(null);

  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  const channel = team?.channels.find((c) => c.id === channelId) ?? team?.channels[0];
  const person = people.find((p) => p.id === personId);
  const target = person ? `dm:${person.id}` : channel?.id;
  const title = person ? person.name : channel && `# ${channel.name}`;

  const dmRoom = (id) => `dm:${Math.min(id, user.id)}-${Math.max(id, user.id)}`;
  const room = person ? dmRoom(person.id) : channel && String(channel.id);
  const badge = (key) => (unread[key] ? ` (${unread[key]})` : "");
  const teamBadge = (t) => {
    const count = t.channels.reduce((sum, c) => sum + (unread[c.id] ?? 0), 0);
    return count ? ` (${count})` : "";
  };

  const load = async () => {
    const [t, p] = await Promise.all([api("/teams"), api("/people")]);
    setTeams(t.teams);
    setPeople(p.people);
  };
  const add = async (path, name) => {
    await api(path, { name });
    await load();
  };

  function join() {
    const wanted = targetRef.current;
    if (!wanted) return;
    socket.current.emit("join", wanted, (rows) => {
      if (targetRef.current === wanted) setMessages((all) => merge(all, rows));
    });
  }

  useEffect(() => {
    load().catch((err) => alert(err.message));
    const refresh = () => load().catch(console.error);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);

  useEffect(() => {
    const s = io();
    socket.current = s;
    s.on("connect", join);
    s.on("online", (data) => {
      if (data.room === roomRef.current) setOnline(data.people);
    });
    s.on("message", (m) => {
      const open = m.room === roomRef.current;
      if (open) setMessages((all) => merge(all, [m]));
      if (m.userId === user.id) return;
      if (!open) {
        setUnread((all) => ({ ...all, [m.room]: (all[m.room] ?? 0) + 1 }));
        load().catch(console.error);
      }
      if ((!open || document.hidden) && window.Notification?.permission === "granted") {
        new Notification(m.name, { body: m.body });
      }
    });
    return () => {
      s.disconnect();
    };
  }, []);

  useEffect(() => {
    targetRef.current = target;
    roomRef.current = room;
    setMessages([]);
    setOnline([]);
    if (socket.current.connected) join();
  }, [target]);

  useEffect(() => {
    if (room && unread[room]) setUnread((all) => ({ ...all, [room]: 0 }));
  }, [room, unread]);

  useEffect(() => {
    const total = Object.values(unread).reduce((sum, n) => sum + n, 0);
    document.title = total ? `(${total}) TeamChat` : "TeamChat";
  }, [unread]);

  useEffect(() => {
    end.current?.scrollIntoView();
  }, [messages]);

  function send(e) {
    e.preventDefault();
    if (text.trim()) socket.current?.emit("message", text, () => setText(""));
  }

  async function upload(e) {
    const input = e.target;
    const file = input.files[0];
    input.value = "";
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return alert("Files must be 5 MB or smaller.");
    const query = new URLSearchParams({ target, name: file.name });
    const res = await fetch(`/api/files?${query}`, {
      method: "POST",
      headers: { "Content-Type": "application/octet-stream" },
      body: file,
    });
    if (!res.ok) alert("Upload failed. Try again.");
  }

  function openChannel(id) {
    setChannelId(id);
    setPersonId(null);
  }

  return (
    <div className="app">
      <nav>
        <h2>TeamChat</h2>
        {permission === "default" && (
          <button onClick={() => Notification.requestPermission().then(setPermission)}>Turn on notifications</button>
        )}
        {team && (
          <>
            <select value={team.id} onChange={(e) => { setTeamId(Number(e.target.value)); openChannel(null); }} aria-label="Team">
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}{teamBadge(t)}</option>)}
            </select>
            <small>Invite code: {team.inviteCode}</small>
            {team.channels.map((c) => (
              <button key={c.id} aria-current={!person && c.id === channel.id} onClick={() => openChannel(c.id)}># {c.name}{badge(c.id)}</button>
            ))}
            <AddForm label="New channel" onAdd={(name) => add(`/teams/${team.id}/channels`, name)} />
            <h3>Direct messages</h3>
            {people.map((p) => (
              <button key={p.id} aria-current={p.id === person?.id} onClick={() => setPersonId(p.id)}>{p.name}{badge(dmRoom(p.id))}</button>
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
              <p>{m.fileId ? <a href={`/api/files/${m.fileId}`} download>{m.body}</a> : m.body}</p>
            </article>
          ))}
          <div ref={end} />
        </div>
        {target && (
          <form onSubmit={send}>
            <input type="file" onChange={upload} aria-label="Attach a file" />
            <input value={text} onChange={(e) => setText(e.target.value)} placeholder={`Message ${title}`} aria-label="Message" maxLength={2000} />
            <button>Send</button>
          </form>
        )}
      </main>
    </div>
  );
}