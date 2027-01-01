import { useEffect, useRef, useState } from "react";
import { io } from "socket.io-client";
import { api } from "./api.js";
import "./call.css";

const attach = (stream) => (el) => {
  if (el && el.srcObject !== stream) el.srcObject = stream;
};
const stop = (stream) => stream?.getTracks().forEach((t) => t.stop());

export default function Call() {
  const [people, setPeople] = useState([]);
  const [call, setCall] = useState(null);
  const [local, setLocal] = useState(null);
  const [remote, setRemote] = useState(null);
  const [muted, setMuted] = useState(false);
  const [hidden, setHidden] = useState(false);
  const socket = useRef(null);
  const current = useRef(null);
  const peer = useRef(null);
  const media = useRef(null);
  const screen = useRef(null);

  const loadPeople = () => api("/people").then((d) => setPeople(d.people)).catch(console.error);

  function update(next) {
    current.current = next;
    setCall(next);
  }

  function send(type, data) {
    const c = current.current;
    if (c) socket.current.emit("call", { to: c.userId, socketId: c.socketId, type, data });
  }

  function close() {
    peer.current?.close();
    stop(media.current);
    stop(screen.current);
    peer.current = media.current = screen.current = null;
    setLocal(null);
    setRemote(null);
    setMuted(false);
    setHidden(false);
    update(null);
  }

  function hangUp() {
    send("end");
    close();
  }

  async function openMedia() {
    const wanted = current.current;
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    if (current.current?.userId !== wanted.userId) {
      stop(stream);
      throw new Error("Call cancelled");
    }
    media.current = stream;
    setLocal(stream);
  }

  function mediaError(err) {
    if (err.message === "Call cancelled") return;
    hangUp();
    alert("Couldn't open the camera and microphone. Check your browser permissions.");
  }

  function createPeer() {
    const pc = new RTCPeerConnection({ iceServers: [{ urls: "stun:stun.l.google.com:19302" }] });
    peer.current = pc;
    media.current.getTracks().forEach((t) => pc.addTrack(t, media.current));
    pc.onicecandidate = (e) => e.candidate && send("ice", e.candidate);
    pc.ontrack = (e) => setRemote(e.streams[0]);
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "failed") {
        hangUp();
        alert("The call couldn't connect on this network.");
      }
    };
    return pc;
  }

  async function start(userId) {
    const person = people.find((p) => p.id === userId);
    if (!person) return;
    update({ userId, name: person.name, status: "calling" });
    try {
      await openMedia();
      send("ring");
    } catch (err) {
      mediaError(err);
    }
  }

  async function accept() {
    update({ ...current.current, status: "connected" });
    try {
      await openMedia();
      createPeer();
      send("accept");
    } catch (err) {
      mediaError(err);
    }
  }

  async function receive({ type, data, socketId, from }) {
    const c = current.current;
    if (type === "ring") {
      if (!c) update({ userId: from.id, name: from.name, socketId, status: "incoming" });
      return;
    }
    if (type === "accept") {
      if (c?.status !== "calling" || c.userId !== from.id) return;
      update({ ...c, socketId, status: "connected" });
      const pc = createPeer();
      await pc.setLocalDescription(await pc.createOffer());
      send("offer", pc.localDescription);
      return;
    }
    if (!c || c.socketId !== socketId) return;
    if (type === "end" || (type === "taken" && c.status === "incoming")) return close();

    const pc = peer.current;
    if (!pc) return;
    if (type === "offer") {
      await pc.setRemoteDescription(data);
      await pc.setLocalDescription(await pc.createAnswer());
      send("answer", pc.localDescription);
    }
    if (type === "answer") await pc.setRemoteDescription(data);
    if (type === "ice") await pc.addIceCandidate(data);
  }

  function toggle(kind, off, setOff) {
    media.current?.getTracks().filter((t) => t.kind === kind).forEach((t) => (t.enabled = off));
    setOff(!off);
  }

  async function shareScreen() {
    const sender = peer.current?.getSenders().find((s) => s.track?.kind === "video");
    if (!sender) return;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      stop(screen.current);
      screen.current = stream;
      const track = stream.getVideoTracks()[0];
      track.onended = () => sender.replaceTrack(media.current?.getVideoTracks()[0] ?? null);
      await sender.replaceTrack(track);
    } catch (err) {
      console.log("Screen sharing stopped:", err.message);
    }
  }

  useEffect(() => {
    loadPeople();
    const s = io();
    socket.current = s;
    s.on("call", (message) => receive(message).catch(console.error));
    return () => {
      hangUp();
      s.disconnect();
    };
  }, []);

  if (!call) {
    return (
      <select className="call-picker" value="" onFocus={loadPeople} onChange={(e) => start(Number(e.target.value))} aria-label="Start a video call">
        <option value="">Video call...</option>
        {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
      </select>
    );
  }

  const status = { calling: "Calling", incoming: "Incoming call from", connected: "In a call with" }[call.status];

  return (
    <div className="call" role="dialog" aria-label="Video call">
      <p>{status} {call.name}</p>
      <div className="videos">
        {remote && <video ref={attach(remote)} autoPlay playsInline />}
        {local && <video className="self" ref={attach(local)} autoPlay playsInline muted />}
      </div>
      <div className="controls">
        {call.status === "incoming" && <button onClick={accept}>Answer</button>}
        {call.status === "connected" && (
          <>
            <button onClick={() => toggle("audio", muted, setMuted)}>{muted ? "Unmute" : "Mute"}</button>
            <button onClick={() => toggle("video", hidden, setHidden)}>{hidden ? "Camera on" : "Camera off"}</button>
            <button onClick={shareScreen}>Share screen</button>
          </>
        )}
        <button className="hangup" onClick={hangUp}>{call.status === "incoming" ? "Decline" : "Hang up"}</button>
      </div>
    </div>
  );
}
