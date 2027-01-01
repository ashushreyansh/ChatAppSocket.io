import { findRoom } from "./chat.js";

// Passes call setup messages between two people who share a team.
// The audio and video themselves go directly between the browsers.
export function calls(io) {
  io.on("connection", (socket) => {
    const { user } = socket.data;

    socket.on("call", async (payload) => {
      const { to, socketId, type, data } = payload ?? {};
      if (!["ring", "accept", "offer", "answer", "ice", "end"].includes(type)) return;
      try {
        if (!(await findRoom(`dm:${to}`, user.id))) return;

        let target = `user:${to}`;
        if (socketId) {
          if (io.sockets.sockets.get(socketId)?.data.user.id !== Number(to)) return;
          target = socketId;
          socket.data.peer = socketId;
        }
        if (type === "ring") {
          socket.data.callTo = target;
          socket.data.peer = null;
        }

        io.to(target).emit("call", { type, data, socketId: socket.id, from: { id: user.id, name: user.name } });

        // Stop the ringing in your other tabs once one of them answers or declines.
        if (socketId && (type === "accept" || type === "end")) {
          socket.to(`user:${user.id}`).emit("call", { type: "taken", socketId });
        }
      } catch (err) {
        console.error(err);
      }
    });

    socket.on("disconnect", () => {
      const target = socket.data.peer ?? socket.data.callTo;
      if (target) io.to(target).emit("call", { type: "end", socketId: socket.id });
    });
  });
}