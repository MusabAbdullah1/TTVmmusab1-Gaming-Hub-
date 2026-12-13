"use client";

import { useEffect, useState, FormEvent } from "react";
import { useRouter } from "next/navigation";

type User = {
  id: string;
  displayName: string;
  email: string;
  avatarUrl: string | null;
};

type Guest = {
  id: string;
  displayName: string;
  expiresAt: string;
  createdAt: string;
};

type Game = {
  id: string;
  key: string;
  name: string;
  description: string | null;
  imageUrl: string | null;
  category: string | null;
  isFeatured: boolean;
  version: string;
};

type Room = {
  id: string;
  code: string;
  gameId: string;
  status: string;
  maxPlayers: number;
};

const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000";

export default function PlayPage() {
  const router = useRouter();

  const [roomCode, setRoomCode] = useState("");
  const [joiningRoom, setJoiningRoom] = useState(false);

  const [displayName, setDisplayName] = useState("");
  const [guest, setGuest] = useState<Guest | null>(null);
  const [user, setUser] = useState<User | null>(null);

  const [games, setGames] = useState<Game[]>([]);
  const [selectedGameId, setSelectedGameId] = useState("");

  const [room, setRoom] = useState<Room | null>(null);
  const [maxPlayers, setMaxPlayers] = useState(8);

  const [loading, setLoading] = useState(true);
  const [gamesLoading, setGamesLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [creatingRoom, setCreatingRoom] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  useEffect(() => {
    async function initializePage() {
      try {
        const authResponse = await fetch(`${API_URL}/auth/me`, {
          method: "GET",
          credentials: "include",
        });

        if (authResponse.ok) {
          const data = await authResponse.json();
          setUser(data.user);
        } else {
          const guestResponse = await fetch(`${API_URL}/guests/me`, {
            method: "GET",
            credentials: "include",
          });

          if (guestResponse.ok) {
            const data = await guestResponse.json();
            setGuest(data.guest);
          }
        }

        setGamesLoading(true);

        const gamesResponse = await fetch(`${API_URL}/games`, {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        });

        const gamesData = await gamesResponse.json();

        if (!gamesResponse.ok) {
          throw new Error(
            gamesData.message || "تعذر تحميل قائمة الألعاب.",
          );
        }

        const availableGames: Game[] = Array.isArray(gamesData.games)
          ? gamesData.games
          : [];

        setGames(availableGames);

        if (availableGames.length > 0) {
          setSelectedGameId(availableGames[0].id);
        }
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "تعذر الاتصال بالخادم.",
        );
      } finally {
        setGamesLoading(false);
        setLoading(false);
      }
    }

    initializePage();
  }, []);

  async function handleGuestLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    const name = displayName.trim();

    if (name.length < 3 || name.length > 30) {
      setError("الاسم يجب أن يكون بين 3 و30 حرفاً.");
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(`${API_URL}/guests`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          displayName: name,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        const message = Array.isArray(data.message)
          ? data.message[0]
          : data.message;

        throw new Error(message || "تعذر إنشاء حساب الضيف.");
      }

      setGuest(data.guest);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء الدخول.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateRoom() {
    setError("");
    setSuccess("");

    if (!selectedGameId) {
      setError("اختر لعبة متاحة أولاً.");
      return;
    }

    setCreatingRoom(true);

    try {
      const response = await fetch(`${API_URL}/rooms`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        credentials: "include",
        body: JSON.stringify({
          gameId: selectedGameId,
          maxPlayers,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        const message = Array.isArray(data.message)
          ? data.message[0]
          : data.message;

        throw new Error(message || "تعذر إنشاء الغرفة.");
      }

      setRoom(data.room);
      setSuccess("تم إنشاء غرفتك بنجاح!");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء إنشاء الغرفة.",
      );
    } finally {
      setCreatingRoom(false);
    }
  }

  async function handleJoinRoom() {
    const code = roomCode.trim().toUpperCase();

    setError("");
    setSuccess("");

    if (!/^[A-F0-9]{8}$/.test(code)) {
      setError("رمز الغرفة يجب أن يتكون من 8 أحرف أو أرقام.");
      return;
    }

    setJoiningRoom(true);

    try {
      const response = await fetch(
        `${API_URL}/rooms/${encodeURIComponent(code)}/join`,
        {
          method: "POST",
          credentials: "include",
        },
      );

      const data = await response.json();

      if (!response.ok) {
        const message = Array.isArray(data.message)
          ? data.message[0]
          : data.message;

        throw new Error(message || "تعذر الانضمام إلى الغرفة.");
      }

      router.push(`/play/rooms/${code}`);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء الانضمام إلى الغرفة.",
      );
    } finally {
      setJoiningRoom(false);
    }
  }

  async function handleLogout() {
    setError("");

    try {
      const endpoint = user
        ? "/auth/logout"
        : "/guests/me";

      const response = await fetch(`${API_URL}${endpoint}`, {
        method: "DELETE",
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error("تعذر تسجيل الخروج.");
      }

      setUser(null);
      setGuest(null);
      setRoom(null);
      setDisplayName("");
      setSuccess("");
    } catch {
      setError("تعذر تسجيل الخروج. حاول مرة أخرى.");
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden px-5 py-12">
      <div className="pointer-events-none absolute -top-40 left-1/2 h-96 w-96 -translate-x-1/2 rounded-full bg-[#c6a66b]/[0.08] blur-[120px]" />

      <div className="relative w-full max-w-xl">
        <a
          href="/"
          className="mb-10 flex items-center justify-center gap-3"
        >
          <div className="grid h-12 w-12 place-items-center rounded-xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 text-2xl text-[#d9bb83]">
            ✦
          </div>

          <div>
            <p className="text-xl font-black tracking-wide">
              GAMING HUB
            </p>
            <p className="text-[9px] tracking-[0.3em] text-[#c6a66b]">
              PLAY · CONNECT · COMPETE
            </p>
          </div>
        </a>

        <section className="rounded-3xl border border-[#c6a66b]/20 bg-[#151516] p-7 shadow-2xl shadow-black/40 sm:p-10">
          {loading ? (
            <div className="py-12 text-center">
              <div className="mx-auto h-10 w-10 animate-spin rounded-full border-2 border-[#c6a66b]/20 border-t-[#c6a66b]" />
              <p className="mt-5 text-sm text-[#99958c]">
                جاري تحميل بياناتك والألعاب...
              </p>
            </div>
          ) : user || guest ? (
            <div className="text-center">
              <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 text-4xl text-[#d9bb83]">
                ♙
              </div>

              <p className="mt-7 text-xs font-bold tracking-[0.25em] text-[#c6a66b]">
                PLAYER AREA
              </p>

              <h1 className="mt-4 text-3xl font-black">
                أهلاً بعودتك، {user?.displayName ?? guest?.displayName}
              </h1>

              <p className="mt-4 text-sm leading-8 text-[#99958c]">
                جلستك نشطة. أنت الآن داخل Gaming Hub،
                واستعد لاكتشاف الألعاب والتحديات.
              </p>

              <div className="mt-8 rounded-2xl border border-white/[0.07] bg-[#0c0c0d] p-5 text-right">
                <p className="text-xs text-[#858078]">
                  نوع الحساب
                </p>

                <p className="mt-2 font-bold text-[#d9bb83]">
                  {user ? "لاعب مسجل" : "لاعب ضيف"}
                </p>

                <p className="mt-4 text-xs text-[#858078]">
                  تنتهي الجلسة في
                </p>

                <p className="mt-2 text-sm">
                  {guest
                    ? new Date(guest.expiresAt).toLocaleDateString("ar-SA")
                    : "حساب دائم"}
                </p>
              </div>

              <div className="mt-8 rounded-2xl border border-white/10 bg-[#0c0c0d] p-6 text-right">
                <p className="text-xs font-bold tracking-[0.2em] text-[#c6a66b]">
                  JOIN ROOM
                </p>

                <h2 className="mt-3 text-xl font-black">
                  انضم إلى غرفة موجودة
                </h2>

                <p className="mt-2 text-sm leading-7 text-[#99958c]">
                  أدخل رمز الغرفة الذي شاركه معك صديقك.
                </p>

                <label
                  htmlFor="roomCode"
                  className="mb-3 mt-6 block text-sm font-bold"
                >
                  رمز الغرفة
                </label>

                <input
                  id="roomCode"
                  type="text"
                  value={roomCode}
                  onChange={(event) =>
                    setRoomCode(event.target.value.toUpperCase())
                  }
                  placeholder="مثال: D0BCD15A"
                  maxLength={8}
                  dir="ltr"
                  disabled={joiningRoom}
                  className="w-full rounded-xl border border-white/10 bg-[#151516] px-4 py-3 text-center text-lg font-bold tracking-widest text-[#f4f0e8] outline-none focus:border-[#c6a66b]/60"
                />

                <button
                  type="button"
                  onClick={handleJoinRoom}
                  disabled={joiningRoom || roomCode.trim().length !== 8}
                  className="mt-5 w-full rounded-xl bg-[#c6a66b] px-6 py-4 font-bold text-[#17130d] transition hover:bg-[#dfc18a] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {joiningRoom
                    ? "جاري الانضمام..."
                    : "انضمام إلى الغرفة ←"}
                </button>
              </div>

              <div className="mt-8 rounded-2xl border border-[#c6a66b]/20 bg-[#0c0c0d] p-6 text-right">
                <p className="text-xs font-bold tracking-[0.2em] text-[#c6a66b]">
                  AVAILABLE GAMES
                </p>

                <h2 className="mt-3 text-xl font-black">
                  أنشئ غرفة جديدة
                </h2>

                <p className="mt-2 text-sm leading-7 text-[#99958c]">
                  اختر لعبة منشورة ومتاحة على المنصة، ثم ادعُ أصدقاءك.
                </p>

                {gamesLoading ? (
                  <p className="mt-6 text-center text-sm text-[#99958c]">
                    جاري تحميل الألعاب...
                  </p>
                ) : games.length === 0 ? (
                  <div className="mt-6 rounded-xl border border-white/10 bg-[#151516] p-5 text-center">
                    <div className="text-3xl text-[#c6a66b]">
                      ◇
                    </div>

                    <p className="mt-3 font-bold text-[#d9bb83]">
                      لا توجد ألعاب متاحة حالياً
                    </p>

                    <p className="mt-2 text-sm leading-7 text-[#99958c]">
                      نعمل على تجهيز الألعاب وإصدار نسخها الرسمية.
                      ستظهر هنا تلقائياً عند نشرها.
                    </p>
                  </div>
                ) : (
                  <>
                    <label
                      htmlFor="game"
                      className="mb-3 mt-6 block text-sm font-bold"
                    >
                      اختر اللعبة
                    </label>

                    <select
                      id="game"
                      value={selectedGameId}
                      onChange={(event) =>
                        setSelectedGameId(event.target.value)
                      }
                      disabled={creatingRoom}
                      className="w-full rounded-xl border border-white/10 bg-[#151516] px-4 py-3 text-sm text-[#f4f0e8] outline-none focus:border-[#c6a66b]/60"
                    >
                      {games.map((game) => (
                        <option key={game.id} value={game.id}>
                          {game.name}
                          {game.isFeatured ? " ★" : ""}
                        </option>
                      ))}
                    </select>

                    {games.find((game) => game.id === selectedGameId)?.description && (
                      <p className="mt-3 text-sm leading-7 text-[#99958c]">
                        {games.find((game) => game.id === selectedGameId)?.description}
                      </p>
                    )}

                    <label
                      htmlFor="maxPlayers"
                      className="mb-3 mt-6 block text-sm font-bold"
                    >
                      الحد الأقصى للاعبين
                    </label>

                    <select
                      id="maxPlayers"
                      value={maxPlayers}
                      onChange={(event) =>
                        setMaxPlayers(Number(event.target.value))
                      }
                      disabled={creatingRoom}
                      className="w-full rounded-xl border border-white/10 bg-[#151516] px-4 py-3 text-sm text-[#f4f0e8] outline-none focus:border-[#c6a66b]/60"
                    >
                      {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((number) => (
                        <option key={number} value={number}>
                          {number} لاعبين
                        </option>
                      ))}
                    </select>

                    <button
                      type="button"
                      onClick={handleCreateRoom}
                      disabled={creatingRoom || !selectedGameId}
                      className="mt-5 w-full rounded-xl bg-[#c6a66b] px-6 py-4 font-bold text-[#17130d] transition hover:bg-[#dfc18a] disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      {creatingRoom
                        ? "جاري إنشاء الغرفة..."
                        : "إنشاء غرفة ←"}
                    </button>
                  </>
                )}

                {room && (
                  <div className="mt-6 rounded-xl border border-[#c6a66b]/30 bg-[#c6a66b]/[0.06] p-5 text-center">
                    <p className="text-sm font-bold text-[#d9bb83]">
                      تم إنشاء الغرفة بنجاح
                    </p>

                    <p className="mt-4 text-xs text-[#99958c]">
                      رمز الغرفة
                    </p>

                    <p
                      dir="ltr"
                      className="mt-2 text-3xl font-black tracking-[0.2em] text-[#f4f0e8]"
                    >
                      {room.code}
                    </p>

                    <p className="mt-3 text-xs text-[#858078]">
                      بانتظار انضمام اللاعبين
                    </p>

                    <button
                      type="button"
                      onClick={() => router.push(`/play/rooms/${room.code}`)}
                      className="mt-5 w-full rounded-xl bg-[#c6a66b] px-6 py-3 font-bold text-[#17130d] transition hover:bg-[#dfc18a]"
                    >
                      فتح الغرفة ←
                    </button>
                  </div>
                )}
              </div>

              <button
                onClick={handleLogout}
                className="mt-8 rounded-xl border border-white/10 px-6 py-3 text-sm font-bold text-[#aaa69d] transition hover:border-red-400/40 hover:text-red-300"
              >
                تسجيل الخروج
              </button>
            </div>
          ) : (
            <>
              <div className="text-center">
                <div className="mx-auto grid h-20 w-20 place-items-center rounded-3xl border border-[#c6a66b]/30 bg-[#c6a66b]/10 text-4xl text-[#d9bb83]">
                  ♙
                </div>

                <p className="mt-7 text-xs font-bold tracking-[0.25em] text-[#c6a66b]">
                  YOUR GAME STARTS HERE
                </p>

                <h1 className="mt-4 text-3xl font-black sm:text-4xl">
                  مستعد تبدأ اللعب؟
                </h1>

                <p className="mt-4 text-sm leading-8 text-[#99958c]">
                  اختر اسم اللاعب وادخل عالم Gaming Hub.
                  لا تحتاج إلى بريد إلكتروني للبدء.
                </p>
              </div>

              <form onSubmit={handleGuestLogin} className="mt-10">
                <label
                  htmlFor="displayName"
                  className="mb-3 block text-sm font-bold"
                >
                  اسم اللاعب
                </label>

                <input
                  id="displayName"
                  type="text"
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                  placeholder="اكتب الاسم الذي سيظهر للاعبين"
                  minLength={3}
                  maxLength={30}
                  required
                  disabled={submitting}
                  className="w-full rounded-xl border border-white/10 bg-[#0c0c0d] px-5 py-4 text-sm text-[#f4f0e8] outline-none transition placeholder:text-[#625f59] focus:border-[#c6a66b]/60"
                />

                <p className="mt-3 text-xs text-[#77736c]">
                  من 3 إلى 30 حرفاً.
                </p>

                <button
                  type="submit"
                  disabled={submitting}
                  className="mt-7 w-full rounded-xl bg-[#c6a66b] px-6 py-4 font-bold text-[#17130d] transition hover:bg-[#dfc18a] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {submitting ? "جاري الدخول..." : "الدخول كضيف ←"}
                </button>
              </form>

              <p className="mt-7 text-center text-xs leading-7 text-[#77736c]">
                بالدخول كضيف، تحصل على جلسة مؤقتة.
                ربط الحساب الدائم سيكون متاحاً لاحقاً.
              </p>
            </>
          )}

          {error && (
            <p
              role="alert"
              className="mt-6 rounded-xl border border-red-400/20 bg-red-400/[0.06] p-4 text-sm leading-7 text-red-300"
            >
              {error}
            </p>
          )}

          {success && (
            <p className="mt-4 text-center text-sm text-[#d9bb83]">
              {success}
            </p>
          )}
        </section>

        <p className="mt-7 text-center text-xs text-[#625f59]">
          © 2026 GAMING HUB
        </p>
      </div>
    </main>
  );
}
