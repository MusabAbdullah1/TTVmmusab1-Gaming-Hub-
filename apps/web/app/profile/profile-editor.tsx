
import { useEffect, useRef, useState } from "react";
import Cropper, { Area, Point } from "react-easy-crop";

export type ProfileEditorUser = {
  id: string;
  displayName: string;
  username: string | null;
  email: string;
  avatarUrl: string | null;
  coverUrl: string | null;
  bio: string | null;
  statusMessage: string | null;
};

type Props = {
  user: ProfileEditorUser;
  onUserUpdated: (user: ProfileEditorUser) => void;
  onCancel?: () => void;
};

type ImageType = "avatar" | "cover";

type CropState = {
  type: ImageType;
  file: File;
  url: string;
};

const API_URL =
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000";

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
];

function createImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener("load", () => resolve(image));
    image.addEventListener("error", reject);
    image.crossOrigin = "anonymous";
    image.src = url;
  });
}

async function createCroppedImage(
  imageSrc: string,
  pixelCrop: Area,
): Promise<Blob> {
  const image = await createImage(imageSrc);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");

  if (!context) {
    throw new Error("تعذر تجهيز الصورة.");
  }

  canvas.width = pixelCrop.width;
  canvas.height = pixelCrop.height;

  context.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    pixelCrop.width,
    pixelCrop.height,
  );

  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else reject(new Error("تعذر قص الصورة."));
      },
      "image/jpeg",
      0.92,
    );
  });
}

function getImageUrl(value: string | null): string {
  if (!value) return "";

  if (value.startsWith("http://") || value.startsWith("https://")) {
    return value;
  }

  return `${API_URL}${value.startsWith("/") ? "" : "/"}${value}`;
}

export default function ProfileEditor({
  user,
  onUserUpdated,
  onCancel,
}: Props) {
  const [displayName, setDisplayName] = useState(user.displayName || "");
  const [username, setUsername] = useState(user.username || "");
  const [bio, setBio] = useState(user.bio || "");
  const [statusMessage, setStatusMessage] = useState(
    user.statusMessage || "",
  );

  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl);
  const [coverUrl, setCoverUrl] = useState(user.coverUrl);

  const [pendingAvatar, setPendingAvatar] = useState<Blob | null>(null);
  const [pendingCover, setPendingCover] = useState<Blob | null>(null);

  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [coverPreview, setCoverPreview] = useState<string | null>(null);

  const [cropState, setCropState] = useState<CropState | null>(null);
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [croppedAreaPixels, setCroppedAreaPixels] =
    useState<Area | null>(null);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const avatarInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return () => {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview);
      if (coverPreview) URL.revokeObjectURL(coverPreview);
      if (cropState?.url) URL.revokeObjectURL(cropState.url);
    };
  }, [avatarPreview, coverPreview, cropState]);

  const resetMessages = () => {
    setError("");
    setSuccess("");
  };

  const handleImageSelect = (
    event: React.ChangeEvent<HTMLInputElement>,
    type: ImageType,
  ) => {
    resetMessages();

    const file = event.target.files?.[0];
    event.target.value = "";

    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      setError("صيغة الصورة غير مدعومة. استخدم JPG أو PNG أو WEBP أو GIF.");
      return;
    }

    if (file.size > MAX_IMAGE_SIZE) {
      setError("حجم الصورة يتجاوز الحد المسموح وهو 5 ميجابايت.");
      return;
    }

    const url = URL.createObjectURL(file);

    setCropState({ type, file, url });
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCroppedAreaPixels(null);
  };

  const handleCropComplete = (
    _area: Area,
    areaPixels: Area,
  ) => {
    setCroppedAreaPixels(areaPixels);
  };

  const closeCropper = () => {
    if (cropState?.url) {
      URL.revokeObjectURL(cropState.url);
    }

    setCropState(null);
    setCrop({ x: 0, y: 0 });
    setZoom(1);
    setCroppedAreaPixels(null);
  };

  const confirmCrop = async () => {
    if (!cropState || !croppedAreaPixels) return;

    try {
      const blob = await createCroppedImage(
        cropState.url,
        croppedAreaPixels,
      );

      const previewUrl = URL.createObjectURL(blob);

      if (cropState.type === "avatar") {
        setAvatarPreview((previous) => {
          if (previous) URL.revokeObjectURL(previous);
          return previewUrl;
        });
        setPendingAvatar(blob);
      } else {
        setCoverPreview((previous) => {
          if (previous) URL.revokeObjectURL(previous);
          return previewUrl;
        });
        setPendingCover(blob);
      }

      closeCropper();
      resetMessages();
    } catch {
      setError("حدث خطأ أثناء قص الصورة.");
    }
  };

  const uploadImage = async (
    blob: Blob,
    type: ImageType,
  ): Promise<string> => {
    const formData = new FormData();

    const file = new File(
      [blob],
      `${type}-${Date.now()}.jpg`,
      { type: "image/jpeg" },
    );

    formData.append("file", file);
    formData.append("type", type);

    const response = await fetch(`${API_URL}/users/me/upload`, {
      method: "POST",
      credentials: "include",
      body: formData,
    });

    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(
        data?.message || "تعذر رفع الصورة.",
      );
    }

    const uploadedUrl =
      data?.url ||
      data?.imageUrl ||
      data?.avatarUrl ||
      data?.coverUrl ||
      data?.data?.url ||
      data?.data?.imageUrl;

    if (!uploadedUrl || typeof uploadedUrl !== "string") {
      throw new Error("لم يرجع الخادم رابط الصورة بعد الرفع.");
    }

    return uploadedUrl;
  };

  const handleSave = async () => {
    resetMessages();

    const cleanDisplayName = displayName.trim();
    const cleanUsername = username.trim().replace(/^@/, "");
    const cleanBio = bio.trim();
    const cleanStatus = statusMessage.trim();

    if (!cleanDisplayName) {
      setError("الاسم الظاهر مطلوب.");
      return;
    }

    if (cleanDisplayName.length > 40) {
      setError("الاسم الظاهر يجب ألا يتجاوز 40 حرفًا.");
      return;
    }

    if (cleanUsername && !/^[a-zA-Z0-9_]{3,20}$/.test(cleanUsername)) {
      setError(
        "اسم المستخدم يجب أن يكون من 3 إلى 20 حرفًا، ويحتوي على أحرف إنجليزية أو أرقام أو _ فقط.",
      );
      return;
    }

    if (cleanBio.length > 160) {
      setError("النبذة التعريفية يجب ألا تتجاوز 160 حرفًا.");
      return;
    }

    if (cleanStatus.length > 80) {
      setError("الحالة يجب ألا تتجاوز 80 حرفًا.");
      return;
    }

    setSaving(true);

    try {
      let finalAvatarUrl = avatarUrl;
      let finalCoverUrl = coverUrl;

      if (pendingAvatar) {
        finalAvatarUrl = await uploadImage(pendingAvatar, "avatar");
      }

      if (pendingCover) {
        finalCoverUrl = await uploadImage(pendingCover, "cover");
      }

      const response = await fetch(`${API_URL}/users/me/profile`, {
        method: "PUT",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          displayName: cleanDisplayName,
          username: cleanUsername || null,
          avatarUrl: finalAvatarUrl,
          coverUrl: finalCoverUrl,
          bio: cleanBio,
          statusMessage: cleanStatus,
        }),
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        const message = Array.isArray(data?.message)
          ? data.message.join("، ")
          : data?.message;

        throw new Error(message || "تعذر حفظ بيانات الملف الشخصي.");
      }

      const updatedUser: ProfileEditorUser = {
        ...user,
        displayName: cleanDisplayName,
        username: cleanUsername || null,
        avatarUrl: finalAvatarUrl,
        coverUrl: finalCoverUrl,
        bio: cleanBio,
        statusMessage: cleanStatus,
      };

      setAvatarUrl(finalAvatarUrl);
      setCoverUrl(finalCoverUrl);
      setPendingAvatar(null);
      setPendingCover(null);

      setAvatarPreview((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return null;
      });

      setCoverPreview((previous) => {
        if (previous) URL.revokeObjectURL(previous);
        return null;
      });

      onUserUpdated(updatedUser);
      setSuccess("تم حفظ التعديلات بنجاح.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ غير متوقع أثناء الحفظ.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setDisplayName(user.displayName || "");
    setUsername(user.username || "");
    setBio(user.bio || "");
    setStatusMessage(user.statusMessage || "");

    setAvatarUrl(user.avatarUrl);
    setCoverUrl(user.coverUrl);

    setPendingAvatar(null);
    setPendingCover(null);

    setAvatarPreview((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return null;
    });

    setCoverPreview((previous) => {
      if (previous) URL.revokeObjectURL(previous);
      return null;
    });

    closeCropper();
    resetMessages();
    onCancel?.();
  };

  const displayedAvatar =
    avatarPreview || getImageUrl(avatarUrl);

  const displayedCover =
    coverPreview || getImageUrl(coverUrl);

  return (
    <div className="space-y-6 text-right" dir="rtl">
      <div>
        <h2 className="text-2xl font-bold text-white">
          تعديل الملف الشخصي
        </h2>
        <p className="mt-2 text-sm text-zinc-400">
          عدّل معلوماتك وصورك الشخصية قبل حفظ التغييرات.
        </p>
      </div>

      {/* Cover and avatar */}
      <section className="overflow-hidden rounded-2xl border border-white/10 bg-[#181818]">
        <div className="relative h-48 bg-gradient-to-br from-[#393329] to-[#171717]">
          {displayedCover && (
            <img
              src={displayedCover}
              alt="صورة الغلاف"
              className="h-full w-full object-cover"
            />
          )}

          <button
            type="button"
            onClick={() => coverInputRef.current?.click()}
            className="absolute left-4 top-4 rounded-lg border border-white/20 bg-black/60 px-4 py-2 text-sm text-white transition hover:bg-black/80"
          >
            تغيير الغلاف
          </button>

          <input
            ref={coverInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(event) => handleImageSelect(event, "cover")}
          />
        </div>

        <div className="relative flex flex-wrap items-end gap-4 px-6 pb-5">
          <div className="-mt-12 h-28 w-28 shrink-0 overflow-hidden rounded-full border-4 border-[#181818] bg-[#292929]">
            {displayedAvatar ? (
              <img
                src={displayedAvatar}
                alt="الصورة الشخصية"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-3xl font-bold text-[#c6a76a]">
                {displayName.charAt(0) || "؟"}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pb-1">
            <button
              type="button"
              onClick={() => avatarInputRef.current?.click()}
              className="rounded-lg bg-[#c6a76a] px-4 py-2 text-sm font-semibold text-black transition hover:bg-[#d8bb82]"
            >
              تغيير الصورة الشخصية
            </button>

            <input
              ref={avatarInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(event) => handleImageSelect(event, "avatar")}
            />

            <span className="text-xs text-zinc-500">
              الحد الأقصى 5 ميجابايت
            </span>
          </div>
        </div>
      </section>

      {/* Basic information */}
      <section className="space-y-5 rounded-2xl border border-white/10 bg-[#181818] p-6">
        <h3 className="text-lg font-bold text-white">
          المعلومات الأساسية
        </h3>

        <div>
          <label className="mb-2 block text-sm text-zinc-300">
            الاسم الظاهر
          </label>
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            maxLength={40}
            placeholder="اكتب اسمك"
            className="w-full rounded-xl border border-white/10 bg-[#101010] px-4 py-3 text-white outline-none transition focus:border-[#c6a76a]"
          />
        </div>

        <div>
          <label className="mb-2 block text-sm text-zinc-300">
            اسم المستخدم
          </label>

          <div className="flex items-center overflow-hidden rounded-xl border border-white/10 bg-[#101010] focus-within:border-[#c6a76a]">
            <span className="px-4 text-zinc-500">@</span>
            <input
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              maxLength={20}
              placeholder="username"
              className="w-full bg-transparent px-2 py-3 text-left text-white outline-none"
              dir="ltr"
            />
          </div>

          <p className="mt-2 text-xs text-zinc-500">
            من 3 إلى 20 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية.
          </p>
        </div>

        <div>
          <label className="mb-2 block text-sm text-zinc-300">
            الحالة الحالية
          </label>
          <input
            value={statusMessage}
            onChange={(event) => setStatusMessage(event.target.value)}
            maxLength={80}
            placeholder="ماذا تفعل الآن؟"
            className="w-full rounded-xl border border-white/10 bg-[#101010] px-4 py-3 text-white outline-none transition focus:border-[#c6a76a]"
          />
          <p className="mt-1 text-left text-xs text-zinc-500">
            {statusMessage.length}/80
          </p>
        </div>

        <div>
          <label className="mb-2 block text-sm text-zinc-300">
            النبذة التعريفية
          </label>
          <textarea
            value={bio}
            onChange={(event) => setBio(event.target.value)}
            maxLength={160}
            rows={4}
            placeholder="اكتب نبذة قصيرة عنك..."
            className="w-full resize-none rounded-xl border border-white/10 bg-[#101010] px-4 py-3 text-white outline-none transition focus:border-[#c6a76a]"
          />
          <p className="mt-1 text-left text-xs text-zinc-500">
            {bio.length}/160
          </p>
        </div>
      </section>

      {/* Account information */}
      <section className="space-y-3 rounded-2xl border border-white/10 bg-[#181818] p-6">
        <h3 className="text-lg font-bold text-white">
          معلومات الحساب
        </h3>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/5 py-3">
          <span className="text-sm text-zinc-400">البريد الإلكتروني</span>
          <span className="text-sm text-white" dir="ltr">
            {user.email}
          </span>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 py-3">
          <span className="text-sm text-zinc-400">معرّف الحساب</span>
          <span className="max-w-[60%] break-all text-xs text-zinc-500" dir="ltr">
            {user.id}
          </span>
        </div>
      </section>

      {/* Messages */}
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm text-red-300"
        >
          {error}
        </div>
      )}

      {success && (
        <div
          role="status"
          className="rounded-xl border border-green-500/20 bg-green-500/10 px-4 py-3 text-sm text-green-300"
        >
          {success}
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap justify-start gap-3">
        {onCancel && (
          <button
            type="button"
            onClick={handleCancel}
            disabled={saving}
            className="rounded-xl border border-white/10 px-6 py-3 text-sm text-zinc-300 transition hover:bg-white/5 disabled:opacity-50"
          >
            إلغاء التعديلات
          </button>
        )}

        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="rounded-xl bg-[#c6a76a] px-8 py-3 text-sm font-bold text-black transition hover:bg-[#d8bb82] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "جارٍ الحفظ..." : "حفظ التعديلات"}
        </button>
      </div>

      {/* Crop modal */}
      {cropState && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 p-4">
          <div className="w-full max-w-2xl overflow-hidden rounded-2xl border border-white/10 bg-[#181818] shadow-2xl">
            <div className="flex items-center justify-between border-b border-white/10 p-5">
              <h3 className="font-bold text-white">
                {cropState.type === "avatar"
                  ? "قص الصورة الشخصية"
                  : "قص صورة الغلاف"}
              </h3>

              <button
                type="button"
                onClick={closeCropper}
                className="text-xl text-zinc-400 hover:text-white"
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>

            <div className="relative h-[320px] bg-black sm:h-[420px]">
              <Cropper
                image={cropState.url}
                crop={crop}
                zoom={zoom}
                aspect={cropState.type === "avatar" ? 1 : 3}
                cropShape={
                  cropState.type === "avatar" ? "round" : "rect"
                }
                showGrid={false}
                onCropChange={setCrop}
                onZoomChange={setZoom}
                onCropComplete={handleCropComplete}
              />
            </div>

            <div className="space-y-4 p-5">
              <div>
                <div className="mb-3 flex items-center justify-between text-sm text-zinc-300">
                  <span>تكبير وتصغير</span>
                  <span>{zoom.toFixed(1)}x</span>
                </div>

                <input
                  type="range"
                  min={1}
                  max={3}
                  step={0.1}
                  value={zoom}
                  onChange={(event) =>
                    setZoom(Number(event.target.value))
                  }
                  className="w-full accent-[#c6a76a]"
                />
              </div>

              <div className="flex justify-start gap-3">
                <button
                  type="button"
                  onClick={closeCropper}
                  className="rounded-xl border border-white/10 px-5 py-3 text-sm text-zinc-300 hover:bg-white/5"
                >
                  إلغاء
                </button>

                <button
                  type="button"
                  onClick={confirmCrop}
                  className="rounded-xl bg-[#c6a76a] px-6 py-3 text-sm font-bold text-black hover:bg-[#d8bb82]"
                >
                  اعتماد القص
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
