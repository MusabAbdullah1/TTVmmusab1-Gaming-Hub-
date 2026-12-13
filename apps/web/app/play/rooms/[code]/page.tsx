
"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";

type RoomPlayer = {
  id: string;
  displayName: string;
  isConnected: boolean;
  isReady: boolean;
  joinedAt: string;
};

type Room = {
  id: string;
  code: string;
  status: string;
  maxPlayers: number;
  createdAt: string;
  game: {
    id: string;
    key: string;
    name: string;
  };
  hostPlayerId: string | null;
  players: RoomPlayer[];
};

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export default function RoomPage() {
  const params = useParams();
  const router = useRouter();
  const code = String(params.code ?? "").toUpperCase();

  const [room, setRoom] = useState<Room | null>(null);
  const [currentPlayerId, setCurrentPlayerId] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const isHost =
    !!room && room.hostPlayerId === currentPlayerId;

  const currentPlayer = room?.players.find(
    (player) => player.id === currentPlayerId,
  );

  const currentPlayerReady = currentPlayer?.isReady ?? false;

  useEffect(() => {
    if (!code) return;

    let cancelled = false;

    async function loadRoom() {
      try {
        const response = await fetch(
          `${API_URL}/rooms/${encodeURIComponent(code)}`,
          { cache: "no-store" },
        );

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.message ?? "تعذر العثور على الغرفة");
        }

        const meResponse = await fetch(
          `${API_URL}/rooms/${encodeURIComponent(code)}/me`,
          {
            cache: "no-store",
            credentials: "include",
          },
        );

        const meResult = await meResponse.json();

        if (!meResponse.ok) {
          throw new Error(meResult.message ?? "تعذر التحقق من اللاعب");
        }

        if (!cancelled) {
          setRoom(result.room);
          setCurrentPlayerId(meResult.player.id);
          setError("");
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error
              ? err.message
              : "حدث خطأ أثناء تحميل الغرفة",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadRoom();

    const refreshInterval = setInterval(loadRoom, 3000);

    return () => {
      cancelled = true;
      clearInterval(refreshInterval);
    };
  }, [code]);

  async function copyRoomCode() {
    try {
      await navigator.clipboard.writeText(code);
      alert("تم نسخ رمز الغرفة");
    } catch {
      alert("تعذر نسخ الرمز، يمكنك نسخه يدويًا");
    }
  }

  async function leaveRoom() {
    const confirmed = window.confirm("هل تريد مغادرة الغرفة؟");

    if (!confirmed) return;

    try {
      const response = await fetch(
        `${API_URL}/rooms/${encodeURIComponent(code)}/leave`,
        {
          method: "POST",
          credentials: "include",
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message ?? "تعذرت مغادرة الغرفة");
      }

      router.push("/play");
    } catch (err) {
      alert(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء مغادرة الغرفة",
      );
    }
  }

  async function kickPlayer(playerId: string, displayName: string) {
    const confirmed = window.confirm(
      `هل تريد طرد اللاعب ${displayName} من الغرفة؟`,
    );

    if (!confirmed) return;

    try {
      const response = await fetch(
        `${API_URL}/rooms/${encodeURIComponent(code)}/kick/${encodeURIComponent(playerId)}`,
        {
          method: "POST",
          credentials: "include",
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message ?? "تعذر طرد اللاعب");
      }

      setRoom((current) =>
        current
          ? {
              ...current,
              players: current.players.filter(
                (player) => player.id !== playerId,
              ),
            }
          : current,
      );
    } catch (err) {
      alert(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء طرد اللاعب",
      );
    }
  }

  async function toggleReady() {
    try {
      const response = await fetch(
        `${API_URL}/rooms/${encodeURIComponent(code)}/ready`,
        {
          method: "POST",
          credentials: "include",
        },
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message ?? "تعذر تغيير حالة الجاهزية");
      }

      setRoom((current) =>
        current
          ? {
              ...current,
              players: current.players.map((player) =>
                player.id === result.player.id
                  ? { ...player, isReady: result.player.isReady }
                  : player,
              ),
            }
          : current,
      );
    } catch (err) {
      alert(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء تغيير الجاهزية",
      );
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#11110f] text-[#f5f0e6] flex items-center justify-center p-6">
        <p className="text-[#c6a76a]">جارٍ تحميل الغرفة...</p>
      </main>
    );
  }

  if (error || !room) {
    return (
      <main
        dir="rtl"
        className="min-h-screen bg-[#11110f] text-[#f5f0e6] flex items-center justify-center p-6"
      >
        <div className="w-full max-w-md rounded-2xl border border-white/10 bg-[#1b1a17] p-8 text-center">
          <h1 className="text-2xl font-bold mb-3">
            تعذر فتح الغرفة
          </h1>

          <p className="text-gray-400 mb-6">{error}</p>

          <button
            onClick={() => router.push("/play")}
            className="rounded-xl bg-[#c6a76a] px-6 py-3 font-bold text-[#17140e] hover:bg-[#d8bd86]"
          >
            العودة إلى منطقة اللعب
          </button>
        </div>
      </main>
    );
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-[#11110f] text-[#f5f0e6] px-4 py-8 md:px-8"
    >
      <div className="mx-auto max-w-6xl">
        <header className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <button
              onClick={() => router.push("/play")}
              className="text-sm text-gray-400 transition hover:text-[#c6a76a]"
            >
              ← منطقة اللعب
            </button>

            <button
              onClick={leaveRoom}
              className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm font-bold text-red-400 transition hover:bg-red-500/20"
            >
              مغادرة الغرفة
            </button>
          </div>

          <span className="text-sm font-bold tracking-widest text-[#c6a76a]">
            GAMING HUB
          </span>
        </header>

        <section className="mb-6 rounded-3xl border border-white/10 bg-[#1b1a17] p-6 md:p-8">
          <div className="flex flex-col justify-between gap-6 md:flex-row md:items-center">
            <div>
              <p className="mb-2 text-sm text-[#c6a76a]">
                غرفة اللعب
              </p>

              <h1 className="text-3xl font-black md:text-4xl">
                {room.game.name}
              </h1>

              <p className="mt-3 text-sm text-gray-400">
                أنت الآن في ردهة الغرفة.
              </p>
            </div>

            <div className="rounded-2xl border border-[#c6a76a]/30 bg-[#c6a76a]/10 p-5 text-center">
              <p className="mb-2 text-xs text-gray-400">
                رمز الغرفة
              </p>

              <p
                dir="ltr"
                className="text-2xl font-black tracking-[0.2em] text-[#e0c58e]"
              >
                {room.code}
              </p>

              <button
                onClick={copyRoomCode}
                className="mt-3 text-sm text-[#c6a76a] hover:text-white"
              >
                نسخ الرمز
              </button>
            </div>
          </div>
        </section>

        <div className="grid gap-6 md:grid-cols-[1fr_320px]">
          <section className="rounded-3xl border border-white/10 bg-[#1b1a17] p-6">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold">اللاعبون</h2>
                <p className="mt-1 text-sm text-gray-500">
                  اللاعبون الموجودون في الغرفة
                </p>
              </div>

              <span className="rounded-full bg-[#c6a76a]/10 px-4 py-2 text-sm text-[#d8bd86]">
                {room.players.length} / {room.maxPlayers}
              </span>
            </div>

            <div className="space-y-3">
              {room.players.map((player) => {
                const playerIsHost = player.id === room.hostPlayerId;

                return (
                  <div
                    key={player.id}
                    className="flex items-center justify-between rounded-2xl border border-white/5 bg-[#24231f] p-4"
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#c6a76a]/10 font-bold text-[#d8bd86]">
                        {player.displayName.charAt(0).toUpperCase()}
                      </div>

                      <div>
                        <p className="font-bold">
                          {player.displayName}
                        </p>

                        <p className="mt-1 text-xs text-gray-500">
                          {playerIsHost ? "مضيف الغرفة" : "لاعب"}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3">
                      <div className="flex flex-col items-end gap-2">
                        <span
                          className={`text-xs ${
                            player.isConnected
                              ? "text-green-400"
                              : "text-gray-500"
                          }`}
                        >
                          {player.isConnected ? "متصل" : "غير متصل"}
                        </span>

                        <span
                          className={`rounded-full px-3 py-1 text-xs font-bold ${
                            player.isReady
                              ? "bg-green-500/10 text-green-400"
                              : "bg-yellow-500/10 text-yellow-400"
                          }`}
                        >
                          {player.isReady ? "جاهز" : "غير جاهز"}
                        </span>
                      </div>

                      {isHost && player.id !== currentPlayerId && (
                        <button
                          onClick={() =>
                            kickPlayer(player.id, player.displayName)
                          }
                          className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs font-bold text-red-400 transition hover:bg-red-500/20"
                        >
                          طرد
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}

              {Array.from({
                length: Math.max(
                  0,
                  room.maxPlayers - room.players.length,
                ),
              }).map((_, index) => (
                <div
                  key={`empty-${index}`}
                  className="flex items-center gap-3 rounded-2xl border border-dashed border-white/10 p-4"
                >
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/5 text-gray-600">
                    +
                  </div>

                  <span className="text-sm text-gray-500">
                    بانتظار لاعب...
                  </span>
                </div>
              ))}
            </div>
          </section>

          <aside className="space-y-6">
            <section className="rounded-3xl border border-white/10 bg-[#1b1a17] p-6">
              <h2 className="mb-4 font-bold">حالة الغرفة</h2>

              {room.status === "LOBBY" && (
                <button
                  onClick={toggleReady}
                  className={`mb-5 w-full rounded-xl px-4 py-3 font-bold transition ${
                    currentPlayerReady
                      ? "border border-yellow-500/30 bg-yellow-500/10 text-yellow-400 hover:bg-yellow-500/20"
                      : "bg-[#c6a76a] text-[#17140e] hover:bg-[#d8bd86]"
                  }`}
                >
                  {currentPlayerReady ? "إلغاء الجاهزية" : "أنا جاهز"}
                </button>
              )}

              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-400">
                  الحالة
                </span>

                <span className="rounded-full bg-green-500/10 px-3 py-1 text-xs text-green-400">
                  {room.status === "LOBBY"
                    ? "انتظار اللاعبين"
                    : room.status}
                </span>
              </div>

              <div className="my-4 h-px bg-white/10" />

              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-400">
                  اللعبة
                </span>

                <span className="text-sm font-bold">
                  {room.game.name}
                </span>
              </div>

              <div className="my-4 h-px bg-white/10" />

              <div className="flex items-center justify-between">
                <span className="text-sm text-gray-400">
                  الحد الأقصى
                </span>

                <span className="text-sm font-bold">
                  {room.maxPlayers} لاعبين
                </span>
              </div>
            </section>

            <section className="rounded-3xl border border-[#c6a76a]/20 bg-[#c6a76a]/5 p-6">
              <h3 className="mb-2 font-bold text-[#d8bd86]">
                شارك أصدقاءك
              </h3>

              <p className="text-sm leading-7 text-gray-400">
                أرسل رمز الغرفة لأصدقائك حتى يتمكنوا من الانضمام
                والمشاركة معك.
              </p>

              <button
                onClick={copyRoomCode}
                className="mt-4 w-full rounded-xl bg-[#c6a76a] px-4 py-3 font-bold text-[#17140e] transition hover:bg-[#d8bd86]"
              >
                نسخ رمز الدعوة
              </button>
            </section>
          </aside>
        </div>
      </div>
    </main>
  );
}
