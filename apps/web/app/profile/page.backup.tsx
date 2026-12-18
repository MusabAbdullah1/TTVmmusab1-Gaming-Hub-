"use client";

import { useEffect, useState, FormEvent, ChangeEvent } from "react";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

type User = {
  id: string;
  displayName: string;
  username: string | null;
  email: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  bio: string | null;
  statusMessage: string | null;
};

type Guest = {
  id: string;
  displayName: string;
  expiresAt: string;
};

export default function ProfilePage() {
  const [user, setUser] = useState<User | null>(null);
  const [guest, setGuest] = useState<Guest | null>(null);

  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [bio, setBio] = useState("");
  const [statusMessage, setStatusMessage] = useState("");

  useEffect(() => {
    async function loadProfile() {
      try {
        const authResponse = await fetch(`${API_URL}/auth/me`, {
          credentials: "include",
        });

        if (authResponse.ok) {
          const data = await authResponse.json();
          const currentUser = data.user as User;

          setUser(currentUser);
          setDisplayName(currentUser.displayName);
          setUsername(currentUser.username || "");
          setAvatarUrl(currentUser.avatarUrl || "");
          setCoverUrl(currentUser.coverUrl || "");
          setBio(currentUser.bio || "");
          setStatusMessage(currentUser.statusMessage || "");

          return;
        }

        const guestResponse = await fetch(`${API_URL}/guests/me`, {
          credentials: "include",
        });

        if (guestResponse.ok) {
          const data = await guestResponse.json();
          setGuest(data.guest ?? data);
        }
      } catch (err) {
        console.error("Profile loading error:", err);
        setError("تعذر الاتصال بالخادم.");
      } finally {
        setLoading(false);
      }
    }

    loadProfile();
  }, []);

  async function handleImageUpload(
    event: ChangeEvent<HTMLInputElement>,
    type: "avatar" | "cover",
  ) {
    const file = event.target.files?.[0];

    // يسمح باختيار الصورة نفسها مرة أخرى لاحقًا.
    event.target.value = "";

    if (!file) return;

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
    ];

    if (!allowedTypes.includes(file.type)) {
      setError("اختر صورة بصيغة JPG أو PNG أو WEBP أو GIF.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("حجم الصورة يجب ألا يتجاوز 5MB.");
      return;
    }

    setError("");
    setSuccess("");

    if (type === "avatar") {
      setUploadingAvatar(true);
    } else {
      setUploadingCover(true);
    }

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("type", type);

      const response = await fetch(`${API_URL}/users/me/upload`, {
        method: "POST",
        credentials: "include",
        body: formData,
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "تعذر رفع الصورة.",
        );
      }

      if (type === "avatar") {
        setAvatarUrl(data.url);
      } else {
        setCoverUrl(data.url);
      }

      if (data.user) {
        setUser((previous) =>
          previous
            ? {
                ...previous,
                ...data.user,
              }
            : previous,
        );
      }

      setSuccess(
        type === "avatar"
          ? "تم رفع الصورة الشخصية بنجاح."
          : "تم رفع صورة الغلاف بنجاح.",
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء رفع الصورة.",
      );
    } finally {
      setUploadingAvatar(false);
      setUploadingCover(false);
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!user) return;

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(`${API_URL}/users/me/profile`, {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          displayName,
          username,
          avatarUrl: avatarUrl || null,
          coverUrl: coverUrl || null,
          bio: bio || null,
          statusMessage: statusMessage || null,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          data.message || "تعذر حفظ تعديلات الملف الشخصي.",
        );
      }

      setUser((previous) =>
        previous
          ? {
              ...previous,
              ...data,
            }
          : previous,
      );

      setDisplayName(data.displayName);
      setUsername(data.username || "");
      setAvatarUrl(data.avatarUrl || "");
      setCoverUrl(data.coverUrl || "");
      setBio(data.bio || "");
      setStatusMessage(data.statusMessage || "");

      setEditing(false);
      setSuccess("تم حفظ تعديلات البروفايل بنجاح.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء حفظ البيانات.",
      );
    } finally {
      setSaving(false);
    }
  }

  function cancelEditing() {
    if (!user) return;

    setDisplayName(user.displayName);
    setUsername(user.username || "");
    setAvatarUrl(user.avatarUrl || "");
    setCoverUrl(user.coverUrl || "");
    setBio(user.bio || "");
    setStatusMessage(user.statusMessage || "");

    setEditing(false);
    setError("");
    setSuccess("");
  }

  const currentName = user?.displayName || guest?.displayName;

  if (loading) {
    return (
      <main
        dir="rtl"
        className="flex min-h-screen items-center justify-center bg-[#111112] text-[#d9bb83]"
      >
        جاري تحميل الملف الشخصي...
      </main>
    );
  }

  if (!currentName) {
    return (
      <main
        dir="rtl"
        className="flex min-h-screen flex-col items-center justify-center bg-[#111112] px-6 text-center text-white"
      >
        <h1 className="mb-4 text-2xl font-bold">
          لم يتم العثور على الحساب
        </h1>

        <a
          href="/play"
          className="rounded-xl bg-[#c6a66b] px-6 py-3 font-bold text-[#171717]"
        >
          العودة للعب
        </a>
      </main>
    );
  }

  const inputClass =
    "w-full rounded-xl border border-white/10 bg-[#111112] px-4 py-3 text-white outline-none transition placeholder:text-gray-600 focus:border-[#c6a66b]";

  const labelClass = "mb-2 block text-sm font-semibold text-gray-300";

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-[#111112] px-4 py-8 text-white sm:px-6"
    >
      <div className="mx-auto max-w-4xl">
        <a
          href="/"
          className="mb-7 inline-block text-sm text-[#c6a66b] transition hover:text-[#e5c98f]"
        >
          ← العودة للرئيسية
        </a>

        <section className="overflow-hidden rounded-3xl border border-white/10 bg-[#1b1b1d] shadow-2xl">
          <div
            className="relative h-48 bg-gradient-to-l from-[#80653d] via-[#493c2b] to-[#24201b] bg-cover bg-center"
            style={
              (editing ? coverUrl : user?.coverUrl)
                ? {
                    backgroundImage: `url("${editing ? coverUrl : user?.coverUrl}")`,
                  }
                : undefined
            }
          >
            <div className="absolute inset-0 bg-black/20" />

            <div className="absolute left-5 top-5 rounded-full border border-white/10 bg-black/30 px-4 py-2 text-xs text-white backdrop-blur">
              GAMING HUB
            </div>
          </div>

          <div className="px-5 pb-8 sm:px-8">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-end">
              <div className="-mt-14 flex h-28 w-28 shrink-0 items-center justify-center overflow-hidden rounded-full border-4 border-[#1b1b1d] bg-[#c6a66b]/20 text-4xl font-black text-[#d9bb83]">
                {(editing ? avatarUrl : user?.avatarUrl) ? (
                  <img
                    src={editing ? avatarUrl : user?.avatarUrl || ""}
                    alt="الصورة الشخصية"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  currentName.charAt(0)
                )}
              </div>

              <div className="flex-1 pb-1">
                <p className="mb-1 text-sm text-[#c6a66b]">
                  {user ? "لاعب مسجل" : "لاعب ضيف"}
                </p>

                <h1 className="text-2xl font-black sm:text-3xl">
                  {currentName}
                </h1>

                {user?.username && (
                  <p className="mt-1 text-sm text-gray-400" dir="ltr">
                    @{user.username}
                  </p>
                )}
              </div>

              {user && !editing && (
                <button
                  onClick={() => {
                    setEditing(true);
                    setError("");
                    setSuccess("");
                  }}
                  className="rounded-xl bg-[#c6a66b] px-5 py-3 font-bold text-[#171717] transition hover:bg-[#dfbd7c]"
                >
                  تعديل الملف الشخصي
                </button>
              )}
            </div>

            {error && (
              <div className="mt-6 rounded-xl border border-red-500/20 bg-red-500/10 p-4 text-sm text-red-300">
                {error}
              </div>
            )}

            {success && (
              <div className="mt-6 rounded-xl border border-green-500/20 bg-green-500/10 p-4 text-sm text-green-300">
                {success}
              </div>
            )}

            {editing && user ? (
              <form onSubmit={handleSave} className="mt-9 space-y-6">
                <div>
                  <h2 className="mb-5 text-xl font-bold">
                    تعديل معلومات الحساب
                  </h2>

                  <div className="grid gap-5 sm:grid-cols-2">
                    <div>
                      <label className={labelClass}>الاسم الظاهر</label>
                      <input
                        className={inputClass}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        minLength={2}
                        maxLength={40}
                        required
                      />
                    </div>

                    <div>
                      <label className={labelClass}>
                        اسم المستخدم
                      </label>
                      <input
                        className={inputClass}
                        value={username}
                        onChange={(e) => setUsername(e.target.value)}
                        minLength={3}
                        maxLength={20}
                        pattern="[a-zA-Z0-9_]+"
                        dir="ltr"
                        placeholder="username"
                        required
                      />
                      <p className="mt-2 text-xs text-gray-500">
                        أحرف إنجليزية وأرقام وشرطة سفلية فقط.
                      </p>
                    </div>

                    <div>
                      <label className={labelClass}>
                        الصورة الشخصية
                      </label>

                      <div className="flex items-center gap-4">
                        <div className="h-16 w-16 shrink-0 overflow-hidden rounded-full border border-white/10 bg-white/5">
                          {avatarUrl ? (
                            <img
                              src={avatarUrl}
                              alt="معاينة الصورة الشخصية"
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full items-center justify-center text-xl text-gray-500">
                              {displayName.charAt(0)}
                            </div>
                          )}
                        </div>

                        <label className="cursor-pointer rounded-xl border border-[#c6a66b]/40 bg-[#c6a66b]/10 px-4 py-3 text-center text-sm font-bold text-[#d9bb83] transition hover:bg-[#c6a66b]/20">
                          {uploadingAvatar ? "جاري الرفع..." : "اختيار صورة"}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            className="hidden"
                            disabled={uploadingAvatar || uploadingCover || saving}
                            onChange={(event) =>
                              handleImageUpload(event, "avatar")
                            }
                          />
                        </label>
                      </div>

                      <p className="mt-2 text-xs text-gray-500">
                        JPG أو PNG أو WEBP أو GIF — حتى 5MB.
                      </p>
                    </div>

                    <div>
                      <label className={labelClass}>
                        صورة الغلاف
                      </label>

                      <div className="space-y-3">
                        <div className="h-20 w-full overflow-hidden rounded-xl border border-white/10 bg-gradient-to-l from-[#80653d] to-[#24201b]">
                          {coverUrl && (
                            <img
                              src={coverUrl}
                              alt="معاينة صورة الغلاف"
                              className="h-full w-full object-cover"
                            />
                          )}
                        </div>

                        <label className="inline-block cursor-pointer rounded-xl border border-[#c6a66b]/40 bg-[#c6a66b]/10 px-4 py-3 text-center text-sm font-bold text-[#d9bb83] transition hover:bg-[#c6a66b]/20">
                          {uploadingCover ? "جاري الرفع..." : "اختيار صورة الغلاف"}
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp,image/gif"
                            className="hidden"
                            disabled={uploadingAvatar || uploadingCover || saving}
                            onChange={(event) =>
                              handleImageUpload(event, "cover")
                            }
                          />
                        </label>
                      </div>

                      <p className="mt-2 text-xs text-gray-500">
                        JPG أو PNG أو WEBP أو GIF — حتى 5MB.
                      </p>
                    </div>

                    <div className="sm:col-span-2">
                      <label className={labelClass}>
                        الحالة الحالية
                      </label>
                      <input
                        className={inputClass}
                        value={statusMessage}
                        onChange={(e) =>
                          setStatusMessage(e.target.value)
                        }
                        maxLength={80}
                        placeholder="ماذا تفعل الآن؟"
                      />
                      <p className="mt-2 text-xs text-gray-500">
                        80 حرفًا كحد أقصى.
                      </p>
                    </div>

                    <div className="sm:col-span-2">
                      <label className={labelClass}>
                        النبذة التعريفية
                      </label>
                      <textarea
                        className={`${inputClass} min-h-32 resize-y`}
                        value={bio}
                        onChange={(e) => setBio(e.target.value)}
                        maxLength={160}
                        placeholder="اكتب نبذة قصيرة عن نفسك..."
                      />
                      <p className="mt-2 text-xs text-gray-500">
                        {bio.length}/160 حرفًا
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap gap-3 border-t border-white/10 pt-6">
                  <button
                    type="submit"
                    disabled={saving || uploadingAvatar || uploadingCover}
                    className="rounded-xl bg-[#c6a66b] px-7 py-3 font-bold text-[#171717] transition hover:bg-[#dfbd7c] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {saving ? "جاري الحفظ..." : "حفظ التعديلات"}
                  </button>

                  <button
                    type="button"
                    onClick={cancelEditing}
                    disabled={saving || uploadingAvatar || uploadingCover}
                    className="rounded-xl border border-white/10 bg-white/5 px-7 py-3 font-semibold text-white transition hover:bg-white/10 disabled:opacity-50"
                  >
                    إلغاء
                  </button>
                </div>
              </form>
            ) : (
              <div className="mt-9 space-y-5">
                {user?.statusMessage && (
                  <div className="rounded-xl border border-[#c6a66b]/20 bg-[#c6a66b]/5 p-4">
                    <p className="mb-2 text-xs text-[#c6a66b]">
                      الحالة الحالية
                    </p>
                    <p>{user.statusMessage}</p>
                  </div>
                )}

                {user?.bio && (
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
                    <p className="mb-3 text-sm font-bold text-[#c6a66b]">
                      نبذة عني
                    </p>
                    <p className="whitespace-pre-wrap leading-7 text-gray-300">
                      {user.bio}
                    </p>
                  </div>
                )}

                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
                    <p className="mb-2 text-xs text-gray-400">
                      الاسم الظاهر
                    </p>
                    <p className="font-semibold">{currentName}</p>
                  </div>

                  {user && (
                    <>
                      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
                        <p className="mb-2 text-xs text-gray-400">
                          اسم المستخدم
                        </p>
                        <p className="font-semibold" dir="ltr">
                          @{user.username || "غير محدد"}
                        </p>
                      </div>

                      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
                        <p className="mb-2 text-xs text-gray-400">
                          البريد الإلكتروني
                        </p>
                        <p className="font-semibold" dir="ltr">
                          {user.email}
                        </p>
                      </div>
                    </>
                  )}

                  {guest && (
                    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-5">
                      <p className="mb-2 text-xs text-gray-400">
                        انتهاء جلسة الضيف
                      </p>
                      <p className="font-semibold">
                        {new Date(guest.expiresAt).toLocaleDateString(
                          "ar-SA",
                        )}
                      </p>
                    </div>
                  )}
                </div>

                {guest && (
                  <p className="rounded-xl border border-[#c6a66b]/20 bg-[#c6a66b]/5 p-4 text-sm text-gray-300">
                    أنت تلعب كضيف. يمكنك استعراض ملفك الشخصي، لكن تعديل
                    البيانات يتطلب حسابًا مسجلًا.
                  </p>
                )}
              </div>
            )}

            <div className="mt-8 border-t border-white/10 pt-6">
              <a
                href="/play"
                className="inline-flex rounded-xl bg-[#c6a66b] px-6 py-3 font-bold text-[#171717] transition hover:bg-[#dfbd7c]"
              >
                العودة إلى الألعاب
              </a>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}