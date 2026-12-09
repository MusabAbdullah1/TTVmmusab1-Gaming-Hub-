import {
  ConnectedSocket, MessageBody, OnGatewayConnection, OnGatewayDisconnect,
  SubscribeMessage, WebSocketGateway, WebSocketServer
} from "@nestjs/websockets";
import { Server, Socket } from "socket.io";

type JoinPayload = { roomCode: string; displayName: string };
type DrawPayload = { roomCode: string; roundId: string; points: Array<{ x: number; y: number }> };

@WebSocketGateway({ cors: { origin: process.env.WEB_ORIGIN ?? "http://localhost:3000" } })
export class GameGateway implements OnGatewayConnection, OnGatewayDisconnect {
  @WebSocketServer() server!: Server;

  handleConnection(client: Socket) {
    client.emit("hub:connected", { socketId: client.id });
  }

  handleDisconnect(_client: Socket) {}

  @SubscribeMessage("room:join")
  joinRoom(@ConnectedSocket() client: Socket, @MessageBody() payload: JoinPayload) {
    // TODO: validate guest session, room existence, capacity and rate limits via services.
    const roomCode = String(payload?.roomCode ?? "").trim().toUpperCase();
    const displayName = String(payload?.displayName ?? "").trim().slice(0, 20);
    if (!/^[A-Z0-9]{5,8}$/.test(roomCode) || displayName.length < 2) {
      return { ok: false, error: "Invalid room code or display name." };
    }
    client.join(roomCode);
    client.data.roomCode = roomCode;
    client.data.displayName = displayName;
    this.server.to(roomCode).emit("room:player-joined", {
      socketId: client.id, displayName
    });
    return { ok: true, roomCode, displayName };
  }

  @SubscribeMessage("game:draw")
  draw(@ConnectedSocket() client: Socket, @MessageBody() payload: DrawPayload) {
    // SECURITY TODO: verify player is the current drawer and round is active.
    const roomCode = String(payload?.roomCode ?? "");
    if (!roomCode || client.data.roomCode !== roomCode) return { ok: false };
    const points = Array.isArray(payload?.points) ? payload.points.slice(0, 80) : [];
    const safePoints = points.filter(p =>
      Number.isFinite(p?.x) && Number.isFinite(p?.y) &&
      p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1
    );
    this.server.to(roomCode).emit("game:draw", {
      displayName: client.data.displayName,
      points: safePoints
    });
    return { ok: true };
  }
}
